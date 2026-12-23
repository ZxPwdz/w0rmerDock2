using Microsoft.Win32;

namespace W0rmerDock.Services;

/// <summary>
/// "Start with Windows". The registry entry itself is the setting, so what the menu shows is always what will happen.
/// (v1 only ticked a box in its own settings file.)
/// </summary>
public sealed class Autostart(string runKey = @"Software\Microsoft\Windows\CurrentVersion\Run")
{
    private const string Name = "w0rmerDock2";

    private static string Command => $"\"{Environment.ProcessPath}\"";

    public bool IsOn
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(runKey);
            return key?.GetValue(Name) is string;
        }
        set
        {
            using var key = Registry.CurrentUser.CreateSubKey(runKey);
            if (value) key.SetValue(Name, Command);
            else key.DeleteValue(Name, throwOnMissingValue: false);
        }
    }

    /// <summary>Keeps an existing entry working after the dock's folder was moved.</summary>
    public void FollowMove()
    {
        if (IsOn) IsOn = true;
    }
}
