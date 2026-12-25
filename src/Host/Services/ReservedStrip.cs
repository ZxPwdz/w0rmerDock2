using System.Runtime.InteropServices;
using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <summary>
/// Keeps a strip at the upper edge of the main screen free for a window there, the way the taskbar does it for itself:
/// other windows end below it when they are maximised or snapped, and the desktop's icons begin there.
///
/// Explorer hands the strips out, and moves every window on the screen for that. So it only hears of ours when there is
/// something new: the first time, and if it has another place for it than before.
/// </summary>
public sealed class ReservedStrip : NativeWindow, IDisposable
{
    /// <summary>SHAppBarMessage. The tests bring their own, or they would move the windows of whoever runs them.</summary>
    internal delegate nuint Ask(uint message, ref AppBar about);

    [StructLayout(LayoutKind.Sequential)]
    internal struct AppBar
    {
        public int Size;
        public IntPtr Window;
        public int News;
        public int Edge;
        public Win32.RECT Strip;
        public IntPtr Data;
    }

    internal const uint ABM_NEW = 0, ABM_REMOVE = 1, ABM_QUERYPOS = 2, ABM_SETPOS = 3, ABM_ACTIVATE = 6, ABM_WINDOWPOSCHANGED = 9;
    internal const int ABN_POSCHANGED = 1, ABN_FULLSCREENAPP = 2, ABE_TOP = 1;

    private static readonly int News = Win32.RegisterWindowMessage("w0rmerDock strip");
    private static readonly int ExplorerStarted = Win32.RegisterWindowMessage("TaskbarCreated");

    private readonly Ask _explorer;
    private Rectangle _wanted;
    private bool _registered;
    private int _height;

    public ReservedStrip(Form window) : this(window, SHAppBarMessage) { }

    internal ReservedStrip(Form window, Ask explorer)
    {
        _explorer = explorer;
        AssignHandle(window.Handle); // the window is told what changes, and this listens in
        AppDomain.CurrentDomain.UnhandledException += OnFatal;
    }

    /// <summary>In pixels. With 0 there is none.</summary>
    public int Height
    {
        get => _height;
        set
        {
            if (_height == value) return;
            _height = value;
            Refresh();
        }
    }

    /// <summary>Where it is, which is below a taskbar that is at the top as well. Empty as long as there is none.</summary>
    public Rectangle Place { get; private set; }

    public event Action? Moved;

    /// <summary>A program has begun to fill the whole screen, or has stopped.</summary>
    public event Action? FullscreenChanged;

    /// <summary>Asks where it can be, and only takes it if that is not where it is already.</summary>
    public void Refresh()
    {
        if (_height <= 0)
        {
            GiveBack();
            return;
        }

        // Without Explorer there is nobody to ask. It says when it is back.
        if (!_registered && !(_registered = Send(ABM_NEW).Done)) return;
        var free = Send(ABM_QUERYPOS, new Rectangle(0, 0, SystemInformation.PrimaryMonitorSize.Width, _height)).Strip;
        free.Height = _height; // it only pushes the upper edge down
        if (free == _wanted) return;
        _wanted = free;
        Place = Send(ABM_SETPOS, free).Strip;
        Moved?.Invoke();
    }

    private void GiveBack()
    {
        if (!_registered) return;
        Send(ABM_REMOVE);
        Forget();
        Moved?.Invoke();
    }

    private void Forget() => (_registered, _wanted, Place) = (false, default, default);

    private (bool Done, Rectangle Strip) Send(uint message, Rectangle r = default)
    {
        var about = new AppBar
        {
            Size = Marshal.SizeOf<AppBar>(), Window = Handle, News = News, Edge = ABE_TOP,
            Strip = new Win32.RECT { Left = r.Left, Top = r.Top, Right = r.Right, Bottom = r.Bottom },
        };
        var done = _explorer(message, ref about) != 0;
        return (done, Rectangle.FromLTRB(about.Strip.Left, about.Strip.Top, about.Strip.Right, about.Strip.Bottom));
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == News)
        {
            if (m.WParam == ABN_POSCHANGED) Refresh(); // the taskbar has moved, or another strip has come or gone
            else if (m.WParam == ABN_FULLSCREENAPP) FullscreenChanged?.Invoke();
        }
        else if (m.Msg == ExplorerStarted)
        {
            Forget(); // as it has
            Refresh();
        }
        else if (m.Msg == Win32.WM_DESTROY)
        {
            Height = 0;
        }

        base.WndProc(ref m);
        if (!_registered) return;
        // It wants to hear of these two from everybody who has a strip.
        if (m.Msg == Win32.WM_ACTIVATE) Send(ABM_ACTIVATE);
        else if (m.Msg == Win32.WM_WINDOWPOSCHANGED && HasMoved(m.LParam)) Send(ABM_WINDOWPOSCHANGED);
    }

    /// <summary>Not if only the shape of the window is another one, as with every menu that opens.</summary>
    private static bool HasMoved(IntPtr position)
    {
        const uint still = Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOZORDER;
        return (Marshal.PtrToStructure<Win32.WINDOWPOS>(position).flags & still) != still;
    }

    /// <summary>Explorer does not notice for a while that a program is gone, and its strip would stay behind.</summary>
    private void OnFatal(object sender, UnhandledExceptionEventArgs e) => Send(ABM_REMOVE);

    public void Dispose()
    {
        AppDomain.CurrentDomain.UnhandledException -= OnFatal;
        Moved = null;
        GiveBack();
        ReleaseHandle();
    }

    [DllImport("shell32.dll")] private static extern nuint SHAppBarMessage(uint message, ref AppBar about);
}
