using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using w0rmerDock.Models;

namespace w0rmerDock.Helpers;

public class SettingsManager
{
	private const string SettingsFileName = "settings.json";

	private static readonly JsonSerializerOptions s_jsonOptions = new JsonSerializerOptions
	{
		WriteIndented = true
	};

	public DockSettings Settings { get; private set; }

	public SettingsManager()
	{
		if (File.Exists("settings.json"))
		{
			string json = File.ReadAllText("settings.json");
			Settings = JsonSerializer.Deserialize<DockSettings>(json, s_jsonOptions) ?? CreateDefaultSettings();
		}
		else
		{
			Settings = CreateDefaultSettings();
			SaveSettings();
		}
	}

	private static DockSettings CreateDefaultSettings()
	{
		new Dictionary<int, DockIcon>();
		return new DockSettings
		{
			Skin = "dock-skin.png",
			Position = "Bottom",
			IconPositions = new Dictionary<int, DockIcon>(),
			StartWithWindows = false,
			ShowSystemInformation = true
		};
	}

	public void SaveSettings()
	{
		string contents = JsonSerializer.Serialize(Settings, s_jsonOptions);
		File.WriteAllText("settings.json", contents);
	}

	public static void LogAction(string action)
	{
		File.AppendAllText("log.log", $"{DateTime.Now}: {action}{Environment.NewLine}");
	}
}
