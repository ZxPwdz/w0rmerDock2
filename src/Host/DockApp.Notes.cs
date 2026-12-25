using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Models;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>The notes: what the pages can ask about them, and the window they are written in.</summary>
public sealed partial class DockApp
{
    private const string NotesId = "notes", NotesWindowMemory = "window", NotesPageMemory = "page";

    private readonly NotesStore _notes;
    private NotesWindow? _notesWindow;
    private WebBridge? _notesPage;
    private bool _leaving;

    /// <summary>The page has loaded and listens. What it was to show before that waits here.</summary>
    private bool _notesListen;
    private readonly List<string> _notesToShow = [];

    private void ConnectNotes(WebBridge page)
    {
        page.On("notes.open", args => OpenNotes(args.Text("id")));
        page.On("notes.list", async _ => await Task.Run(_notes.List));
        page.On("notes.read", async args => await Task.Run(() => _notes.Read(args.Text("id")!)));
        page.On("notes.search", async args => await Task.Run(() => _notes.Search(args.Text("text")!)));
        page.On("notes.write", async args => await Task.Run(() => _notes.Write(args.Text("id")!, args.Text("text")!, DateTime.TryParse(args.Text("known"), null, DateTimeStyles.RoundtripKind, out var known) ? known : null)));
        page.On("notes.create", async args => await Task.Run(() => _notes.Create(args.Text("folder") ?? "", args.Text("name") ?? "", args.Text("text") ?? "")));
        page.On("notes.rename", args => Moved(_notes.Rename(args.Text("id")!, args.Text("name")!)));
        page.On("notes.move", args => Moved(_notes.Move(args.Text("id")!, args.Text("folder")!)));
        page.On("notes.delete", args => Moved(_notes.Delete(args.Text("id")!)));
        page.On("notes.restore", args => Moved(_notes.Restore(args.Text("id")!)));
        page.On("notes.emptyTrash", _ => _notes.EmptyTrash());
        page.On("notes.addFolder", args => _notes.AddFolder(args.Text("name")!));
        page.On("notes.renameFolder", args => Moved(_notes.RenameFolder(args.Text("folder")!, args.Text("name")!)));
        page.On("notes.removeFolder", args => Moved(_notes.RemoveFolder(args.Text("folder")!)));
        page.On("notes.picture", async args => await Task.Run(() => _notes.AddPicture(Convert.FromBase64String(args.Text("data")!), PictureExtension(args.Text("type")))));
        page.On("notes.reveal", args => _targets.Reveal(args.Text("id") is { } id ? Path.Combine(_notes.Folder, id) : _notes.Folder));
        page.On("link.open", args => OpenLink(args.Text("url")!));
    }

    /// <summary>A panel on the desktop that shows a note has to go along when it moves.</summary>
    private Dictionary<string, string> Moved(Dictionary<string, string> moved)
    {
        if (moved.Count == 0) return moved;
        if (Follow(_store.Current.Desk, moved)) ConfigChanged();
        NotesChanged();
        return moved;
    }

    private static string PictureExtension(string? type) => type switch
    {
        "image/png" => ".png", "image/jpeg" => ".jpg", "image/gif" => ".gif", "image/webp" => ".webp",
        _ => throw new ArgumentException($"A note can't show a picture of the kind {type}."),
    };

    /// <summary>In the browser, and only if it is an address for one: a note may come from anywhere.</summary>
    private static bool OpenLink(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var address) || address.Scheme is not ("http" or "https" or "mailto")) return false;
        Process.Start(new ProcessStartInfo(address.AbsoluteUri) { UseShellExecute = true })?.Dispose();
        return true;
    }

    /// <summary>For the hotkey: opens the notes, and puts them away again if they are what is being used.</summary>
    private void ToggleNotes()
    {
        if (_notesWindow is not null && ActiveForm == _notesWindow) _notesWindow.Close();
        else OpenNotes();
    }

    /// <param name="note">The id of the one to show, or "new". Without it, the notes are as they were left.</param>
    private async void OpenNotes(string? note = null)
    {
        if (_notesWindow is not null)
        {
            _leaving = false; // the window may be closing right now because of "Exit"
            _notesWindow.ComeForward();
            if (note is null) return;
            if (_notesListen) _notesPage!.Send("showNote", note);
            else _notesToShow.Add(note);
            return;
        }

        var window = _notesWindow = new NotesWindow(_icon);
        window.PutBack(_notes.Memory[NotesWindowMemory]?.Deserialize<WindowPlace>(DockJson.Options), _coverage.Bar.IsEmpty ? _dock.Bounds : _coverage.Bar);
        window.FormClosing += (_, e) =>
        {
            if (!e.Cancel) _notes.Remember(NotesWindowMemory, JsonSerializer.SerializeToNode(window.Place, DockJson.Options));
        };
        window.FormClosed += (_, _) =>
        {
            (_notesWindow, _notesPage, _notesListen) = (null, null, false);
            _notesToShow.Clear();
            WatchNotes();
            if (_leaving) ExitThread();
        };
        WatchNotes();
        await ShowPageAsync(window, "notes.html" + (note is null ? "" : "#" + Uri.EscapeDataString(note)), page =>
        {
            _notesPage = page;
            ConnectNotesWindow(window, page);
        });
        if (window.IsDisposed) return;
        window.Page.Settings.AreDefaultContextMenusEnabled = true; // the page keeps it to where text can be edited
        window.Page.ContextMenuRequested += KeepWhatEdits;
    }

    private void ConnectNotesWindow(NotesWindow window, WebBridge page)
    {
        object State() => new { maximized = window.WindowState == FormWindowState.Maximized, onTop = window.TopMost };
        void Ask() => page.Send("leaving", null);
        page.On("notes.memory", _ =>
        {
            // The page is starting. From now on there may be something to save.
            window.Leaving -= Ask;
            window.Leaving += Ask;
            _notesListen = true;
            _notesToShow.ForEach(note => page.Send("showNote", note));
            _notesToShow.Clear();
            return new { page = _notes.Memory[NotesPageMemory], window = State() };
        });
        page.On("notes.remember", args => _notes.Remember(NotesPageMemory, JsonNode.Parse(args.GetProperty("page").GetRawText())));
        page.On("window.minimize", _ => { window.WindowState = FormWindowState.Minimized; });
        page.On("window.maximize", _ => window.ToggleMaximized());
        page.On("window.pin", args => window.Pin(args.Flag("on")));
        page.On("window.size", _ => window.SizeFromTop());
        page.On("window.close", _ => window.Close());
        page.On("window.saved", _ => window.Saved());
        page.On("window.stay", _ => { _leaving = false; window.Stay(); });
        window.StateChanged += () => page.Send("window", State());

        var crashes = new Queue<DateTime>();
        window.Page.ProcessFailed += (_, e) =>
        {
            // One that only hangs may come round, and it has text that nobody has saved yet.
            if (!Failed("notes.html", e) || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) return;
            window.Leaving -= Ask; // there is nobody left to answer
            _notesListen = false;
            window.BeginInvoke(TooOften(crashes) ? window.CloseNow : window.Page.Reload);
        };
    }

    /// <summary>The menu for text is the browser's own, spelling included, but only the part that has to do with writing.</summary>
    private static void KeepWhatEdits(object? sender, CoreWebView2ContextMenuRequestedEventArgs e)
    {
        for (var i = e.MenuItems.Count - 1; i >= 0; i--)
        {
            var item = e.MenuItems[i];
            var line = item.Kind == CoreWebView2ContextMenuItemKind.Separator;
            var doubled = line && (i == e.MenuItems.Count - 1 || i == 0 || e.MenuItems[i - 1].Kind == CoreWebView2ContextMenuItemKind.Separator);
            if (doubled || (!line && NotForNotes.Contains(item.Name))) e.MenuItems.RemoveAt(i);
        }
    }

    private static readonly HashSet<string> NotForNotes =
    [
        "back", "forward", "reload", "saveAs", "print", "share", "webSelect", "webCapture", "inspectElement", "openLinkInNewWindow", "saveLinkAs",
        "saveImageAs", "copyImageLocation", "createQrCode", "other",
    ];

    /// <summary>A panel shows a note, or the latest ones to choose from. Both have to stay as they really are.</summary>
    private void WatchNotes() => _notes.Watch(_notesWindow is not null || _store.Current.Desk.Any(p => p.Kind == "note"));
}
