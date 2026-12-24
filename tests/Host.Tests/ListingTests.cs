using System.Text.Json.Nodes;
using W0rmerDock.Models;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

/// <summary>What the dock lists on demand: the contents of a Windows folder, and the Start menu.</summary>
public sealed class ListingTests : IDisposable
{
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    private string Folder(params string[] names)
    {
        for (var i = 0; i < names.Length; i++)
        {
            var file = _box.File(Path.Combine("Downloads", names[i]));
            File.SetCreationTimeUtc(file, new DateTime(2020, 1, 1));
            File.SetLastWriteTimeUtc(file, new DateTime(2020, 1, 1).AddDays(i));
        }

        return Directory.CreateDirectory(_box.At("Downloads")).FullName;
    }

    [Fact]
    public void Shows_the_newest_first_and_leaves_out_what_is_not_ready()
    {
        var folder = Folder("old.txt", "new.txt", "film.mp4.crdownload", "secret.txt");
        File.SetAttributes(Path.Combine(folder, "secret.txt"), FileAttributes.Hidden);
        var listing = LiveFolder.List(folder)!;
        Assert.Equal(["new.txt", "old.txt"], listing.Files.Select(f => f.Name));
        Assert.Equal(0, listing.More);
    }

    [Fact]
    public void Says_how_many_more_there_are()
    {
        var listing = LiveFolder.List(Folder([.. Enumerable.Range(0, 75).Select(i => $"{i}.txt")]))!;
        Assert.Equal((60, 15, "74.txt"), (listing.Files.Count, listing.More, listing.Files[0].Name));
        Assert.Null(LiveFolder.List(_box.At("nowhere")));
    }

    [Fact]
    public void Tells_when_a_file_arrives_and_stops_once_closed() => UiThread.Run(async () =>
    {
        var folder = Folder("a.txt");
        using var live = new LiveFolder();
        var changes = 0;
        live.Changed += () => changes++;
        Assert.Single((await live.OpenAsync(folder))!.Files);

        foreach (var name in new[] { "b.txt", "c.txt", "d.txt" }) _box.File(Path.Combine("Downloads", name));
        for (var i = 0; i < 100 && changes == 0; i++) await Task.Delay(30);
        Assert.Equal(1, changes); // once for all three
        Assert.Equal(4, (await live.OpenAsync(folder))!.Files.Count);

        live.Close();
        _box.File(@"Downloads\e.txt");
        await Task.Delay(700);
        Assert.Equal(1, changes);
        Assert.Null(live.Find("a.txt"));
    });

    [Fact]
    public void Only_gives_out_what_is_in_the_open_folder() => UiThread.Run(async () =>
    {
        _box.File("outside.txt");
        using var live = new LiveFolder();
        await live.OpenAsync(Folder("a.txt"));
        Assert.Equal(_box.At("Downloads", "a.txt"), live.Find("a.txt"));
        foreach (var name in new[] { "gone.txt", @"..\outside.txt", "../outside.txt", "..", "", _box.At("outside.txt") }) Assert.Null(live.Find(name));
    });

    [Fact]
    public async Task Photos_show_what_is_in_them_and_come_small()
    {
        var photo = _box.Picture("photo.png", 900, 600, g => g.Clear(Color.Lime));
        var bytes = await _box.Icons.SmallAsync(photo);
        using var picture = new Bitmap(new MemoryStream(bytes!));
        Assert.Equal(new Size(128, 128), picture.Size);
        Assert.True(picture.GetPixel(64, 64) is { G: > 200, R: < 60, B: < 60 });
        Assert.Same(bytes, await _box.Icons.SmallAsync(photo));
        Assert.Null(await _box.Icons.SmallAsync(_box.At("nothing.png")));
    }

    [Fact]
    public async Task Every_file_of_a_folder_gets_its_picture_though_all_are_asked_for_at_once()
    {
        for (var round = 0; round < 4; round++)
        {
            var files = Enumerable.Range(0, 24).Select(i => _box.At($"{round}-{i}{new[] { ".txt", ".zip", ".pdf", ".log" }[i % 4]}")).ToList();
            foreach (var file in files) await File.WriteAllTextAsync(file, "x");
            var pictures = await Task.WhenAll(files.Select(_box.Icons.SmallAsync));
            Assert.Equal([], files.Where((_, i) => pictures[i] is null).Select(Path.GetFileName));
        }
    }

    [Fact]
    public async Task Lists_the_Start_menu_without_the_uninstallers()
    {
        var folder = Path.GetDirectoryName(_box.Shortcut(@"menu\Editor.lnk", @"C:\x.exe"))!;
        _box.Shortcut(@"menu\Suite\Uninstall Editor.lnk", @"C:\x.exe");
        _box.Shortcut(@"menu\Suite\Painter.lnk", @"C:\x.exe");
        Assert.Equal(["Editor", "Painter"], StartMenu.Shortcuts([folder, _box.At("nowhere")]).Select(a => a.Name).Order());

        var menu = new StartMenu();
        foreach (var store in new[] { false, true })
        {
            var watch = System.Diagnostics.Stopwatch.StartNew();
            var real = await menu.ListAsync(store);
            TestContext.Current.TestOutputHelper!.WriteLine($"{real.Count} apps in {watch.ElapsedMilliseconds} ms");
            Assert.NotEmpty(real);
            Assert.All(real, a => Assert.Equal(store, a.Target.StartsWith("shell:")));
            Assert.All(real, a => Assert.True(menu.Knows(a.Target)));
            Assert.NotNull(await _box.Icons.SmallAsync(real[0].Target));
        }

        Assert.False(menu.Knows(@"C:\Windows\System32\cmd.exe"));
    }

    // ---- several docks -------------------------------------------------------------------------------------------

    [Fact]
    public void Knows_the_apps_of_every_dock_but_only_the_widgets_of_this_one()
    {
        File.WriteAllText(_box.Paths.Config, """
            { "theme": "neon-hud", "dock": "games", "docks": [
                { "id": "work", "name": "Work", "theme": "classic-red", "items": [ { "id": "mail", "name": "Mail" }, { "id": "load", "kind": "widget", "widget": "gpu" } ] },
                { "id": "games", "name": "Games" } ],
              "items": [ { "id": "steam", "name": "Steam" }, { "id": "time", "kind": "widget", "widget": "clock", "face": "hands" },
                         { "id": "f", "kind": "folder", "items": [ { "id": "chess", "name": "Chess" } ] } ] }
            """);
        var store = new ConfigStore(_box.Paths);
        Assert.Equal(["steam", "chess", "mail"], store.Current.Apps.Select(a => a.Id));
        Assert.Equal(["clock"], store.Current.Widgets);

        store.Save();
        var saved = JsonNode.Parse(File.ReadAllText(_box.Paths.Config))!;
        Assert.Equal("hands", (string)saved["items"]![1]!["face"]!);
        Assert.Equal("Mail", (string)saved["docks"]![0]!["items"]![0]!["name"]!);
        Assert.False(saved["docks"]![1]!.AsObject().ContainsKey("items"));
    }

    [Fact]
    public void An_older_dock_starts_with_dots_and_a_search_hotkey_and_without_auto_hide()
    {
        File.WriteAllText(_box.Paths.Config, "{ }");
        var config = new ConfigStore(_box.Paths).Current;
        Assert.Equal((true, false, "Ctrl+Alt+D"), (config.ShowRunning, config.AutoHide, config.SearchHotkey));
        Assert.Null(config.Docks);
        Assert.True(Hotkey.TryParse(config.SearchHotkey, out _));
    }
}
