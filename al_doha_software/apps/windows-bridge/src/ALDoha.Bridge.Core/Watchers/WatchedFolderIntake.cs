using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using ALDoha.Bridge.Core.Imaging;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Storage;

namespace ALDoha.Bridge.Core.Watchers;

/// <summary>
/// Watches ONLY admin-configured Photo and X-Ray folders.
/// Enforces strict allowed extensions, magic bytes, 15 MB max size,
/// valid Medical ID (REG. NO) filenames, per-file concurrency locking,
/// Photoshop save debounce, local pre-upload compression, quarantine of invalid files,
/// SHA-256 duplicate/overwrite detection, and auto-creation of Photos & XRays backup subfolders.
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

    [GeneratedRegex(@"^[A-Z0-9][A-Z0-9._-]{1,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex ValidRegNoRegex();

    private readonly BridgePaths _paths;
    private readonly OutboxStore _outbox;
    private readonly List<FileSystemWatcher> _watchers = [];
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _fileLocks = new(StringComparer.OrdinalIgnoreCase);
    private readonly object _watcherGate = new();
    private string? _photoDir;
    private string? _xrayDir;
    private string? _backupDir;

    public bool IsPaused { get; private set; }
    public string? PhotoDir => _photoDir;
    public string? XrayDir => _xrayDir;
    public string? BackupDir => _backupDir;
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

    public static bool TryValidateDistinctPaths(
        string? photoDir,
        string? xrayDir,
        string? backupDir,
        out string? errorMessage)
    {
        var entries = new List<(string Label, string Norm)>();
        void AddIfSet(string label, string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return;
            string norm = Path.GetFullPath(raw.Trim()).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            entries.Add((label, norm));
        }

        AddIfSet("Photo folder", photoDir);
        AddIfSet("X-Ray folder", xrayDir);
        AddIfSet("Backup folder", backupDir);

        for (int i = 0; i < entries.Count; i++)
        {
            for (int j = i + 1; j < entries.Count; j++)
            {
                var a = entries[i];
                var b = entries[j];
                if (string.Equals(a.Norm, b.Norm, StringComparison.OrdinalIgnoreCase))
                {
                    errorMessage = $"{a.Label} and {b.Label} cannot be the same directory.";
                    return false;
                }
                string sep = Path.DirectorySeparatorChar.ToString();
                if (a.Norm.StartsWith(b.Norm + sep, StringComparison.OrdinalIgnoreCase) ||
                    b.Norm.StartsWith(a.Norm + sep, StringComparison.OrdinalIgnoreCase))
                {
                    errorMessage = $"{a.Label} and {b.Label} cannot be nested inside each other.";
                    return false;
                }
            }
        }

        errorMessage = null;
        return true;
    }

    public void ConfigureFolders(string? photoDir, string? xrayDir, string? backupDir = null)
    {
        string? normPhoto = string.IsNullOrWhiteSpace(photoDir) ? null : Path.GetFullPath(photoDir.Trim());
        string? normXray = string.IsNullOrWhiteSpace(xrayDir) ? null : Path.GetFullPath(xrayDir.Trim());
        string? normBackup = string.IsNullOrWhiteSpace(backupDir) ? null : Path.GetFullPath(backupDir.Trim());

        if (!TryValidateDistinctPaths(normPhoto, normXray, normBackup, out string? conflictErr))
        {
            _outbox.AddAlert("WARN", conflictErr ?? "Conflicting watched folder configuration ignored.");
            return;
        }

        if (normBackup is not null)
        {
            try
            {
                BridgePaths.EnsureBackupSubfolders(normBackup);
            }
            catch (Exception ex)
            {
                _outbox.AddAlert("WARN", $"Unable to create Backup Photos/XRays subfolders: {ex.Message}");
            }
        }

        lock (_watcherGate)
        {
            bool dirsChanged =
                !string.Equals(_photoDir, normPhoto, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(_xrayDir, normXray, StringComparison.OrdinalIgnoreCase);

            _backupDir = normBackup;
            if (!dirsChanged && _watchers.Count > 0)
            {
                return;
            }

            ClearWatchersLocked();
            _photoDir = normPhoto;
            _xrayDir = normXray;

            TryStartWatcherLocked("PHOTO", _photoDir);
            TryStartWatcherLocked("XRAY", _xrayDir);
        }
    }

    private void RebuildWatchers()
    {
        lock (_watcherGate)
        {
            ClearWatchersLocked();
            TryStartWatcherLocked("PHOTO", _photoDir);
            TryStartWatcherLocked("XRAY", _xrayDir);
        }
    }

    private void TryStartWatcherLocked(string attachmentType, string? dir)
    {
        if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return;

        var watcher = new FileSystemWatcher(dir)
        {
            IncludeSubdirectories = false,
            NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size,
            InternalBufferSize = 65536,
            EnableRaisingEvents = true,
        };
        watcher.Created += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        watcher.Changed += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        watcher.Renamed += (_, e) => _ = ProcessFileSafeAsync(attachmentType, e.FullPath);
        watcher.Error += (_, _) =>
        {
            _outbox.AddAlert("WARN", $"{attachmentType} folder watcher recovered after buffer/folder event.");
            RebuildWatchers();
        };
        _watchers.Add(watcher);
    }

    public async Task SweepOnceAsync(CancellationToken ct = default)
    {
        if (IsPaused) return;

        // Auto-reattach watchers if folders appeared after service start
        lock (_watcherGate)
        {
            int expected = (PhotoFolderActive ? 1 : 0) + (XrayFolderActive ? 1 : 0);
            if (expected > 0 && _watchers.Count < expected)
            {
                ClearWatchersLocked();
                TryStartWatcherLocked("PHOTO", _photoDir);
                TryStartWatcherLocked("XRAY", _xrayDir);
            }
        }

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

        // Per-file single-flight lock prevents Created + Changed + Sweep from queueing duplicates
        var fileLock = _fileLocks.GetOrAdd(fullPath, _ => new SemaphoreSlim(1, 1));
        await fileLock.WaitAsync();
        try
        {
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

            if (_outbox.HasPendingDuplicate(attachmentType, regNo, compressed.Sha256Hex))
            {
                _outbox.SetLastSyncedHash(watchedKey, rawHash);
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
                originalFilename: fileName,
                sourceFilePath: fullPath);

            _outbox.SetLastSyncedHash(watchedKey, rawHash);
            LastProcessedFile = $"{attachmentType}: {fileName} -> {regNo}";
            LastProcessedAt = DateTimeOffset.UtcNow;
            return true;
        }
        finally
        {
            fileLock.Release();
        }
    }

    public static string? MoveSourceFileToBackup(string? sourceFilePath, string attachmentType, string? backupRootDir)
    {
        if (string.IsNullOrWhiteSpace(sourceFilePath) || string.IsNullOrWhiteSpace(backupRootDir))
            return null;
        if (!File.Exists(sourceFilePath))
            return null;

        var dirs = BridgePaths.EnsureBackupSubfolders(backupRootDir);
        if (dirs is null) return null;

        string targetFolder = string.Equals(attachmentType, "XRAY", StringComparison.OrdinalIgnoreCase)
            ? dirs.Value.XraysBackupDir
            : dirs.Value.PhotosBackupDir;

        string fileName = Path.GetFileName(sourceFilePath);
        string destPath = Path.Combine(targetFolder, fileName);
        if (File.Exists(destPath))
        {
            string stem = Path.GetFileNameWithoutExtension(fileName);
            string ext = Path.GetExtension(fileName);
            destPath = Path.Combine(targetFolder, $"{stem}_{DateTime.Now:yyyyMMdd_HHmmss}{ext}");
        }

        File.Move(sourceFilePath, destPath, overwrite: false);
        return destPath;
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

    private void ClearWatchersLocked()
    {
        foreach (var w in _watchers)
        {
            w.EnableRaisingEvents = false;
            w.Dispose();
        }
        _watchers.Clear();
    }

    public void Dispose()
    {
        lock (_watcherGate)
        {
            ClearWatchersLocked();
        }
        foreach (var kv in _fileLocks)
        {
            kv.Value.Dispose();
        }
        _fileLocks.Clear();
    }
}
