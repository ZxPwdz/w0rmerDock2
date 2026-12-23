using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>
/// WebView2 keeps an invisible window of its own (opacity 0) over the whole page area, even when it draws into ours.
/// Behind an ordinary window nobody would notice. The dock lives at the bottom of the stack, so that window ends up on
/// top of it and swallows every click and drop meant for the dock, and for the desktop around it. This finds the window
/// as soon as it appears and makes it let everything through.
/// </summary>
internal sealed class EngineWindow : IDisposable
{
    private readonly Win32.WinEventProc _callback; // kept alive for as long as the hook is
    private IntPtr _hook;
    private uint _process;

    public EngineWindow() => _callback = OnShown;

    public void Watch(uint browserProcess)
    {
        Stop();
        _process = browserProcess;
        _hook = Win32.SetWinEventHook(Win32.EVENT_OBJECT_SHOW, Win32.EVENT_OBJECT_SHOW, IntPtr.Zero, _callback,
            browserProcess, 0, Win32.WINEVENT_OUTOFCONTEXT);
        LookAgain();
    }

    /// <summary>For the moments when it matters most. Costs next to nothing.</summary>
    public void LookAgain()
    {
        if (_process == 0) return;
        for (var w = Win32.GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = Win32.GetWindow(w, Win32.GW_HWNDNEXT))
        {
            Win32.GetWindowThreadProcessId(w, out var process);
            if (process == _process) LetEverythingThrough(w);
        }
    }

    private void OnShown(IntPtr hook, uint eventType, IntPtr hwnd, int objectId, int childId, uint thread, uint time)
    {
        if (objectId == 0) LetEverythingThrough(hwnd); // 0: the window itself, not something inside it
    }

    private static void LetEverythingThrough(IntPtr window)
    {
        // Its menus and tooltips are visible, so only the one with opacity 0 is meant.
        var isIt = Win32.GetLayeredWindowAttributes(window, out _, out var opacity, out var used)
                   && (used & Win32.LWA_ALPHA) != 0 && opacity == 0;
        if (!isIt) return;
        var style = Win32.GetWindowLongPtr(window, Win32.GWL_EXSTYLE).ToInt64();
        if ((style & Win32.WS_EX_TRANSPARENT) == 0)
            Win32.SetWindowLongPtr(window, Win32.GWL_EXSTYLE, new IntPtr(style | Win32.WS_EX_TRANSPARENT));
    }

    private void Stop()
    {
        if (_hook != IntPtr.Zero) Win32.UnhookWinEvent(_hook);
        _hook = IntPtr.Zero;
    }

    public void Dispose() => Stop();
}
