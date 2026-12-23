using System.Collections.Generic;

namespace w0rmerDock.Models;

public class DockSettings
{
	public string Skin { get; set; } = "dock-skin.png";

	public string Position { get; set; } = "Bottom";

	public Dictionary<int, DockIcon> IconPositions { get; set; } = new Dictionary<int, DockIcon>();

	public bool StartWithWindows { get; set; }

	public bool ShowSystemInformation { get; set; } = true;

	public bool HideFromTaskbar { get; set; }
}
