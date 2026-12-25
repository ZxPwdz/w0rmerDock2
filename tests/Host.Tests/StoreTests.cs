using Microsoft.Win32;
using System.IO.Compression;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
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
            { "version": 3, "theme": "neon-hud", "edge": "top", "sounds": { "volume": 2 },
              "items": [ { "id": "f", "kind": "folder", "name": "Games", "items": [ { "id": "a", "name": "Notepad++", "badge": 4 } ] } ] }
            """);

        new ConfigStore(_box.Paths).Save();
        var saved = JsonNode.Parse(File.ReadAllText(_box.Paths.Config))!;

        Assert.Equal("top", (string)saved["edge"]!);
        Assert.Equal(2, (int)saved["sounds"]!["volume"]!);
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

    /// <summary>What the page offers and the program does not know would be refused, and the click on it lost.</summary>
    [Fact]
    public void Every_light_that_a_look_can_have_can_be_chosen_for_all_looks()
    {
        var page = File.ReadAllText(Path.Combine(Path.GetDirectoryName(Here())!, @"..\..\src\Ui\src\theme\theme.ts"));
        var lights = Regex.Matches(Regex.Match(page, "export type HoverLight = ([^;]+);").Groups[1].Value, "'(\\w+)'").Select(m => m.Groups[1].Value).ToList();
        Assert.Contains("rim", lights);

        var store = new ConfigStore(_box.Paths);
        foreach (var light in lights.Append("look"))
        {
            store.Merge(new JsonObject { ["hoverLight"] = light });
            Assert.Equal(light, store.Current.HoverLight.ToString(), ignoreCase: true);
        }

        static string Here([CallerFilePath] string file = "") => file;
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
    public void Hover_effects_can_be_chosen_and_are_left_to_the_look_until_then()
    {
        File.WriteAllText(_box.Paths.Config, """{ "hover": "wave" }""");
        var store = new ConfigStore(_box.Paths);
        Assert.Equal((HoverMode.Wave, HoverLight.Look), (store.Current.Hover, store.Current.HoverLight));

        store.Merge(new JsonObject { ["hover"] = "jelly" });
        store.Merge(new JsonObject { ["hoverLight"] = "ring" });
        store.Save();

        var saved = JsonNode.Parse(File.ReadAllText(_box.Paths.Config))!;
        Assert.Equal(("jelly", "ring"), ((string)saved["hover"]!, (string)saved["hoverLight"]!));
    }

    [Theory]
    [InlineData("{ }", 1)]
    [InlineData("{ \"effects\": true }", 1)]
    [InlineData("{ \"effects\": false }", 0)]
    public void Animations_take_over_from_the_switch_there_was_before(string settings, double animations)
    {
        File.WriteAllText(_box.Paths.Config, settings);
        var store = new ConfigStore(_box.Paths);
        Assert.Equal(animations, store.Current.Animations);

        store.Merge(new JsonObject { ["animations"] = 0.3 });
        store.Save();

        var saved = JsonNode.Parse(File.ReadAllText(_box.Paths.Config))!.AsObject();
        Assert.Equal(0.3, (double)saved["animations"]!);
        Assert.False(saved.ContainsKey("effects"));
        Assert.Equal(0.3, new ConfigStore(_box.Paths).Current.Animations);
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
    public void A_look_of_yours_is_never_among_the_special_ones()
    {
        var themes = Directory.CreateDirectory(_box.Paths.BuiltInThemes).FullName;
        File.WriteAllText(Path.Combine(themes, "aurora.json"), """{ "id": "aurora", "name": "Aurora", "order": 15, "group": "special", "veils": 1 }""");

        var copy = _box.Themes.Copy("aurora", "Mine");
        _box.Themes.Export("aurora", _box.At("aurora.w0rmtheme"));
        var imported = _box.Themes.Import(_box.At("aurora.w0rmtheme"));

        var looks = _box.Themes.List().ToDictionary(t => (string)t["id"]!);
        Assert.Equal("special", (string)looks["aurora"]["group"]!);
        foreach (var id in new[] { copy, imported })
            Assert.Equal((null, null, 1), ((string?)looks[id]["group"], (int?)looks[id]["order"], (int)looks[id]["veils"]!));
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
    public void Starting_with_Windows_is_really_registered() => WithStartupKeys((autostart, run, _) =>
    {
        Assert.False(autostart.IsOn);
        autostart.IsOn = true;
        Assert.Equal($"\"{Environment.ProcessPath}\"", run.GetValue("w0rmerDock2"));
        autostart.IsOn = false;
        Assert.False(autostart.IsOn);
        Assert.Null(run.GetValue("w0rmerDock2"));
    });

    [Fact]
    public void Knows_when_Task_Manager_has_switched_it_off() => WithStartupKeys((autostart, _, approved) =>
    {
        autostart.IsOn = true;
        approved.SetValue("w0rmerDock2", new byte[] { 3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8 });
        Assert.False(autostart.IsOn);
        autostart.IsOn = true;
        Assert.True(autostart.IsOn);
    });

    [Fact]
    public void Follows_the_dock_to_a_new_folder_but_never_takes_over_from_another_one() => WithStartupKeys((autostart, run, _) =>
    {
        autostart.FollowMove();
        Assert.Null(run.GetValue("w0rmerDock2"));

        var other = $"\"{typeof(object).Assembly.Location}\""; // some file that exists
        run.SetValue("w0rmerDock2", other);
        autostart.FollowMove();
        Assert.Equal(other, run.GetValue("w0rmerDock2"));

        run.SetValue("w0rmerDock2", "\"C:\\gone\\w0rmerDock2.exe\"");
        autostart.FollowMove();
        Assert.Equal($"\"{Environment.ProcessPath}\"", run.GetValue("w0rmerDock2"));
    });

    /// <summary>With registry keys of its own, laid out like the real ones.</summary>
    private static void WithStartupKeys(Action<Autostart, RegistryKey, RegistryKey> test)
    {
        var root = $@"Software\w0rmerDock2-tests-{Guid.NewGuid():N}";
        try
        {
            using var run = Registry.CurrentUser.CreateSubKey(root + @"\Run");
            using var approved = Registry.CurrentUser.CreateSubKey(root + @"\Explorer\StartupApproved\Run");
            test(new Autostart(root), run, approved);
        }
        finally
        {
            Registry.CurrentUser.DeleteSubKeyTree(root, throwOnMissingSubKey: false);
        }
    }
}
