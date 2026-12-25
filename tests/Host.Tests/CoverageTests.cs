using System.Runtime.InteropServices;
using W0rmerDock.Services;

namespace W0rmerDock.Tests;

public sealed class CoverageTests
{
    [Fact]
    public void Effects_rest_while_the_screen_is_off() => UiThread.Run(() =>
    {
        using var dock = new Form();
        _ = dock.Handle;
        using var coverage = new CoverageWatcher(dock);
        Report(coverage, 1); // on, whatever the real screen is while the tests run
        var changes = new List<bool>();
        coverage.Changed += () => changes.Add(coverage.Hidden);

        foreach (var state in (int[])[2, 0, 2, 1]) Report(coverage, state); // dimmed, off, dimmed, on
        Assert.Equal([true, false], changes);
    });

    /// <summary>The way Windows says it: which setting, how long its value is, the value.</summary>
    private static void Report(CoverageWatcher coverage, int state)
    {
        var message = Marshal.AllocHGlobal(24);
        Marshal.WriteInt32(message, 16, sizeof(int));
        Marshal.WriteInt32(message, 20, state);
        UiThread.SendMessage(coverage.Handle, 0x0218, 0x8013, message);
        Marshal.FreeHGlobal(message);
    }
}
