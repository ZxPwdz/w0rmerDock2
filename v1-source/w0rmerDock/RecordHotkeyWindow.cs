using System;
using System.CodeDom.Compiler;
using System.ComponentModel;
using System.Diagnostics;
using System.Windows;
using System.Windows.Input;
using System.Windows.Markup;

namespace w0rmerDock;

public class RecordHotkeyWindow : Window, IComponentConnector
{
	private bool _shiftPressed;

	private bool _ctrlPressed;

	private bool _altPressed;

	private bool _winPressed;

	private bool _contentLoaded;

	public string SelectedHotkey { get; private set; } = string.Empty;

	public RecordHotkeyWindow()
	{
		InitializeComponent();
		base.Loaded += delegate
		{
			Keyboard.Focus(this);
		};
	}

	protected override void OnKeyDown(KeyEventArgs e)
	{
		//IL_0008: Unknown result type (might be due to invalid IL or missing references)
		//IL_000f: Invalid comparison between Unknown and I4
		//IL_0012: Unknown result type (might be due to invalid IL or missing references)
		//IL_0019: Invalid comparison between Unknown and I4
		//IL_0023: Unknown result type (might be due to invalid IL or missing references)
		//IL_002a: Invalid comparison between Unknown and I4
		//IL_002d: Unknown result type (might be due to invalid IL or missing references)
		//IL_0034: Invalid comparison between Unknown and I4
		//IL_003e: Unknown result type (might be due to invalid IL or missing references)
		//IL_0045: Invalid comparison between Unknown and I4
		//IL_0048: Unknown result type (might be due to invalid IL or missing references)
		//IL_004f: Invalid comparison between Unknown and I4
		//IL_0059: Unknown result type (might be due to invalid IL or missing references)
		//IL_0060: Invalid comparison between Unknown and I4
		//IL_0063: Unknown result type (might be due to invalid IL or missing references)
		//IL_006a: Invalid comparison between Unknown and I4
		//IL_0074: Unknown result type (might be due to invalid IL or missing references)
		//IL_007b: Invalid comparison between Unknown and I4
		//IL_0081: Unknown result type (might be due to invalid IL or missing references)
		//IL_0088: Invalid comparison between Unknown and I4
		//IL_008e: Unknown result type (might be due to invalid IL or missing references)
		//IL_0095: Invalid comparison between Unknown and I4
		//IL_009b: Unknown result type (might be due to invalid IL or missing references)
		//IL_00a2: Invalid comparison between Unknown and I4
		//IL_00a8: Unknown result type (might be due to invalid IL or missing references)
		//IL_00af: Invalid comparison between Unknown and I4
		//IL_00b5: Unknown result type (might be due to invalid IL or missing references)
		//IL_00bc: Invalid comparison between Unknown and I4
		//IL_00c2: Unknown result type (might be due to invalid IL or missing references)
		//IL_00c9: Invalid comparison between Unknown and I4
		//IL_00cf: Unknown result type (might be due to invalid IL or missing references)
		//IL_00d6: Invalid comparison between Unknown and I4
		//IL_00dc: Unknown result type (might be due to invalid IL or missing references)
		//IL_00e6: Invalid comparison between Unknown and I4
		//IL_0143: Unknown result type (might be due to invalid IL or missing references)
		//IL_0148: Unknown result type (might be due to invalid IL or missing references)
		base.OnKeyDown(e);
		if ((int)e.Key == 116 || (int)e.Key == 117)
		{
			_shiftPressed = true;
		}
		if ((int)e.Key == 118 || (int)e.Key == 119)
		{
			_ctrlPressed = true;
		}
		if ((int)e.Key == 120 || (int)e.Key == 121)
		{
			_altPressed = true;
		}
		if ((int)e.Key == 70 || (int)e.Key == 71)
		{
			_winPressed = true;
		}
		if ((int)e.Key != 116 && (int)e.Key != 117 && (int)e.Key != 118 && (int)e.Key != 119 && (int)e.Key != 120 && (int)e.Key != 121 && (int)e.Key != 70 && (int)e.Key != 71 && (int)e.Key != 156)
		{
			string text = "";
			if (_ctrlPressed)
			{
				text += "CTRL+";
			}
			if (_altPressed)
			{
				text += "ALT+";
			}
			if (_shiftPressed)
			{
				text += "SHIFT+";
			}
			if (_winPressed)
			{
				text += "WIN+";
			}
			text += ((object)e.Key/*cast due to constrained. prefix*/).ToString().ToUpper();
			SelectedHotkey = text;
			base.DialogResult = true;
			Close();
		}
	}

	protected override void OnKeyUp(KeyEventArgs e)
	{
		//IL_0008: Unknown result type (might be due to invalid IL or missing references)
		//IL_000f: Invalid comparison between Unknown and I4
		//IL_0012: Unknown result type (might be due to invalid IL or missing references)
		//IL_0019: Invalid comparison between Unknown and I4
		//IL_0023: Unknown result type (might be due to invalid IL or missing references)
		//IL_002a: Invalid comparison between Unknown and I4
		//IL_002d: Unknown result type (might be due to invalid IL or missing references)
		//IL_0034: Invalid comparison between Unknown and I4
		//IL_003e: Unknown result type (might be due to invalid IL or missing references)
		//IL_0045: Invalid comparison between Unknown and I4
		//IL_0048: Unknown result type (might be due to invalid IL or missing references)
		//IL_004f: Invalid comparison between Unknown and I4
		//IL_0059: Unknown result type (might be due to invalid IL or missing references)
		//IL_0060: Invalid comparison between Unknown and I4
		//IL_0063: Unknown result type (might be due to invalid IL or missing references)
		//IL_006a: Invalid comparison between Unknown and I4
		base.OnKeyUp(e);
		if ((int)e.Key == 116 || (int)e.Key == 117)
		{
			_shiftPressed = false;
		}
		if ((int)e.Key == 118 || (int)e.Key == 119)
		{
			_ctrlPressed = false;
		}
		if ((int)e.Key == 120 || (int)e.Key == 121)
		{
			_altPressed = false;
		}
		if ((int)e.Key == 70 || (int)e.Key == 71)
		{
			_winPressed = false;
		}
	}

	[DebuggerNonUserCode]
	[GeneratedCode("PresentationBuildTasks", "9.0.0.0")]
	public void InitializeComponent()
	{
		if (!_contentLoaded)
		{
			_contentLoaded = true;
			Uri resourceLocator = new Uri("/w0rmerDock;component/recordhotkeywindow.xaml", UriKind.Relative);
			Application.LoadComponent(this, resourceLocator);
		}
	}

	[DebuggerNonUserCode]
	[GeneratedCode("PresentationBuildTasks", "9.0.0.0")]
	[EditorBrowsable(EditorBrowsableState.Never)]
	void IComponentConnector.Connect(int connectionId, object target)
	{
		_contentLoaded = true;
	}
}
