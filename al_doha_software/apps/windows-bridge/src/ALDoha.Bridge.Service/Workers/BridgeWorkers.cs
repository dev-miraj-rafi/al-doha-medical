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
        var secrets = _secretStore.Load();
        if (secrets is null) return (false, null, false);

        try
        {
            var res = await _api.UploadOutboxItemAsync(_config.ApiBaseUrl, secrets.ApiToken, item, ct);
            if (res.Success)
            {
                _outbox.MarkSynced(item.OperationId);
                TryDeleteLocalFile(item.LocalFilePath);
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
        if (!await _flushLock.WaitAsync(0, ct)) return;
        try
        {
            var due = _outbox.GetDuePendingItems(DateTimeOffset.UtcNow, limit: 10);
            foreach (var item in due)
            {
                ct.ThrowIfCancellationRequested();
                await TryUploadSingleAsync(item, ct);
            }
        }
        finally
        {
            _flushLock.Release();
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
        _intake.ConfigureFolders(_config.WatchedPhotoDir, _config.WatchedXrayDir);
        DateTimeOffset lastHeartbeat = DateTimeOffset.MinValue;
        DateTimeOffset lastSweep = DateTimeOffset.MinValue;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var now = DateTimeOffset.UtcNow;

                if (now - lastSweep >= TimeSpan.FromSeconds(15))
                {
                    await _intake.SweepOnceAsync(stoppingToken);
                    lastSweep = now;
                }

                await _sync.FlushDueAsync(stoppingToken);

                if (now - lastHeartbeat >= TimeSpan.FromSeconds(60))
                {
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

    private async Task SendHeartbeatAsync(CancellationToken ct)
    {
        var secrets = _secretStore.Load();
        if (secrets is null) return;

        var res = await _api.SendHeartbeatAsync(
            _config.ApiBaseUrl,
            secrets.ApiToken,
            new
            {
                bridgeVersion = _config.BridgeVersion,
                machineFingerprint = Environment.MachineName,
                slk20rConnected = _slk20r.IsDeviceConnected(),
                attendanceConnected = false,
                photoFolderActive = _intake.PhotoFolderActive,
                xrayFolderActive = _intake.XrayFolderActive,
                pendingQueueCount = _outbox.GetPendingCount(),
                lastError = _state.LastError,
            },
            ct);

        if (res is not null)
        {
            if (!string.IsNullOrWhiteSpace(res.TodayDhaka))
            {
                _attendanceCache.UpdateFromServer(res.TodayDhaka, res.MarkedTodayZkIds);
            }

            bool changed =
                !string.Equals(_config.WatchedPhotoDir, res.WatchedPhotoDir, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(_config.WatchedXrayDir, res.WatchedXrayDir, StringComparison.OrdinalIgnoreCase);

            if (changed)
            {
                _config.WatchedPhotoDir = res.WatchedPhotoDir;
                _config.WatchedXrayDir = res.WatchedXrayDir;
                _paths.SaveConfig(_config);
                _intake.ConfigureFolders(_config.WatchedPhotoDir, _config.WatchedXrayDir);
            }
        }
    }
}
