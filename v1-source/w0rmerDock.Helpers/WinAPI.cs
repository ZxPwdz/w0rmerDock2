using System.Runtime.InteropServices;

namespace w0rmerDock.Helpers;

public static class WinAPI
{
	public const int GWL_EXSTYLE = -20;

	public const int WS_EX_TOOLWINDOW = 128;

	public const int WS_EX_NOACTIVATE = 134217728;

	public const int HWND_BOTTOM = 1;

	public const uint SWP_NOMOVE = 2u;

	public const uint SWP_NOSIZE = 1u;

	public const uint SWP_NOACTIVATE = 16u;

	[DllImport("user32.dll", SetLastError = true)]
	public static extern int GetWindowLong(nint hwnd, int nIndex);

	[DllImport("user32.dll", SetLastError = true)]
	public static extern int SetWindowLong(nint hwnd, int nIndex, int dwNewLong);

	[DllImport("user32.dll", SetLastError = true)]
	[return: MarshalAs(UnmanagedType.Bool)]
	public static extern bool SetWindowPos(nint hwnd, int hWndInsertAfter, int x, int y, int cx, int cy, uint uFlags);
}
