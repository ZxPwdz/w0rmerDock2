using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using W0rmerDock.Native;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

/// <summary>A throwaway folder with a dock's services in it, and helpers to put known files there.</summary>
public sealed class Sandbox : IDisposable
{
    public Sandbox()
    {
        Folder = Directory.CreateTempSubdirectory("w0rmerdock-test-").FullName;
        Paths = new AppPaths(Directory.CreateDirectory(At("app")).FullName);
        Icons = new IconService(Paths);
        Targets = new Targets(Paths, Icons);
        Themes = new ThemeStore(Paths);
    }

    public string Folder { get; }
    public AppPaths Paths { get; }
    public IconService Icons { get; }
    public Targets Targets { get; }
    public ThemeStore Themes { get; }

    public string At(params string[] parts) => Path.Combine([Folder, .. parts]);

    public string File(string name, string content = "")
    {
        var path = At(name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        System.IO.File.WriteAllText(path, content);
        return path;
    }

    public string Shortcut(string name, string target)
    {
        var path = At(name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        ShellInterop.WriteShortcut(path, target);
        return path;
    }

    public string Picture(string name, int width, int height, Action<Graphics>? draw = null)
    {
        var path = At(name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using var image = Draw(width, height, draw ?? (g => g.Clear(Color.Red)));
        image.Save(path, ImageFormat.Png);
        return path;
    }

    public static Bitmap Draw(int width, int height, Action<Graphics> draw)
    {
        var image = new Bitmap(width, height, PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(image);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.Half; // rectangles land exactly on whole pixels
        draw(g);
        return image;
    }

    public void Dispose() => Directory.Delete(Folder, recursive: true);
}
