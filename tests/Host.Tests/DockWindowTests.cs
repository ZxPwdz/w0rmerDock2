using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

/// <summary>The real window with the real web engine. Nothing of it can be seen, because it has no solid areas.</summary>
public sealed class DockWindowTests
{
    [Fact]
    public void Tools_that_minimise_everything_do_not_blank_the_dock() => WithDock(async (dock, browser) =>
    {
        var bounds = dock.Bounds;
        var engine = IntPtr.Zero;
        for (var i = 0; i < 100 && engine == IntPtr.Zero; i++, await Task.Delay(50)) engine = FindEngineWindow(browser);
        Assert.True(engine != IntPtr.Zero, "The web engine has no invisible window any more. Then EngineWindow.cs can go.");

        foreach (var window in (IntPtr[])[engine, dock.Handle])
        {
            Win32.ShowWindow(window, 6); // minimise
            await Task.Delay(600);
            Assert.False(Win32.IsIconic(window));
            Assert.Equal("false", await dock.Page!.ExecuteScriptAsync("document.hidden"));
            Assert.Equal(bounds, dock.Bounds);
        }
    });

    [Fact]
    public void The_page_hears_the_mouse_wheel_and_whether_Ctrl_is_held() => WithDock(async (dock, _) =>
    {
        await dock.Page!.ExecuteScriptAsync("heard = []; addEventListener('wheel', (e) => heard.push(`${e.ctrlKey ? 'Ctrl ' : ''}${e.deltaY < 0 ? 'up' : 'down'}`)); drawn = 0; requestAnimationFrame(function next() { drawn++; requestAnimationFrame(next); })");
        // The web engine throws away what arrives before the page was first drawn, as nobody can have meant it.
        for (var i = 0; i < 100 && int.Parse(await dock.Page.ExecuteScriptAsync("drawn")) < 3; i++) await Task.Delay(50);
        var at = dock.PointToScreen(new Point(60, 40));
        var heard = "[]";
        foreach (var (turn, keys) in new[] { (120, 8), (-120, 8), (-120, 0) }) // 8: Ctrl
        {
            var before = heard;
            UiThread.SendMessage(dock.Handle, Win32.WM_MOUSEWHEEL, (turn << 16) | keys, (at.Y << 16) | (at.X & 0xFFFF));
            // One after the other: the web engine adds up what arrives before it has drawn again.
            for (var i = 0; i < 100 && heard == before; i++, await Task.Delay(50)) heard = await dock.Page.ExecuteScriptAsync("heard");
        }

        Assert.Equal("""["Ctrl up","Ctrl down","down"]""", heard);
    });

    [Fact]
    public void Only_Windows_shutting_down_can_close_the_dock_from_outside() => WithDock(async (dock, _) =>
    {
        var (closed, dismissed) = (false, 0);
        dock.FormClosed += (_, _) => closed = true;
        dock.Dismissed += _ => dismissed++;

        UiThread.SendMessage(dock.Handle, 0x0010, 0, 0); // WM_CLOSE, from a tool that closes everything
        UiThread.SendMessage(dock.Handle, 0x0112, 0xF060, 0); // SC_CLOSE, from Alt+F4
        Assert.False(closed);
        Assert.Equal(2, dismissed);
        Assert.Equal("1", await dock.Page!.ExecuteScriptAsync("1"));

        Assert.Equal(1, (int)UiThread.SendMessage(dock.Handle, 0x0011, 0, 0)); // WM_QUERYENDSESSION: nothing stands in the way
        Assert.Equal(2, dismissed);
    });

    /// <summary>Hands over a dock with an empty page in it, and the process its web engine runs in.</summary>
    private static void WithDock(Func<DockWindow, int, Task> test) => UiThread.Run(async () =>
    {
        using var sandbox = new Sandbox();
        var dock = new DockWindow { Bounds = new Rectangle(0, 0, 400, 200) };
        Process? browser = null;
        try
        {
            await dock.InitializeAsync(await CoreWebView2Environment.CreateAsync(null, sandbox.Paths.WebView));
            dock.Show();
            var loaded = new TaskCompletionSource();
            dock.Page!.NavigationCompleted += (_, _) => loaded.TrySetResult();
            dock.Page.NavigateToString("A dock");
            await loaded.Task;
            browser = Process.GetProcessById((int)dock.Page.BrowserProcessId);
            await test(dock, browser.Id);
        }
        finally
        {
            dock.Dispose();
            browser?.WaitForExit(30000); // it holds on to files in the sandbox, and takes its time on a busy computer
        }
    });

    private static IntPtr FindEngineWindow(int browser)
    {
        for (var w = Win32.GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = Win32.GetWindow(w, Win32.GW_HWNDNEXT))
        {
            Win32.GetWindowThreadProcessId(w, out var process);
            if (process == browser && Win32.IsWindowVisible(w)
                && Win32.GetLayeredWindowAttributes(w, out _, out var opacity, out _) && opacity == 0) return w;
        }

        return IntPtr.Zero;
    }
}
