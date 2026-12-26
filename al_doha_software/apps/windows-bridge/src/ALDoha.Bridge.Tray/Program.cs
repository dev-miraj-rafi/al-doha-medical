using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Windows.Forms;
using ALDoha.Bridge.Core.Models;

namespace ALDoha.Bridge.Tray;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool forceSetup = args.Any(a =>
            string.Equals(a, "--setup", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a, "/setup", StringComparison.OrdinalIgnoreCase));
        Application.Run(new BridgeTrayContext(forceSetup));
    }
}

internal sealed class BridgeTrayContext : ApplicationContext
{
    private readonly NotifyIcon _trayIcon;
    private readonly ToolStripMenuItem _statusItem;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(3) };
    private readonly BridgePaths _paths = new();
    private readonly System.Windows.Forms.Timer _timer;
    private bool _wizardOpen;

    public BridgeTrayContext(bool forceSetup)
    {
        _statusItem = new ToolStripMenuItem("Checking Bridge Service...") { Enabled = false };
        var setupItem = new ToolStripMenuItem("Setup Pairing & Folders...", null, async (_, _) => await OpenSetupWizardAsync());
        var scanItem = new ToolStripMenuItem("Scan Folders Now", null, async (_, _) => await PostLocalControlAsync("/watcher/scan-now", "Folder scan triggered."));
        var retryItem = new ToolStripMenuItem("Retry Sync Queue", null, async (_, _) => await PostLocalControlAsync("/retry-sync", "Outbox sync triggered."));
        var folderItem = new ToolStripMenuItem("Open Bridge Data Folder", null, (_, _) =>
        {
            Process.Start(new ProcessStartInfo { FileName = _paths.RootDir, UseShellExecute = true });
        });
        var exitItem = new ToolStripMenuItem("Exit Tray", null, (_, _) =>
        {
            _trayIcon.Visible = false;
            Application.Exit();
        });

        var menu = new ContextMenuStrip();
        menu.Items.AddRange([
            _statusItem,
            new ToolStripSeparator(),
            setupItem,
            scanItem,
            retryItem,
            folderItem,
            new ToolStripSeparator(),
            exitItem,
        ]);

        _trayIcon = new NotifyIcon
        {
            Icon = SystemIcons.Shield,
            Text = "AL Doha Bridge",
            ContextMenuStrip = menu,
            Visible = true,
        };
        _trayIcon.DoubleClick += async (_, _) => await OpenSetupWizardAsync();

        _timer = new System.Windows.Forms.Timer { Interval = 10_000 };
        _timer.Tick += async (_, _) => await PollHealthAsync();
        _timer.Start();

        var cfg = _paths.LoadConfig();
        bool missingFolders =
            string.IsNullOrWhiteSpace(cfg.WatchedPhotoDir) ||
            string.IsNullOrWhiteSpace(cfg.WatchedXrayDir);

        // Open Quick Setup immediately when --setup is passed (installer), not paired, or folders not selected yet
        if (forceSetup || !_paths.IsConfigured || missingFolders)
        {
            var startupTimer = new System.Windows.Forms.Timer { Interval = 350 };
            startupTimer.Tick += async (_, _) =>
            {
                startupTimer.Stop();
                startupTimer.Dispose();
                await OpenSetupWizardAsync();
            };
            startupTimer.Start();
        }
        else
        {
            _ = PollHealthAsync();
        }
    }

    private async Task OpenSetupWizardAsync()
    {
        if (_wizardOpen) return;
        _wizardOpen = true;
        try
        {
            using var form = new SetupWizardForm(_paths);
            form.ShowDialog();
            if (form.Saved)
            {
                try
                {
                    var cfg = _paths.LoadConfig();
                    await _http.PostAsync($"{cfg.LoopbackListenUrl}/reload-config", null);
                    _trayIcon.ShowBalloonTip(
                        3000,
                        "AL Doha Bridge",
                        "Pairing & folders saved! Syncing with server now.",
                        ToolTipIcon.Info);
                }
                catch
                {
                    // Service may still be starting; it reads config.json automatically
                }
                await PollHealthAsync();
            }
        }
        finally
        {
            _wizardOpen = false;
        }
    }

    private async Task PollHealthAsync()
    {
        try
        {
            var cfg = _paths.LoadConfig();
            var res = await _http.GetFromJsonAsync<HealthDto>($"{cfg.LoopbackListenUrl}/health");
            if (res is null) throw new InvalidOperationException("No response");

            string text;
            if (res.DisabledByAdmin)
            {
                text = "AL Doha Bridge: Disabled by Super Admin";
            }
            else
            {
                string slk = res.Slk20rConnected ? "SLK20R Ready" : "SLK20R Unplugged";
                string watch = res.WatcherPaused ? "Paused" : "Watching";
                text = $"AL Doha Bridge: Online | {slk} | {watch} | Queue: {res.PendingQueueCount}";
            }
            _statusItem.Text = text;
            _trayIcon.Text = text.Length > 63 ? text[..63] : text;
        }
        catch
        {
            _statusItem.Text = "AL Doha Bridge Service: Offline";
            _trayIcon.Text = "AL Doha Bridge: Service Offline";
        }
    }

    private async Task PostLocalControlAsync(string endpoint, string okMsg)
    {
        try
        {
            var cfg = _paths.LoadConfig();
            var res = await _http.PostAsync($"{cfg.LoopbackListenUrl}{endpoint}", null);
            if (!res.IsSuccessStatusCode)
            {
                MessageBox.Show($"Bridge action returned HTTP {(int)res.StatusCode}.", "AL Doha Bridge", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            else
            {
                _trayIcon.ShowBalloonTip(2500, "AL Doha Bridge", okMsg, ToolTipIcon.Info);
            }
            await PollHealthAsync();
        }
        catch
        {
            MessageBox.Show("AL Doha Bridge Service is not running.", "AL Doha Bridge", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _timer.Dispose();
            _trayIcon.Dispose();
            _http.Dispose();
        }
        base.Dispose(disposing);
    }

    private sealed class HealthDto
    {
        [JsonPropertyName("disabledByAdmin")]
        public bool DisabledByAdmin { get; set; }

        [JsonPropertyName("slk20rConnected")]
        public bool Slk20rConnected { get; set; }

        [JsonPropertyName("watcherPaused")]
        public bool WatcherPaused { get; set; }

        [JsonPropertyName("pendingQueueCount")]
        public int PendingQueueCount { get; set; }
    }
}
