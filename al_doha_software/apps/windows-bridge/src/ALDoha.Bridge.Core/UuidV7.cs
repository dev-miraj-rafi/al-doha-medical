using System.Security.Cryptography;

namespace ALDoha.Bridge.Core;

public static class UuidV7
{
    public static string NewId()
    {
        byte[] bytes = new byte[16];
        RandomNumberGenerator.Fill(bytes);

        long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        bytes[0] = (byte)((nowMs >> 40) & 0xFF);
        bytes[1] = (byte)((nowMs >> 32) & 0xFF);
        bytes[2] = (byte)((nowMs >> 24) & 0xFF);
        bytes[3] = (byte)((nowMs >> 16) & 0xFF);
        bytes[4] = (byte)((nowMs >> 8) & 0xFF);
        bytes[5] = (byte)(nowMs & 0xFF);

        // Version 7 + RFC 4122/9562 variant
        bytes[6] = (byte)((bytes[6] & 0x0F) | 0x70);
        bytes[8] = (byte)((bytes[8] & 0x3F) | 0x80);

        string hex = Convert.ToHexString(bytes).ToLowerInvariant();
        return $"{hex[..8]}-{hex[8..12]}-{hex[12..16]}-{hex[16..20]}-{hex[20..32]}";
    }
}
