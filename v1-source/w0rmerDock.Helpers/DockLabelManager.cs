using System;
using System.Collections.Generic;
using System.Windows.Controls;
using System.Windows.Threading;

namespace w0rmerDock.Helpers;

public class DockLabelManager
{
	private readonly Dictionary<string, Label> _labels;

	public DockLabelManager(StackPanel labelPanel)
	{
		_labels = new Dictionary<string, Label>();
		foreach (object child in labelPanel.Children)
		{
			if (child is Label { Content: string content } label)
			{
				string key = content.Split(':')[0].Trim();
				_labels[key] = label;
			}
		}
	}

	public void UpdateLabel(string key, string value)
	{
		if (_labels.TryGetValue(key, out Label label))
		{
			((DispatcherObject)label).Dispatcher.Invoke((Action)delegate
			{
				label.Content = key + ": " + value;
			});
		}
	}
}
