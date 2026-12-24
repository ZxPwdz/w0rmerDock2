namespace W0rmerDock.Services;

public sealed record LiveFile(string Name, bool Folder, DateTime Changed);

/// <param name="More">How many there are beyond the ones listed.</param>
public sealed record Listing(IReadOnlyList<LiveFile> Files, int More);

/// <summary>
/// What is in a real Windows folder, for the panel of an icon that shows it. Only the folder that is open right now is
/// watched for changes; once its panel closes, nothing is left running.
/// </summary>
public sealed class LiveFolder : IDisposable
{
    /// <summary>The newest ones. For all the rest there is Explorer.</summary>
    public const int Most = 60;

    private static readonly string[] Unfinished = [".crdownload", ".part", ".partial", ".download", ".tmp"];
    private readonly System.Windows.Forms.Timer _soon = new() { Interval = 400 };
    private FileSystemWatcher? _watcher;

    public LiveFolder() => _soon.Tick += (_, _) => { _soon.Stop(); Changed?.Invoke(); };

    /// <summary>The path of the folder that is open, or null.</summary>
    public string? Current { get; private set; }

    /// <summary>Files came or went in the open folder.</summary>
    public event Action? Changed;

    /// <summary>Lists a folder and keeps an eye on it until it is closed. Null if it cannot be read.</summary>
    public async Task<Listing?> OpenAsync(string folder)
    {
        if (!string.Equals(Current, folder, StringComparison.OrdinalIgnoreCase)) Close();
        Current = folder;
        var listing = await Task.Run(() => List(folder)); // may be a sleeping drive
        if (listing is not null && Current == folder && _watcher is null) Watch(folder);
        return listing;
    }

    public void Close()
    {
        _soon.Stop();
        _watcher?.Dispose();
        _watcher = null;
        Current = null;
    }

    /// <summary>The path of something in the open folder. Null for anything that lies elsewhere or is gone.</summary>
    public string? Find(string name)
    {
        if (Current is null || Path.GetFileName(name) != name || name is "" or "." or "..") return null;
        var path = Path.Combine(Current, name);
        return File.Exists(path) || Directory.Exists(path) ? path : null;
    }

    private void Watch(string folder)
    {
        try
        {
            var context = SynchronizationContext.Current;
            _watcher = new FileSystemWatcher(folder) { NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName };
            void Report(object sender, EventArgs e) => context?.Post(_ =>
            {
                if (sender != _watcher) return;
                _soon.Stop();
                _soon.Start(); // unpacking an archive reports every single file
            }, null);
            _watcher.Created += Report;
            _watcher.Deleted += Report;
            _watcher.Renamed += Report;
            _watcher.EnableRaisingEvents = true;
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or UnauthorizedAccessException)
        {
            Log.Write($"Changes in {folder} will not show by themselves: {ex.Message}");
        }
    }

    internal static Listing? List(string folder)
    {
        try
        {
            var options = new EnumerationOptions { AttributesToSkip = FileAttributes.Hidden | FileAttributes.System, IgnoreInaccessible = true };
            var all = new DirectoryInfo(folder).EnumerateFileSystemInfos("*", options)
                .Where(f => !Unfinished.Contains(f.Extension.ToLowerInvariant()))
                .Select(f => new LiveFile(f.Name, f is DirectoryInfo, f.CreationTimeUtc > f.LastWriteTimeUtc ? f.CreationTimeUtc : f.LastWriteTimeUtc))
                .OrderByDescending(f => f.Changed).ThenBy(f => f.Name, StringComparer.OrdinalIgnoreCase).ToList();
            return new Listing([.. all.Take(Most)], Math.Max(0, all.Count - Most));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            return null;
        }
    }

    public void Dispose()
    {
        Close();
        _soon.Dispose();
    }
}
