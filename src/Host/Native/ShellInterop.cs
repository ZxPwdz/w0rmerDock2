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
    /// The icon Explorer would show for anything it can name: a program, shortcut, file, folder or shell place. With
    /// "preview", photos and films show what is in them instead. Null when the shell does not know it.
    /// </summary>
    public static Bitmap? LoadIcon(string name, int size, bool preview = false)
    {
        var iid = typeof(IShellItemImageFactory).GUID;
        if (SHCreateItemFromParsingName(name, IntPtr.Zero, in iid, out var item) != 0) return null;
        try
        {
            const int iconOnly = 0x4, biggerIsFine = 0x1, stillWorkingOnIt = unchecked((int)0x8000000A);
            var (answer, bitmap) = (stillWorkingOnIt, IntPtr.Zero);
            // Right after a start, Windows needs a moment for the first few.
            for (var tries = 0; answer == stillWorkingOnIt && tries < 40; tries++)
            {
                if (tries > 0) Thread.Sleep(50);
                answer = ((IShellItemImageFactory)item).GetImage(new SIZE { cx = size, cy = size }, (preview ? 0 : iconOnly) | biggerIsFine, out bitmap);
            }

            if (answer != 0) return null;
            try { return CopyWithAlpha(bitmap); }
            finally { Win32.DeleteObject(bitmap); }
        }
        finally
        {
            Marshal.ReleaseComObject(item);
        }
    }

    /// <summary>Whether a program brings an icon of its own. For all others the shell has the same one.</summary>
    public static bool HasIcon(string program) => ExtractIconEx(program, -1, IntPtr.Zero, IntPtr.Zero, 0) > 0;

    /// <summary>The icon of a window, often a small one. Null if it has none, or belongs to a program that doesn't answer.</summary>
    public static Bitmap? IconOf(IntPtr window)
    {
        const int big = 1, small = 2, bigOfItsKind = -14, smallOfItsKind = -34;
        var icon = Ask(big);
        if (icon == IntPtr.Zero) icon = GetClassLongPtr(window, bigOfItsKind);
        if (icon == IntPtr.Zero) icon = Ask(small);
        if (icon == IntPtr.Zero) icon = GetClassLongPtr(window, smallOfItsKind);
        if (icon == IntPtr.Zero) return null;
        try
        {
            using var shown = Icon.FromHandle(icon);
            return shown.ToBitmap();
        }
        catch (Exception ex) when (ex is ArgumentException or ExternalException)
        {
            return null; // it is the other program's, and may be gone by now
        }

        IntPtr Ask(int which) => SendMessageTimeout(window, Win32.WM_GETICON, which, IntPtr.Zero, SMTO_ABORTIFHUNG, 300, out var answer) == IntPtr.Zero ? IntPtr.Zero : answer;
    }

    private const uint SMTO_ABORTIFHUNG = 2;

    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")]
    private static extern IntPtr SendMessageTimeout(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, uint how, uint milliseconds, out IntPtr answer);

    [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")]
    private static extern IntPtr GetClassLongPtr(IntPtr hwnd, int index);

    [DllImport("shell32.dll", EntryPoint = "ExtractIconExW", CharSet = CharSet.Unicode)]
    private static extern uint ExtractIconEx(string file, int index, IntPtr large, IntPtr small, uint count);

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
    public static string ReadShortcutTarget(string path) => ReadShortcut(path).Target;

    /// <summary>The file a .lnk points to, and what it is started with.</summary>
    public static (string Target, string Arguments) ReadShortcut(string path)
    {
        var link = (IShellLinkW)new ShellLink();
        try
        {
            ((IPersistFile)link).Load(path, 0);
            var text = new StringBuilder(32 * 1024);
            link.GetPath(text, text.Capacity, IntPtr.Zero, 0);
            var target = Environment.ExpandEnvironmentVariables(text.ToString());
            text.Clear();
            link.GetArguments(text, text.Capacity);
            return (target, text.ToString());
        }
        finally
        {
            Marshal.ReleaseComObject(link);
        }
    }

    /// <summary>Writes a .lnk. Used by the tests to build known shortcuts.</summary>
    public static void WriteShortcut(string path, string target, string arguments = "")
    {
        var link = (IShellLinkW)new ShellLink();
        try
        {
            link.SetPath(target);
            link.SetArguments(arguments);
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
        [PreserveSig] int GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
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

    // ---- apps from the Store -------------------------------------------------------------------------------------

    /// <summary>What the Store's apps are called and how to start them. They have no program file to point at.</summary>
    public static List<(string Name, string Target)> StoreApps()
    {
        var found = new List<(string, string)>();
        var shellItem = typeof(IShellItem).GUID;
        if (SHCreateItemFromParsingName(AppsFolder, IntPtr.Zero, in shellItem, out var folder) != 0) return found;
        var handler = new Guid("94f60519-2850-4924-aa5a-d15e84868039"); // BHID_EnumItems
        var wanted = typeof(IEnumShellItems).GUID;
        ((IShellItem)folder).BindToHandler(IntPtr.Zero, in handler, in wanted, out var list);
        while (((IEnumShellItems)list).Next(1, out var app, out var count) == 0 && count == 1)
        {
            // "Family!App" is a Store app; everything else in this folder also has an ordinary shortcut.
            if (NameOf(app, 0x80018001) is { } id && id.Contains('!') && NameOf(app, 0) is { Length: > 0 } name) found.Add((name, $@"{AppsFolder}\{id}"));
            Marshal.ReleaseComObject(app);
        }

        Marshal.ReleaseComObject(list);
        Marshal.ReleaseComObject(folder);
        return found;
    }

    /// <summary>What the shell calls something it knows, such as an app from the Store. Null if it doesn't know it.</summary>
    public static string? NameOf(string place)
    {
        var shellItem = typeof(IShellItem).GUID;
        if (SHCreateItemFromParsingName(place, IntPtr.Zero, in shellItem, out var item) != 0) return null;
        try { return NameOf((IShellItem)item, 0); }
        finally { Marshal.ReleaseComObject(item); }
    }

    private static string? NameOf(IShellItem item, uint form)
    {
        if (item.GetDisplayName(form, out var text) != 0) return null;
        try { return Marshal.PtrToStringUni(text); }
        finally { Marshal.FreeCoTaskMem(text); }
    }

    public const string AppsFolder = "shell:AppsFolder";

    /// <summary>All windows of Store apps belong to one and the same program, so they say which app they show.</summary>
    public static string? StoreIdOf(IntPtr window)
    {
        var iid = typeof(IPropertyStore).GUID;
        if (SHGetPropertyStoreForWindow(window, in iid, out var store) != 0) return null;
        var key = new PROPERTYKEY { Group = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };
        var value = new PROPVARIANT();
        try
        {
            const ushort text = 31; // VT_LPWSTR
            return ((IPropertyStore)store).GetValue(in key, ref value) == 0 && value.Type == text ? Marshal.PtrToStringUni(value.Value) : null;
        }
        finally
        {
            PropVariantClear(ref value);
            Marshal.ReleaseComObject(store);
        }
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem
    {
        void BindToHandler(IntPtr context, in Guid handler, in Guid iid, [MarshalAs(UnmanagedType.Interface)] out object result);
        void GetParent(out IShellItem parent);
        [PreserveSig] int GetDisplayName(uint form, out IntPtr name);
    }

    [ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IEnumShellItems
    {
        [PreserveSig] int Next(uint count, out IShellItem item, out uint fetched);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PROPERTYKEY key);
        [PreserveSig] int GetValue(in PROPERTYKEY key, ref PROPVARIANT value);
    }

    [StructLayout(LayoutKind.Sequential)] private struct PROPERTYKEY { public Guid Group; public uint Id; }

    [StructLayout(LayoutKind.Sequential)] private struct PROPVARIANT
    {
        public ushort Type, Reserved1, Reserved2, Reserved3;
        public IntPtr Value, More;
    }

    [DllImport("shell32.dll")]
    private static extern int SHGetPropertyStoreForWindow(IntPtr window, in Guid iid, [MarshalAs(UnmanagedType.Interface)] out object store);

    [DllImport("ole32.dll")] private static extern int PropVariantClear(ref PROPVARIANT value);

    // ---- threads -------------------------------------------------------------------------------------------------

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
