using System.Runtime.InteropServices;
using W0rmerDock.Models;
using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <summary>
/// System-wide hotkeys. In v1 a hotkey was stored on a temporary copy of the icon and lost again; here they are part
/// of the saved settings, and are registered afresh every time those change.
/// </summary>
public sealed class HotkeyService : NativeWindow, IDisposable
{
    private readonly Dictionary<int, string> _registered = [];

    public HotkeyService() => CreateHandle(new CreateParams { Parent = new IntPtr(-3) }); // message-only window

    public event Action<string>? Pressed;

    /// <summary>Registers these and nothing else. Returns the ids whose keys another program already owns.</summary>
    public List<string> Apply(IEnumerable<DockItem> apps)
    {
        Clear();
        var taken = new List<string>();
        foreach (var app in apps.Where(a => !string.IsNullOrWhiteSpace(a.Hotkey)))
        {
            var id = _registered.Count + 1;
            if (Hotkey.TryParse(app.Hotkey!, out var key)
                && RegisterHotKey(Handle, id, key.Modifiers | Hotkey.NoRepeat, key.Key))
                _registered[id] = app.Id;
            else
                taken.Add(app.Id);
        }

        return taken;
    }

    private void Clear()
    {
        foreach (var id in _registered.Keys) UnregisterHotKey(Handle, id);
        _registered.Clear();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Win32.WM_HOTKEY && _registered.TryGetValue((int)m.WParam, out var app)) Pressed?.Invoke(app);
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        Clear();
        DestroyHandle();
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnregisterHotKey(IntPtr hwnd, int id);
}

/// <summary>A key combination written the way people write it, such as "Ctrl+Alt+K".</summary>
public readonly record struct Hotkey(uint Modifiers, uint Key)
{
    public const uint Alt = 1, Ctrl = 2, Shift = 4, Win = 8, NoRepeat = 0x4000;

    private static readonly Dictionary<string, Keys> Named = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Space"] = Keys.Space, ["Tab"] = Keys.Tab, ["Enter"] = Keys.Enter, ["Esc"] = Keys.Escape,
        ["Backspace"] = Keys.Back, ["Insert"] = Keys.Insert, ["Delete"] = Keys.Delete, ["Home"] = Keys.Home,
        ["End"] = Keys.End, ["PageUp"] = Keys.PageUp, ["PageDown"] = Keys.PageDown, ["Up"] = Keys.Up,
        ["Down"] = Keys.Down, ["Left"] = Keys.Left, ["Right"] = Keys.Right, ["Pause"] = Keys.Pause,
        ["-"] = Keys.OemMinus, ["="] = Keys.Oemplus, [","] = Keys.Oemcomma, ["."] = Keys.OemPeriod,
        ["/"] = Keys.Oem2, [";"] = Keys.Oem1, ["'"] = Keys.Oem7, ["["] = Keys.Oem4, ["]"] = Keys.Oem6,
        ["\\"] = Keys.Oem5, ["`"] = Keys.Oem3,
    };

    public static bool TryParse(string text, out Hotkey hotkey)
    {
        hotkey = default;
        var parts = text.Split('+', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return false;

        uint modifiers = 0;
        foreach (var part in parts[..^1])
        {
            switch (part.ToUpperInvariant())
            {
                case "CTRL": modifiers |= Ctrl; break;
                case "ALT": modifiers |= Alt; break;
                case "SHIFT": modifiers |= Shift; break;
                case "WIN": modifiers |= Win; break;
                default: return false;
            }
        }

        if (KeyFor(parts[^1]) is not { } key) return false;
        // A plain letter or arrow would stop working everywhere else, so those need Ctrl, Alt or Win.
        var isFunctionKey = key is >= Keys.F1 and <= Keys.F24 or Keys.Pause;
        if (!isFunctionKey && (modifiers & (Ctrl | Alt | Win)) == 0) return false;
        hotkey = new Hotkey(modifiers, (uint)key);
        return true;
    }

    private static Keys? KeyFor(string name)
    {
        if (name.Length == 1 && char.IsAsciiLetterOrDigit(name[0])) return (Keys)char.ToUpperInvariant(name[0]);
        if (name[0] is 'F' or 'f' && int.TryParse(name[1..], out var number) && number is >= 1 and <= 24)
            return Keys.F1 + (number - 1);
        if (name.StartsWith("Num", StringComparison.OrdinalIgnoreCase) && int.TryParse(name[3..], out var digit) && digit is >= 0 and <= 9)
            return Keys.NumPad0 + digit;
        return Named.TryGetValue(name, out var key) ? key : null;
    }
}
