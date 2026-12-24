namespace W0rmerDock.Windows;

/// <summary>Style Studio.</summary>
public sealed class StudioWindow(Icon? icon) : PageWindow("Style Studio", icon, new Size(820, 520))
{
    /// <summary>Opens clear of the dock, so changes can be watched as they are made.</summary>
    public void PlaceBeside(Rectangle dock)
    {
        var room = RoomBeside(dock);
        var size = new Size(Math.Min(1080, room.Width - 40), Math.Clamp(room.Height - 40, MinimumSize.Height, 760));
        Bounds = new Rectangle(new Point(room.Left + (room.Width - size.Width) / 2, room.Top + Math.Max(0, (room.Height - size.Height) / 2)), size);
    }
}
