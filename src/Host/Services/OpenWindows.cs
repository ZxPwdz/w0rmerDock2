using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.Json.Serialization;
using W0rmerDock.Native;
using IOPath = System.IO.Path;

namespace W0rmerDock.Services;

/// <summary>A window, as the taskbar would show it. The page has the same shape in src/Ui/src/bridge/host.ts.</summary>
/// <param name="Id">Its handle.</param>
/// <param name="Front">The one in use.</param>
/// <param name="Away">Minimised.</param>
/// <param name="Calls">Something has happened in it that wants to be seen.</param>
public sealed record OpenWindow(
    long Id, string Title,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Front = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Away = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Calls = false);

/// <summary>A program with at least one window.</summary>
/// <param name="Items">The ids of the icons on the docks that stand for it.</param>
public sealed record OpenApp(string Id, string Name, string Picture, IReadOnlyList<OpenWindow> Windows, IReadOnlyList<string> Items);

/// <summary>
/// Knows what is open: every window that has a button on the taskbar, whose it is, and in which order they were opened.
///
/// Windows sends word whenever such a window opens, closes, comes to the front, is minimised, flashes or changes its title,
/// the same news the taskbar gets. After each burst of it this takes one look at all windows, for the dots under the icons and
/// for the list alike. While nobody needs either, it only remembers what was opened when and which window called.
///
/// Titles are private. They go to our own pages and nowhere else, least of all into the log.
/// </summary>
public sealed class OpenWindows : NativeWindow, IDisposable
{
    private const int Created = 1, Destroyed = 2, Activated = 4, Minimised = 5, Redrawn = 6, FullscreenActivated = 0x8004, Flashes = 0x8006;

    private readonly int _news = Win32.RegisterWindowMessage("SHELLHOOK");
    private readonly System.Windows.Forms.Timer _timer = new();
    private readonly Win32.WinEventProc _onCloaked; // kept alive for as long as the hook is
    private readonly Pace _pace = new();
    private readonly OpenOrder _order = new();
    private readonly HashSet<IntPtr> _calling = [];
    private readonly Dictionary<uint, string> _started = [];
    private readonly Dictionary<string, OpenProgram> _programs = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, Task> _reading = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, OpenProgram> _listed = new();
    private IReadOnlyDictionary<string, AppProgram> _icons = new Dictionary<string, AppProgram>();
    private List<AppWindow> _windows = [];
    private IntPtr _cloaking;
    private bool _counted;
    private bool _followed;

    public OpenWindows()
    {
        CreateHandle(new CreateParams { ExStyle = Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE }); // never shown
        Win32.RegisterShellHookWindow(Handle);
        _timer.Tick += (_, _) => Look();
        _onCloaked = (_, _, _, objectId, _, _, _) => { if (objectId == 0) LookSoon(); };
    }

    /// <summary>What is open, in the order in which it was opened. As old as the last look, unless it is being followed.</summary>
    public IReadOnlyList<OpenApp> List { get; private set; } = [];

    /// <summary>The list is a different one. Only while it is being followed.</summary>
    public event Action? Changed;

    /// <summary>All windows of the last look, from front to back.</summary>
    internal IReadOnlyList<AppWindow> Windows => _windows;

    internal event Action? Looked;

    /// <summary>The window in use, as far as Windows says. The tests can't put one there.</summary>
    internal Func<IntPtr> Foreground { get; set; } = Win32.GetForegroundWindow;

    // ---- who needs it --------------------------------------------------------------------------------------------

    private bool Needed => _counted || _followed;

    /// <summary>Somebody can see the dots under the icons.</summary>
    internal bool Counted
    {
        set
        {
            var before = Needed;
            _counted = value;
            WakeOrRest(before);
        }
    }

    /// <summary>Somebody can see the list, so it is kept up to date.</summary>
    public bool Followed
    {
        get => _followed;
        set
        {
            if (_followed == value) return;
            var before = Needed;
            _followed = value;
            if (before && value) Arrange(); // the windows are known, only their titles are not
            else WakeOrRest(before);
        }
    }

    /// <summary>The icons on the docks by their ids, with what tells which windows are theirs.</summary>
    public IReadOnlyDictionary<string, AppProgram> Icons
    {
        set
        {
            if (_icons == value) return;
            _icons = value;
            if (_followed) Arrange();
        }
    }

    private void WakeOrRest(bool before)
    {
        if (Needed == before) return;
        if (Needed)
        {
            // Apps from the Store open unseen, and only show themselves when they are ready.
            _cloaking = Win32.SetWinEventHook(Win32.EVENT_OBJECT_CLOAKED, Win32.EVENT_OBJECT_UNCLOAKED, IntPtr.Zero, _onCloaked, 0, 0, Win32.WINEVENT_OUTOFCONTEXT);
            Look();
        }
        else
        {
            Win32.UnhookWinEvent(_cloaking);
            _timer.Stop();
            _pace.Looked();
        }
    }

    // ---- news ----------------------------------------------------------------------------------------------------

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == _news) Hear((int)m.WParam, m.LParam);
        base.WndProc(ref m);
    }

    private void Hear(int news, IntPtr window)
    {
        switch (news)
        {
            case Created:
                _order.Opened(window);
                break;
            case Destroyed:
                _order.Closed(window);
                _calling.Remove(window);
                break;
            case Activated or FullscreenActivated:
                _calling.Remove(window);
                break;
            case Flashes when window != Foreground() && _calling.Add(window) && _followed:
            case Minimised when _followed:
                break;
            case Redrawn when _followed && HasNewTitle(window): // it is also sent for every blink of a window that flashes
                LookSoon(onlyTitle: true);
                return;
            default:
                return;
        }

        if (Needed) LookSoon();
    }

    private bool HasNewTitle(IntPtr window) =>
        List.SelectMany(app => app.Windows).FirstOrDefault(w => w.Id == window) is { } known && known.Title != Win32.TitleOf(window);

    private void LookSoon(bool onlyTitle = false)
    {
        if (_pace.Heard(Environment.TickCount64, onlyTitle)) SetTimer();
    }

    private void SetTimer()
    {
        _timer.Stop();
        if (_pace.Next is not { } next) return;
        _timer.Interval = (int)Math.Max(1, next - Environment.TickCount64);
        _timer.Start();
    }

    // ---- looking -------------------------------------------------------------------------------------------------

    /// <summary>Remembers what the dock itself has started, because some programs hand over to another one and are gone.</summary>
    public void Started(uint process)
    {
        if (Win32.DescribeProcess(process).Path is { } path) _started[process] = path;
    }

    /// <summary>One look at all windows, for everybody who needs to know.</summary>
    internal IReadOnlyList<AppWindow> Look()
    {
        _timer.Stop();
        _pace.Looked();
        _windows = AppWindows();
        Looked?.Invoke();
        if (_followed) Arrange();
        return _windows;
    }

    /// <summary>What is open at this moment, whether or not anybody follows it.</summary>
    public async Task<IReadOnlyList<OpenApp>> ListAsync()
    {
        Look();
        await ArrangeAsync(atOnce: true);
        return List;
    }

    /// <summary>Everything that would have a button on the taskbar, from front to back.</summary>
    private List<AppWindow> AppWindows()
    {
        var before = _windows.ToDictionary(w => w.Handle);
        var found = new List<AppWindow>();
        Win32.EnumWindows((window, _) =>
        {
            if (!Win32.IsAppWindow(window)) return true;
            Win32.GetWindowThreadProcessId(window, out var process);
            var known = before.GetValueOrDefault(window);
            found.Add(known?.Process == process && known.Program is not null ? known : Describe(window, process));
            return true;
        }, IntPtr.Zero);
        return found;
    }

    private AppWindow Describe(IntPtr window, uint id)
    {
        var process = Win32.DescribeProcess(id);
        var startedBy = process.Parent == 0 ? null : Win32.DescribeProcess(process.Parent).Path ?? _started.GetValueOrDefault(process.Parent);
        return new AppWindow(window, process.Path, startedBy, process.StoreId ?? (AppWindow.IsStoreFrame(process.Path) ? ShellInterop.StoreIdOf(window) : null), id);
    }

    // ---- the list ------------------------------------------------------------------------------------------------

    private async void Arrange() => await ArrangeAsync();

    /// <param name="atOnce">Somebody asked, so new titles don't have to wait.</param>
    private async Task ArrangeAsync(bool atOnce = false)
    {
        // What a program is called is in its file. By the time that is read there may have been another look.
        while (_windows.Where(w => w.Target is { } target && !_programs.ContainsKey(target)).ToList() is { Count: > 0 } strangers)
            await Task.WhenAll(strangers.Select(ReadAsync));
        if (Handle == IntPtr.Zero) return; // not needed any more already

        var now = Compose();
        var change = Compare(List, now);
        if (change == Change.None) return;
        if (!atOnce && !_pace.MayTell(Environment.TickCount64, change))
        {
            SetTimer();
            return;
        }

        List = now;
        if (_followed) Changed?.Invoke();
    }

    /// <summary>Finds out about a program. If its drive has to wake up first, the name of its file will do until then.</summary>
    private Task ReadAsync(AppWindow window)
    {
        var target = window.Target!;
        return _reading.TryGetValue(target, out var running) ? running : _reading[target] = Read();

        async Task Read()
        {
            var reading = ShellInterop.OnShellThread(() => OpenProgram.Read(window));
            if (await Task.WhenAny(reading, Task.Delay(1000)) == reading)
            {
                _programs[target] = await reading;
                return;
            }

            _programs[target] = OpenProgram.Guess(window);
            Correct(reading);
        }

        async void Correct(Task<OpenProgram> reading)
        {
            _programs[target] = await reading;
            if (_followed) Arrange();
        }
    }

    private List<OpenApp> Compose()
    {
        _order.Forget(w => !Win32.IsWindow(w));
        var front = InFront;
        _calling.Remove(front);
        return [.. _order.Arrange(_windows.Where(w => w.Program is not null), Win32.ThreadBegan).Select(App)];

        OpenApp App(IReadOnlyList<AppWindow> windows)
        {
            var program = _programs[windows[0].Target!] with { Window = windows[0] };
            _listed[program.Id] = program;
            return new OpenApp(program.Id, program.Name, program.Picture,
                [.. windows.Select(w => new OpenWindow(w.Handle, Win32.TitleOf(w.Handle), w.Handle == front, Win32.IsIconic(w.Handle), _calling.Contains(w.Handle)))],
                [.. _icons.Where(icon => windows.Any(w => RunningApps.Belongs(icon.Value, w))).Select(icon => icon.Key)]);
        }
    }

    [Flags] internal enum Change { None = 0, Titles = 1, More = 2 }

    internal static Change Compare(IReadOnlyList<OpenApp> before, IReadOnlyList<OpenApp> now)
    {
        var titles = before.SelectMany(app => app.Windows).ToDictionary(w => w.Id, w => w.Title);
        var titled = now.SelectMany(app => app.Windows).Any(w => titles.TryGetValue(w.Id, out var title) && title != w.Title);
        var same = before.Count == now.Count && before.Zip(now).All(pair => Same(pair.First, pair.Second));
        return (titled ? Change.Titles : Change.None) | (same ? Change.None : Change.More);

        static bool Same(OpenApp a, OpenApp b) =>
            (a.Id, a.Name, a.Picture) == (b.Id, b.Name, b.Picture) && a.Items.SequenceEqual(b.Items) && Untitled(a).SequenceEqual(Untitled(b));
        static IEnumerable<OpenWindow> Untitled(OpenApp app) => app.Windows.Select(w => w with { Title = "" });
    }

    // ---- what can be done with it --------------------------------------------------------------------------------

    /// <summary>A program that is or was in the list. The pages can name no others. From any thread.</summary>
    internal OpenProgram? Program(string id) => _listed.GetValueOrDefault(id);

    /// <summary>The window in use. A dialog stands for the window it belongs to.</summary>
    internal IntPtr InFront
    {
        get
        {
            var window = Foreground();
            while (window != IntPtr.Zero && _windows.All(w => w.Handle != window)) window = Win32.GetWindow(window, Win32.GW_OWNER);
            return window;
        }
    }

    /// <summary>Does what a click on the taskbar does: brings a window to the front, or puts it away if it is there already.</summary>
    public void Show(long id)
    {
        foreach (var (_, window) in Listed([id]))
            if (window.Handle == InFront) PutAway(window.Handle);
            else BringForward(window.Handle);
    }

    /// <summary>Asks windows to close, as their own X does. Returns what went wrong in plain words, or null.</summary>
    public string? Close(IReadOnlyCollection<long> ids)
    {
        string? problem = null;
        foreach (var (app, window) in Listed(ids))
        {
            ShellInterop.AllowSetForegroundWindow((int)window.Process); // or it may ask behind other windows whether to save
            if (!Win32.PostMessage(window.Handle, Win32.WM_SYSCOMMAND, Win32.SC_CLOSE, 0) && Marshal.GetLastPInvokeError() == Win32.ERROR_ACCESS_DENIED)
                problem ??= $"{app.Name} runs as administrator, so only its own X can close it.";
        }

        return problem;
    }

    /// <summary>Those that are in the list and still the same windows. No number a page makes up gets any further than this.</summary>
    private List<(OpenApp App, AppWindow Window)> Listed(IReadOnlyCollection<long> ids) =>
    [
        .. from app in List
           from listed in app.Windows
           where ids.Contains(listed.Id)
           from window in _windows
           where window.Handle == listed.Id && Win32.GetWindowThreadProcessId(window.Handle, out var process) != 0 && process == window.Process
           select (app, window),
    ];

    internal static void PutAway(IntPtr window) => Win32.ShowWindowAsync(window, Win32.SW_MINIMIZE);

    internal static void BringForward(IntPtr window)
    {
        if (Win32.IsIconic(window) && !Win32.ShowWindowAsync(window, Win32.SW_RESTORE)) Win32.SwitchToThisWindow(window, true);
        else Win32.SetForegroundWindow(Win32.GetLastActivePopup(window));
    }

    public void Dispose()
    {
        if (Needed) Win32.UnhookWinEvent(_cloaking);
        _timer.Dispose();
        Win32.DeregisterShellHookWindow(Handle);
        DestroyHandle();
    }
}

/// <summary>A window and where it comes from. None of that changes for as long as it is the same window.</summary>
/// <param name="Path">The file of its program.</param>
/// <param name="StartedBy">The file of the program that started that one.</param>
internal sealed record AppWindow(IntPtr Handle, string? Path, string? StartedBy, string? StoreId = null, uint Process = 0)
{
    /// <summary>Games are kept in Steam's folder and started by Steam, but they are programs of their own.</summary>
    public const string SteamGames = @"\steamapps\";

    /// <summary>What opens its program: a file, or the place of an app from the Store. Null if that can't be told.</summary>
    public string? Target { get; } = StoreId is null ? FileOf(Path, StartedBy) : $@"{ShellInterop.AppsFolder}\{StoreId}";

    /// <summary>The same for all windows of a program, and the same tomorrow.</summary>
    public string? Program { get; } = (StoreId ?? IOPath.GetFileName(FileOf(Path, StartedBy)))?.ToLowerInvariant();

    /// <summary>One program of Windows draws the windows of all apps from the Store.</summary>
    public static bool IsStoreFrame(string? path) => string.Equals(IOPath.GetFileName(path), "ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// The file of the program somebody would say it is. Some show their windows from a second one in their folder that has
    /// their name in its own, as Steam does from "steamwebhelper.exe" and LibreOffice from "soffice.bin".
    /// </summary>
    private static string? FileOf(string? path, string? startedBy)
    {
        if (path is null || IsStoreFrame(path)) return null;
        if (startedBy is null || path.Contains(SteamGames, StringComparison.OrdinalIgnoreCase)) return path;
        var folder = IOPath.GetDirectoryName(startedBy)!;
        if (!Targets.IsInside(path, folder)) return path;
        var further = !folder.Equals(IOPath.GetDirectoryName(path), StringComparison.OrdinalIgnoreCase) || !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
        return further && Letters(startedBy) is { Length: > 2 } name && Letters(path).StartsWith(name, StringComparison.Ordinal) ? startedBy : path;

        static string Letters(string file) => new([.. IOPath.GetFileNameWithoutExtension(file).ToLowerInvariant().Where(char.IsLetterOrDigit)]);
    }
}

/// <summary>What there is to know about a program with a window.</summary>
/// <param name="Target">What opens it: its file, or the place of an app from the Store.</param>
/// <param name="Window">One of its windows, for what its file doesn't tell.</param>
internal sealed record OpenProgram(string Id, string Name, string Target, string Picture, AppWindow Window)
{
    private const string Explorer = "explorer.exe";

    /// <summary>Opens its file, which can take a while.</summary>
    public static OpenProgram Read(AppWindow window)
    {
        var guess = Guess(window);
        try
        {
            if (window.StoreId is not null) return ShellInterop.NameOf(guess.Target) is { Length: > 0 } name ? guess with { Name = name } : guess;
            // Another program may come under the same name, and a new version with a new icon.
            var version = HashCode.Combine(guess.Target.ToLowerInvariant(), File.GetLastWriteTimeUtc(guess.Target));
            return guess with { Name = guess.Id == Explorer ? guess.Name : Targets.NameOfProgram(guess.Target), Picture = $"{guess.Picture}?{version:x}" };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or COMException)
        {
            return guess;
        }
    }

    /// <summary>What can be told without a look at its file.</summary>
    public static OpenProgram Guess(AppWindow window)
    {
        var id = window.Program!;
        var name = id == Explorer ? "Folders" : window.StoreId?.Split('_')[0] ?? Targets.CleanName(IOPath.GetFileNameWithoutExtension(window.Target!));
        return new OpenProgram(id, name, window.Target!, "open/" + Uri.EscapeDataString(id), window);
    }
}

/// <summary>Remembers in which order everything was opened, so that nothing in the list ever changes places.</summary>
internal sealed class OpenOrder
{
    private readonly Dictionary<IntPtr, long> _windows = [];
    private Dictionary<string, (long Since, HashSet<IntPtr> Windows)> _programs = [];
    private long _next;

    public void Opened(IntPtr window) => _windows.TryAdd(window, _next++);

    public void Closed(IntPtr window) => _windows.Remove(window);

    public void Forget(Func<IntPtr, bool> gone)
    {
        foreach (var window in _windows.Keys.Where(gone).ToList()) _windows.Remove(window);
    }

    /// <summary>The windows of each program, the oldest first. A program keeps its place for as long as one of them stays.</summary>
    /// <param name="windows">From front to back.</param>
    /// <param name="began">Roughly how old a window is that nobody saw being opened.</param>
    public List<List<AppWindow>> Arrange(IEnumerable<AppWindow> windows, Func<IntPtr, long> began)
    {
        var all = windows.ToList();
        // Of two that seem to be of the same age, the one further back has probably been there for longer.
        foreach (var window in all.Where(w => !_windows.ContainsKey(w.Handle)).Reverse().OrderBy(w => began(w.Handle)).ToList()) Opened(window.Handle);

        var programs = all.OrderBy(w => _windows[w.Handle]).GroupBy(w => w.Program!).ToDictionary(p => p.Key, p => p.ToList());
        _programs = programs.ToDictionary(p => p.Key, p =>
        {
            var handles = p.Value.Select(w => w.Handle).ToHashSet();
            return (_programs.TryGetValue(p.Key, out var before) && before.Windows.Overlaps(handles) ? before.Since : _windows[p.Value[0].Handle], handles);
        });
        return [.. programs.OrderBy(p => _programs[p.Key].Since).Select(p => p.Value)];
    }
}

/// <summary>
/// When to look and when to tell. Titles can change many times a second, in a terminal or while a film plays, so those are told
/// once a second at most. Everything else is, as soon as the burst it came in is over.
/// </summary>
internal sealed class Pace
{
    private const int Burst = 150, Titles = 1000;
    private long _titlesTold = -Titles;

    /// <summary>When to look again, or null if there is no reason to.</summary>
    public long? Next { get; private set; }

    /// <summary>There was news. True if the next look has to come earlier now.</summary>
    public bool Heard(long now, bool onlyTitle) => LookAt(onlyTitle ? Math.Max(now + Burst, _titlesTold + Titles) : now + Burst);

    public void Looked() => Next = null;

    /// <summary>Whether what has changed can be told now. If not, it will be found again at the next look.</summary>
    public bool MayTell(long now, OpenWindows.Change change)
    {
        if (change == OpenWindows.Change.Titles && now < _titlesTold + Titles)
        {
            LookAt(_titlesTold + Titles);
            return false;
        }

        if (change.HasFlag(OpenWindows.Change.Titles)) _titlesTold = now;
        return true;
    }

    private bool LookAt(long time)
    {
        if (Next <= time) return false;
        Next = time;
        return true;
    }
}
