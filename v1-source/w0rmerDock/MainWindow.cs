using System;
using System.CodeDom.Compiler;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Forms;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using w0rmerDock.Helpers;
using w0rmerDock.Models;

namespace w0rmerDock;

public class MainWindow : Window, IComponentConnector
{
	private readonly int DockHeight = 90;

	private readonly int IconSize = 64;

	private readonly int DockMargin = 40;

	private readonly SettingsManager _settingsManager;

	private readonly TrayIconManager _trayIconManager;

	private DockLabelManager _dockLabelManager;

	private SystemInfoUpdater _systemInfoUpdater;

	private DragDropManager _dragDropManager;

	private GlobalHotkeyManager _globalHotkeyManager;

	private ContextMenu dockContextMenu;

	private double HoverScale = 1.2;

	internal StackPanel LabelPanel;

	internal System.Windows.Controls.Image dockBackground;

	internal DropShadowEffect dockGlowEffect;

	internal Canvas dockCanvas;

	private bool _contentLoaded;

	public MainWindow()
	{
		InitializeComponent();
		base.Icon = new BitmapImage(new Uri("Resources/DockIcon.ico", UriKind.RelativeOrAbsolute));
		VerifyAndExportResources();
		_settingsManager = new SettingsManager();
		_trayIconManager = new TrayIconManager(_settingsManager);
		_dragDropManager = new DragDropManager(dockCanvas, _settingsManager, AddIconsToDock);
		base.Loaded += OnWindowLoaded;
		base.Closed += OnWindowClosed;
	}

	public void StartGlowAnimation()
	{
		DoubleAnimation animation = new DoubleAnimation
		{
			From = 0.0,
			To = 40.0,
			Duration = TimeSpan.FromSeconds(3.0),
			AutoReverse = true,
			RepeatBehavior = RepeatBehavior.Forever
		};
		dockGlowEffect.BeginAnimation(DropShadowEffect.BlurRadiusProperty, animation);
	}

	private void OnWindowLoaded(object sender, RoutedEventArgs e)
	{
		VerifyAndExportResources();
		_dockLabelManager = new DockLabelManager(LabelPanel);
		_systemInfoUpdater = new SystemInfoUpdater(_dockLabelManager);
		ApplyLabelPanelVisibility();
		ApplyTaskbarVisibility();
		if (!string.IsNullOrEmpty(_settingsManager.Settings.Skin))
		{
			SetSkin(_settingsManager.Settings.Skin);
		}
		else
		{
			SettingsManager.LogAction("No skin specified in settings; using default.");
		}
		new HardwareSensorTest().EnumerateSensors();
		MakeWindowDesktopDock();
		PositionDock(_settingsManager.Settings.Position);
		AddIconsToDock();
		SetupDockContextMenu();
		_globalHotkeyManager = new GlobalHotkeyManager(this, _settingsManager.Settings.IconPositions);
		_globalHotkeyManager.RegisterAllHotkeys();
	}

	private void OnWindowClosed(object sender, EventArgs e)
	{
		_systemInfoUpdater?.Stop();
		_globalHotkeyManager?.UnregisterAllHotkeys();
	}

	private Dictionary<int, DockIcon> CreateDefaultIcons()
	{
		return new Dictionary<int, DockIcon>();
	}

	private void VerifyAndExportResources()
	{
		string text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
		if (!Directory.Exists(text))
		{
			Directory.CreateDirectory(text);
		}
		foreach (KeyValuePair<string, string> item in new Dictionary<string, string>
		{
			{ "dock-blue-extended.png", "w0rmerDock.Resources.dock-blue-extended.png" },
			{ "dock-pink.png", "w0rmerDock.Resources.dock-pink.png" },
			{ "dock-white.png", "w0rmerDock.Resources.dock-white.png" },
			{ "dock-skin.png", "w0rmerDock.Resources.dock-skin.png" },
			{ "icon_background.png", "w0rmerDock.Resources.icon_background.png" },
			{ "icon_overlay.png", "w0rmerDock.Resources.icon_overlay.png" },
			{ "error.png", "w0rmerDock.Resources.error.png" }
		})
		{
			string path = Path.Combine(text, item.Key);
			if (File.Exists(path))
			{
				continue;
			}
			try
			{
				using (Stream stream = ((object)this).GetType().Assembly.GetManifestResourceStream(item.Value))
				{
					if (stream == null)
					{
						throw new FileNotFoundException("Embedded resource " + item.Value + " not found.");
					}
					using FileStream destination = new FileStream(path, FileMode.Create, FileAccess.Write);
					stream.CopyTo(destination);
				}
				Console.WriteLine("Exported missing resource: " + item.Key);
			}
			catch (Exception ex)
			{
				Console.WriteLine("Failed to export resource " + item.Key + ": " + ex.Message);
			}
		}
	}

	private void ApplyLabelPanelVisibility()
	{
		bool showSystemInformation = _settingsManager.Settings.ShowSystemInformation;
		if (FindName("LabelPanel") is StackPanel stackPanel)
		{
			stackPanel.Visibility = ((!showSystemInformation) ? Visibility.Collapsed : Visibility.Visible);
		}
	}

	private void ApplyTaskbarVisibility()
	{
		base.ShowInTaskbar = !_settingsManager.Settings.HideFromTaskbar;
	}

	private void PositionDock(string position)
	{
		Rectangle workingArea = Screen.PrimaryScreen.WorkingArea;
		base.Left = ((double)workingArea.Width - base.Width) / 2.0;
		base.Top = ((position == "Top") ? DockMargin : (workingArea.Bottom - DockHeight - DockMargin));
		_settingsManager.Settings.Position = position;
		_settingsManager.SaveSettings();
	}

	public void AddIconsToDock()
	{
		dockCanvas.Children.Clear();
		Dictionary<int, DockIcon> iconPositions = _settingsManager.Settings.IconPositions;
		int count = iconPositions.Count;
		if (count == 0)
		{
			return;
		}
		double num = count * 52 + (count - 1) * 10;
		double num2 = Math.Max(300.0, num + 35.0 + 40.0);
		dockCanvas.Width = num2;
		dockBackground.Width = num2;
		double num3 = (num2 - num) / 2.0;
		foreach (KeyValuePair<int, DockIcon> item in iconPositions.OrderBy((KeyValuePair<int, DockIcon> k) => k.Key))
		{
			string text = item.Value.IconFile;
			if (!File.Exists(text))
			{
				Console.WriteLine("Warning: Icon file not found: " + text + ". Using error.png.");
				text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources", "error.png");
			}
			Canvas container = new Canvas
			{
				Width = 52.0,
				Height = 52.0
			};
			string text2 = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources", "icon_background.png");
			System.Windows.Controls.Image image = new System.Windows.Controls.Image
			{
				Width = 52.0,
				Height = 52.0
			};
			try
			{
				if (File.Exists(text2))
				{
					BitmapImage bitmapImage = new BitmapImage();
					bitmapImage.BeginInit();
					bitmapImage.UriSource = new Uri(text2, UriKind.Absolute);
					bitmapImage.CacheOption = BitmapCacheOption.OnLoad;
					bitmapImage.EndInit();
					image.Source = bitmapImage;
				}
				else
				{
					Console.WriteLine("Warning: Background image file not found at " + text2);
				}
			}
			catch (Exception ex)
			{
				Console.WriteLine("Error loading background image: " + ex.Message);
			}
			Canvas.SetLeft(image, 0.0);
			Canvas.SetTop(image, 0.0);
			container.Children.Add(image);
			System.Windows.Controls.Image image2 = new System.Windows.Controls.Image
			{
				Width = 48.0,
				Height = 48.0,
				Cursor = System.Windows.Input.Cursors.Hand
			};
			try
			{
				BitmapImage bitmapImage2 = new BitmapImage();
				bitmapImage2.BeginInit();
				bitmapImage2.UriSource = new Uri(text, UriKind.Absolute);
				bitmapImage2.CacheOption = BitmapCacheOption.OnLoad;
				bitmapImage2.EndInit();
				image2.Source = bitmapImage2;
			}
			catch (Exception ex2)
			{
				Console.WriteLine("Error loading icon image: " + ex2.Message);
			}
			Canvas.SetLeft(image2, 2.0);
			Canvas.SetTop(image2, 2.0);
			container.Children.Add(image2);
			string text3 = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources", "icon_overlay.png");
			System.Windows.Controls.Image image3 = new System.Windows.Controls.Image
			{
				Width = 52.0,
				Height = 52.0,
				IsHitTestVisible = false
			};
			try
			{
				if (File.Exists(text3))
				{
					BitmapImage bitmapImage3 = new BitmapImage();
					bitmapImage3.BeginInit();
					bitmapImage3.UriSource = new Uri(text3, UriKind.Absolute);
					bitmapImage3.CacheOption = BitmapCacheOption.OnLoad;
					bitmapImage3.EndInit();
					image3.Source = bitmapImage3;
				}
			}
			catch (Exception ex3)
			{
				Console.WriteLine("Error loading overlay image: " + ex3.Message);
			}
			Canvas.SetLeft(image3, 0.0);
			Canvas.SetTop(image3, 0.0);
			container.Children.Add(image3);
			container.MouseEnter += delegate
			{
				ApplyHoverEffect(container);
			};
			container.MouseLeave += delegate
			{
				RemoveHoverEffect(container);
			};
			int localIndex = item.Key;
			image2.MouseLeftButtonUp += delegate
			{
				LaunchIconApplication(localIndex);
			};
			image2.MouseRightButtonUp += delegate
			{
				ShowIconContextMenu(localIndex);
			};
			Canvas.SetLeft(container, num3);
			Canvas.SetTop(container, (dockCanvas.Height - 52.0) / 2.0);
			dockCanvas.Children.Add(container);
			num3 += 62.0;
		}
	}

	private void LaunchIconApplication(int iconIndex)
	{
		if (!_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			return;
		}
		string exePath = value.ExePath;
		if (string.Equals(exePath, "shell:MyComputerFolder", StringComparison.OrdinalIgnoreCase))
		{
			try
			{
				Process.Start("explorer.exe", "shell:MyComputerFolder");
				return;
			}
			catch (Exception ex)
			{
				LogError("Failed to open 'This PC': " + ex.Message);
				return;
			}
		}
		if (Uri.TryCreate(exePath, UriKind.Absolute, out Uri result) && result.Scheme != Uri.UriSchemeFile)
		{
			try
			{
				Process.Start(new ProcessStartInfo
				{
					FileName = exePath,
					UseShellExecute = true
				});
				return;
			}
			catch (Exception ex2)
			{
				LogError("Failed to launch URI: " + ex2.Message);
				return;
			}
		}
		if (exePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || exePath.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
		{
			if (File.Exists(exePath))
			{
				try
				{
					Process.Start(new ProcessStartInfo
					{
						FileName = exePath,
						UseShellExecute = true
					});
					return;
				}
				catch (Exception ex3)
				{
					LogError("Failed to launch file: " + ex3.Message);
					return;
				}
			}
			LogError("File not found: " + exePath);
		}
		else
		{
			LogError("Unsupported path: " + exePath);
		}
	}

	private void LogError(string message)
	{
		Console.WriteLine(message);
	}

	private void ApplyHoverEffect(Canvas container)
	{
		//IL_0032: Unknown result type (might be due to invalid IL or missing references)
		ScaleTransform scaleTransform = (ScaleTransform)(container.RenderTransform = new ScaleTransform(1.0, 1.0));
		container.RenderTransformOrigin = new Point(0.5, 0.5);
		DoubleAnimation animation = new DoubleAnimation(1.0, HoverScale, TimeSpan.FromMilliseconds(200.0));
		DoubleAnimation animation2 = new DoubleAnimation(1.0, HoverScale, TimeSpan.FromMilliseconds(200.0));
		scaleTransform.BeginAnimation(ScaleTransform.ScaleXProperty, animation);
		scaleTransform.BeginAnimation(ScaleTransform.ScaleYProperty, animation2);
	}

	private void RemoveHoverEffect(Canvas container)
	{
		if (container.RenderTransform is ScaleTransform scaleTransform)
		{
			DoubleAnimation animation = new DoubleAnimation(scaleTransform.ScaleX, 1.0, TimeSpan.FromMilliseconds(200.0));
			DoubleAnimation animation2 = new DoubleAnimation(scaleTransform.ScaleY, 1.0, TimeSpan.FromMilliseconds(200.0));
			scaleTransform.BeginAnimation(ScaleTransform.ScaleXProperty, animation);
			scaleTransform.BeginAnimation(ScaleTransform.ScaleYProperty, animation2);
		}
	}

	private void ShowIconContextMenu(int iconIndex)
	{
		ContextMenu contextMenu = new ContextMenu();
		MenuItem menuItem = new MenuItem
		{
			Header = "Set Position"
		};
		for (int i = 1; i <= _settingsManager.Settings.IconPositions.Count; i++)
		{
			int pos = i - 1;
			MenuItem menuItem2 = new MenuItem
			{
				Header = $"Position {i}"
			};
			menuItem2.Click += delegate
			{
				SetIconPosition(iconIndex, pos);
			};
			menuItem.Items.Add(menuItem2);
		}
		contextMenu.Items.Add(menuItem);
		MenuItem menuItem3 = new MenuItem
		{
			Header = "Set Items"
		};
		MenuItem menuItem4 = new MenuItem
		{
			Header = "Set Path (Pick EXE)"
		};
		menuItem4.Click += delegate
		{
			SetIconExePath(iconIndex);
		};
		menuItem3.Items.Add(menuItem4);
		MenuItem menuItem5 = new MenuItem
		{
			Header = "Set Path (This PC)"
		};
		menuItem5.Click += delegate
		{
			SetThisPCPath(iconIndex);
		};
		menuItem3.Items.Add(menuItem5);
		MenuItem menuItem6 = new MenuItem
		{
			Header = "Set Path (Shortcut)"
		};
		menuItem6.Click += delegate
		{
			SetIconShortcutPath(iconIndex);
		};
		menuItem3.Items.Add(menuItem6);
		MenuItem menuItem7 = new MenuItem
		{
			Header = "Change Icon (60x60 png)"
		};
		menuItem7.Click += delegate
		{
			ChangeDockIconFile(iconIndex);
		};
		menuItem3.Items.Add(menuItem7);
		contextMenu.Items.Add(menuItem3);
		MenuItem menuItem8 = new MenuItem
		{
			Header = "Hover Size"
		};
		MenuItem menuItem9 = new MenuItem
		{
			Header = "Default"
		};
		menuItem9.Click += delegate
		{
			SetHoverScale(1.2);
		};
		menuItem8.Items.Add(menuItem9);
		MenuItem menuItem10 = new MenuItem
		{
			Header = "Size (25%)"
		};
		menuItem10.Click += delegate
		{
			SetHoverScale(1.25);
		};
		menuItem8.Items.Add(menuItem10);
		MenuItem menuItem11 = new MenuItem
		{
			Header = "Size (30%)"
		};
		menuItem11.Click += delegate
		{
			SetHoverScale(1.3);
		};
		menuItem8.Items.Add(menuItem11);
		MenuItem menuItem12 = new MenuItem
		{
			Header = "Size (40%)"
		};
		menuItem12.Click += delegate
		{
			SetHoverScale(1.4);
		};
		menuItem8.Items.Add(menuItem12);
		MenuItem menuItem13 = new MenuItem
		{
			Header = "Size (50%)"
		};
		menuItem13.Click += delegate
		{
			SetHoverScale(1.5);
		};
		menuItem8.Items.Add(menuItem13);
		MenuItem menuItem14 = new MenuItem
		{
			Header = "Size (65%)"
		};
		menuItem14.Click += delegate
		{
			SetHoverScale(1.65);
		};
		menuItem8.Items.Add(menuItem14);
		MenuItem menuItem15 = new MenuItem
		{
			Header = "No Hover"
		};
		menuItem15.Click += delegate
		{
			SetHoverScale(1.0);
		};
		menuItem8.Items.Add(menuItem15);
		contextMenu.Items.Add(menuItem8);
		MenuItem menuItem16 = new MenuItem
		{
			Header = "Set Hotkey"
		};
		MenuItem menuItem17 = new MenuItem
		{
			Header = "F1"
		};
		menuItem17.Click += delegate
		{
			SetIconHotkey(iconIndex, "F1");
		};
		menuItem16.Items.Add(menuItem17);
		MenuItem menuItem18 = new MenuItem
		{
			Header = "F2"
		};
		menuItem18.Click += delegate
		{
			SetIconHotkey(iconIndex, "F2");
		};
		menuItem16.Items.Add(menuItem18);
		MenuItem menuItem19 = new MenuItem
		{
			Header = "Record Combination..."
		};
		menuItem19.Click += delegate
		{
			RecordHotkey(iconIndex);
		};
		menuItem16.Items.Add(menuItem19);
		MenuItem menuItem20 = new MenuItem
		{
			Header = "Remove Hotkey"
		};
		menuItem20.Click += delegate
		{
			RemoveHotkey(iconIndex);
		};
		menuItem16.Items.Add(menuItem20);
		contextMenu.Items.Add(menuItem16);
		MenuItem menuItem21 = new MenuItem
		{
			Header = "Clear Path"
		};
		menuItem21.Click += delegate
		{
			ClearIconPath(iconIndex);
		};
		contextMenu.Items.Add(menuItem21);
		MenuItem menuItem22 = new MenuItem
		{
			Header = "Remove"
		};
		menuItem22.Click += delegate
		{
			RemoveIconFromDock(iconIndex);
		};
		contextMenu.Items.Add(menuItem22);
		contextMenu.IsOpen = true;
	}

	private void SetIconHotkey(int iconIndex, string hotkeyString)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			value.Hotkey = hotkeyString;
			_settingsManager.SaveSettings();
			_globalHotkeyManager?.RegisterAllHotkeys();
		}
	}

	private void RecordHotkey(int iconIndex)
	{
		RecordHotkeyWindow recordHotkeyWindow = new RecordHotkeyWindow
		{
			Owner = this
		};
		if (recordHotkeyWindow.ShowDialog() == true)
		{
			string selectedHotkey = recordHotkeyWindow.SelectedHotkey;
			SetIconHotkey(iconIndex, selectedHotkey);
		}
	}

	private void RemoveHotkey(int iconIndex)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			value.Hotkey = null;
			_settingsManager.SaveSettings();
			_globalHotkeyManager?.RegisterAllHotkeys();
		}
	}

	private void RemoveIconFromDock(int iconIndex)
	{
		if (!_settingsManager.Settings.IconPositions.ContainsKey(iconIndex))
		{
			return;
		}
		_settingsManager.Settings.IconPositions.Remove(iconIndex);
		Dictionary<int, DockIcon> dictionary = new Dictionary<int, DockIcon>();
		int num = 0;
		foreach (KeyValuePair<int, DockIcon> item in _settingsManager.Settings.IconPositions.OrderBy((KeyValuePair<int, DockIcon> k) => k.Key))
		{
			dictionary[num++] = item.Value;
		}
		_settingsManager.Settings.IconPositions = dictionary;
		_settingsManager.SaveSettings();
		AddIconsToDock();
		_globalHotkeyManager?.RegisterAllHotkeys();
	}

	private void SetHoverScale(double scale)
	{
		HoverScale = scale;
		SettingsManager.LogAction((scale == 1.0) ? "Hover effect disabled." : $"Hover scale set to {scale}x.");
		RefreshDock();
	}

	private void SetIconExePath(int iconIndex)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			Microsoft.Win32.OpenFileDialog openFileDialog = new Microsoft.Win32.OpenFileDialog
			{
				Filter = "Executable Files (*.exe)|*.exe|All Files (*.*)|*.*"
			};
			if (openFileDialog.ShowDialog() == true)
			{
				value.ExePath = openFileDialog.FileName;
				_settingsManager.Settings.IconPositions[iconIndex] = value;
				_settingsManager.SaveSettings();
				AddIconsToDock();
				_globalHotkeyManager?.RegisterAllHotkeys();
			}
		}
	}

	private void SetIconShortcutPath(int iconIndex)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			Microsoft.Win32.OpenFileDialog openFileDialog = new Microsoft.Win32.OpenFileDialog
			{
				Filter = "Shortcut Files (*.lnk)|*.lnk|All Files (*.*)|*.*"
			};
			if (openFileDialog.ShowDialog() == true)
			{
				value.ExePath = openFileDialog.FileName;
				_settingsManager.Settings.IconPositions[iconIndex] = value;
				_settingsManager.SaveSettings();
				AddIconsToDock();
				_globalHotkeyManager?.RegisterAllHotkeys();
			}
		}
	}

	private void SetThisPCPath(int iconIndex)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			value.ExePath = "shell:MyComputerFolder";
			_settingsManager.Settings.IconPositions[iconIndex] = value;
			_settingsManager.SaveSettings();
			AddIconsToDock();
			_globalHotkeyManager?.RegisterAllHotkeys();
		}
	}

	private void ClearIconPath(int iconIndex)
	{
		if (_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			value.ExePath = "";
			_settingsManager.Settings.IconPositions[iconIndex] = value;
			_settingsManager.SaveSettings();
			AddIconsToDock();
			_globalHotkeyManager?.RegisterAllHotkeys();
		}
	}

	private void ChangeDockIconFile(int iconIndex)
	{
		if (!_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			return;
		}
		Microsoft.Win32.OpenFileDialog openFileDialog = new Microsoft.Win32.OpenFileDialog
		{
			Filter = "PNG Files (*.png)|*.png|All Files (*.*)|*.*"
		};
		if (openFileDialog.ShowDialog() != true)
		{
			return;
		}
		string fileName = openFileDialog.FileName;
		try
		{
			using System.Drawing.Image image = System.Drawing.Image.FromFile(fileName);
			if (image.Width == 60)
			{
				_ = image.Height;
				_ = 60;
			}
		}
		catch
		{
		}
		value.IconFile = fileName;
		_settingsManager.Settings.IconPositions[iconIndex] = value;
		_settingsManager.SaveSettings();
		AddIconsToDock();
	}

	private void SetIconPosition(int iconIndex, int newPosition)
	{
		if (!_settingsManager.Settings.IconPositions.TryGetValue(iconIndex, out var value))
		{
			return;
		}
		_settingsManager.Settings.IconPositions.Remove(iconIndex);
		Dictionary<int, DockIcon> dictionary = new Dictionary<int, DockIcon>();
		int num = 0;
		foreach (KeyValuePair<int, DockIcon> item in _settingsManager.Settings.IconPositions.OrderBy((KeyValuePair<int, DockIcon> k) => k.Key))
		{
			if (num == newPosition)
			{
				dictionary[num++] = value;
			}
			dictionary[num++] = item.Value;
		}
		if (num <= newPosition)
		{
			dictionary[newPosition] = value;
		}
		_settingsManager.Settings.IconPositions = dictionary;
		_settingsManager.SaveSettings();
		RefreshDock();
		_globalHotkeyManager?.RegisterAllHotkeys();
	}

	private void RefreshDock()
	{
		AddIconsToDock();
	}

	private static string FindPathForImage(System.Windows.Controls.Image childIcon)
	{
		string text = ((childIcon.Source != null) ? new ImageSourceConverter().ConvertToString(childIcon.Source) : null);
		if (string.IsNullOrEmpty(text))
		{
			return null;
		}
		text = text.Replace("\\", "/");
		if (text.StartsWith("Resources/"))
		{
			string text2 = text;
			int length = "Resources/".Length;
			text = text2.Substring(length, text2.Length - length);
		}
		return NormalizePath(text);
	}

	private static string NormalizePath(string path)
	{
		if (string.IsNullOrWhiteSpace(path))
		{
			return path;
		}
		path = path.Replace("file:///", "");
		path = path.Replace('/', '\\').Trim();
		path = path.Trim('"');
		return path;
	}

	private void RearrangeIcons()
	{
		if (dockCanvas.Children.Count == 0)
		{
			return;
		}
		double num = dockCanvas.Width / (double)dockCanvas.Children.Count;
		for (int i = 0; i < dockCanvas.Children.Count; i++)
		{
			if (dockCanvas.Children[i] is System.Windows.Controls.Image element)
			{
				double length = (double)i * num + (num - (double)IconSize) / 2.0;
				double length2 = (dockCanvas.Height - (double)IconSize) / 2.0;
				Canvas.SetLeft(element, length);
				Canvas.SetTop(element, length2);
			}
		}
	}

	private void SetupDockContextMenu()
	{
		dockContextMenu = new ContextMenu();
		MenuItem menuItem = new MenuItem
		{
			Header = "Position at Top"
		};
		menuItem.Click += delegate
		{
			PositionDock("Top");
		};
		dockContextMenu.Items.Add(menuItem);
		MenuItem menuItem2 = new MenuItem
		{
			Header = "Position at Bottom"
		};
		menuItem2.Click += delegate
		{
			PositionDock("Bottom");
		};
		dockContextMenu.Items.Add(menuItem2);
	}

	public void SetSkin(string skinFile)
	{
		if (!File.Exists(skinFile))
		{
			System.Windows.MessageBox.Show("Skin file not found: " + skinFile, "Error", MessageBoxButton.OK, MessageBoxImage.Hand);
			skinFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources", "dock-white.png");
			if (!File.Exists(skinFile))
			{
				System.Windows.MessageBox.Show("Default skin also not found. Please verify your installation.", "Critical Error", MessageBoxButton.OK, MessageBoxImage.Hand);
				return;
			}
		}
		try
		{
			dockBackground.Source = new BitmapImage(new Uri(skinFile, UriKind.Absolute));
			_settingsManager.Settings.Skin = skinFile;
			_settingsManager.SaveSettings();
		}
		catch (Exception ex)
		{
			System.Windows.MessageBox.Show("Failed to apply skin: " + ex.Message, "Error", MessageBoxButton.OK, MessageBoxImage.Hand);
			SettingsManager.LogAction("Error applying skin: " + ex.Message);
		}
	}

	[DllImport("user32.dll", SetLastError = true)]
	private static extern int GetWindowLong(nint hwnd, int nIndex);

	[DllImport("user32.dll", SetLastError = true)]
	private static extern int SetWindowLong(nint hwnd, int nIndex, int dwNewLong);

	[DllImport("user32.dll", SetLastError = true)]
	[return: MarshalAs(UnmanagedType.Bool)]
	private static extern bool SetWindowPos(nint hwnd, int hWndInsertAfter, int x, int y, int cx, int cy, uint uFlags);

	private void MakeWindowDesktopDock()
	{
		nint handle = new WindowInteropHelper(this).Handle;
		int windowLong = GetWindowLong(handle, -20);
		windowLong |= 0x8000000;
		SetWindowLong(handle, -20, windowLong);
		SetWindowPos(handle, 1, 0, 0, 0, 0, 19u);
	}

	private void Window_MouseRightButtonUp(object sender, MouseButtonEventArgs e)
	{
		if (e.OriginalSource is System.Windows.Controls.Image element)
		{
			int num = dockCanvas.Children.IndexOf(element);
			if (num != -1)
			{
				ShowIconContextMenu(num);
				return;
			}
		}
		if (e.OriginalSource is Canvas)
		{
			ContextMenu contextMenu = dockContextMenu;
			if (contextMenu != null)
			{
				((DependencyObject)contextMenu).SetCurrentValue(ContextMenu.IsOpenProperty, (object)true);
			}
		}
	}

	[DebuggerNonUserCode]
	[GeneratedCode("PresentationBuildTasks", "9.0.0.0")]
	public void InitializeComponent()
	{
		if (!_contentLoaded)
		{
			_contentLoaded = true;
			Uri resourceLocator = new Uri("/w0rmerDock;component/mainwindow.xaml", UriKind.Relative);
			System.Windows.Application.LoadComponent(this, resourceLocator);
		}
	}

	[DebuggerNonUserCode]
	[GeneratedCode("PresentationBuildTasks", "9.0.0.0")]
	[EditorBrowsable(EditorBrowsableState.Never)]
	void IComponentConnector.Connect(int connectionId, object target)
	{
		switch (connectionId)
		{
		case 1:
			((MainWindow)target).MouseRightButtonUp += Window_MouseRightButtonUp;
			break;
		case 2:
			LabelPanel = (StackPanel)target;
			break;
		case 3:
			dockBackground = (System.Windows.Controls.Image)target;
			break;
		case 4:
			dockGlowEffect = (DropShadowEffect)target;
			break;
		case 5:
			dockCanvas = (Canvas)target;
			break;
		default:
			_contentLoaded = true;
			break;
		}
	}
}
