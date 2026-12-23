using W0rmerDock.Models;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

public sealed class TargetTests : IDisposable
{
    private static readonly string Notepad = Path.Combine(Environment.SystemDirectory, "notepad.exe");
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    [Fact]
    public async Task A_dropped_shortcut_keeps_working_after_the_original_is_deleted()
    {
        var original = _box.Shortcut(@"desktop\My Editor - Shortcut.lnk", Notepad);

        var item = await _box.Targets.CreateItemAsync(new DroppedItem(original, null));
        File.Delete(original);

        Assert.Equal("My Editor", item.Name);
        Assert.False(_box.Targets.IsMissing(item.Target));
        Assert.NotNull(item.Icon);
    }

    [Fact]
    public async Task Shortcuts_survive_moving_the_whole_dock_to_another_folder()
    {
        var item = await _box.Targets.CreateItemAsync(new DroppedItem(_box.Shortcut(@"desktop\Editor.lnk", Notepad), null));

        Directory.Move(_box.Paths.Root, _box.At("moved"));
        var moved = new AppPaths(_box.At("moved"));

        Assert.False(new Targets(moved, new IconService(moved)).IsMissing(item.Target));
    }

    [Fact]
    public async Task Different_shortcuts_with_the_same_name_are_both_kept()
    {
        var cmd = Path.Combine(Environment.SystemDirectory, "cmd.exe");
        var a = await _box.Targets.CreateItemAsync(new DroppedItem(_box.Shortcut(@"a\Tool.lnk", Notepad), null));
        var b = await _box.Targets.CreateItemAsync(new DroppedItem(_box.Shortcut(@"b\Tool.lnk", cmd), null));
        var again = await _box.Targets.CreateItemAsync(new DroppedItem(_box.At("a", "Tool.lnk"), null));

        Assert.NotEqual(a.Target, b.Target);
        Assert.Equal(a.Target, again.Target);
    }

    [Fact]
    public async Task Many_things_can_be_dropped_at_once()
    {
        // The same program over and over, and different shortcuts that all want the same file name.
        var dropped = Enumerable.Repeat(Notepad, 24).Concat(
            Enumerable.Range(0, 12).Select(i => _box.Shortcut($@"{i}\Editor.lnk", Notepad)));

        var items = await Task.WhenAll(dropped.Select(d => _box.Targets.CreateItemAsync(new DroppedItem(d, null))));

        Assert.All(items, i => Assert.True(File.Exists(Path.Combine(_box.Paths.Icons, i.Icon!))));
        Assert.All(items, i => Assert.False(_box.Targets.IsMissing(i.Target)));
    }

    [Fact]
    public void Notices_a_shortcut_whose_program_was_removed()
    {
        var program = _box.File("tool.exe");
        var link = _box.Shortcut("Tool.lnk", program);
        Assert.False(_box.Targets.IsMissing(link));

        File.Delete(program);

        Assert.True(_box.Targets.IsMissing(link));
        Assert.Equal("Tool can't be found any more.", _box.Targets.Open(new DockItem { Name = "Tool", Target = link }));
    }

    [Theory]
    [InlineData("shell:::{20D04FE0-3AEA-1069-A2D8-08002B30309D}")]
    [InlineData("https://example.com/page")]
    [InlineData("steam://rungameid/252950")]
    [InlineData("%WINDIR%")]
    public void Places_and_addresses_are_not_mistaken_for_missing_files(string target) =>
        Assert.False(_box.Targets.IsMissing(target));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(@"C:\no\such\thing.exe")]
    [InlineData(@"shortcuts\gone.lnk")]
    public void Knows_when_something_is_gone(string? target) => Assert.True(_box.Targets.IsMissing(target));

    [Fact]
    public async Task Internet_shortcuts_become_the_address_they_hold()
    {
        var url = _box.File("Mail.url", "[InternetShortcut]\r\nURL=steam://open/games\r\n");
        var item = await _box.Targets.CreateItemAsync(new DroppedItem(url, null));
        Assert.Equal(("Mail", "steam://open/games"), (item.Name, item.Target));
    }

    [Fact]
    public async Task Folders_can_be_added_too()
    {
        var folder = Directory.CreateDirectory(_box.At("My Projects.v2")).FullName;
        var item = await _box.Targets.CreateItemAsync(new DroppedItem(folder, null));
        Assert.Equal("My Projects.v2", item.Name);
        Assert.NotNull(item.Icon);
    }

    [Fact]
    public async Task This_PC_gets_its_icon_from_windows()
    {
        var item = await _box.Targets.CreateItemAsync(new DroppedItem("shell:::{20D04FE0-3AEA-1069-A2D8-08002B30309D}", "This PC"));
        Assert.NotNull(item.Icon);
    }

    [Theory]
    [InlineData("Tool_v2.exe - Shortcut", "Tool v2")]
    [InlineData("  ", "Untitled")]
    public void Tidies_names(string raw, string clean) => Assert.Equal(clean, Targets.CleanName(raw));
}
