using System.Diagnostics;
using W0rmerDock.Models;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

public sealed class RunningAppsTests : IDisposable
{
    private static readonly string Notepad = Path.Combine(Environment.SystemDirectory, "notepad.exe");
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    [Theory]
    [InlineData(@"C:\Apps\Tool\tool.exe", @"c:\apps\tool\TOOL.exe", null, true)]
    [InlineData(@"C:\Apps\Tool\tool.exe", @"C:\Apps\Other\tool.exe", null, false)]
    // Steam shows its windows from a helper it starts. Its games are kept in its folder, but are not Steam.
    [InlineData(@"C:\Steam\steam.exe", @"C:\Steam\bin\cef\steamwebhelper.exe", @"C:\Steam\steam.exe", true)]
    [InlineData(@"C:\Steam\steam.exe", @"C:\Steam\steamapps\common\Game\game.exe", @"C:\Steam\steam.exe", false)]
    // A folder for each version, with the same program in it that started from the outside.
    [InlineData(@"C:\Chat\Chat.exe", @"C:\Chat\app-1.2.3\Chat.exe", null, true)]
    // Two programs that happen to share a folder, and one that was opened from another.
    [InlineData(@"C:\Tools\a.exe", @"C:\Tools\b.exe", @"C:\Windows\explorer.exe", false)]
    [InlineData(@"C:\Files\files.exe", @"C:\Apps\Editor\editor.exe", @"C:\Files\files.exe", false)]
    public void Windows_are_matched_to_the_program_they_belong_to(string app, string program, string? startedBy, bool belongs) =>
        Assert.Equal(belongs, RunningApps.Belongs(new AppProgram(app), new AppWindow(1, program, startedBy)));

    [Fact]
    public void An_updater_that_starts_the_real_program_stands_for_it()
    {
        var app = new AppProgram(@"C:\Chat\Update.exe", Starts: "Chat.exe");
        Assert.True(RunningApps.Belongs(app, new AppWindow(1, @"C:\Chat\app-1.2.3\Chat.exe", null)));
        Assert.False(RunningApps.Belongs(app, new AppWindow(1, @"C:\Chat\app-1.2.3\Helper.exe", null)));
    }

    [Fact]
    public void Apps_from_the_Store_are_told_apart_by_their_id()
    {
        var app = new AppProgram(null, StoreId: "Maker.Calculator_123!App");
        const string frame = @"C:\Windows\System32\ApplicationFrameHost.exe"; // draws the windows of all of them
        Assert.True(RunningApps.Belongs(app, new AppWindow(1, frame, null, "Maker.Calculator_123!App")));
        Assert.False(RunningApps.Belongs(app, new AppWindow(1, frame, null, "Maker.Photos_123!App")));
    }

    [Theory]
    [InlineData("--processStart Discord.exe", "Discord.exe")]
    [InlineData("--processStart \"My App.exe\" --process-start-args \"--minimized\"", "My App.exe")]
    [InlineData("--processStart=app.exe", "app.exe")]
    [InlineData("--profile Default", null)]
    [InlineData("", null)]
    public void Reads_what_an_updater_hands_over_to(string arguments, string? program) => Assert.Equal(program, Targets.HandsOverTo(arguments));

    [Fact]
    public void Finds_the_program_behind_every_kind_of_icon()
    {
        var folder = Directory.CreateDirectory(_box.At("Downloads")).FullName;
        Assert.Equal(Notepad, Look(Notepad).Program?.Path, ignoreCase: true);
        Assert.Equal(Notepad, Look(_box.Shortcut("Editor.lnk", Notepad)).Program?.Path, ignoreCase: true);
        Assert.Equal("Maker.App_1!App", Look(@"shell:AppsFolder\Maker.App_1!App").Program?.StoreId);
        Assert.Null(Look(_box.File("letter.txt")).Program);
        Assert.True(Look(folder) is { IsFolder: true, Program: null, Missing: false });
        Assert.True(Look(_box.Shortcut("Downloads.lnk", folder)) is { IsFolder: true });
        Assert.Equal(folder, _box.Targets.FolderBehind(new DockItem { Target = _box.At("Downloads.lnk") }));
        Assert.Null(_box.Targets.FolderBehind(new DockItem { Target = Notepad }));

        Inspection Look(string target) => _box.Targets.Inspect(new DockItem { Target = target });
    }

    /// <summary>With a real window of this very program, and only Windows' own word that it came and went.</summary>
    [Fact]
    public void Notices_a_window_that_opens_and_closes_and_rests_while_nobody_looks() => UiThread.Run(async () =>
    {
        using var open = new OpenWindows();
        var running = new RunningApps(open);
        var changes = 0;
        running.Changed += () => changes++;
        running.Watch(new Dictionary<string, AppProgram> { ["me"] = new(Environment.ProcessPath), ["other"] = new(@"C:\no\such\program.exe") });
        Assert.Empty(running.Ids);
        Assert.False(running.BringForward("me"));

        using (var window = new Form { ShowInTaskbar = true, StartPosition = FormStartPosition.Manual, Bounds = new(-3000, -3000, 200, 100) })
        {
            window.Show();
            await Until(() => running.Ids.Count > 0);
            Assert.Equal(["me"], running.Ids);
        }

        await Until(() => running.Ids.Count == 0);
        Assert.Empty(running.Ids);
        Assert.Equal(2, changes);

        running.Resting = true;
        using var unseen = new Form { ShowInTaskbar = true, StartPosition = FormStartPosition.Manual, Bounds = new(-3000, -3000, 200, 100) };
        unseen.Show();
        await Task.Delay(700);
        Assert.Empty(running.Ids);
        running.Resting = false; // and catches up as soon as somebody does
        Assert.Equal(["me"], running.Ids);
    });

    [Fact]
    public void A_click_puts_away_the_only_window_and_brings_it_back() => UiThread.Run(async () =>
    {
        using var open = new OpenWindows();
        var running = new RunningApps(open);
        running.Watch(new Dictionary<string, AppProgram> { ["me"] = new(Environment.ProcessPath) });
        using var window = new Form { ShowInTaskbar = true, StartPosition = FormStartPosition.Manual, Bounds = new(-3000, -3000, 200, 100), WindowState = FormWindowState.Minimized };
        window.Show();
        window.WindowState = FormWindowState.Minimized;

        Assert.True(running.BringForward("me"));
        await Until(() => window.WindowState == FormWindowState.Normal);
        Assert.Equal(FormWindowState.Normal, window.WindowState);
    });

    private static async Task Until(Func<bool> done)
    {
        for (var waited = Stopwatch.StartNew(); !done() && waited.ElapsedMilliseconds < 5000;) await Task.Delay(20);
    }
}
