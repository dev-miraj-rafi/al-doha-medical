using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows.Forms;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Security;
using ALDoha.Bridge.Core.Watchers;

namespace ALDoha.Bridge.Tray;

internal sealed class SetupWizardForm : Form
{
    private readonly BridgePaths _paths;
    private readonly DpapiSecretStore _secretStore;
    private readonly TextBox _pairingBox;
    private readonly TextBox _photoDirBox;
    private readonly TextBox _xrayDirBox;
    private readonly TextBox _backupDirBox;
    private readonly Label _statusLabel;

    public bool Saved { get; private set; }

    public SetupWizardForm(BridgePaths paths)
    {
        _paths = paths;
        _secretStore = new DpapiSecretStore(paths.SecretsPath);
        var existingCfg = paths.LoadConfig();

        Text = "AL Doha Bridge — Quick Setup";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        Width = 590;
        Height = 420;
        BackColor = Color.FromArgb(15, 23, 42);
        ForeColor = Color.FromArgb(241, 245, 249);
        Font = new Font("Segoe UI", 9.5f);
        TopMost = true;
        Shown += (_, _) =>
        {
            Activate();
            BringToFront();
            TopMost = false;
        };

        var title = new Label
        {
            Text = "AL Doha Windows Bridge — Quick Setup",
            Font = new Font("Segoe UI", 13.5f, FontStyle.Bold),
            ForeColor = Color.FromArgb(103, 232, 249),
            Left = 22,
            Top = 18,
            AutoSize = true,
        };

        var subtitle = new Label
        {
            Text = "Step 1: Paste Pairing Code from Admin Control. Step 2: Select your 3 clinic folders.",
            ForeColor = Color.FromArgb(148, 163, 184),
            Left = 22,
            Top = 48,
            Width = 530,
            Height = 20,
        };

        int y = 82;
        Controls.Add(title);
        Controls.Add(subtitle);

        _pairingBox = AddLabeledTextBox(
            _secretStore.Load() is null
                ? "Pairing Code * (Copy from Admin Control -> Bridge & Sync):"
                : "Pairing Code (Optional — leave blank to keep current PC connection):",
            "",
            ref y,
            placeholder: "Paste Pairing Code here (auto-configures server URL & security token)");

        _photoDirBox = AddFolderPickerRow("1. Photo Watched Folder *:", existingCfg.WatchedPhotoDir ?? "", ref y);
        _xrayDirBox = AddFolderPickerRow("2. X-Ray Watched Folder *:", existingCfg.WatchedXrayDir ?? "", ref y);
        _backupDirBox = AddFolderPickerRow("3. Backup Root Folder (auto-creates Photos\\ & XRays\\):", existingCfg.WatchedBackupDir ?? "", ref y);

        _statusLabel = new Label
        {
            Text = "Confirmed images auto-upload to VPS and move to <Backup Root>\\Photos & XRays.",
            ForeColor = Color.FromArgb(148, 163, 184),
            Left = 22,
            Top = y + 4,
            Width = 530,
            Height = 32,
        };
        Controls.Add(_statusLabel);

        var saveBtn = new Button
        {
            Text = "Save & Start",
            Left = 432,
            Top = 336,
            Width = 122,
            Height = 34,
            BackColor = Color.FromArgb(6, 182, 212),
            ForeColor = Color.FromArgb(3, 21, 32),
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
        };
        saveBtn.FlatAppearance.BorderSize = 0;
        saveBtn.Click += (_, _) => OnSaveClicked();

        var cancelBtn = new Button
        {
            Text = "Cancel",
            Left = 334,
            Top = 336,
            Width = 88,
            Height = 34,
            BackColor = Color.FromArgb(30, 41, 59),
            ForeColor = Color.FromArgb(226, 232, 240),
            FlatStyle = FlatStyle.Flat,
        };
        cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(51, 65, 85);
        cancelBtn.Click += (_, _) => Close();

        Controls.Add(saveBtn);
        Controls.Add(cancelBtn);
        AcceptButton = saveBtn;
        CancelButton = cancelBtn;
    }

    private TextBox AddLabeledTextBox(string label, string initialValue, ref int y, string? placeholder = null)
    {
        var lbl = new Label
        {
            Text = label,
            Left = 22,
            Top = y,
            AutoSize = true,
            ForeColor = Color.FromArgb(203, 213, 225),
        };
        var box = new TextBox
        {
            Text = initialValue,
            PlaceholderText = placeholder ?? "",
            Left = 22,
            Top = y + 20,
            Width = 532,
            BackColor = Color.FromArgb(30, 41, 59),
            ForeColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle,
        };
        Controls.Add(lbl);
        Controls.Add(box);
        y += 54;
        return box;
    }

    private TextBox AddFolderPickerRow(string label, string initialValue, ref int y)
    {
        var lbl = new Label
        {
            Text = label,
            Left = 22,
            Top = y,
            AutoSize = true,
            ForeColor = Color.FromArgb(203, 213, 225),
        };
        var box = new TextBox
        {
            Text = initialValue,
            Left = 22,
            Top = y + 20,
            Width = 438,
            BackColor = Color.FromArgb(30, 41, 59),
            ForeColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle,
        };
        var browse = new Button
        {
            Text = "Browse...",
            Left = 468,
            Top = y + 19,
            Width = 86,
            Height = 25,
            BackColor = Color.FromArgb(51, 65, 85),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
        };
        browse.FlatAppearance.BorderSize = 0;
        browse.Click += (_, _) =>
        {
            using var dlg = new FolderBrowserDialog
            {
                Description = label,
                UseDescriptionForTitle = true,
                SelectedPath = Directory.Exists(box.Text) ? box.Text : "",
            };
            if (dlg.ShowDialog(this) == DialogResult.OK)
            {
                box.Text = dlg.SelectedPath;
            }
        };

        Controls.Add(lbl);
        Controls.Add(box);
        Controls.Add(browse);
        y += 54;
        return box;
    }

    private void OnSaveClicked()
    {
        string photoDir = _photoDirBox.Text.Trim();
        string xrayDir = _xrayDirBox.Text.Trim();
        string backupDir = _backupDirBox.Text.Trim();

        if (string.IsNullOrWhiteSpace(photoDir) || string.IsNullOrWhiteSpace(xrayDir))
        {
            ShowError("Please select both Photo and X-Ray watched folders.");
            return;
        }

        if (!WatchedFolderIntake.TryValidateDistinctPaths(
                photoDir,
                xrayDir,
                string.IsNullOrWhiteSpace(backupDir) ? null : backupDir,
                out string? pathErr))
        {
            ShowError(pathErr ?? "Selected folders cannot be identical or nested.");
            return;
        }

        string pairingRaw = _pairingBox.Text.Trim();
        var existingSecrets = _secretStore.Load();
        var cfg = _paths.LoadConfig();

        if (!string.IsNullOrWhiteSpace(pairingRaw))
        {
            if (!TryDecodePairingCode(pairingRaw, out var parsed) || parsed is null ||
                string.IsNullOrWhiteSpace(parsed.Token) ||
                string.IsNullOrWhiteSpace(parsed.CaptureSecret))
            {
                ShowError("Invalid Pairing Code. Copy the exact code from Admin Control -> Bridge & Sync.");
                return;
            }

            _secretStore.Save(new BridgeSecrets(parsed.Token, parsed.CaptureSecret));
            if (!string.IsNullOrWhiteSpace(parsed.ApiUrl))
                cfg.ApiBaseUrl = parsed.ApiUrl.Trim();
            if (!string.IsNullOrWhiteSpace(parsed.Origin))
                cfg.AllowedWebOrigin = parsed.Origin.Trim();
            if (string.IsNullOrWhiteSpace(photoDir) && !string.IsNullOrWhiteSpace(parsed.PhotoDir))
                photoDir = parsed.PhotoDir;
            if (string.IsNullOrWhiteSpace(xrayDir) && !string.IsNullOrWhiteSpace(parsed.XrayDir))
                xrayDir = parsed.XrayDir;
            if (string.IsNullOrWhiteSpace(backupDir) && !string.IsNullOrWhiteSpace(parsed.BackupDir))
                backupDir = parsed.BackupDir;
        }
        else if (existingSecrets is null)
        {
            ShowError("Pairing Code is required on first-time setup.");
            return;
        }

        try
        {
            Directory.CreateDirectory(photoDir);
            Directory.CreateDirectory(xrayDir);
            if (!string.IsNullOrWhiteSpace(backupDir))
            {
                BridgePaths.EnsureBackupSubfolders(backupDir);
            }

            cfg.WatchedPhotoDir = photoDir;
            cfg.WatchedXrayDir = xrayDir;
            cfg.WatchedBackupDir = string.IsNullOrWhiteSpace(backupDir) ? null : backupDir;
            _paths.SaveConfig(cfg);

            Saved = true;
            Close();
        }
        catch (Exception ex)
        {
            ShowError($"Failed to save configuration: {ex.Message}");
        }
    }

    private void ShowError(string message)
    {
        _statusLabel.ForeColor = Color.FromArgb(252, 165, 165);
        _statusLabel.Text = message;
    }

    private static bool TryDecodePairingCode(string code, out PairingPayloadDto? dto)
    {
        dto = null;
        try
        {
            string padded = code.Replace('-', '+').Replace('_', '/');
            int mod = padded.Length % 4;
            if (mod == 2) padded += "==";
            else if (mod == 3) padded += "=";
            byte[] bytes = Convert.FromBase64String(padded);
            string json = Encoding.UTF8.GetString(bytes);
            dto = JsonSerializer.Deserialize<PairingPayloadDto>(json);
            return dto is not null;
        }
        catch
        {
            return false;
        }
    }

    private sealed class PairingPayloadDto
    {
        [JsonPropertyName("apiUrl")]
        public string? ApiUrl { get; set; }

        [JsonPropertyName("origin")]
        public string? Origin { get; set; }

        [JsonPropertyName("token")]
        public string? Token { get; set; }

        [JsonPropertyName("captureSecret")]
        public string? CaptureSecret { get; set; }

        [JsonPropertyName("photoDir")]
        public string? PhotoDir { get; set; }

        [JsonPropertyName("xrayDir")]
        public string? XrayDir { get; set; }

        [JsonPropertyName("backupDir")]
        public string? BackupDir { get; set; }
    }
}
