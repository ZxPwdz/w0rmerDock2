using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using W0rmerDock.Models;

namespace W0rmerDock.Services;

/// <param name="Id">Where it lies in the notes folder, such as "Work/Ideas.md".</param>
/// <param name="Folder">"Work", or empty if it is in none.</param>
/// <param name="Start">How it begins, for its card in the library.</param>
public sealed record Note(string Id, string Name, string Folder, DateTime Changed, string Start);

public sealed record NoteText(string Text, DateTime Changed);

/// <param name="Found">The words around the first find. Empty if they are only in the name.</param>
public sealed record NoteHit(string Id, string Found);

public sealed record NoteLibrary(IReadOnlyList<Note> Notes, IReadOnlyList<string> Folders, IReadOnlyList<Note> Deleted);

/// <summary>
/// The notes. Each one is an ordinary Markdown file in data\notes, and its folder there is a real one, so any other
/// program can read them, and they can be copied, synchronised or edited from outside.
///
/// Nothing is ever simply gone: what a note said each time it was left alone for a while is kept in "backups" for ten days,
/// and deleting one only moves it to the trash.
/// </summary>
public sealed partial class NotesStore : IDisposable
{
    private const string Trash = ".trash", Pictures = "pictures", Extension = ".md";
    private const string Mark = "\uFEFF"; // the first character of some files, to say that they are UTF-8
    private const int LongestName = 80, StartLength = 800, DaysOfBackups = 10;
    private static readonly TimeSpan LeftAlone = TimeSpan.FromMinutes(10), GivenUp = TimeSpan.FromMinutes(1);

    /// <summary>Some drives, USB sticks above all, only remember to two seconds when a file was changed.</summary>
    private static readonly TimeSpan Unsure = TimeSpan.FromSeconds(3);

    private readonly string _root;
    private readonly string _backups;
    private readonly string _memory;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (DateTime Changed, long Size, string Text)> _texts = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>What the editor thinks a note says: the text it was given, or the one it saved last.</summary>
    private readonly Dictionary<string, string> _handed = new(StringComparer.OrdinalIgnoreCase);
    private readonly System.Windows.Forms.Timer _soon = new() { Interval = 300 };
    private FileSystemWatcher? _watcher;

    public NotesStore(AppPaths paths)
    {
        _root = paths.Notes;
        _backups = Path.Combine(paths.Backups, "notes");
        _memory = Path.Combine(paths.Data, "notes.json");
        Memory = Recall(_memory) ?? Recall(_memory + ".bak") ?? [];
        _soon.Tick += (_, _) => { _soon.Stop(); Changed?.Invoke(); };
    }

    /// <summary>Something in the notes folder is not as it was, whoever did it.</summary>
    public event Action? Changed;

    public string Folder => _root;

    // ---- reading -------------------------------------------------------------------------------------------------

    public NoteLibrary List()
    {
        lock (_gate)
        {
            Rescue();
            var trash = Path.Combine(_root, Trash);
            var folders = Folders(_root).Select(f => Relative(_root, f)).Order(StringComparer.CurrentCultureIgnoreCase);
            return new NoteLibrary([.. Files(_root).Select(f => Describe(f, _root))], [.. folders], [.. Files(trash).Select(f => Describe(f, trash))]);
        }
    }

    public NoteText? Read(string id)
    {
        lock (_gate)
        {
            var path = PathOf(id);
            if (Load(path) is not { } found) return null;
            _handed[path] = found.Text;
            return new NoteText(Shown(found.Text), found.Changed);
        }
    }

    /// <summary>The notes that have all of these words in them or in their name.</summary>
    public IReadOnlyList<NoteHit> Search(string words)
    {
        var wanted = words.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (wanted.Length == 0) return [];
        var hits = new List<NoteHit>();
        lock (_gate)
        {
            foreach (var file in Files(_root))
            {
                string text = Shown(TextOf(file)), name = Path.GetFileNameWithoutExtension(file.Name);
                if (!wanted.All(w => name.Contains(w, StringComparison.OrdinalIgnoreCase) || text.Contains(w, StringComparison.OrdinalIgnoreCase))) continue;
                var at = wanted.Select(w => text.IndexOf(w, StringComparison.OrdinalIgnoreCase)).Where(i => i >= 0).DefaultIfEmpty(-1).Min();
                hits.Add(new NoteHit(Relative(_root, file.FullName), at < 0 ? "" : Around(text, at)));
            }
        }

        return hits;
    }

    private static string Around(string text, int at)
    {
        const int before = 36, after = 110;
        var start = text.LastIndexOf('\n', Math.Max(0, at - 1)) + 1;
        if (start > at) start = at; // the find itself begins right after a line break
        var end = text.IndexOf('\n', at);
        if (end < 0) end = text.Length;
        var from = Math.Max(start, at - before);
        var to = Math.Min(end, at + after);
        return (from > start ? "…" : "") + text[from..to].Trim() + (to < end ? "…" : "");
    }

    private Note Describe(FileInfo file, string within)
    {
        var text = Shown(TextOf(file));
        var folder = Relative(within, file.DirectoryName!);
        return new Note(Relative(_root, file.FullName), Path.GetFileNameWithoutExtension(file.Name), folder == "." ? "" : folder, file.LastWriteTimeUtc, text.Length <= StartLength ? text : text[..StartLength]);
    }

    /// <summary>
    /// What a file says, for the library. It is only read again once it has changed. One that can't be read right now is
    /// empty here, so that it never hides all the others.
    /// </summary>
    private string TextOf(FileInfo file)
    {
        if (_texts.TryGetValue(file.FullName, out var known) && known.Changed == file.LastWriteTimeUtc && known.Size == file.Length) return known.Text;
        try
        {
            var text = Decode(ReadBytes(file.FullName));
            if (DateTime.UtcNow - file.LastWriteTimeUtc > Unsure) _texts[file.FullName] = (file.LastWriteTimeUtc, file.Length, text);
            return text;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "";
        }
    }

    /// <summary>What a file says at this moment, or null if there is none.</summary>
    private static (string Text, DateTime Changed)? Load(string path)
    {
        (string, DateTime)? found = null;
        SafeFile.Patiently(path, () =>
        {
            try { found = (Decode(ReadBytes(path)), File.GetLastWriteTimeUtc(path)); }
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { found = null; }
        });
        return found;
    }

    /// <summary>Works while another program has the file open, and does not get in that one's way.</summary>
    private static byte[] ReadBytes(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var all = new MemoryStream();
        stream.CopyTo(all);
        return all.ToArray();
    }

    private static string Decode(byte[] bytes)
    {
        if (bytes is [0xFF, 0xFE, ..]) return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2); // "command > note.md" in PowerShell
        if (bytes is [0xFE, 0xFF, ..]) return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
        try { return Strict.GetString(bytes); }
        catch (DecoderFallbackException) { return BeforeUnicode.GetString(bytes); }
    }

    private static readonly UTF8Encoding Strict = new(false, throwOnInvalidBytes: true);

    /// <summary>What old text files on this PC are written in.</summary>
    private static readonly Encoding BeforeUnicode =
        CodePagesEncodingProvider.Instance.GetEncoding(0) ?? CodePagesEncodingProvider.Instance.GetEncoding(1252)!;

    /// <summary>The text the way the pages have it.</summary>
    private static string Shown(string text) => (text.StartsWith(Mark, StringComparison.Ordinal) ? text[1..] : text).Replace("\r\n", "\n").Replace('\r', '\n');

    private static readonly EnumerationOptions Readable = new() { IgnoreInaccessible = true };

    private static IEnumerable<FileInfo> Files(string folder) =>
        Folders(folder).Prepend(folder).SelectMany(f => Inside(f, d => d.GetFiles("*" + Extension, Readable)));

    /// <summary>All folders with notes. Those that start with a dot belong to other programs, or are the trash.</summary>
    private static List<string> Folders(string folder)
    {
        var (found, seen) = (new List<string>(), new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        Gather(folder, folder);
        return found;

        // A folder can be a link to one elsewhere. Without knowing where it really is, two of them could lead in a circle.
        void Gather(string path, string real)
        {
            if (!seen.Add(real)) return;
            if (path != folder) found.Add(path);
            foreach (var inside in Inside(path, d => d.GetDirectories("*", Readable)))
            {
                if (inside.Name.StartsWith('.') || inside.Name.Equals(Pictures, StringComparison.OrdinalIgnoreCase)) continue;
                var link = IsLink(inside) ? inside.ResolveLinkTarget(true)?.FullName : null;
                Gather(inside.FullName, link ?? Path.Combine(real, inside.Name));
            }
        }
    }

    private static bool IsLink(FileSystemInfo entry) => entry.Attributes.HasFlag(FileAttributes.ReparsePoint);

    /// <summary>All files and folders down to the innermost, those further out first. What is behind a link is not in here.</summary>
    private static IEnumerable<FileSystemInfo> Everything(string folder) =>
        Inside(folder, d => d.GetFileSystemInfos()).SelectMany(e => e is DirectoryInfo && !IsLink(e) ? Everything(e.FullName).Prepend(e) : [e]);

    /// <summary>What is in a folder, or nothing if that is gone or out of reach.</summary>
    private static T[] Inside<T>(string folder, Func<DirectoryInfo, T[]> look)
    {
        try { return look(new DirectoryInfo(folder)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return []; }
    }

    private static string Relative(string root, string path) => Path.GetRelativePath(root, path).Replace('\\', '/');

    /// <summary>The file behind an id. Nothing outside the notes folder can be reached this way.</summary>
    private string PathOf(string id)
    {
        var path = Path.GetFullPath(Path.Combine(_root, id));
        return !id.Contains(':') && Targets.IsInside(path, _root) && path.EndsWith(Extension, StringComparison.OrdinalIgnoreCase) ? path : throw new ArgumentException($"{id} is not a note.");
    }

    // ---- writing -------------------------------------------------------------------------------------------------

    /// <summary>Saves a note and returns when that was, as the file will tell it from now on.</summary>
    /// <param name="known">When it was last changed as far as the writer knows. If somebody else changed it since, that stays as a second note.</param>
    public DateTime Write(string id, string text, DateTime? known = null)
    {
        lock (_gate)
        {
            var path = PathOf(id);
            if (Load(path) is var (old, changed))
            {
                // The way the file has it.
                if (old.Contains("\r\n")) text = text.Replace("\r\n", "\n").Replace("\n", "\r\n");
                if (old.StartsWith(Mark, StringComparison.Ordinal)) text = Mark + text;
                if (old == text)
                {
                    _handed[path] = text;
                    return changed;
                }

                if (known is { } then && (changed != then || (_handed.TryGetValue(path, out var handed) && handed != old)))
                    File.Copy(path, Free(Path.GetDirectoryName(id) ?? "", Path.GetFileNameWithoutExtension(id) + " (other version)"));
                if (DateTime.UtcNow - changed > LeftAlone || text.Length < old.Length / 2) KeepBackup(path, changed);
            }

            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            try { SafeFile.Write(path, text); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                var why = new FileInfo(path) is { Exists: true, IsReadOnly: true } ? "it is write-protected" : ex is UnauthorizedAccessException ? "Windows does not allow it" : ex.Message;
                throw new IOException($"{Path.GetFileNameWithoutExtension(path)} could not be saved: {why}", ex);
            }

            _handed[path] = text;
            _texts.Remove(path);
            return File.GetLastWriteTimeUtc(path);
        }
    }

    /// <summary>
    /// A save that was cut short, by a power cut or by another program that would not let go of the note, has left its text
    /// beside it. It becomes a note of its own, or the note itself if that is gone.
    /// </summary>
    private void Rescue()
    {
        foreach (var left in Folders(_root).Prepend(_root).SelectMany(f => Inside(f, d => d.GetFiles("*" + Extension + SafeFile.Unfinished, Readable))))
        {
            if (DateTime.UtcNow - left.LastWriteTimeUtc < GivenUp) continue; // somebody may still be trying
            try
            {
                var note = left.FullName[..^SafeFile.Unfinished.Length];
                var text = Decode(ReadBytes(left.FullName));
                if (text.All(c => c == '\0' || char.IsWhiteSpace(c)) || Load(note)?.Text == text) left.Delete();
                else left.MoveTo(File.Exists(note) ? Free(Relative(_root, left.DirectoryName!), Path.GetFileNameWithoutExtension(note) + " (not saved)") : note);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Log.Write($"{left.Name} is still waiting to be rescued: {ex.Message}");
            }
        }
    }

    public Note Create(string folder, string name, string text)
    {
        lock (_gate)
        {
            var file = Free(folder, name);
            Write(Relative(_root, file), text);
            return Describe(new FileInfo(file), _root);
        }
    }

    /// <summary>Everything that moves notes answers with where they went: the old ids, each with its new one.</summary>
    public Dictionary<string, string> Rename(string id, string name) => Put(id, Path.GetDirectoryName(id) ?? "", name);

    public Dictionary<string, string> Move(string id, string folder) => Put(id, folder, Path.GetFileNameWithoutExtension(id));

    public Dictionary<string, string> Delete(string id) => id.StartsWith(Trash + "/", StringComparison.Ordinal) ? [] : Put(id, Path.Combine(Trash, Path.GetDirectoryName(id) ?? ""), Path.GetFileNameWithoutExtension(id));

    public Dictionary<string, string> Restore(string id) =>
        id.StartsWith(Trash + "/", StringComparison.Ordinal) ? Put(id, Path.GetDirectoryName(id[(Trash.Length + 1)..]) ?? "", Path.GetFileNameWithoutExtension(id)) : [];

    public void EmptyTrash()
    {
        lock (_gate)
        {
            var trash = Path.Combine(_root, Trash);
            foreach (var file in Files(trash).ToList())
            {
                file.IsReadOnly = false;
                file.Delete();
            }

            if (Directory.Exists(trash) && Everything(trash).All(e => e is DirectoryInfo && !IsLink(e))) Directory.Delete(trash, true);
        }
    }

    private Dictionary<string, string> Put(string id, string folder, string name)
    {
        lock (_gate)
        {
            var from = PathOf(id);
            var to = Free(folder, name, from);
            if (from == to || !File.Exists(from)) return [];
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            Move(from, to, File.Move);
            Follow(from, to);
            return new() { [id] = Relative(_root, to) };
        }
    }

    /// <summary>Some drives ignore it when only small and capital letters change, so that goes by way of another name.</summary>
    private static void Move(string from, string to, Action<string, string> move)
    {
        if (string.Equals(from, to, StringComparison.OrdinalIgnoreCase))
        {
            SafeFile.Patiently(from, () => move(from, to + SafeFile.Unfinished));
            from = to + SafeFile.Unfinished;
        }

        SafeFile.Patiently(from, () => move(from, to));
    }

    private void Follow(string from, string to)
    {
        _texts.Remove(from);
        _texts.Remove(to);
        if (_handed.Remove(from, out var text)) _handed[to] = text;
        else _handed.Remove(to);
    }

    /// <summary>Keeps what a note said until now: when somebody comes back to it, and before much of it goes at once.</summary>
    private void KeepBackup(string file, DateTime changed)
    {
        try
        {
            var name = $"{Path.GetFileNameWithoutExtension(file)} ({changed.ToLocalTime():yyyy-MM-dd HH.mm.ss}){Extension}";
            var copy = Path.Combine(_backups, $"{DateTime.Now:yyyy-MM-dd}", Path.GetDirectoryName(Relative(_root, file))!, name);
            if (File.Exists(copy)) return;
            Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
            File.Copy(file, copy);
            var days = Directory.GetDirectories(_backups).Where(d => DateTime.TryParseExact(Path.GetFileName(d), "yyyy-MM-dd", null, DateTimeStyles.None, out _));
            foreach (var old in days.OrderDescending().Skip(DaysOfBackups)) Directory.Delete(old, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Write($"No backup of {Path.GetFileName(file)}: {ex.Message}"); // the new text still has to be saved
        }
    }

    /// <summary>Saves a picture that was put into a note, and answers with what the note calls it.</summary>
    public string AddPicture(byte[] picture, string extension)
    {
        lock (_gate)
        {
            var folder = Directory.CreateDirectory(Path.Combine(_root, Pictures)).FullName;
            var name = $"{DateTime.Now:yyyy-MM-dd-HHmmss}";
            for (var n = 2; File.Exists(Path.Combine(folder, name + extension)); n++) name = $"{DateTime.Now:yyyy-MM-dd-HHmmss}-{n}";
            File.WriteAllBytes(Path.Combine(folder, name + extension), picture);
            return $"{Pictures}/{name}{extension}";
        }
    }

    /// <summary>A picture that a note shows: seen from the note's own folder, or else from the notes folder.</summary>
    public string? PictureFile(string folder, string name) =>
        new[] { Path.Combine(_root, folder, name), Path.Combine(_root, name) }.Select(Path.GetFullPath)
            .FirstOrDefault(f => Targets.IsInside(f, _root) && Path.GetExtension(f).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".gif" or ".webp" && File.Exists(f));

    // ---- folders -------------------------------------------------------------------------------------------------

    public string AddFolder(string name)
    {
        lock (_gate)
        {
            var folder = FreeFolder(name);
            Directory.CreateDirectory(folder);
            return Relative(_root, folder);
        }
    }

    public Dictionary<string, string> RenameFolder(string folder, string name)
    {
        lock (_gate)
        {
            var from = FolderOf(folder);
            var to = FreeFolder(name, from);
            if (from == to) return [];
            var inside = Files(from).Select(f => Path.GetRelativePath(from, f.FullName)).ToList();
            Move(from, to, Directory.Move);
            foreach (var file in inside) Follow(Path.Combine(from, file), Path.Combine(to, file));
            return inside.ToDictionary(f => Relative(_root, Path.Combine(from, f)), f => Relative(_root, Path.Combine(to, f)));
        }
    }

    /// <summary>Takes a folder away. The notes in it stay, without one. If there is anything else in it, nothing happens.</summary>
    public Dictionary<string, string> RemoveFolder(string folder)
    {
        lock (_gate)
        {
            var gone = FolderOf(folder);
            if (IsLink(new DirectoryInfo(gone))) throw new IOException($"{folder} is a link to a folder somewhere else.");
            var (notes, all) = (Files(gone).ToList(), Everything(gone).ToList());
            if (all.Any(e => IsLink(e) || (e is FileInfo && !notes.Exists(n => n.FullName == e.FullName)))) throw new IOException($"{folder} still has other files in it.");
            var moved = new Dictionary<string, string>();
            foreach (var file in notes)
            foreach (var (old, now) in Put(Relative(_root, file.FullName), "", Path.GetFileNameWithoutExtension(file.Name)))
                moved[old] = now;
            // One by one from the innermost: Windows refuses where something has turned up in the meantime.
            foreach (var empty in all.OfType<DirectoryInfo>().Select(d => d.FullName).Reverse().Append(gone)) Directory.Delete(empty);
            return moved;
        }
    }

    private string FolderOf(string folder)
    {
        var path = Path.GetFullPath(Path.Combine(_root, folder));
        return Targets.IsInside(path, _root) && Directory.Exists(path) ? path : throw new ArgumentException($"There is no folder {folder}.");
    }

    /// <summary>Beside the one it takes the place of, or else among the outermost.</summary>
    private string FreeFolder(string name, string? except = null) =>
        FreePath(Tidy(name).Equals(Pictures, StringComparison.OrdinalIgnoreCase) ? name + "_" : name, "New folder",
            tidy => Path.Combine(except is null ? _root : Path.GetDirectoryName(except)!, tidy), except);

    // ---- names ---------------------------------------------------------------------------------------------------

    private string Free(string folder, string name, string? except = null) =>
        FreePath(name, "New note", tidy => PathOf(Path.Combine(folder, tidy + Extension)), except);

    private static string FreePath(string name, string otherwise, Func<string, string> toPath, string? except)
    {
        var tidy = Tidy(name) is { Length: > 0 } good ? good : otherwise;
        for (var n = 1; ; n++)
        {
            var path = toPath(n == 1 ? tidy : $"{tidy} {n}");
            if (string.Equals(path, except, StringComparison.OrdinalIgnoreCase) || !Path.Exists(path)) return path;
        }
    }

    /// <summary>A name Windows takes for a file. Whatever it does not allow in one becomes a space.</summary>
    internal static string Tidy(string name)
    {
        var allowed = string.Concat(name.Select(c => char.IsControl(c) || char.IsWhiteSpace(c) || "\\/:*?\"<>|".Contains(c) ? ' ' : c));
        var tidy = string.Join(' ', allowed.Split(' ', StringSplitOptions.RemoveEmptyEntries)).TrimStart('.', ' ');
        if (tidy.Length > LongestName) tidy = tidy[..(char.IsHighSurrogate(tidy[LongestName - 1]) ? LongestName - 1 : LongestName)];
        tidy = tidy.TrimEnd('.', ' ');
        return Reserved().IsMatch(tidy) ? tidy + "_" : tidy;
    }

    [GeneratedRegex(@"^(con|prn|aux|nul|(com|lpt)[\d¹²³])(\..*)?$", RegexOptions.IgnoreCase)]
    private static partial Regex Reserved();

    // ---- what the notes window remembers -------------------------------------------------------------------------

    /// <summary>Its open tabs, its place on the screen and so on.</summary>
    public JsonObject Memory { get; }

    public void Remember(string what, JsonNode? value)
    {
        if (JsonNode.DeepEquals(Memory[what], value)) return;
        Memory[what] = value?.DeepClone();
        try { SafeFile.Write(_memory, Memory.ToJsonString(DockJson.Options), _memory + ".bak"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Write($"Could not remember the state of the notes window: {ex.Message}"); }
    }

    private static JsonObject? Recall(string file)
    {
        try { return File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file)) as JsonObject : null; }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            Log.Write($"Could not read {file}: {ex.Message}");
            return null;
        }
    }

    // ---- changes from outside ------------------------------------------------------------------------------------

    /// <summary>Reports changes for as long as somebody looks at the notes. Windows tells about them; nothing is polled.</summary>
    public void Watch(bool on)
    {
        if (on == _watcher is not null) return;
        _soon.Stop();
        _watcher?.Dispose();
        _watcher = null;
        if (!on)
        {
            lock (_gate)
            {
                _texts.Clear();
                _handed.Clear();
            }

            return;
        }

        try
        {
            var context = SynchronizationContext.Current;
            _watcher = new FileSystemWatcher(_root)
            {
                IncludeSubdirectories = true,
                NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.LastWrite,
            };
            void Report(object sender, EventArgs e) => context?.Post(_ =>
            {
                if (sender != _watcher) return;
                _soon.Stop();
                _soon.Start();
            }, null);
            _watcher.Created += Report;
            _watcher.Changed += Report;
            _watcher.Deleted += Report;
            _watcher.Renamed += Report;
            _watcher.Error += Report; // so much at once that Windows lost count
            _watcher.EnableRaisingEvents = true;
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or UnauthorizedAccessException)
        {
            Log.Write($"Changes to the notes from outside will not show by themselves: {ex.Message}");
        }
    }

    public void Dispose()
    {
        _watcher?.Dispose();
        _soon.Dispose();
    }
}
