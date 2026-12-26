using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using ALDoha.Bridge.Core.Hardware;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Security;
using ALDoha.Bridge.Core.Storage;
using ALDoha.Bridge.Core.Sync;
using ALDoha.Bridge.Core.Watchers;

namespace ALDoha.Bridge.Service.Workers;

public sealed class BridgeRuntimeState
{
    public string? LastError { get; set; }
    public DateTimeOffset? LastSyncAt { get; set; }
    public bool DisabledByAdmin { get; set; }
    public string HostName { get; } = Environment.MachineName;
    public string OsVersion { get; } = RuntimeInformation.OSDescription;

    public static string? GetPrimaryLocalIpv4()
    {
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)
                    continue;

                var ipProps = ni.GetIPProperties();
                if (ipProps.GatewayAddresses.Count == 0) continue;

                foreach (var ua in ipProps.UnicastAddresses)
                {
                    if (ua.Address.AddressFamily == AddressFamily.InterNetwork &&
                        !IPAddress.IsLoopback(ua.Address))
                    {
                        return ua.Address.ToString();
                    }
                }
            }

            foreach (var addr in Dns.GetHostAddresses(Dns.GetHostName()))
            {
                if (addr.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(addr))
                {
                    return addr.ToString();
                }
            }
        }
        catch
        {
            // ignore network probe errors
        }
        return null;
    }
}

public sealed class OutboxSyncCoordinator
{
    private readonly BridgePaths _paths;
    private readonly BridgeConfig _config;
    private readonly DpapiSecretStore _secretStore;
    private readonly OutboxStore _outbox;
    private readonly BridgeApiClient _api;
    private readonly BridgeRuntimeState _state;
    private readonly SemaphoreSlim _flushLock = new(1, 1);

    // Wait 90 seconds (1.5 minutes) after verified VPS upload before moving original from watched folder to Backup
    public static readonly TimeSpan BackupMoveGraceDelay = TimeSpan.FromSeconds(90);

    public OutboxSyncCoordinator(
        BridgePaths paths,
        BridgeConfig config,
        DpapiSecretStore secretStore,
        OutboxStore outbox,
        BridgeApiClient api,
        BridgeRuntimeState state)
    {
        _paths = paths;
        _config = config;
        _secretStore = secretStore;
        _outbox = outbox;
        _api = api;
        _state = state;
    }

    public async Task<(bool Synced, string? VersionId, bool Staged)> TryUploadSingleAsync(
        OutboxItem item,
        CancellationToken ct = default)
    {
        if (_state.DisabledByAdmin) return (false, null, false);

        var secrets = _secretStore.Load();
        if (secrets is null) return (false, null, false);

        try
        {
            var res = await _api.UploadOutboxItemAsync(_config.ApiBaseUrl, secrets.ApiToken, item, ct);
            if (res.Revoked)
            {
                _state.DisabledByAdmin = true;
                _state.LastError = res.ErrorMessage;
                return (false, null, false);
            }

            if (res.Success)
            {
                TryDeleteLocalFile(item.LocalFilePath);
                bool shouldScheduleBackupMove =
                    string.Equals(item.Source, "BRIDGE_FOLDER", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrWhiteSpace(item.SourceFilePath) &&
                    !string.IsNullOrWhiteSpace(_config.WatchedBackupDir);

                if (shouldScheduleBackupMove)
                {
                    _outbox.MarkSyncedAwaitingMove(item.OperationId, DateTimeOffset.UtcNow.Add(BackupMoveGraceDelay));
                }
                else
                {
                    _outbox.MarkSynced(item.OperationId);
                }

                _state.LastSyncAt = DateTimeOffset.UtcNow;
                _state.LastError = null;
                return (true, res.AttachmentVersionId, res.Staged);
            }

            if (res.CaseNotFound && DateTimeOffset.UtcNow - item.CreatedAt > TimeSpan.FromHours(24))
            {
                MoveToUnmatched(item);
                return (false, null, false);
            }

            if (res.PermanentFailure)
            {
                _outbox.MarkFailed(item.OperationId, res.ErrorMessage ?? "Permanent upload failure");
                _state.LastError = res.ErrorMessage;
                return (false, null, false);
            }

            _outbox.ScheduleRetry(item.OperationId, item.RetryCount, res.ErrorMessage ?? "Retry", res.CaseNotFound);
            _state.LastError = res.ErrorMessage;
            return (false, null, false);
        }
        catch (Exception ex)
        {
            _outbox.ScheduleRetry(item.OperationId, item.RetryCount, ex.Message, isCaseNotFound: false);
            _state.LastError = ex.Message;
            return (false, null, false);
        }
    }

    public async Task FlushDueAsync(CancellationToken ct = default)
    {
        if (_state.DisabledByAdmin) return;
        if (!await _flushLock.WaitAsync(0, ct)) return;
        try
        {
            var due = _outbox.GetDuePendingItems(DateTimeOffset.UtcNow, limit: 10);
            foreach (var item in due)
            {
                ct.ThrowIfCancellationRequested();
                if (_state.DisabledByAdmin) break;
                await TryUploadSingleAsync(item, ct);
            }
        }
        finally
        {
            _flushLock.Release();
        }
    }

    public void FlushDueBackupMoves()
    {
        if (string.IsNullOrWhiteSpace(_config.WatchedBackupDir)) return;

        var dueMoves = _outbox.GetDueBackupMoves(DateTimeOffset.UtcNow, limit: 20);
        foreach (var item in dueMoves)
        {
            if (string.IsNullOrWhiteSpace(item.SourceFilePath) || !File.Exists(item.SourceFilePath))
            {
                _outbox.MarkSynced(item.OperationId);
                continue;
            }

            // If user modified the file during the 90s grace window, skip moving under this older sync record
            try
            {
                string watchedKey = $"{item.AttachmentType}:{item.SourceFilePath.ToLowerInvariant()}";
                string? lastHash = _outbox.GetLastSyncedHash(watchedKey);
                byte[] currentBytes = File.ReadAllBytes(item.SourceFilePath);
                string currentHash = Convert.ToHexString(SHA256.HashData(currentBytes)).ToLowerInvariant();
                if (!string.IsNullOrWhiteSpace(lastHash) &&
                    !string.Equals(lastHash, currentHash, StringComparison.Ordinal))
                {
                    _outbox.MarkSynced(item.OperationId);
                    continue;
                }
            }
            catch
            {
                // If file is momentarily locked by Photoshop, try again on next tick
                continue;
            }

            TryMoveSourceToBackup(item);
            _outbox.MarkSynced(item.OperationId);
        }
    }

    private void TryMoveSourceToBackup(OutboxItem item)
    {
        if (!string.Equals(item.Source, "BRIDGE_FOLDER", StringComparison.OrdinalIgnoreCase)) return;
        if (string.IsNullOrWhiteSpace(item.SourceFilePath) || string.IsNullOrWhiteSpace(_config.WatchedBackupDir))
            return;

        try
        {
            WatchedFolderIntake.MoveSourceFileToBackup(
                item.SourceFilePath,
                item.AttachmentType,
                _config.WatchedBackupDir);
        }
        catch (Exception ex)
        {
            _outbox.AddAlert("WARN", $"Uploaded {item.OriginalFilename}, but backup move failed: {ex.Message}");
        }
    }

    private void MoveToUnmatched(OutboxItem item)
    {
        try
        {
            Directory.CreateDirectory(_paths.FailedUnmatchedDir);
            string dest = Path.Combine(
                _paths.FailedUnmatchedDir,
                $"{item.RegNo ?? "UNKNOWN"}_{Path.GetFileName(item.LocalFilePath)}");
            if (File.Exists(item.LocalFilePath))
            {
                File.Move(item.LocalFilePath, dest, overwrite: true);
            }
            _outbox.MarkFailed(item.OperationId, "Unmatched REG. NO after 24 hours");
            _outbox.AddAlert("WARN", $"Unmatched file after 24h: {item.OriginalFilename}");
        }
        catch
        {
            // ignore
        }
    }

    private static void TryDeleteLocalFile(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch
        {
            // ignore
        }
    }
}

public sealed class BridgeBackgroundWorker : BackgroundService
{
    private readonly BridgePaths _paths;
    private readonly BridgeConfig _config;
    private readonly DpapiSecretStore _secretStore;
    private readonly OutboxStore _outbox;
    private readonly WatchedFolderIntake _intake;
    private readonly Slk20rCaptureAdapter _slk20r;
    private readonly OnceDailyAttendanceCache _attendanceCache;
    private readonly BridgeApiClient _api;
    private readonly OutboxSyncCoordinator _sync;
    private readonly BridgeRuntimeState _state;
    private volatile bool _heartbeatNow;

    public BridgeBackgroundWorker(
        BridgePaths paths,
        BridgeConfig config,
        DpapiSecretStore secretStore,
        OutboxStore outbox,
        WatchedFolderIntake intake,
        Slk20rCaptureAdapter slk20r,
        OnceDailyAttendanceCache attendanceCache,
        BridgeApiClient api,
        OutboxSyncCoordinator sync,
        BridgeRuntimeState state)
    {
        _paths = paths;
        _config = config;
        _secretStore = secretStore;
        _outbox = outbox;
        _intake = intake;
        _slk20r = slk20r;
        _attendanceCache = attendanceCache;
        _api = api;
        _sync = sync;
        _state = state;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        ApplyLocalConfig();
        DateTimeOffset lastHeartbeat = DateTimeOffset.MinValue;
        DateTimeOffset lastSweep = DateTimeOffset.MinValue;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var now = DateTimeOffset.UtcNow;

                if (!_state.DisabledByAdmin)
                {
                    if (now - lastSweep >= TimeSpan.FromSeconds(15))
                    {
                        await _intake.SweepOnceAsync(stoppingToken);
                        lastSweep = now;
                    }

                    await _sync.FlushDueAsync(stoppingToken);
                    _sync.FlushDueBackupMoves();
                }

                var hbInterval = _state.DisabledByAdmin
                    ? TimeSpan.FromSeconds(30)
                    : TimeSpan.FromSeconds(15);

                if (_heartbeatNow || now - lastHeartbeat >= hbInterval)
                {
                    _heartbeatNow = false;
                    await SendHeartbeatAsync(stoppingToken);
                    lastHeartbeat = now;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _state.LastError = ex.Message;
            }

            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }
    }

    public void ReloadFromDisk()
    {
        var fresh = _paths.LoadConfig();
        _config.ApiBaseUrl = fresh.ApiBaseUrl;
        _config.AllowedWebOrigin = fresh.AllowedWebOrigin;
        _config.WatchedPhotoDir = fresh.WatchedPhotoDir;
        _config.WatchedXrayDir = fresh.WatchedXrayDir;
        _config.WatchedBackupDir = fresh.WatchedBackupDir;
        _config.WatcherPaused = fresh.WatcherPaused;
        _config.MaxFingerprintKb = fresh.MaxFingerprintKb;
        _state.DisabledByAdmin = false;
        _state.LastError = null;
        ApplyLocalConfig();
        _heartbeatNow = true;
    }

    private void ApplyLocalConfig()
    {
        _intake.ConfigureFolders(
            _config.WatchedPhotoDir,
            _config.WatchedXrayDir,
            _config.WatchedBackupDir);

        if (_config.WatcherPaused) _intake.Pause();
        else _intake.Resume();
    }

    private async Task SendHeartbeatAsync(CancellationToken ct)
    {
        var secrets = _secretStore.Load();
        if (secrets is null) return;

        var alerts = _outbox.GetRecentAlerts(8)
            .Select(a => new { level = a.Level, message = a.Message, createdAt = a.CreatedAt })
            .ToList();

        var hb = await _api.SendHeartbeatAsync(
            _config.ApiBaseUrl,
            secrets.ApiToken,
            new
            {
                bridgeVersion = _config.BridgeVersion,
                machineFingerprint = _state.HostName,
                hostName = _state.HostName,
                localIp = BridgeRuntimeState.GetPrimaryLocalIpv4(),
                osVersion = _state.OsVersion,
                slk20rConnected = _slk20r.IsDeviceConnected(),
                attendanceConnected = false,
                photoFolderActive = _intake.PhotoFolderActive,
                xrayFolderActive = _intake.XrayFolderActive,
                watcherPaused = _intake.IsPaused,
                watchedPhotoDir = _config.WatchedPhotoDir,
                watchedXrayDir = _config.WatchedXrayDir,
                watchedBackupDir = _config.WatchedBackupDir,
                pendingQueueCount = _outbox.GetPendingCount(),
                lastProcessedFile = _intake.LastProcessedFile,
                lastProcessedAt = _intake.LastProcessedAt?.ToString("O"),
                recentAlerts = alerts,
                lastError = _state.LastError,
            },
            ct);

        if (hb.Revoked)
        {
            if (!_state.DisabledByAdmin)
            {
                _outbox.AddAlert("WARN", "Bridge workstation was disabled/stopped by Super Admin.");
            }
            _state.DisabledByAdmin = true;
            _state.LastError = hb.ErrorMessage;
            _intake.Pause();
            return;
        }

        if (hb.Data is null)
        {
            if (!string.IsNullOrWhiteSpace(hb.ErrorMessage))
                _state.LastError = hb.ErrorMessage;
            return;
        }

        var res = hb.Data;
        if (_state.DisabledByAdmin)
        {
            _state.DisabledByAdmin = false;
            _state.LastError = null;
            _outbox.AddAlert("INFO", "Bridge workstation re-enabled by Super Admin.");
        }

        if (!string.IsNullOrWhiteSpace(res.TodayDhaka))
        {
            _attendanceCache.UpdateFromServer(res.TodayDhaka, res.MarkedTodayZkIds);
        }

        bool configChanged =
            !string.Equals(_config.WatchedPhotoDir, res.WatchedPhotoDir, StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(_config.WatchedXrayDir, res.WatchedXrayDir, StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(_config.WatchedBackupDir, res.WatchedBackupDir, StringComparison.OrdinalIgnoreCase) ||
            _config.WatcherPaused != res.WatcherPaused;

        if (configChanged)
        {
            _config.WatchedPhotoDir = res.WatchedPhotoDir;
            _config.WatchedXrayDir = res.WatchedXrayDir;
            _config.WatchedBackupDir = res.WatchedBackupDir;
            _config.WatcherPaused = res.WatcherPaused;
            _paths.SaveConfig(_config);
            ApplyLocalConfig();
        }

        if (res.ScanNowRequested && !_intake.IsPaused)
        {
            await _intake.SweepOnceAsync(ct);
            await _sync.FlushDueAsync(ct);
        }
    }
}
