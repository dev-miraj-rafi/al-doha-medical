using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Windows.Forms;
using ALDoha.Bridge.Core.Models;

namespace ALDoha.Bridge.Tray;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new BridgeTrayContext());
    }
}

internal sealed class BridgeTrayContext : ApplicationContext
{
    private readonly NotifyIcon _trayIcon;
    private readonly ToolStripMenuItem _statusItem;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(3) };
    private readonly BridgePaths _paths = new();
    private readonly System.Windows.Forms.Timer _timer;

    public BridgeTrayContext()
    {
        _statusItem = new ToolStripMenuItem("Checking Bridge Service...") { Enabled = false };
        var retryItem = new ToolStripMenuItem("Retry Sync Now", null, async (_, _) => await RetryNowAsync());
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
        menu.Items.AddRange([_statusItem, new ToolStripSeparator(), retryItem, folderItem, new ToolStripSeparator(), exitItem]);

        _trayIcon = new NotifyIcon
        {
            Icon = SystemIcons.Application,
            Text = "AL Doha Bridge",
            ContextMenuStrip = menu,
            Visible = true,
        };

        _timer = new System.Windows.Forms.Timer { Interval = 10_000 };
        _timer.Tick += async (_, _) => await PollHealthAsync();
        _timer.Start();
        _ = PollHealthAsync();
    }

    private async Task PollHealthAsync()
    {
        try
        {
            var cfg = _paths.LoadConfig();
            var res = await _http.GetFromJsonAsync<HealthDto>($"{cfg.LoopbackListenUrl}/health");
            if (res is null) throw new InvalidOperationException("No response");

            string slk = res.Slk20rConnected ? "SLK20R Ready" : "SLK20R Unplugged";
            string text = $"AL Doha Bridge: Online | {slk} | Pending: {res.PendingQueueCount}";
            _statusItem.Text = text;
            _trayIcon.Text = text.Length > 63 ? text[..63] : text;
        }
        catch
        {
            _statusItem.Text = "AL Doha Bridge Service: Offline";
            _trayIcon.Text = "AL Doha Bridge: Service Offline";
        }
    }

    private async Task RetryNowAsync()
    {
        try
        {
            var cfg = _paths.LoadConfig();
            await _http.PostAsync($"{cfg.LoopbackListenUrl}/retry-sync", null);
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
        [JsonPropertyName("slk20rConnected")]
        public bool Slk20rConnected { get; set; }

        [JsonPropertyName("pendingQueueCount")]
        public int PendingQueueCount { get; set; }
    }
}
