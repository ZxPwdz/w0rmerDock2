using System.Text.Json;
using System.Text.Json.Nodes;
using W0rmerDock.Models;

namespace W0rmerDock.Services;

/// <summary>
/// Loads and saves dock.json without ever risking it: a save goes to a new file that then replaces the old one, the
/// previous version is kept beside it, and one copy per day is kept for ten days.
/// </summary>
public sealed class ConfigStore
{
    private const int DailyBackups = 10;
    private readonly AppPaths _paths;

    public ConfigStore(AppPaths paths)
    {
        _paths = paths;
        var loaded = Read(paths.Config) ?? Read(Previous);
        IsFirstRun = loaded is null;
        Current = loaded ?? new DockConfig();
    }

    public DockConfig Current { get; private set; }

    /// <summary>True when there was nothing to load.</summary>
    public bool IsFirstRun { get; }

    private string Previous => _paths.Config + ".bak";

    /// <summary>Changes only the named settings, so two windows can never overwrite each other's.</summary>
    public void Merge(JsonObject patch)
    {
        var merged = (JsonObject)JsonSerializer.SerializeToNode(Current, DockJson.Options)!;
        foreach (var (name, value) in patch) merged[name] = value?.DeepClone();
        Current = merged.Deserialize<DockConfig>(DockJson.Options)!;
    }

    public void Save(DockConfig config)
    {
        Current = config;
        Save();
    }

    public void Save()
    {
        var fresh = _paths.Config + ".new";
        File.WriteAllText(fresh, JsonSerializer.Serialize(Current, DockJson.Options));
        if (File.Exists(_paths.Config))
        {
            KeepDailyBackup();
            File.Replace(fresh, _paths.Config, Previous);
        }
        else
        {
            File.Move(fresh, _paths.Config);
        }
    }

    private void KeepDailyBackup()
    {
        var today = Path.Combine(_paths.Backups, $"dock-{DateTime.Now:yyyy-MM-dd}.json");
        if (File.Exists(today)) return;
        File.Copy(_paths.Config, today);
        foreach (var old in Directory.GetFiles(_paths.Backups, "dock-*.json").OrderDescending().Skip(DailyBackups))
            File.Delete(old);
    }

    private static DockConfig? Read(string file)
    {
        if (!File.Exists(file)) return null;
        try
        {
            return JsonSerializer.Deserialize<DockConfig>(File.ReadAllText(file), DockJson.Options);
        }
        catch (JsonException ex)
        {
            // Probably edited by hand. Put it aside so it can be repaired instead of being overwritten.
            var aside = $"{file}.damaged-{DateTime.Now:yyyyMMdd-HHmmss}";
            File.Copy(file, aside, overwrite: true);
            Log.Write($"Could not read {file} ({ex.Message}). Kept a copy as {Path.GetFileName(aside)}.");
            return null;
        }
    }
}
