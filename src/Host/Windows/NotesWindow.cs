using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>Where the notes window was, and how.</summary>
public sealed record WindowPlace(int X, int Y, int Width, int Height, bool Maximized, bool OnTop);

/// <summary>
/// The notes. The page draws the title bar itself, with the tabs in it. Moving, sizing, snapping and the shadow are still
/// Windows' own.
/// </summary>
public sealed class NotesWindow : PageWindow
{
    private readonly System.Windows.Forms.Timer _patience = new();
    private bool _asked;
    private bool _shuttingDown;
    private bool _mayClose;

    public NotesWindow(Icon? icon) : base("Notes", icon, new Size(520, 380)) => _patience.Tick += (_, _) => LosePatience();

    /// <summary>
    /// Somebody wants to close it, but the page gets to save first. It answers with "Saved" or "Stay". As long as nobody
    /// listens there is nothing to save, and the window just closes.
    /// </summary>
    public event Action? Leaving;

    /// <summary>
    /// How many milliseconds the page has for its answer: while the window can still be seen, then without it, and when
    /// Windows shuts down, which gives a program about five seconds.
    /// </summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    internal (int Shown, int Hidden, int ShuttingDown) Patience { get; init; } = (1500, 15_000, 4000);

    /// <summary>Maximised, pinned, or neither any more.</summary>
    public event Action? StateChanged;

    public override async Task InitializeAsync(CoreWebView2Environment environment)
    {
        await base.InitializeAsync(environment);
        Page.Settings.IsNonClientRegionSupportEnabled = true; // lets the page say which part of it is the title bar
    }

    // ---- its place -----------------------------------------------------------------------------------------------

    public WindowPlace Place
    {
        get
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            return new WindowPlace(r.X, r.Y, r.Width, r.Height, WindowState == FormWindowState.Maximized, TopMost);
        }
    }

    /// <summary>Goes where it was the last time or, the first time, right above the dock.</summary>
    public void PutBack(WindowPlace? last, Rectangle dock)
    {
        if (last is null)
        {
            var room = RoomBeside(dock);
            var scale = DeviceDpi / 96.0;
            var size = new Size(Math.Min((int)(920 * scale), room.Width - 40), Math.Clamp((int)(660 * scale), MinimumSize.Height, Math.Max(MinimumSize.Height, room.Height - 40)));
            var low = dock.Top >= room.Bottom;
            Bounds = new Rectangle(room.Left + (room.Width - size.Width) / 2, low ? Math.Max(room.Top, room.Bottom - size.Height - 20) : room.Top + 20, size.Width, size.Height);
            return;
        }

        // The screen it was on may be gone, or smaller by now.
        var bounds = new Rectangle(last.X, last.Y, Math.Max(MinimumSize.Width, last.Width), Math.Max(MinimumSize.Height, last.Height));
        var free = Screen.FromRectangle(bounds).WorkingArea;
        bounds.Size = new Size(Math.Min(bounds.Width, free.Width), Math.Min(bounds.Height, free.Height));
        bounds.X = Math.Clamp(bounds.X, free.Left - bounds.Width / 2, free.Right - bounds.Width / 2);
        bounds.Y = Math.Clamp(bounds.Y, free.Top, free.Bottom - bounds.Height / 2);
        Bounds = bounds;
        TopMost = last.OnTop;
        if (last.Maximized) WindowState = FormWindowState.Maximized;
    }

    public void Pin(bool on)
    {
        TopMost = on;
        StateChanged?.Invoke();
    }

    public void ToggleMaximized() => WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;

    /// <summary>The page covers the upper edge, so it says when somebody drags that.</summary>
    public void SizeFromTop()
    {
        if (WindowState != FormWindowState.Normal) return;
        Win32.ReleaseCapture();
        Win32.PostMessage(Handle, Win32.WM_NCLBUTTONDOWN, Win32.HTTOP, (MousePosition.Y << 16) | (MousePosition.X & 0xFFFF));
    }

    protected override void OnSizeChanged(EventArgs e)
    {
        base.OnSizeChanged(e);
        StateChanged?.Invoke();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg != Win32.WM_NCCALCSIZE || m.WParam == IntPtr.Zero)
        {
            base.WndProc(ref m);
            return;
        }

        // The borders at the sides and below stay, and with them everything that hangs on them. The title bar goes to the page.
        const int top = 4; // the first thing in there is a rectangle: left, top, right, bottom
        var edge = Marshal.ReadInt32(m.LParam, top);
        base.WndProc(ref m);
        Marshal.WriteInt32(m.LParam, top, Win32.IsZoomed(Handle) ? edge + BorderWhenMaximized : edge);
        m.Result = IntPtr.Zero;
    }

    /// <summary>A maximised window reaches this far past the edge of the screen.</summary>
    private int BorderWhenMaximized =>
        Win32.GetSystemMetricsForDpi(Win32.SM_CYSIZEFRAME, (uint)DeviceDpi) + Win32.GetSystemMetricsForDpi(Win32.SM_CXPADDEDBORDER, (uint)DeviceDpi);

    // ---- closing -------------------------------------------------------------------------------------------------

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!_mayClose && Leaving is not null)
        {
            if (e.CloseReason == CloseReason.WindowsShutDown)
            {
                WaitForThePage();
            }
            else
            {
                e.Cancel = true;
                if (!_asked) Ask();
            }
        }

        base.OnFormClosing(e);
    }

    private void Ask()
    {
        _asked = true;
        _patience.Interval = Patience.Shown;
        _patience.Start();
        Leaving!();
    }

    /// <summary>
    /// The page may be waiting for a drive that has to wake up. The window is not in anybody's way meanwhile, and closes for
    /// good once there is no more hope for an answer.
    /// </summary>
    private void LosePatience()
    {
        if (!Visible)
        {
            CloseNow();
            return;
        }

        Hide();
        _patience.Interval = Patience.Hidden;
    }

    /// <summary>
    /// The web engine is still there while Windows asks whether it may shut down, but no longer when it does. What the page
    /// has not saved until then is lost, so Windows gets its answer a little later. It always is that nothing stands in the way.
    /// </summary>
    private void WaitForThePage()
    {
        var (end, wasClosing) = (Environment.TickCount64 + Patience.ShuttingDown, _asked);
        _patience.Stop();
        _asked = _shuttingDown = true;
        Leaving!();
        while (_asked && Environment.TickCount64 < end)
        {
            Application.DoEvents(); // the page's calls and its answer are messages
            Thread.Sleep(5);
        }

        _asked = _shuttingDown = false;
        if (wasClosing && !Visible) BeginInvoke(CloseNow); // in case Windows does not shut down after all
    }

    /// <summary>The page has saved everything.</summary>
    public void Saved()
    {
        if (!_asked) return; // somebody wanted the window back in the meantime
        _asked = false;
        if (!_shuttingDown) CloseNow();
    }

    /// <summary>It does not close after all: the page could not save, and what was written would be lost.</summary>
    public void Stay()
    {
        _asked = false;
        _patience.Stop();
        if (!Visible) Show();
    }

    /// <summary>Whoever asks for the notes while they are closing wants to go on writing.</summary>
    public override void ComeForward()
    {
        Stay();
        base.ComeForward();
    }

    public void CloseNow()
    {
        _patience.Stop();
        _mayClose = true;
        if (!IsDisposed) Close();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _patience.Dispose();
        base.Dispose(disposing);
    }
}
