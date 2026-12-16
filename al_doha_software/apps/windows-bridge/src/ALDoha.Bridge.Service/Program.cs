using System.Text.Json.Serialization;
using ALDoha.Bridge.Core;
using ALDoha.Bridge.Core.Hardware;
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

    string? apiToken = GetArg(args, "--token");
    string? captureSecret = GetArg(args, "--capture-secret");
    if (string.IsNullOrWhiteSpace(apiToken) || string.IsNullOrWhiteSpace(captureSecret))
    {
        Console.Error.WriteLine("ERROR: --token and --capture-secret are required with --configure.");
        return 1;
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
        policy.WithOrigins(config.AllowedWebOrigin)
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
builder.Services.AddSingleton<BridgeRuntimeState>();
builder.Services.AddHttpClient<BridgeApiClient>(client => client.Timeout = TimeSpan.FromSeconds(25));
builder.Services.AddSingleton<OutboxSyncCoordinator>();
builder.Services.AddHostedService<BridgeBackgroundWorker>();

var app = builder.Build();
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
        status = "ok",
        bridgeVersion = cfg.BridgeVersion,
        slk20rConnected = slk20r.IsDeviceConnected(),
        pendingQueueCount = outbox.GetPendingCount(),
        photoFolderActive = intake.PhotoFolderActive,
        xrayFolderActive = intake.XrayFolderActive,
        lastSyncAt = state.LastSyncAt?.ToString("O"),
        lastError = state.LastError,
    });
});

app.MapPost("/retry-sync", async (OutboxSyncCoordinator sync, CancellationToken ct) =>
{
    await sync.FlushDueAsync(ct);
    return Results.Ok(new { ok = true });
});

app.MapPost("/capture", async (
    CaptureRequest req,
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
            out string ticketErr) || payload is null)
    {
        return Results.Unauthorized();
    }

    try
    {
        var png = await slk20r.CapturePngAsync(25, ct);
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

        var (synced, versionId) = await sync.TryUploadSingleAsync(item, ct);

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
            synced,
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

internal sealed class CaptureRequest
{
    [JsonPropertyName("captureTicket")]
    public string? CaptureTicket { get; set; }
}
