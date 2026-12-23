using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Forms;
using System.Windows.Media.Effects;
using System.Windows.Threading;

namespace w0rmerDock.Helpers;

public class TrayIconManager
{
	private readonly NotifyIcon _trayIcon;

	private readonly SettingsManager _settingsManager;

	private ToolStripMenuItem _toggleLabelsItem;

	private ToolStripMenuItem _toggleGlowItem;

	private bool _isGlowEnabled;

	public TrayIconManager(SettingsManager settingsManager)
	{
		_settingsManager = settingsManager;
		_trayIcon = new NotifyIcon
		{
			Icon = new Icon("Resources/DockIcon.ico"),
			Visible = true,
			Text = "w0rmerDock",
			ContextMenuStrip = BuildTrayMenu()
		};
	}

	private ContextMenuStrip BuildTrayMenu()
	{
		ContextMenuStrip contextMenuStrip = new ContextMenuStrip();
		_toggleGlowItem = new ToolStripMenuItem("Enable Glow Effect")
		{
			Checked = _isGlowEnabled
		};
		_toggleGlowItem.Click += delegate
		{
			ToggleGlowEffect();
		};
		contextMenuStrip.Items.Add(_toggleGlowItem);
		_toggleLabelsItem = new ToolStripMenuItem(_settingsManager.Settings.ShowSystemInformation ? "Hide System Information" : "Show System Information")
		{
			Checked = _settingsManager.Settings.ShowSystemInformation
		};
		_toggleLabelsItem.Click += delegate
		{
			ToggleSystemInformation();
		};
		contextMenuStrip.Items.Add(_toggleLabelsItem);
		ToolStripMenuItem toggleTaskbarItem = new ToolStripMenuItem("Hide from Taskbar")
		{
			Checked = _settingsManager.Settings.HideFromTaskbar
		};
		toggleTaskbarItem.Click += delegate
		{
			ToggleTaskbarVisibility(toggleTaskbarItem);
		};
		contextMenuStrip.Items.Add(toggleTaskbarItem);
		ToolStripMenuItem startItem = new ToolStripMenuItem("Start with Windows")
		{
			Checked = _settingsManager.Settings.StartWithWindows
		};
		startItem.Click += delegate
		{
			ToggleStartWithWindows(startItem);
		};
		contextMenuStrip.Items.Add(startItem);
		contextMenuStrip.Items.Add("Open File Directory", null, delegate
		{
			OpenFileDirectory();
		});
		contextMenuStrip.Items.Add("Open Icon Folder", null, delegate
		{
			OpenIconFolder();
		});
		contextMenuStrip.Items.Add("Open Settings File", null, delegate
		{
			OpenSettingsFile();
		});
		AddSkinOptionsToMenu(contextMenuStrip);
		contextMenuStrip.Items.Add("Force Refresh", null, delegate
		{
			ForceRefreshDock();
		});
		contextMenuStrip.Items.Add("Reset Settings", null, delegate
		{
			ResetSettings();
		});
		contextMenuStrip.Items.Add("Export Resources", null, delegate
		{
			ExportResources();
		});
		contextMenuStrip.Items.Add("Exit", null, delegate
		{
			ExitApplication();
		});
		return contextMenuStrip;
	}

	private void ToggleGlowEffect()
	{
		MainWindow mainWindow = System.Windows.Application.Current.MainWindow as MainWindow;
		if (mainWindow == null)
		{
			return;
		}
		if (_isGlowEnabled)
		{
			((DispatcherObject)mainWindow).Dispatcher.Invoke((Action)delegate
			{
				mainWindow.dockGlowEffect.BeginAnimation(DropShadowEffect.BlurRadiusProperty, null);
			});
			_toggleGlowItem.Text = "Enable Glow Effect";
			_toggleGlowItem.Checked = false;
		}
		else
		{
			((DispatcherObject)mainWindow).Dispatcher.Invoke((Action)delegate
			{
				mainWindow.StartGlowAnimation();
			});
			_toggleGlowItem.Text = "Disable Glow Effect";
			_toggleGlowItem.Checked = true;
		}
		_isGlowEnabled = !_isGlowEnabled;
	}

	private void OpenSettingsFile()
	{
		try
		{
			string text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "settings.json");
			if (File.Exists(text))
			{
				Process.Start(new ProcessStartInfo
				{
					FileName = text,
					UseShellExecute = true
				});
				SettingsManager.LogAction("Opened settings.json file.");
			}
			else
			{
				System.Windows.Forms.MessageBox.Show("Settings file not found.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
				SettingsManager.LogAction("Failed to open settings.json file: File not found.");
			}
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to open the settings file: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to open settings.json file: " + ex.Message);
		}
	}

	private void AddSkinOptionsToMenu(ContextMenuStrip menu)
	{
		string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
		if (!Directory.Exists(path))
		{
			System.Windows.Forms.MessageBox.Show("Resources folder not found.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Resources folder not found.");
			return;
		}
		string[] files = Directory.GetFiles(path, "dock*.png");
		ToolStripMenuItem toolStripMenuItem = new ToolStripMenuItem
		{
			Text = "Skin"
		};
		string[] array = files;
		foreach (string skinFile in array)
		{
			string fileNameWithoutExtension = Path.GetFileNameWithoutExtension(skinFile);
			ToolStripMenuItem toolStripMenuItem2 = new ToolStripMenuItem
			{
				Text = fileNameWithoutExtension,
				Tag = skinFile
			};
			toolStripMenuItem2.Click += delegate
			{
				SetSkin(skinFile);
			};
			toolStripMenuItem.DropDownItems.Add(toolStripMenuItem2);
		}
		menu.Items.Add(toolStripMenuItem);
	}

	private void SetSkin(string skinFile)
	{
		try
		{
			string fullPath = Path.GetFullPath(skinFile);
			if (!File.Exists(fullPath))
			{
				System.Windows.Forms.MessageBox.Show("Skin file not found: " + fullPath, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
				SettingsManager.LogAction("Skin file not found: " + fullPath);
			}
			else if (System.Windows.Application.Current?.MainWindow is MainWindow mainWindow)
			{
				_settingsManager.Settings.Skin = fullPath;
				_settingsManager.SaveSettings();
				mainWindow.SetSkin(fullPath);
				SettingsManager.LogAction("Skin changed to " + Path.GetFileName(fullPath));
			}
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to change skin: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to change skin: " + ex.Message);
		}
	}

	private void ResetSettings()
	{
		try
		{
			if (System.Windows.Forms.MessageBox.Show("Are you sure you want to reset all settings? This action cannot be undone.", "Confirm Reset", MessageBoxButtons.YesNo, MessageBoxIcon.Exclamation) == DialogResult.No)
			{
				SettingsManager.LogAction("Reset settings action canceled by user.");
				return;
			}
			_settingsManager.Settings.IconPositions.Clear();
			_settingsManager.SaveSettings();
			(System.Windows.Application.Current?.MainWindow as MainWindow)?.AddIconsToDock();
			System.Windows.Forms.MessageBox.Show("Settings have been reset successfully.", "Reset Complete", MessageBoxButtons.OK, MessageBoxIcon.Asterisk);
			SettingsManager.LogAction("Settings reset to default.");
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to reset settings: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to reset settings: " + ex.Message);
		}
	}

	private void ForceRefreshDock()
	{
		try
		{
			(System.Windows.Application.Current?.MainWindow as MainWindow)?.AddIconsToDock();
			System.Windows.Forms.MessageBox.Show("Dock has been refreshed.", "Refresh Complete", MessageBoxButtons.OK, MessageBoxIcon.Asterisk);
			SettingsManager.LogAction("Dock refreshed.");
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to refresh dock: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to refresh dock: " + ex.Message);
		}
	}

	private void ToggleTaskbarVisibility(ToolStripMenuItem toggleTaskbarItem)
	{
		if (System.Windows.Application.Current?.MainWindow is MainWindow mainWindow)
		{
			mainWindow.ShowInTaskbar = !mainWindow.ShowInTaskbar;
			_settingsManager.Settings.HideFromTaskbar = !mainWindow.ShowInTaskbar;
			_settingsManager.SaveSettings();
			toggleTaskbarItem.Checked = _settingsManager.Settings.HideFromTaskbar;
			SettingsManager.LogAction($"Taskbar toggled => Visible={mainWindow.ShowInTaskbar}");
		}
	}

	private void ToggleSystemInformation()
	{
		if (System.Windows.Application.Current?.MainWindow is MainWindow mainWindow && mainWindow.FindName("LabelPanel") is StackPanel stackPanel)
		{
			bool flag = stackPanel.Visibility == Visibility.Visible;
			stackPanel.Visibility = (flag ? Visibility.Collapsed : Visibility.Visible);
			_toggleLabelsItem.Text = (flag ? "Show System Information" : "Hide System Information");
			_toggleLabelsItem.Checked = !flag;
			_settingsManager.Settings.ShowSystemInformation = !flag;
			_settingsManager.SaveSettings();
		}
	}

	private void ToggleStartWithWindows(ToolStripMenuItem item)
	{
		item.Checked = !item.Checked;
		_settingsManager.Settings.StartWithWindows = item.Checked;
		_settingsManager.SaveSettings();
		SettingsManager.LogAction($"StartWithWindows toggled => {item.Checked}");
	}

	private void OpenFileDirectory()
	{
		try
		{
			string baseDirectory = AppDomain.CurrentDomain.BaseDirectory;
			Process.Start(new ProcessStartInfo
			{
				FileName = baseDirectory,
				UseShellExecute = true
			});
			SettingsManager.LogAction("Opened application directory.");
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to open the application directory: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to open the application directory: " + ex.Message);
		}
	}

	private void OpenIconFolder()
	{
		try
		{
			string text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
			if (Directory.Exists(text))
			{
				Process.Start(new ProcessStartInfo
				{
					FileName = text,
					UseShellExecute = true
				});
				SettingsManager.LogAction("Opened Resources (Icon) folder.");
			}
			else
			{
				System.Windows.Forms.MessageBox.Show("Resources folder not found.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
				SettingsManager.LogAction("Resources folder not found.");
			}
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to open the Resources folder: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to open the Resources folder: " + ex.Message);
		}
	}

	private void ExportResources()
	{
		try
		{
			string text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources");
			if (!Directory.Exists(text))
			{
				Directory.CreateDirectory(text);
			}
			foreach (KeyValuePair<string, string> item in new Dictionary<string, string>
			{
				{ "Brave.png", "w0rmerDock.Resources.Brave.png" },
				{ "Cheatengine.png", "w0rmerDock.Resources.Cheatengine.png" },
				{ "chrome.png", "w0rmerDock.Resources.chrome.png" },
				{ "Computer.png", "w0rmerDock.Resources.Computer.png" },
				{ "Cyanide.png", "w0rmerDock.Resources.Cyanide.png" },
				{ "Discord.png", "w0rmerDock.Resources.Discord.png" },
				{ "dock-blue.png", "w0rmerDock.Resources.dock-blue.png" },
				{ "dock-blue-extended.png", "w0rmerDock.Resources.dock-blue-extended.png" },
				{ "dock-pink.png", "w0rmerDock.Resources.dock-pink.png" },
				{ "dock-white.png", "w0rmerDock.Resources.dock-white.png" },
				{ "dock-skin.png", "w0rmerDock.Resources.dock-skin.png" },
				{ "DockIcon.ico", "w0rmerDock.Resources.DockIcon.ico" },
				{ "error.png", "w0rmerDock.Resources.error.png" },
				{ "Filezilla.png", "w0rmerDock.Resources.Filezilla.png" },
				{ "firefox_1.png", "w0rmerDock.Resources.firefox_1.png" },
				{ "firefox_2.png", "w0rmerDock.Resources.firefox_2.png" },
				{ "Fortnite.png", "w0rmerDock.Resources.Fortnite.png" },
				{ "icon_background.png", "w0rmerDock.Resources.icon_background.png" },
				{ "icon_overlay.png", "w0rmerDock.Resources.icon_overlay.png" },
				{ "Photoshop.png", "w0rmerDock.Resources.Photoshop.png" },
				{ "Premiere.png", "w0rmerDock.Resources.Premiere.png" },
				{ "processhacker.png", "w0rmerDock.Resources.processhacker.png" },
				{ "qbittorrent.png", "w0rmerDock.Resources.qbittorrent.png" },
				{ "Rocketleague.png", "w0rmerDock.Resources.Rocketleague.png" },
				{ "settings.png", "w0rmerDock.Resources.settings.png" },
				{ "steam_1.png", "w0rmerDock.Resources.steam_1.png" },
				{ "steam_2.png", "w0rmerDock.Resources.steam_2.png" },
				{ "Terminal.png", "w0rmerDock.Resources.Terminal.png" },
				{ "Topaz.png", "w0rmerDock.Resources.Topaz.png" },
				{ "x64dbg.png", "w0rmerDock.Resources.x64dbg.png" }
			})
			{
				string path = Path.Combine(text, item.Key);
				using (Stream stream = GetType().Assembly.GetManifestResourceStream(item.Value))
				{
					if (stream == null)
					{
						System.Windows.Forms.MessageBox.Show("Resource not found: " + item.Value, "Error", MessageBoxButtons.OK, MessageBoxIcon.Exclamation);
						SettingsManager.LogAction("Resource not found: " + item.Value);
						continue;
					}
					using FileStream destination = new FileStream(path, FileMode.Create, FileAccess.Write);
					stream.CopyTo(destination);
				}
				SettingsManager.LogAction("Exported resource: " + item.Key);
			}
			System.Windows.Forms.MessageBox.Show("Resources have been successfully exported.", "Export Complete", MessageBoxButtons.OK, MessageBoxIcon.Asterisk);
		}
		catch (Exception ex)
		{
			System.Windows.Forms.MessageBox.Show("Failed to export resources: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Hand);
			SettingsManager.LogAction("Failed to export resources: " + ex.Message);
		}
	}

	private void ExitApplication()
	{
		_trayIcon.Dispose();
		SettingsManager.LogAction("Application exited from tray menu.");
		System.Windows.Application.Current?.Shutdown();
	}
}
