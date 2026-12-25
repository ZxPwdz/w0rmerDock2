using System.Diagnostics;
using System.Text.Json;
using W0rmerDock.Models;
using W0rmerDock.Native;
using W0rmerDock.Services;
using Change = W0rmerDock.Services.OpenWindows.Change;

namespace W0rmerDock.Tests;

public sealed class OpenWindowsTests : IDisposable
{
    private const int Created = 1, Destroyed = 2, Activated = 4, Minimised = 5, Redrawn = 6, Flashes = 0x8006;
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    // ---- order ---------------------------------------------------------------------------------------------------

    [Fact]
    public void Everything_stays_in_the_order_in_which_it_was_opened()
    {
        var order = new OpenOrder();
        foreach (var window in (IntPtr[])[1, 2, 3, 4]) order.Opened(window);
        Assert.Equal("a:1,3 b:2 c:4", Arranged(order, "c4 a3 b2 a1"));
        Assert.Equal("a:1,3 b:2 c:4", Arranged(order, "b2 a1 c4 a3")); // others came to the front

        order.Closed(1);
        Assert.Equal("a:3 b:2 c:4", Arranged(order, "c4 a3 b2")); // the program is still open, so it stays where it is
        Assert.Equal("a:3 c:4", Arranged(order, "c4 a3"));
        Assert.Equal("a:3 b:2 c:4", Arranged(order, "b2 c4 a3")); // back from another virtual desktop
        order.Closed(3);
        order.Opened(5);
        Assert.Equal("b:2 c:4 a:5", Arranged(order, "a5 c4 b2")); // closed and opened again
    }

    [Fact]
    public void At_the_first_look_the_oldest_come_first()
    {
        var began = new Dictionary<IntPtr, long> { [1] = 70, [2] = 50, [3] = 10, [4] = 50 };
        Assert.Equal("b:3 a:2,4 c:1", Arranged(new OpenOrder(), "a4 b3 a2 c1", window => began[window]));
    }

    /// <summary>The windows from front to back, as the letter of their program and a number.</summary>
    private static string Arranged(OpenOrder order, string windows, Func<IntPtr, long>? began = null) => string.Join(' ', order
        .Arrange(windows.Split(' ').Select(w => new AppWindow(w[1] - '0', $@"C:\{w[0]}.exe", null)), began ?? (_ => 0))
        .Select(program => $"{program[0].Program![0]}:{string.Join(',', program.Select(w => w.Handle))}"));

    // ---- whose window, and what that is called -------------------------------------------------------------------

    [Theory]
    [InlineData(@"C:\Brave\Application\Brave.exe", @"C:\Windows\explorer.exe", "brave.exe", @"C:\Brave\Application\Brave.exe")]
    [InlineData(@"C:\Steam\bin\cef\steamwebhelper.exe", @"C:\Steam\steam.exe", "steam.exe", @"C:\Steam\steam.exe")]
    [InlineData(@"C:\Shadow\resources\native\ShadowPCDisplay.exe", @"C:\Shadow\Shadow PC.exe", "shadow pc.exe", @"C:\Shadow\Shadow PC.exe")]
    [InlineData(@"C:\Office\program\soffice.bin", @"C:\Office\program\soffice.exe", "soffice.exe", @"C:\Office\program\soffice.exe")]
    [InlineData(@"C:\Steam\steamapps\common\Dig\SteamDig.exe", @"C:\Steam\steam.exe", "steamdig.exe", @"C:\Steam\steamapps\common\Dig\SteamDig.exe")]
    [InlineData(@"C:\Chat\app-1.2.3\Chat.exe", @"C:\Chat\Update.exe", "chat.exe", @"C:\Chat\app-1.2.3\Chat.exe")]
    [InlineData(@"C:\Java\bin\javaw.exe", @"C:\Java\bin\java.exe", "javaw.exe", @"C:\Java\bin\javaw.exe")]
    [InlineData(@"C:\Windows\System32\ApplicationFrameHost.exe", null, null, null)] // it hasn't said yet which app it shows
    [InlineData(null, null, null, null)]
    public void A_window_counts_for_the_program_somebody_would_say_it_is(string? path, string? startedBy, string? program, string? target)
    {
        var window = new AppWindow(1, path, startedBy);
        Assert.Equal((program, target), (window.Program, window.Target));
    }

    [Fact]
    public void An_app_from_the_Store_goes_by_its_id()
    {
        var window = new AppWindow(1, @"C:\Windows\System32\ApplicationFrameHost.exe", null, "Maker.App_1x!App");
        Assert.Equal(("maker.app_1x!app", @"shell:AppsFolder\Maker.App_1x!App"), (window.Program, window.Target));
        Assert.Equal(("Maker.App", "open/maker.app_1x%21app"), Said(OpenProgram.Read(window))); // it isn't installed here
    }

    [Fact]
    public void A_program_is_called_what_it_says_it_is()
    {
        var system = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        Assert.Equal(("Notepad", "open/notepad.exe"), Said(OpenProgram.Read(new AppWindow(1, Path.Combine(system, "notepad.exe"), null))));
        Assert.Equal(("Folders", "open/explorer.exe"), Said(OpenProgram.Read(new AppWindow(1, Path.Combine(system, "Explorer.EXE"), null))));
        Assert.Equal(("My tool #2", "open/my_tool%20%232.exe"), Said(OpenProgram.Read(new AppWindow(1, _box.File("My_tool #2.exe"), null))));
        Assert.Equal(("gone", "open/gone.exe"), Said(OpenProgram.Read(new AppWindow(1, _box.At("gone.exe"), null))));
    }

    private static (string Name, string Picture) Said(OpenProgram program) => (program.Name, program.Picture.Split('?')[0]);

    // ---- what is told, and when ----------------------------------------------------------------------------------

    [Fact]
    public void Knows_a_new_title_from_any_other_change()
    {
        OpenApp a = new("a.exe", "A", "open/a.exe", [new(1, "One"), new(2, "Two")], ["x"]), b = new("b.exe", "B", "open/b.exe", [new(3, "Three")], []);
        Assert.Equal(Change.None, OpenWindows.Compare([a, b], [a with { Windows = [new(1, "One"), new(2, "Two")], Items = ["x"] }, b]));
        Assert.Equal(Change.Titles, OpenWindows.Compare([a, b], [a with { Windows = [new(1, "One"), new(2, "2")] }, b]));
        Assert.Equal(Change.Titles | Change.More, OpenWindows.Compare([a, b], [a with { Windows = [new(1, "One"), new(2, "2", Front: true)] }, b]));
        foreach (OpenApp[] now in (OpenApp[][])[[a], [b, a], [a with { Items = ["x", "y"] }, b], [a with { Windows = [new(1, "One", Away: true), new(2, "Two")] }, b], [a with { Windows = [new(1, "One")] }, b]])
            Assert.Equal(Change.More, OpenWindows.Compare([a, b], now));
    }

    [Fact]
    public void Titles_are_told_once_a_second_at_most_and_everything_else_right_away()
    {
        var pace = new Pace();
        var told = new List<long>();
        for (long now = 0; now < 5000; now += 50)
        {
            pace.Heard(now, onlyTitle: true); // twenty new titles a second
            if (pace.Next > now) continue;
            pace.Looked();
            if (pace.MayTell(now, Change.Titles)) told.Add(now);
        }

        Assert.Equal([150, 1150, 2150, 3150, 4150], told);

        Assert.Equal(5150, pace.Next); // the next title is waiting for its turn
        Assert.True(pace.Heard(4960, onlyTitle: false));
        Assert.Equal(5110, pace.Next);
        Assert.False(pace.Heard(5000, onlyTitle: false)); // part of the same burst
        pace.Looked();
        Assert.True(pace.MayTell(5110, Change.More));
        Assert.False(pace.MayTell(5110, Change.Titles)); // there was other news, but all that has changed is a title
        Assert.Equal(5150, pace.Next);
        Assert.True(pace.MayTell(5150, Change.Titles));
    }

    [Fact]
    public void The_page_gets_it_in_the_shape_it_expects() => Assert.Equal(
        """{"id":"a.exe","name":"A","picture":"open/a.exe","windows":[{"id":5,"title":"One","front":true},{"id":6,"title":"Two","away":true,"calls":true}],"items":["x"]}""",
        JsonSerializer.Serialize(new OpenApp("a.exe", "A", "open/a.exe", [new(5, "One", Front: true), new(6, "Two", Away: true, Calls: true)], ["x"]), DockJson.Compact));

    // ---- with real windows, where nobody sees them ---------------------------------------------------------------

    [Fact]
    public void Follows_windows_and_says_nothing_when_nothing_has_changed() => UiThread.RunUnseen(async () =>
    {
        using var open = new OpenWindows { Icons = new Dictionary<string, AppProgram> { ["me"] = new(Environment.ProcessPath), ["other"] = new(@"C:\no\such.exe") } };
        int looks = 0, told = 0;
        open.Looked += () => looks++;
        open.Changed += () => told++;
        using var first = Window("First");
        News(open, Created, first);
        await Task.Delay(400);
        Assert.Equal((0, 0), (looks, told)); // nobody wants to know

        open.Counted = true;
        open.Followed = true;
        await Until(() => told == 1);
        Assert.Equal((1, 1), (looks, told)); // one look for both
        var app = Assert.Single(open.List);
        Assert.Equal((Path.GetFileName(Environment.ProcessPath!).ToLowerInvariant(), "First"), (app.Id, app.Windows[0].Title));
        Assert.Equal(["me"], app.Items);

        using var second = Window("Second");
        News(open, Created, second);
        News(open, Activated, second);
        await Until(() => told == 2);
        Assert.Equal((2, "First Second"), (looks, Titles(open))); // both pieces of news belong together

        News(open, Activated, first);
        News(open, Redrawn, first);
        await Task.Delay(400);
        Assert.Equal((3, 2), (looks, told));

        second.WindowState = FormWindowState.Minimized;
        News(open, Minimised, null);
        await Until(() => told == 3);
        Assert.Equal([false, true], open.List[0].Windows.Select(w => w.Away));

        first.Text = "Renamed";
        News(open, Redrawn, first);
        await Until(() => told == 4);
        Assert.Equal("Renamed Second", Titles(open));
        var since = Stopwatch.StartNew();
        first.Text = "Renamed again";
        News(open, Redrawn, first);
        await Until(() => told == 5);
        Assert.InRange(since.ElapsedMilliseconds, 850, 2500);

        News(open, Destroyed, first);
        first.Close();
        await Until(() => told == 6);
        Assert.Equal("Second", Titles(open));

        (open.Counted, open.Followed) = (false, false);
        looks = 0;
        News(open, Destroyed, second);
        second.Close();
        await Task.Delay(400);
        Assert.Equal((0, 6), (looks, told));
        Assert.Empty(await open.ListAsync()); // but who asks gets an answer
    });

    [Fact]
    public void Remembers_at_rest_what_was_opened_when_and_who_called() => UiThread.RunUnseen(async () =>
    {
        using var open = new OpenWindows();
        using Form older = Window("Older"), newer = Window("Newer"), calling = Window("Calling");
        foreach (var window in (Form[])[calling, older, newer]) News(open, Created, window);
        News(open, Flashes, calling);
        Assert.Equal("Calling Older Newer", string.Join(' ', (await open.ListAsync())[0].Windows.Select(w => w.Title)));
        Assert.Equal([true, false, false], open.List[0].Windows.Select(w => w.Calls));
    });

    [Fact]
    public void A_window_calls_until_it_comes_to_the_front() => UiThread.RunUnseen(async () =>
    {
        var front = IntPtr.Zero;
        using var open = new OpenWindows { Foreground = () => front };
        using Form first = Window("First"), second = Window("Second"), dialog = new Form { Owner = first, ShowInTaskbar = false };
        foreach (var window in (Form[])[first, second]) News(open, Created, window);
        dialog.Show();
        front = dialog.Handle;
        open.Followed = true;
        await Until(() => open.List.Count > 0);
        Assert.Equal((true, false), (open.List[0].Windows[0].Front, open.List[0].Windows[1].Front)); // the dialog is part of it

        News(open, Flashes, second);
        await Until(() => open.List[0].Windows[1].Calls);
        Assert.True(open.List[0].Windows[1].Calls);

        front = second.Handle;
        News(open, Activated, second);
        News(open, Flashes, second); // some do that even while they are in front
        await Until(() => open.List[0].Windows[1].Front);
        Assert.Equal(new OpenWindow(second.Handle, "Second", Front: true), open.List[0].Windows[1]);
    });

    [Fact]
    public void Shows_puts_away_and_closes_only_what_is_in_the_list() => UiThread.RunUnseen(async () =>
    {
        var front = IntPtr.Zero;
        using var open = new OpenWindows { Foreground = () => front };
        using var listed = Window("Listed");
        await open.ListAsync();
        using var unlisted = Window("Unlisted");

        front = listed.Handle;
        open.Show(listed.Handle);
        await Until(() => listed.WindowState == FormWindowState.Minimized);
        Assert.Equal(FormWindowState.Minimized, listed.WindowState);
        front = IntPtr.Zero;
        open.Show(listed.Handle);
        await Until(() => listed.WindowState == FormWindowState.Normal);
        Assert.Equal(FormWindowState.Normal, listed.WindowState);

        front = unlisted.Handle;
        open.Show(unlisted.Handle);
        Assert.Null(open.Close([unlisted.Handle, 0, 4711, listed.Handle]));
        await Until(() => listed.IsDisposed);
        await Task.Delay(200);
        Assert.True(listed.IsDisposed);
        Assert.True(unlisted is { IsDisposed: false, WindowState: FormWindowState.Normal });
    });

    [Fact]
    public void A_program_without_an_icon_gets_that_of_its_window() => UiThread.RunUnseen(async () =>
    {
        using var picture = Sandbox.Draw(32, 32, g => g.Clear(Color.Lime));
        using var icon = Icon.FromHandle(picture.GetHicon());
        using var window = Window("Lime");
        window.Icon = icon;

        var plain = OpenProgram.Read(new AppWindow(window.Handle, _box.File("plain.exe"), null));
        using (var own = new Bitmap(new MemoryStream((await _box.Icons.OpenAsync(plain))!))) Assert.True(own.GetPixel(16, 16) is { G: > 200, R: < 60, B: < 60 });

        var notepad = OpenProgram.Read(new AppWindow(window.Handle, Path.Combine(Environment.SystemDirectory, "notepad.exe"), null));
        var bytes = await _box.Icons.OpenAsync(notepad);
        using (var sharp = new Bitmap(new MemoryStream(bytes!))) Assert.InRange(sharp.Width, 144, 256);
        Assert.Same(bytes, await _box.Icons.OpenAsync(notepad));
        Assert.Empty(Directory.GetFiles(_box.Paths.Icons)); // in memory only
    });

    // ---- keeping one ---------------------------------------------------------------------------------------------

    [Fact]
    public void Keeps_the_shortcut_that_will_still_work_after_an_update()
    {
        string updater = _box.File(@"Chat\Update.exe"), chat = _box.File(@"Chat\app-1.2.3\Chat.exe"), editor = _box.File(@"Editor\editor.exe");
        var direct = Shortcut(@"menu\Chat.lnk", chat);
        var lasting = Shortcut(@"menu\Suite\Chat.lnk", updater, "--processStart Chat.exe");
        Assert.Equal(lasting, Found(chat, "Chat"));
        File.Delete(lasting);
        Assert.Equal(direct, Found(chat, "Chat"));

        Shortcut(@"menu\Manual.lnk", editor, "manual.txt");
        Assert.Null(Found(editor, "Editor Pro")); // it opens the manual
        var named = Shortcut(@"menu\Editor.lnk", editor, "--from=start");
        Assert.Equal(named, Found(editor, "Editor Pro"));
        var plain = Shortcut(@"menu\Writing.lnk", editor);
        Assert.Equal(plain, Found(editor, "Editor Pro"));

        string? Found(string program, string name) =>
            _box.Targets.ShortcutTo(new OpenProgram("", name, program, "", new AppWindow(1, program, null)), StartMenu.AllShortcuts([_box.At("menu")]));

        string Shortcut(string name, string target, string arguments = "")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_box.At(name))!);
            ShellInterop.WriteShortcut(_box.At(name), target, arguments);
            return _box.At(name);
        }
    }

    // ---- what it costs -------------------------------------------------------------------------------------------

    /// <summary>With whatever is open on this PC. It only looks.</summary>
    [Fact]
    public void A_look_at_all_windows_takes_next_to_no_time() => UiThread.Run(async () =>
    {
        using var open = new OpenWindows { Icons = Enumerable.Range(0, 30).ToDictionary(i => $"{i}", i => new AppProgram($@"C:\Apps\{i}\{i}.exe")) };
        await open.ListAsync();
        foreach (var list in new[] { false, true })
        {
            open.Followed = list;
            var times = Enumerable.Range(0, 200).Select(_ => { var watch = Stopwatch.GetTimestamp(); open.Look(); return Stopwatch.GetElapsedTime(watch).TotalMilliseconds; }).Order().ToList();
            TestContext.Current.TestOutputHelper!.WriteLine($"{(list ? "with the list" : "for the dots ")}: {times[100]:0.00} ms, the slowest of 200 {times[^1]:0.00} ms, {open.Windows.Count} windows");
            Assert.InRange(times[100], 0, 20);
        }
    });

    // ---- helpers -------------------------------------------------------------------------------------------------

    private static Form Window(string title)
    {
        var window = new Form { Text = title, StartPosition = FormStartPosition.Manual, Bounds = new(100, 100, 300, 200) };
        window.Show();
        return window;
    }

    private static string Titles(OpenWindows open) => string.Join(' ', open.List.SelectMany(app => app.Windows).Select(w => w.Title));

    /// <summary>Windows only sends its news where somebody can see the windows, so here the test has to do it.</summary>
    private static void News(OpenWindows open, int what, Form? window) =>
        UiThread.SendMessage(open.Handle, Win32.RegisterWindowMessage("SHELLHOOK"), what, window?.Handle ?? 0);

    private static async Task Until(Func<bool> done)
    {
        for (var waited = Stopwatch.StartNew(); !done() && waited.ElapsedMilliseconds < 5000;) await Task.Delay(20);
    }
}
