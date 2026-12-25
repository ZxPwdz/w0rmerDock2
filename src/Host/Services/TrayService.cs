using W0rmerDock.Models;
using W0rmerDock.Windows;

namespace W0rmerDock.Services;

/// <summary>What the tray menu shows and does. The app fills this in fresh each time the menu opens.</summary>
public sealed record TrayState(
    DockConfig Config, IReadOnlyList<(string Id, string Name)> Looks, bool Autostart,
    Action OpenStudio, Action Notes, Action Search, Action AddApp, Action NewFolder, Action<string> UseDock, Action<string> UseLook, Action<DockEdge> UseEdge,
    Action<DockLayer> UseLayer, Action<bool> AutoHide, Action<bool> ShowSystemInfo, Action<bool> ShowTopBar, Action<bool> SetAutostart,
    Action OpenData, Action Reload, Action Quit);

public sealed class TrayService : IDisposable
{
    private readonly NotifyIcon _icon;
    private readonly ContextMenuStrip _menu = new() { Renderer = new DarkRenderer(), ShowImageMargin = true };

    public TrayService(Icon? icon, Func<TrayState> state)
    {
        _icon = new NotifyIcon { Icon = icon ?? SystemIcons.Application, Text = "w0rmerDock 2", ContextMenuStrip = _menu, Visible = true };
        _icon.MouseDoubleClick += (_, e) => { if (e.Button == MouseButtons.Left) state().OpenStudio(); };
        _menu.Opening += (_, e) => { Fill(state()); e.Cancel = false; };
    }

    private void Fill(TrayState s)
    {
        _menu.Items.Clear();
        var studio = Item("Style Studio…", s.OpenStudio);
        studio.Font = new Font(studio.Font, FontStyle.Bold);

        var looks = new ToolStripMenuItem("Looks");
        foreach (var (id, name) in s.Looks) looks.DropDownItems.Add(Item(name, () => s.UseLook(id), s.Config.Theme == id));

        var position = new ToolStripMenuItem("Position");
        position.DropDownItems.AddRange([
            Item("Bottom of the screen", () => s.UseEdge(DockEdge.Bottom), s.Config.Edge == DockEdge.Bottom),
            Item("Top of the screen", () => s.UseEdge(DockEdge.Top), s.Config.Edge == DockEdge.Top),
        ]);

        var onTop = s.Config.Layer == DockLayer.Top;
        _menu.Items.AddRange([
            studio, Item("Notes…", s.Notes), Item("Search…", s.Search), looks]);
        if (s.Config.Docks is { Count: > 1 } all)
        {
            var docks = new ToolStripMenuItem("Docks");
            foreach (var dock in all) docks.DropDownItems.Add(Item(dock.Name, () => s.UseDock(dock.Id), dock.Id == s.Config.Dock));
            _menu.Items.Add(docks);
        }

        _menu.Items.AddRange([
            new ToolStripSeparator(),
            Item("Add app…", s.AddApp),
            Item("New folder", s.NewFolder), new ToolStripSeparator(),
            position,
            Item("Always on top", () => s.UseLayer(onTop ? DockLayer.Desktop : DockLayer.Top), onTop),
            Item("Hide until needed", () => s.AutoHide(!s.Config.AutoHide), s.Config.AutoHide),
            Item("Show system info", () => s.ShowSystemInfo(!s.Config.ShowSystemInfo), s.Config.ShowSystemInfo),
            Item("Bar at the top", () => s.ShowTopBar(!s.Config.Top.On), s.Config.Top.On),
            Item("Start with Windows", () => s.SetAutostart(!s.Autostart), s.Autostart), new ToolStripSeparator(),
            Item("Open data folder", s.OpenData),
            Item("Reload", s.Reload),
            Item("Exit", s.Quit),
        ]);
    }

    private static ToolStripMenuItem Item(string text, Action run, bool ticked = false)
    {
        var item = new ToolStripMenuItem(text) { Checked = ticked };
        item.Click += (_, _) => run();
        return item;
    }

    public void Dispose()
    {
        _icon.Visible = false; // or it lingers until the mouse passes over it
        _icon.Dispose();
        _menu.Dispose();
    }

    private sealed class DarkRenderer() : ToolStripProfessionalRenderer(new DarkColors())
    {
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            e.TextColor = Color.FromArgb(0xE8, 0xE8, 0xEC);
            base.OnRenderItemText(e);
        }

        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e)
        {
            e.ArrowColor = Color.FromArgb(0xA0, 0xA0, 0xA8);
            base.OnRenderArrow(e);
        }

        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            var box = e.ImageRectangle;
            using var pen = new Pen(Color.FromArgb(0xFF, 0x5A, 0x5A), 2) { LineJoin = System.Drawing.Drawing2D.LineJoin.Round };
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            e.Graphics.DrawLines(pen, [
                new PointF(box.Left + box.Width * .2f, box.Top + box.Height * .52f),
                new PointF(box.Left + box.Width * .42f, box.Top + box.Height * .74f),
                new PointF(box.Left + box.Width * .8f, box.Top + box.Height * .28f)]);
        }
    }

    private sealed class DarkColors : ProfessionalColorTable
    {
        private static readonly Color Back = Color.FromArgb(0x1A, 0x1A, 0x1E);
        private static readonly Color Hover = Color.FromArgb(0x34, 0x34, 0x3C);
        private static readonly Color Line = Color.FromArgb(0x3A, 0x3A, 0x42);

        public override Color ToolStripDropDownBackground => Back;
        public override Color ImageMarginGradientBegin => Back;
        public override Color ImageMarginGradientMiddle => Back;
        public override Color ImageMarginGradientEnd => Back;
        public override Color MenuItemSelected => Hover;
        public override Color MenuItemSelectedGradientBegin => Hover;
        public override Color MenuItemSelectedGradientEnd => Hover;
        public override Color MenuItemBorder => Hover;
        public override Color MenuBorder => Line;
        public override Color SeparatorDark => Line;
        public override Color SeparatorLight => Back;
    }
}
