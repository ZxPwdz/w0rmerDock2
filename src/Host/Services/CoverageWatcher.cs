using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <summary>
/// Notices when nobody can see the dock, so effects can stop: another window lies over it, a game fills the screen,
/// or the PC is locked. Looks once a second, which costs next to nothing.
/// </summary>
public sealed class CoverageWatcher : IDisposable
{
    private readonly Form _dock;
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 1000 };
    private bool _locked;

    public CoverageWatcher(Form dock)
    {
        _dock = dock;
        _timer.Tick += (_, _) => Look();
        _timer.Start();
        Microsoft.Win32.SystemEvents.SessionSwitch += OnSessionSwitch;
    }

    /// <summary>Where the bar is, in screen pixels.</summary>
    public Rectangle Bar { get; set; }

    public bool Hidden { get; private set; }

    /// <summary>A game or film fills the screen, so even an always-on-top dock should get out of the way.</summary>
    public bool Fullscreen { get; private set; }

    public event Action? Changed;

    private void OnSessionSwitch(object sender, Microsoft.Win32.SessionSwitchEventArgs e)
    {
        if (e.Reason is not (Microsoft.Win32.SessionSwitchReason.SessionLock or Microsoft.Win32.SessionSwitchReason.SessionUnlock)) return;
        _locked = e.Reason == Microsoft.Win32.SessionSwitchReason.SessionLock;
        if (_dock.IsHandleCreated) _dock.BeginInvoke(Look);
    }

    public void Look()
    {
        if (!_dock.IsHandleCreated) return;
        var fullscreen = IsFullscreen(Win32.GetForegroundWindow());
        var hidden = _locked || (!Bar.IsEmpty && !SomePartShows());
        if (hidden == Hidden && fullscreen == Fullscreen) return;
        (Hidden, Fullscreen) = (hidden, fullscreen);
        Changed?.Invoke();
    }

    private bool SomePartShows()
    {
        const int across = 9;
        for (var i = 0; i < across; i++)
        {
            var x = Bar.Left + (Bar.Width - 1) * (2 * i + 1) / (2 * across);
            for (var j = 0; j < 2; j++)
            {
                var y = j == 0 ? Bar.Top + Bar.Height / 4 : Bar.Bottom - Bar.Height / 4;
                var window = Win32.WindowFromPoint(new Win32.POINT(x, y));
                if (Win32.GetAncestor(window, Win32.GA_ROOT) == _dock.Handle) return true;
            }
        }

        return false;
    }

    private bool IsFullscreen(IntPtr window)
    {
        if (window == IntPtr.Zero || window == _dock.Handle || window == Win32.GetShellWindow()) return false;
        if (Win32.ClassNameOf(window) is "WorkerW" or "Progman") return false;
        if (!Win32.GetWindowRect(window, out var r)) return false;
        var screen = Screen.FromControl(_dock).Bounds;
        return r.Left <= screen.Left && r.Top <= screen.Top && r.Right >= screen.Right && r.Bottom >= screen.Bottom;
    }

    public void Dispose()
    {
        Microsoft.Win32.SystemEvents.SessionSwitch -= OnSessionSwitch;
        _timer.Dispose();
    }
}
