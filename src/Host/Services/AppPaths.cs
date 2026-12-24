namespace W0rmerDock.Services;

/// <summary>
/// Where things live. Everything the dock writes stays in one "data" folder next to the program, so the whole thing
/// can be copied to a stick or another PC, the way v1 could.
/// </summary>
public sealed class AppPaths
{
    public AppPaths(string root, string? data = null)
    {
        Root = root;
        Data = Directory.CreateDirectory(data ?? Path.Combine(root, "data")).FullName;
        Icons = Folder("icons");
        Shortcuts = Folder("shortcuts");
        UserThemes = Folder("themes");
        Notes = Folder("notes");
        Backups = Folder("backups");
        Cache = Folder("cache");
    }

    public string Root { get; }
    public string Data { get; }

    /// <summary>Trimmed copies of every icon in use.</summary>
    public string Icons { get; }

    /// <summary>Copies of dropped shortcuts, so the originals can be deleted from the desktop.</summary>
    public string Shortcuts { get; }

    public string UserThemes { get; }

    /// <summary>One Markdown file for every note.</summary>
    public string Notes { get; }

    public string Backups { get; }
    public string Cache { get; }

    public string Config => Path.Combine(Data, "dock.json");
    public string Log => Path.Combine(Data, "dock.log");
    public string WebView => Path.Combine(Data, "webview");
    public string BuiltInThemes => Path.Combine(Root, "themes");
    public string Ui => Path.Combine(Root, "ui");

    private string Folder(string name) => Directory.CreateDirectory(Path.Combine(Data, name)).FullName;
}

public static class Log
{
    private const long MaxBytes = 512 * 1024;
    private static readonly Lock Gate = new();
    private static string? _file;

    public static void Open(string file)
    {
        _file = file;
        if (File.Exists(file) && new FileInfo(file).Length > MaxBytes) File.Move(file, file + ".old", overwrite: true);
    }

    public static void Write(string message)
    {
        if (_file is null) return;
        lock (Gate)
        {
            try { File.AppendAllText(_file, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {message}{Environment.NewLine}"); }
            catch (IOException) { /* a log line is never worth failing over */ }
        }
    }
}
