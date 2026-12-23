using System.Collections.Concurrent;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using W0rmerDock.Desktop;
using W0rmerDock.Native;
using W0rmerDock.Windows;

namespace W0rmerDock.WindowGate;

/// <summary>
/// The go / no-go test for the dock's window, run on the real desktop with real input. A checkerboard window sits
/// behind the dock: it proves the glow is truly see-through and catches the clicks that should fall through.
/// </summary>
internal static class Program
{
    private static readonly Rectangle Area = new(360, 0, 1000, 420);
    private static readonly ConcurrentQueue<JsonElement> FromPage = new();
    private static readonly ConcurrentQueue<ExternalDrag> Drags = new();
    private static readonly string Shots = Directory.CreateDirectory(
        Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "artifacts")).FullName;

    private static DockWindow _dock = null!;
    private static Backdrop _backdrop = null!;
    private static int _failed;

    [STAThread]
    private static int Main()
    {
        Application.EnableVisualStyles();
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        var cursor = DesktopInput.CursorPosition;
        _backdrop = new Backdrop { Bounds = Area };
        _dock = new DockWindow { Bounds = Area };
        _dock.PageMessage += json => FromPage.Enqueue(JsonDocument.Parse(json).RootElement);
        _dock.DragFromOutside += Drags.Enqueue;
        _dock.Load += async (_, _) =>
        {
            try
            {
                Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "00FFFFFF");
                var environment = await CoreWebView2Environment.CreateAsync(null,
                    Path.Combine(AppContext.BaseDirectory, "webview"));
                await _dock.InitializeAsync(environment);
                _dock.Page!.SetVirtualHostNameToFolderMapping("gate.local",
                    Path.Combine(AppContext.BaseDirectory, "page"), CoreWebView2HostResourceAccessKind.Allow);
                _dock.Page.NewWindowRequested += (_, e) => e.Handled = true; // or a misdirected drop opens a window
                _dock.Page.Navigate("https://gate.local/index.html");
                _ = Task.Run(RunChecks);
            }
            catch (Exception ex)
            {
                Report("the window starts", false, ex.ToString());
                Application.Exit();
            }
        };

        _backdrop.Show();
        Application.Run(_dock);
        DesktopInput.CursorPosition = cursor;
        Console.WriteLine(_failed == 0 ? "GATE: GO" : $"GATE: NO-GO ({_failed} failed)");
        return _failed;
    }

    private static void RunChecks()
    {
        try
        {
            Check();
        }
        catch (Exception ex)
        {
            Report("the run finishes", false, ex.Message);
        }

        _dock.Invoke(Application.Exit);
    }

    private static void Check()
    {
        var ready = Wait("ready", 10_000) ?? throw new TimeoutException("The page never loaded.");
        int Get(string name) => (int)ready.GetProperty(name).GetDouble();
        var solid = new Rectangle(Get("x"), Get("y"), Get("w"), Get("h"));
        Ui(() =>
        {
            _dock.SetSolidAreas([solid]);
            _dock.Layer = DockLayer.Top;
            // Directly under the dock, so none of your own windows can end up in between.
            _backdrop.StayBehind(_dock.Handle);
            Win32.SetWindowPos(_backdrop.Handle, _dock.Handle, 0, 0, 0, 0,
                Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE);
        });
        // The web engine keeps an invisible window over the whole area. On the desktop layer it lies right on top of the
        // dock, so it has to here as well: it must not swallow anything.
        Thread.Sleep(500);
        var helper = EngineWindow();
        Report("the web engine's own window lets everything through", helper != IntPtr.Zero && IsClickThrough(helper));
        Win32.SetWindowPos(helper, Win32.HWND_TOPMOST, 0, 0, 0, 0, Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE);
        Thread.Sleep(500);

        var input = new DesktopInput(() => Handle(_dock), () => Handle(_backdrop));
        Point On(int x, int y) => new(Area.X + x, Area.Y + y);
        var iconA = On(200 + 5 + 60 + 26, 160 + 5 + 18 + 26);
        var iconB = On(200 + 5 + 140 + 26, 160 + 5 + 18 + 26);

        // ---- see-through ----
        input.MoveTo(Area.X + 20, Area.Y + 20);
        Thread.Sleep(200);
        using (var shot = Save("gate-1-transparent"))
        {
            // 14px above the bar the glow is about half strength; compare it over a white and a black square.
            var (white, black) = _backdrop.SquaresAt(y: 160 - 14, fromX: 400);
            var overWhite = shot.GetPixel(white, 160 - 14);
            var overBlack = shot.GetPixel(black, 160 - 14);
            Report("the glow blends with what is behind it",
                overWhite is { R: > 240, G: > 40 and < 235 } && overBlack is { R: > 20 and < 215, G: < 12 },
                $"over white {overWhite}, over black {overBlack}");

            var (w2, b2) = _backdrop.SquaresAt(y: 40, fromX: 400);
            Report("empty space shows the desktop untouched",
                shot.GetPixel(w2, 40).ToArgb() == Color.White.ToArgb() && shot.GetPixel(b2, 40).ToArgb() == Color.Black.ToArgb(),
                $"{shot.GetPixel(w2, 40)}, {shot.GetPixel(b2, 40)}");
        }

        // ---- mouse ----
        var focusBefore = Win32.GetForegroundWindow();
        input.MoveTo(iconA.X, iconA.Y);
        Report("hover reaches the page", Wait("hover")?.GetProperty("id").GetString() == "a");
        Thread.Sleep(250);
        Save("gate-2-hover").Dispose();

        input.Click(iconA.X, iconA.Y);
        Report("a click on an icon reaches the page", Wait("click")?.GetProperty("id").GetString() == "a");
        Report("...and does not take focus from your program", Win32.GetForegroundWindow() == focusBefore,
            Win32.ClassNameOf(Win32.GetForegroundWindow()));
        Report("...and does not leak to the window behind", _backdrop.Clicks.IsEmpty);

        input.Click(iconB.X, iconB.Y, right: true);
        var menu = Wait("menu");
        Report("right-click reaches the page at the right spot",
            menu?.GetProperty("id").GetString() == "b" && Math.Abs(menu.Value.GetProperty("x").GetDouble() - (iconB.X - Area.X)) < 2,
            menu?.ToString());

        var empty = On(60, 60);
        input.Click(empty.X, empty.Y);
        Report("a click on empty space goes through to what is behind",
            _backdrop.Clicks.TryDequeue(out var hit) && hit == new Point(60, 60), hit.ToString());

        // ---- dragging an icon out of the dock ----
        FromPage.Clear();
        input.Drag(8, (iconA.X, iconA.Y), (iconA.X, Area.Y + 30), (Area.X + 40, Area.Y + 30));
        var end = Wait("dragend");
        Report("an icon can be dragged out past the dock's edge",
            end is { } e && e.GetProperty("x").GetDouble() < 60 && e.GetProperty("y").GetDouble() < 50, end?.ToString());

        // ---- dropping a file in ----
        var file = Path.Combine(AppContext.BaseDirectory, "page", "index.html");
        using (var source = Ui(() => new FileSource(file) { Location = On(860, 20), TopMost = true }))
        {
            Ui(source.Show);
            Thread.Sleep(250);
            var grab = new Point(source.Left + 40, source.Top + 25);
            new DesktopInput(() => Handle(source)).Drag(12, (grab.X, grab.Y), (iconB.X, iconB.Y - 10), (iconB.X, iconB.Y));
            Thread.Sleep(300);
            var dropped = Drags.LastOrDefault(d => d.Phase == DragPhase.Drop);
            Report("a dropped file arrives with its full path", dropped?.Items.FirstOrDefault()?.Target == file,
                dropped is null ? "phases seen: " + string.Join(",", Drags.Select(d => d.Phase).Distinct()) : dropped.Items.FirstOrDefault()?.Target);
            Report("...and its position is known while dragging", Drags.Any(d => d.Phase == DragPhase.Over
                && Math.Abs(d.Position.X - (iconB.X - Area.X)) < 3));
            Ui(source.Close);
        }

        // ---- typing ----
        input.Click(empty.X, empty.Y); // stands in for the program you were working in
        var working = Win32.GetForegroundWindow();
        Ui(() => { _dock.SetKeyboard(true); _dock.PostJson("\"focus\""); });
        Thread.Sleep(400);
        input.Type("Design");
        Thread.Sleep(200);
        var typed = FromPage.LastOrDefault(m => m.GetProperty("type").GetString() == "typed");
        Report("typing works when the page asks for the keyboard",
            typed.ValueKind != JsonValueKind.Undefined && typed.GetProperty("text").GetString() == "Design");
        Ui(() => _dock.SetKeyboard(false));
        Thread.Sleep(150);
        Report("...and focus goes back to where it was", working == Handle(_backdrop) && Win32.GetForegroundWindow() == working);

        // ---- stacking ----
        Ui(() => { _backdrop.StayBehind(IntPtr.Zero); _backdrop.TopMost = false; _dock.Layer = DockLayer.Desktop; });
        Thread.Sleep(200);
        Ui(() => Win32.SetWindowPos(_dock.Handle, Win32.HWND_TOP, 0, 0, 0, 0,
            Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE));
        Thread.Sleep(150);
        Report("it stays behind every other window", WindowsBelowDock().Count == 0, string.Join(", ", WindowsBelowDock()));

        Ui(_backdrop.Hide);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!)!;
        shell.ToggleDesktop();
        Thread.Sleep(1500);
        var probe = On(500, 200);
        var visible = DesktopInput.RootWindowAt(probe.X, probe.Y) == Handle(_dock);
        // Someone opens a program now: it belongs in front of the dock, and the dock in front of the desktop.
        Ui(() => { _backdrop.Show(); Win32.SetForegroundWindow(_backdrop.Handle); });
        Thread.Sleep(700);
        var behind = DesktopInput.RootWindowAt(probe.X, probe.Y) == Handle(_backdrop);
        Ui(() => _backdrop.Left += Area.Width);
        Thread.Sleep(100);
        var stillVisible = DesktopInput.RootWindowAt(probe.X, probe.Y) == Handle(_dock);
        Ui(_backdrop.Hide);
        Thread.Sleep(300);
        shell.ToggleDesktop();
        Thread.Sleep(1500);
        Report("it is still there after Show Desktop (Win+D)", visible);
        Report("...behind a program that is opened then", behind);
        Report("...and still on the desktop beside it", stillVisible);
        Report("...and drops behind again when your windows return", WindowsBelowDock().Count == 0,
            string.Join(", ", WindowsBelowDock()));

        // ---- does the web engine take its window back? ----
        Ui(() => _dock.Page!.Reload());
        Wait("ready", 5000);
        Ui(() => _dock.Height += 60);
        Ui(() => { _dock.Raised = true; _dock.Raised = false; });
        Thread.Sleep(300);
        Report("the web engine's window still lets everything through", EngineWindow() == helper && IsClickThrough(helper));
    }

    private static bool IsClickThrough(IntPtr window) =>
        (Win32.GetWindowLongPtr(window, Win32.GWL_EXSTYLE).ToInt64() & Win32.WS_EX_TRANSPARENT) != 0;

    /// <summary>The invisible window that WebView2 lays over the page.</summary>
    private static IntPtr EngineWindow()
    {
        var engine = Ui(() => _dock.Page!.BrowserProcessId);
        for (var w = Win32.GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = Win32.GetWindow(w, Win32.GW_HWNDNEXT))
        {
            Win32.GetWindowThreadProcessId(w, out var process);
            if (process == engine && Win32.IsWindowVisible(w)
                && Win32.GetLayeredWindowAttributes(w, out _, out var opacity, out _) && opacity == 0) return w;
        }

        return IntPtr.Zero;
    }

    /// <summary>Visible windows underneath the dock, leaving out the desktop itself.</summary>
    private static List<string> WindowsBelowDock()
    {
        var below = new List<string>();
        for (var w = Win32.GetWindow(Handle(_dock), 2); w != IntPtr.Zero; w = Win32.GetWindow(w, 2))
        {
            if (Win32.IsWindowVisible(w) && Win32.ClassNameOf(w) is var name && name is not ("Progman" or "WorkerW"))
                below.Add(name);
        }

        return below;
    }

    private static JsonElement? Wait(string type, int timeout = 1500)
    {
        for (var waited = 0; waited < timeout; waited += 25)
        {
            while (FromPage.TryDequeue(out var message))
                if (message.GetProperty("type").GetString() == type) return message;
            Thread.Sleep(25);
        }

        return null;
    }

    /// <summary>Photographs the test area, but only while nothing except the test's own windows is in it.</summary>
    private static Bitmap Save(string name)
    {
        for (var y = Area.Top + 5; y < Area.Bottom; y += 40)
            for (var x = Area.Left + 5; x < Area.Right; x += 40)
                if (DesktopInput.RootWindowAt(x, y) is var w && w != Handle(_dock) && w != Handle(_backdrop))
                    throw new InvalidOperationException($"Another window ({Win32.ClassNameOf(w)}) is in the test area at {x},{y}, so no picture was taken.");
        var shot = ScreenShot.Take(Area);
        shot.Save(Path.Combine(Shots, name + ".png"), ImageFormat.Png);
        return shot;
    }

    private static void Report(string what, bool ok, string? detail = null)
    {
        if (!ok) _failed++;
        Console.WriteLine($"{(ok ? "PASS" : "FAIL")}  {what}{(ok || detail is null ? "" : "  <- " + detail)}");
    }

    private static IntPtr Handle(Form form) => Ui(() => form.Handle);
    private static void Ui(Action action) => _dock.Invoke(action);
    private static T Ui<T>(Func<T> read) => _dock.Invoke(read);
}

/// <summary>A black and white checkerboard that remembers where it was clicked.</summary>
internal sealed class Backdrop : Form
{
    private const int Square = 20;
    private IntPtr _front;

    public ConcurrentQueue<Point> Clicks { get; } = new();

    public Backdrop()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        DoubleBuffered = true;
        Text = "Window gate backdrop";
    }

    protected override bool ShowWithoutActivation => true;

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.Clear(Color.White);
        for (var y = 0; y < Height / Square + 1; y++)
            for (var x = y % 2; x < Width / Square + 1; x += 2)
                e.Graphics.FillRectangle(Brushes.Black, x * Square, y * Square, Square, Square);
    }

    /// <summary>A click activates this window, and would otherwise bring it in front of that one.</summary>
    public void StayBehind(IntPtr window) => _front = window;

    protected override void OnMouseDown(MouseEventArgs e) => Clicks.Enqueue(e.Location);

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Win32.WM_WINDOWPOSCHANGING && _front != IntPtr.Zero)
        {
            var position = Marshal.PtrToStructure<Win32.WINDOWPOS>(m.LParam);
            position.hwndInsertAfter = _front;
            position.flags &= ~Win32.SWP_NOZORDER;
            Marshal.StructureToPtr(position, m.LParam, false);
        }

        base.WndProc(ref m);
    }

    /// <summary>The middle of the first white and first black square at this height, from the given x on.</summary>
    public (int White, int Black) SquaresAt(int y, int fromX)
    {
        var first = fromX / Square;
        var firstIsBlack = (first + y / Square) % 2 == 0;
        var a = first * Square + Square / 2;
        return firstIsBlack ? (a + Square, a) : (a, a + Square);
    }
}

/// <summary>A little window you can drag a file out of, standing in for Explorer.</summary>
internal sealed class FileSource : Form
{
    private readonly string _path;

    public FileSource(string path)
    {
        _path = path;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        Size = new Size(80, 50);
        BackColor = Color.Gold;
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= Win32.WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override void OnMouseDown(MouseEventArgs e) =>
        DoDragDrop(new DataObject(DataFormats.FileDrop, new[] { _path }), DragDropEffects.Copy | DragDropEffects.Link);
}
