using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;
using W0rmerDock.Models;

namespace W0rmerDock.Services;

/// <summary>
/// The looks. Built-in ones ship as themes\*.json. Yours live in data\themes\{id}\theme.json with any pictures beside
/// them, and can be shared as a single .w0rmtheme file. What the settings mean is entirely up to the page.
/// </summary>
public sealed class ThemeStore(AppPaths paths)
{
    public const string Extension = ".w0rmtheme";
    private const long MaxPictureBytes = 20_000_000;

    public List<JsonObject> List()
    {
        var themes = new List<JsonObject>();
        if (Directory.Exists(paths.BuiltInThemes))
        {
            foreach (var file in Directory.GetFiles(paths.BuiltInThemes, "*.json").Order())
                if (Read(file) is { } theme) { theme["builtIn"] = true; themes.Add(theme); }
            themes = [.. themes.OrderBy(t => (int?)t["order"] ?? int.MaxValue)];
        }

        foreach (var folder in Directory.GetDirectories(paths.UserThemes).Order())
            if (Read(Path.Combine(folder, "theme.json")) is { } theme) { theme["id"] = Path.GetFileName(folder); themes.Add(theme); }
        return themes;
    }

    /// <summary>Saves one of your looks and returns its id. Built-in looks are never overwritten.</summary>
    public string Save(JsonObject theme)
    {
        theme = (JsonObject)theme.DeepClone();
        theme.Remove("builtIn");
        theme.Remove("order");
        theme.Remove("group");
        var id = (string?)theme["id"];
        if (string.IsNullOrEmpty(id) || !IsSafeId(id) || IsBuiltIn(id)) id = FreeId((string?)theme["name"] ?? "My look");
        theme["id"] = id;
        var folder = Directory.CreateDirectory(Path.Combine(paths.UserThemes, id)).FullName;
        File.WriteAllText(Path.Combine(folder, "theme.json"), theme.ToJsonString(DockJson.Options));
        return id;
    }

    /// <summary>A copy under another name, pictures included. Returns its id.</summary>
    public string Copy(string id, string name)
    {
        var theme = List().FirstOrDefault(t => (string?)t["id"] == id) ?? throw new ArgumentException("Unknown look.", nameof(id));
        var copy = FreeId(name);
        var folder = Directory.CreateDirectory(Path.Combine(paths.UserThemes, copy)).FullName;
        if (!IsBuiltIn(id))
            foreach (var file in Directory.GetFiles(Path.Combine(paths.UserThemes, id))) File.Copy(file, Path.Combine(folder, Path.GetFileName(file)));
        theme["id"] = copy;
        theme["name"] = name;
        return Save(theme);
    }

    public void Delete(string id)
    {
        if (!IsSafeId(id)) return;
        var folder = Path.Combine(paths.UserThemes, id);
        if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
    }

    /// <summary>Copies a picture next to a look and returns the name to refer to it by.</summary>
    public string AddPicture(string id, string source)
    {
        if (!IsSafeId(id)) throw new ArgumentException("Unknown look.", nameof(id));
        if (!IconService.IsImage(source) || new FileInfo(source).Length > MaxPictureBytes)
            throw new InvalidOperationException("That file isn't a picture the dock can use.");
        var folder = Directory.CreateDirectory(Path.Combine(paths.UserThemes, id)).FullName;
        var (slug, type) = (IconService.Slug(Path.GetFileNameWithoutExtension(source)), Path.GetExtension(source).ToLowerInvariant());

        // Another picture of the same name gets a number: the pages remember pictures by name.
        var name = slug + type;
        for (var n = 2; File.Exists(Path.Combine(folder, name)) && !SameContent(source, Path.Combine(folder, name)); n++) name = $"{slug}-{n}{type}";
        File.Copy(source, Path.Combine(folder, name), overwrite: true);
        return name;
    }

    private static bool SameContent(string a, string b) =>
        new FileInfo(a).Length == new FileInfo(b).Length && File.ReadAllBytes(a).AsSpan().SequenceEqual(File.ReadAllBytes(b));

    public string? PictureFile(string id, string name)
    {
        if (!IsSafeId(id) || name != Path.GetFileName(name) || !IconService.IsImage(name)) return null;
        var file = Path.Combine(paths.UserThemes, id, name);
        return File.Exists(file) ? file : null;
    }

    // ---- sharing -------------------------------------------------------------------------------------------------

    public void Export(string id, string destination)
    {
        File.Delete(destination);
        using var zip = ZipFile.Open(destination, ZipArchiveMode.Create);
        if (IsBuiltIn(id))
        {
            zip.CreateEntryFromFile(Path.Combine(paths.BuiltInThemes, id + ".json"), "theme.json");
            return;
        }

        if (!IsSafeId(id)) throw new ArgumentException("Unknown look.", nameof(id));
        foreach (var file in Directory.GetFiles(Path.Combine(paths.UserThemes, id)))
            zip.CreateEntryFromFile(file, Path.GetFileName(file));
    }

    /// <summary>
    /// Adds a look from a .w0rmtheme file, which may come from a stranger: only theme.json and pictures are taken, by
    /// bare file name, with a size limit.
    /// </summary>
    public string Import(string file)
    {
        using var zip = ZipFile.OpenRead(file);
        var manifest = zip.GetEntry("theme.json") ?? throw new InvalidDataException("That file isn't a w0rmerDock look.");
        if (manifest.Length > 1_000_000) throw new InvalidDataException("That look's settings are far too large.");
        using var reader = new StreamReader(manifest.Open());
        var theme = JsonNode.Parse(reader.ReadToEnd()) as JsonObject ?? throw new InvalidDataException("That look can't be read.");

        var id = FreeId((string?)theme["name"] ?? Path.GetFileNameWithoutExtension(file));
        theme["id"] = id;
        var folder = Directory.CreateDirectory(Path.Combine(paths.UserThemes, id)).FullName;
        foreach (var entry in zip.Entries.Where(e => e.FullName == e.Name && IconService.IsImage(e.Name) && e.Length <= MaxPictureBytes))
            entry.ExtractToFile(Path.Combine(folder, entry.Name), overwrite: true);
        return Save(theme);
    }

    // ---- ids -----------------------------------------------------------------------------------------------------

    private bool IsBuiltIn(string id) => IsSafeId(id) && File.Exists(Path.Combine(paths.BuiltInThemes, id + ".json"));

    /// <summary>Ids become folder names, so nothing that could point elsewhere is allowed.</summary>
    internal static bool IsSafeId(string id) =>
        id.Length is > 0 and <= 60 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    private string FreeId(string name)
    {
        var slug = IconService.Slug(name);
        var id = slug;
        for (var n = 2; IsBuiltIn(id) || Directory.Exists(Path.Combine(paths.UserThemes, id)); n++) id = $"{slug}-{n}";
        return id;
    }

    private static JsonObject? Read(string file)
    {
        try
        {
            return File.Exists(file)
                ? JsonNode.Parse(File.ReadAllText(file), documentOptions: new JsonDocumentOptions
                    { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) as JsonObject
                : null;
        }
        catch (JsonException ex)
        {
            Log.Write($"Skipped the look {file}: {ex.Message}");
            return null;
        }
    }
}
