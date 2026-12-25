using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Import;
using W0rmerDock.Models;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>Connects the windows, the services and the pages. All of it runs on the one UI thread.</summary>
public sealed partial class DockApp : ApplicationContext
{
    /// <summary>Room for the bar, a folder panel above it and the icon picker. Only what is drawn counts as window.</summary>
    private const int WindowHeight = 680;

    private readonly AppPaths _paths;
    private readonly ConfigStore _store;
    private readonly ThemeStore _themes;
    private readonly IconService _icons;
    private readonly Targets _targets;
    private readonly V1Importer _importer;
    private readonly WallpaperService _wallpaper = new();
    private readonly HotkeyService _hotkeys = new();
    private readonly Autostart _autostart = new();
    private readonly RunningApps _running;
    private readonly StartMenu _startMenu = new();
    private readonly LiveFolder _live = new();
    private readonly Icon? _icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
    private readonly TrayService _tray;
    private readonly DockWindow _dock;
    private readonly CoverageWatcher _coverage;
    private readonly System.Windows.Forms.Timer _saveSoon = new() { Interval = 400 };
    private readonly System.Windows.Forms.Timer _checkSoon = new() { Interval = 3000 };
    private readonly System.Windows.Forms.Timer _systemTimer = new() { Interval = 2000 };
    private readonly List<WebBridge> _pages = [];
    private readonly Queue<DateTime> _crashes = new();

    private CoreWebView2Environment _environment = null!;
    private ContentServer _content = null!;
    private WebBridge? _dockPage;
    private StudioWindow? _studio;
    private SystemInfo? _system;
    private Measures _dockSees; // what it gets readings of right now
    private List<string> _missing = [];
    private List<string> _folders = [];
    private List<string> _hotkeysTaken = [];
    private DateTime _missingChecked;
    private string? _notice;
    private bool _wallpaperWanted;
    private bool _hotkeysPaused;
    private bool _away;

    public DockApp(AppPaths paths)
    {
        _paths = paths;
        _store = new ConfigStore(paths);
        _themes = new ThemeStore(paths);
        _icons = new IconService(paths);
        _targets = new Targets(paths, _icons);
        _importer = new V1Importer(_targets, _icons, _themes);
        _notes = new NotesStore(paths);

        _dock = new DockWindow { Icon = _icon, Layer = LayerFor(_store.Current) };
        _dock.FormClosed += (_, _) => ExitThread();
        _dock.ScreenChanged += OnScreenChanged;
        _dock.DragFromOutside += OnDragFromOutside;
        _dock.Dismissed += byKey => TellDock("dismiss", byKey ? "key" : "click");
        _coverage = new CoverageWatcher(_dock);
        _coverage.Changed += OnCoverageChanged;
        _hotkeys.Pressed += OnHotkey;
        _targets.Started += _open.Started;
        _open.Changed += TellOpen;
        _running = new RunningApps(_open);
        _running.Changed += () => TellOfDock("state", new { running = _running.Ids });
        _live.Changed += () => TellDock("live");
        _notes.Changed += NotesChanged;
        _saveSoon.Tick += (_, _) => SaveNow();
        _checkSoon.Tick += (_, _) => _ = CheckTargetsAsync(evenIfRecent: true);
        _systemTimer.Tick += (_, _) => SendReading(toDock: _dockSees != Measures.None, toDesk: DeskSees != Measures.None);
        _tray = new TrayService(_icon, DescribeTray);

        PlaceDock();
        _ = _dock.Handle; // create it now, without showing anything yet
        _dock.BeginInvoke(Start);
    }

    private async void Start()
    {
        try
        {
            _autostart.FollowMove();
            if (_store.IsFirstRun) await SettleInAsync();

            // Without this the page flashes white before its transparent background applies.
            Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "00FFFFFF");
            _environment = await CoreWebView2Environment.CreateAsync(null, _paths.WebView,
                new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled = false });
            _content = new ContentServer(_environment, _paths, _themes, _icons, _wallpaper, _startMenu, _live, _notes, () => _store.Current.IconFolders)
            {
                WallpaperBehind = window => Companions.FirstOrDefault(c => c.Name == window)?.Wallpaper,
                Open = _open,
            };

            await _dock.InitializeAsync(_environment);
            _dockPage = Connect(_dock.PostJson, page => ConnectBar(page, _dock, _coverage, away => _away = away));
            _dock.PageMessage += _dockPage.Receive;
            _dock.Page!.ProcessFailed += OnPageFailed;
            _content.Attach(_dock.Page);
            _dock.Show();
            _dock.Page.Navigate(ContentServer.Origin + "/index.html");
            ApplySettings();
            await CheckTargetsAsync();
        }
        catch (Exception ex)
        {
            Log.Write($"Could not start: {ex}");
            if (ex is not WebView2RuntimeNotFoundException)
                MessageBox.Show($"w0rmerDock could not start.\n\n{ex.Message}", "w0rmerDock", MessageBoxButtons.OK, MessageBoxIcon.Error);
            else if (MessageBox.Show("w0rmerDock needs the Microsoft Edge WebView2 Runtime, which this PC doesn't have. It is free.\n\nOpen Microsoft's page to get it? Choose the \"x64\" one there, then start w0rmerDock again.",
                         "w0rmerDock", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/consumer/") { UseShellExecute = true })?.Dispose();
            ExitThread();
        }
    }

    // ---- what the pages can ask for ------------------------------------------------------------------------------

    private WebBridge Connect(Action<string> post, Action<WebBridge>? extras = null)
    {
        var page = new WebBridge(post);

        page.On("init", _ => Snapshot(_coverage.Hidden, Interlocked.Exchange(ref _notice, null)));
        page.On("config.save", args =>
        {
            _store.Merge(JsonNode.Parse(args.GetProperty("patch").GetRawText())!.AsObject());
            ConfigChanged(changedBy: page);
        });

        page.On("item.open", args => Open(args.Text("id")!, args.Flag("admin"), args.Flag("another")));
        page.On("item.reveal", args => { if (Find(args.Text("id"))?.Target is { } target) _targets.Reveal(target); });
        page.On("pick.apps", async _ => await PickAppsAsync());
        page.On("pick.folder", async _ => await PickFolderAsync());

        page.On("apps.list", async args => await _startMenu.ListAsync(args.Flag("store")));
        page.On("apps.open", args => Listed(args) is { } app ? _targets.Open(app, args.Flag("admin")) : null);
        page.On("apps.add", async args => Listed(args) is { } app ? await _targets.CreateItemAsync(new DroppedItem(app.Target!, app.Name)) : null);

        page.On("live.list", async args => Find(args.Text("id")) is { } item && _targets.FolderBehind(item) is { } folder ? await _live.OpenAsync(folder) : null);
        page.On("live.close", _ => _live.Close());
        page.On("live.open", args => _live.Find(args.Text("name")!) is { } file ? _targets.Open(new DockItem { Name = args.Text("name")!, Target = file }) : null);
        page.On("live.reveal", args => { if (_live.Find(args.Text("name")!) is { } file) _targets.Reveal(file); });
        page.On("live.add", async args => _live.Find(args.Text("name")!) is { } file ? await _targets.CreateItemAsync(new DroppedItem(file, null)) : null);

        page.On("icon.pick", _ => PickFile("Choose a picture", PictureFilter) is { } file ? _icons.FromImage(file) : null);
        page.On("icon.use", args => IsInLibrary(args.Text("path")!) ? _icons.FromImage(args.Text("path")!) : null);
        page.On("icon.original", async args => args.Text("target") is { } t ? await _icons.FromShellAsync(_targets.Locate(t)) : null);
        page.On("hotkeys.pause", args => { _hotkeysPaused = args.Flag("on"); ApplyHotkeys(); });
        page.On("library.list", async _ => await Task.Run(() => IconService.ListLibrary(_store.Current.IconFolders)));
        page.On("library.addFolder", _ => AddIconFolder());

        page.On("theme.preview", args => TellOthers(page, "preview", args.GetProperty("theme")));
        page.On("theme.save", args =>
        {
            var id = _themes.Save(args.Read<JsonObject>("theme"));
            Tell("themes", _themes.List());
            return id;
        });
        page.On("theme.copy", args =>
        {
            var id = _themes.Copy(args.Text("id")!, args.Text("name")!);
            Tell("themes", _themes.List());
            return id;
        });
        page.On("theme.delete", args => { _themes.Delete(args.Text("id")!); Tell("themes", _themes.List()); });
        page.On("theme.export", args => ExportLook(args.Text("id")!));
        page.On("theme.import", _ => ImportLook());
        page.On("theme.picture", args =>
        {
            if (PickFile("Choose a picture", PictureFilter) is not { } file) return null;
            var (accent, accent2) = PictureColours.Find(file);
            return new { file = _themes.AddPicture(args.Text("id")!, file), accent, accent2 };
        });

        page.On("wallpaper.get", _ =>
        {
            _wallpaperWanted = true;
            _wallpaper.Update(_dock.Bounds);
            return UrlOf(_wallpaper, "wallpaper");
        });

        page.On("studio.open", _ => OpenStudio());
        page.On("app.autostart", args => { _autostart.IsOn = args.Flag("on"); Tell("state", new { autostart = _autostart.IsOn }); });
        page.On("app.importV1", async _ => await PickV1Async());
        page.On("app.openData", _ => OpenData());
        page.On("app.taskManager", _ => _targets.Open(new DockItem { Name = "The Task Manager", Target = @"%WINDIR%\System32\taskmgr.exe" }));
        page.On("app.quit", _ => Leave());

        ConnectNotes(page);
        ConnectOpen(page);
        extras?.Invoke(page);
        _pages.Add(page);
        return page;
    }

    /// <summary>For the dock, and for the bar at the top. Each has a window of its own to answer for it.</summary>
    private void ConnectBar(WebBridge page, DockWindow window, CoverageWatcher coverage, Action<bool> setAway, Action? moved = null)
    {
        page.On("dock.areas", args =>
        {
            window.SetSolidAreas([.. args.Read<double[][]>("rects").Select(r => ToPixels(window, r))]);
            if (!args.TryGetProperty("bar", out var bar) || bar.ValueKind != JsonValueKind.Array) return;
            coverage.Areas = [ToPixels(window, args.Read<double[]>("bar"))];
            moved?.Invoke();
        });
        page.On("dock.raise", args =>
        {
            window.Raised = args.Flag("on");
            coverage.Look(); // it may have been covered until now, and everything on it at rest
        });
        page.On("dock.away", args =>
        {
            setAway(args.Flag("on"));
            RestOrWake();
        });
        page.On("dock.keyboard", args => window.SetKeyboard(args.Flag("on")));
    }

    private object Snapshot(bool paused, string? notice) => new
    {
        config = _store.Current,
        themes = _themes.List(),
        missing = _missing,
        hotkeysTaken = _hotkeysTaken,
        autostart = _autostart.IsOn,
        paused,
        running = _running.Ids,
        open = _open.List,
        folders = _folders,
        hours24 = System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.ShortTimePattern.Contains('H'),
        notice,
    };

    private void Tell(string name, object? data = null) => TellOthers(null, name, data);

    private void TellDock(string name, object? data = null) => _dockPage?.Send(name, data);

    /// <summary>How things are with the dock itself. The studio shows a dock as well, but the companions have news of their own.</summary>
    private void TellOfDock(string name, object? data)
    {
        foreach (var page in _pages.Where(p => Companions.All(c => c.Page != p)).ToList()) page.Send(name, data);
    }

    private void TellOthers(WebBridge? except, string name, object? data)
    {
        foreach (var page in _pages.Where(p => p != except).ToList()) page.Send(name, data);
    }

    private static Rectangle ToPixels(DockWindow window, double[] r)
    {
        var scale = window.DeviceDpi / 96.0;
        return Rectangle.FromLTRB(
            (int)Math.Floor(r[0] * scale), (int)Math.Floor(r[1] * scale),
            (int)Math.Ceiling((r[0] + r[2]) * scale), (int)Math.Ceiling((r[1] + r[3]) * scale));
    }

    // ---- settings ------------------------------------------------------------------------------------------------

    private void ConfigChanged(WebBridge? changedBy = null)
    {
        _saveSoon.Stop();
        _saveSoon.Start(); // sliders send many changes a second; the disk only needs the last one
        ApplySettings();
        TellOthers(changedBy, "config", _store.Current);
        _ = CheckTargetsAsync();
    }

    private void SaveNow()
    {
        if (!_saveSoon.Enabled) return;
        _saveSoon.Stop();
        try { _store.Save(); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Write($"Could not save the settings: {ex.Message}");
            Tell("toast", "Your settings could not be saved. Is the dock's folder write-protected?");
        }
    }

    private void ApplySettings()
    {
        var config = _store.Current;
        PlaceDock();
        if (_dock.Layer != LayerFor(config)) _dock.Layer = LayerFor(config);

        ApplyHotkeys();
        WatchRunningApps();

        var measured = DockShows(config) | DeskShows(config);
        if (measured != Measures.None)
        {
            (_system ??= new SystemInfo()).Prepare(measured);
        }
        else
        {
            _system?.Dispose();
            _system = null;
        }

        ApplyDesk();
        ApplyTop();
        RestOrWake();
    }

    private static Measures DockShows(DockConfig config) => config.Widgets.Aggregate(
        config.ShowSystemInfo ? Measures.Load | Measures.Graphics : Measures.None,
        (all, widget) => all | widget switch { "cpu" or "memory" => Measures.Load, "gpu" => Measures.Load | Measures.Graphics, _ => Measures.None });

    /// <summary>A dock that has slid away behind other windows could never be called back.</summary>
    private static DockLayer LayerFor(DockConfig config) => config.AutoHide ? DockLayer.Top : config.Layer;

    /// <summary>Whatever keeps the dock and its companions up to date stops while nobody can see them.</summary>
    private void RestOrWake()
    {
        var resting = _away || _coverage.Hidden;
        _running.Resting = resting;
        var (dockSaw, deskSaw) = (_dockSees, DeskSees);
        _dockSees = resting ? Measures.None : DockShows(_store.Current);
        if (_desk is { } desk) desk.Sees = desk.Rests ? Measures.None : DeskShows(_store.Current);
        _systemTimer.Enabled = (_dockSees | DeskSees) != Measures.None;
        SendReading(toDock: (_dockSees & ~dockSaw) != Measures.None, toDesk: (DeskSees & ~deskSaw) != Measures.None);
        FollowOpenWindows();
    }

    private Measures DeskSees => _desk?.Sees ?? Measures.None;

    /// <summary>
    /// The place for the list of open windows. Whether anybody needs it may be different from now on: the dock does if it shows
    /// some of them and does not rest (see above), and the bar at the top as long as it is there and awake (_top is { Rests: false }).
    /// </summary>
    partial void FollowOpenWindows();

    /// <summary>Measures only what one of them shows, and only tells those that show something.</summary>
    private void SendReading(bool toDock, bool toDesk)
    {
        if (_system is null || !(toDock || toDesk)) return;
        var reading = _system.Read(_dockSees | DeskSees);
        if (toDock) TellOfDock("system", reading);
        if (!toDesk || _desk is not { Page: { } page } desk) return;
        if (desk.Sees == Measures.Drives && desk.Drives == reading.Drives) return; // they hardly ever change
        desk.Drives = reading.Drives;
        page.Send("system", reading);
    }

    private const string SearchId = "search";

    private void OnHotkey(string id)
    {
        if (id == SearchId) TellDock("command", "search");
        else if (id == NotesId) ToggleNotes();
        else Open(id);
    }

    private void ApplyHotkeys()
    {
        var config = _store.Current;
        IEnumerable<DockItem> all = [.. config.Apps, new() { Id = SearchId, Hotkey = config.SearchHotkey }, new() { Id = NotesId, Hotkey = config.NotesHotkey }];
        var taken = _hotkeys.Apply(_hotkeysPaused ? [] : all);
        if (_hotkeysPaused || taken.SequenceEqual(_hotkeysTaken)) return;
        Tell("state", new { hotkeysTaken = _hotkeysTaken = taken });
    }

    private void Change(Action<DockConfig> change)
    {
        change(_store.Current);
        ConfigChanged();
    }

    // ---- items ---------------------------------------------------------------------------------------------------

    private DockItem? Find(string? id) => _store.Current.Apps.FirstOrDefault(a => a.Id == id);

    /// <summary>One of the apps the search has listed.</summary>
    private DockItem? Listed(JsonElement args) =>
        args.Text("target") is { } target && _startMenu.Knows(target) ? new DockItem { Name = args.Text("name") ?? "", Target = target } : null;

    /// <summary>Opens an app, or brings it to the front if it is open already and nobody asked for another one.</summary>
    private string? Open(string id, bool asAdministrator = false, bool another = false)
    {
        if (Find(id) is not { } item) return null;
        if (!asAdministrator && !another && _running.BringForward(id)) return null;
        var problem = _targets.Open(item, asAdministrator);
        if (problem is not null) _ = CheckTargetsAsync(evenIfRecent: true);
        return problem;
    }

    private Dictionary<string, AppProgram> _programs = [];

    private void WatchRunningApps()
    {
        _running.Watch(_store.Current.ShowRunning ? _programs : []);
        _open.Icons = _programs;
    }

    private async Task CheckTargetsAsync(bool evenIfRecent = false)
    {
        _checkSoon.Stop();
        if (!evenIfRecent && DateTime.UtcNow - _missingChecked < TimeSpan.FromMilliseconds(_checkSoon.Interval))
        {
            _checkSoon.Start(); // put off, not forgotten
            return;
        }

        _missingChecked = DateTime.UtcNow;
        var found = await _targets.InspectAsync(_store.Current.Apps.ToList(), TimeSpan.FromSeconds(4));
        _programs = found.Where(f => f.Program is not null).DistinctBy(f => f.Id).ToDictionary(f => f.Id, f => f.Program!);
        WatchRunningApps();

        List<string> missing = [.. found.Where(f => f.Missing).Select(f => f.Id)], folders = [.. found.Where(f => f.IsFolder).Select(f => f.Id)];
        if (!missing.SequenceEqual(_missing)) Tell("state", new { missing = _missing = missing });
        if (!folders.SequenceEqual(_folders)) Tell("state", new { folders = _folders = folders });
    }

    private async void OnDragFromOutside(ExternalDrag drag)
    {
        var scale = _dock.DeviceDpi / 96.0;
        var at = new { phase = drag.Phase, x = drag.Position.X / scale, y = drag.Position.Y / scale };
        TellDock("drag", at);
        if (drag.Phase != DragPhase.Drop) return;

        var items = await Task.WhenAll(drag.Items.Select(_targets.CreateItemAsync));
        TellDock("drop", new { at.x, at.y, items });
    }

    private async Task<DockItem[]> PickAppsAsync()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Add to the dock",
            Filter = "Apps and shortcuts|*.exe;*.lnk;*.url;*.bat;*.cmd|All files|*.*",
            Multiselect = true,
            DereferenceLinks = false,
            InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu),
        };
        if (!ShowInFront(dialog)) return [];
        return await Task.WhenAll(dialog.FileNames.Select(f => _targets.CreateItemAsync(new DroppedItem(f, null))));
    }

    /// <summary>A Windows folder that shows on the dock what is in it.</summary>
    private async Task<DockItem?> PickFolderAsync()
    {
        using var dialog = new FolderBrowserDialog { Description = "Choose a folder to show on the dock", UseDescriptionForTitle = true };
        if (!ShowInFront(dialog)) return null;
        var item = await _targets.CreateItemAsync(new DroppedItem(dialog.SelectedPath, null));
        item.Live = true;
        return item;
    }

    private bool IsInLibrary(string path) => _store.Current.IconFolders.Any(folder => Targets.IsInside(path, folder));

    private bool AddIconFolder()
    {
        using var dialog = new FolderBrowserDialog { Description = "Choose a folder with icons", UseDescriptionForTitle = true };
        if (!ShowInFront(dialog)) return false;
        Change(c => { if (!c.IconFolders.Contains(dialog.SelectedPath)) c.IconFolders.Add(dialog.SelectedPath); });
        return true;
    }

    // ---- looks ---------------------------------------------------------------------------------------------------

    private const string PictureFilter = "Pictures|*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.ico";
    private const string LookFilter = "w0rmerDock look|*" + ThemeStore.Extension;

    private bool ExportLook(string id)
    {
        using var dialog = new SaveFileDialog { Title = "Export look", Filter = LookFilter, FileName = id + ThemeStore.Extension };
        if (!ShowInFront(dialog)) return false;
        _themes.Export(id, dialog.FileName);
        return true;
    }

    private string? ImportLook()
    {
        if (PickFile("Import look", LookFilter) is not { } file) return null;
        var id = _themes.Import(file);
        Tell("themes", _themes.List());
        return id;
    }

    private static string? UrlOf(WallpaperService wallpaper, string address) => wallpaper.Picture is null ? null : $"{ContentServer.Origin}/{address}?{wallpaper.Version}";

    // ---- the first start -----------------------------------------------------------------------------------------

    /// <summary>Takes over the icons of a version 1 that is running, or says hello to somebody new.</summary>
    private async Task SettleInAsync()
    {
        if (V1Importer.FindRunningInstall() is { } v1)
        {
            await ImportAsync(v1);
            return;
        }

        _notice = "Welcome! Your dock lives on the desktop, behind your windows. Drop apps on it, and right-click it for looks, widgets and settings.";
        _saveSoon.Start(); // so that this is said only once
    }

    // ---- coming from version 1 -----------------------------------------------------------------------------------

    private async Task ImportAsync(string settingsFile)
    {
        var imported = await _importer.ImportAsync(settingsFile);
        var besideV1 = false;
        if (_store.IsFirstRun && _store.Current.Items.Count == 0)
        {
            // Two docks in one place would be no use, so while version 1 is there, start out at the other edge.
            besideV1 = V1Importer.FindRunningInstall() is not null;
            if (besideV1) imported.Edge = imported.Edge == DockEdge.Bottom ? DockEdge.Top : DockEdge.Bottom;
            _store.Save(imported);
        }
        else
        {
            // Keep how this dock is set up; only take the icons and the place to look for more.
            _store.Current.Items = imported.Items;
            _store.Current.IconFolders = [.. _store.Current.IconFolders.Union(imported.IconFolders)];
        }

        _missing = [.. (await _targets.InspectAsync(imported.Apps, TimeSpan.FromSeconds(4))).Where(f => f.Missing).Select(f => f.Id)];
        _notice = $"Brought over {imported.Items.Count} icons from w0rmerDock 1."
                  + (_missing.Count > 0 ? $" {_missing.Count} of them point to programs that are gone." : "")
                  + (besideV1 ? $" Version 1 is still running, so this dock starts at the {(imported.Edge == DockEdge.Top ? "top" : "bottom")}. Right-click it to move it." : "");
    }

    private async Task<bool> PickV1Async()
    {
        if (PickFile("Choose settings.json in the old w0rmerDock folder", "w0rmerDock 1 settings|settings.json") is not { } file) return false;
        await ImportAsync(file);
        ConfigChanged();
        Tell("themes", _themes.List());
        Tell("state", new { missing = _missing });
        Tell("toast", Interlocked.Exchange(ref _notice, null));
        return true;
    }

    // ---- windows -------------------------------------------------------------------------------------------------

    /// <summary>Straight from Windows: "Screen" only hears of a change after some of our windows have.</summary>
    private static Rectangle WorkArea => SystemInformation.WorkingArea;

    private void PlaceDock()
    {
        var free = WorkArea;
        var height = Math.Min(free.Height, (int)(WindowHeight * _dock.DeviceDpi / 96.0));
        var bounds = new Rectangle(free.X, _store.Current.Edge == DockEdge.Top ? free.Top : free.Bottom - height, free.Width, height);
        if (_dock.Bounds == bounds) return;
        _dock.Bounds = bounds;
        RefreshWallpaper();
    }

    private void OnScreenChanged()
    {
        PlaceDock();
        RefreshWallpaper();
    }

    private void RefreshWallpaper()
    {
        if (_wallpaperWanted && _wallpaper.Update(_dock.Bounds)) TellOfDock("wallpaper", UrlOf(_wallpaper, "wallpaper"));
    }

    private void OnCoverageChanged()
    {
        _dock.StepAside = _coverage.Fullscreen;
        TellOfDock("state", new { paused = _coverage.Hidden });
        RestOrWake();
        if (_coverage.Hidden) return;
        RefreshWallpaper(); // a slideshow may have moved on in the meantime
        _ = CheckTargetsAsync();
    }

    private async void OpenStudio()
    {
        if (_studio is not null)
        {
            _studio.ComeForward();
            return;
        }

        var studio = _studio = new StudioWindow(_icon);
        studio.PlaceBeside(_coverage.Bar.IsEmpty ? _dock.Bounds : _coverage.Bar);
        studio.FormClosed += (_, _) =>
        {
            _studio = null;
            Tell("preview"); // drop anything that was only being tried out
        };
        await ShowPageAsync(studio, "studio.html");
    }

    /// <summary>Shows one of our pages in a window of its own, for as long as that is open.</summary>
    private async Task ShowPageAsync(PageWindow window, string address, Action<WebBridge>? extras = null)
    {
        window.Show();
        window.Activate();
        await window.InitializeAsync(_environment);
        if (window.IsDisposed) return; // closed again already
        var page = Connect(window.PostJson, extras);
        window.PageMessage += page.Receive;
        window.FormClosed += (_, _) => _pages.Remove(page);
        _content.Attach(window.Page);
        window.Page.Navigate($"{ContentServer.Origin}/{address}");
    }

    /// <summary>For a second start of the program: show that it is already running.</summary>
    public void ShowYourself() => _dock.BeginInvoke(OpenStudio);

    public void Quit() => _dock.BeginInvoke(Leave);

    private static string? PickFile(string title, string filter)
    {
        using var dialog = new OpenFileDialog { Title = title, Filter = filter };
        return ShowInFront(dialog) ? dialog.FileName : null;
    }

    /// <summary>The dock lies behind everything, and a dialog that belongs to it would too.</summary>
    private static bool ShowInFront(CommonDialog dialog)
    {
        if (ActiveForm is PageWindow window) return dialog.ShowDialog(window) == DialogResult.OK;
        var screen = WorkArea;
        using var front = new Form
        {
            FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false, TopMost = true, Opacity = 0, Size = new Size(1, 1),
            // Windows opens the dialog at this window's corner. From here, one of the usual size ends up in the middle.
            StartPosition = FormStartPosition.Manual, Location = new Point(screen.X + screen.Width / 4, screen.Y + screen.Height / 4),
        };
        front.Show();
        front.Activate();
        return dialog.ShowDialog(front) == DialogResult.OK;
    }

    private static Form? ActiveForm => Form.ActiveForm;

    private void OpenData() => Process.Start(new ProcessStartInfo(_paths.Data) { UseShellExecute = true })?.Dispose();

    private TrayState DescribeTray() => new(
        _store.Current,
        [.. _themes.List().Select(t => ((string)t["id"]!, (string?)t["name"] ?? (string)t["id"]!))],
        _autostart.IsOn,
        OpenStudio,
        Notes: () => OpenNotes(),
        Search: () => TellDock("command", "search"),
        AddApp: () => TellDock("command", "addApp"),
        NewFolder: () => TellDock("command", "newFolder"),
        UseDock: id => TellDock("useDock", id),
        UseLook: id => Change(c => c.Theme = id),
        UseEdge: edge => Change(c => c.Edge = edge),
        UseLayer: layer => Change(c => c.Layer = layer),
        AutoHide: on => Change(c => c.AutoHide = on),
        ShowSystemInfo: on => Change(c => c.ShowSystemInfo = on),
        ShowTopBar: on => Change(c => c.Top.On = on),
        SetAutostart: on => { _autostart.IsOn = on; Tell("state", new { autostart = _autostart.IsOn }); },
        OpenData,
        Reload: () =>
        {
            _dock.Page?.Reload();
            foreach (var companion in Companions) companion.Window.Page?.Reload();
        },
        Leave);

    // ---- when something breaks -----------------------------------------------------------------------------------

    private void OnPageFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        Log.Write($"The page's process failed: {e.ProcessFailedKind}, {e.Reason}, exit code {e.ExitCode}");
        if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.GpuProcessExited
            or CoreWebView2ProcessFailedKind.UtilityProcessExited
            or CoreWebView2ProcessFailedKind.SandboxHelperProcessExited
            or CoreWebView2ProcessFailedKind.PpapiPluginProcessExited
            or CoreWebView2ProcessFailedKind.PpapiBrokerProcessExited
            or CoreWebView2ProcessFailedKind.UnknownProcessExited) return; // WebView2 replaces these on its own

        if (TooOften(_crashes))
        {
            Log.Write("Giving up after repeated failures.");
            Leave();
        }
        else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
        {
            Program.Restart();
            ExitThread();
        }
        else
        {
            _dock.BeginInvoke(() => _dock.Page?.Reload());
        }
    }

    /// <summary>Whether one of the other pages has to be loaded again. What happens to all of them at once is seen to above.</summary>
    private static bool Failed(string page, CoreWebView2ProcessFailedEventArgs e)
    {
        if (e.ProcessFailedKind is not (CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)) return false;
        Log.Write($"The page {page} failed: {e.ProcessFailedKind}, {e.Reason}, exit code {e.ExitCode}");
        return true;
    }

    /// <summary>One crash can happen. With the fourth in two minutes there is no use in trying again.</summary>
    private static bool TooOften(Queue<DateTime> crashes)
    {
        crashes.Enqueue(DateTime.UtcNow);
        while (DateTime.UtcNow - crashes.Peek() > TimeSpan.FromMinutes(2)) crashes.Dequeue();
        return crashes.Count > 3;
    }

    /// <summary>Ends the program. Open notes are saved first, and if that can't be done, it goes on so that nothing is lost.</summary>
    private void Leave()
    {
        if (_notesWindow is null)
        {
            ExitThread();
            return;
        }

        _leaving = true;
        _notesWindow.Close();
    }

    protected override void ExitThreadCore()
    {
        SaveNow();
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _tray.Dispose();
            _coverage.Dispose();
            _hotkeys.Dispose();
            _open.Dispose();
            _live.Dispose();
            _system?.Dispose();
            _systemTimer.Dispose();
            _saveSoon.Dispose();
            _checkSoon.Dispose();
            _studio?.Dispose();
            _notesWindow?.Dispose();
            _notes.Dispose();
            foreach (var companion in Companions) companion.Dispose();
            _dock.Dispose();
        }

        base.Dispose(disposing);
    }
}
