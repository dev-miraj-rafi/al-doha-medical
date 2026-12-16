using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ALDoha.Bridge.Core.Security;

public sealed record BridgeSecrets(string ApiToken, string CaptureSecret);

/// <summary>
/// Stores Bridge API Token and Capture Ticket Secret encrypted via Windows DPAPI.
/// Plaintext credentials are never written to config.json or disk.
/// </summary>
public sealed class DpapiSecretStore
{
    private readonly string _secretsPath;
    private readonly DataProtectionScope _scope;

    public DpapiSecretStore(string secretsPath, DataProtectionScope scope = DataProtectionScope.CurrentUser)
    {
        _secretsPath = secretsPath;
        _scope = scope;
    }

    public void Save(BridgeSecrets secrets)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_secretsPath)!);
        byte[] plain = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(secrets));
        byte[] encrypted = ProtectedData.Protect(plain, null, _scope);
        File.WriteAllText(_secretsPath, Convert.ToBase64String(encrypted), Encoding.UTF8);
    }

    public BridgeSecrets? Load()
    {
        if (!File.Exists(_secretsPath))
        {
            return null;
        }
        byte[] encrypted = Convert.FromBase64String(File.ReadAllText(_secretsPath, Encoding.UTF8).Trim());
        byte[] plain = ProtectedData.Unprotect(encrypted, null, _scope);
        return JsonSerializer.Deserialize<BridgeSecrets>(Encoding.UTF8.GetString(plain));
    }
}
