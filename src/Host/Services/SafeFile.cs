using System.Text;

namespace W0rmerDock.Services;

/// <summary>
/// Saves a file so that it can never end up half written: the text goes to a new file first, which then takes the place
/// of the old one.
/// </summary>
internal static class SafeFile
{
    /// <summary>The new file's ending. One that is still there later has a text in it that never made it to its place.</summary>
    public const string Unfinished = ".new";

    private static readonly int[] Pauses = [20, 60, 150, 300];

    /// <param name="previous">Where to keep the version before this one, if it is worth keeping.</param>
    public static void Write(string file, string text, string? previous = null)
    {
        var fresh = file + Unfinished;
        Patiently(fresh, () =>
        {
            using var stream = new FileStream(fresh, FileMode.Create, FileAccess.Write, FileShare.Read);
            try
            {
                stream.Write(Encoding.UTF8.GetBytes(text));
                stream.Flush(flushToDisk: true); // or a power cut could leave a file with nothing in it
            }
            catch (IOException)
            {
                stream.SetLength(0); // the disk is full, and half a text is no use to anybody
                throw;
            }
        });
        Patiently(file, () =>
        {
            if (File.Exists(file)) File.Replace(fresh, file, previous, ignoreMetadataErrors: true);
            else File.Move(fresh, file, overwrite: true);
        });
    }

    /// <summary>Tries again for half a second. A virus scanner or a backup has a file open only for a moment.</summary>
    public static void Patiently(string file, Action act)
    {
        for (var i = 0; ; i++)
        {
            try
            {
                act();
                return;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && i < Pauses.Length && !IsProtected(file))
            {
                Thread.Sleep(Pauses[i]);
            }
        }
    }

    private static bool IsProtected(string file) => new FileInfo(file) is { Exists: true, IsReadOnly: true };
}
