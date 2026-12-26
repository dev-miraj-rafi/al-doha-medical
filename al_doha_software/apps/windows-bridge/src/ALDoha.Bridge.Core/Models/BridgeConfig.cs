using System.Text.Json;

namespace ALDoha.Bridge.Core.Models;

public sealed class BridgeConfig
{
    public string ApiBaseUrl { get; set; } = "http://localhost:4000";
    public string AllowedWebOrigin { get; set; } = "http://localhost:5173";
    public string? WatchedPhotoDir { get; set; }
    public string? WatchedXrayDir { get; set; }
    public string? WatchedBackupDir { get; set; }
    public bool WatcherPaused { get; set; }
    public string BridgeVersion { get; set; } = "1.2.0";
    public string LoopbackListenUrl { get; set; } = "http://127.0.0.1:47821";
    public int MaxFingerprintKb { get; set; } = 55;
}

public sealed class BridgePaths
{
    public string RootDir { get; }
    public string ConfigPath => Path.Combine(RootDir, "config.json");
    public string SecretsPath => Path.Combine(RootDir, "secrets.dpapi");
    public string DbPath => Path.Combine(RootDir, "bridge.db");
    public string OutboxDir => Path.Combine(RootDir, "Outbox");
    public string TempDir => Path.Combine(RootDir, "Temp");
    public string FailedInvalidDir => Path.Combine(RootDir, "Failed", "InvalidFormat");
    public string FailedUnmatchedDir => Path.Combine(RootDir, "Failed", "Unmatched");
    public string LogsDir => Path.Combine(RootDir, "Logs");

    public bool IsConfigured => File.Exists(ConfigPath) && File.Exists(SecretsPath);

    public BridgePaths(string? rootDirOverride = null)
    {
        RootDir = !string.IsNullOrWhiteSpace(rootDirOverride)
            ? Path.GetFullPath(rootDirOverride)
            : Environment.GetEnvironmentVariable("ALDOHA_BRIDGE_DATA_DIR") is { Length: > 0 } envDir
                ? Path.GetFullPath(envDir)
                : @"C:\ProgramData\ALDoha\Bridge";

        EnsureDirectories();
    }

    public void EnsureDirectories()
    {
        Directory.CreateDirectory(RootDir);
        Directory.CreateDirectory(OutboxDir);
        Directory.CreateDirectory(TempDir);
        Directory.CreateDirectory(FailedInvalidDir);
        Directory.CreateDirectory(FailedUnmatchedDir);
        Directory.CreateDirectory(LogsDir);
    }

    public static (string PhotosBackupDir, string XraysBackupDir)? EnsureBackupSubfolders(string? backupRoot)
    {
        if (string.IsNullOrWhiteSpace(backupRoot)) return null;
        string root = Path.GetFullPath(backupRoot.Trim());
        string photosDir = Path.Combine(root, "Photos");
        string xraysDir = Path.Combine(root, "XRays");
        Directory.CreateDirectory(photosDir);
        Directory.CreateDirectory(xraysDir);
        return (photosDir, xraysDir);
    }

    public BridgeConfig LoadConfig()
    {
        if (!File.Exists(ConfigPath))
        {
            return new BridgeConfig();
        }
        string json = File.ReadAllText(ConfigPath);
        var cfg = JsonSerializer.Deserialize<BridgeConfig>(json) ?? new BridgeConfig();
        cfg.BridgeVersion = "1.2.0";
        return cfg;
    }

    public void SaveConfig(BridgeConfig cfg)
    {
        EnsureDirectories();
        string json = JsonSerializer.Serialize(cfg, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(ConfigPath, json);
    }
}
