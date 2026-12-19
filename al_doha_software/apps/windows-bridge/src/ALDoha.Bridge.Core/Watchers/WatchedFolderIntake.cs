using System.Security.Cryptography;
using System.Text.RegularExpressions;
using ALDoha.Bridge.Core.Imaging;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Storage;

namespace ALDoha.Bridge.Core.Watchers;

/// <summary>
/// Watches ONLY admin-configured Photo and X-Ray folders.
/// Enforces strict allowed extensions, magic bytes, 15 MB max size,
/// valid Medical ID (REG. NO) filenames, Photoshop save debounce,
/// local pre-upload compression, quarantine of invalid files, and SHA-256 overwrite detection.
/// </summary>
public sealed partial class WatchedFolderIntake : IDisposable
{
    private static readonly HashSet<string> PhotoAllowedExts = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"
    };

    private static readonly HashSet<string> XrayAllowedExts = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".pdf"
    };

    private static readonly HashSet<string> IgnoredTempExts = new(StringComparer.OrdinalIgnoreCase)
    {
        ".tmp", ".crdownload", ".part"
    };

    private static readonly HashSet<string> IgnoredSystemFiles = new(StringComparer.OrdinalIgnoreCase)
    {
        "thumbs.db", "desktop.ini"
    };

    [GeneratedRegex(@"^[A-Z0-9][A-Z0-9_-]{1,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex ValidRegNoRegex();

    private readonly BridgePaths _paths;
    private readonly OutboxStore _outbox;
    private readonly List<FileSystemWatcher> _watchers = [];
    private string? _photoDir;
    private string? _xrayDir;

    public bool IsPaused { get; private set; }
    public string? PhotoDir => _photoDir;
    public string? XrayDir => _xrayDir;
    public string? LastProcessedFile { get; private set; }
    public DateTimeOffset? LastProcessedAt { get; private set; }

    public bool PhotoFolderActive => !string.IsNullOrWhiteSpace(_photoDir) && Directory.Exists(_photoDir);
    public bool XrayFolderActive => !string.IsNullOrWhiteSpace(_xrayDir) && Directory.Exists(_xrayDir);

    public WatchedFolderIntake(BridgePaths paths, OutboxStore outbox)
    {
        _paths = paths;
        _outbox = outbox;
    }

    public void Pause() => IsPaused = true;
    public void Resume() => IsPaused = false;

    public void ConfigureFolders(string? photoDir, string? xrayDir)
    {
        string? normPhoto = string.IsNullOrWhiteSpace(photoDir) ? null : Path.GetFullPath(photoDir);
        string? normXray = string.IsNullOrWhiteSpace(xrayDir) ? null : Path.GetFullPath(xrayDir);

        if (string.Equals(_photoDir, normPhoto, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(_xrayDir, normXray, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        ClearWatchers();
        _photoDir = normPhoto;
        _xrayDir = normXray;

        TryStartWatcher("PHOTO", _photoDir);
        TryStartWatcher("XRAY", _xrayDir);
    }

    private void TryStartWatcher(string attachmentType, string? dir)
    {
        if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return;

        var watcher = new FileSystemWatcher(dir)
        {
            IncludeSubdirectories = false,
            NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size,
            EnableRaisingEvents = true,
        };
        watcher.Created += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        watcher.Changed += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        watcher.Renamed += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        _watchers.Add(watcher);
    }

    public async Task SweepOnceAsync(CancellationToken ct = default)
    {
        if (IsPaused) return;

        if (PhotoFolderActive)
        {
            foreach (string f in Directory.EnumerateFiles(_photoDir!))
            {
                ct.ThrowIfCancellationRequested();
                await ProcessFileSafeAsync("PHOTO", f, skipDebounce: true);
            }
        }
        if (XrayFolderActive)
        {
            foreach (string f in Directory.EnumerateFiles(_xrayDir!))
            {
                ct.ThrowIfCancellationRequested();
                await ProcessFileSafeAsync("XRAY", f, skipDebounce: true);
            }
        }
    }

    public async Task<bool> ProcessFileSafeAsync(string attachmentType, string fullPath, bool skipDebounce = false)
    {
        if (IsPaused) return false;

        string fileName = Path.GetFileName(fullPath);
        if (ShouldIgnoreFile(fileName))
        {
            return false;
        }

        if (!skipDebounce)
        {
            await Task.Delay(1500);
        }

        if (IsPaused || !File.Exists(fullPath)) return false;

        string ext = Path.GetExtension(fileName);
        bool isXray = string.Equals(attachmentType, "XRAY", StringComparison.OrdinalIgnoreCase);
        var allowedExts = isXray ? XrayAllowedExts : PhotoAllowedExts;
        if (!allowedExts.Contains(ext))
        {
            MoveToInvalid(fullPath, $"Disallowed {attachmentType} file extension '{ext}' in '{fileName}'");
            return false;
        }

        string regNo = ExtractRegNo(fileName);
        if (!IsValidRegNoFilename(regNo))
        {
            MoveToInvalid(fullPath, $"Invalid Medical ID filename '{fileName}'. Name file strictly as <REG_NO>.ext");
            return false;
        }

        var info = new FileInfo(fullPath);
        if (info.Length == 0)
        {
            MoveToInvalid(fullPath, $"Empty 0-byte file '{fileName}'");
            return false;
        }
        if (info.Length > ImageCompressor.MaxRawFileBytes)
        {
            MoveToInvalid(fullPath, $"File '{fileName}' exceeds 15 MB limit");
            return false;
        }

        byte[]? rawBytes = await TryReadExclusiveAsync(fullPath);
        if (rawBytes is null || rawBytes.Length == 0)
        {
            return false;
        }

        string rawHash = Convert.ToHexString(SHA256.HashData(rawBytes)).ToLowerInvariant();
        string watchedKey = $"{attachmentType}:{fullPath.ToLowerInvariant()}";
        if (string.Equals(_outbox.GetLastSyncedHash(watchedKey), rawHash, StringComparison.Ordinal))
        {
            return false; // Identical file already processed & queued
        }

        CompressedMedia compressed;
        try
        {
            compressed = ImageCompressor.CompressPhotoOrXray(attachmentType, rawBytes);
        }
        catch (Exception ex)
        {
            MoveToInvalid(fullPath, $"Invalid format '{fileName}': {ex.Message}");
            return false;
        }

        string operationId = UuidV7.NewId();
        string outboxFile = Path.Combine(_paths.OutboxDir, $"{operationId}.{compressed.Extension}");
        await File.WriteAllBytesAsync(outboxFile, compressed.Bytes);

        _outbox.Enqueue(
            operationId,
            attachmentType,
            "BRIDGE_FOLDER",
            caseId: null,
            regNo: regNo,
            localFilePath: outboxFile,
            sha256Hex: compressed.Sha256Hex,
            originalFilename: fileName);

        _outbox.SetLastSyncedHash(watchedKey, rawHash);
        LastProcessedFile = $"{attachmentType}: {fileName} -> {regNo}";
        LastProcessedAt = DateTimeOffset.UtcNow;
        return true;
    }

    public static bool ShouldIgnoreFile(string fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName)) return true;
        if (fileName.StartsWith('.') || fileName.StartsWith('~')) return true;
        if (IgnoredSystemFiles.Contains(fileName)) return true;
        string ext = Path.GetExtension(fileName);
        return IgnoredTempExts.Contains(ext);
    }

    public static string ExtractRegNo(string fileName)
    {
        return Path.GetFileNameWithoutExtension(fileName).Trim().ToUpperInvariant();
    }

    public static bool IsValidRegNoFilename(string regNo)
    {
        return !string.IsNullOrWhiteSpace(regNo) && ValidRegNoRegex().IsMatch(regNo);
    }

    private void MoveToInvalid(string fullPath, string reason)
    {
        try
        {
            Directory.CreateDirectory(_paths.FailedInvalidDir);
            string dest = Path.Combine(
                _paths.FailedInvalidDir,
                $"{DateTime.Now:yyyyMMdd_HHmmss}_{Path.GetFileName(fullPath)}");
            if (File.Exists(fullPath))
            {
                File.Move(fullPath, dest, overwrite: true);
            }
            _outbox.AddAlert("WARN", reason);
        }
        catch
        {
            // Keep service resilient if file was already removed externally
        }
    }

    private static async Task<byte[]?> TryReadExclusiveAsync(string path)
    {
        for (int attempt = 0; attempt < 5; attempt++)
        {
            try
            {
                await using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None);
                byte[] buf = new byte[fs.Length];
                int read = 0;
                while (read < buf.Length)
                {
                    int n = await fs.ReadAsync(buf.AsMemory(read, buf.Length - read));
                    if (n == 0) break;
                    read += n;
                }
                return buf;
            }
            catch (IOException)
            {
                await Task.Delay(300);
            }
        }
        return null;
    }

    private void ClearWatchers()
    {
        foreach (var w in _watchers)
        {
            w.EnableRaisingEvents = false;
            w.Dispose();
        }
        _watchers.Clear();
    }

    public void Dispose() => ClearWatchers();
}
