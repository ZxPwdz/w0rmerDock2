using System.IO.Compression;
using System.Text.Json.Nodes;
using W0rmerDock.Models;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

public sealed class StoreTests : IDisposable
{
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    // ---- settings ------------------------------------------------------------------------------------------------

    [Fact]
    public void Settings_come_back_exactly_including_ones_from_a_newer_version()
    {
        File.WriteAllText(_box.Paths.Config, """
            { "version": 3, "theme": "neon-hud", "edge": "top", "autoHide": { "after": 2 },
              "items": [ { "id": "f", "kind": "folder", "name": "Games", "items": [ { "id": "a", "name": "Notepad++", "badge": 4 } ] } ] }
            """);

        new ConfigStore(_box.Paths).Save();
        var saved = JsonNode.Parse(File.ReadAllText(_box.Paths.Config))!;

        Assert.Equal("top", (string)saved["edge"]!);
        Assert.Equal(2, (int)saved["autoHide"]!["after"]!);
        Assert.Equal(4, (int)saved["items"]![0]!["items"]![0]!["badge"]!);
        Assert.Contains("Notepad++", File.ReadAllText(_box.Paths.Config));
    }

    [Fact]
    public void A_damaged_file_is_set_aside_and_the_previous_version_used()
    {
        var store = new ConfigStore(_box.Paths);
        store.Save(new DockConfig { Theme = "older" });
        store.Save(new DockConfig { Theme = "newer" });
        File.WriteAllText(_box.Paths.Config, "{ \"theme\": \"half a fi");

        var after = new ConfigStore(_box.Paths);

        Assert.Equal("older", after.Current.Theme);
        Assert.False(after.IsFirstRun);
        Assert.Contains("half a fi", File.ReadAllText(Assert.Single(Directory.GetFiles(_box.Paths.Data, "*.damaged-*"))));
    }

    [Fact]
    public void Two_windows_changing_different_settings_do_not_undo_each_other()
    {
        var store = new ConfigStore(_box.Paths);
        store.Merge(new JsonObject { ["items"] = new JsonArray(new JsonObject { ["id"] = "a", ["name"] = "App" }) });
        store.Merge(new JsonObject { ["plateSize"] = 64, ["edge"] = "top" });

        Assert.Equal("App", Assert.Single(store.Current.Items).Name);
        Assert.Equal((64, DockEdge.Top), (store.Current.PlateSize, store.Current.Edge));
    }

    [Fact]
    public void Keeps_one_backup_a_day_and_not_forever()
    {
        for (var day = 10; day < 25; day++) File.WriteAllText(Path.Combine(_box.Paths.Backups, $"dock-2020-01-{day}.json"), "{}");
        var store = new ConfigStore(_box.Paths);
        for (var i = 0; i < 3; i++) store.Save();

        var kept = Directory.GetFiles(_box.Paths.Backups).Select(Path.GetFileName).Order().ToList();
        Assert.Equal(10, kept.Count);
        Assert.Equal($"dock-{DateTime.Now:yyyy-MM-dd}.json", kept[^1]);
    }

    // ---- looks ---------------------------------------------------------------------------------------------------

    private void BuiltIn(string id) => File.WriteAllText(
        Path.Combine(Directory.CreateDirectory(_box.Paths.BuiltInThemes).FullName, id + ".json"),
        $$"""{ "id": "{{id}}", "name": "Classic Red", "accent": "#ff0000" }""");

    [Fact]
    public void Changing_a_built_in_look_makes_a_copy()
    {
        BuiltIn("classic-red");
        var changed = _box.Themes.List().Single();
        changed["accent"] = "#00ff00";

        var id = _box.Themes.Save(changed);

        Assert.Equal("classic-red-2", id);
        var looks = _box.Themes.List().ToDictionary(t => (string)t["id"]!);
        Assert.Equal("#ff0000", (string)looks["classic-red"]["accent"]!);
        Assert.Equal("#00ff00", (string)looks["classic-red-2"]["accent"]!);
        Assert.Null(looks["classic-red-2"]["builtIn"]);
    }

    [Fact]
    public void A_look_survives_being_exported_and_imported_with_its_picture()
    {
        var id = _box.Themes.Save(new JsonObject { ["name"] = "Mine", ["accent"] = "#123456" });
        var picture = _box.Themes.AddPicture(id, _box.Picture("My Skin.png", 90, 20));
        var file = _box.At("shared.w0rmtheme");

        _box.Themes.Export(id, file);
        var copy = _box.Themes.Import(file);

        Assert.NotEqual(id, copy);
        Assert.Equal("#123456", (string)_box.Themes.List().Single(t => (string)t["id"]! == copy)["accent"]!);
        Assert.Equal(File.ReadAllBytes(_box.At("My Skin.png")), File.ReadAllBytes(_box.Themes.PictureFile(copy, picture)!));
    }

    [Fact]
    public void A_copied_look_has_pictures_of_its_own()
    {
        BuiltIn("classic-red");
        var mine = _box.Themes.Copy("classic-red", "Mine");
        var picture = _box.Themes.AddPicture(mine, _box.Picture("skin.png", 90, 20));

        var copy = _box.Themes.Copy(mine, "Mine");
        _box.Themes.Delete(mine);

        var look = _box.Themes.List().Single(t => t["builtIn"] is null);
        Assert.Equal((copy, "Mine", "#ff0000"), ((string)look["id"]!, (string)look["name"]!, (string)look["accent"]!));
        Assert.True(File.Exists(_box.Themes.PictureFile(copy, picture)));
    }

    [Fact]
    public void Another_picture_of_the_same_name_gets_a_name_of_its_own()
    {
        var id = _box.Themes.Save(new JsonObject { ["name"] = "Mine" });
        var first = _box.Themes.AddPicture(id, _box.Picture("a/skin.png", 90, 20));
        var same = _box.Themes.AddPicture(id, _box.Picture("b/skin.png", 90, 20));
        var other = _box.Themes.AddPicture(id, _box.Picture("c/skin.png", 90, 30));

        Assert.Equal(("skin.png", "skin.png", "skin-2.png"), (first, same, other));
    }

    [Fact]
    public void An_imported_look_cannot_put_files_anywhere_else()
    {
        var file = _box.At("bad.w0rmtheme");
        using (var zip = ZipFile.Open(file, ZipArchiveMode.Create))
        {
            foreach (var (name, content) in new[]
                     { ("theme.json", """{ "id": "../../evil", "name": "Bad" }"""), ("../../escaped.png", "x"), ("run.exe", "x"), ("ok.png", "x") })
            {
                using var writer = new StreamWriter(zip.CreateEntry(name).Open());
                writer.Write(content);
            }
        }

        var id = _box.Themes.Import(file);

        Assert.Equal("bad", id);
        Assert.Equal(["ok.png", "theme.json"], Directory.GetFiles(Path.Combine(_box.Paths.UserThemes, id)).Select(Path.GetFileName).Order());
        Assert.Empty(Directory.GetFiles(_box.Folder, "escaped.png", SearchOption.AllDirectories));
    }

    [Theory]
    [InlineData("..")]
    [InlineData("a/b")]
    [InlineData(@"C:\x")]
    [InlineData("")]
    public void Look_ids_cannot_be_paths(string id)
    {
        Assert.False(ThemeStore.IsSafeId(id));
        Assert.Null(_box.Themes.PictureFile(id, "x.png"));
    }

    // ---- start with Windows --------------------------------------------------------------------------------------

    [Fact]
    public void Start_with_windows_really_writes_and_removes_the_entry()
    {
        const string key = @"Software\w0rmerDock2-tests";
        try
        {
            var autostart = new Autostart(key);
            Assert.False(autostart.IsOn);
            autostart.IsOn = true;
            using (var run = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key))
                Assert.Equal($"\"{Environment.ProcessPath}\"", run!.GetValue("w0rmerDock2"));
            autostart.IsOn = false;
            Assert.False(autostart.IsOn);
        }
        finally
        {
            Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false);
        }
    }
}
