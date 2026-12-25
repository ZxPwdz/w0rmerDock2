using System.ComponentModel;
using System.Diagnostics;
using W0rmerDock.Models;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.Services;

/// <summary>What a look at an app's target brought to light.</summary>
/// <param name="IsFolder">It is a Windows folder, or a shortcut to one.</param>
/// <param name="Program">What its windows can be recognised by. Null for documents, folders and addresses.</param>
public sealed record Inspection(string Id, bool Missing, bool IsFolder = false, AppProgram? Program = null);

/// <summary>Turning things into dock items, opening them, and noticing when they are gone.</summary>
public sealed partial class Targets(AppPaths paths, IconService icons)
{
    private const string ShortcutFolder = "shortcuts";
    private readonly Lock _saving = new();

    /// <summary>A process was started from the dock.</summary>
    public event Action<uint>? Started;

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
        if (HasExtension(target, ".exe") && File.Exists(target)) return NameOfProgram(target);
        if (target.Contains("MyComputerFolder", StringComparison.OrdinalIgnoreCase)) return "This PC";
        var file = Path.TrimEndingDirectorySeparator(target);
        return CleanName(Directory.Exists(target) ? Path.GetFileName(file) : Path.GetFileNameWithoutExtension(file));
    }

    /// <summary>What a program says it is, if that is short enough for a name. Otherwise the name of its file.</summary>
    internal static string NameOfProgram(string file) =>
        FileVersionInfo.GetVersionInfo(file).FileDescription is { Length: > 1 and < 40 } described && !string.IsNullOrWhiteSpace(described)
            ? described.Trim()
            : CleanName(Path.GetFileNameWithoutExtension(file));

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
            using var process = Process.Start(start);
            if (process is not null) Started?.Invoke((uint)process.Id);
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

    public bool IsMissing(string? target) => Inspect(new DockItem { Target = target }).Missing;

    /// <summary>Follows an app's target, through a shortcut if it is one, to what is really there.</summary>
    public Inspection Inspect(DockItem app)
    {
        if (string.IsNullOrWhiteSpace(app.Target)) return new(app.Id, Missing: true);
        if (StoreId(app.Target) is { } store) return new(app.Id, Missing: false, Program: new AppProgram(null, StoreId: store));
        if (IsShellPlace(app.Target) || IsAddress(app.Target)) return new(app.Id, Missing: false);

        var (path, arguments) = (Locate(app.Target), "");
        if (!Exists(path)) return new(app.Id, Missing: true);
        if (HasExtension(path, ".lnk"))
        {
            try
            {
                (path, arguments) = ShellInterop.ReadShortcut(path);
            }
            catch (Exception ex) when (ex is IOException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException)
            {
                return new(app.Id, Missing: false); // unreadable is not the same as gone; let Windows try to open it
            }

            if (path.Length == 0) return new(app.Id, Missing: false);
            if (!Exists(path)) return new(app.Id, Missing: true);
        }

        if (Directory.Exists(path)) return new(app.Id, Missing: false, IsFolder: true);
        return new(app.Id, Missing: false, Program: HasExtension(path, ".exe") ? new AppProgram(Path.GetFullPath(path), HandsOverTo(arguments)) : null);
    }

    /// <summary>The one of these shortcuts that opens a program which has a window, or null. For a shell thread.</summary>
    internal string? ShortcutTo(OpenProgram open, IEnumerable<StartApp> shortcuts) =>
        (from shortcut in shortcuts
         let program = Inspect(new DockItem { Target = shortcut.Target }).Program
         where program is not null && RunningApps.Belongs(program, open.Window)
         let plain = ShellInterop.ReadShortcut(shortcut.Target).Arguments.Length == 0
         let named = open.Name.StartsWith(shortcut.Name, StringComparison.OrdinalIgnoreCase)
         // One with arguments may open something special, such as a manual in Notepad.
         where plain || named || program.Starts is not null
         // An updater always knows the latest version.
         orderby program.Starts is null, !plain, !named, shortcut.Name.Length
         select shortcut.Target).FirstOrDefault();

    /// <summary>
    /// Looks at all of them. A sleeping network drive can take half a minute to answer, so anything that is still unknown
    /// after the time limit counts as present.
    /// </summary>
    public async Task<List<Inspection>> InspectAsync(IEnumerable<DockItem> apps, TimeSpan limit)
    {
        var looks = apps.Select(app => ShellInterop.OnShellThread(() => Inspect(app))).ToList();
        await Task.WhenAny(Task.WhenAll(looks), Task.Delay(limit));
        return [.. looks.Where(l => l.IsCompletedSuccessfully).Select(l => l.Result)];
    }

    /// <summary>The Windows folder behind an icon, or null if it is something else.</summary>
    public string? FolderBehind(DockItem app)
    {
        var path = app.Target is null ? "" : Locate(app.Target);
        if (HasExtension(path, ".lnk") && File.Exists(path)) path = ShellInterop.ReadShortcutTarget(path);
        return Directory.Exists(path) ? path : null;
    }

    private static bool Exists(string path) => File.Exists(path) || Directory.Exists(path);

    // ---- kinds of target -----------------------------------------------------------------------------------------

    internal static bool IsShellPlace(string target) =>
        target.StartsWith("shell:", StringComparison.OrdinalIgnoreCase) || target.StartsWith("::", StringComparison.Ordinal);

    /// <summary>Anything with a scheme that is not a drive letter: https:, steam:, mailto: and so on.</summary>
    internal static bool IsAddress(string target) =>
        target.IndexOf(':') > 1 && Uri.TryCreate(target, UriKind.Absolute, out var uri) && !uri.IsFile;

    /// <summary>The id in "shell:AppsFolder\id", which is what an app from the Store has instead of a file.</summary>
    internal static string? StoreId(string target) =>
        target.StartsWith(ShellInterop.AppsFolder + @"\", StringComparison.OrdinalIgnoreCase) ? target[(ShellInterop.AppsFolder.Length + 1)..] : null;

    /// <summary>Some programs are started by their updater: "Update.exe --processStart Discord.exe" means Discord.exe.</summary>
    internal static string? HandsOverTo(string arguments) =>
        ProcessStart().Match(arguments) is { Success: true } found ? Path.GetFileName(found.Groups[1].Value) : null;

    [System.Text.RegularExpressions.GeneratedRegex("""--processStart(?:=|\s+)"?([^"]+?\.exe)""", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex ProcessStart();

    internal static Uri? WebAddress(string target) =>
        Uri.TryCreate(target, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? uri : null;

    private static bool HasExtension(string path, string extension) =>
        path.EndsWith(extension, StringComparison.OrdinalIgnoreCase);

    internal static bool IsInside(string path, string folder) =>
        Path.GetFullPath(path).StartsWith(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)) + Path.DirectorySeparatorChar,
            StringComparison.OrdinalIgnoreCase);
}
