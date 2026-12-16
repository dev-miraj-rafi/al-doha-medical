using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ALDoha.Bridge.Core.Security;

public sealed class CaptureTicketPayload
{
    [JsonPropertyName("ticketId")]
    public string TicketId { get; set; } = "";

    [JsonPropertyName("caseId")]
    public string CaseId { get; set; } = "";

    [JsonPropertyName("regNo")]
    public string RegNo { get; set; } = "";

    [JsonPropertyName("userId")]
    public string UserId { get; set; } = "";

    [JsonPropertyName("installationId")]
    public string InstallationId { get; set; } = "";

    [JsonPropertyName("exp")]
    public long Exp { get; set; }
}

public static class CaptureTicketVerifier
{
    public static bool TryVerify(
        string ticket,
        string captureSecret,
        DateTimeOffset now,
        out CaptureTicketPayload? payload,
        out string error)
    {
        payload = null;
        error = string.Empty;

        string[] parts = ticket.Split('.');
        if (parts.Length != 2 || string.IsNullOrWhiteSpace(parts[0]) || string.IsNullOrWhiteSpace(parts[1]))
        {
            error = "Malformed capture ticket";
            return false;
        }

        byte[] keyBytes = Encoding.UTF8.GetBytes(captureSecret);
        byte[] expectedHmac = HMACSHA256.HashData(keyBytes, Encoding.UTF8.GetBytes(parts[0]));

        byte[] providedHmac;
        try
        {
            providedHmac = Convert.FromHexString(parts[1]);
        }
        catch
        {
            error = "Invalid ticket signature encoding";
            return false;
        }

        if (!CryptographicOperations.FixedTimeEquals(expectedHmac, providedHmac))
        {
            error = "Invalid capture ticket signature";
            return false;
        }

        try
        {
            byte[] jsonBytes = Base64UrlDecode(parts[0]);
            payload = JsonSerializer.Deserialize<CaptureTicketPayload>(jsonBytes);
            if (payload is null || string.IsNullOrWhiteSpace(payload.CaseId) || string.IsNullOrWhiteSpace(payload.RegNo))
            {
                error = "Incomplete capture ticket payload";
                return false;
            }
            if (payload.Exp < now.ToUnixTimeSeconds())
            {
                error = "Capture ticket expired";
                return false;
            }
            return true;
        }
        catch
        {
            error = "Unreadable capture ticket payload";
            return false;
        }
    }

    private static byte[] Base64UrlDecode(string input)
    {
        string s = input.Replace('-', '+').Replace('_', '/');
        switch (s.Length % 4)
        {
            case 2: s += "=="; break;
            case 3: s += "="; break;
        }
        return Convert.FromBase64String(s);
    }
}
