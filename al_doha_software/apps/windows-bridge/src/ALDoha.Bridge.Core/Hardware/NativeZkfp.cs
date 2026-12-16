using System.Runtime.InteropServices;

namespace ALDoha.Bridge.Core.Hardware;

/// <summary>
/// P/Invoke bindings for ZKTeco ZKFinger Standard SDK 5.3.0.33 (libzkfp.dll).
/// Intentionally declares image-only APIs; zero biometric matching templates are extracted.
/// </summary>
internal static class NativeZkfp
{
    private const string DllName = "libzkfp.dll";

    public const int ZkfpErrOk = 0;
    public const int ZkfpErrAlreadyInit = 1;
    public const int ZkfpErrCapture = -8;

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_Init();

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_Terminate();

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_GetDeviceCount();

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern IntPtr ZKFPM_OpenDevice(int index);

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_CloseDevice(IntPtr hDevice);

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_GetCaptureParamsEx(
        IntPtr hDevice,
        out int width,
        out int height,
        out int dpi);

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_GetParameters(
        IntPtr hDevice,
        int nParamCode,
        byte[] paramValue,
        ref uint cbParamValue);

    [DllImport(DllName, CallingConvention = CallingConvention.StdCall)]
    public static extern int ZKFPM_AcquireFingerprintImage(
        IntPtr hDevice,
        byte[] fpImage,
        uint cbFPImage);
}
