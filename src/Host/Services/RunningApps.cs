namespace W0rmerDock.Services;

/// <summary>How to tell which windows are an app's: by its program or, for an app from the Store, by its id.</summary>
/// <param name="Starts">For a program that only starts the real one, as Discord's Update.exe does: the real one's file name.</param>
public sealed record AppProgram(string? Path, string? Starts = null, string? StoreId = null);

/// <summary>
/// Knows which apps on the dock have a window open, and brings them to the front. It never looks at the windows itself: that is
/// done once for the dots and the list of what is open, see OpenWindows.
/// </summary>
public sealed class RunningApps
{
    private readonly OpenWindows _open;
    private IReadOnlyDictionary<string, AppProgram> _programs = new Dictionary<string, AppProgram>();
    private bool _resting;

    public RunningApps(OpenWindows open)
    {
        _open = open;
        _open.Looked += Count;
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
            Follow();
        }
    }

    /// <summary>The apps to look out for, by id. None switches it off.</summary>
    public void Watch(IReadOnlyDictionary<string, AppProgram> programs)
    {
        if (programs == _programs || programs.Count + _programs.Count == 0) return;
        _programs = programs;
        Follow();
    }

    private void Follow()
    {
        _open.Counted = !_resting && _programs.Count > 0;
        Count();
    }

    private void Count()
    {
        if (_resting) return;
        List<string> running = [.. _programs.Where(p => _open.Windows.Any(w => Belongs(p.Value, w))).Select(p => p.Key)];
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
        var windows = _open.Look().Where(w => Belongs(program, w)).Select(w => w.Handle).ToList();
        if (windows.Count == 0) return false;

        var inFront = _open.InFront == windows[0];
        if (inFront && windows.Count == 1) OpenWindows.PutAway(windows[0]);
        else OpenWindows.BringForward(inFront ? windows[^1] : windows[0]);
        return true;
    }

    // ---- whose window is it --------------------------------------------------------------------------------------

    internal static bool Belongs(AppProgram app, AppWindow window)
    {
        if (app.StoreId is not null) return Same(app.StoreId, window.StoreId);
        if (app.Path is null || window.Path is null) return false;
        if (Same(app.Path, window.Path)) return true;

        // Many programs show their windows from a second one that lies further down in their folder.
        if (!Targets.IsInside(window.Path, Path.GetDirectoryName(app.Path)!)) return false;
        if (app.Starts is not null) return Same(app.Starts, Path.GetFileName(window.Path));
        // It may have the same name there, in a folder for each version, and the first one is gone once it is started.
        return (Same(app.Path, window.StartedBy) || Same(Path.GetFileName(app.Path), Path.GetFileName(window.Path)))
               && !window.Path.Contains(AppWindow.SteamGames, StringComparison.OrdinalIgnoreCase);
    }

    private static bool Same(string? a, string? b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
}
