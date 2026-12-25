using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

/// <summary>Where the notes window opens, and that it never closes before the page has saved. There is no page in it here.</summary>
public sealed class NotesWindowTests
{
    private const int WM_CLOSE = 0x0010, WM_QUERYENDSESSION = 0x0011, WM_ENDSESSION = 0x0016;

    private static Rectangle Free => Screen.PrimaryScreen!.WorkingArea;

    // ---- its place -----------------------------------------------------------------------------------------------

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public void It_opens_again_as_it_was_closed(bool maximized, bool onTop) => UiThread.RunUnseen(() =>
    {
        var last = new WindowPlace(Free.X + 120, Free.Y + 80, 700, 500, maximized, onTop);
        using var window = new NotesWindow(null);
        window.PutBack(last, Rectangle.Empty);
        Assert.Equal(last, window.Place);
        window.Show();
        Assert.Equal(last, window.Place);
        Assert.Equal((maximized ? FormWindowState.Maximized : FormWindowState.Normal, onTop), (window.WindowState, window.TopMost));

        if (maximized) return;
        window.WindowState = FormWindowState.Minimized; // and closed from the taskbar
        Assert.Equal(last, window.Place);
    });

    [Theory]
    [InlineData(9000, 200)] // on a screen to the right that is gone
    [InlineData(-9000, 200)]
    [InlineData(200, 9000)]
    [InlineData(200, -9000)]
    public void It_never_opens_where_nobody_can_see_it(int x, int y) => UiThread.RunUnseen(() =>
    {
        using var window = new NotesWindow(null);
        window.PutBack(new WindowPlace(x, y, 700, 500, false, false), Rectangle.Empty);
        Assert.Equal(new Size(700, 500), window.Size);
        var free = Screen.FromControl(window).WorkingArea;
        Assert.InRange(window.Top, free.Top, free.Bottom - window.Height / 2); // its title bar can be reached
        Assert.True(Rectangle.Intersect(free, window.Bounds).Width >= window.Width / 2 - 1, $"{window.Bounds} on {free}");
    });

    [Fact]
    public void It_fits_on_a_screen_that_is_smaller_now() => UiThread.RunUnseen(() =>
    {
        using var window = new NotesWindow(null);
        window.PutBack(new WindowPlace(Free.X, Free.Y, 9000, 7000, false, false), Rectangle.Empty);
        Assert.Equal(Free, window.Bounds);

        window.PutBack(new WindowPlace(Free.X, Free.Y, 1, 1, false, false), Rectangle.Empty);
        Assert.Equal(window.MinimumSize, window.Size);
    });

    [Fact]
    public void The_first_time_it_opens_beside_the_dock() => UiThread.RunUnseen(() =>
    {
        using var window = new NotesWindow(null);
        var low = new Rectangle(Free.X + 300, Free.Bottom - 100, 800, 60);
        window.PutBack(null, low);
        Assert.True(Free.Contains(window.Bounds) && window.Bottom <= low.Top, $"{window.Bounds}");

        var high = low with { Y = Free.Y + 40 };
        window.PutBack(null, high);
        Assert.True(Free.Contains(window.Bounds) && window.Top >= high.Bottom, $"{window.Bounds}");
    });

    // ---- closing -------------------------------------------------------------------------------------------------

    [Fact]
    public void The_page_saves_before_the_window_closes() => UiThread.RunUnseen(() =>
    {
        using var notes = new Notes();
        notes.Window.Close();
        notes.Window.Close(); // somebody is impatient
        Assert.Equal((1, false, true), (notes.Asked, notes.Closed, notes.Window.Visible));
        notes.Window.Saved();
        Assert.True(notes.Closed);
    });

    [Fact]
    public void End_task_waits_for_the_page_too() => UiThread.RunUnseen(() =>
    {
        using var notes = new Notes();
        UiThread.SendMessage(notes.Window.Handle, WM_CLOSE, 0, 0);
        Assert.Equal((1, false), (notes.Asked, notes.Closed));
        notes.Window.Saved();
        Assert.True(notes.Closed);
    });

    [Fact]
    public void A_slow_page_gets_its_time_but_the_window_is_out_of_the_way() => UiThread.RunUnseen(async () =>
    {
        using var notes = new Notes((30, 60_000, 0));
        notes.Window.Close();
        await notes.Becomes(() => !notes.Window.Visible);
        await Task.Delay(200);
        Assert.False(notes.Closed);
        notes.Window.Saved();
        Assert.True(notes.Closed);
    });

    [Fact]
    public void A_page_that_never_answers_does_not_keep_the_window_for_ever() => UiThread.RunUnseen(async () =>
    {
        using var notes = new Notes((30, 200, 0));
        var hidden = false;
        notes.Window.VisibleChanged += (_, _) => hidden = !notes.Closed;
        notes.Window.Close();
        await notes.Becomes(() => notes.Closed);
        Assert.True(hidden);
    });

    [Fact]
    public void It_comes_back_if_something_could_not_be_saved() => UiThread.RunUnseen(async () =>
    {
        using var notes = new Notes((30, 200, 0));
        var hidden = false;
        notes.Window.VisibleChanged += (_, _) =>
        {
            if (notes.Window.Visible) return;
            hidden = true;
            notes.Window.BeginInvoke(notes.Window.Stay);
        };
        notes.Window.Close();
        await notes.Becomes(() => hidden && notes.Window.Visible);
        await Task.Delay(500);
        Assert.Equal((false, true), (notes.Closed, notes.Window.Visible));
    });

    [Fact]
    public void Whoever_opens_the_notes_while_they_close_can_go_on() => UiThread.RunUnseen(async () =>
    {
        using var notes = new Notes((30, 60_000, 0));
        notes.Window.Close();
        await notes.Becomes(() => !notes.Window.Visible);
        notes.Window.ComeForward();
        notes.Window.Saved(); // the answer to the question from before
        Assert.Equal((false, true), (notes.Closed, notes.Window.Visible));

        notes.Window.Close();
        Assert.Equal((2, false), (notes.Asked, notes.Closed));
        notes.Window.Saved();
        Assert.True(notes.Closed);
    });

    [Fact]
    public void Without_anything_to_save_it_closes_at_once() => UiThread.RunUnseen(() =>
    {
        using var window = new NotesWindow(null);
        var closed = false;
        window.FormClosed += (_, _) => closed = true;
        window.Show();
        window.Close();
        Assert.True(closed);
    });

    [Fact]
    public void Windows_waits_for_the_page_before_it_shuts_down() => UiThread.RunUnseen(() =>
    {
        using var notes = new Notes((1500, 15_000, 30_000));
        var saved = false;
        notes.Window.Leaving += async () =>
        {
            await Task.Run(() => Thread.Sleep(200)); // writes to the disk
            saved = true;
            notes.Window.Saved();
        };

        Assert.Equal(1, (int)UiThread.SendMessage(notes.Window.Handle, WM_QUERYENDSESSION, 0, 0));
        Assert.Equal((true, false), (saved, notes.Closed));
        UiThread.SendMessage(notes.Window.Handle, WM_ENDSESSION, 1, 0);
        Assert.True(notes.Closed);
    });

    [Theory]
    [InlineData(false)]
    [InlineData(true)] // it was closing already, and out of sight
    public void Windows_never_waits_for_long_and_the_window_is_still_good_if_it_does_not_shut_down(bool closing) => UiThread.RunUnseen(async () =>
    {
        using var notes = new Notes((30, 60_000, 300));
        if (closing) notes.Window.Close();
        if (closing) await notes.Becomes(() => !notes.Window.Visible);
        var before = Environment.TickCount64;

        Assert.Equal(1, (int)UiThread.SendMessage(notes.Window.Handle, WM_QUERYENDSESSION, 0, 0));
        Assert.InRange(Environment.TickCount64 - before, 250, 3000);
        UiThread.SendMessage(notes.Window.Handle, WM_ENDSESSION, 0, 0); // another program was against it

        if (!closing)
        {
            Assert.False(notes.Closed);
            notes.Window.Close();
            notes.Window.Saved();
        }

        await notes.Becomes(() => notes.Closed);
    });

    /// <summary>The window, with somebody in it who has something to save.</summary>
    private sealed class Notes : IDisposable
    {
        public Notes((int, int, int)? patience = null)
        {
            Window = patience is { } p ? new NotesWindow(null) { Patience = p } : new NotesWindow(null);
            Window.Leaving += () => Asked++;
            Window.FormClosed += (_, _) => Closed = true;
            Window.Show();
        }

        public NotesWindow Window { get; }
        public int Asked { get; private set; }
        public bool Closed { get; private set; }

        public async Task Becomes(Func<bool> so)
        {
            for (var i = 0; i < 200 && !so(); i++) await Task.Delay(20);
            Assert.True(so());
        }

        public void Dispose() => Window.Dispose();
    }
}
