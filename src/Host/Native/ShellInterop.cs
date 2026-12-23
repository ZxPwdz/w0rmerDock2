using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

namespace W0rmerDock.Native;

/// <summary>Icons and shortcuts, straight from the Windows shell.</summary>
internal static class ShellInterop
{
    // ---- icons ---------------------------------------------------------------------------------------------------

    /// <summary>
    /// The icon Explorer would show for anything it can name: a program, shortcut, file, folder or shell place.
    /// Null when the shell does not know it.
    /// </summary>
    public static Bitmap? LoadIcon(string name, int size)
    {
        var iid = typeof(IShellItemImageFactory).GUID;
        if (SHCreateItemFromParsingName(name, IntPtr.Zero, in iid, out var item) != 0) return null;
        try
        {
            const int iconOnly = 0x4, biggerIsFine = 0x1;
            if (((IShellItemImageFactory)item).GetImage(new SIZE { cx = size, cy = size }, iconOnly | biggerIsFine, out var bitmap) != 0)
                return null;
            try { return CopyWithAlpha(bitmap); }
            finally { Win32.DeleteObject(bitmap); }
        }
        finally
        {
            Marshal.ReleaseComObject(item);
        }
    }

    /// <summary>Image.FromHbitmap throws transparency away, so read the pixels directly.</summary>
    private static Bitmap? CopyWithAlpha(IntPtr source)
    {
        if (GetObject(source, Marshal.SizeOf<BITMAP>(), out var info) == 0) return null;
        var copy = new Bitmap(info.bmWidth, info.bmHeight, PixelFormat.Format32bppPArgb);
        var pixels = copy.LockBits(new Rectangle(Point.Empty, copy.Size), ImageLockMode.WriteOnly, copy.PixelFormat);
        var header = new BITMAPINFOHEADER
        {
            biSize = Marshal.SizeOf<BITMAPINFOHEADER>(),
            biWidth = info.bmWidth,
            biHeight = -info.bmHeight, // top row first
            biPlanes = 1,
            biBitCount = 32,
        };
        var screen = GetDC(IntPtr.Zero);
        var rows = GetDIBits(screen, source, 0, (uint)info.bmHeight, pixels.Scan0, ref header, 0);
        ReleaseDC(IntPtr.Zero, screen);
        copy.UnlockBits(pixels);
        if (rows != 0) return copy;
        copy.Dispose();
        return null;
    }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItemImageFactory
    {
        [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap);
    }

    [StructLayout(LayoutKind.Sequential)] private struct SIZE { public int cx, cy; }

    [StructLayout(LayoutKind.Sequential)] private struct BITMAP
    {
        public int bmType, bmWidth, bmHeight, bmWidthBytes;
        public ushort bmPlanes, bmBitsPixel;
        public IntPtr bmBits;
    }

    [StructLayout(LayoutKind.Sequential)] private struct BITMAPINFOHEADER
    {
        public int biSize, biWidth, biHeight;
        public short biPlanes, biBitCount;
        public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHCreateItemFromParsingName(
        string name, IntPtr context, in Guid iid, [MarshalAs(UnmanagedType.Interface)] out object item);

    [DllImport("gdi32.dll", EntryPoint = "GetObjectW")]
    private static extern int GetObject(IntPtr handle, int size, out BITMAP info);

    [DllImport("gdi32.dll")]
    private static extern int GetDIBits(IntPtr dc, IntPtr bitmap, uint start, uint lines, IntPtr bits, ref BITMAPINFOHEADER info, uint usage);

    [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hwnd, IntPtr dc);

    // ---- shortcuts -----------------------------------------------------------------------------------------------

    /// <summary>
    /// The file a .lnk points to. Empty for shortcuts to shell places such as This PC, which have no file.
    /// </summary>
    public static string ReadShortcutTarget(string path)
    {
        var link = (IShellLinkW)new ShellLink();
        try
        {
            ((IPersistFile)link).Load(path, 0);
            var target = new StringBuilder(32 * 1024);
            link.GetPath(target, target.Capacity, IntPtr.Zero, 0);
            return Environment.ExpandEnvironmentVariables(target.ToString());
        }
        finally
        {
            Marshal.ReleaseComObject(link);
        }
    }

    /// <summary>Writes a .lnk. Used by the tests to build known shortcuts.</summary>
    public static void WriteShortcut(string path, string target)
    {
        var link = (IShellLinkW)new ShellLink();
        try
        {
            link.SetPath(target);
            ((IPersistFile)link).Save(path, true);
        }
        finally
        {
            Marshal.ReleaseComObject(link);
        }
    }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    private class ShellLink;

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLinkW
    {
        [PreserveSig] int GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr findData, uint flags);
        void GetIDList(out IntPtr id);
        void SetIDList(IntPtr id);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int max);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr hwnd, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool AllowSetForegroundWindow(int process);

    /// <summary>Shell icon and shortcut code expects a single-threaded apartment, which pool threads are not.</summary>
    public static Task<T> OnShellThread<T>(Func<T> work)
    {
        var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { done.SetResult(work()); }
            catch (Exception ex) { done.SetException(ex); }
        }) { IsBackground = true, Name = "shell" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task;
    }
}
