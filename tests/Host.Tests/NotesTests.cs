using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

/// <summary>Somebody's only copy of what they wrote is in these files.</summary>
public sealed class NotesTests : IDisposable
{
    private readonly Sandbox _box = new();
    private readonly NotesStore _notes;

    public NotesTests() => _notes = new NotesStore(_box.Paths);

    public void Dispose()
    {
        _notes.Dispose();
        foreach (var file in Directory.GetFiles(_box.Folder, "*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint }))
            File.SetAttributes(file, FileAttributes.Normal);
        _box.Dispose();
    }

    private string At(string id) => Path.Combine(_box.Paths.Notes, id);

    private string Put(string id, string text) => Put(id, Encoding.UTF8.GetBytes(text));

    private string Put(string id, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(At(id))!);
        File.WriteAllBytes(At(id), bytes);
        return id;
    }

    /// <summary>All ids there are, in order, those in the trash included.</summary>
    private string All() => _notes.List() is var all ? string.Join(' ', all.Notes.Concat(all.Deleted).Select(n => n.Id.Replace(' ', '_')).Order(StringComparer.Ordinal)) : "";

    private string[] Backups() => Directory.Exists(Path.Combine(_box.Paths.Backups, "notes")) ? Directory.GetFiles(Path.Combine(_box.Paths.Backups, "notes"), "*", SearchOption.AllDirectories) : [];

    private void LeaveAlone(string id, int minutes = 30) => File.SetLastWriteTimeUtc(At(id), DateTime.UtcNow.AddMinutes(-minutes));

    // ---- writing and reading -------------------------------------------------------------------------------------

    [Fact]
    public void A_note_is_a_file_that_comes_back_as_it_was_written()
    {
        const string text = "# Grüße 👋\n\n- [x] done\n\n```js\nlet a = 1;\n```\n\u2028\f end  ";
        var note = _notes.Create("Work", "Ideas", text);

        Assert.Equal(("Work/Ideas.md", "Ideas", "Work", text), (note.Id, note.Name, note.Folder, note.Start));
        Assert.Equal(text, File.ReadAllText(At("Work/Ideas.md")));
        Assert.Equal(new NoteText(text, note.Changed), _notes.Read(note.Id));

        var changed = _notes.Write(note.Id, text + "more", note.Changed);

        Assert.Equal(new NoteText(text + "more", changed), new NotesStore(_box.Paths).Read(note.Id));
        Assert.Equal(["Ideas.md"], Directory.GetFiles(At("Work")).Select(Path.GetFileName));
        Assert.Null(_notes.Read("Work/Other.md"));
    }

    [Fact]
    public void Files_from_other_programs_are_read_and_keep_their_ways()
    {
        var windows = Put("windows.md", "one\r\ntwo\r\n");
        var marked = Put("marked.md", [0xEF, 0xBB, 0xBF, .. "# Über"u8]);
        var old = Put("old.md", [.. "Gr"u8, 0xFC, 0xDF, .. "e "u8, 0x93, 0x80, 0x94, 0x96]); // ANSI
        var powershell = Put("powershell.md", [0xFF, 0xFE, .. Encoding.Unicode.GetBytes("Zeile 1\r\nZeile ä")]);

        Assert.Equal("one\ntwo\n", _notes.Read(windows)!.Text);
        Assert.Equal("# Über", _notes.Read(marked)!.Text);
        Assert.Equal("Grüße “€”–", _notes.Read(old)!.Text);
        Assert.Equal("Zeile 1\nZeile ä", _notes.Read(powershell)!.Text);
        Assert.Equal("# Über", _notes.List().Notes.Single(n => n.Name == "marked").Start);

        foreach (var id in new[] { windows, marked, old, powershell }) _notes.Write(id, _notes.Read(id)!.Text + "\nnew");

        Assert.Equal("one\r\ntwo\r\n\r\nnew", File.ReadAllText(At(windows)));
        Assert.Equal([0xEF, 0xBB, 0xBF, .. "# Über\nnew"u8], File.ReadAllBytes(At(marked)));
        Assert.Equal("Grüße “€”–\nnew", _notes.Read(old)!.Text);
        Assert.Equal("Zeile 1\nZeile ä\nnew", _notes.Read(powershell)!.Text);
    }

    [Fact]
    public void Saving_what_is_there_already_touches_nothing()
    {
        Put("a.md", "one\r\ntwo");
        LeaveAlone("a.md");
        var before = File.GetLastWriteTimeUtc(At("a.md"));

        Assert.Equal(before, _notes.Write("a.md", "one\ntwo", DateTime.UtcNow));

        Assert.Equal((before, "a.md"), (File.GetLastWriteTimeUtc(At("a.md")), All()));
        Assert.Empty(Backups());
    }

    [Fact]
    public void Lists_every_note_with_how_it_begins()
    {
        Put("b.md", new string('x', 799) + "👋 and more");
        Put("Work/Deep/c.md", "c");
        Put(".obsidian/hidden.md", "x");
        Put("pictures/caption.md", "x");
        Put("other.txt", "x");
        Directory.CreateDirectory(At("Empty"));

        var all = _notes.List();

        Assert.Equal(["Empty", "Work", "Work/Deep"], all.Folders);
        Assert.Equal(["Work/Deep/c.md", "b.md"], all.Notes.Select(n => n.Id).Order(StringComparer.Ordinal));
        Assert.Equal(800, all.Notes.Single(n => n.Name == "b").Start.Length);
        Assert.Contains("and more", _notes.Read("b.md")!.Text);
        // Half an emoji at the end must not keep the list from the page.
        Assert.NotNull(JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(all, Models.DockJson.Compact)));
    }

    [Fact]
    public void Searches_for_all_words_in_text_and_name()
    {
        Put("Shopping.md", "Milk and BREAD\nÄpfel und Öl");
        Put("Work/Milk run.md", "nothing");
        Put("long.md", new string('a', 300) + " needle " + new string('b', 300));

        Assert.Equal(["Shopping.md", "Work/Milk run.md"], _notes.Search("milk").Select(h => h.Id).Order(StringComparer.Ordinal));
        Assert.Equal(new NoteHit("Shopping.md", "Milk and BREAD"), Assert.Single(_notes.Search("  bread milk ")));
        Assert.Equal(new NoteHit("Shopping.md", "Äpfel und Öl"), Assert.Single(_notes.Search("äpfel öl")));
        Assert.Equal(new NoteHit("Work/Milk run.md", ""), Assert.Single(_notes.Search("run")));
        var found = Assert.Single(_notes.Search("needle")).Found;
        Assert.Matches("^…a+ needle b+…$", found);
        Assert.Empty(_notes.Search("milk needle"));
        Assert.Empty(_notes.Search("  "));
    }

    // ---- not losing anything -------------------------------------------------------------------------------------

    [Fact]
    public void What_somebody_else_wrote_in_the_meantime_stays_beside_it()
    {
        var known = _notes.Create("Work", "Ideas", "first").Changed;
        known = _notes.Write("Work/Ideas.md", "first, second", known);
        known = _notes.Write("Work/Ideas.md", "first, second, third", known);
        Assert.Equal("Work/Ideas.md", All()); // that was all our own

        // At once, so that a drive that only remembers whole seconds has the same time for both.
        File.WriteAllText(At("Work/Ideas.md"), "by another program");
        File.SetLastWriteTimeUtc(At("Work/Ideas.md"), known);
        known = _notes.Write("Work/Ideas.md", "first, second, third, fourth", known);

        Assert.Equal("Work/Ideas.md Work/Ideas_(other_version).md", All());
        Assert.Equal(("first, second, third, fourth", "by another program"), (_notes.Read("Work/Ideas.md")!.Text, _notes.Read("Work/Ideas (other version).md")!.Text));

        // An older version put back, seen by a store that has not handed out this note.
        File.WriteAllText(At("Work/Ideas.md"), "from a backup");
        File.SetLastWriteTimeUtc(At("Work/Ideas.md"), known.AddDays(-3));
        using var after = new NotesStore(_box.Paths);
        after.Write("Work/Ideas.md", "mine", known);
        Assert.Equal("from a backup", _notes.Read("Work/Ideas (other version) 2.md")!.Text);
    }

    [Fact]
    public void Keeps_what_a_note_said_when_somebody_comes_back_to_it()
    {
        Put("Work/a.md", "yesterday");
        _notes.Write("Work/a.md", "yesterday, today");
        Assert.Empty(Backups()); // still being written

        LeaveAlone("Work/a.md");
        _notes.Write("Work/a.md", "yesterday, today, now");
        _notes.Write("Work/a.md", "yesterday, today, now and then");

        var kept = Assert.Single(Backups());
        Assert.Equal("yesterday, today", File.ReadAllText(kept));
        Assert.Matches($@"\\notes\\{DateTime.Now:yyyy-MM-dd}\\Work\\a \(\d{{4}}-\d\d-\d\d \d\d\.\d\d\.\d\d\)\.md$", kept);
    }

    [Fact]
    public void Keeps_what_a_note_said_before_much_of_it_goes()
    {
        var text = string.Join('\n', Enumerable.Range(0, 50).Select(i => $"line {i}"));
        _notes.Create("", "a", text);
        _notes.Write("a.md", text[..^10]);
        Assert.Empty(Backups());

        _notes.Write("a.md", "x"); // everything selected, one key pressed

        Assert.Equal(text[..^10], File.ReadAllText(Assert.Single(Backups())));
    }

    [Fact]
    public void Backups_go_after_ten_days_and_nothing_else_does()
    {
        var folder = Path.Combine(_box.Paths.Backups, "notes");
        for (var day = 10; day < 25; day++) _box.File($"app/data/backups/notes/2020-01-{day}/a.md");
        _box.File("app/data/backups/notes/2019 my own/a.md");
        Put("a.md", "old");
        LeaveAlone("a.md");

        _notes.Write("a.md", "older");

        var kept = Directory.GetDirectories(folder).Select(Path.GetFileName).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["2019 my own", "2020-01-16"], kept[..2]);
        Assert.Equal((11, $"{DateTime.Now:yyyy-MM-dd}"), (kept.Count, kept[^1]));
    }

    [Fact]
    public void A_note_can_be_saved_even_if_its_backup_can_not()
    {
        Put("a.md", "old");
        LeaveAlone("a.md");
        _box.File("app/data/backups/notes", "a file where the folder should be");

        _notes.Write("a.md", "new");

        Assert.Equal("new", _notes.Read("a.md")!.Text);
    }

    [Fact]
    public async Task Waits_for_a_program_that_has_the_note_open_for_a_moment()
    {
        Put("a.md", "old");
        var scanner = File.Open(At("a.md"), FileMode.Open, FileAccess.Read, FileShare.Read);
        var saving = Task.Run(() => _notes.Write("a.md", "new"), TestContext.Current.CancellationToken);
        await Task.Delay(100, TestContext.Current.CancellationToken);
        scanner.Dispose();
        await saving;

        Assert.Equal("new", File.ReadAllText(At("a.md")));
        Assert.False(File.Exists(At("a.md.new")));
    }

    [Fact]
    public void A_text_that_could_not_be_saved_turns_up_again()
    {
        Put("Work/Ideas.md", "old");
        using (File.Open(At("Work/Ideas.md"), FileMode.Open, FileAccess.Read, FileShare.Read))
            Assert.StartsWith("Ideas could not be saved: ", Assert.Throws<IOException>(() => _notes.Write("Work/Ideas.md", "old and new")).Message);

        Assert.Equal("old", _notes.Read("Work/Ideas.md")!.Text);
        Assert.Equal("Work/Ideas.md", All()); // the page may still be trying
        File.SetLastWriteTimeUtc(At("Work/Ideas.md.new"), DateTime.UtcNow.AddMinutes(-2));

        Assert.Equal("Work/Ideas.md Work/Ideas_(not_saved).md", All());
        Assert.Equal("old and new", _notes.Read("Work/Ideas (not saved).md")!.Text);
        Assert.False(File.Exists(At("Work/Ideas.md.new")));
    }

    [Fact]
    public void A_save_cut_short_by_a_power_cut_is_finished_or_forgotten()
    {
        Put("gone.md.new", "only here"); // between taking the old one away and putting the new one there
        Put("same.md", "same");
        Put("same.md.new", "same");
        Put("empty.md", "whole");
        Put("empty.md.new", "\0\0\0\0");
        foreach (var id in new[] { "gone", "same", "empty" }) LeaveAlone(id + ".md.new");

        Assert.Equal("empty.md gone.md same.md", All());

        Assert.Equal(("only here", "whole"), (_notes.Read("gone.md")!.Text, _notes.Read("empty.md")!.Text));
        Assert.Empty(Directory.GetFiles(_box.Paths.Notes, "*.new"));
    }

    [Fact]
    public void A_write_protected_note_says_so_and_stays()
    {
        Put("a.md", "protected");
        File.SetAttributes(At("a.md"), FileAttributes.ReadOnly);
        var watch = Stopwatch.StartNew();

        Assert.Equal("a could not be saved: it is write-protected", Assert.Throws<IOException>(() => _notes.Write("a.md", "new")).Message);

        Assert.True(watch.ElapsedMilliseconds < 400, "There is nothing to wait for.");
        Assert.Equal("protected", File.ReadAllText(At("a.md")));
        _notes.Delete("a.md");
        _notes.EmptyTrash();
        Assert.Equal("", All());
    }

    [Fact]
    public void One_note_out_of_reach_does_not_hide_the_others()
    {
        Put("a.md", "a");
        Put("locked.md", "secret");
        using (File.Open(At("locked.md"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            Assert.Equal([("a", "a"), ("locked", "")], _notes.List().Notes.Select(n => (n.Name, n.Start)).Order());
            Assert.Single(_notes.Search("a"), h => h.Id == "a.md");
            Assert.Throws<IOException>(() => _notes.Read("locked.md")); // not an empty note, or the page would save that
        }

        using (File.Open(At("a.md"), FileMode.Open, FileAccess.Write, FileShare.ReadWrite)) Assert.Equal("a", _notes.Read("a.md")!.Text);
        Assert.Equal("secret", _notes.List().Notes.Single(n => n.Name == "locked").Start);

        Directory.Delete(_box.Paths.Notes, true);
        Assert.Equal("", All());
        Assert.Equal("new.md", _notes.Create("", "new", "x").Id);
    }

    [Fact]
    public async Task Several_at_once_do_not_get_in_each_others_way()
    {
        for (var i = 0; i < 4; i++) Put($"{i}.md", "start");
        await Task.WhenAll(Enumerable.Range(0, 4).Select(n => Task.Run(() =>
        {
            DateTime? known = null;
            for (var i = 0; i < 25; i++)
            {
                known = _notes.Write($"{n}.md", $"note {n}, version {i}", known);
                Assert.Equal($"note {n}, version {i}", _notes.Read($"{n}.md")!.Text);
                if (i % 5 == 0) Assert.Equal(4, _notes.List().Notes.Count(x => x.Folder == ""));
                if (i % 8 == 0) _notes.Create("Made", "same name", "x");
            }
        })));

        Assert.Equal(["note 0, version 24", "note 1, version 24", "note 2, version 24", "note 3, version 24"], Enumerable.Range(0, 4).Select(n => File.ReadAllText(At($"{n}.md"))));
        Assert.Equal(16, _notes.List().Notes.Count(n => n.Folder == "Made"));
        Assert.Equal(20, _notes.List().Notes.Count);
    }

    // ---- names and places ----------------------------------------------------------------------------------------

    [Theory]
    [InlineData("Ideas", "Ideas")]
    [InlineData("  a/b\\c: \"d\" *?<>| e\tf\n ", "a b c d e f")]
    [InlineData("...hidden...", "hidden")]
    [InlineData("con", "con_")]
    [InlineData("Com1.txt", "Com1.txt_")]
    [InlineData("com²", "com²_")]
    [InlineData("console", "console")]
    [InlineData("\u00A0\u3000", "")]
    [InlineData("Pictures", "Pictures")]
    [InlineData("Grüße 👋", "Grüße 👋")]
    public void Names_are_what_Windows_takes(string wanted, string got) => Assert.Equal(got, NotesStore.Tidy(wanted));

    [Fact]
    public void Long_names_are_cut_but_never_through_an_emoji()
    {
        Assert.Equal(new string('a', 80), NotesStore.Tidy(new string('a', 200)));
        Assert.Equal(new string('a', 79), NotesStore.Tidy(new string('a', 79) + "👋👋"));
        Assert.Equal(new string('a', 78), NotesStore.Tidy(new string('a', 78) + " . " + new string('b', 20)));
    }

    [Fact]
    public void The_same_name_twice_gets_a_number()
    {
        Assert.Equal(["Ideas.md", "Ideas 2.md", "ideas 3.md", "New note.md", "New note 2.md"],
            new[] { "Ideas", "Ideas", "ideas", "", "?" }.Select(name => _notes.Create("", name, name).Id));
    }

    [Fact]
    public void Moving_a_note_answers_with_where_it_went()
    {
        Put("Ideas.md", "1");
        Put("Work/Ideas.md", "2");

        Assert.Equal(new() { ["Ideas.md"] = "Work/Ideas 2.md" }, _notes.Move("Ideas.md", "Work"));
        Assert.Equal(new() { ["Work/Ideas 2.md"] = "Work/Plans.md" }, _notes.Rename("Work/Ideas 2.md", "Plans"));
        Assert.Empty(_notes.Rename("Work/Plans.md", " Plans "));
        Assert.Equal(new() { ["Work/Plans.md"] = "Work/PLANS.md" }, _notes.Rename("Work/Plans.md", "PLANS"));
        Assert.Equal(["Ideas.md", "PLANS.md"], Directory.GetFiles(At("Work")).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        Assert.Equal("1", _notes.Read("Work/PLANS.md")!.Text);
        Assert.Empty(_notes.Rename("nowhere.md", "x"));
    }

    [Fact]
    public void A_note_renamed_while_it_is_open_is_saved_under_its_new_name()
    {
        var known = _notes.Create("", "a", "one").Changed;
        _notes.Create("", "b", "of another note");
        _notes.Rename("b.md", "c");
        _notes.Rename("a.md", "b");

        _notes.Write("b.md", "one, two", known);

        Assert.Equal("b.md c.md", All());
        Assert.Equal("one, two", _notes.Read("b.md")!.Text);
    }

    [Fact]
    public void Deleting_only_moves_to_the_trash()
    {
        Put("Work/Ideas.md", "first");
        Assert.Equal(new() { ["Work/Ideas.md"] = ".trash/Work/Ideas.md" }, _notes.Delete("Work/Ideas.md"));
        Put("Work/Ideas.md", "second");
        Assert.Equal(new() { ["Work/Ideas.md"] = ".trash/Work/Ideas 2.md" }, _notes.Delete("Work/Ideas.md"));
        Assert.Empty(_notes.Delete(".trash/Work/Ideas.md"));

        var all = _notes.List();
        Assert.Empty(all.Notes);
        Assert.Equal([("Ideas", "Work"), ("Ideas 2", "Work")], all.Deleted.Select(n => (n.Name, n.Folder)).Order());
        Assert.Equal("first", _notes.Read(".trash/Work/Ideas.md")!.Text);

        Directory.Delete(At("Work"), true);
        Assert.Equal(new() { [".trash/Work/Ideas.md"] = "Work/Ideas.md" }, _notes.Restore(".trash/Work/Ideas.md"));
        Assert.Empty(_notes.Restore("Work/Ideas.md"));
        Assert.Equal("first", _notes.Read("Work/Ideas.md")!.Text);

        Put(".trash/keep.png", "not a note");
        _notes.EmptyTrash();
        Assert.Equal("Work/Ideas.md", All());
        Assert.True(File.Exists(At(".trash/keep.png")));
    }

    [Fact]
    public void Folders_are_renamed_where_they_are()
    {
        Assert.Equal(["Work", "Work 2", "New folder", "Pictures_"], new[] { "Work", "work", " ", "Pictures" }.Select(_notes.AddFolder).Select(f => f == "work 2" ? "Work 2" : f));
        Put("Work/Deep/a.md", "a");
        Put("Work/Deep/scan.pdf", "x");

        Assert.Equal(new() { ["Work/Deep/a.md"] = "Work/Deeper/a.md" }, _notes.RenameFolder("Work/Deep", "Deeper"));
        Assert.Equal(new() { ["Work/Deeper/a.md"] = "WORK/Deeper/a.md" }, _notes.RenameFolder("Work", "WORK"));
        Assert.Contains("WORK", Directory.GetDirectories(_box.Paths.Notes).Select(Path.GetFileName));
        Assert.Equal("a", _notes.Read("WORK/Deeper/a.md")!.Text);
        Assert.Throws<ArgumentException>(() => _notes.RenameFolder("..", "x"));
        Assert.Throws<ArgumentException>(() => _notes.RenameFolder("nowhere", "x"));
    }

    [Fact]
    public void A_folder_goes_without_its_notes_and_not_at_all_if_there_is_more_in_it()
    {
        Put("a.md", "mine");
        Put("Work/a.md", "1");
        Put("Work/Deep/b.md", "2");
        Put("Work/Deep/photo.jpg", "x");

        Assert.Equal("Work still has other files in it.", Assert.Throws<IOException>(() => _notes.RemoveFolder("Work")).Message);
        Assert.Equal("Work/Deep/b.md Work/a.md a.md", All());

        File.Delete(At("Work/Deep/photo.jpg"));
        var moved = _notes.RemoveFolder("Work");
        Assert.Equal(("a 2.md", "b.md", 2), (moved["Work/a.md"], moved["Work/Deep/b.md"], moved.Count));
        Assert.Equal(("a.md a_2.md b.md", false), (All(), Directory.Exists(At("Work"))));
        Assert.Throws<ArgumentException>(() => _notes.RemoveFolder("."));
    }

    [Theory]
    [InlineData("../outside.md")]
    [InlineData("Work/../../outside.md")]
    [InlineData(@"C:\Windows\outside.md")]
    [InlineData(@"\\server\share\outside.md")]
    [InlineData("Ideas.txt")]
    [InlineData("Ideas.md:hidden.md")]
    [InlineData("con.md")]
    [InlineData("")]
    public void Nothing_but_notes_can_be_reached(string id)
    {
        Assert.Throws<ArgumentException>(() => _notes.Read(id));
        Assert.Throws<ArgumentException>(() => _notes.Write(id, "x"));
        Assert.Throws<ArgumentException>(() => _notes.Delete(id));
        Assert.Throws<ArgumentException>(() => _notes.Create("../..", "x", "x"));
        Assert.Empty(Directory.GetFiles(_box.Folder, "*.md", SearchOption.AllDirectories));
    }

    [Fact]
    public void Folders_that_lead_in_a_circle_are_only_looked_at_once()
    {
        Put("Work/a.md", "a");
        var elsewhere = Directory.CreateDirectory(_box.At("elsewhere")).FullName;
        File.WriteAllText(Path.Combine(elsewhere, "b.md"), "b");
        (string Link, string To)[] links = [(At("Work/Loop"), _box.Paths.Notes), (Path.Combine(elsewhere, "Again"), elsewhere), (At("Linked"), elsewhere)];
        foreach (var (link, to) in links)
        {
            using var made = Process.Start(new ProcessStartInfo("cmd", $"/c mklink /J \"{link}\" \"{to}\"") { CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true })!;
            made.WaitForExit();
            Assert.SkipUnless(made.ExitCode == 0, "This drive has no links.");
        }

        try
        {
            Assert.Equal("Linked/b.md Work/a.md", All());
            Assert.Equal(["Linked", "Work"], _notes.List().Folders);
            Assert.Throws<IOException>(() => _notes.RemoveFolder("Work"));
            Assert.Throws<IOException>(() => _notes.RemoveFolder("Linked"));
            Assert.Equal("Linked/b.md Work/a.md", All());
        }
        finally
        {
            foreach (var (link, _) in links) Directory.Delete(link);
        }
    }

    // ---- everything around it ------------------------------------------------------------------------------------

    [Fact]
    public void Pictures_are_found_from_the_note_and_nowhere_else()
    {
        string first = _notes.AddPicture([1], ".png"), second = _notes.AddPicture([2], ".png");
        Assert.NotEqual(first, second);
        Assert.Matches(@"^pictures/[\d-]+\.png$", first);
        Put("Work/own.jpg", "x");
        _box.File("app/data/secret.png");

        Assert.Equal([1], File.ReadAllBytes(_notes.PictureFile("", first)!));
        Assert.Equal([2], File.ReadAllBytes(_notes.PictureFile("Work", second)!));
        Assert.NotNull(_notes.PictureFile("Work", "own.jpg"));
        Assert.Null(_notes.PictureFile("", "own.jpg"));
        Assert.Null(_notes.PictureFile("Work", "../../secret.png"));
        Assert.Null(_notes.PictureFile("", _box.At("app", "data", "secret.png")));
        Put("a.md", "x");
        Assert.Null(_notes.PictureFile("", "a.md"));
    }

    [Fact]
    public void The_window_comes_back_even_after_a_damaged_file()
    {
        _notes.Remember("page", new JsonObject { ["active"] = "a.md" });
        _notes.Remember("page", new JsonObject { ["active"] = "b.md" });
        Assert.Equal("b.md", (string?)new NotesStore(_box.Paths).Memory["page"]!["active"]);

        File.WriteAllText(Path.Combine(_box.Paths.Data, "notes.json"), "{ \"page\": { \"act");
        Assert.Equal("a.md", (string?)new NotesStore(_box.Paths).Memory["page"]!["active"]);

        File.SetAttributes(Path.Combine(_box.Paths.Data, "notes.json"), FileAttributes.ReadOnly);
        _notes.Remember("page", new JsonObject()); // not worth failing over
    }

    [Fact]
    public void Tells_about_changes_from_outside_while_somebody_looks() => UiThread.Run(async () =>
    {
        using var notes = new NotesStore(_box.Paths);
        var told = 0;
        notes.Changed += () => told++;
        notes.Watch(true);

        Put("Work/a.md", "x");
        for (var i = 0; i < 60 && told == 0; i++) await Task.Delay(50);
        Assert.True(told > 0);

        notes.Watch(false);
        await Task.Delay(400);
        told = 0;
        Put("Work/b.md", "x");
        await Task.Delay(700);
        Assert.Equal(0, told);
    });
}
