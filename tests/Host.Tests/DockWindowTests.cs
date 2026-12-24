using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

/// <summary>The real window with the real web engine. Nothing of it can be seen, because it has no solid areas.</summary>
public sealed class DockWindowTests
{
    [Fact]
    public void Tools_that_minimise_everything_do_not_blank_the_dock() => UiThread.Run(async () =>
    {
        using var sandbox = new Sandbox();
        var dock = new DockWindow { Bounds = new Rectangle(0, 0, 400, 200) };
        Process? browser = null;
        try
        {
            await dock.InitializeAsync(await CoreWebView2Environment.CreateAsync(null, sandbox.Paths.WebView));
            dock.Show();
            dock.Page!.NavigateToString("A dock");
            browser = Process.GetProcessById((int)dock.Page.BrowserProcessId);
            var bounds = dock.Bounds;
            var engine = IntPtr.Zero;
            for (var i = 0; i < 100 && engine == IntPtr.Zero; i++, await Task.Delay(50)) engine = FindEngineWindow(browser.Id);
            Assert.True(engine != IntPtr.Zero, "The web engine has no invisible window any more. Then EngineWindow.cs can go.");

            foreach (var window in (IntPtr[])[engine, dock.Handle])
            {
                Win32.ShowWindow(window, 6); // minimise
                await Task.Delay(600);
                Assert.False(Win32.IsIconic(window));
                Assert.Equal("false", await dock.Page.ExecuteScriptAsync("document.hidden"));
                Assert.Equal(bounds, dock.Bounds);
            }
        }
        finally
        {
            dock.Dispose();
            browser?.WaitForExit(5000); // it holds on to files in the sandbox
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
