using W0rmerDock.Models;
using W0rmerDock.Native;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

/// <summary>What the panels on the desktop need: their window behind the dock's, whether they can be seen, and the readings.</summary>
public sealed class DeskTests
{
    // ---- their window --------------------------------------------------------------------------------------------

    [Fact]
    public void The_panels_lie_right_behind_the_dock_and_other_windows_in_front_of_both() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        scene.Is("taskbar! other dock panels");

        scene.Dock.Raised = true;
        scene.Is("dock! taskbar! other panels");
        scene.Dock.Raised = false;
        scene.Is("taskbar! other dock panels");

        scene.Dock.Layer = DockLayer.Top;
        scene.Is("dock! taskbar! other panels");
        scene.Dock.StepAside = true; // a film fills the screen
        scene.Is("taskbar! other dock panels");
    });

    [Fact]
    public void Nothing_can_move_them_out_of_their_place() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        foreach (var window in (IntPtr[])[scene.Panels.Handle, scene.Dock.Handle])
        foreach (var place in (IntPtr[])[Win32.HWND_TOP, Win32.HWND_TOPMOST, scene.Other.Handle, Win32.HWND_BOTTOM])
        {
            Scene.Put(window, place);
            scene.Is("taskbar! other dock panels");
        }
    });

    [Fact]
    public void Both_go_along_when_Windows_lifts_the_desktop() => UiThread.RunUnseen(async () =>
    {
        using var scene = new Scene();
        scene.LiftDesktop(); // what Win+D does
        await scene.Becomes("taskbar! dock panels desktop other");
        scene.Dock.Raised = true;
        scene.Is("dock! taskbar! panels desktop other");
        scene.Dock.Raised = false;
        scene.Is("taskbar! dock panels desktop other");
        scene.Panels.SetMenu(new Rectangle(100, 100, 200, 300)); // there is only the desktop now
        scene.Is("taskbar! dock panels desktop other");
        scene.Panels.SetMenu(null);

        scene.SinkDesktop();
        await scene.Becomes("taskbar! other dock panels");
    });

    [Fact]
    public void They_do_so_too_with_nothing_in_front_of_the_desktop() => UiThread.RunUnseen(async () =>
    {
        using var scene = new Scene();
        scene.RemoveTaskbar();
        scene.LiftDesktop();
        await scene.Becomes("dock panels desktop other", orOnTop: true);
        scene.SinkDesktop();
        await scene.Becomes("other dock panels");
    });

    [Fact]
    public void A_menu_brings_the_panels_in_front_only_if_a_window_lies_over_it() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        Rectangle beside = new(700, 100, 200, 300), across = new(590, 100, 200, 300); // the other window reaches to 600
        scene.Panels.SetSolidAreas([new(100, 100, 300, 200)]); // so the desktop can be seen where the menu will be

        scene.Panels.SetMenu(beside);
        scene.Is("taskbar! other dock panels");
        scene.Panels.SetMenu(across);
        scene.Is("panels! taskbar! other dock");
        scene.Panels.SetMenu(beside); // a page of it opened there; going back and forth would flicker
        scene.Is("panels! taskbar! other dock");
        scene.Panels.SetMenu(null);
        scene.Is("taskbar! other dock panels");
    });

    [Fact]
    public void The_dock_goes_on_alone_once_the_panels_are_gone() => UiThread.RunUnseen(async () =>
    {
        using var scene = new Scene();
        scene.Panels.SetMenu(scene.Other.Bounds);
        scene.Panels.Dispose();

        scene.Dock.Raised = true;
        scene.Is("dock! taskbar! other");
        scene.Dock.Raised = false;
        scene.Is("taskbar! other dock");
        scene.LiftDesktop();
        await scene.Becomes("taskbar! dock desktop other");
    });

    // ---- whether they can be seen --------------------------------------------------------------------------------

    [Fact]
    public void The_panels_rest_only_while_nobody_can_see_any_of_them() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        using var coverage = new CoverageWatcher(scene.Panels) { Areas = [new(100, 100, 300, 200), new(1000, 100, 300, 200)] };
        var changes = 0;
        coverage.Changed += () => changes++;
        bool Hidden() { coverage.Look(); return coverage.Hidden; }

        scene.Other.Bounds = new Rectangle(0, 0, 600, 600);
        Assert.False(Hidden());
        scene.Other.Bounds = new Rectangle(0, 0, 1500, 600);
        Assert.True(Hidden());
        scene.Other.Bounds = new Rectangle(200, 0, 1300, 600); // the left of the first one shows
        Assert.False(Hidden());
        scene.Other.Bounds = new Rectangle(0, 0, 1500, 600);
        Assert.True(Hidden());
        coverage.Areas = [new(100, 100, 300, 200), new(1000, 550, 300, 200)]; // the second one was dragged further down
        Assert.False(Hidden());
        Assert.Equal(4, changes);

        coverage.Areas = [];
        scene.Other.Bounds = Screen.PrimaryScreen!.Bounds;
        Assert.False(Hidden());
    });

    [Fact]
    public void The_bar_of_the_dock_is_where_the_dock_is() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        using var coverage = new CoverageWatcher(scene.Dock);
        Assert.True(coverage.Bar.IsEmpty);
        coverage.Areas = [new(300, 100, 800, 60)];
        Assert.Equal(new Rectangle(300, 800, 800, 60), coverage.Bar);
        scene.Dock.Top = 0;
        Assert.Equal(new Rectangle(300, 100, 800, 60), coverage.Bar);
    });

    // ---- readings ------------------------------------------------------------------------------------------------

    [Theory]
    [InlineData(1000, 500, 5000, 1500, 2, 2000, 500)]
    [InlineData(5000, 500, 100, 600, 2, 0, 0)] // switched off and on, and it counts from zero again
    [InlineData(1000, 500, 5000, 1500, 0, 0, 0)] // asked twice at the same moment
    public void The_network_is_measured_in_bytes_a_second(ulong down, ulong up, ulong downNow, ulong upNow, int seconds, double downSpeed, double upSpeed)
    {
        var speed = NetworkLoad.PerSecond(new NetworkLoad.Counters(down, up, 0), new NetworkLoad.Counters(downNow, upNow, seconds * System.Diagnostics.Stopwatch.Frequency));
        Assert.Equal((downSpeed, upSpeed), speed);
    }

    [Fact]
    public void Only_what_somebody_wants_to_know_is_measured()
    {
        using var info = new SystemInfo();
        info.Prepare(Measures.Load | Measures.Network | Measures.Drives);
        Assert.True(info.Read(Measures.Load) is { Down: null, Up: null, Drives: null, Gpu: null, Memory: > 0 });
        Assert.True(info.Read(Measures.Network) is { Down: >= 0, Up: >= 0, Drives: null });

        info.Prepare(Measures.Load);
        Assert.True(info.Read(Measures.Network | Measures.Drives) is { Down: null, Drives: null });
    }

    [Fact]
    public void The_drives_are_listed_with_what_is_free_on_them()
    {
        var list = new DriveList();
        for (var i = 0; i < 200 && list.Read() is null; i++) Thread.Sleep(50); // one that sleeps takes its time
        var windows = Assert.Single(list.Read()!, d => d.Name + @"\" == Path.GetPathRoot(Environment.SystemDirectory));
        Assert.InRange(windows.Free, 0, windows.Total);
        Assert.Same(list.Read(), list.Read());
    }

    // ---- notes ---------------------------------------------------------------------------------------------------

    [Fact]
    public void A_panel_goes_along_with_its_note()
    {
        DeskPanel[] panels = [new() { Kind = "note", Note = "Work/Ideas.md" }, new() { Kind = "note", Note = "Shopping.md" }, new() { Kind = "note" }, new() { Kind = "clock" }];

        Assert.True(DockApp.Follow(panels, new() { ["Other.md"] = "Else.md", ["work/ideas.md"] = "Home/Ideas.md" }));
        Assert.Equal(["Home/Ideas.md", "Shopping.md", null, null], panels.Select(p => p.Note));

        Assert.False(DockApp.Follow(panels, new() { ["Shopping.md"] = ".trash/Shopping.md" })); // the panel says that it is gone
        Assert.Equal("Shopping.md", panels[1].Note);
        Assert.False(DockApp.Follow(panels, []));
    }
}
