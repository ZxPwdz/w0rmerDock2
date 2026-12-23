using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using w0rmerDock.Models;

namespace w0rmerDock.Helpers;

public class GlobalHotkeyManager
{
	[Flags]
	private enum ModKeys : uint
	{
		MOD_NONE = 0u,
		MOD_ALT = 1u,
		MOD_CTRL = 2u,
		MOD_SHIFT = 4u,
		MOD_WIN = 8u
	}

	private readonly Dictionary<int, DockIcon> _icons;

	private readonly nint _windowHandle;

	private readonly Dictionary<int, int> _hotkeyIdToIconIndex;

	private int _hotkeyCounter = 9000;

	private const int WM_HOTKEY = 786;

	[DllImport("user32.dll", SetLastError = true)]
	private static extern bool RegisterHotKey(nint hWnd, int id, uint fsModifiers, uint vk);

	[DllImport("user32.dll", SetLastError = true)]
	private static extern bool UnregisterHotKey(nint hWnd, int id);

	public GlobalHotkeyManager(Window window, Dictionary<int, DockIcon> icons)
	{
		_icons = icons;
		WindowInteropHelper windowInteropHelper = new WindowInteropHelper(window);
		_windowHandle = windowInteropHelper.Handle;
		_hotkeyIdToIconIndex = new Dictionary<int, int>();
		HwndSource.FromHwnd(_windowHandle).AddHook(WndProc);
	}

	public void RegisterAllHotkeys()
	{
		UnregisterAllHotkeys();
		foreach (KeyValuePair<int, DockIcon> icon in _icons)
		{
			int key = icon.Key;
			DockIcon value = icon.Value;
			if (!string.IsNullOrWhiteSpace(value.Hotkey))
			{
				RegisterHotkeyForIcon(key, value.Hotkey);
			}
		}
	}

	public void RegisterHotkeyForIcon(int iconIndex, string hotkeyString)
	{
		if (!string.IsNullOrWhiteSpace(hotkeyString) && ParseHotkeyString(hotkeyString, out var mod, out var vkCode))
		{
			int num = _hotkeyCounter++;
			if (RegisterHotKey(_windowHandle, num, mod, vkCode))
			{
				_hotkeyIdToIconIndex[num] = iconIndex;
			}
		}
	}

	public void UnregisterAllHotkeys()
	{
		foreach (int key in _hotkeyIdToIconIndex.Keys)
		{
			UnregisterHotKey(_windowHandle, key);
		}
		_hotkeyIdToIconIndex.Clear();
	}

	private nint WndProc(nint hwnd, int msg, nint wParam, nint lParam, ref bool handled)
	{
		if (msg == 786)
		{
			int key = ((IntPtr)wParam).ToInt32();
			if (_hotkeyIdToIconIndex.TryGetValue(key, out var value) && _icons.TryGetValue(value, out var value2))
			{
				LaunchApp(value2);
			}
		}
		return IntPtr.Zero;
	}

	private void LaunchApp(DockIcon dockIcon)
	{
		if (string.IsNullOrWhiteSpace(dockIcon.ExePath))
		{
			return;
		}
		try
		{
			Process.Start(new ProcessStartInfo
			{
				FileName = dockIcon.ExePath,
				UseShellExecute = true
			});
		}
		catch (Exception)
		{
		}
	}

	private bool ParseHotkeyString(string hotkeyString, out uint mod, out uint vkCode)
	{
		mod = 0u;
		vkCode = 0u;
		string[] array = hotkeyString.Split('+');
		if (array.Length == 0)
		{
			return false;
		}
		for (int i = 0; i < array.Length - 1; i++)
		{
			string text = array[i].Trim().ToUpper();
			if (text == "CTRL")
			{
				mod |= 2u;
			}
			if (text == "ALT")
			{
				mod |= 1u;
			}
			if (text == "SHIFT")
			{
				mod |= 4u;
			}
			if (text == "WIN")
			{
				mod |= 8u;
			}
		}
		string text2 = array[^1].Trim().ToUpper();
		if (text2.StartsWith("F") && int.TryParse(text2.Substring(1), out var result))
		{
			vkCode = (uint)(112 + (result - 1));
			return true;
		}
		if (text2.Length == 1 && text2[0] >= 'A' && text2[0] <= 'Z')
		{
			vkCode = text2[0];
			return true;
		}
		if (text2.Length == 1 && text2[0] >= '0' && text2[0] <= '9')
		{
			vkCode = text2[0];
			return true;
		}
		return false;
	}
}
