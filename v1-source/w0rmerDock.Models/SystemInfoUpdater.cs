using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Threading;
using LibreHardwareMonitor.Hardware;
using w0rmerDock.Helpers;

namespace w0rmerDock.Models;

internal class SystemInfoUpdater
{
	private readonly DockLabelManager _labelManager;

	private readonly DispatcherTimer _timer;

	private readonly PerformanceCounter _cpuCounter;

	private readonly Computer _computer;

	public SystemInfoUpdater(DockLabelManager labelManager)
	{
		//IL_0058: Unknown result type (might be due to invalid IL or missing references)
		//IL_005d: Unknown result type (might be due to invalid IL or missing references)
		//IL_0076: Expected O, but got Unknown
		_labelManager = labelManager;
		_cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
		_cpuCounter.NextValue();
		_computer = new Computer
		{
			IsCpuEnabled = true,
			IsGpuEnabled = true
		};
		_computer.Open();
		_timer = new DispatcherTimer
		{
			Interval = TimeSpan.FromSeconds(5.0)
		};
		_timer.Tick += UpdateSystemInfo;
		_timer.Start();
		Console.WriteLine("SystemInfoUpdater initialized and timer started.");
	}

	private async void UpdateSystemInfo(object sender, EventArgs e)
	{
		Console.WriteLine("UpdateSystemInfo called.");
		await Task.Run(delegate
		{
			UpdateCDriveSpace();
			UpdateCPUUsage();
			UpdateGPUUsage();
			UpdateFPS();
		});
	}

	private void UpdateCDriveSpace()
	{
		try
		{
			DriveInfo driveInfo = new DriveInfo("C");
			if (driveInfo.IsReady)
			{
				_ = driveInfo.TotalSize;
				long availableFreeSpace = driveInfo.AvailableFreeSpace;
				string text = FormatBytes(availableFreeSpace);
				_labelManager.UpdateLabel("C Drive Space", text);
				Console.WriteLine("C Drive Space updated: " + text);
			}
			else
			{
				_labelManager.UpdateLabel("C Drive Space", "Not Ready");
				Console.WriteLine("C Drive Space not ready.");
			}
		}
		catch (Exception ex)
		{
			_labelManager.UpdateLabel("C Drive Space", "Error");
			Console.WriteLine("Error updating C Drive Space: " + ex.Message);
		}
	}

	private void UpdateCPUUsage()
	{
		try
		{
			double cpuUsage = GetCpuUsage();
			_labelManager.UpdateLabel("CPU Usage", $"{cpuUsage}%");
			Console.WriteLine($"CPU Usage updated: {cpuUsage}%");
		}
		catch (Exception ex)
		{
			_labelManager.UpdateLabel("CPU Usage", "Error");
			Console.WriteLine("Error updating CPU Usage: " + ex.Message);
		}
	}

	private double GetCpuUsage()
	{
		return Math.Round(_cpuCounter.NextValue(), 2);
	}

	private void UpdateGPUUsage()
	{
		try
		{
			double gpuUsage = GetGpuUsage();
			_labelManager.UpdateLabel("GPU Usage", $"{gpuUsage}%");
			Console.WriteLine($"GPU Usage updated: {gpuUsage}%");
		}
		catch (Exception ex)
		{
			_labelManager.UpdateLabel("GPU Usage", "Error");
			Console.WriteLine("Error updating GPU Usage: " + ex.Message);
		}
	}

	private double GetGpuUsage()
	{
		double num = 0.0;
		foreach (IHardware item in _computer.Hardware)
		{
			if (item.HardwareType != HardwareType.GpuNvidia && item.HardwareType != HardwareType.GpuAmd)
			{
				continue;
			}
			item.Update();
			ISensor[] sensors = item.Sensors;
			foreach (ISensor sensor in sensors)
			{
				if (sensor.SensorType == SensorType.Load && sensor.Name.Contains("GPU Core") && sensor.Value.HasValue)
				{
					num += (double)sensor.Value.Value;
					Console.WriteLine($"Sensor: {sensor.Name} - GPU Usage: {sensor.Value.Value}%");
				}
			}
		}
		int num2 = 0;
		foreach (IHardware item2 in _computer.Hardware)
		{
			if (item2.HardwareType == HardwareType.GpuNvidia || item2.HardwareType == HardwareType.GpuAmd)
			{
				num2++;
			}
		}
		if (num2 > 0)
		{
			num /= (double)num2;
		}
		return Math.Round(num, 2);
	}

	private void UpdateFPS()
	{
		try
		{
			_labelManager.UpdateLabel("FPS", "N/A");
			Console.WriteLine("FPS updated: N/A");
		}
		catch (Exception ex)
		{
			_labelManager.UpdateLabel("FPS", "Error");
			Console.WriteLine("Error updating FPS: " + ex.Message);
		}
	}

	private string FormatBytes(long bytes)
	{
		string[] array = new string[5] { "B", "KB", "MB", "GB", "TB" };
		double num = bytes;
		int num2 = 0;
		while (num >= 1024.0 && num2 < array.Length - 1)
		{
			num2++;
			num /= 1024.0;
		}
		return $"{num:0.##} {array[num2]}";
	}

	public void Stop()
	{
		_timer.Stop();
		_cpuCounter.Dispose();
		_computer.Close();
		Console.WriteLine("SystemInfoUpdater stopped.");
	}
}
