using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>
/// The slim bar at the top of the screen, with what is open. It is always in front, and other windows keep below it as they
/// keep above the taskbar, unless it hides itself.
/// </summary>
public sealed partial class DockApp
{
    /// <summary>Room for the bar and a menu below it, and for what keeps the bar and the windows apart.</summary>
    private const int TopHeight = 460, BelowTop = 3;

    private Top? _top;

    private sealed class Top(DockWindow window) : Companion("top", window)
    {
        public ReservedStrip Strip { get; } = new(window);

        /// <summary>It has slid away.</summary>
        public bool Away { get; set; }

        public override bool Rests => Away || base.Rests;

        public override string Farewell => "The bar at the top keeps failing, so it is off for now. Start the dock again to bring it back.";

        public override void StartOver()
        {
            base.StartOver();
            Away = false;
        }

        public override void Dispose()
        {
            Strip.Dispose(); // it needs the window for that
            base.Dispose();
        }
    }

    private void ApplyTop()
    {
        if (_store.Current.Top.On) OpenTop();
        else if (_top is not null) _dock.BeginInvoke(CloseIfOff); // it may have been switched off in its own menu
        ReserveTop();

        void CloseIfOff()
        {
            if (!_store.Current.Top.On && _top is { } top) CloseCompanion(top);
        }
    }

    private void OpenTop()
    {
        if (_top is not null || !CanOpen("top")) return;
        var window = new DockWindow(_dock) { Text = "w0rmerDock bar", Icon = _icon, Layer = DockLayer.Top };
        var top = _top = new Top(window);
        window.ScreenChanged += () =>
        {
            top.Strip.Refresh();
            PlaceTop();
            RefreshWallpaper(top);
        };
        top.Strip.Moved += PlaceTop;
        top.Strip.FullscreenChanged += top.Coverage.Look;
        top.Coverage.Changed += () => window.StepAside = top.Coverage.Fullscreen;
        PlaceTop();
        OpenCompanion(top, page => ConnectBar(page, window, top.Coverage, away => top.Away = away, ReserveTop));
    }

    /// <summary>
    /// The strip reaches from the edge of the screen to a little below the bar, wherever its page has drawn that. Every
    /// change of it moves the windows of all programs, so it does not follow the thin line that is left of a hidden bar:
    /// that one is at the very edge.
    /// </summary>
    private void ReserveTop()
    {
        if (_top is not { } top) return;
        if (_store.Current.Top.AutoHide) top.Strip.Height = 0;
        else if (top.Coverage.Areas is [{ Top: > 0 } bar]) top.Strip.Height = bar.Bottom + (int)Math.Ceiling(BelowTop * top.Window.DeviceDpi / 96.0);
    }

    private void PlaceTop()
    {
        if (_top is not { } top) return;
        var free = WorkArea;
        // The work area begins below the strip, and the bar belongs on it.
        var edge = top.Strip.Place.IsEmpty ? free.Top : top.Strip.Place.Top;
        top.Window.Bounds = new Rectangle(free.X, edge, free.Width, Math.Min(free.Bottom - edge, (int)(TopHeight * top.Window.DeviceDpi / 96.0)));
    }
}
