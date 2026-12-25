using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using W0rmerDock.Windows;

namespace W0rmerDock.Models;

public enum DockEdge { Bottom, Top }

public enum HoverMode { Pop, Wave, Lift, Tilt, Jelly, None }

/// <summary>What lights up on the icon under the mouse. "Look" leaves it to the look.</summary>
public enum HoverLight { Look, None, Glow, Ring, Rim, Beam, Shine, Sparks, Glitch }

/// <summary>
/// Everything the dock remembers, saved as data\dock.json. The page has the same shape in src/Ui/src/model/config.ts.
/// </summary>
public sealed class DockConfig
{
    public int Version { get; set; } = 2;
    public string Theme { get; set; } = "classic-red";
    public DockEdge Edge { get; set; } = DockEdge.Bottom;
    public int EdgeMargin { get; set; } = 40;
    public DockLayer Layer { get; set; } = DockLayer.Desktop;
    public int PlateSize { get; set; } = 52;
    public int Gap { get; set; } = 10;
    public HoverMode Hover { get; set; } = HoverMode.Pop;
    public double HoverScale { get; set; } = 1.2;
    public HoverLight HoverLight { get; set; } = HoverLight.Look;

    /// <summary>What stands between two groups of icons: "light", "groove", "dots", "slashes" or "space". "look" leaves it to the look.</summary>
    public string Divider { get; set; } = "look";

    public bool ShowNames { get; set; } = true;
    public bool ShowSystemInfo { get; set; }

    /// <summary>Slides away while it is not needed. It is in front of other windows then, or it could never be called back.</summary>
    public bool AutoHide { get; set; }

    /// <summary>A dot under every app with an open window, and a click brings that to the front.</summary>
    public bool ShowRunning { get; set; } = true;

    /// <summary>What shows at the end of the bar while it has a window open, although it has no icon on the bar.</summary>
    public OpenFilter Open { get; set; } = new();

    public TopBar Top { get; set; } = new();

    /// <summary>Opens the search from anywhere. Empty for none.</summary>
    public string SearchHotkey { get; set; } = "Ctrl+Alt+D";

    /// <summary>Opens the notes from anywhere, and puts them away again. Empty for none.</summary>
    public string NotesHotkey { get; set; } = "Ctrl+Alt+N";

    /// <summary>How strong and fast everything moves that moves by itself: 1 is as the look was made, 0 a still picture.</summary>
    public double Animations { get; set; } = 1;

    /// <summary>The switch there was before "Animations". It is only read, from older settings, and never written again.</summary>
    public bool Effects { set { if (!value) Animations = 0; } }

    /// <summary>Folders the icon picker searches.</summary>
    public List<string> IconFolders { get; set; } = [];

    public List<DockItem> Items { get; set; } = [];

    /// <summary>The docks to switch between, once there is more than one, and which of them "Items" and "Theme" belong to.</summary>
    public List<DockPage>? Docks { get; set; }

    public string? Dock { get; set; }

    /// <summary>The panels on the desktop itself, the last one in front.</summary>
    public List<DeskPanel> Desk { get; set; } = [];

    /// <summary>They can't be dragged by accident.</summary>
    public bool DeskLocked { get; set; }

    /// <summary>Settings written by a newer version survive a round trip through this one.</summary>
    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }

    /// <summary>Every app on the dock, whether it sits on the bar or inside a folder, those on the other docks included.</summary>
    [JsonIgnore] public IEnumerable<DockItem> Apps =>
        AppsIn(Items).Concat((Docks ?? []).Where(d => d.Id != Dock).SelectMany(d => AppsIn(d.Items ?? [])));

    private static IEnumerable<DockItem> AppsIn(IEnumerable<DockItem> items) =>
        items.SelectMany(i => i.Kind switch { "folder" => i.Items ?? [], "app" => [i], _ => (IEnumerable<DockItem>)[] });

    /// <summary>What the widgets on the bar measure.</summary>
    [JsonIgnore] public IEnumerable<string> Widgets => Items.Where(i => i.Kind == "widget").Select(i => i.Widget ?? "");
}

/// <summary>Which programs show themselves for as long as they have a window open.</summary>
public class OpenFilter
{
    /// <summary>The ones somebody has decided about.</summary>
    public List<OpenChoice> Apps { get; set; } = [];

    /// <summary>Whether all the others show as well.</summary>
    public bool Others { get; set; }

    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }
}

/// <param name="Id">The name of its program file, such as "brave.exe", or the id of an app from the Store.</param>
/// <param name="Name">For when it isn't open.</param>
public sealed record OpenChoice(string Id, string Name, bool Show);

/// <summary>The slim bar at the top of the screen, with what is open.</summary>
public sealed class TopBar : OpenFilter
{
    public TopBar() => Others = true;

    public bool On { get; set; }

    /// <summary>The id of its look. Empty for the one the dock has.</summary>
    public string Theme { get; set; } = "";

    /// <summary>Slides away while it is not needed. Otherwise windows keep below it.</summary>
    public bool AutoHide { get; set; }

    /// <summary>Only as wide as what is on it, instead of as wide as the screen.</summary>
    public bool Narrow { get; set; }
}

/// <summary>One of several docks. The one in use has its icons and look in DockConfig; the others keep them here.</summary>
public sealed class DockPage
{
    public string Id { get; set; } = DockItem.NewId();
    public string Name { get; set; } = "";
    public string? Theme { get; set; }
    public List<DockItem>? Items { get; set; }

    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }
}

/// <summary>A panel on the desktop, wherever it was put.</summary>
public sealed class DeskPanel
{
    public string Id { get; set; } = DockItem.NewId();

    /// <summary>"clock", "system", "network", "drives", "calendar" or "note".</summary>
    public string Kind { get; set; } = "";

    /// <summary>Its upper left corner, counted from that of the screen's work area, at 100 % scaling.</summary>
    public double X { get; set; }

    public double Y { get; set; }

    /// <summary>1 is as large as it was made.</summary>
    public double Size { get; set; } = 1;

    /// <summary>Only what it shows, without the look's frame behind it.</summary>
    public bool? Bare { get; set; }

    /// <summary>The id of the note it shows.</summary>
    public string? Note { get; set; }

    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }
}

public sealed class DockItem
{
    public string Id { get; set; } = NewId();

    /// <summary>"app", "folder", "widget" or "divider".</summary>
    public string Kind { get; set; } = "app";

    public string Name { get; set; } = "";

    /// <summary>What opens: a file or folder path, a web address, or a "shell:" place such as This PC.</summary>
    public string? Target { get; set; }

    /// <summary>File name inside data\icons. A folder without one shows a grid of what it holds.</summary>
    public string? Icon { get; set; }

    /// <summary>"tile", "round" or "free": decides how much of the plate the icon fills.</summary>
    public string? IconShape { get; set; }

    /// <summary>For example "Ctrl+Alt+K".</summary>
    public string? Hotkey { get; set; }

    /// <summary>What a folder holds, in order.</summary>
    public List<DockItem>? Items { get; set; }

    /// <summary>The target is a Windows folder, and a click shows what is in it instead of opening Explorer.</summary>
    public bool? Live { get; set; }

    /// <summary>"clock", "cpu", "gpu", "memory" or "notes".</summary>
    public string? Widget { get; set; }

    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }

    public static string NewId() => Guid.NewGuid().ToString("N")[..10];
}

public static class DockJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, // keeps "Notepad++" readable in the file
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    public static readonly JsonSerializerOptions Compact = new(Options) { WriteIndented = false };
}
