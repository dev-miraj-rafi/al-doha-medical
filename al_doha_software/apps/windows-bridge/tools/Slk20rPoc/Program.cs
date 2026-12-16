using System.Diagnostics;
using System.Security.Cryptography;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Metadata;
using SixLabors.ImageSharp.PixelFormats;

namespace Slk20rPoc;

internal static class Program
{
    private static readonly string DefaultOutputDir = Path.GetFullPath(
        Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "..", "..", "..", "al_doha_storage", "vps_local", "fingerprints"));

    public static int Main(string[] args)
    {
        bool checkOnly = args.Contains("--check", StringComparer.OrdinalIgnoreCase);
        bool loopMode = args.Contains("--loop", StringComparer.OrdinalIgnoreCase);
        int timeoutSeconds = ParseIntArg(args, "--timeout", 30);
        string? customOut = ParseStringArg(args, "--out");

        Console.WriteLine("AL Doha SLK20R Image-Only Capture PoC (.NET 8 win-x64)");
        Console.WriteLine($"Mode: {(checkOnly ? "Check" : loopMode ? "Loop Capture" : "Single Capture")} | Zero biometric templates");

        bool initialized = false;
        IntPtr deviceHandle = IntPtr.Zero;

        try
        {
            int initRet = NativeZkfp.ZKFPM_Init();
            if (initRet != NativeZkfp.ZkfpErrOk && initRet != NativeZkfp.ZkfpErrAlreadyInit)
            {
                Console.Error.WriteLine($"WARN: ZKFPM_Init returned code={initRet} (ZKTeco SDK returns -1 when no SLK20R USB sensor is plugged in or driver is missing).");
                return checkOnly ? 0 : 2;
            }
            initialized = true;

            int count = NativeZkfp.ZKFPM_GetDeviceCount();
            Console.WriteLine($"libzkfp.dll loaded cleanly. Connected SLK20R devices: {count}");

            if (checkOnly)
            {
                if (count > 0)
                {
                    deviceHandle = OpenAndDescribeDevice(0, out _, out _, out _);
                    if (deviceHandle == IntPtr.Zero)
                    {
                        return 3;
                    }
                }
                return 0;
            }

            if (count <= 0)
            {
                Console.Error.WriteLine("ERROR: No SLK20R device detected. Plug in USB scanner and retry.");
                return 3;
            }

            deviceHandle = OpenAndDescribeDevice(0, out int width, out int height, out int dpi);
            if (deviceHandle == IntPtr.Zero)
            {
                return 3;
            }

            do
            {
                int captureCode = CaptureOnce(deviceHandle, width, height, dpi, timeoutSeconds, customOut);
                if (captureCode != 0 && !loopMode)
                {
                    return captureCode;
                }

                if (!loopMode)
                {
                    break;
                }

                Console.WriteLine("Press [Enter] for next capture or [q] + [Enter] to quit (you can test USB unplug/replug first)...");
                string? input = Console.ReadLine();
                if (string.Equals(input?.Trim(), "q", StringComparison.OrdinalIgnoreCase))
                {
                    break;
                }

                // Re-open device to test clean unplug/replug recovery in loop mode
                NativeZkfp.ZKFPM_CloseDevice(deviceHandle);
                deviceHandle = IntPtr.Zero;
                NativeZkfp.ZKFPM_Terminate();
                initialized = false;

                if (NativeZkfp.ZKFPM_Init() is not (NativeZkfp.ZkfpErrOk or NativeZkfp.ZkfpErrAlreadyInit))
                {
                    Console.Error.WriteLine("ERROR: Re-init failed after device cycle.");
                    return 2;
                }
                initialized = true;

                if (NativeZkfp.ZKFPM_GetDeviceCount() <= 0)
                {
                    Console.Error.WriteLine("Device not found on re-check.");
                    continue;
                }

                deviceHandle = OpenAndDescribeDevice(0, out width, out height, out dpi);
                if (deviceHandle == IntPtr.Zero)
                {
                    return 3;
                }
            }
            while (true);

            return 0;
        }
        catch (DllNotFoundException ex)
        {
            Console.Error.WriteLine($"ERROR: libzkfp.dll not found: {ex.Message}");
            return 10;
        }
        catch (BadImageFormatException ex)
        {
            Console.Error.WriteLine($"ERROR: Architecture mismatch loading libzkfp.dll (expected x64): {ex.Message}");
            return 11;
        }
        finally
        {
            if (deviceHandle != IntPtr.Zero)
            {
                NativeZkfp.ZKFPM_CloseDevice(deviceHandle);
            }
            if (initialized)
            {
                NativeZkfp.ZKFPM_Terminate();
            }
        }
    }

    private static IntPtr OpenAndDescribeDevice(int index, out int width, out int height, out int dpi)
    {
        width = 0;
        height = 0;
        dpi = 500;

        IntPtr handle = NativeZkfp.ZKFPM_OpenDevice(index);
        if (handle == IntPtr.Zero)
        {
            Console.Error.WriteLine($"ERROR: ZKFPM_OpenDevice({index}) returned null.");
            return IntPtr.Zero;
        }

        int ret = NativeZkfp.ZKFPM_GetCaptureParamsEx(handle, out width, out height, out dpi);
        if (ret != NativeZkfp.ZkfpErrOk || width <= 0 || height <= 0)
        {
            width = ReadIntParam(handle, 1);
            height = ReadIntParam(handle, 2);
            int paramDpi = ReadIntParam(handle, 3);
            if (paramDpi > 0)
            {
                dpi = paramDpi;
            }
        }

        if (dpi <= 0)
        {
            dpi = 500;
        }

        if (width <= 0 || height <= 0)
        {
            Console.Error.WriteLine("ERROR: Could not read valid sensor dimensions.");
            NativeZkfp.ZKFPM_CloseDevice(handle);
            return IntPtr.Zero;
        }

        Console.WriteLine($"Device[{index}] opened: {width}x{height} px @ {dpi} DPI");
        return handle;
    }

    private static int ReadIntParam(IntPtr handle, int paramCode)
    {
        byte[] buf = new byte[4];
        uint size = 4;
        int ret = NativeZkfp.ZKFPM_GetParameters(handle, paramCode, buf, ref size);
        return ret == NativeZkfp.ZkfpErrOk && size >= 4 ? BitConverter.ToInt32(buf, 0) : 0;
    }

    private static int CaptureOnce(IntPtr deviceHandle, int width, int height, int dpi, int timeoutSeconds, string? customOut)
    {
        byte[] buffer = new byte[width * height];
        Console.WriteLine($"Place finger on SLK20R sensor (timeout: {timeoutSeconds}s)...");

        var sw = Stopwatch.StartNew();
        while (sw.Elapsed.TotalSeconds < timeoutSeconds)
        {
            int ret = NativeZkfp.ZKFPM_AcquireFingerprintImage(deviceHandle, buffer, (uint)buffer.Length);
            if (ret == NativeZkfp.ZkfpErrOk)
            {
                NormalizeContrastInPlace(buffer);
                string outPath = ResolveOutputPath(customOut);
                SaveLosslessGrayscalePng(buffer, width, height, dpi, outPath);

                byte[] fileBytes = File.ReadAllBytes(outPath);
                string sha256 = Convert.ToHexString(SHA256.HashData(fileBytes)).ToLowerInvariant();

                Console.WriteLine($"Captured OK -> {outPath}");
                Console.WriteLine($"Dimensions: {width}x{height} px | DPI: {dpi} | Size: {fileBytes.Length:N0} bytes | SHA-256: {sha256}");
                Console.WriteLine("Templates extracted/stored: NONE (image-only)");
                return 0;
            }

            if (ret != NativeZkfp.ZkfpErrCapture)
            {
                Console.Error.WriteLine($"WARN: AcquireFingerprintImage returned code={ret}");
            }

            Thread.Sleep(150);
        }

        Console.Error.WriteLine("TIMEOUT: No finger detected within timeout.");
        return 4;
    }

    /// <summary>
    /// Gentle percentile min-max stretch so fingerprint ridges print crisply on A4 without clipping detail.
    /// </summary>
    private static void NormalizeContrastInPlace(byte[] gray)
    {
        Span<int> hist = stackalloc int[256];
        foreach (byte b in gray)
        {
            hist[b]++;
        }

        int total = gray.Length;
        int lowClip = total / 200;   // 0.5%
        int highClip = total / 200;  // 0.5%

        int minVal = 0;
        int acc = 0;
        for (int i = 0; i < 256; i++)
        {
            acc += hist[i];
            if (acc > lowClip)
            {
                minVal = i;
                break;
            }
        }

        int maxVal = 255;
        acc = 0;
        for (int i = 255; i >= 0; i--)
        {
            acc += hist[i];
            if (acc > highClip)
            {
                maxVal = i;
                break;
            }
        }

        int range = maxVal - minVal;
        if (range <= 16)
        {
            return;
        }

        for (int i = 0; i < gray.Length; i++)
        {
            int scaled = ((gray[i] - minVal) * 255) / range;
            gray[i] = (byte)Math.Clamp(scaled, 0, 255);
        }
    }

    private static void SaveLosslessGrayscalePng(byte[] gray, int width, int height, int dpi, string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using Image<L8> img = Image.LoadPixelData<L8>(gray, width, height);
        img.Metadata.ResolutionUnits = PixelResolutionUnit.PixelsPerInch;
        img.Metadata.HorizontalResolution = dpi;
        img.Metadata.VerticalResolution = dpi;

        var encoder = new PngEncoder
        {
            ColorType = PngColorType.Grayscale,
            BitDepth = PngBitDepth.Bit8,
            CompressionLevel = PngCompressionLevel.BestCompression
        };

        img.SaveAsPng(path, encoder);
    }

    private static string ResolveOutputPath(string? customOut)
    {
        if (!string.IsNullOrWhiteSpace(customOut))
        {
            return Path.GetFullPath(customOut);
        }

        string fallbackDir = Directory.Exists(Path.GetFullPath(@"e:\Projects\al_doha_medical\al_doha_storage"))
            ? @"e:\Projects\al_doha_medical\al_doha_storage\vps_local\fingerprints"
            : DefaultOutputDir;

        return Path.Combine(fallbackDir, $"poc_{DateTime.Now:yyyyMMdd_HHmmss}.png");
    }

    private static int ParseIntArg(string[] args, string name, int fallback)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase) && int.TryParse(args[i + 1], out int val))
            {
                return val;
            }
        }
        return fallback;
    }

    private static string? ParseStringArg(string[] args, string name)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase))
            {
                return args[i + 1];
            }
        }
        return null;
    }
}
