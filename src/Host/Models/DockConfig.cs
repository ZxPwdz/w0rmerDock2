using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using W0rmerDock.Windows;

namespace W0rmerDock.Models;

public enum DockEdge { Bottom, Top }

public enum HoverMode { Pop, Wave, Lift, Tilt, Jelly, None }

/// <summary>What lights up on the icon under the mouse. "Look" leaves it to the look.</summary>
public enum HoverLight { Look, None, Glow, Ring, Beam, Shine, Sparks, Glitch }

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
    public bool ShowNames { get; set; } = true;
    public bool ShowSystemInfo { get; set; }

    /// <summary>How strong and fast everything moves that moves by itself: 1 is as the look was made, 0 a still picture.</summary>
    public double Animations { get; set; } = 1;

    /// <summary>The switch there was before "Animations". It is only read, from older settings, and never written again.</summary>
    public bool Effects { set { if (!value) Animations = 0; } }

    /// <summary>Folders the icon picker searches.</summary>
    public List<string> IconFolders { get; set; } = [];

    public List<DockItem> Items { get; set; } = [];

    /// <summary>Settings written by a newer version survive a round trip through this one.</summary>
    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }

    /// <summary>Every app on the dock, whether it sits on the bar or inside a folder.</summary>
    [JsonIgnore] public IEnumerable<DockItem> Apps => Items.SelectMany(i => i.IsFolder ? i.Items ?? [] : [i]);
}

public sealed class DockItem
{
    public string Id { get; set; } = NewId();

    /// <summary>"app" or "folder".</summary>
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

    [JsonExtensionData] public Dictionary<string, JsonElement>? Extra { get; set; }

    [JsonIgnore] public bool IsFolder => Kind == "folder";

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
