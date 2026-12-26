using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using ALDoha.Bridge.Core.Storage;

namespace ALDoha.Bridge.Core.Sync;

public sealed class HeartbeatResponse
{
    [JsonPropertyName("ok")]
    public bool Ok { get; set; }

    [JsonPropertyName("todayDhaka")]
    public string? TodayDhaka { get; set; }

    [JsonPropertyName("markedTodayZkIds")]
    public List<string>? MarkedTodayZkIds { get; set; }

    [JsonPropertyName("watchedPhotoDir")]
    public string? WatchedPhotoDir { get; set; }

    [JsonPropertyName("watchedXrayDir")]
    public string? WatchedXrayDir { get; set; }

    [JsonPropertyName("watchedBackupDir")]
    public string? WatchedBackupDir { get; set; }

    [JsonPropertyName("watcherPaused")]
    public bool WatcherPaused { get; set; }

    [JsonPropertyName("scanNowRequested")]
    public bool ScanNowRequested { get; set; }
}

public sealed record HeartbeatResult(HeartbeatResponse? Data, bool Revoked, string? ErrorMessage = null);

public sealed class SyncAttendanceBatchResponse
{
    [JsonPropertyName("idempotentReplay")]
    public bool IdempotentReplay { get; set; }

    [JsonPropertyName("operationId")]
    public string OperationId { get; set; } = "";

    [JsonPropertyName("daysMarkedPresent")]
    public int DaysMarkedPresent { get; set; }

    [JsonPropertyName("alreadyMarkedTodaySkipped")]
    public int AlreadyMarkedTodaySkipped { get; set; }

    [JsonPropertyName("todayDhaka")]
    public string? TodayDhaka { get; set; }

    [JsonPropertyName("markedTodayZkIds")]
    public List<string>? MarkedTodayZkIds { get; set; }
}

public sealed class SyncAttachmentResponse
{
    [JsonPropertyName("idempotentReplay")]
    public bool IdempotentReplay { get; set; }

    [JsonPropertyName("operationId")]
    public string OperationId { get; set; } = "";

    [JsonPropertyName("attachmentVersionId")]
    public string? AttachmentVersionId { get; set; }

    [JsonPropertyName("staged")]
    public bool Staged { get; set; }

    [JsonPropertyName("sha256Hex")]
    public string Sha256Hex { get; set; } = "";
}

public sealed record UploadAttemptResult(
    bool Success,
    bool CaseNotFound,
    bool PermanentFailure,
    string? AttachmentVersionId,
    string? ErrorMessage,
    bool Staged = false,
    bool Revoked = false);

public sealed class BridgeApiClient
{
    private readonly HttpClient _http;

    public BridgeApiClient(HttpClient http)
    {
        _http = http;
    }

    public async Task<HeartbeatResult> SendHeartbeatAsync(
        string apiBaseUrl,
        string apiToken,
        object payload,
        CancellationToken ct = default)
    {
        using var req = new HttpRequestMessage(
            HttpMethod.Post,
            $"{apiBaseUrl.TrimEnd('/')}/api/bridge/heartbeat");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiToken);
        req.Content = JsonContent.Create(payload);

        using var res = await _http.SendAsync(req, ct);
        if (res.StatusCode == HttpStatusCode.Unauthorized)
        {
            return new HeartbeatResult(null, Revoked: true, ErrorMessage: "Bridge workstation is disabled or revoked by Super Admin.");
        }
        if (!res.IsSuccessStatusCode)
        {
            return new HeartbeatResult(null, Revoked: false, ErrorMessage: $"Heartbeat HTTP {(int)res.StatusCode}");
        }
        var data = await res.Content.ReadFromJsonAsync<HeartbeatResponse>(cancellationToken: ct);
        return new HeartbeatResult(data, Revoked: false);
    }

    public async Task<UploadAttemptResult> UploadOutboxItemAsync(
        string apiBaseUrl,
        string apiToken,
        OutboxItem item,
        CancellationToken ct = default)
    {
        if (!File.Exists(item.LocalFilePath))
        {
            return new UploadAttemptResult(false, false, true, null, "Local outbox file missing");
        }

        byte[] bytes = await File.ReadAllBytesAsync(item.LocalFilePath, ct);

        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(item.OperationId), "operationId");
        form.Add(new StringContent(item.AttachmentType), "attachmentType");
        form.Add(new StringContent(item.Source), "source");
        form.Add(new StringContent(item.Sha256Hex), "payloadSha256");
        if (!string.IsNullOrWhiteSpace(item.CaseId))
            form.Add(new StringContent(item.CaseId), "caseId");
        if (!string.IsNullOrWhiteSpace(item.RegNo))
            form.Add(new StringContent(item.RegNo), "regNo");

        var fileContent = new ByteArrayContent(bytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(
            item.LocalFilePath.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
                ? "image/png"
                : item.LocalFilePath.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)
                    ? "application/pdf"
                    : "image/jpeg");
        form.Add(fileContent, "file", item.OriginalFilename);

        using var req = new HttpRequestMessage(
            HttpMethod.Post,
            $"{apiBaseUrl.TrimEnd('/')}/api/bridge/sync/attachment");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiToken);
        req.Content = form;

        using var res = await _http.SendAsync(req, ct);
        if (res.StatusCode == HttpStatusCode.Unauthorized)
        {
            return new UploadAttemptResult(false, false, false, null, "Bridge disabled by Super Admin", Revoked: true);
        }
        if (res.IsSuccessStatusCode)
        {
            var body = await res.Content.ReadFromJsonAsync<SyncAttachmentResponse>(cancellationToken: ct);
            if (body is not null &&
                string.Equals(body.Sha256Hex, item.Sha256Hex, StringComparison.OrdinalIgnoreCase))
            {
                return new UploadAttemptResult(true, false, false, body.AttachmentVersionId, null, body.Staged);
            }
            return new UploadAttemptResult(false, false, false, null, "Server checksum confirmation mismatch");
        }

        string msg = await res.Content.ReadAsStringAsync(ct);
        if (res.StatusCode == HttpStatusCode.NotFound && msg.Contains("CASE_NOT_FOUND", StringComparison.Ordinal))
        {
            return new UploadAttemptResult(false, true, false, null, "Case REG. NO not yet in database");
        }
        if ((int)res.StatusCode >= 400 && (int)res.StatusCode < 500 && res.StatusCode != HttpStatusCode.TooManyRequests)
        {
            return new UploadAttemptResult(false, false, true, null, $"HTTP {(int)res.StatusCode}: {msg}");
        }

        return new UploadAttemptResult(false, false, false, null, $"HTTP {(int)res.StatusCode}: {msg}");
    }

    public async Task<SyncAttendanceBatchResponse?> SyncAttendanceBatchAsync(
        string apiBaseUrl,
        string apiToken,
        string operationId,
        string? deviceModel,
        string? serialNumber,
        IReadOnlyList<ALDoha.Bridge.Core.Hardware.AttendancePunchEvent> punches,
        CancellationToken ct = default)
    {
        var payload = new
        {
            operationId,
            deviceModel,
            serialNumber,
            punches = punches.Select(p => new
            {
                zkDeviceUserId = p.ZkDeviceUserId,
                punchTime = p.PunchTime.ToUniversalTime().ToString("O"),
                deviceEventId = p.DeviceEventId,
            }),
        };

        using var req = new HttpRequestMessage(
            HttpMethod.Post,
            $"{apiBaseUrl.TrimEnd('/')}/api/bridge/sync/attendance-batch");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiToken);
        req.Content = JsonContent.Create(payload);

        using var res = await _http.SendAsync(req, ct);
        if (!res.IsSuccessStatusCode) return null;
        return await res.Content.ReadFromJsonAsync<SyncAttendanceBatchResponse>(cancellationToken: ct);
    }
}
