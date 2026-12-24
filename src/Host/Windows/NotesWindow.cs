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
    private readonly System.Windows.Forms.Timer _patience = new() { Interval = 1500 };
    private bool _mayClose;

    public NotesWindow(Icon? icon) : base("Notes", icon, new Size(520, 380)) =>
        _patience.Tick += (_, _) => CloseNow(); // the page does not answer

    /// <summary>Somebody wants to close it. The page gets to save first, and then "CloseNow" is up to it.</summary>
    public event Action? Leaving;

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
        if (!_mayClose && e.CloseReason == CloseReason.UserClosing && Leaving is not null)
        {
            e.Cancel = true;
            _patience.Start();
            Leaving();
        }

        base.OnFormClosing(e);
    }

    /// <summary>The page could not save, and closing would lose what was written.</summary>
    public void Stay() => _patience.Stop();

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
