using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Native;

namespace W0rmerDock.Windows;

public enum DockLayer
{
    /// <summary>Sits on the desktop, behind every other window, like the original w0rmerDock.</summary>
    Desktop,

    /// <summary>Stays in front of other windows.</summary>
    Top,
}

/// <summary>
/// The see-through window the dock is drawn in.
///
/// The page is composited straight into this window through DirectComposition ("visual hosting"). There are no
/// Chromium child windows on top, so the window gets every mouse message itself and passes it on to the page.
/// Two things follow, and a dock needs both:
///   - whatever the page leaves transparent really is transparent, soft glows included;
///   - the window region decides where the dock exists at all, so clicks anywhere else land on the desktop.
///
/// The region also clips drawing. The page therefore has to report every area it draws in, glow included.
///
/// The panels on the desktop are in a second window like this one, right behind the dock, and the bar at the top of the
/// screen is in a third.
/// </summary>
public sealed class DockWindow : Form
{
    private readonly bool _isDock;
    private readonly List<DockWindow> _all;
    private readonly ShowDesktopWatcher _showDesktop;
    private readonly DismissWatcher _dismiss;
    private readonly EngineWindow _engine;
    private readonly DockWindow? _front;
    private DockWindow? _behind;
    private DirectComposition.IDCompositionDevice? _device;
    private DirectComposition.IDCompositionTarget? _target;
    private DirectComposition.IDCompositionVisual? _visual;
    private CoreWebView2CompositionController? _controller;
    private IntPtr _focusBeforeKeyboard;
    private bool _trackingMouse;
    private bool _keyboard;
    private bool _raised;
    private bool _menu;
    private bool _dragging;
    private bool _stepAside;
    private DockLayer _layer = DockLayer.Desktop;

    /// <param name="dock">For the other two: the dock's. They share with it what keeps an eye on Windows.</param>
    /// <param name="behind">For the panels: their window stays right behind the dock.</param>
    public DockWindow(DockWindow? dock = null, bool behind = false)
    {
        _isDock = dock is null;
        Text = "w0rmerDock";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        AllowDrop = _isDock;
        _all = dock?._all ?? [];
        _all.Add(this);
        _showDesktop = dock?._showDesktop ?? new ShowDesktopWatcher(this, ApplyLayer);
        _engine = dock?._engine ?? new EngineWindow();
        _dismiss = new DismissWatcher(this, byKey => Dismissed?.Invoke(byKey));
        _front = behind ? dock : null;
        if (_front is not null) _front._behind = this;
    }

    /// <summary>JSON sent by the page.</summary>
    public event Action<string>? PageMessage;

    /// <summary>Files, links or shell items being dragged over the dock from another program.</summary>
    public event Action<ExternalDrag>? DragFromOutside;

    /// <summary>While something is open: a click outside this window (false), or Esc or Alt+F4 (true).</summary>
    public event Action<bool>? Dismissed;

    /// <summary>Resolution, scaling, work area or wallpaper changed.</summary>
    public event Action? ScreenChanged;

    /// <summary>A drive was plugged in or taken away.</summary>
    public event Action? DrivesChanged;

    public CoreWebView2? Page => _controller?.CoreWebView2;

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle &= ~Win32.WS_EX_APPWINDOW;
            // NOREDIRECTIONBITMAP has to be there from the start. Without it Windows keeps an opaque
            // surface behind the page, and adding the style to an existing window does nothing.
            cp.ExStyle |= Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE | Win32.WS_EX_NOREDIRECTIONBITMAP;
            return cp;
        }
    }

    public async Task InitializeAsync(CoreWebView2Environment environment)
    {
        SetSolidAreas([]); // nothing on screen until the page says what it drew

        _device = DirectComposition.CreateDevice();
        _device.CreateTargetForHwnd(Handle, true, out _target);
        _device.CreateVisual(out _visual);
        _target.SetRoot(_visual);

        var controller = await environment.CreateCoreWebView2CompositionControllerAsync(Handle);
        if (IsDisposed) // not needed any more already
        {
            controller.Close();
            return;
        }

        _controller = controller;
        _controller.DefaultBackgroundColor = Color.Transparent;
        _controller.RootVisualTarget = _visual;
        _controller.BoundsMode = CoreWebView2BoundsMode.UseRawPixels;
        _controller.ShouldDetectMonitorScaleChanges = false;
        _controller.RasterizationScale = DeviceDpi / 96.0;
        _controller.Bounds = new Rectangle(Point.Empty, ClientSize);
        _controller.IsVisible = true;
        _controller.CursorChanged += (_, _) => Win32.SetCursor(_controller.Cursor);
        _controller.CoreWebView2.WebMessageReceived += (_, e) => PageMessage?.Invoke(e.WebMessageAsJson);
        _device.Commit();
        _engine.Watch(_controller.CoreWebView2.BrowserProcessId);
    }

    public void PostJson(string json) => _controller?.CoreWebView2.PostWebMessageAsJson(json);

    /// <summary>
    /// Limits the window to these rectangles (client pixels). Everywhere else nothing is drawn and the mouse goes
    /// straight through to whatever is behind.
    /// </summary>
    public void SetSolidAreas(IReadOnlyList<Rectangle> areas)
    {
        var region = Win32.CreateRectRgn(0, 0, 0, 0);
        foreach (var area in areas)
        {
            var part = Win32.CreateRectRgn(area.Left, area.Top, area.Right, area.Bottom);
            Win32.CombineRgn(region, region, part, Win32.RGN_OR);
            Win32.DeleteObject(part);
        }

        // Windows takes ownership of the region unless the call fails.
        if (Win32.SetWindowRgn(Handle, region, true) == 0) Win32.DeleteObject(region);
    }

    // ---- stacking ------------------------------------------------------------------------------------------------

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public DockLayer Layer
    {
        get => _layer;
        set { _layer = value; ApplyLayer(); }
    }

    /// <summary>Brings the dock in front while a folder or menu is open.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Raised
    {
        get => _raised;
        set
        {
            if (_raised == value) return;
            _raised = value;
            WatchForDismissal();
            ApplyLayer();
        }
    }

    /// <summary>
    /// For the panels: where a menu is open (client pixels), or null once it is closed. They only come in front if another
    /// window lies over that spot, and then stay there until the menu is closed.
    /// </summary>
    public void SetMenu(Rectangle? at)
    {
        _menu = at is not null;
        WatchForDismissal();
        Raised = at is { } area && (_raised || IsCovered(RectangleToScreen(area)));
    }

    /// <summary>For the panels: one of them is being dragged. Esc puts it back, but without the keyboard the page can't hear it.</summary>
    public void SetDragging(bool on)
    {
        if (_dragging == on) return;
        _dragging = on;
        WatchForDismissal();
    }

    private bool HasSomethingOpen => _raised || _menu || _dragging;

    private void WatchForDismissal()
    {
        // Esc is taken away from all desktops at once, so not for a dock on one that nobody sees.
        _dismiss.Watch(HasSomethingOpen && Win32.IsOnVisibleDesktop());
        // Windows gives the key to one window at a time. If something is open in another one as well, it is that one's turn.
        if (HasSomethingOpen || _all.Find(w => w.HasSomethingOpen) is not { } other) return;
        other._dismiss.Watch(false);
        other.WatchForDismissal();
    }

    /// <summary>Whether some of this part of the screen is hidden behind a window. The desktop itself is none.</summary>
    private bool IsCovered(Rectangle area)
    {
        const int across = 5, down = 7;
        for (var i = 0; i < across * down; i++)
        {
            var seen = Win32.SeenAt(area.Left + (area.Width - 1) * (i % across) / (across - 1), area.Top + (area.Height - 1) * (i / across) / (down - 1));
            if (seen != IntPtr.Zero && seen != Handle && !ShowDesktopWatcher.IsDesktop(seen)) return true;
        }

        return false;
    }

    /// <summary>Lets a fullscreen game or film cover the dock even when it normally stays on top.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool StepAside
    {
        get => _stepAside;
        set { if (_stepAside != value) { _stepAside = value; ApplyLayer(); } }
    }

    private bool BelongsInFront => _raised || (_layer == DockLayer.Top && !_stepAside);

    /// <summary>What to tell SetWindowPos. The panels are on the desktop itself, and the dock is right in front of them.</summary>
    private IntPtr Place
    {
        get
        {
            if (BelongsInFront) return Win32.HWND_TOPMOST;
            var place = _showDesktop.PlaceFor(Handle);
            return _behind is { IsHandleCreated: true, BelongsInFront: false } && place != Win32.HWND_TOPMOST ? Win32.RightInFrontOf(_behind.Handle, Handle) : place;
        }
    }

    /// <summary>Puts both windows where they belong, the one at the back first.</summary>
    private void ApplyLayer()
    {
        if (_front is not null)
        {
            _front.ApplyLayer();
            return;
        }

        if (!IsHandleCreated) return;
        _engine.LookAgain();
        _behind?.GoToPlace();
        GoToPlace();
    }

    private void GoToPlace()
    {
        if (!IsHandleCreated) return;
        var place = Place;
        if (place == Handle) return; // already right there
        Win32.SetWindowPos(Handle, place, 0, 0, 0, 0,
            Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE | Win32.SWP_NOOWNERZORDER);
    }

    // ---- keyboard ------------------------------------------------------------------------------------------------

    /// <summary>
    /// The dock never takes focus on its own. Typing (renaming a folder, searching icons) needs it, so the page asks
    /// for it, and focus goes back to where it was afterwards.
    /// </summary>
    public void SetKeyboard(bool on)
    {
        if (_keyboard == on) return;
        _keyboard = on;

        var style = Win32.GetWindowLongPtr(Handle, Win32.GWL_EXSTYLE).ToInt64();
        style = on ? style & ~Win32.WS_EX_NOACTIVATE : style | (uint)Win32.WS_EX_NOACTIVATE;
        Win32.SetWindowLongPtr(Handle, Win32.GWL_EXSTYLE, new IntPtr(style));

        if (on)
        {
            _focusBeforeKeyboard = Win32.GetForegroundWindow();
            Win32.SetForegroundWindow(Handle);
            _controller?.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
        }
        else
        {
            GiveFocusBack();
        }
    }

    private void GiveFocusBack()
    {
        if (_keyboard || Win32.GetForegroundWindow() != Handle) return;
        var next = _focusBeforeKeyboard;
        _focusBeforeKeyboard = IntPtr.Zero;

        // The window it came from may be gone; then it goes to whatever is on top, or the desktop.
        if (next == Handle || !Win32.IsOrdinaryWindow(next))
        {
            next = Win32.GetTopWindow(IntPtr.Zero);
            while (next != IntPtr.Zero && !Win32.IsOrdinaryWindow(next)) next = Win32.GetWindow(next, Win32.GW_HWNDNEXT);
        }

        Win32.SetForegroundWindow(next != IntPtr.Zero ? next : Win32.GetShellWindow());
    }

    // ---- messages ------------------------------------------------------------------------------------------------

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var on = 1;
        Win32.DwmSetWindowAttribute(Handle, Win32.DWMWA_TRANSITIONS_FORCEDISABLED, ref on, sizeof(int));
        Win32.DwmSetWindowAttribute(Handle, Win32.DWMWA_EXCLUDED_FROM_PEEK, ref on, sizeof(int));
        if (_isDock) _showDesktop.Start();
        ApplyLayer();
    }

    protected override void OnSizeChanged(EventArgs e)
    {
        base.OnSizeChanged(e);
        if (_controller is not null) _controller.Bounds = new Rectangle(Point.Empty, ClientSize);
    }

    protected override void WndProc(ref Message m)
    {
        switch (m.Msg)
        {
            case >= Win32.WM_MOUSEFIRST and <= Win32.WM_MOUSELAST when _controller is not null:
                ForwardMouse(m);
                m.Result = IntPtr.Zero;
                return;

            case Win32.WM_MOUSELEAVE when _controller is not null:
                _trackingMouse = false;
                SendMouseLeave();
                return;

            case Win32.WM_SETCURSOR when _controller is not null && ((long)m.LParam & 0xFFFF) == Win32.HTCLIENT:
                Win32.SetCursor(_controller.Cursor);
                m.Result = 1;
                return;

            case Win32.WM_MOUSEACTIVATE when !_keyboard:
                m.Result = Win32.MA_NOACTIVATE;
                return;

            case Win32.WM_ACTIVATE when !_keyboard && ((long)m.WParam & 0xFFFF) != 0:
                // Windows picked the dock because another of its windows just closed. It has no use for focus.
                BeginInvoke(GiveFocusBack);
                break;

            case Win32.WM_SIZE when m.WParam == Win32.SIZE_MINIMIZED:
                // Only a tool that minimises every window it finds does this. There is no taskbar button to undo it with.
                BeginInvoke(() => Win32.ShowWindow(Handle, Win32.SW_SHOWNOACTIVATE));
                return;

            case Win32.WM_ERASEBKGND:
                m.Result = 1;
                return;

            case Win32.WM_WINDOWPOSCHANGING when Place is var place && place != Win32.HWND_TOPMOST:
                // Whatever tried to move us, keep the dock on the desktop, behind everything else.
                var position = Marshal.PtrToStructure<Win32.WINDOWPOS>(m.LParam);
                position.hwndInsertAfter = place;
                position.flags = place == Handle ? position.flags | Win32.SWP_NOZORDER : position.flags & ~Win32.SWP_NOZORDER;
                Marshal.StructureToPtr(position, m.LParam, false);
                break;

            case Win32.WM_DISPLAYCHANGE:
            case Win32.WM_SETTINGCHANGE:
                BeginInvoke(() => ScreenChanged?.Invoke());
                break;

            case Win32.WM_DEVICECHANGE when m.WParam == Win32.DBT_DEVICEARRIVAL || m.WParam == Win32.DBT_DEVICEREMOVECOMPLETE:
                DrivesChanged?.Invoke();
                break;
        }

        base.WndProc(ref m);
    }

    /// <summary>
    /// Alt+F4 while typing a name, or a tool that closes every window it finds, is not meant to end the dock. It only puts
    /// away what is open. When Windows shuts down, the dock closes like everything else.
    /// </summary>
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason != CloseReason.WindowsShutDown)
        {
            e.Cancel = true;
            Dismissed?.Invoke(true);
        }

        base.OnFormClosing(e);
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        if (_controller is not null) _controller.RasterizationScale = e.DeviceDpiNew / 96.0;
        ScreenChanged?.Invoke();
    }

    private void ForwardMouse(in Message m)
    {
        var keys = unchecked((int)m.WParam.ToInt64());
        var packed = unchecked((int)m.LParam.ToInt64());
        var point = new Point(unchecked((short)packed), unchecked((short)(packed >> 16)));
        uint data = 0;

        switch (m.Msg)
        {
            case Win32.WM_MOUSEWHEEL or Win32.WM_MOUSEHWHEEL:
                point = PointToClient(point); // the only mouse messages in screen coordinates
                data = unchecked((uint)(short)(keys >> 16));
                break;
            case Win32.WM_XBUTTONDOWN or Win32.WM_XBUTTONUP or Win32.WM_XBUTTONDBLCLK:
                data = (uint)(keys >> 16) & 0xFFFF;
                break;
        }

        // Hold the mouse while a button is down, so an icon can be dragged out past the edge of the dock.
        if (m.Msg is Win32.WM_LBUTTONDOWN or Win32.WM_RBUTTONDOWN or Win32.WM_MBUTTONDOWN) Win32.SetCapture(Handle);

        if (!_trackingMouse)
        {
            var track = new Win32.TRACKMOUSEEVENT
            {
                cbSize = (uint)Marshal.SizeOf<Win32.TRACKMOUSEEVENT>(),
                dwFlags = Win32.TME_LEAVE,
                hwndTrack = Handle,
            };
            _trackingMouse = Win32.TrackMouseEvent(ref track);
        }

        _controller!.SendMouseInput(
            (CoreWebView2MouseEventKind)m.Msg, (CoreWebView2MouseEventVirtualKeys)(keys & 0xFFFF), data, point);

        if (m.Msg is Win32.WM_LBUTTONUP or Win32.WM_RBUTTONUP or Win32.WM_MBUTTONUP && (keys & Win32.MK_ANYBUTTON) == 0)
        {
            Win32.ReleaseCapture();
            // Released outside: Windows sends no "leave" for a window the mouse has already left.
            if (Win32.WindowFromPoint(new Win32.POINT(MousePosition.X, MousePosition.Y)) != Handle)
            {
                _trackingMouse = false;
                SendMouseLeave();
            }
        }
    }

    private void SendMouseLeave() => _controller?.SendMouseInput(
        CoreWebView2MouseEventKind.Leave, CoreWebView2MouseEventVirtualKeys.None, 0, Point.Empty);

    // ---- dropping things in --------------------------------------------------------------------------------------

    protected override void OnDragEnter(DragEventArgs e) => ReportDrag(DragPhase.Enter, e);

    protected override void OnDragOver(DragEventArgs e) => ReportDrag(DragPhase.Over, e);

    protected override void OnDragDrop(DragEventArgs e) => ReportDrag(DragPhase.Drop, e);

    protected override void OnDragLeave(EventArgs e) =>
        DragFromOutside?.Invoke(new ExternalDrag(DragPhase.Leave, Point.Empty, []));

    private void ReportDrag(DragPhase phase, DragEventArgs e)
    {
        var acceptable = DropReader.CanRead(e.Data);
        e.Effect = !acceptable ? DragDropEffects.None
            : e.AllowedEffect.HasFlag(DragDropEffects.Link) ? DragDropEffects.Link
            : DragDropEffects.Copy;
        if (!acceptable) return;

        // Reading the data can be slow, so only do it when it is actually dropped.
        var items = phase == DragPhase.Drop ? DropReader.Read(e.Data!) : [];
        DragFromOutside?.Invoke(new ExternalDrag(phase, PointToClient(new Point(e.X, e.Y)), items));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _dismiss.Dispose();
            _all.Remove(this);
            if (_front is not null) _front._behind = null;
            if (_isDock)
            {
                _showDesktop.Dispose();
                _engine.Dispose();
            }

            _controller?.Close();
            _controller = null;
        }

        base.Dispose(disposing);
    }
}
