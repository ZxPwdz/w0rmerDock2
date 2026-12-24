using System.Security.Cryptography;
using System.Text.Json;
using W0rmerDock.Import;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

public sealed class V1ImportTests : IDisposable
{
    private readonly Sandbox _box = new();
    private readonly V1Importer _importer;

    public V1ImportTests() => _importer = new V1Importer(_box.Targets, _box.Icons, _box.Themes);

    public void Dispose() => _box.Dispose();

    private string Settings(string skin, params object[] icons)
    {
        var positions = icons.Select((icon, i) => (i, icon)).ToDictionary(x => x.i.ToString(), x => x.icon);
        return _box.File(@"v1\settings.json", JsonSerializer.Serialize(new
        {
            Skin = _box.At("v1", "Resources", skin), Position = "Top", IconPositions = positions,
            ShowSystemInformation = true, StartWithWindows = false, HideFromTaskbar = true,
        }));
    }

    [Fact]
    public async Task Brings_over_icons_in_order_with_their_names_hotkeys_and_settings()
    {
        var notepad = Path.Combine(Environment.SystemDirectory, "notepad.exe");
        var link = _box.Shortcut(@"desk\Editor.lnk", notepad);
        var settings = Settings("dock-pink.png",
            new { IconFile = _box.Picture(@"v1\Resources\Editor.png", 32, 32), ExePath = link, Hotkey = "Ctrl+Alt+E" },
            new { IconFile = _box.Picture(@"v1\Resources\Warp.png", 32, 32), ExePath = _box.At("desk", "Warp.lnk"), Hotkey = (string?)null });

        var config = await _importer.ImportAsync(settings);

        Assert.Equal(["Editor", "Warp"], config.Items.Select(i => i.Name));
        Assert.Equal("Ctrl+Alt+E", config.Items[0].Hotkey);
        Assert.Equal("classic-pink", config.Theme);
        Assert.Equal(Models.DockEdge.Top, config.Edge);
        Assert.True(config.ShowSystemInfo);
        Assert.Equal([_box.At("v1", "Resources")], config.IconFolders);
    }

    [Fact]
    public async Task Replaces_v1s_blurry_32px_grabs_but_keeps_icons_picked_by_hand()
    {
        var notepad = Path.Combine(Environment.SystemDirectory, "notepad.exe");
        var settings = Settings("dock-skin.png",
            new { IconFile = _box.Picture(@"v1\Resources\auto.png", 32, 32), ExePath = notepad },
            new { IconFile = _box.Picture(@"v1\Resources\mine.png", 200, 200), ExePath = notepad });

        var items = (await _importer.ImportAsync(settings)).Items;

        using var auto = Image.FromFile(Path.Combine(_box.Paths.Icons, items[0].Icon!));
        Assert.True(auto.Width > 128, $"only {auto.Width}px");
        Assert.StartsWith("mine-", items[1].Icon);
    }

    [Fact]
    public async Task Keeps_the_old_picture_and_place_of_a_program_that_is_gone()
    {
        var gone = _box.At("desk", "Ghidra.lnk");
        var settings = Settings("dock-skin.png",
            new { IconFile = _box.Picture(@"v1\Resources\Ghidra.png", 32, 32), ExePath = gone });

        var item = Assert.Single((await _importer.ImportAsync(settings)).Items);

        Assert.Equal(("Ghidra", gone), (item.Name, item.Target));
        Assert.StartsWith("ghidra-", item.Icon);
        Assert.Equal([item.Id], (await _box.Targets.InspectAsync([item], TimeSpan.FromSeconds(5))).Where(i => i.Missing).Select(i => i.Id));
    }

    [Fact]
    public async Task Turns_every_skin_picture_into_a_look()
    {
        _box.Picture(@"v1\Resources\dock-skin.png", 90, 20);
        _box.Picture(@"v1\Resources\dock-skin-HardBluePink.png", 90, 20);
        _box.Picture(@"v1\Resources\icon_background.png", 52, 52);

        var config = await _importer.ImportAsync(Settings("dock-skin-HardBluePink.png"));

        var looks = _box.Themes.List();
        Assert.Equal(["Hard Blue Pink (v1)", "Skin (v1)"], looks.Select(t => (string)t["name"]!).Order());
        var chosen = looks.Single(t => (string)t["id"]! == config.Theme);
        Assert.NotNull(_box.Themes.PictureFile(config.Theme, (string)chosen["skin"]!));
    }

    /// <summary>Against the real installation on the author's PC; skipped anywhere else.</summary>
    [Fact]
    public async Task Imports_the_real_thing_without_touching_it()
    {
        const string real = @"C:\w0rmerdock_2\settings.json";
        Assert.SkipUnless(File.Exists(real), "No w0rmerDock 1 on this PC.");
        var before = Fingerprint(Path.GetDirectoryName(real)!);

        var config = await _importer.ImportAsync(real);
        var missing = (await _box.Targets.InspectAsync(config.Items, TimeSpan.FromSeconds(10))).Where(i => i.Missing).Select(i => i.Id).ToList();

        Assert.Equal(22, config.Items.Count);
        Assert.All(config.Items, i => Assert.NotNull(i.Icon));
        Assert.Equal("classic-red", config.Theme);
        TestContext.Current.TestOutputHelper!.WriteLine("missing: " + string.Join(", ", config.Items.Where(i => missing.Contains(i.Id)).Select(i => i.Name)));
        foreach (var item in config.Items)
        {
            using var icon = Image.FromFile(Path.Combine(_box.Paths.Icons, item.Icon!));
            TestContext.Current.TestOutputHelper!.WriteLine($"{item.Name,-24} {icon.Width,4}px {item.IconShape,-6} {item.Target}");
        }

        Assert.Equal(8, missing.Count);
        Assert.Equal(before, Fingerprint(Path.GetDirectoryName(real)!));
    }

    private static string Fingerprint(string folder) => Convert.ToHexString(SHA256.HashData(
        System.Text.Encoding.UTF8.GetBytes(string.Join('|', new DirectoryInfo(folder)
            .EnumerateFiles("*", SearchOption.AllDirectories)
            .Where(f => f.Extension is not ".log" and not ".txt") // v1 is running and writes its own log
            .Select(f => $"{f.FullName}:{f.Length}:{f.LastWriteTimeUtc.Ticks}").Order()))));
}
