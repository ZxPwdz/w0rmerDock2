using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using IWshRuntimeLibrary;
using w0rmerDock.Models;

namespace w0rmerDock.Helpers;

public class DragDropManager
{
	private readonly Canvas _dockCanvas;

	private readonly SettingsManager _settingsManager;

	private readonly Action RefreshDock;

	private Point _dragStartPoint;

	private UIElement _draggedElement;

	public DragDropManager(Canvas dockCanvas, SettingsManager settingsManager, Action refreshDock)
	{
		_dockCanvas = dockCanvas;
		_settingsManager = settingsManager;
		RefreshDock = refreshDock;
		_dockCanvas.AllowDrop = true;
		_dockCanvas.DragEnter += DockCanvas_DragEnter;
		_dockCanvas.Drop += DockCanvas_Drop;
		_dockCanvas.DragOver += DockCanvas_DragOver;
		_dockCanvas.PreviewMouseLeftButtonDown += DockCanvas_MouseLeftButtonDown;
		_dockCanvas.PreviewMouseMove += DockCanvas_MouseMove;
		_dockCanvas.PreviewMouseLeftButtonUp += DockCanvas_MouseLeftButtonUp;
	}

	private void DockCanvas_DragEnter(object sender, DragEventArgs e)
	{
		if (e.Data.GetDataPresent(DataFormats.FileDrop))
		{
			e.Effects = DragDropEffects.Copy;
		}
		else
		{
			e.Effects = DragDropEffects.None;
		}
	}

	private void DockCanvas_Drop(object sender, DragEventArgs e)
	{
		if (!e.Data.GetDataPresent(DataFormats.FileDrop))
		{
			return;
		}
		string[] array = (string[])e.Data.GetData(DataFormats.FileDrop);
		foreach (string filePath in array)
		{
			if (IsValidFile(filePath))
			{
				AddApplicationToDock(filePath);
			}
			else
			{
				MessageBox.Show("Only .exe files or shortcuts are supported.", "Unsupported File", MessageBoxButton.OK, MessageBoxImage.Exclamation);
			}
		}
	}

	private void DockCanvas_DragOver(object sender, DragEventArgs e)
	{
		if (e.Data.GetDataPresent(DataFormats.FileDrop))
		{
			e.Effects = DragDropEffects.Copy;
		}
		else
		{
			e.Effects = DragDropEffects.None;
		}
		e.Handled = true;
	}

	private void DockCanvas_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
	{
		//IL_0008: Unknown result type (might be due to invalid IL or missing references)
		//IL_000d: Unknown result type (might be due to invalid IL or missing references)
		_dragStartPoint = e.GetPosition(_dockCanvas);
		_draggedElement = e.OriginalSource as UIElement;
	}

	private void DockCanvas_MouseMove(object sender, MouseEventArgs e)
	{
		//IL_0018: Unknown result type (might be due to invalid IL or missing references)
		//IL_001d: Unknown result type (might be due to invalid IL or missing references)
		if (_draggedElement != null && e.LeftButton == MouseButtonState.Pressed)
		{
			Point position = e.GetPosition(_dockCanvas);
			if (Math.Abs(((Point)(ref position)).X - ((Point)(ref _dragStartPoint)).X) > SystemParameters.MinimumHorizontalDragDistance || Math.Abs(((Point)(ref position)).Y - ((Point)(ref _dragStartPoint)).Y) > SystemParameters.MinimumVerticalDragDistance)
			{
				DragDrop.DoDragDrop((DependencyObject)(object)_draggedElement, _draggedElement, DragDropEffects.Move);
			}
		}
	}

	private void DockCanvas_MouseLeftButtonUp(object sender, MouseButtonEventArgs e)
	{
		_draggedElement = null;
	}

	private bool IsValidFile(string filePath)
	{
		string extension = Path.GetExtension(filePath);
		if (!(extension == ".exe") && !(extension == ".lnk"))
		{
			return extension == ".url";
		}
		return true;
	}

	private void AddApplicationToDock(string filePath)
	{
		string iconFile = ExtractIcon(filePath);
		string exePath = filePath;
		if (Path.GetExtension(filePath).Equals(".url", StringComparison.OrdinalIgnoreCase))
		{
			string text = ExtractUrl(filePath);
			if (text != null)
			{
				exePath = text;
			}
		}
		DockIcon value = new DockIcon
		{
			IconFile = iconFile,
			ExePath = exePath
		};
		int i;
		for (i = 0; _settingsManager.Settings.IconPositions.ContainsKey(i); i++)
		{
		}
		_settingsManager.Settings.IconPositions[i] = value;
		_settingsManager.SaveSettings();
		RefreshDock?.Invoke();
	}

	private string ExtractUrl(string urlFilePath)
	{
		try
		{
			string[] array = File.ReadAllLines(urlFilePath);
			foreach (string text in array)
			{
				if (text.StartsWith("URL=", StringComparison.OrdinalIgnoreCase))
				{
					return text.Substring(4);
				}
			}
		}
		catch (Exception ex)
		{
			Console.WriteLine("Failed to extract URL from " + urlFilePath + ": " + ex.Message);
		}
		return null;
	}

	private string ExtractIcon(string filePath)
	{
		string path = Path.GetFileNameWithoutExtension(filePath) + ".png";
		string text = Path.Combine("Resources", path);
		try
		{
			if (Path.GetExtension(filePath).Equals(".lnk", StringComparison.OrdinalIgnoreCase))
			{
				string text2 = ResolveShortcut(filePath);
				if (!string.IsNullOrEmpty(text2))
				{
					filePath = text2;
				}
			}
			using Icon icon = Icon.ExtractAssociatedIcon(filePath);
			using Bitmap bitmap = icon.ToBitmap();
			string text3 = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
			if (!Directory.Exists(text3))
			{
				Directory.CreateDirectory(text3);
			}
			text = Path.Combine(text3, path);
			bitmap.Save(text, ImageFormat.Png);
		}
		catch
		{
			try
			{
				using Icon icon2 = Icon.ExtractAssociatedIcon(filePath);
				using Bitmap bitmap2 = icon2.ToBitmap();
				string text4 = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
				if (!Directory.Exists(text4))
				{
					Directory.CreateDirectory(text4);
				}
				text = Path.Combine(text4, path);
				bitmap2.Save(text, ImageFormat.Png);
			}
			catch
			{
				return null;
			}
		}
		return text;
	}

	private string ResolveShortcut(string shortcutPath)
	{
		WshShell wshShell = (WshShell)Activator.CreateInstance(Marshal.GetTypeFromCLSID(new Guid("72C24DD5-D70A-438B-8A42-98424B88AFB8")));
		return ((IWshShortcut)(dynamic)wshShell.CreateShortcut(shortcutPath)).TargetPath;
	}
}
