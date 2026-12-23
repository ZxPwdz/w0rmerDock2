using System.Runtime.InteropServices;
using System.Text;

namespace W0rmerDock.Windows;

public enum DragPhase { Enter, Over, Leave, Drop }

/// <summary>Something dropped on the dock: a file or folder path, a web address, or a shell place such as This PC.</summary>
public sealed record DroppedItem(string Target, string? Name);

public sealed record ExternalDrag(DragPhase Phase, Point Position, IReadOnlyList<DroppedItem> Items);

/// <summary>Turns whatever another program put on the drag into plain targets the dock can keep.</summary>
internal static class DropReader
{
    private const string ShellItems = "Shell IDList Array";
    private const string UrlWide = "UniformResourceLocatorW";
    private const string UrlWithTitle = "text/x-moz-url";

    public static bool CanRead(IDataObject? data) =>
        data is not null && (data.GetDataPresent(DataFormats.FileDrop)
                             || data.GetDataPresent(ShellItems)
                             || data.GetDataPresent(UrlWide));

    public static IReadOnlyList<DroppedItem> Read(IDataObject data)
    {
        if (data.GetData(DataFormats.FileDrop) is string[] { Length: > 0 } files)
            return [.. files.Select(path => new DroppedItem(path, null))];

        if (data.GetData(ShellItems) is MemoryStream ids)
        {
            var places = ReadShellItems(ids.ToArray());
            if (places.Count > 0) return places;
        }

        return ReadLink(data) is { } link ? [link] : [];
    }

    private static DroppedItem? ReadLink(IDataObject data)
    {
        // Browsers offer "address, newline, page title".
        if (ReadText(data, UrlWithTitle) is { } pair)
        {
            var lines = pair.Split('\n', 2);
            if (IsWebLink(lines[0])) return new DroppedItem(lines[0].Trim(), lines.Length > 1 ? lines[1].Trim() : null);
        }

        return ReadText(data, UrlWide) is { } url && IsWebLink(url) ? new DroppedItem(url.Trim(), null) : null;
    }

    private static bool IsWebLink(string text) =>
        Uri.TryCreate(text.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";

    private static string? ReadText(IDataObject data, string format) =>
        data.GetDataPresent(format) && data.GetData(format) is MemoryStream stream
            ? Encoding.Unicode.GetString(stream.ToArray()).TrimEnd('\0')
            : null;

    /// <summary>
    /// Desktop places such as This PC have no file path. The drag carries their shell IDs: a count, then offsets to
    /// the parent folder and to each item inside it.
    /// </summary>
    private static List<DroppedItem> ReadShellItems(byte[] bytes)
    {
        var found = new List<DroppedItem>();
        var pinned = GCHandle.Alloc(bytes, GCHandleType.Pinned);
        try
        {
            var start = pinned.AddrOfPinnedObject();
            var count = BitConverter.ToInt32(bytes, 0);
            var parent = start + BitConverter.ToInt32(bytes, 4);
            for (var i = 0; i < count; i++)
            {
                var full = ILCombine(parent, start + BitConverter.ToInt32(bytes, 8 + i * 4));
                if (full == IntPtr.Zero) continue;
                try
                {
                    var target = NameOf(full, SIGDN_DESKTOPABSOLUTEPARSING);
                    if (string.IsNullOrEmpty(target)) continue;
                    // "::{20D04FE0-...}" is only launchable through the shell: prefix.
                    if (target.StartsWith("::", StringComparison.Ordinal)) target = "shell:" + target;
                    found.Add(new DroppedItem(target, NameOf(full, SIGDN_NORMALDISPLAY)));
                }
                finally
                {
                    ILFree(full);
                }
            }
        }
        finally
        {
            pinned.Free();
        }

        return found;
    }

    private const uint SIGDN_NORMALDISPLAY = 0x00000000;
    private const uint SIGDN_DESKTOPABSOLUTEPARSING = 0x80028000;

    private static string? NameOf(IntPtr id, uint form)
    {
        if (SHGetNameFromIDList(id, form, out var text) != 0) return null;
        try { return Marshal.PtrToStringUni(text); }
        finally { Marshal.FreeCoTaskMem(text); }
    }

    [DllImport("shell32.dll")]
    private static extern IntPtr ILCombine(IntPtr parent, IntPtr child);

    [DllImport("shell32.dll")]
    private static extern void ILFree(IntPtr id);

    [DllImport("shell32.dll")]
    private static extern int SHGetNameFromIDList(IntPtr id, uint form, out IntPtr name);
}
