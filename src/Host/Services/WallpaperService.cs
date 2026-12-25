using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <summary>
/// A picture of the wallpaper exactly as it lies behind the dock or one of its companions, for looks made of glass. Windows
/// offers no way to blur what is behind a see-through window on Windows 10, so the page bends this picture instead.
/// </summary>
public sealed class WallpaperService
{
    private static int _versions;
    private string? _signature;

    /// <summary>The composed picture (JPEG), or null while none is needed.</summary>
    public byte[]? Picture { get; private set; }

    /// <summary>Another one for every picture, so the page knows to load it again.</summary>
    public int Version { get; private set; }

    /// <summary>Composes the part of the wallpaper behind this area. Returns true if it changed.</summary>
    public bool Update(Rectangle area)
    {
        var screen = Screen.FromRectangle(area);
        var (file, position, background) = Read(screen);
        var stamp = file is null ? 0 : File.GetLastWriteTimeUtc(file).Ticks;
        var signature = $"{file}|{stamp}|{position}|{background}|{area}|{screen.Bounds}";
        if (signature == _signature) return false;
        _signature = signature;

        using var picture = Compose(file, position, background, screen.Bounds, area);
        using var buffer = new MemoryStream();
        using var quality = new EncoderParameters(1);
        quality.Param[0] = new EncoderParameter(Encoder.Quality, 93L);
        picture.Save(buffer, ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid), quality);
        Picture = buffer.ToArray();
        Version = ++_versions;
        return true;
    }

    internal static Bitmap Compose(string? file, WallpaperPosition position, Color background, Rectangle screen, Rectangle area)
    {
        var result = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(result);
        g.Clear(background);
        if (file is null) return result;

        using var stream = File.OpenRead(file);
        using var image = Image.FromStream(stream);
        if (position == WallpaperPosition.Span) screen = SystemInformation.VirtualScreen;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TranslateTransform(screen.X - area.X, screen.Y - area.Y); // from here on, 0,0 is the screen's corner

        if (position == WallpaperPosition.Tile)
        {
            using var tile = new TextureBrush(image);
            g.FillRectangle(tile, 0, 0, screen.Width, screen.Height);
            return result;
        }

        double across = (double)screen.Width / image.Width, down = (double)screen.Height / image.Height;
        var (sx, sy) = position switch
        {
            WallpaperPosition.Center => (1.0, 1.0),
            WallpaperPosition.Stretch => (across, down),
            WallpaperPosition.Fit => (Math.Min(across, down), Math.Min(across, down)),
            _ => (Math.Max(across, down), Math.Max(across, down)), // fill and span
        };
        var size = new SizeF((float)(image.Width * sx), (float)(image.Height * sy));
        g.DrawImage(image, (screen.Width - size.Width) / 2, (screen.Height - size.Height) / 2, size.Width, size.Height);
        return result;
    }

    private static (string? File, WallpaperPosition Position, Color Background) Read(Screen screen)
    {
        IDesktopWallpaper? desktop = null;
        try
        {
            desktop = (IDesktopWallpaper)new DesktopWallpaper();
            desktop.GetPosition(out var position);
            desktop.GetBackgroundColor(out var color);
            var background = Color.FromArgb((int)(color & 0xFF), (int)(color >> 8 & 0xFF), (int)(color >> 16 & 0xFF));

            string? file = null;
            desktop.GetMonitorDevicePathCount(out var monitors);
            for (uint i = 0; i < monitors && file is null; i++)
            {
                if (desktop.GetMonitorDevicePathAt(i, out var id) != 0) continue;
                if (desktop.GetMonitorRECT(id, out var r) != 0) continue; // listed, but not switched on
                if (r.Left != screen.Bounds.Left || r.Top != screen.Bounds.Top) continue;
                desktop.GetWallpaper(id, out file);
            }

            if (!File.Exists(file)) file = Transcoded;
            return (File.Exists(file) ? file : null, position, background);
        }
        catch (Exception ex) when (ex is COMException or InvalidCastException)
        {
            Log.Write($"Could not ask Windows for the wallpaper: {ex.Message}");
            return (File.Exists(Transcoded) ? Transcoded : null, WallpaperPosition.Fill, Color.Black);
        }
        finally
        {
            if (desktop is not null) Marshal.ReleaseComObject(desktop);
        }
    }

    /// <summary>Windows' own copy, for when the original picture has been deleted.</summary>
    private static string Transcoded => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Windows\Themes\TranscodedWallpaper");

    public enum WallpaperPosition { Center, Tile, Stretch, Fit, Fill, Span }

    [ComImport, Guid("C2CF3110-460E-4fc1-B9D0-8A1C0C9CC4BD")]
    private class DesktopWallpaper;

    [ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDesktopWallpaper
    {
        void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string? monitor, [MarshalAs(UnmanagedType.LPWStr)] string file);
        [PreserveSig] int GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string? monitor, [MarshalAs(UnmanagedType.LPWStr)] out string file);
        [PreserveSig] int GetMonitorDevicePathAt(uint index, [MarshalAs(UnmanagedType.LPWStr)] out string monitor);
        void GetMonitorDevicePathCount(out uint count);
        [PreserveSig] int GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitor, out Win32.RECT rect);
        void SetBackgroundColor(uint color);
        void GetBackgroundColor(out uint color);
        void SetPosition(WallpaperPosition position);
        void GetPosition(out WallpaperPosition position);
    }
}
