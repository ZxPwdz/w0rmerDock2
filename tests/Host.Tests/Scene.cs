using System.Runtime.InteropServices;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.Tests;

/// <summary>The dock and the panels, a window of another program over their left part, and one that is always on top.</summary>
internal sealed class Scene : IDisposable
{
    private readonly List<(IntPtr Window, string Name)> _names;
    private readonly Form _taskbar = new() { StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(0, 900, 1600, 40), ShowInTaskbar = false, TopMost = true };
    private readonly IntPtr _desktop = MakeDesktop();

    public Scene()
    {
        Panels = new DockWindow(Dock, behind: true) { Bounds = new Rectangle(0, 0, 1600, 900) };
        foreach (var window in (Form[])[Dock, Panels, Other, _taskbar]) window.Show();
        _names = [(Dock.Handle, "dock"), (Panels.Handle, "panels"), (Other.Handle, "other"), (_taskbar.Handle, "taskbar")];
        SinkDesktop();
    }

    public DockWindow Dock { get; } = new() { Bounds = new Rectangle(0, 700, 1600, 200) };
    public DockWindow Panels { get; }
    public DockWindow? Bar { get; private set; }
    public Form Other { get; } = new() { StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(0, 0, 600, 600), ShowInTaskbar = false };

    /// <summary>From the front to the back. Those that are always on top have an exclamation mark.</summary>
    private string Order
    {
        get
        {
            var order = new List<string>();
            for (var w = Win32.GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = Win32.GetWindow(w, Win32.GW_HWNDNEXT))
                order.AddRange(_names.Where(n => n.Window == w).Select(n => n.Name + (Win32.IsTopmost(w) ? "!" : "")));
            return string.Join(' ', order);
        }
    }

    public void Is(string order) => Assert.Equal(order, Order);

    public async Task Becomes(string order, bool orOnTop = false)
    {
        string Now() => orOnTop ? Order.Replace("!", "") : Order;
        for (var i = 0; i < 100 && Now() != order; i++) await Task.Delay(50);
        Assert.Equal(order, Now());
    }

    /// <summary>The bar at the top of the screen.</summary>
    public DockWindow AddBar()
    {
        Bar = new DockWindow(Dock) { Layer = DockLayer.Top, Bounds = new Rectangle(0, 0, 1600, 300) };
        Bar.Show();
        _names.Add((Bar.Handle, "bar"));
        return Bar;
    }

    public void RemoveTaskbar()
    {
        _taskbar.Dispose();
        _names.RemoveAll(n => n.Name == "taskbar");
    }

    public static void Put(IntPtr window, IntPtr place) => Win32.SetWindowPos(window, place, 0, 0, 0, 0, Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE);

    public void LiftDesktop()
    {
        // In front of all windows but those that are always on top. HWND_TOP does not get there from a program in the background.
        Put(_desktop, Win32.HWND_TOPMOST);
        Put(_desktop, Win32.HWND_NOTOPMOST);
        _names.Add((_desktop, "desktop"));
    }

    /// <summary>Back to the bottom, where its order does not count: the real one stays below everything, but not this one.</summary>
    public void SinkDesktop()
    {
        Put(_desktop, Win32.HWND_BOTTOM);
        _names.RemoveAll(n => n.Window == _desktop);
    }

    /// <summary>One like Explorer's: a window with another one for the icons in it.</summary>
    private static IntPtr MakeDesktop()
    {
        const string desktop = "Progman", icons = "SHELLDLL_DefView";
        const uint popup = 0x80000000, child = 0x40000000, visible = 0x10000000;
        foreach (var name in (string[])[desktop, icons])
        {
            var kind = new WNDCLASS { lpfnWndProc = NativeLibrary.GetExport(NativeLibrary.Load("user32.dll"), "DefWindowProcW"), lpszClassName = name };
            RegisterClass(ref kind); // it may be there already, from the test before
        }

        var made = CreateWindowEx(0, desktop, "", popup | visible, 0, 0, 1600, 900, 0, 0, 0, 0);
        CreateWindowEx(0, icons, "", child | visible, 0, 0, 1600, 900, made, 0, 0, 0);
        return made;
    }

    public void Dispose()
    {
        foreach (var window in (Form?[])[_taskbar, Other, Bar, Panels, Dock]) window?.Dispose();
        DestroyWindow(_desktop);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WNDCLASS
    {
        public uint style;
        public IntPtr lpfnWndProc;
        public int cbClsExtra, cbWndExtra;
        public IntPtr hInstance, hIcon, hCursor, hbrBackground;
        public string? lpszMenuName;
        public string lpszClassName;
    }

    [DllImport("user32.dll", EntryPoint = "RegisterClassW", CharSet = CharSet.Unicode)] private static extern ushort RegisterClass(ref WNDCLASS kind);
    [DllImport("user32.dll", EntryPoint = "CreateWindowExW", CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateWindowEx(uint exStyle, string kind, string name, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr data);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr window);
}
