using Microsoft.Web.WebView2.Core;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>
/// What comes along with the dock: the panels on the desktop, and the bar at the top of the screen. Each is a page of its own
/// in a window like the dock's. It is only there while the settings ask for it, and rests on its own while nobody can see it.
/// </summary>
public sealed partial class DockApp
{
    private readonly HashSet<string> _givenUp = [];

    private IEnumerable<Companion> Companions => new Companion?[] { _desk, _top }.OfType<Companion>();

    private abstract class Companion(string name, DockWindow window) : IDisposable
    {
        /// <summary>Its page is called that, and so is the picture of the wallpaper behind its window.</summary>
        public string Name { get; } = name;

        public DockWindow Window { get; } = window;
        public CoverageWatcher Coverage { get; } = new(window);
        public WallpaperService Wallpaper { get; } = new();
        public Queue<DateTime> Crashes { get; } = new();
        public WebBridge? Page { get; set; }

        /// <summary>The page has loaded and listens.</summary>
        public bool Ready { get; private set; }

        public bool WantsWallpaper { get; set; }

        public virtual bool Rests => !Ready || Coverage.Hidden;

        /// <summary>What to tell somebody whose page keeps failing.</summary>
        public abstract string Farewell { get; }

        /// <summary>A page has just loaded. It knows nothing of what the one before it did.</summary>
        public virtual void StartOver()
        {
            Lose();
            Ready = true;
        }

        /// <summary>The page is gone, and all that was open on it.</summary>
        public void Lose()
        {
            (Ready, WantsWallpaper) = (false, false);
            Window.SetMenu(null);
            Window.SetDragging(false);
        }

        public virtual void Dispose()
        {
            Coverage.Dispose();
            Window.Dispose();
        }
    }

    /// <summary>Not before the web engine is there, as the tray's menu is, and not if it only keeps failing.</summary>
    private bool CanOpen(string companion) => _environment is not null && !_givenUp.Contains(companion);

    /// <param name="connect">Adds the calls that only its page has.</param>
    private async void OpenCompanion(Companion companion, Action<WebBridge> connect)
    {
        var window = companion.Window;
        try
        {
            window.Dismissed += byKey => companion.Page?.Send("dismiss", byKey ? "key" : "click");
            companion.Coverage.Changed += () => OnSeenOrHidden(companion);
            await window.InitializeAsync(_environment);
            if (window.IsDisposed) return; // not needed any more already
            var page = companion.Page = Connect(window.PostJson, page =>
            {
                ConnectCompanion(companion, page);
                connect(page);
            });
            window.PageMessage += page.Receive;
            window.Page!.ProcessFailed += (_, e) => OnCompanionFailed(companion, e);
            _content.Attach(window.Page);
            window.Show();
            window.Page.Navigate($"{ContentServer.Origin}/{companion.Name}.html");
        }
        catch (Exception ex)
        {
            if (!Companions.Contains(companion)) return;
            Log.Write($"Could not show {companion.Name}.html: {ex}");
            GiveUp(companion);
        }
    }

    private void CloseCompanion(Companion companion)
    {
        if (_desk == companion) _desk = null;
        if (_top == companion) _top = null;
        if (companion.Page is { } page) _pages.Remove(page);
        companion.Dispose();
        RestOrWake();
    }

    private void ConnectCompanion(Companion companion, WebBridge page)
    {
        page.On("init", _ =>
        {
            companion.StartOver();
            _dock.BeginInvoke(RestOrWake); // whatever it shows comes right after this answer
            return Snapshot(companion.Coverage.Hidden, notice: null); // a notice is for the dock to show
        });
        page.On("wallpaper.get", _ =>
        {
            companion.WantsWallpaper = true;
            companion.Wallpaper.Update(companion.Window.Bounds);
            return WallpaperOf(companion);
        });
    }

    private void OnSeenOrHidden(Companion companion)
    {
        companion.Page?.Send("state", new { paused = companion.Coverage.Hidden });
        RestOrWake();
        if (!companion.Coverage.Hidden) RefreshWallpaper(companion); // a slideshow may have moved on in the meantime
    }

    private static string? WallpaperOf(Companion companion) => UrlOf(companion.Wallpaper, "wallpaper/" + companion.Name);

    private static void RefreshWallpaper(Companion companion)
    {
        if (companion.WantsWallpaper && companion.Wallpaper.Update(companion.Window.Bounds)) companion.Page?.Send("wallpaper", WallpaperOf(companion));
    }

    private void OnCompanionFailed(Companion companion, CoreWebView2ProcessFailedEventArgs e)
    {
        if (!Failed($"{companion.Name}.html", e) || !Companions.Contains(companion)) return;
        companion.Lose();
        companion.Window.SetSolidAreas([]);
        RestOrWake();
        if (TooOften(companion.Crashes)) _dock.BeginInvoke(() => GiveUp(companion));
        else _dock.BeginInvoke(() => companion.Window.Page?.Reload());
    }

    private void GiveUp(Companion companion)
    {
        if (!Companions.Contains(companion)) return;
        Log.Write($"No {companion.Name}.html until the next start.");
        _givenUp.Add(companion.Name);
        CloseCompanion(companion);
        TellDock("toast", companion.Farewell);
    }
}
