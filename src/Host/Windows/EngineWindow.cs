using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>
/// WebView2 keeps an invisible window of its own (opacity 0) over the whole page area, even when it draws into ours.
/// For a dock it needs looking after, which this does from the moment it appears:
///   - Behind an ordinary window nobody would notice it. The dock lives at the bottom of the stack, so it ends up on top
///     and swallows every click and drop meant for the dock, and for the desktop around it. It has to let them through.
///   - The page stops drawing while it is minimised, and tools that clear the desktop minimise every window they find.
/// </summary>
internal sealed class EngineWindow : IDisposable
{
    private readonly Win32.WinEventProc _callback; // kept alive for as long as the hooks are
    private readonly List<IntPtr> _hooks = [];
    private readonly System.Windows.Forms.Timer _soon = new() { Interval = 50 };
    private uint _process;

    public EngineWindow()
    {
        _callback = OnEvent;
        _soon.Tick += (_, _) => { _soon.Stop(); LookAgain(); };
    }

    public void Watch(uint browserProcess)
    {
        StopListening();
        _process = browserProcess;
        Listen(Win32.EVENT_OBJECT_SHOW);
        Listen(Win32.EVENT_SYSTEM_MINIMIZESTART);
        LookAgain();
    }

    /// <summary>For the moments when it matters most. Costs next to nothing.</summary>
    public void LookAgain()
    {
        if (_process == 0) return;
        for (var w = Win32.GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = Win32.GetWindow(w, Win32.GW_HWNDNEXT))
        {
            Win32.GetWindowThreadProcessId(w, out var process);
            if (process == _process) LookAfter(w);
        }
    }

    private void Listen(uint what) => _hooks.Add(Win32.SetWinEventHook(what, what, IntPtr.Zero, _callback, _process, 0, Win32.WINEVENT_OUTOFCONTEXT));

    private void OnEvent(IntPtr hook, uint what, IntPtr hwnd, int objectId, int childId, uint thread, uint time)
    {
        if (what == Win32.EVENT_SYSTEM_MINIMIZESTART) _soon.Start(); // it has only just begun
        else if (objectId == 0) LookAfter(hwnd); // 0: the window itself, not something inside it
    }

    private static void LookAfter(IntPtr window)
    {
        // Its menus and tooltips are visible, so only the one with opacity 0 is meant.
        var isIt = Win32.GetLayeredWindowAttributes(window, out _, out var opacity, out var used)
                   && (used & Win32.LWA_ALPHA) != 0 && opacity == 0;
        if (!isIt) return;
        var style = Win32.GetWindowLongPtr(window, Win32.GWL_EXSTYLE).ToInt64();
        if ((style & Win32.WS_EX_TRANSPARENT) == 0)
            Win32.SetWindowLongPtr(window, Win32.GWL_EXSTYLE, new IntPtr(style | Win32.WS_EX_TRANSPARENT));
        if (Win32.IsIconic(window)) Win32.ShowWindow(window, Win32.SW_SHOWNOACTIVATE);
    }

    private void StopListening()
    {
        _hooks.ForEach(hook => Win32.UnhookWinEvent(hook));
        _hooks.Clear();
    }

    public void Dispose()
    {
        StopListening();
        _soon.Dispose();
    }
}
