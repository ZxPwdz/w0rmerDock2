using System.ComponentModel;
using System.Diagnostics;
using W0rmerDock.Models;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.Services;

/// <summary>Turning things into dock items, opening them, and noticing when they are gone.</summary>
public sealed class Targets(AppPaths paths, IconService icons)
{
    private const string ShortcutFolder = "shortcuts";
    private readonly Lock _saving = new();

    // ---- adding --------------------------------------------------------------------------------------------------

    /// <summary>Makes a dock item out of a file, folder, shortcut, web address or shell place.</summary>
    public async Task<DockItem> CreateItemAsync(DroppedItem dropped)
    {
        var name = dropped.Name;
        var target = dropped.Target;

        if (HasExtension(target, ".url") && ReadInternetShortcut(target) is { } address)
        {
            name ??= Path.GetFileNameWithoutExtension(target);
            target = address;
        }
        else if (HasExtension(target, ".lnk") && File.Exists(target))
        {
            name ??= CleanName(Path.GetFileNameWithoutExtension(target));
            target = KeepShortcut(target);
        }

        var icon = WebAddress(target) is { } site
            ? await icons.FromWebsiteAsync(site) ?? await icons.FromShellAsync(dropped.Target)
            : await icons.FromShellAsync(Locate(target));

        return new DockItem
        {
            Name = string.IsNullOrWhiteSpace(name) ? NameFor(target) : name,
            Target = target,
            Icon = icon?.File,
            IconShape = icon?.Shape,
        };
    }

    /// <summary>
    /// Shortcuts are copied in. That way the one on the desktop can be deleted afterwards, which is half the point of
    /// a dock, and arguments and "run as" settings are kept. The copy is remembered relative to the data folder, so
    /// the dock still works after being moved to another place.
    /// </summary>
    private string KeepShortcut(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        var bytes = File.ReadAllBytes(path);
        lock (_saving)
        {
            for (var n = 1; ; n++)
            {
                var file = n == 1 ? $"{name}.lnk" : $"{name} ({n}).lnk";
                var copy = Path.Combine(paths.Shortcuts, file);
                if (!File.Exists(copy)) File.WriteAllBytes(copy, bytes);
                else if (!File.ReadAllBytes(copy).AsSpan().SequenceEqual(bytes)) continue;
                return Path.Combine(ShortcutFolder, file);
            }
        }
    }

    /// <summary>The real path behind a stored target.</summary>
    public string Locate(string target) =>
        IsShellPlace(target) || IsAddress(target) ? target
        : target.StartsWith(ShortcutFolder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ? Path.Combine(paths.Data, target)
        : Environment.ExpandEnvironmentVariables(target);

    public static string NameFor(string target)
    {
        if (WebAddress(target) is { } site)
            return site.Host.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? site.Host[4..] : site.Host;
        if (HasExtension(target, ".exe") && File.Exists(target)
            && FileVersionInfo.GetVersionInfo(target).FileDescription is { Length: > 1 and < 40 } described
            && !string.IsNullOrWhiteSpace(described))
            return described.Trim();
        if (target.Contains("MyComputerFolder", StringComparison.OrdinalIgnoreCase)) return "This PC";
        var file = Path.TrimEndingDirectorySeparator(target);
        return CleanName(Directory.Exists(target) ? Path.GetFileName(file) : Path.GetFileNameWithoutExtension(file));
    }

    /// <summary>"Tool_v2.exe - Shortcut" becomes "Tool v2".</summary>
    internal static string CleanName(string name)
    {
        name = name.Replace(" - Shortcut", "", StringComparison.OrdinalIgnoreCase);
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        name = name.Replace('_', ' ').Trim();
        return name.Length == 0 ? "Untitled" : name;
    }

    internal static string? ReadInternetShortcut(string path)
    {
        try
        {
            return File.ReadLines(path)
                .FirstOrDefault(line => line.StartsWith("URL=", StringComparison.OrdinalIgnoreCase))?[4..].Trim();
        }
        catch (IOException)
        {
            return null;
        }
    }

    // ---- opening -------------------------------------------------------------------------------------------------

    /// <summary>Opens the target. Returns what went wrong in plain words, or null if it started.</summary>
    public string? Open(DockItem item, bool asAdministrator = false)
    {
        if (string.IsNullOrWhiteSpace(item.Target)) return $"{item.Name} has nothing to open yet.";
        if (IsMissing(item.Target)) return $"{item.Name} can't be found any more.";

        var target = Locate(item.Target);
        var start = new ProcessStartInfo(target) { UseShellExecute = true };
        if (IsShellPlace(target)) start = new ProcessStartInfo("explorer.exe", target) { UseShellExecute = true };
        else if (HasExtension(target, ".exe")) start.WorkingDirectory = Path.GetDirectoryName(target);
        if (asAdministrator) start.Verb = "runas";

        try
        {
            ShellInterop.AllowSetForegroundWindow(-1); // or the new window may open behind the current one
            Process.Start(start)?.Dispose();
            return null;
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            return null; // the administrator prompt was declined
        }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException)
        {
            Log.Write($"Could not open {target}: {ex.Message}");
            return $"{item.Name} didn't open: {ex.Message}";
        }
    }

    /// <summary>Shows the real file in Explorer; for a shortcut, the program it leads to.</summary>
    public void Reveal(string target)
    {
        target = Locate(target);
        if (HasExtension(target, ".lnk") && File.Exists(target)
            && ShellInterop.ReadShortcutTarget(target) is { Length: > 0 } real && Exists(real)) target = real;
        if (!Exists(target)) return;
        Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{target}\"") { UseShellExecute = true })?.Dispose();
    }

    // ---- gone missing --------------------------------------------------------------------------------------------

    public bool IsMissing(string? target)
    {
        if (string.IsNullOrWhiteSpace(target)) return true;
        if (IsShellPlace(target) || IsAddress(target)) return false;
        target = Locate(target);
        if (!Exists(target)) return true;
        if (!HasExtension(target, ".lnk")) return false;
        try
        {
            return ShellInterop.ReadShortcutTarget(target) is { Length: > 0 } real && !Exists(real);
        }
        catch (Exception ex) when (ex is IOException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException)
        {
            return false; // unreadable is not the same as gone; let Windows try to open it
        }
    }

    /// <summary>
    /// Ids of apps whose target is gone. A sleeping network drive can take half a minute to answer, so anything that
    /// is still unknown after the time limit counts as present.
    /// </summary>
    public async Task<List<string>> FindMissingAsync(IEnumerable<DockItem> apps, TimeSpan limit)
    {
        var checks = apps.Select(app => (app.Id, Check: ShellInterop.OnShellThread(() => IsMissing(app.Target)))).ToList();
        await Task.WhenAny(Task.WhenAll(checks.Select(c => c.Check)), Task.Delay(limit));
        return [.. checks.Where(c => c.Check is { IsCompletedSuccessfully: true, Result: true }).Select(c => c.Id)];
    }

    private static bool Exists(string path) => File.Exists(path) || Directory.Exists(path);

    // ---- kinds of target -----------------------------------------------------------------------------------------

    internal static bool IsShellPlace(string target) =>
        target.StartsWith("shell:", StringComparison.OrdinalIgnoreCase) || target.StartsWith("::", StringComparison.Ordinal);

    /// <summary>Anything with a scheme that is not a drive letter: https:, steam:, mailto: and so on.</summary>
    internal static bool IsAddress(string target) =>
        target.IndexOf(':') > 1 && Uri.TryCreate(target, UriKind.Absolute, out var uri) && !uri.IsFile;

    internal static Uri? WebAddress(string target) =>
        Uri.TryCreate(target, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? uri : null;

    private static bool HasExtension(string path, string extension) =>
        path.EndsWith(extension, StringComparison.OrdinalIgnoreCase);

    internal static bool IsInside(string path, string folder) =>
        Path.GetFullPath(path).StartsWith(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)) + Path.DirectorySeparatorChar,
            StringComparison.OrdinalIgnoreCase);
}
