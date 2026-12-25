using W0rmerDock.Native;

namespace W0rmerDock.Services;

public sealed record StartApp(string Name, string Target);

/// <summary>
/// The apps in the Start menu, for the search. Read when the search opens and at no other time; there is no index that
/// has to be kept up to date in the background.
/// </summary>
public sealed class StartMenu
{
    private readonly HashSet<string> _known = [];

    /// <summary>Whether this is one of the apps that were listed. The page may ask for nothing else.</summary>
    public bool Knows(string target)
    {
        lock (_known) return _known.Contains(target);
    }

    /// <summary>The ordinary programs, which are there at once, or the apps from the Store, which take Windows a second.</summary>
    public async Task<List<StartApp>> ListAsync(bool store)
    {
        var apps = store ? await StoreApps() : await Task.Run(() => Shortcuts(Folders));
        lock (_known) _known.UnionWith(apps.Select(a => a.Target));
        return apps;
    }

    private static async Task<List<StartApp>> StoreApps()
    {
        try
        {
            return [.. (await ShellInterop.OnShellThread(ShellInterop.StoreApps)).Select(a => new StartApp(a.Name, a.Target))];
        }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidCastException)
        {
            Log.Write($"Could not list the apps from the Store: {ex.Message}");
            return [];
        }
    }

    private static IEnumerable<string> Folders =>
        new[] { Environment.SpecialFolder.StartMenu, Environment.SpecialFolder.CommonStartMenu }.Select(Environment.GetFolderPath);

    internal static List<StartApp> Shortcuts(IEnumerable<string> folders) =>
        [.. AllShortcuts(folders).GroupBy(a => a.Name.ToLowerInvariant()).Select(same => same.First())]; // for you, and for everybody on this PC

    /// <summary>Those with the same name as well, which don't always open the same.</summary>
    internal static IEnumerable<StartApp> AllShortcuts(IEnumerable<string>? folders = null)
    {
        var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true };
        return from folder in (folders ?? Folders).Where(Directory.Exists)
               from file in Directory.EnumerateFiles(folder, "*.lnk", options)
               let name = Path.GetFileNameWithoutExtension(file)
               where !IsUninstaller(name)
               select new StartApp(name, file);
    }

    /// <summary>Nobody wants to hit one of these by typing the name of the program.</summary>
    private static bool IsUninstaller(string name) =>
        name.StartsWith("uninstall", StringComparison.OrdinalIgnoreCase) || name.StartsWith("remove ", StringComparison.OrdinalIgnoreCase)
        || name.EndsWith("uninstall", StringComparison.OrdinalIgnoreCase);
}
