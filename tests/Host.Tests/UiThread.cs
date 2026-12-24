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
    public static void Run(Func<Task> test) => Run(() =>
    {
        SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        for (var running = test(); ; Thread.Sleep(1))
        {
            Application.DoEvents();
            if (!running.IsCompleted) continue;
            running.GetAwaiter().GetResult();
            return;
        }
    });

    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr w, IntPtr l);
}
