using Microsoft.Web.WebView2.Core;
using W0rmerDock.Services;

namespace W0rmerDock;

/// <summary>
/// Answers every request the pages make, from files on this PC. Everything comes from one made-up address, so the
/// effects may read the pictures they draw with, and nothing ever goes out to the network.
/// </summary>
public sealed class ContentServer(
    CoreWebView2Environment environment, AppPaths paths, ThemeStore themes, IconService icons, WallpaperService wallpaper,
    StartMenu startMenu, LiveFolder live, NotesStore notes, Func<IReadOnlyList<string>> libraryFolders)
{
    public const string Origin = "https://dock.local";
    private const int ThumbnailSize = 96;

    private sealed record Found(byte[] Body, string Type, bool KeepForever);

    /// <summary>The wallpaper behind the panels, or behind the bar at the top. Every picture only reaches as far as its window.</summary>
    public Func<string, WallpaperService?>? WallpaperBehind { get; init; }

    /// <summary>What is open. The pages may ask for the icons of these programs.</summary>
    public OpenWindows? Open { get; init; }

    public void Attach(CoreWebView2 page)
    {
        page.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        page.WebResourceRequested += OnRequest;
        page.NavigationStarting += (_, e) =>
        {
            if (!e.Uri.StartsWith(Origin + "/", StringComparison.Ordinal)) e.Cancel = true;
        };
        page.NewWindowRequested += (_, e) => e.Handled = true;

        var settings = page.Settings;
        settings.AreDefaultContextMenusEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.IsZoomControlEnabled = false;
        settings.IsPinchZoomEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsReputationCheckingRequired = false; // only our own files are ever shown
    }

    private async void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var address = new Uri(e.Request.Uri);
        if (address.Scheme is "data" or "blob") return;
        using var deferral = e.GetDeferral();
        Found? found = null;
        try
        {
            if (address.GetLeftPart(UriPartial.Authority) == Origin) found = await Task.Run(() => FindAsync(address));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            Log.Write($"Could not serve {address.AbsolutePath}: {ex.Message}");
        }

        e.Response = found is null
            ? environment.CreateWebResourceResponse(null, 404, "Not found", "")
            : environment.CreateWebResourceResponse(new MemoryStream(found.Body), 200, "OK",
                $"Content-Type: {found.Type}\r\nCache-Control: {(found.KeepForever ? "max-age=31536000, immutable" : "no-cache")}");
    }

    private async Task<Found?> FindAsync(Uri address)
    {
        var parts = address.AbsolutePath.Trim('/').Split('/').Select(Uri.UnescapeDataString).ToArray();
        return parts switch
        {
            ["icons", var name] => FromFile(Path.Combine(paths.Icons, Path.GetFileName(name)), keep: true),
            ["library"] => Thumbnail(Uri.UnescapeDataString(address.Query.TrimStart('?'))),
            ["apps"] when Uri.UnescapeDataString(address.Query.TrimStart('?')) is var app && startMenu.Knows(app) => await SmallAsync(app),
            ["live", _, var name] when live.Find(name) is { } file => await SmallAsync(file),
            ["open", var id] when Open?.Program(id) is { } program => await icons.OpenAsync(program) is { } icon ? new Found(icon, "image/png", KeepForever: address.Query.Length > 1) : null,
            ["note", ['-', .. var folder], .. var name] => notes.PictureFile(folder, Path.Combine(name)) is { } file ? FromFile(file, keep: false) : null,
            ["wallpaper"] => PictureOf(wallpaper),
            ["wallpaper", var window] => PictureOf(WallpaperBehind?.Invoke(window)),
            ["themes", var id, var name] => themes.PictureFile(id, name) is { } file ? FromFile(file, keep: false) : null,
            _ => FromUi(parts),
        };
    }

    private static Found? PictureOf(WallpaperService? wallpaper) => wallpaper?.Picture is { } picture ? new Found(picture, "image/jpeg", KeepForever: true) : null;

    /// <summary>Only pictures inside the folders you chose for the icon picker.</summary>
    private Found? Thumbnail(string path) =>
        libraryFolders().Any(folder => Targets.IsInside(path, folder)) && icons.Thumbnail(path, ThumbnailSize) is { } picture
            ? new Found(picture, "image/png", KeepForever: true)
            : null;

    private async Task<Found?> SmallAsync(string target) =>
        await icons.SmallAsync(target) is { } picture ? new Found(picture, "image/png", KeepForever: false) : null;

    private Found? FromUi(string[] parts)
    {
        var file = Path.Combine([paths.Ui, .. parts]);
        // Built files carry a fingerprint in their name; the pages themselves do not.
        return Targets.IsInside(file, paths.Ui) ? FromFile(file, keep: parts.Length > 1) : null;
    }

    private static Found? FromFile(string file, bool keep) =>
        File.Exists(file) ? new Found(File.ReadAllBytes(file), TypeOf(file), keep) : null;

    private static string TypeOf(string file) => Path.GetExtension(file).ToLowerInvariant() switch
    {
        ".html" => "text/html; charset=utf-8",
        ".js" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".json" => "application/json",
        ".svg" => "image/svg+xml",
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        ".woff2" => "font/woff2",
        _ => "application/octet-stream",
    };
}
