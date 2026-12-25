using System.Text.Json;
using W0rmerDock.Models;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>
/// The panels on the desktop. Their window covers the whole work area and lies right behind the dock. Without any panels
/// there is none.
/// </summary>
public sealed partial class DockApp
{
    private Desk? _desk;

    private sealed class Desk(DockWindow window) : Companion("desk", window)
    {
        /// <summary>Something can be seen, if only the message that a panel was removed.</summary>
        public bool Drawn { get; set; }

        /// <summary>What it gets readings of right now.</summary>
        public Measures Sees { get; set; }

        /// <summary>The drives as the page knows them.</summary>
        public IReadOnlyList<DriveReading>? Drives { get; set; }

        /// <summary>The notes have changed while nobody could see the panels.</summary>
        public bool MissedNotes { get; set; }

        public override string Farewell => "The panels on the desktop keep failing, so they are off for now. Start the dock again to bring them back.";

        public override void StartOver()
        {
            base.StartOver();
            (Sees, Drives, MissedNotes) = (Measures.None, null, false);
        }
    }

    /// <summary>The window opens for the first panel and closes after the last one.</summary>
    private void ApplyDesk()
    {
        WatchNotes();
        if (_store.Current.Desk.Count > 0) OpenDesk();
        else if (_desk is { Drawn: false }) _dock.BeginInvoke(CloseIfEmpty); // the page may be in the middle of a call

        void CloseIfEmpty()
        {
            if (_store.Current.Desk.Count == 0 && _desk is { Drawn: false } desk) CloseCompanion(desk);
        }
    }

    private void OpenDesk()
    {
        if (_desk is not null || !CanOpen("desk")) return;
        var window = new DockWindow(_dock, behind: true) { Text = "w0rmerDock panels", Icon = _icon, Bounds = WorkArea };
        var desk = _desk = new Desk(window);
        window.DrivesChanged += () => _system?.DrivesChanged();
        window.ScreenChanged += () =>
        {
            window.Bounds = WorkArea;
            RefreshWallpaper(desk);
        };
        desk.Coverage.Changed += () => { if (desk is { MissedNotes: true, Coverage.Hidden: false }) NotesChanged(); };
        OpenCompanion(desk, page => ConnectDesk(desk, page));
    }

    private void ConnectDesk(Desk desk, WebBridge page)
    {
        page.On("desk.areas", args =>
        {
            Rectangle[] Areas(string name) => [.. args.Read<double[][]>(name).Select(r => ToPixels(desk.Window, r))];
            var drawn = Areas("rects");
            desk.Window.SetSolidAreas(drawn);
            // Only a panel that is being dragged needs all of the window.
            desk.Window.SetDragging(Array.Exists(drawn, r => r.Width > desk.Window.Width - 3 && r.Height > desk.Window.Height - 3));
            desk.Drawn = drawn.Length > 0;
            desk.Coverage.Areas = Areas("panels");
            desk.Coverage.Look();
            if (!desk.Drawn) ApplyDesk();
        });
        page.On("desk.menu", args =>
        {
            var open = args.TryGetProperty("at", out var at) && at.ValueKind == JsonValueKind.Array;
            desk.Window.SetMenu(open ? ToPixels(desk.Window, args.Read<double[]>("at")) : null);
            desk.Coverage.Look();
        });
    }

    private static Measures DeskShows(DockConfig config) => config.Desk.Aggregate(Measures.None, (all, panel) => all | panel.Kind switch
    {
        "system" => Measures.Load | Measures.Graphics,
        "network" => Measures.Network,
        "drives" => Measures.Drives,
        _ => Measures.None,
    });

    /// <summary>The panels are told once somebody can see them.</summary>
    private void NotesChanged()
    {
        TellOthers(_desk?.Page, "notes", null);
        if (_desk is not { Page: { } page } desk) return;
        desk.MissedNotes = desk.Rests;
        if (!desk.MissedNotes) page.Send("notes", null);
    }

    /// <summary>
    /// Keeps the panels with the notes they show. One that was deleted keeps its old name there: the panel says that it is
    /// gone, and shows it again as soon as it is restored.
    /// </summary>
    /// <returns>Whether a panel had to change.</returns>
    internal static bool Follow(IEnumerable<DeskPanel> panels, Dictionary<string, string> moved)
    {
        var changed = false;
        foreach (var panel in panels.Where(p => p.Note is not null))
        {
            var now = moved.FirstOrDefault(m => m.Key.Equals(panel.Note, StringComparison.OrdinalIgnoreCase)).Value;
            if (now is null || now.StartsWith(".trash/", StringComparison.OrdinalIgnoreCase)) continue;
            (panel.Note, changed) = (now, true);
        }

        return changed;
    }
}
