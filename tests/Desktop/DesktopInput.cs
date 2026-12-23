using System.Runtime.InteropServices;

namespace W0rmerDock.Desktop;

/// <summary>
/// Real mouse and keyboard input, sent the same way a device driver's input arrives. Asking Windows "what is at this
/// point" is not good enough to prove click-through; only an actual click is.
///
/// Every action first checks that it will land on one of the windows it was told about, so a test can never click or
/// type into whatever else is open on the desktop.
/// </summary>
internal sealed class DesktopInput(params Func<IntPtr>[] allowedWindows)
{
    public void MoveTo(int x, int y) => Send(Mouse(x, y, MOVE | ABSOLUTE));

    public void Click(int x, int y, bool right = false)
    {
        MoveTo(x, y);
        Thread.Sleep(60);
        RequireOwnWindowAt(x, y);
        Send(Mouse(x, y, right ? RIGHTDOWN : LEFTDOWN));
        Thread.Sleep(40);
        Send(Mouse(x, y, right ? RIGHTUP : LEFTUP));
        Thread.Sleep(120);
    }

    /// <summary>Presses at the first point, travels through the rest and lets go at the last one.</summary>
    public void Drag(int stepDelay, params (int X, int Y)[] path)
    {
        MoveTo(path[0].X, path[0].Y);
        Thread.Sleep(80);
        RequireOwnWindowAt(path[0].X, path[0].Y);
        Send(Mouse(path[0].X, path[0].Y, LEFTDOWN));
        Thread.Sleep(80);
        for (var leg = 1; leg < path.Length; leg++)
        {
            const int steps = 14;
            for (var i = 1; i <= steps; i++)
            {
                MoveTo(path[leg - 1].X + (path[leg].X - path[leg - 1].X) * i / steps,
                       path[leg - 1].Y + (path[leg].Y - path[leg - 1].Y) * i / steps);
                Thread.Sleep(stepDelay);
            }
            Thread.Sleep(120);
        }

        Send(Mouse(path[^1].X, path[^1].Y, LEFTUP));
        Thread.Sleep(200);
    }

    public void Type(string text)
    {
        foreach (var c in text)
        {
            var target = GetForegroundWindow();
            if (!allowedWindows.Any(w => w() == target))
                throw new InvalidOperationException("Another window has the keyboard, so nothing was typed.");
            Send(Key(c, UNICODE));
            Send(Key(c, UNICODE | KEYUP));
            Thread.Sleep(25);
        }
    }

    public static Point CursorPosition
    {
        get => Cursor.Position;
        set => Cursor.Position = value;
    }

    public static IntPtr RootWindowAt(int x, int y) => GetAncestor(WindowFromPoint(new POINT { X = x, Y = y }), 2);

    private void RequireOwnWindowAt(int x, int y)
    {
        var target = RootWindowAt(x, y);
        if (!allowedWindows.Any(w => w() == target))
            throw new InvalidOperationException($"Another window is at {x},{y}, so nothing was clicked.");
    }

    private static void Send(INPUT input)
    {
        if (SendInput(1, [input], Marshal.SizeOf<INPUT>()) != 1)
            throw new InvalidOperationException("Windows refused the input (error " + Marshal.GetLastWin32Error() + ").");
    }

    private static INPUT Mouse(int x, int y, uint flags)
    {
        var screen = Screen.PrimaryScreen!.Bounds;
        return new INPUT
        {
            type = 0,
            data = new InputUnion
            {
                mouse = new MOUSEINPUT
                {
                    dx = (int)Math.Round((x - screen.X + 0.5) * 65536 / screen.Width),
                    dy = (int)Math.Round((y - screen.Y + 0.5) * 65536 / screen.Height),
                    flags = flags,
                },
            },
        };
    }

    private static INPUT Key(char c, uint flags) => new()
    {
        type = 1,
        data = new InputUnion { keyboard = new KEYBDINPUT { scan = c, flags = flags } },
    };

    private const uint MOVE = 0x0001, LEFTDOWN = 0x0002, LEFTUP = 0x0004, RIGHTDOWN = 0x0008, RIGHTUP = 0x0010,
        ABSOLUTE = 0x8000, KEYUP = 0x0002, UNICODE = 0x0004;

    [StructLayout(LayoutKind.Sequential)] private struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] private struct INPUT { public uint type; public InputUnion data; }
    [StructLayout(LayoutKind.Explicit)] private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mouse;
        [FieldOffset(0)] public KEYBDINPUT keyboard;
    }
    [StructLayout(LayoutKind.Sequential)] private struct MOUSEINPUT
    {
        public int dx, dy;
        public uint mouseData, flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)] private struct KEYBDINPUT
    {
        public ushort key, scan;
        public uint flags, time;
        public UIntPtr extra;
    }

    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
}

internal static class ScreenShot
{
    public static Bitmap Take(Rectangle area)
    {
        var shot = new Bitmap(area.Width, area.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(shot);
        g.CopyFromScreen(area.Location, Point.Empty, area.Size, CopyPixelOperation.SourceCopy);
        return shot;
    }
}
