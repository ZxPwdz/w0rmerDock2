using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using W0rmerDock.Models;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock.Import;

/// <summary>
/// Brings over a w0rmerDock 1 setup: the icons in order, the skin, and all skin pictures. The old installation is only
/// ever read.
/// </summary>
public sealed class V1Importer(Targets targets, IconService icons, ThemeStore themes)
{
    // v1 grabbed icons at this size. One this small was made automatically and can be replaced by a sharp one;
    // anything larger was picked by hand and is kept.
    private const int V1AutoIconSize = 32;

    private sealed record V1Icon(string? IconFile, string? ExePath, string? Hotkey);

    private sealed record V1Settings(
        string? Skin, string? Position, Dictionary<int, V1Icon>? IconPositions, bool ShowSystemInformation);

    /// <summary>The settings file of a running v1, if there is one.</summary>
    public static string? FindRunningInstall()
    {
        foreach (var process in Process.GetProcessesByName("w0rmerDock"))
        {
            using (process)
            {
                try
                {
                    var folder = Path.GetDirectoryName(process.MainModule?.FileName);
                    var settings = folder is null ? null : Path.Combine(folder, "settings.json");
                    if (File.Exists(settings)) return settings;
                }
                catch (System.ComponentModel.Win32Exception)
                {
                    // Not ours to look into.
                }
            }
        }

        return null;
    }

    public async Task<DockConfig> ImportAsync(string settingsFile)
    {
        var v1 = JsonSerializer.Deserialize<V1Settings>(await File.ReadAllTextAsync(settingsFile))
                 ?? throw new InvalidDataException("That isn't a w0rmerDock settings file.");
        var resources = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(settingsFile))!, "Resources");
        ImportSkins(resources);

        var config = new DockConfig
        {
            Theme = ThemeFor(v1.Skin),
            Edge = v1.Position == "Top" ? DockEdge.Top : DockEdge.Bottom,
            ShowSystemInfo = v1.ShowSystemInformation,
            IconFolders = Directory.Exists(resources) ? [resources] : [],
        };

        // Each icon may involve a slow program file, so work on them side by side but keep the order.
        var items = (v1.IconPositions ?? []).OrderBy(p => p.Key).Select(p => ImportIconAsync(p.Value)).ToList();
        config.Items.AddRange(await Task.WhenAll(items));
        return config;
    }

    private async Task<DockItem> ImportIconAsync(V1Icon old)
    {
        var target = old.ExePath ?? "";
        var item = targets.IsMissing(target)
            ? new DockItem { Name = NameOfMissing(old), Target = target }
            : await targets.CreateItemAsync(new DroppedItem(target, null));
        item.Hotkey = string.IsNullOrWhiteSpace(old.Hotkey) ? null : old.Hotkey;

        var fromV1 = old.IconFile is { } file && File.Exists(file) ? icons.FromImage(file) : null;
        var pickedByHand = fromV1 is not null && PixelWidth(old.IconFile!) > V1AutoIconSize;
        if (fromV1 is not null && (pickedByHand || item.Icon is null))
        {
            item.Icon = fromV1.File;
            item.IconShape = fromV1.Shape;
        }

        return item;
    }

    private static string NameOfMissing(V1Icon old) =>
        !string.IsNullOrWhiteSpace(old.ExePath) ? Targets.NameFor(old.ExePath)
        : old.IconFile is not null ? Targets.CleanName(Path.GetFileNameWithoutExtension(old.IconFile))
        : "Untitled";

    private static int PixelWidth(string image)
    {
        try
        {
            using var picture = Image.FromFile(image);
            return picture.Width;
        }
        catch (Exception ex) when (ex is OutOfMemoryException or IOException)
        {
            return 0;
        }
    }

    // ---- skins ---------------------------------------------------------------------------------------------------

    /// <summary>Every dock*.png becomes a look of its own. The page works out where its corners are.</summary>
    private void ImportSkins(string resources)
    {
        if (!Directory.Exists(resources)) return;
        var known = themes.List().Select(t => (string?)t["id"]).ToHashSet();
        foreach (var skin in Directory.GetFiles(resources, "dock*.png").Order())
        {
            var id = SkinId(skin);
            if (known.Contains(id)) continue;
            var picture = themes.AddPicture(id, skin);
            var (top, bottom) = PictureColours.Find(skin);
            var look = new JsonObject { ["id"] = id, ["name"] = SkinName(skin), ["skin"] = picture, ["accent"] = top };
            if (bottom != top) (look["accent2"], look["accentFlow"]) = (bottom, "down");
            themes.Save(look);
        }
    }

    /// <summary>The plain skins were rebuilt as live looks. The others keep using their picture.</summary>
    internal static string ThemeFor(string? skin) => Path.GetFileNameWithoutExtension(skin ?? "").ToLowerInvariant() switch
    {
        "" or "dock-skin" => "classic-red",
        "dock-blue" or "dock-blue-extended" => "classic-blue",
        "dock-pink" => "classic-pink",
        "dock-white" => "classic-white",
        _ => SkinId(skin!),
    };

    internal static string SkinId(string file) => "v1-" + IconService.Slug(Path.GetFileNameWithoutExtension(file));

    /// <summary>"dock-skin-HardBluePink" becomes "Hard Blue Pink (v1)".</summary>
    internal static string SkinName(string file)
    {
        var name = Path.GetFileNameWithoutExtension(file);
        if (name.StartsWith("dock-", StringComparison.OrdinalIgnoreCase)) name = name[5..];
        if (name.StartsWith("skin-", StringComparison.OrdinalIgnoreCase)) name = name[5..];
        var words = System.Text.RegularExpressions.Regex.Replace(name, "(?<=[a-z])(?=[A-Z])", " ").Split(' ', '-', '_');
        return string.Join(' ', words.Where(w => w.Length > 0).Select(w => char.ToUpperInvariant(w[0]) + w[1..])) + " (v1)";
    }
}
