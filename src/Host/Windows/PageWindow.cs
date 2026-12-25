using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using W0rmerDock.Native;

namespace W0rmerDock.Windows;

/// <summary>An ordinary window around one of our pages. Closing it frees the memory it used.</summary>
public abstract class PageWindow : Form
{
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(0x0E, 0x0E, 0x11) };

    protected PageWindow(string title, Icon? icon, Size smallest)
    {
        Text = title;
        Icon = icon;
        BackColor = _view.DefaultBackgroundColor;
        StartPosition = FormStartPosition.Manual;
        MinimumSize = smallest;
        Controls.Add(_view);
    }

    public event Action<string>? PageMessage;

    public CoreWebView2 Page => _view.CoreWebView2;

    public virtual async Task InitializeAsync(CoreWebView2Environment environment)
    {
        await _view.EnsureCoreWebView2Async(environment);
        _view.CoreWebView2.WebMessageReceived += (_, e) => PageMessage?.Invoke(e.WebMessageAsJson);
    }

    public void PostJson(string json)
    {
        if (!IsDisposed) _view.CoreWebView2?.PostWebMessageAsJson(json);
    }

    /// <summary>In front, and out of the taskbar if it was down there.</summary>
    public virtual void ComeForward()
    {
        if (WindowState == FormWindowState.Minimized) Win32.ShowWindow(Handle, Win32.SW_RESTORE);
        Activate();
        _view.Focus();
    }

    /// <summary>The room beside the dock: above one at the bottom of the screen, below one at the top.</summary>
    protected static Rectangle RoomBeside(Rectangle dock)
    {
        var free = Screen.FromRectangle(dock).WorkingArea;
        var dockIsLow = dock.Top + dock.Height / 2 > free.Top + free.Height / 2;
        return dockIsLow ? Rectangle.FromLTRB(free.Left, free.Top, free.Right, Math.Max(free.Top, dock.Top)) : Rectangle.FromLTRB(free.Left, dock.Bottom, free.Right, free.Bottom);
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
