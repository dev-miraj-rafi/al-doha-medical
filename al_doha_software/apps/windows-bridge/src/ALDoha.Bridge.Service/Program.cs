using System.Collections.Concurrent;
using System.Text.Json.Serialization;
using ALDoha.Bridge.Core;
using ALDoha.Bridge.Core.Hardware;
using ALDoha.Bridge.Core.Imaging;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Security;
using ALDoha.Bridge.Core.Storage;
using ALDoha.Bridge.Core.Sync;
using ALDoha.Bridge.Core.Watchers;
using ALDoha.Bridge.Service.Workers;

var paths = new BridgePaths();
var secretStore = new DpapiSecretStore(paths.SecretsPath);

if (args.Contains("--configure", StringComparer.OrdinalIgnoreCase))
{
    var cfg = paths.LoadConfig();
    cfg.ApiBaseUrl = GetArg(args, "--api-url") ?? cfg.ApiBaseUrl;
    cfg.AllowedWebOrigin = GetArg(args, "--origin") ?? cfg.AllowedWebOrigin;
    if (GetArg(args, "--photo-dir") is { } pd) cfg.WatchedPhotoDir = pd;
    if (GetArg(args, "--xray-dir") is { } xd) cfg.WatchedXrayDir = xd;
    if (GetArg(args, "--backup-dir") is { } bd) cfg.WatchedBackupDir = bd;
    if (GetArg(args, "--max-fp-kb") is { } kbRaw && int.TryParse(kbRaw, out int kbVal))
    {
        cfg.MaxFingerprintKb = Math.Clamp(kbVal, 20, 200);
    }

    string? apiToken = GetArg(args, "--token");
    string? captureSecret = GetArg(args, "--capture-secret");
    if (string.IsNullOrWhiteSpace(apiToken) || string.IsNullOrWhiteSpace(captureSecret))
    {
        Console.Error.WriteLine("ERROR: --token and --capture-secret are required with --configure.");
        return 1;
    }

    if (!WatchedFolderIntake.TryValidateDistinctPaths(
            cfg.WatchedPhotoDir,
            cfg.WatchedXrayDir,
            cfg.WatchedBackupDir,
            out string? pathErr))
    {
        Console.Error.WriteLine($"ERROR: {pathErr}");
        return 1;
    }

    if (!string.IsNullOrWhiteSpace(cfg.WatchedBackupDir))
    {
        BridgePaths.EnsureBackupSubfolders(cfg.WatchedBackupDir);
    }

    paths.SaveConfig(cfg);
    secretStore.Save(new BridgeSecrets(apiToken, captureSecret));
    Console.WriteLine($"AL Doha Bridge configured cleanly at {paths.RootDir} (DPAPI encrypted).");
    return 0;
}

var config = paths.LoadConfig();

var builder = WebApplication.CreateBuilder(args);
builder.Host.UseWindowsService(opts => opts.ServiceName = "AL Doha Bridge");
builder.WebHost.UseUrls(config.LoopbackListenUrl);

builder.Services.AddCors(opts =>
{
    opts.AddPolicy("ClinicWebOnly", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
              {
                  if (string.IsNullOrWhiteSpace(origin)) return false;
                  var norm = origin.TrimEnd('/');
                  if (norm.Equals(config.AllowedWebOrigin.TrimEnd('/'), StringComparison.OrdinalIgnoreCase)) return true;
                  if (norm.Equals("http://localhost:5173", StringComparison.OrdinalIgnoreCase)) return true;
                  if (norm.Equals("http://127.0.0.1:5173", StringComparison.OrdinalIgnoreCase)) return true;
                  if (norm.Equals("https://al-doha-medical-portal.vercel.app", StringComparison.OrdinalIgnoreCase)) return true;
                  if (Uri.TryCreate(norm, UriKind.Absolute, out var uri) &&
                      uri.Scheme == Uri.UriSchemeHttps &&
                      uri.Host.EndsWith(".vercel.app", StringComparison.OrdinalIgnoreCase))
                  {
                      return true;
                  }
                  return false;
              })
              .WithMethods("GET", "POST", "OPTIONS")
              .WithHeaders("Content-Type");
    });
});

builder.Services.AddSingleton(paths);
builder.Services.AddSingleton(config);
builder.Services.AddSingleton(secretStore);
builder.Services.AddSingleton(new OutboxStore(paths.DbPath));
builder.Services.AddSingleton<WatchedFolderIntake>();
builder.Services.AddSingleton<Slk20rCaptureAdapter>();
builder.Services.AddSingleton<OnceDailyAttendanceCache>();
builder.Services.AddSingleton<BridgeRuntimeState>();
builder.Services.AddSingleton<PendingCaptureStore>();
builder.Services.AddHttpClient<BridgeApiClient>(client => client.Timeout = TimeSpan.FromSeconds(25));
builder.Services.AddSingleton<OutboxSyncCoordinator>();
builder.Services.AddSingleton<BridgeBackgroundWorker>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<BridgeBackgroundWorker>());

var app = builder.Build();
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Headers.ContainsKey("Access-Control-Request-Private-Network"))
    {
        ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
    }
    await next();
});
app.UseCors("ClinicWebOnly");

app.MapGet("/health", (
    BridgeConfig cfg,
    OutboxStore outbox,
    WatchedFolderIntake intake,
    Slk20rCaptureAdapter slk20r,
    BridgeRuntimeState state) =>
{
    return Results.Ok(new
    {
        status = state.DisabledByAdmin ? "disabled" : "ok",
        disabledByAdmin = state.DisabledByAdmin,
        bridgeVersion = cfg.BridgeVersion,
        hostName = state.HostName,
        localIp = BridgeRuntimeState.GetPrimaryLocalIpv4(),
        slk20rConnected = slk20r.IsDeviceConnected(),
        maxFingerprintKb = cfg.MaxFingerprintKb,
        pendingQueueCount = outbox.GetPendingCount(),
        photoFolderActive = intake.PhotoFolderActive,
        xrayFolderActive = intake.XrayFolderActive,
        watchedPhotoDir = intake.PhotoDir,
        watchedXrayDir = intake.XrayDir,
        watchedBackupDir = intake.BackupDir,
        watcherPaused = intake.IsPaused,
        lastProcessedFile = intake.LastProcessedFile,
        lastProcessedAt = intake.LastProcessedAt?.ToString("O"),
        lastSyncAt = state.LastSyncAt?.ToString("O"),
        lastError = state.LastError,
        recentAlerts = outbox.GetRecentAlerts(10),
    });
});

app.MapPost("/reload-config", (BridgeBackgroundWorker worker, WatchedFolderIntake intake) =>
{
    worker.ReloadFromDisk();
    return Results.Ok(new
    {
        ok = true,
        watchedPhotoDir = intake.PhotoDir,
        watchedXrayDir = intake.XrayDir,
        watchedBackupDir = intake.BackupDir,
        watcherPaused = intake.IsPaused,
    });
});

app.MapPost("/retry-sync", async (OutboxSyncCoordinator sync, OutboxStore outbox, CancellationToken ct) =>
{
    await sync.FlushDueAsync(ct);
    return Results.Ok(new { ok = true, pendingQueueCount = outbox.GetPendingCount() });
});

app.MapPost("/watcher/scan-now", async (
    WatchedFolderIntake intake,
    OutboxSyncCoordinator sync,
    OutboxStore outbox,
    CancellationToken ct) =>
{
    if (intake.IsPaused)
    {
        return Results.BadRequest(new { error = "Folder watcher is paused. Resume before scanning." });
    }
    await intake.SweepOnceAsync(ct);
    await sync.FlushDueAsync(ct);
    return Results.Ok(new
    {
        ok = true,
        pendingQueueCount = outbox.GetPendingCount(),
        lastProcessedFile = intake.LastProcessedFile,
        lastProcessedAt = intake.LastProcessedAt?.ToString("O"),
    });
});

app.MapPost("/watcher/pause", (WatchedFolderIntake intake) =>
{
    intake.Pause();
    return Results.Ok(new { ok = true, watcherPaused = intake.IsPaused });
});

app.MapPost("/watcher/resume", (WatchedFolderIntake intake) =>
{
    intake.Resume();
    return Results.Ok(new { ok = true, watcherPaused = intake.IsPaused });
});

// 2-step Dashboard Fingerprint Capture: Preview in memory (never uploaded until Save is clicked)
app.MapPost("/capture-preview", async (
    CaptureRequest req,
    BridgeConfig cfg,
    DpapiSecretStore store,
    Slk20rCaptureAdapter slk20r,
    PendingCaptureStore pendingStore,
    CancellationToken ct) =>
{
    var secrets = store.Load();
    if (secrets is null)
    {
        return Results.Problem("Bridge is not configured with DPAPI credentials.", statusCode: 503);
    }

    if (!CaptureTicketVerifier.TryVerify(
            req.CaptureTicket ?? "",
            secrets.CaptureSecret,
            DateTimeOffset.UtcNow,
            out var payload,
            out _) || payload is null)
    {
        return Results.Unauthorized();
    }

    try
    {
        var png = await slk20r.CapturePngAsync(25, cfg.MaxFingerprintKb, ct);
        string previewId = pendingStore.Add(payload.CaseId, payload.RegNo, png);

        return Results.Ok(new
        {
            ok = true,
            previewId,
            caseId = payload.CaseId,
            regNo = payload.RegNo,
            sha256Hex = png.Sha256Hex,
            widthPx = png.WidthPx,
            heightPx = png.HeightPx,
            byteSize = png.Bytes.Length,
            sizeKb = Math.Round(png.Bytes.Length / 1024.0, 1),
            maxTargetKb = cfg.MaxFingerprintKb,
            previewBase64Png = Convert.ToBase64String(png.Bytes),
            templatesExtracted = false,
        });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/capture-commit", async (
    PreviewActionRequest req,
    PendingCaptureStore pendingStore,
    BridgePaths bp,
    OutboxStore outbox,
    OutboxSyncCoordinator sync,
    CancellationToken ct) =>
{
    if (!pendingStore.TryTake(req.PreviewId ?? "", out var pending) || pending is null)
    {
        return Results.NotFound(new { error = "Capture preview expired or not found. Please capture again." });
    }

    try
    {
        string opId = UuidV7.NewId();
        string outboxFile = Path.Combine(bp.OutboxDir, $"{opId}.png");
        await File.WriteAllBytesAsync(outboxFile, pending.Media.Bytes, ct);

        outbox.Enqueue(
            opId,
            "FINGERPRINT",
            "BRIDGE_SLK20R",
            pending.CaseId,
            pending.RegNo,
            outboxFile,
            pending.Media.Sha256Hex,
            $"{pending.RegNo}.png");

        var item = new OutboxItem(
            opId,
            "FINGERPRINT",
            "BRIDGE_SLK20R",
            pending.CaseId,
            pending.RegNo,
            outboxFile,
            pending.Media.Sha256Hex,
            $"{pending.RegNo}.png",
            0,
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow,
            "PENDING",
            null);

        var (synced, versionId, staged) = await sync.TryUploadSingleAsync(item, ct);

        return Results.Ok(new
        {
            ok = true,
            operationId = opId,
            caseId = pending.CaseId,
            regNo = pending.RegNo,
            sha256Hex = pending.Media.Sha256Hex,
            byteSize = pending.Media.Bytes.Length,
            sizeKb = Math.Round(pending.Media.Bytes.Length / 1024.0, 1),
            synced,
            staged,
            attachmentVersionId = versionId,
        });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/capture-discard", (PreviewActionRequest req, PendingCaptureStore pendingStore) =>
{
    pendingStore.Discard(req.PreviewId ?? "");
    return Results.Ok(new { ok = true });
});

// Backward-compatible single-step capture endpoint
app.MapPost("/capture", async (
    CaptureRequest req,
    BridgeConfig cfg,
    DpapiSecretStore store,
    Slk20rCaptureAdapter slk20r,
    BridgePaths bp,
    OutboxStore outbox,
    OutboxSyncCoordinator sync,
    CancellationToken ct) =>
{
    var secrets = store.Load();
    if (secrets is null)
    {
        return Results.Problem("Bridge is not configured with DPAPI credentials.", statusCode: 503);
    }

    if (!CaptureTicketVerifier.TryVerify(
            req.CaptureTicket ?? "",
            secrets.CaptureSecret,
            DateTimeOffset.UtcNow,
            out var payload,
            out _) || payload is null)
    {
        return Results.Unauthorized();
    }

    try
    {
        var png = await slk20r.CapturePngAsync(25, cfg.MaxFingerprintKb, ct);
        string opId = UuidV7.NewId();
        string outboxFile = Path.Combine(bp.OutboxDir, $"{opId}.png");
        await File.WriteAllBytesAsync(outboxFile, png.Bytes, ct);

        outbox.Enqueue(
            opId,
            "FINGERPRINT",
            "BRIDGE_SLK20R",
            payload.CaseId,
            payload.RegNo,
            outboxFile,
            png.Sha256Hex,
            $"{payload.RegNo}.png");

        var item = new OutboxItem(
            opId,
            "FINGERPRINT",
            "BRIDGE_SLK20R",
            payload.CaseId,
            payload.RegNo,
            outboxFile,
            png.Sha256Hex,
            $"{payload.RegNo}.png",
            0,
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow,
            "PENDING",
            null);

        var (synced, versionId, staged) = await sync.TryUploadSingleAsync(item, ct);

        return Results.Ok(new
        {
            ok = true,
            operationId = opId,
            caseId = payload.CaseId,
            regNo = payload.RegNo,
            sha256Hex = png.Sha256Hex,
            widthPx = png.WidthPx,
            heightPx = png.HeightPx,
            byteSize = png.Bytes.Length,
            sizeKb = Math.Round(png.Bytes.Length / 1024.0, 1),
            synced,
            staged,
            attachmentVersionId = versionId,
            previewBase64Png = Convert.ToBase64String(png.Bytes),
            templatesExtracted = false,
        });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.Run();
return 0;

static string? GetArg(string[] args, string flag)
{
    for (int i = 0; i < args.Length - 1; i++)
    {
        if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase))
            return args[i + 1];
    }
    return null;
}

internal sealed record PendingCapture(
    string PreviewId,
    string? CaseId,
    string RegNo,
    CompressedMedia Media,
    DateTimeOffset CreatedAt);

internal sealed class PendingCaptureStore
{
    private readonly ConcurrentDictionary<string, PendingCapture> _items = new();
    private static readonly TimeSpan Ttl = TimeSpan.FromMinutes(5);

    public string Add(string? caseId, string regNo, CompressedMedia media)
    {
        CleanupExpired();
        while (_items.Count >= 5)
        {
            var oldest = _items.Values.OrderBy(i => i.CreatedAt).FirstOrDefault();
            if (oldest is null) break;
            _items.TryRemove(oldest.PreviewId, out _);
        }

        string id = UuidV7.NewId();
        _items[id] = new PendingCapture(id, caseId, regNo, media, DateTimeOffset.UtcNow);
        return id;
    }

    public bool TryTake(string previewId, out PendingCapture? capture)
    {
        CleanupExpired();
        if (_items.TryRemove(previewId, out var found) && DateTimeOffset.UtcNow - found.CreatedAt <= Ttl)
        {
            capture = found;
            return true;
        }
        capture = null;
        return false;
    }

    public void Discard(string previewId)
    {
        _items.TryRemove(previewId, out _);
    }

    private void CleanupExpired()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var kv in _items)
        {
            if (now - kv.Value.CreatedAt > Ttl)
            {
                _items.TryRemove(kv.Key, out _);
            }
        }
    }
}

internal sealed class CaptureRequest
{
    [JsonPropertyName("captureTicket")]
    public string? CaptureTicket { get; set; }
}

internal sealed class PreviewActionRequest
{
    [JsonPropertyName("previewId")]
    public string? PreviewId { get; set; }
}
