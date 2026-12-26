using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ALDoha.Bridge.Core.Hardware;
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

        // Ticket without caseId (for new REG. NO staged fingerprint capture) must verify cleanly
        string newIdJson = JsonSerializer.Serialize(new
        {
            ticketId = "t2",
            caseId = (string?)null,
            regNo = "F-26-NEW-01",
            userId = "u1",
            installationId = "i1",
            exp = nowSec + 60,
        });
        string newB64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(newIdJson))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        string newSig = Convert.ToHexString(
            HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(newB64)))
            .ToLowerInvariant();
        Assert.True(CaptureTicketVerifier.TryVerify($"{newB64}.{newSig}", secret, DateTimeOffset.UtcNow, out var stagedPayload, out _));
        Assert.Null(stagedPayload!.CaseId);
        Assert.Equal("F-26-NEW-01", stagedPayload.RegNo);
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

    [Fact]
    public void EncodeFingerprintGrayscalePng_RespectsFixedMaxKbBudget()
    {
        // High-entropy synthetic grayscale buffer that easily exceeds 55 KB as 8-bit PNG
        byte[] raw = new byte[300 * 400];
        new Random(42).NextBytes(raw);

        var encoded = ImageCompressor.EncodeFingerprintGrayscalePng(raw, 300, 400, 500, maxTargetKb: 55);
        Assert.Equal("png", encoded.Extension);
        Assert.Equal(DetectedMediaKind.Png, ImageCompressor.DetectKind(encoded.Bytes));
        Assert.True(
            encoded.Bytes.Length <= 55 * 1024,
            $"Expected <= 56320 bytes, got {encoded.Bytes.Length}");
    }

    [Fact]
    public async Task WatchedFolderIntake_EnforcesStrictRegNoFilename_PdfRules_AndPauseResume()
    {
        var paths = new BridgePaths(Path.Combine(_tempRoot, "bridge_rules"));
        var outbox = new OutboxStore(paths.DbPath);
        using var intake = new WatchedFolderIntake(paths, outbox);

        string photoDir = Path.Combine(_tempRoot, "PhotoRules");
        string xrayDir = Path.Combine(_tempRoot, "XrayRules");
        Directory.CreateDirectory(photoDir);
        Directory.CreateDirectory(xrayDir);
        intake.ConfigureFolders(photoDir, xrayDir);

        // 1. Invalid filename with spaces/parentheses quarantined
        string badNameFile = Path.Combine(photoDir, "my photo (1).jpg");
        using (var img = new Image<Rgb24>(200, 200, new Rgb24(100, 120, 140)))
        {
            await img.SaveAsJpegAsync(badNameFile);
        }
        Assert.False(await intake.ProcessFileSafeAsync("PHOTO", badNameFile, skipDebounce: true));
        Assert.False(File.Exists(badNameFile));
        Assert.NotEmpty(outbox.GetRecentAlerts(5));

        // 2. PDF blocked in PHOTO folder, allowed in XRAY folder
        byte[] fakePdf = Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
        string photoPdf = Path.Combine(photoDir, "F-26-3001.pdf");
        await File.WriteAllBytesAsync(photoPdf, fakePdf);
        Assert.False(await intake.ProcessFileSafeAsync("PHOTO", photoPdf, skipDebounce: true));
        Assert.False(File.Exists(photoPdf));

        string xrayPdf = Path.Combine(xrayDir, "F-26-3001.pdf");
        await File.WriteAllBytesAsync(xrayPdf, fakePdf);
        Assert.True(await intake.ProcessFileSafeAsync("XRAY", xrayPdf, skipDebounce: true));
        Assert.Equal(1, outbox.GetPendingCount());

        // 3. Pause skips new valid file; Resume allows processing
        intake.Pause();
        string pausedFile = Path.Combine(photoDir, "F-26-3002.jpg");
        using (var img2 = new Image<Rgb24>(300, 300, new Rgb24(150, 160, 170)))
        {
            await img2.SaveAsJpegAsync(pausedFile);
        }
        Assert.False(await intake.ProcessFileSafeAsync("PHOTO", pausedFile, skipDebounce: true));
        Assert.Equal(1, outbox.GetPendingCount());

        intake.Resume();
        Assert.True(await intake.ProcessFileSafeAsync("PHOTO", pausedFile, skipDebounce: true));
        Assert.Equal(2, outbox.GetPendingCount());
    }

    [Fact]
    public void OnceDailyAttendanceCache_ClosesMarkedUsersInDhakaTzAndResetsNextDay()
    {
        var cache = new OnceDailyAttendanceCache();

        // 2026-12-16T18:30:00Z is 2026-12-17 00:30:00+06:00 (Asia/Dhaka)
        var dec17Early = new DateTimeOffset(2026, 12, 16, 18, 30, 0, TimeSpan.Zero);
        var dec17Later = new DateTimeOffset(2026, 12, 17, 4, 0, 0, TimeSpan.Zero);
        var dec18Morning = new DateTimeOffset(2026, 12, 18, 3, 0, 0, TimeSpan.Zero);

        Assert.Equal("2026-12-17", OnceDailyAttendanceCache.ToDhakaDate(dec17Early));

        // Server reports user "101" already closed on 2026-12-17
        cache.UpdateFromServer("2026-12-17", new[] { "101" });
        Assert.True(cache.IsMarked("101", dec17Early));
        Assert.False(cache.IsMarked("102", dec17Early));

        var filtered = cache.FilterUnmarkedPunches(new[]
        {
            new AttendancePunchEvent("101", dec17Early, "EV-1"),   // skipped (server closed)
            new AttendancePunchEvent("102", dec17Later, "EV-2"),   // duplicate later punch for 102
            new AttendancePunchEvent("102", dec17Early, "EV-3"),   // kept (earliest punch for 102)
        });

        Assert.Single(filtered);
        Assert.Equal("102", filtered[0].ZkDeviceUserId);
        Assert.Equal("EV-3", filtered[0].DeviceEventId);

        // Next Dhaka day resets the cache cleanly
        cache.UpdateFromServer("2026-12-18", Array.Empty<string>());
        Assert.False(cache.IsMarked("101", dec18Morning));
        Assert.Equal(0, cache.MarkedCount);
    }

    [Fact]
    public async Task WatchedFolderIntake_DeduplicatesConcurrentSaves_ValidatesPaths_AndMovesSyncedOriginalsToBackupSubfolders()
    {
        var paths = new BridgePaths(Path.Combine(_tempRoot, "bridge_v12"));
        var outbox = new OutboxStore(paths.DbPath);
        using var intake = new WatchedFolderIntake(paths, outbox);

        string photoDir = Path.Combine(_tempRoot, "Watch_Photo");
        string xrayDir = Path.Combine(_tempRoot, "Watch_Xray");
        string backupDir = Path.Combine(_tempRoot, "Backup_Root");
        Directory.CreateDirectory(photoDir);
        Directory.CreateDirectory(xrayDir);

        // 1. Conflicting / nested path validation rejects unsafe combinations
        Assert.False(WatchedFolderIntake.TryValidateDistinctPaths(photoDir, photoDir, backupDir, out _));
        Assert.False(WatchedFolderIntake.TryValidateDistinctPaths(photoDir, xrayDir, Path.Combine(photoDir, "Backup"), out _));
        Assert.True(WatchedFolderIntake.TryValidateDistinctPaths(photoDir, xrayDir, backupDir, out _));

        // 2. ConfigureFolders auto-creates Backup_Root\Photos and Backup_Root\XRays
        intake.ConfigureFolders(photoDir, xrayDir, backupDir);
        Assert.True(Directory.Exists(Path.Combine(backupDir, "Photos")));
        Assert.True(Directory.Exists(Path.Combine(backupDir, "XRays")));

        // 3. Concurrent multi-event saves (simulating Photoshop Created+Changed+Sweep) enqueue ONLY ONCE
        string concurrentPhoto = Path.Combine(photoDir, "F-26-7777.jpg");
        using (var img = new Image<Rgb24>(640, 800, new Rgb24(180, 190, 200)))
        {
            await img.SaveAsJpegAsync(concurrentPhoto);
        }

        var results = await Task.WhenAll(
            intake.ProcessFileSafeAsync("PHOTO", concurrentPhoto, skipDebounce: true),
            intake.ProcessFileSafeAsync("PHOTO", concurrentPhoto, skipDebounce: true),
            intake.ProcessFileSafeAsync("PHOTO", concurrentPhoto, skipDebounce: true));

        Assert.Equal(1, results.Count(r => r));
        Assert.Equal(1, outbox.GetPendingCount());
        var item = outbox.GetDuePendingItems(DateTimeOffset.UtcNow).Single();
        Assert.Equal(concurrentPhoto, item.SourceFilePath);

        // 4. After VPS confirmation, MoveSourceFileToBackup moves original into Backup_Root\Photos\
        string? movedPath = WatchedFolderIntake.MoveSourceFileToBackup(item.SourceFilePath, "PHOTO", backupDir);
        Assert.NotNull(movedPath);
        Assert.False(File.Exists(concurrentPhoto));
        Assert.True(File.Exists(movedPath!));
        Assert.Equal(Path.Combine(backupDir, "Photos"), Path.GetDirectoryName(movedPath));

        // 5. Re-uploading another file with the same name preserves earlier backup via timestamp suffix
        using (var img2 = new Image<Rgb24>(640, 800, new Rgb24(120, 130, 140)))
        {
            await img2.SaveAsJpegAsync(concurrentPhoto);
        }
        string? movedPath2 = WatchedFolderIntake.MoveSourceFileToBackup(concurrentPhoto, "PHOTO", backupDir);
        Assert.NotNull(movedPath2);
        Assert.NotEqual(movedPath, movedPath2);
        Assert.True(File.Exists(movedPath!));
        Assert.True(File.Exists(movedPath2!));
    }
}
