using System.Security.Cryptography;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Metadata;
using SixLabors.ImageSharp.PixelFormats;
using SixLabors.ImageSharp.Processing;

namespace ALDoha.Bridge.Core.Imaging;

public enum DetectedMediaKind
{
    Unknown,
    Jpeg,
    Png,
    Webp,
    Bmp,
    Tiff,
    Pdf,
}

public sealed record CompressedMedia(
    byte[] Bytes,
    string Extension,
    string MimeType,
    string Sha256Hex,
    int? WidthPx,
    int? HeightPx);

public static class ImageCompressor
{
    public static DetectedMediaKind DetectKind(ReadOnlySpan<byte> header)
    {
        if (header.Length < 12) return DetectedMediaKind.Unknown;

        if (header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF)
            return DetectedMediaKind.Jpeg;

        if (header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47 &&
            header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A)
            return DetectedMediaKind.Png;

        if (header[0] == (byte)'R' && header[1] == (byte)'I' && header[2] == (byte)'F' && header[3] == (byte)'F' &&
            header[8] == (byte)'W' && header[9] == (byte)'E' && header[10] == (byte)'B' && header[11] == (byte)'P')
            return DetectedMediaKind.Webp;

        if (header[0] == (byte)'B' && header[1] == (byte)'M')
            return DetectedMediaKind.Bmp;

        if ((header[0] == 0x49 && header[1] == 0x49 && header[2] == 0x2A && header[3] == 0x00) ||
            (header[0] == 0x4D && header[1] == 0x4D && header[2] == 0x00 && header[3] == 0x2A))
            return DetectedMediaKind.Tiff;

        if (header[0] == (byte)'%' && header[1] == (byte)'P' && header[2] == (byte)'D' &&
            header[3] == (byte)'F' && header[4] == (byte)'-')
            return DetectedMediaKind.Pdf;

        return DetectedMediaKind.Unknown;
    }

    public const int MaxRawFileBytes = 15 * 1024 * 1024;

    public static CompressedMedia CompressPhotoOrXray(string attachmentType, byte[] rawBytes)
    {
        if (rawBytes.Length == 0)
        {
            throw new InvalidDataException("Empty 0-byte file.");
        }
        if (rawBytes.Length > MaxRawFileBytes)
        {
            throw new InvalidDataException($"File exceeds maximum allowed size ({MaxRawFileBytes / (1024 * 1024)} MB).");
        }

        var kind = DetectKind(rawBytes);
        if (kind == DetectedMediaKind.Unknown)
        {
            throw new InvalidDataException("Unsupported or corrupt file magic bytes.");
        }

        if (kind == DetectedMediaKind.Pdf)
        {
            if (!string.Equals(attachmentType, "XRAY", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException("PDF is only permitted in X-Ray watched folder.");
            }
            string pdfSha = Convert.ToHexString(SHA256.HashData(rawBytes)).ToLowerInvariant();
            return new CompressedMedia(rawBytes, "pdf", "application/pdf", pdfSha, null, null);
        }

        using var img = Image.Load(rawBytes);
        img.Metadata.ExifProfile = null;
        img.Mutate(ctx => ctx.AutoOrient());

        if (string.Equals(attachmentType, "PHOTO", StringComparison.OrdinalIgnoreCase))
        {
            img.Mutate(ctx => ctx.Resize(new ResizeOptions
            {
                Size = new Size(600, 720),
                Mode = ResizeMode.Max,
                Sampler = KnownResamplers.Lanczos3,
            }));

            using var ms = new MemoryStream();
            img.SaveAsJpeg(ms, new JpegEncoder
            {
                Quality = 89,
                ColorType = JpegEncodingColor.YCbCrRatio444,
            });
            byte[] outBytes = ms.ToArray();
            string sha = Convert.ToHexString(SHA256.HashData(outBytes)).ToLowerInvariant();
            return new CompressedMedia(outBytes, "jpg", "image/jpeg", sha, img.Width, img.Height);
        }

        if (string.Equals(attachmentType, "XRAY", StringComparison.OrdinalIgnoreCase))
        {
            img.Mutate(ctx =>
            {
                ctx.Grayscale();
                ctx.Resize(new ResizeOptions
                {
                    Size = new Size(1600, 1600),
                    Mode = ResizeMode.Max,
                    Sampler = KnownResamplers.Lanczos3,
                });
            });

            using var ms = new MemoryStream();
            img.SaveAsJpeg(ms, new JpegEncoder
            {
                Quality = 88,
                ColorType = JpegEncodingColor.Luminance,
            });
            byte[] outBytes = ms.ToArray();
            string sha = Convert.ToHexString(SHA256.HashData(outBytes)).ToLowerInvariant();
            return new CompressedMedia(outBytes, "jpg", "image/jpeg", sha, img.Width, img.Height);
        }

        throw new ArgumentException($"Unsupported attachmentType for folder compression: {attachmentType}");
    }

    public static CompressedMedia EncodeFingerprintGrayscalePng(
        byte[] rawGray,
        int width,
        int height,
        int dpi,
        int maxTargetKb = 55)
    {
        int clampedKb = Math.Clamp(maxTargetKb, 20, 200);
        int maxBytes = clampedKb * 1024;

        byte[] normalized = new byte[rawGray.Length];
        Buffer.BlockCopy(rawGray, 0, normalized, 0, rawGray.Length);
        NormalizeContrastInPlace(normalized);

        using Image<L8> img = Image.LoadPixelData<L8>(normalized, width, height);
        img.Metadata.ResolutionUnits = PixelResolutionUnit.PixelsPerInch;
        img.Metadata.HorizontalResolution = dpi;
        img.Metadata.VerticalResolution = dpi;

        // 1. Lossless 8-bit grayscale PNG first
        byte[] bestBytes = EncodePng(img, PngBitDepth.Bit8);
        int finalW = img.Width;
        int finalH = img.Height;

        if (bestBytes.Length > maxBytes)
        {
            // 2. High-clarity 4-bit grayscale PNG at full sensor resolution (16-level ridges)
            bestBytes = EncodePng(img, PngBitDepth.Bit4);
        }

        if (bestBytes.Length > maxBytes)
        {
            // 3. Proportional downscale fallback with 4-bit grayscale PNG to strictly respect target KB
            double[] scales = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];
            foreach (double s in scales)
            {
                int newW = Math.Max(100, (int)Math.Round(width * s));
                int newH = Math.Max(100, (int)Math.Round(height * s));
                using var scaled = img.Clone(ctx => ctx.Resize(new ResizeOptions
                {
                    Size = new Size(newW, newH),
                    Mode = ResizeMode.Max,
                    Sampler = KnownResamplers.Lanczos3,
                }));
                byte[] candidate = EncodePng(scaled, PngBitDepth.Bit4);
                bestBytes = candidate;
                finalW = scaled.Width;
                finalH = scaled.Height;
                if (bestBytes.Length <= maxBytes) break;
            }
        }

        string sha = Convert.ToHexString(SHA256.HashData(bestBytes)).ToLowerInvariant();
        return new CompressedMedia(bestBytes, "png", "image/png", sha, finalW, finalH);
    }

    private static byte[] EncodePng(Image<L8> img, PngBitDepth bitDepth)
    {
        using var ms = new MemoryStream();
        img.SaveAsPng(ms, new PngEncoder
        {
            ColorType = PngColorType.Grayscale,
            BitDepth = bitDepth,
            CompressionLevel = PngCompressionLevel.BestCompression,
        });
        return ms.ToArray();
    }

    private static void NormalizeContrastInPlace(byte[] gray)
    {
        Span<int> hist = stackalloc int[256];
        foreach (byte b in gray) hist[b]++;

        int clip = gray.Length / 200;
        int minVal = 0;
        int acc = 0;
        for (int i = 0; i < 256; i++)
        {
            acc += hist[i];
            if (acc > clip) { minVal = i; break; }
        }

        int maxVal = 255;
        acc = 0;
        for (int i = 255; i >= 0; i--)
        {
            acc += hist[i];
            if (acc > clip) { maxVal = i; break; }
        }

        int range = maxVal - minVal;
        if (range <= 16) return;

        for (int i = 0; i < gray.Length; i++)
        {
            gray[i] = (byte)Math.Clamp(((gray[i] - minVal) * 255) / range, 0, 255);
        }
    }
}
