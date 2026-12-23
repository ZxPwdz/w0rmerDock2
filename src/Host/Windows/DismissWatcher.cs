using System.Runtime.InteropServices;
using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>
/// While a folder or menu is open: notices a click anywhere outside the dock, or the Esc key, without taking focus
/// away from the program you are working in.
/// </summary>
internal sealed class DismissWatcher : NativeWindow, IDisposable
{
    private const int EscId = 1;
    private readonly Form _dock;
    private readonly Action<bool> _dismiss;
    private readonly HookProc _callback; // kept alive for as long as the hook is
    private IntPtr _hook;

    /// <param name="dismiss">Told whether it was the key.</param>
    public DismissWatcher(Form dock, Action<bool> dismiss)
    {
        _dock = dock;
        _dismiss = dismiss;
        _callback = OnMouse;
        CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
    }

    public void Watch(bool on)
    {
        if (on == (_hook != IntPtr.Zero)) return;
        if (on)
        {
            _hook = SetWindowsHookEx(WH_MOUSE_LL, _callback, GetModuleHandle(null), 0);
            RegisterHotKey(Handle, EscId, 0, (uint)Keys.Escape);
        }
        else
        {
            UnhookWindowsHookEx(_hook);
            UnregisterHotKey(Handle, EscId);
            _hook = IntPtr.Zero;
        }
    }

    private IntPtr OnMouse(int code, IntPtr message, IntPtr data)
    {
        // Every mouse move in Windows passes through here, so leave quickly.
        if (code >= 0 && (int)message is Win32.WM_LBUTTONDOWN or Win32.WM_RBUTTONDOWN or Win32.WM_MBUTTONDOWN)
        {
            var point = Marshal.PtrToStructure<Win32.POINT>(data);
            if (Win32.GetAncestor(Win32.WindowFromPoint(point), Win32.GA_ROOT) != _dock.Handle) _dock.BeginInvoke(_dismiss, false);
        }

        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Win32.WM_HOTKEY) _dismiss(true);
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        Watch(false);
        DestroyHandle();
    }

    private const int WH_MOUSE_LL = 14;

    private delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);

    [DllImport("user32.dll", EntryPoint = "SetWindowsHookExW")]
    private static extern IntPtr SetWindowsHookEx(int kind, HookProc callback, IntPtr module, uint thread);

    [DllImport("user32.dll")] private static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] private static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
    [DllImport("kernel32.dll", EntryPoint = "GetModuleHandleW", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string? name);
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hwnd, int id);
}
