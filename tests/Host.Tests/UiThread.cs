using System.Runtime.InteropServices;

namespace W0rmerDock.Tests;

/// <summary>For what owns a window: runs a test on a thread like the one the dock runs on.</summary>
internal static class UiThread
{
    public static void Run(Action test)
    {
        Exception? failure = null;
        var thread = new Thread(() => { try { test(); } catch (Exception ex) { failure = ex; } });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (failure is not null) throw new Xunit.Sdk.XunitException(failure.ToString());
    }

    /// <summary>The same with messages flowing meanwhile, for what takes a moment.</summary>
    public static void Run(Func<Task> test) => Run(() => Pump(test));

    /// <summary>
    /// The same on a desktop of its own, where a test can show windows that nobody sees. The web engine can't come along.
    /// </summary>
    public static void RunUnseen(Func<Task> test)
    {
        const uint everything = 0x10000000;
        var desktop = CreateDesktop($"w0rmerDock test {Guid.NewGuid():N}", null, 0, 0, everything, 0);
        try
        {
            Run(() =>
            {
                // Only a thread without windows can go elsewhere, and COM keeps one here.
                CoUninitialize();
                var there = SetThreadDesktop(desktop) && !Native.Win32.IsOnVisibleDesktop();
                CoInitializeEx(0, 2);
                if (!there) throw new InvalidOperationException("Could not leave the desktop somebody works on, so nothing may be shown.");
                Pump(test);
            });
        }
        finally
        {
            CloseDesktop(desktop);
        }
    }

    public static void RunUnseen(Action test) => RunUnseen(() =>
    {
        test();
        return Task.CompletedTask;
    });

    private static void Pump(Func<Task> test)
    {
        SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        for (var running = test(); ; Thread.Sleep(1))
        {
            Application.DoEvents();
            if (!running.IsCompleted) continue;
            running.GetAwaiter().GetResult();
            return;
        }
    }

    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr w, IntPtr l);
    [DllImport("user32.dll", EntryPoint = "CreateDesktopW", CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateDesktop(string name, string? device, IntPtr mode, uint flags, uint access, IntPtr security);
    [DllImport("user32.dll")] private static extern bool SetThreadDesktop(IntPtr desktop);
    [DllImport("user32.dll")] private static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("ole32.dll")] private static extern void CoUninitialize();
    [DllImport("ole32.dll")] private static extern int CoInitializeEx(IntPtr reserved, uint how);
}
