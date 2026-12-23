using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>Style Studio: an ordinary window around the studio page. Closing it frees the memory it used.</summary>
public sealed class StudioWindow : Form
{
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(0x0E, 0x0E, 0x11) };

    public StudioWindow(Icon? icon)
    {
        Text = "Style Studio";
        Icon = icon;
        BackColor = _view.DefaultBackgroundColor;
        StartPosition = FormStartPosition.Manual;
        MinimumSize = new Size(820, 520);
        Controls.Add(_view);
    }

    public event Action<string>? PageMessage;

    public CoreWebView2 Page => _view.CoreWebView2;

    /// <summary>Opens clear of the dock, so changes can be watched as they are made.</summary>
    public void PlaceBeside(Rectangle dock)
    {
        var free = Screen.FromRectangle(dock).WorkingArea;
        var dockIsLow = dock.Top + dock.Height / 2 > free.Top + free.Height / 2;
        var top = dockIsLow ? free.Top : dock.Bottom;
        var height = dockIsLow ? dock.Top - free.Top : free.Bottom - dock.Bottom;
        var size = new Size(Math.Min(1080, free.Width - 40), Math.Clamp(height - 40, MinimumSize.Height, 760));
        Bounds = new Rectangle(new Point(free.Left + (free.Width - size.Width) / 2, top + Math.Max(0, (height - size.Height) / 2)), size);
    }

    public async Task InitializeAsync(CoreWebView2Environment environment)
    {
        await _view.EnsureCoreWebView2Async(environment);
        _view.CoreWebView2.WebMessageReceived += (_, e) => PageMessage?.Invoke(e.WebMessageAsJson);
    }

    public void PostJson(string json)
    {
        if (!IsDisposed) _view.CoreWebView2?.PostWebMessageAsJson(json);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var on = 1;
        Win32.DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref on, sizeof(int));
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        base.OnFormClosed(e);
        _view.Dispose();
    }
}
