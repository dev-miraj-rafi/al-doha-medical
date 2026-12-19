using System.Diagnostics;
using ALDoha.Bridge.Core.Imaging;

namespace ALDoha.Bridge.Core.Hardware;

public sealed class Slk20rCaptureAdapter
{
    private readonly SemaphoreSlim _captureLock = new(1, 1);

    public bool IsDeviceConnected()
    {
        if (!_captureLock.Wait(50))
        {
            return true; // Capture currently in progress -> device present
        }
        try
        {
            int init = NativeZkfp.ZKFPM_Init();
            if (init != NativeZkfp.ZkfpErrOk && init != NativeZkfp.ZkfpErrAlreadyInit)
            {
                return false;
            }
            try
            {
                return NativeZkfp.ZKFPM_GetDeviceCount() > 0;
            }
            finally
            {
                NativeZkfp.ZKFPM_Terminate();
            }
        }
        catch
        {
            return false;
        }
        finally
        {
            _captureLock.Release();
        }
    }

    public async Task<CompressedMedia> CapturePngAsync(
        int timeoutSeconds = 25,
        int maxTargetKb = 55,
        CancellationToken ct = default)
    {
        await _captureLock.WaitAsync(ct);
        try
        {
            return await Task.Run(() => CaptureSync(timeoutSeconds, maxTargetKb, ct), ct);
        }
        finally
        {
            _captureLock.Release();
        }
    }

    private static CompressedMedia CaptureSync(int timeoutSeconds, int maxTargetKb, CancellationToken ct)
    {
        bool initialized = false;
        IntPtr handle = IntPtr.Zero;

        try
        {
            int init = NativeZkfp.ZKFPM_Init();
            if (init != NativeZkfp.ZkfpErrOk && init != NativeZkfp.ZkfpErrAlreadyInit)
            {
                throw new InvalidOperationException($"SLK20R ZKFPM_Init failed (code={init}). Check USB scanner & driver.");
            }
            initialized = true;

            if (NativeZkfp.ZKFPM_GetDeviceCount() <= 0)
            {
                throw new InvalidOperationException("No ZKTeco SLK20R fingerprint scanner detected.");
            }

            handle = NativeZkfp.ZKFPM_OpenDevice(0);
            if (handle == IntPtr.Zero)
            {
                throw new InvalidOperationException("Failed to open SLK20R device[0].");
            }

            int ret = NativeZkfp.ZKFPM_GetCaptureParamsEx(handle, out int width, out int height, out int dpi);
            if (ret != NativeZkfp.ZkfpErrOk || width <= 0 || height <= 0)
            {
                width = ReadIntParam(handle, 1);
                height = ReadIntParam(handle, 2);
                int d = ReadIntParam(handle, 3);
                dpi = d > 0 ? d : 500;
            }
            if (dpi <= 0) dpi = 500;
            if (width <= 0 || height <= 0)
            {
                throw new InvalidOperationException("Invalid SLK20R sensor dimensions.");
            }

            byte[] rawBuffer = new byte[width * height];
            var sw = Stopwatch.StartNew();
            while (sw.Elapsed.TotalSeconds < timeoutSeconds)
            {
                ct.ThrowIfCancellationRequested();
                int cap = NativeZkfp.ZKFPM_AcquireFingerprintImage(handle, rawBuffer, (uint)rawBuffer.Length);
                if (cap == NativeZkfp.ZkfpErrOk)
                {
                    return ImageCompressor.EncodeFingerprintGrayscalePng(rawBuffer, width, height, dpi, maxTargetKb);
                }
                Thread.Sleep(150);
            }

            throw new TimeoutException("Timed out waiting for finger placement on SLK20R.");
        }
        finally
        {
            if (handle != IntPtr.Zero)
            {
                NativeZkfp.ZKFPM_CloseDevice(handle);
            }
            if (initialized)
            {
                NativeZkfp.ZKFPM_Terminate();
            }
        }
    }

    private static int ReadIntParam(IntPtr handle, int code)
    {
        byte[] buf = new byte[4];
        uint size = 4;
        int ret = NativeZkfp.ZKFPM_GetParameters(handle, code, buf, ref size);
        return ret == NativeZkfp.ZkfpErrOk && size >= 4 ? BitConverter.ToInt32(buf, 0) : 0;
    }
}
