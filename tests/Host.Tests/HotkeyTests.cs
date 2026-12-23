using System.Runtime.InteropServices;
using W0rmerDock.Models;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

public sealed class HotkeyTests
{
    [Theory]
    [InlineData("Ctrl+Alt+K", Hotkey.Ctrl | Hotkey.Alt, 'K')]
    [InlineData("ctrl + shift + 5", Hotkey.Ctrl | Hotkey.Shift, '5')]
    [InlineData("Win+Space", Hotkey.Win, 0x20)]
    [InlineData("F9", 0, 0x78)]
    [InlineData("Alt+Num3", Hotkey.Alt, 0x63)]
    [InlineData("Ctrl+-", Hotkey.Ctrl, 0xBD)]
    public void Reads_combinations(string text, uint modifiers, uint key)
    {
        Assert.True(Hotkey.TryParse(text, out var hotkey));
        Assert.Equal(new Hotkey(modifiers, key), hotkey);
    }

    [Theory]
    [InlineData("")]
    [InlineData("K")] // would swallow the letter everywhere
    [InlineData("Shift+K")]
    [InlineData("Ctrl+")]
    [InlineData("Ctrl+Banana")]
    [InlineData("Hyper+K")]
    public void Refuses_what_would_not_work(string text) => Assert.False(Hotkey.TryParse(text, out _));

    /// <summary>The bug v1 had: a hotkey worked until the next start and was gone.</summary>
    [Fact]
    public void Still_registers_after_a_restart()
    {
        using var box = new Sandbox();
        var first = new ConfigStore(box.Paths);
        first.Save(new DockConfig { Items = [new DockItem { Id = "app", Name = "App", Hotkey = "Ctrl+Alt+Shift+F22" }] });

        var afterRestart = new ConfigStore(box.Paths).Current;

        OnUiThread(() =>
        {
            using var hotkeys = new HotkeyService();
            string? pressed = null;
            hotkeys.Pressed += id => pressed = id;
            Assert.Empty(hotkeys.Apply(afterRestart.Apps));

            // Windows now considers the combination taken, which is the proof that it is really registered.
            using var other = new HotkeyService();
            Assert.Equal(["app"], other.Apply(afterRestart.Apps));

            SendMessage(hotkeys.Handle, 0x0312, 1, 0);
            Assert.Equal("app", pressed);
        });
    }

    [Fact]
    public void Works_for_apps_inside_folders()
    {
        var config = new DockConfig
        {
            Items = [new DockItem { Kind = "folder", Items = [new DockItem { Id = "inside", Hotkey = "Ctrl+Alt+Shift+F23" }] }],
        };
        OnUiThread(() =>
        {
            using var hotkeys = new HotkeyService();
            using var other = new HotkeyService();
            hotkeys.Apply(config.Apps);
            Assert.Equal(["inside"], other.Apply(config.Apps));
        });
    }

    private static void OnUiThread(Action test)
    {
        Exception? failure = null;
        var thread = new Thread(() => { try { test(); } catch (Exception ex) { failure = ex; } });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (failure is not null) throw new Xunit.Sdk.XunitException(failure.ToString());
    }

    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr w, IntPtr l);
}
