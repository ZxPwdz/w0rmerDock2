using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>
/// Keeps the dock visible after "Show desktop" (Win+D).
///
/// Win+D lifts the desktop itself in front of ordinary windows, which would bury a dock that lives at the bottom of
/// the stack. When the desktop is found above the dock, the dock moves in front until a normal window comes back.
/// </summary>
internal sealed class ShowDesktopWatcher : IDisposable
{
    // Explorer rearranges windows a moment after the foreground changes, so look more than once.
    private static readonly int[] CheckDelays = [30, 150, 400];

    private readonly Form _dock;
    private readonly Action _changed;
    private readonly Win32.WinEventProc _callback; // kept alive for as long as the hook is
    private IntPtr _hook;

    public ShowDesktopWatcher(Form dock, Action changed)
    {
        _dock = dock;
        _changed = changed;
        _callback = OnForegroundChanged;
    }

    public bool DesktopIsShown { get; private set; }

    public void Start()
    {
        if (_hook != IntPtr.Zero) return;
        _hook = Win32.SetWinEventHook(Win32.EVENT_SYSTEM_FOREGROUND, Win32.EVENT_SYSTEM_FOREGROUND,
            IntPtr.Zero, _callback, 0, 0, Win32.WINEVENT_OUTOFCONTEXT);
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
        // Once lifted, the dock is above the desktop by definition, so look at what is in front instead.
        var shown = DesktopIsShown ? IsDesktop(Win32.GetForegroundWindow()) : DesktopIsAboveDock();
        if (shown == DesktopIsShown) return;
        DesktopIsShown = shown;
        _changed();
    }

    private bool DesktopIsAboveDock()
    {
        for (var above = Win32.GetWindow(_dock.Handle, Win32.GW_HWNDPREV);
             above != IntPtr.Zero;
             above = Win32.GetWindow(above, Win32.GW_HWNDPREV))
        {
            if (Win32.IsWindowVisible(above) && HostsDesktopIcons(above)) return true;
        }

        return false;
    }

    private static bool IsDesktop(IntPtr hwnd) => Win32.ClassNameOf(hwnd) is "Progman" or "WorkerW";

    private static bool HostsDesktopIcons(IntPtr hwnd) =>
        IsDesktop(hwnd) && Win32.FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero;

    public void Dispose()
    {
        if (_hook != IntPtr.Zero) Win32.UnhookWinEvent(_hook);
        _hook = IntPtr.Zero;
    }
}
