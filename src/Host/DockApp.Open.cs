using System.Runtime.CompilerServices;
using W0rmerDock.Models;
using W0rmerDock.Native;
using W0rmerDock.Services;
using W0rmerDock.Windows;

namespace W0rmerDock;

/// <summary>The open windows: what every page can do with them, and which ones are told when something changes.</summary>
public sealed partial class DockApp
{
    private readonly OpenWindows _open = new();
    private readonly ConditionalWeakTable<WebBridge, IReadOnlyList<OpenApp>> _toldOpen = [];

    private void ConnectOpen(WebBridge page)
    {
        page.On("open.list", async _ => await _open.ListAsync());
        page.On("open.show", args => _open.Show(args.GetProperty("window").GetInt64()));
        page.On("open.close", args => _open.Close(args.Read<long[]>("windows")));
        page.On("open.another", args => _open.Program(args.Text("app")!) is { } program ? _targets.Open(new DockItem { Name = program.Name, Target = program.Target }) : null);
        page.On("open.keep", async args => _open.Program(args.Text("app")!) is { } program ? await KeepAsync(program) : null);
    }

    /// <summary>Whether some of what is open may show on the dock, and somebody can see it.</summary>
    private bool DockShowsOpen => !_away && !_coverage.Hidden && (_store.Current.Open.Others || _store.Current.Open.Apps.Any(app => app.Show));

    partial void FollowOpenWindows()
    {
        _open.Followed = DockShowsOpen || _top is { Rests: false };
        TellOpen();
    }

    /// <summary>Only tells those that can be seen and don't know yet. The others get the latest when they wake up.</summary>
    private void TellOpen()
    {
        if (DockShowsOpen) TellPage(_dockPage);
        if (_top is { Rests: false } top) TellPage(top.Page);

        void TellPage(WebBridge? page)
        {
            if (page is null || (_toldOpen.TryGetValue(page, out var told) && told == _open.List)) return;
            _toldOpen.AddOrUpdate(page, _open.List);
            page.Send("open", _open.List);
        }
    }

    /// <summary>
    /// An icon for the program. It gets the shortcut from the Start menu if there is one: some programs lie in a folder with
    /// their version in its name, and their file is gone after the next update.
    /// </summary>
    private async Task<DockItem> KeepAsync(OpenProgram program)
    {
        var target = program.Target;
        if (program.Window.StoreId is null)
        {
            var search = ShellInterop.OnShellThread(() => _targets.ShortcutTo(program, StartMenu.AllShortcuts()));
            // One of them may lead to a drive that has to wake up first.
            if (await Task.WhenAny(search, Task.Delay(TimeSpan.FromSeconds(4))) == search) target = await search ?? target;
        }

        return await _targets.CreateItemAsync(new DroppedItem(target, program.Name));
    }
}
