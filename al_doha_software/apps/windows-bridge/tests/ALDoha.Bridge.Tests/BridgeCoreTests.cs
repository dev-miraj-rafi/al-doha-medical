using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ALDoha.Bridge.Core.Imaging;
using ALDoha.Bridge.Core.Models;
using ALDoha.Bridge.Core.Security;
using ALDoha.Bridge.Core.Storage;
using ALDoha.Bridge.Core.Watchers;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;
using Xunit;

namespace ALDoha.Bridge.Tests;

public sealed class BridgeCoreTests : IDisposable
{
    private readonly string _tempRoot;

    public BridgeCoreTests()
    {
        _tempRoot = Path.Combine(Path.GetTempPath(), $"aldoha_bridge_test_{Guid.NewGuid():N}");
        Directory.CreateDirectory(_tempRoot);
    }

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_tempRoot)) Directory.Delete(_tempRoot, recursive: true);
        }
        catch
        {
            // ignore
        }
    }

    [Fact]
    public void DpapiSecretStore_EncryptsAndRoundTripsSecrets()
    {
        string path = Path.Combine(_tempRoot, "secrets.dpapi");
        var store = new DpapiSecretStore(path);
        var original = new BridgeSecrets("aldoha_brg_secret_token", "capture_hmac_secret");

        store.Save(original);
        string rawDiskText = File.ReadAllText(path);

        Assert.DoesNotContain("aldoha_brg_secret_token", rawDiskText);
        Assert.DoesNotContain("capture_hmac_secret", rawDiskText);

        var loaded = store.Load();
        Assert.NotNull(loaded);
        Assert.Equal(original.ApiToken, loaded!.ApiToken);
        Assert.Equal(original.CaptureSecret, loaded.CaptureSecret);
    }

    [Fact]
    public void CaptureTicketVerifier_ValidatesSignatureAndExpiry()
    {
        string secret = "test_hmac_secret_12345";
        long nowSec = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        string MakeTicket(long exp)
        {
            string json = JsonSerializer.Serialize(new
            {
                ticketId = "t1",
                caseId = "c1",
                regNo = "F-26-2135",
                userId = "u1",
                installationId = "i1",
                exp,
            });
            string b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(json))
                .TrimEnd('=').Replace('+', '-').Replace('/', '_');
            string sig = Convert.ToHexString(
                HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(b64)))
                .ToLowerInvariant();
            return $"{b64}.{sig}";
        }

        string valid = MakeTicket(nowSec + 60);
        Assert.True(CaptureTicketVerifier.TryVerify(valid, secret, DateTimeOffset.UtcNow, out var payload, out _));
        Assert.Equal("F-26-2135", payload!.RegNo);

        string expired = MakeTicket(nowSec - 10);
        Assert.False(CaptureTicketVerifier.TryVerify(expired, secret, DateTimeOffset.UtcNow, out _, out _));

        string tampered = valid[..^2] + "00";
        Assert.False(CaptureTicketVerifier.TryVerify(tampered, secret, DateTimeOffset.UtcNow, out _, out _));
    }

    [Fact]
    public async Task WatchedFolderIntake_CompressesValidImages_QuarantinesInvalid_AndSkipsDuplicates()
    {
        var paths = new BridgePaths(Path.Combine(_tempRoot, "bridge_data"));
        var outbox = new OutboxStore(paths.DbPath);
        using var intake = new WatchedFolderIntake(paths, outbox);

        string photoDir = Path.Combine(_tempRoot, "PhotoWatch");
        Directory.CreateDirectory(photoDir);
        intake.ConfigureFolders(photoDir, null);

        // 1. Invalid .psd file -> quarantined locally to Failed\InvalidFormat\, never queued
        string badFile = Path.Combine(photoDir, "F-26-1001.psd");
        await File.WriteAllBytesAsync(badFile, Encoding.ASCII.GetBytes("8BPS_FAKE_PSD_DATA"));
        bool badAccepted = await intake.ProcessFileSafeAsync("PHOTO", badFile, skipDebounce: true);
        Assert.False(badAccepted);
        Assert.False(File.Exists(badFile));
        Assert.NotEmpty(Directory.GetFiles(paths.FailedInvalidDir));
        Assert.Equal(0, outbox.GetPendingCount());

        // 2. Valid oversized PNG -> compressed to <= 600x720 JPEG in Outbox
        string validFile = Path.Combine(photoDir, "f-26-2135.png");
        using (var img = new Image<Rgb24>(900, 1200, new Rgb24(210, 215, 220)))
        {
            await img.SaveAsPngAsync(validFile);
        }

        bool ok1 = await intake.ProcessFileSafeAsync("PHOTO", validFile, skipDebounce: true);
        Assert.True(ok1);
        Assert.Equal(1, outbox.GetPendingCount());

        var queued = outbox.GetDuePendingItems(DateTimeOffset.UtcNow);
        Assert.Single(queued);
        Assert.Equal("F-26-2135", queued[0].RegNo);
        Assert.EndsWith(".jpg", queued[0].LocalFilePath);

        // 3. Identical re-save -> skipped (no duplicate outbox item)
        bool okSame = await intake.ProcessFileSafeAsync("PHOTO", validFile, skipDebounce: true);
        Assert.False(okSame);
        Assert.Equal(1, outbox.GetPendingCount());

        // 4. Modified overwrite -> enqueues second operation_id for vN+1
        using (var img2 = new Image<Rgb24>(900, 1200, new Rgb24(120, 140, 160)))
        {
            await img2.SaveAsPngAsync(validFile);
        }
        bool okOverwrite = await intake.ProcessFileSafeAsync("PHOTO", validFile, skipDebounce: true);
        Assert.True(okOverwrite);
        Assert.Equal(2, outbox.GetPendingCount());
    }
}
