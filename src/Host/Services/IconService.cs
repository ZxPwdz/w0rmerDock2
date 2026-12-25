using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using W0rmerDock.Native;

namespace W0rmerDock.Services;

public sealed record DockIconFile(string File, string Shape, int Pixels);

/// <summary>
/// Finds the best icon for something, trims it so that every icon fills the same share of its plate, and keeps a copy
/// in data\icons. (v1 asked for 32 pixel icons and stretched them, which is why they looked soft.)
/// </summary>
public sealed class IconService(AppPaths paths)
{
    public const int Size = 256;
    private const byte Visible = 24; // alpha below this is a shadow or fringe, not part of the shape
    private readonly Lock _saving = new();
    private static readonly HttpClient Web = new() { Timeout = TimeSpan.FromSeconds(5) };

    public Task<DockIconFile?> FromShellAsync(string target) => ShellInterop.OnShellThread(() =>
    {
        // An image file is its own best icon.
        if (IsImage(target) && System.IO.File.Exists(target)) return FromImage(target);
        using var icon = ShellInterop.LoadIcon(target, Size);
        if (icon is null) return null;
        using var small = SmallIconInFrame(icon);
        return Keep(small ?? icon, Path.GetFileNameWithoutExtension(target));
    });

    public DockIconFile? FromImage(string path)
    {
        try
        {
            using var stream = System.IO.File.OpenRead(path);
            using var image = path.EndsWith(".ico", StringComparison.OrdinalIgnoreCase)
                ? new Icon(stream, Size, Size).ToBitmap()
                : new Bitmap(stream);
            return Keep(image, Path.GetFileNameWithoutExtension(path));
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or ExternalException or UnauthorizedAccessException)
        {
            Log.Write($"Could not read the picture {path}: {ex.Message}");
            return null;
        }
    }

    /// <summary>Asks the site itself for its icon. Nothing is sent to third-party icon services.</summary>
    public async Task<DockIconFile?> FromWebsiteAsync(Uri site)
    {
        foreach (var name in new[] { "/apple-touch-icon.png", "/favicon.ico" })
        {
            try
            {
                using var response = await Web.GetAsync(new Uri(site, name));
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 2_000_000) continue;
                var bytes = await response.Content.ReadAsByteArrayAsync();
                using var stream = new MemoryStream(bytes);
                using var image = name.EndsWith(".ico") && bytes is [0, 0, 1, 0, ..]
                    ? new Icon(stream, Size, Size).ToBitmap()
                    : new Bitmap(stream);
                return Keep(image, site.Host);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or ArgumentException or ExternalException)
            {
                // No usable icon at this address; try the next one.
            }
        }

        return null;
    }

    public static bool IsImage(string path) =>
        Path.GetExtension(path).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".bmp" or ".gif" or ".ico";

    private DockIconFile? Keep(Bitmap source, string name)
    {
        if (Trim(source) is not { } trimmed) return null;
        using (trimmed.Image)
        {
            using var buffer = new MemoryStream();
            trimmed.Image.Save(buffer, ImageFormat.Png);
            var bytes = buffer.ToArray();
            // The name changes with the content, so the page may cache it forever.
            var file = $"{Slug(name)}-{Convert.ToHexStringLower(SHA256.HashData(bytes))[..8]}.png";
            var path = Path.Combine(paths.Icons, file);
            lock (_saving) // several items are often added at once, and may share an icon
                if (!System.IO.File.Exists(path)) System.IO.File.WriteAllBytes(path, bytes);
            return new DockIconFile(file, trimmed.Shape, trimmed.Image.Width);
        }
    }

    internal static string Slug(string name)
    {
        var safe = new string([.. name.ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-')]).Trim('-');
        while (safe.Contains("--")) safe = safe.Replace("--", "-");
        return safe.Length == 0 ? "icon" : safe[..Math.Min(safe.Length, 40)].Trim('-');
    }

    // ---- trimming ------------------------------------------------------------------------------------------------

    /// <summary>
    /// Cuts away the empty border and centres what is left on a square, never enlarging it. The shape tells the page
    /// how big to draw it: a full square looks larger than a circle of the same width. Null if nothing is visible.
    /// </summary>
    internal static (Bitmap Image, string Shape)? Trim(Bitmap source, int most = Size)
    {
        using var readable = new Bitmap(source.Width, source.Height, PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(readable))
        {
            g.CompositingMode = CompositingMode.SourceCopy;
            g.DrawImage(source, new Rectangle(0, 0, source.Width, source.Height)); // ignore the file's DPI
        }

        if (Measure(readable) is not { } found) return null;
        var (box, filled) = found;
        var side = Math.Max(box.Width, box.Height);
        var size = Math.Min(most, side);
        var scale = (double)size / side;
        var target = new Bitmap(size, size, PixelFormat.Format32bppPArgb);

        using (var shrunk = HalveUntilClose(readable, ref box, size))
        using (var g = Graphics.FromImage(target))
        using (var edges = new ImageAttributes())
        {
            edges.SetWrapMode(WrapMode.TileFlipXY); // no pale line around the edge
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            var width = (int)Math.Round(found.Box.Width * scale);
            var height = (int)Math.Round(found.Box.Height * scale);
            g.DrawImage(shrunk ?? readable, new Rectangle((size - width) / 2, (size - height) / 2, width, height),
                box.X, box.Y, box.Width, box.Height, GraphicsUnit.Pixel, edges);
        }

        var squarish = Math.Min(found.Box.Width, found.Box.Height) >= side * 0.9;
        var shape = squarish && filled >= 0.9 ? "tile" : squarish && filled is > 0.74 and < 0.84 ? "round" : "free";
        return (target, shape);
    }

    /// <summary>One big reduction skips pixels and looks jagged (some icons are 3000 pixels wide), so go in halves.</summary>
    private static Bitmap? HalveUntilClose(Bitmap source, ref Rectangle box, int size)
    {
        Bitmap? current = null;
        while (Math.Max(box.Width, box.Height) > size * 2)
        {
            var next = new Bitmap(Math.Max(1, box.Width / 2), Math.Max(1, box.Height / 2), PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(next))
            using (var edges = new ImageAttributes())
            {
                edges.SetWrapMode(WrapMode.TileFlipXY);
                g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(current ?? source, new Rectangle(Point.Empty, next.Size),
                    box.X, box.Y, box.Width, box.Height, GraphicsUnit.Pixel, edges);
            }

            current?.Dispose();
            current = next;
            box = new Rectangle(Point.Empty, next.Size);
        }

        return current;
    }

    /// <summary>
    /// For programs without a large icon, Windows returns a large picture with the small icon in the middle and a thin
    /// frame around the edge. This cuts out the small icon. Null when the picture is not one of those.
    /// </summary>
    internal static Bitmap? SmallIconInFrame(Bitmap image)
    {
        const int frame = 6;
        if (image.Width < 128 || Measure(image) is not { } all || all.Box.Size != image.Size) return null;
        if (Measure(image, frame) is not { } inner) return null;
        var gap = Math.Min(Math.Min(inner.Box.Left, inner.Box.Top), Math.Min(image.Width - inner.Box.Right, image.Height - inner.Box.Bottom));
        return gap < image.Width / 5 ? null : image.Clone(inner.Box, PixelFormat.Format32bppPArgb);
    }

    /// <summary>The visible part, and how much of that rectangle is actually filled.</summary>
    private static (Rectangle Box, double Filled)? Measure(Bitmap image, int skipBorder = 0)
    {
        var data = image.LockBits(new Rectangle(Point.Empty, image.Size), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
        var row = new byte[data.Stride];
        int left = int.MaxValue, top = int.MaxValue, right = -1, bottom = -1;
        long solid = 0;
        for (var y = skipBorder; y < image.Height - skipBorder; y++)
        {
            Marshal.Copy(data.Scan0 + y * data.Stride, row, 0, row.Length);
            for (var x = skipBorder; x < image.Width - skipBorder; x++)
            {
                var alpha = row[x * 4 + 3];
                if (alpha < Visible) continue;
                if (alpha >= 128) solid++;
                if (x < left) left = x;
                if (x > right) right = x;
                if (y < top) top = y;
                if (y > bottom) bottom = y;
            }
        }

        image.UnlockBits(data);
        if (right < 0) return null;
        var box = Rectangle.FromLTRB(left, top, right + 1, bottom + 1);
        return (box, (double)solid / (box.Width * box.Height));
    }

    // ---- small ones for lists ------------------------------------------------------------------------------------

    private const int SmallSize = 128, MostKept = 400;
    private readonly SemaphoreSlim _few = new(3); // Windows takes its time for these, and a folder wants sixty at once
    private readonly Dictionary<string, byte[]> _small = [];

    /// <summary>
    /// The icon of an app, file or folder as a PNG, for the search and for folders that show a real one. Photos and films
    /// show what is in them. Kept in memory only.
    /// </summary>
    public Task<byte[]?> SmallAsync(string target) =>
        InMemoryAsync(target, SmallSize, () => ShellInterop.LoadIcon(target, SmallSize, preview: true));

    /// <summary>
    /// The icon of a program that is open, as large as those on the dock. If its file has none, the one of its window has to do.
    /// Kept in memory only.
    /// </summary>
    internal Task<byte[]?> OpenAsync(OpenProgram program) => InMemoryAsync(program.Target, Size, () =>
        (program.Window.StoreId is not null || ShellInterop.HasIcon(program.Target) ? null : ShellInterop.IconOf(program.Window.Handle))
        ?? ShellInterop.LoadIcon(program.Target, Size));

    private async Task<byte[]?> InMemoryAsync(string target, int size, Func<Bitmap?> load)
    {
        var key = $"{size}|{target}|{(Targets.IsShellPlace(target) ? 0 : System.IO.File.GetLastWriteTimeUtc(target).Ticks)}";
        lock (_small) if (_small.TryGetValue(key, out var kept)) return kept;
        await _few.WaitAsync();
        try
        {
            var picture = await ShellInterop.OnShellThread(() =>
            {
                using var icon = load();
                if (icon is null) return null;
                using var inner = SmallIconInFrame(icon);
                if (Trim(inner ?? icon, size) is not { } trimmed) return null;
                using (trimmed.Image)
                {
                    using var buffer = new MemoryStream();
                    trimmed.Image.Save(buffer, ImageFormat.Png);
                    return buffer.ToArray();
                }
            });
            if (picture is null) return null;
            lock (_small)
            {
                if (_small.Count >= MostKept) _small.Clear();
                _small[key] = picture;
            }

            return picture;
        }
        finally
        {
            _few.Release();
        }
    }

    // ---- the icon library ----------------------------------------------------------------------------------------

    public sealed record LibraryIcon(string Path, string Name, string Group);

    /// <summary>Every picture in the given folders. v1 kept its skins and plates among the icons; those are left out.</summary>
    public static List<LibraryIcon> ListLibrary(IEnumerable<string> folders)
    {
        var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true };
        return [.. from folder in folders.Where(Directory.Exists)
                   from file in Directory.EnumerateFiles(folder, "*", options)
                   where IsImage(file)
                   let name = Path.GetFileNameWithoutExtension(file)
                   where !name.StartsWith("dock-", StringComparison.OrdinalIgnoreCase)
                         && name is not ("icon_background" or "icon_overlay" or "error" or "DockIcon")
                   let place = Path.GetRelativePath(folder, Path.GetDirectoryName(file)!)
                   orderby name
                   select new LibraryIcon(file, name, place == "." ? "" : place)];
    }

    /// <summary>A small cached preview, because some packs hold a megabyte per icon.</summary>
    public byte[]? Thumbnail(string path, int size)
    {
        var info = new FileInfo(path);
        if (!info.Exists || !IsImage(path)) return null;
        var key = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{path}|{info.LastWriteTimeUtc.Ticks}|{size}"));
        var cached = Path.Combine(paths.Cache, Convert.ToHexStringLower(key)[..24] + ".png");
        if (System.IO.File.Exists(cached)) return System.IO.File.ReadAllBytes(cached);
        try
        {
            using var stream = info.OpenRead();
            using var source = path.EndsWith(".ico", StringComparison.OrdinalIgnoreCase)
                ? new Icon(stream, size, size).ToBitmap()
                : new Bitmap(stream);
            var scale = Math.Min(1.0, (double)size / Math.Max(source.Width, source.Height));
            using var small = new Bitmap(source, Math.Max(1, (int)(source.Width * scale)), Math.Max(1, (int)(source.Height * scale)));
            using var buffer = new MemoryStream();
            small.Save(buffer, ImageFormat.Png);
            var bytes = buffer.ToArray();
            try { System.IO.File.WriteAllBytes(cached, bytes); }
            catch (IOException) { /* being written by another request for the same icon */ }
            return bytes;
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or ExternalException)
        {
            return null;
        }
    }
}
