using W0rmerDock.Native;
using W0rmerDock.Services;
using static W0rmerDock.Services.ReservedStrip;

namespace W0rmerDock.Tests;

/// <summary>What the bar at the top of the screen needs: its window, and the strip that other windows keep free for it.</summary>
public sealed class TopTests
{
    // ---- its window ----------------------------------------------------------------------------------------------

    [Fact]
    public void The_bar_is_in_front_of_everything_but_a_program_that_fills_the_screen() => UiThread.RunUnseen(() =>
    {
        using var scene = new Scene();
        var bar = scene.AddBar();
        scene.Is("bar! taskbar! other dock panels");

        scene.Dock.Raised = true;
        scene.Is("dock! bar! taskbar! other panels");
        scene.Dock.Raised = false;
        scene.Panels.SetMenu(scene.Other.Bounds);
        scene.Is("panels! bar! taskbar! other dock");
        scene.Panels.SetMenu(null);
        scene.Is("bar! taskbar! other dock panels");

        bar.StepAside = true;
        scene.Is("taskbar! other dock panels bar");
        scene.Dock.Raised = true;
        scene.Is("dock! taskbar! other bar panels"); // which of the two is further back makes no difference
        bar.StepAside = false;
        scene.Dock.Raised = false;
        scene.Is("bar! taskbar! other dock panels");
    });

    [Fact]
    public void The_others_do_not_mind_when_it_is_switched_off() => UiThread.RunUnseen(async () =>
    {
        using var scene = new Scene();
        scene.AddBar().Dispose();
        scene.Dock.Raised = true;
        scene.Is("dock! taskbar! other panels");
        scene.Dock.Raised = false;
        scene.LiftDesktop();
        await scene.Becomes("taskbar! dock panels desktop other");
    });

    // ---- its strip -----------------------------------------------------------------------------------------------

    [Fact]
    public void Explorer_only_hears_of_the_strip_when_there_is_something_new() => WithStrip((strip, explorer, _) =>
    {
        var moved = 0;
        strip.Moved += () => moved++;
        Assert.Equal("", explorer.Heard());

        strip.Height = 36;
        Assert.Equal(new Rectangle(0, 0, explorer.Width, 36), strip.Place);
        Assert.Equal("new where take", explorer.Heard());
        strip.Height = 36;
        Assert.Equal("", explorer.Heard());

        strip.Height = 45; // a larger scale
        Assert.Equal(new Rectangle(0, 0, explorer.Width, 45), strip.Place);
        Assert.Equal("where take", explorer.Heard());

        strip.Height = 0; // it hides itself from now on
        Assert.True(strip.Place.IsEmpty);
        Assert.Equal("remove", explorer.Heard());
        Assert.Equal(3, moved);

        strip.Height = 36;
        Assert.Equal("new where take", explorer.Heard());
    });

    [Fact]
    public void Its_own_change_of_the_screen_does_not_lead_to_another() => WithStrip((strip, explorer, form) =>
    {
        // Windows tells every window that the work area has changed, and the dock then looks where everything belongs.
        explorer.Changed += () => form.BeginInvoke(strip.Refresh);
        strip.Height = 36;
        for (var i = 0; i < 20; i++) Application.DoEvents();
        Assert.Equal("new where take where", explorer.Heard());
    });

    [Fact]
    public void It_makes_room_for_a_taskbar_at_the_top() => WithStrip((strip, explorer, _) =>
    {
        explorer.Taskbar = 40;
        strip.Height = 36;
        Assert.Equal(new Rectangle(0, 40, explorer.Width, 36), strip.Place);

        explorer.Taskbar = 0; // dragged to another edge
        Assert.Equal(new Rectangle(0, 0, explorer.Width, 36), strip.Place);
        explorer.Taskbar = 80;
        Assert.Equal(new Rectangle(0, 80, explorer.Width, 36), strip.Place);
        Assert.Equal("new where take where take where take", explorer.Heard());
    });

    [Fact]
    public void Two_strips_find_their_places_without_chasing_each_other() => WithStrip((strip, explorer, _) =>
    {
        using var form = new Form();
        using var other = new ReservedStrip(form, explorer.Answer); // another program's
        other.Height = 50;
        strip.Height = 36;
        Assert.Equal((0, 50), (other.Place.Top, strip.Place.Top));
        explorer.Heard();

        other.Height = 60;
        Assert.Equal((0, 60), (other.Place.Top, strip.Place.Top));
        Assert.InRange(explorer.Heard().Split(' ').Length, 4, 6);

        other.Height = 0;
        Assert.Equal(0, strip.Place.Top);
    });

    [Fact]
    public void An_Explorer_that_starts_again_is_asked_again() => WithStrip((strip, explorer, form) =>
    {
        explorer.IsThere = false;
        strip.Height = 36;
        Assert.True(strip.Place.IsEmpty);

        for (var i = 0; i < 2; i++)
        {
            explorer.Heard();
            explorer.Start(form);
            Assert.Equal("new where take", explorer.Heard());
            Assert.Equal(36, strip.Place.Height);
        }
    });

    [Fact]
    public void It_passes_on_what_Explorer_wants_to_hear_from_such_a_window() => WithStrip((strip, explorer, form) =>
    {
        UiThread.SendMessage(form.Handle, Win32.WM_ACTIVATE, 1, 0);
        form.Left += 10;
        Assert.Equal("", explorer.Heard());

        strip.Height = 36;
        explorer.Heard();
        UiThread.SendMessage(form.Handle, Win32.WM_ACTIVATE, 1, 0);
        form.Left += 10;
        Assert.Equal("active moved", explorer.Heard());
        form.Region = new Region(new Rectangle(0, 0, 50, 50)); // something was drawn elsewhere, such as a menu
        Assert.Equal("", explorer.Heard());

        var told = 0;
        strip.FullscreenChanged += () => told++;
        explorer.Tell(ABN_FULLSCREENAPP);
        Assert.Equal(1, told);
    });

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Nothing_stays_behind_when_it_goes(bool windowFirst) => WithStrip((strip, explorer, form) =>
    {
        strip.Height = 36;
        explorer.Heard();
        foreach (var thing in windowFirst ? (IDisposable[])[form, strip] : [strip, form]) thing.Dispose();
        Assert.Equal("remove", explorer.Heard());
    });

    private static void WithStrip(Action<ReservedStrip, Explorer, Form> test) => UiThread.RunUnseen(() =>
    {
        var explorer = new Explorer();
        using var form = new Form();
        using var strip = new ReservedStrip(form, explorer.Answer);
        test(strip, explorer, form);
    });

    /// <summary>
    /// Hands out strips at the upper edge as Explorer does, without moving anybody's windows: each one goes below the taskbar and
    /// below those that are further up, and whoever else has one is told about every change.
    /// </summary>
    private sealed class Explorer
    {
        private readonly List<(IntPtr Window, int News, Rectangle Strip)> _strips = [];
        private readonly List<string> _heard = [];
        private int _taskbar;

        public int Width { get; } = SystemInformation.PrimaryMonitorSize.Width;
        public bool IsThere { get; set; } = true;
        public event Action? Changed;

        /// <summary>How high it is, if it is at the top.</summary>
        public int Taskbar
        {
            get => _taskbar;
            set
            {
                _taskbar = value;
                Tell(ABN_POSCHANGED);
            }
        }

        /// <summary>What it was asked for since the last time.</summary>
        public string Heard()
        {
            var heard = string.Join(' ', _heard);
            _heard.Clear();
            return heard;
        }

        public nuint Answer(uint message, ref AppBar about)
        {
            _heard.Add(message switch
            {
                ABM_NEW => "new", ABM_REMOVE => "remove", ABM_QUERYPOS => "where", ABM_SETPOS => "take", ABM_ACTIVATE => "active", ABM_WINDOWPOSCHANGED => "moved",
                _ => throw new ArgumentException($"What is {message}?"),
            });
            Assert.Equal((48, ABE_TOP), (about.Size, about.Edge));
            Assert.NotEqual(IntPtr.Zero, about.Window);
            if (!IsThere) return 0;

            var window = about.Window;
            var at = _strips.FindIndex(s => s.Window == window);
            if (message == ABM_NEW)
            {
                if (at >= 0) return 0;
                _strips.Add((window, about.News, default));
                return 1;
            }

            Assert.True(at >= 0, "It does not know this window.");
            if (message == ABM_REMOVE)
            {
                _strips.RemoveAt(at);
                Changed?.Invoke();
                Tell(ABN_POSCHANGED);
            }
            else if (message is ABM_QUERYPOS or ABM_SETPOS)
            {
                about.Strip.Top = Math.Max(about.Strip.Top, Taskbar);
                foreach (var (_, _, strip) in _strips.Where(s => s.Window != window && s.Strip.Height > 0 && s.Strip.Top <= _strips[at].Strip.Top).ToList())
                    about.Strip.Top = Math.Max(about.Strip.Top, strip.Bottom);
                var taken = Rectangle.FromLTRB(about.Strip.Left, about.Strip.Top, about.Strip.Right, about.Strip.Bottom);
                if (message == ABM_QUERYPOS || taken == _strips[at].Strip) return 1;
                _strips[at] = _strips[at] with { Strip = taken };
                Changed?.Invoke();
                Tell(ABN_POSCHANGED, except: window);
            }

            return 1;
        }

        public void Tell(int news, IntPtr except = 0)
        {
            foreach (var (window, message, _) in _strips.Where(s => s.Window != except).ToList()) UiThread.SendMessage(window, message, news, 0);
        }

        public void Start(Form form)
        {
            _strips.Clear();
            IsThere = true;
            UiThread.SendMessage(form.Handle, Win32.RegisterWindowMessage("TaskbarCreated"), 0, 0);
        }
    }
}
