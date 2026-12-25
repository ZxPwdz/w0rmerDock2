using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>
/// Keeps the dock, and the panels behind it, on the desktop during "Show desktop" (Win+D).
///
/// Win+D lifts the desktop itself in front of all ordinary windows, which would bury a dock that lives at the bottom of
/// the stack. A hidden marker window stays down there: whenever the desktop is above the marker, it has been lifted,
/// and the dock has to go up with it until it sinks again.
/// </summary>
internal sealed class ShowDesktopWatcher : IDisposable
{
    // Explorer rearranges windows a moment after the foreground changes, so look more than once.
    private static readonly int[] CheckDelays = [30, 150, 400];

    // Windows can also come and go without the foreground changing at all.
    private const int EverySoOften = 1000, WhileLifted = 250;

    private readonly Form _dock;
    private readonly Action _changed;
    private readonly NativeWindow _marker = new();
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = EverySoOften };
    private readonly Win32.WinEventProc _callback; // kept alive for as long as the hook is
    private IntPtr _hook;
    private IntPtr _lifted;
    private bool _inUse;

    public ShowDesktopWatcher(Form dock, Action changed)
    {
        _dock = dock;
        _changed = changed;
        _callback = OnForegroundChanged;
        _timer.Tick += (_, _) => Check();
    }

    /// <summary>What to tell SetWindowPos so that a window looks like part of the desktop.</summary>
    public IntPtr PlaceFor(IntPtr window) =>
        _lifted == IntPtr.Zero ? Win32.HWND_BOTTOM
        : _inUse ? Win32.HWND_TOPMOST // a click on the lifted desktop brings it to the front, so go further than that
        : Win32.RightInFrontOf(_lifted, window);

    public void Start()
    {
        if (_hook != IntPtr.Zero) return;
        _marker.CreateHandle(new CreateParams { ExStyle = Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE });
        Win32.SetWindowPos(_marker.Handle, Win32.HWND_BOTTOM, 0, 0, 0, 0,
            Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE);
        _hook = Win32.SetWinEventHook(Win32.EVENT_SYSTEM_FOREGROUND, Win32.EVENT_SYSTEM_FOREGROUND,
            IntPtr.Zero, _callback, 0, 0, Win32.WINEVENT_OUTOFCONTEXT);
        _timer.Start();
    }

    private async void OnForegroundChanged(
        IntPtr hook, uint eventType, IntPtr hwnd, int objectId, int childId, uint thread, uint time)
    {
        foreach (var delay in CheckDelays)
        {
            await Task.Delay(delay);
            if (_dock.IsDisposed || !_dock.IsHandleCreated) return;
            Check();
        }
    }

    private void Check()
    {
        var lifted = LiftedDesktop();
        var inUse = lifted != IntPtr.Zero && IsDesktop(Win32.GetForegroundWindow());
        if (lifted == _lifted && inUse == _inUse) return;
        (_lifted, _inUse) = (lifted, inUse);
        _timer.Interval = lifted == IntPtr.Zero ? EverySoOften : WhileLifted;
        _changed();
    }

    private IntPtr LiftedDesktop()
    {
        for (var above = Win32.GetWindow(_marker.Handle, Win32.GW_HWNDPREV);
             above != IntPtr.Zero;
             above = Win32.GetWindow(above, Win32.GW_HWNDPREV))
        {
            if (Win32.IsWindowVisible(above) && HostsDesktopIcons(above)) return above;
        }

        return IntPtr.Zero;
    }

    public static bool IsDesktop(IntPtr hwnd) => Win32.ClassNameOf(hwnd) is "Progman" or "WorkerW";

    private static bool HostsDesktopIcons(IntPtr hwnd) =>
        IsDesktop(hwnd) && Win32.FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero;

    public void Dispose()
    {
        if (_hook != IntPtr.Zero) Win32.UnhookWinEvent(_hook);
        _hook = IntPtr.Zero;
        _timer.Dispose();
        _marker.DestroyHandle();
    }
}
