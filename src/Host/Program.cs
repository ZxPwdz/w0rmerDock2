using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using W0rmerDock.Native;
using W0rmerDock.Services;

namespace W0rmerDock;

internal static class Program
{
    private const string RestartedFlag = "--restarted";
    private static string[] _arguments = [];

    [STAThread]
    private static void Main(string[] arguments)
    {
        ApplicationConfiguration.Initialize();
        _arguments = arguments;

        // "--data <folder>" runs a separate dock with its own settings, for trying things out.
        var at = Array.IndexOf(arguments, "--data");
        var paths = new AppPaths(AppContext.BaseDirectory, at >= 0 && at + 1 < arguments.Length ? Path.GetFullPath(arguments[at + 1]) : null);
        Log.Open(paths.Log);
        Application.ThreadException += (_, e) => Log.Write($"Unexpected: {e.Exception}");
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log.Write($"Fatal: {e.ExceptionObject}");

        // One dock per data folder. Starting it again opens the settings of the one that is running.
        var name = "w0rmerDock2-" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(paths.Data.ToLowerInvariant())))[..12];
        using var only = new Mutex(false, name);
        using var knock = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-show");
        using var bye = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-quit");
        if (arguments.Contains("--quit")) // closes the running one and returns when it is gone, for build.ps1
        {
            if (Claim(only, 0)) { only.ReleaseMutex(); return; }
            bye.Set();
            if (Claim(only, 10000)) only.ReleaseMutex();
            else Environment.ExitCode = 1;
            return;
        }

        if (!Claim(only, arguments.Contains(RestartedFlag) ? 5000 : 0))
        {
            knock.Set();
            return;
        }

        try
        {
            using var app = new DockApp(paths);
            var listening = ThreadPool.RegisterWaitForSingleObject(knock, (_, _) => app.ShowYourself(), null, -1, false);
            var leaving = ThreadPool.RegisterWaitForSingleObject(bye, (_, _) => app.Quit(), null, -1, true);
            Application.Run(app);
            listening.Unregister(null);
            leaving.Unregister(null);
        }
        finally
        {
            only.ReleaseMutex();
        }

        // Everything is saved and closed by now. Returning would still let every library clean up after itself, and once a
        // window has had the keyboard, the web engine's part of that calls into a piece of Windows that is already gone.
        Win32.EndNow(Environment.ExitCode);
    }

    private static bool Claim(Mutex only, int wait)
    {
        try { return only.WaitOne(wait); }
        catch (AbandonedMutexException) { return true; } // the last one crashed; the place is free
    }

    public static void Restart()
    {
        var again = new ProcessStartInfo(Environment.ProcessPath!) { UseShellExecute = false };
        foreach (var argument in _arguments.Append(RestartedFlag).Distinct()) again.ArgumentList.Add(argument);
        Process.Start(again)?.Dispose();
    }
}
