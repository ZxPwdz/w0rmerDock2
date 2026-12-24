using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <summary>How to tell which windows are an app's: by its program or, for an app from the Store, by its id.</summary>
/// <param name="Starts">For a program that only starts the real one, as Discord's Update.exe does: the real one's file name.</param>
public sealed record AppProgram(string? Path, string? Starts = null, string? StoreId = null);

/// <summary>
/// Knows which apps on the dock have a window open, and brings them to the front.
///
/// Windows sends word whenever a program's window opens or closes, the same news the taskbar gets. Only then does this
/// take one look at the windows, and not even that while nobody can see the dock.
/// </summary>
public sealed class RunningApps : NativeWindow, IDisposable
{
    private const int Created = 1, Destroyed = 2, Activated = 4, FullscreenActivated = 0x8004;
    private const string StoreFrame = "ApplicationFrameWindow";

    /// <summary>Games are kept in Steam's folder and started by Steam, but they are programs of their own.</summary>
    private const string SteamGames = @"\steamapps\";

    private readonly int _news = Win32.RegisterWindowMessage("SHELLHOOK");
    private readonly System.Windows.Forms.Timer _soon = new() { Interval = 300 }; // windows often come in twos and threes
    private readonly Dictionary<uint, string> _started = [];
    private Dictionary<uint, (string? Path, uint Parent)> _processes = [];
    private IReadOnlyDictionary<string, AppProgram> _programs = new Dictionary<string, AppProgram>();
    private bool _resting;

    public RunningApps()
    {
        CreateHandle(new CreateParams { ExStyle = Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE }); // never shown
        Win32.RegisterShellHookWindow(Handle);
        _soon.Tick += (_, _) => Look();
    }

    /// <summary>The ids of the apps that have a window.</summary>
    public IReadOnlyList<string> Ids { get; private set; } = [];

    public event Action? Changed;

    /// <summary>Nobody can see the dock, so there is no need to know.</summary>
    public bool Resting
    {
        set
        {
            if (_resting == value) return;
            _resting = value;
            _processes.Clear(); // by the time the dock is seen again, their numbers may belong to others
            Look();
        }
    }

    /// <summary>The apps to look out for, by id. None switches it off.</summary>
    public void Watch(IReadOnlyDictionary<string, AppProgram> programs)
    {
        if (programs == _programs || programs.Count + _programs.Count == 0) return;
        _programs = programs;
        Look();
    }

    /// <summary>Remembers what the dock itself has started, because some programs hand over to another one and are gone.</summary>
    public void Started(uint process)
    {
        if (Win32.DescribeProcess(process).Path is { } path) _started[process] = path;
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == _news && (int)m.WParam is Created or Destroyed or Activated or FullscreenActivated && !_resting && _programs.Count > 0)
        {
            _soon.Stop();
            _soon.Start();
        }

        base.WndProc(ref m);
    }

    private void Look()
    {
        _soon.Stop();
        if (_resting) return;
        var windows = _programs.Count == 0 ? [] : AppWindows();
        List<string> running = [.. _programs.Where(p => windows.Any(w => Belongs(p.Value, w))).Select(p => p.Key)];
        if (running.SequenceEqual(Ids)) return;
        Ids = running;
        Changed?.Invoke();
    }

    /// <summary>
    /// Does what a click on the taskbar does: brings the app to the front, or puts it away if it already is there. With
    /// several windows, every click brings the next one. False if the app has none.
    /// </summary>
    public bool BringForward(string id)
    {
        if (!_programs.TryGetValue(id, out var program)) return false;
        var windows = AppWindows().Where(w => Belongs(program, w)).Select(w => w.Handle).ToList();
        if (windows.Count == 0) return false;

        var inFront = Win32.GetAncestor(Win32.GetForegroundWindow(), Win32.GA_ROOTOWNER) == windows[0];
        if (inFront && windows.Count == 1) Win32.ShowWindowAsync(windows[0], Win32.SW_MINIMIZE);
        else Show(inFront ? windows[^1] : windows[0]);
        return true;
    }

    private static void Show(IntPtr window)
    {
        if (Win32.IsIconic(window) && !Win32.ShowWindowAsync(window, Win32.SW_RESTORE)) Win32.SwitchToThisWindow(window, true);
        else Win32.SetForegroundWindow(Win32.GetLastActivePopup(window));
    }

    // ---- whose window is it --------------------------------------------------------------------------------------

    internal sealed record AppWindow(IntPtr Handle, string? Path, string? StartedBy, string? StoreId = null);

    internal static bool Belongs(AppProgram app, AppWindow window)
    {
        if (app.StoreId is not null) return Same(app.StoreId, window.StoreId);
        if (app.Path is null || window.Path is null) return false;
        if (Same(app.Path, window.Path)) return true;

        // Many programs show their windows from a second one that lies further down in their folder.
        if (!Targets.IsInside(window.Path, Path.GetDirectoryName(app.Path)!)) return false;
        if (app.Starts is not null) return Same(app.Starts, Path.GetFileName(window.Path));
        return Same(app.Path, window.StartedBy) && !window.Path.Contains(SteamGames, StringComparison.OrdinalIgnoreCase);
    }

    private static bool Same(string? a, string? b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    /// <summary>Everything that would have a button on the taskbar, from front to back.</summary>
    private List<AppWindow> AppWindows()
    {
        var found = new List<AppWindow>();
        var seen = new Dictionary<uint, (string? Path, uint Parent)>();
        Win32.EnumWindows((window, _) =>
        {
            if (!Win32.IsAppWindow(window)) return true;
            Win32.GetWindowThreadProcessId(window, out var id);
            var process = Describe(id);
            var startedBy = process.Parent == 0 ? null : Describe(process.Parent).Path ?? _started.GetValueOrDefault(process.Parent);
            found.Add(new AppWindow(window, process.Path, startedBy, Win32.ClassNameOf(window) == StoreFrame ? ShellInterop.StoreIdOf(window) : null));
            return true;
        }, IntPtr.Zero);
        _processes = seen; // forgets those that are gone, as Windows gives their numbers to others
        return found;

        (string? Path, uint Parent) Describe(uint id)
        {
            if (!seen.TryGetValue(id, out var process))
                seen[id] = process = _processes.TryGetValue(id, out var before) && before.Path is not null ? before : Win32.DescribeProcess(id);
            return process;
        }
    }

    public void Dispose()
    {
        _soon.Dispose();
        Win32.DeregisterShellHookWindow(Handle);
        DestroyHandle();
    }
}
