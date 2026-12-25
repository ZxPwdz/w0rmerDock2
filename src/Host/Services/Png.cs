using System.Drawing.Imaging;

namespace W0rmerDock.Services;

internal static class Png
{
    /// <summary>
    /// Looked up once. "Save(…, ImageFormat.Png)" does that by itself, but if several threads save their first picture at the
    /// same moment, as when many icons are asked for at once, some of them don't find it.
    /// </summary>
    private static readonly ImageCodecInfo Encoder = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Png.Guid);

    public static void SaveAsPng(this Image picture, Stream to) => picture.Save(to, Encoder, null);
}
