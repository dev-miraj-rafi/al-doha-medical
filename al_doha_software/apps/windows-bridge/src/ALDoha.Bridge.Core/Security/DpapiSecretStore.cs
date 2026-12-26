using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ALDoha.Bridge.Core.Security;

public sealed record BridgeSecrets(string ApiToken, string CaptureSecret);

/// <summary>
/// Stores Bridge API Token and Capture Ticket Secret encrypted via Windows DPAPI
/// using LocalMachine scope so both the interactive Tray wizard (user session) and
/// the always-on Windows Service (LocalSystem) can read the encrypted secrets securely.
/// </summary>
public sealed class DpapiSecretStore
{
    private readonly string _secretsPath;
    private readonly DataProtectionScope _scope;

    public DpapiSecretStore(string secretsPath, DataProtectionScope scope = DataProtectionScope.LocalMachine)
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

        byte[] encrypted;
        try
        {
            encrypted = Convert.FromBase64String(File.ReadAllText(_secretsPath, Encoding.UTF8).Trim());
        }
        catch
        {
            return null;
        }

        try
        {
            byte[] plain = ProtectedData.Unprotect(encrypted, null, _scope);
            return JsonSerializer.Deserialize<BridgeSecrets>(Encoding.UTF8.GetString(plain));
        }
        catch (CryptographicException)
        {
            // Fallback for older CurrentUser-scoped secrets.dpapi files during upgrades
            var fallbackScope = _scope == DataProtectionScope.LocalMachine
                ? DataProtectionScope.CurrentUser
                : DataProtectionScope.LocalMachine;
            try
            {
                byte[] plain = ProtectedData.Unprotect(encrypted, null, fallbackScope);
                return JsonSerializer.Deserialize<BridgeSecrets>(Encoding.UTF8.GetString(plain));
            }
            catch
            {
                return null;
            }
        }
    }
}
