using System;
using LibreHardwareMonitor.Hardware;

namespace w0rmerDock.Models;

internal class HardwareSensorTest
{
	public void EnumerateSensors()
	{
		Computer computer = new Computer
		{
			IsCpuEnabled = true,
			IsGpuEnabled = true
		};
		try
		{
			computer.Open();
			foreach (IHardware item in computer.Hardware)
			{
				Console.WriteLine($"Hardware: {item.Name} - Type: {item.HardwareType}");
				item.Update();
				ISensor[] sensors = item.Sensors;
				foreach (ISensor sensor in sensors)
				{
					Console.WriteLine($"\tSensor: {sensor.Name} - Type: {sensor.SensorType} - Value: {sensor.Value}");
				}
			}
		}
		finally
		{
			computer.Close();
		}
	}
}
