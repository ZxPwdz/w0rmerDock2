using Microsoft.Win32;

namespace W0rmerDock.Services;

/// <summary>
/// "Start with Windows". The registry entry itself is the setting, so what the menu shows is always what will happen.
/// (v1 only ticked a box in its own settings file.)
/// </summary>
public sealed class Autostart(string root = @"Software\Microsoft\Windows\CurrentVersion")
{
    private const string Name = "w0rmerDock2";

    private static string Command => $"\"{Environment.ProcessPath}\"";

    private string RunKey => root + @"\Run";

    /// <summary>Task Manager switches a program off here and leaves its entry alone. An odd first byte means "off".</summary>
    private string ApprovedKey => root + @"\Explorer\StartupApproved\Run";

    public bool IsOn
    {
        get
        {
            using var run = Registry.CurrentUser.OpenSubKey(RunKey);
            using var approved = Registry.CurrentUser.OpenSubKey(ApprovedKey);
            if (run?.GetValue(Name) is not string) return false;
            return approved?.GetValue(Name) is not byte[] { Length: > 0 } state || state[0] % 2 == 0;
        }
        set
        {
            using var run = Registry.CurrentUser.CreateSubKey(RunKey);
            using var approved = Registry.CurrentUser.OpenSubKey(ApprovedKey, writable: true);
            approved?.DeleteValue(Name, throwOnMissingValue: false);
            if (value) run.SetValue(Name, Command);
            else run.DeleteValue(Name, throwOnMissingValue: false);
        }
    }

    /// <summary>Keeps an existing entry working after the dock's folder was moved.</summary>
    public void FollowMove()
    {
        using var run = Registry.CurrentUser.OpenSubKey(RunKey, writable: true);
        if (run?.GetValue(Name) is string old && !File.Exists(old.Trim('"'))) run.SetValue(Name, Command);
    }
}
