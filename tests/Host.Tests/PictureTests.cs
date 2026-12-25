using W0rmerDock.Services;
using Position = W0rmerDock.Services.WallpaperService.WallpaperPosition;

namespace W0rmerDock.Tests;

public sealed class PictureTests : IDisposable
{
    private readonly Sandbox _box = new();

    public void Dispose() => _box.Dispose();

    [Fact]
    public void Trims_empty_borders_so_icons_end_up_the_same_size()
    {
        using var source = Sandbox.Draw(256, 256, g => g.FillRectangle(Brushes.Blue, 60, 40, 100, 50));
        var (image, shape) = IconService.Trim(source)!.Value;
        using (image)
        {
            Assert.Equal(new Size(100, 100), image.Size);
            Assert.Equal("free", shape);
            Assert.Equal(0, image.GetPixel(50, 5).A);
            Assert.Equal(Color.Blue.ToArgb(), image.GetPixel(50, 50).ToArgb());
        }
    }

    [Fact]
    public void Shrinks_huge_icons_cleanly()
    {
        using var source = Sandbox.Draw(3004, 3004, g => g.FillEllipse(Brushes.Lime, 2, 2, 3000, 3000));
        var (image, shape) = IconService.Trim(source)!.Value;
        using (image)
        {
            Assert.Equal(256, image.Width);
            Assert.Equal("round", shape);
            Assert.Equal(Color.Lime.ToArgb(), image.GetPixel(128, 128).ToArgb());
            Assert.InRange(image.GetPixel(128, 0).A, 100, 255); // still touches the edge
            Assert.Equal(0, image.GetPixel(4, 4).A);
        }
    }

    [Fact]
    public void Recognises_a_full_square_and_an_empty_picture()
    {
        using var square = Sandbox.Draw(64, 64, g => g.Clear(Color.Orange));
        var (image, shape) = IconService.Trim(square)!.Value;
        image.Dispose();
        Assert.Equal("tile", shape);

        using var empty = Sandbox.Draw(64, 64, _ => { });
        Assert.Null(IconService.Trim(empty));
    }

    [Fact]
    public void Cuts_out_a_small_icon_that_windows_framed()
    {
        using var framed = Sandbox.Draw(256, 256, g =>
        {
            g.DrawRectangle(new Pen(Color.FromArgb(120, 200, 200, 200), 2), 1, 1, 254, 254);
            g.FillEllipse(Brushes.Red, 104, 104, 48, 48);
        });
        using var small = IconService.SmallIconInFrame(framed);
        Assert.Equal(new Size(48, 48), small!.Size);

        using var ordinary = Sandbox.Draw(256, 256, g => g.FillEllipse(Brushes.Red, 0, 0, 256, 256));
        Assert.Null(IconService.SmallIconInFrame(ordinary));
        using var bordered = Sandbox.Draw(256, 256, g => { g.Clear(Color.White); g.FillRectangle(Brushes.Red, 20, 20, 216, 216); });
        Assert.Null(IconService.SmallIconInFrame(bordered));
    }

    [Fact]
    public void The_library_lists_icons_but_not_v1s_skins_and_plates()
    {
        foreach (var name in new[] { @"lib\Steam.png", @"lib\Pack 01\Mail.png", @"lib\dock-blue.png", @"lib\icon_overlay.png" })
            _box.Picture(name, 8, 8);
        _box.File(@"lib\readme.txt");

        var found = IconService.ListLibrary([_box.At("lib"), _box.At("not there")]);

        Assert.Equal([("Mail", "Pack 01"), ("Steam", "")], found.Select(f => (f.Name, f.Group)));
    }

    // A 100x100 picture, red on the left and blue on the right, on a 400x200 screen with a green background.
    [Theory]
    [InlineData(Position.Stretch, "RRRR BBBB")]
    [InlineData(Position.Fill, "RRRR BBBB")]
    [InlineData(Position.Fit, "GGRR BBGG")]
    [InlineData(Position.Center, "GGGR BGGG")]
    [InlineData(Position.Tile, "RBRB RBRB")]
    public void Lays_the_wallpaper_out_like_windows_does(Position position, string expected)
    {
        var file = _box.Picture("wall.png", 100, 100, g =>
        {
            g.FillRectangle(Brushes.Red, 0, 0, 50, 100);
            g.FillRectangle(Brushes.Blue, 50, 0, 50, 100);
        });
        var screen = new Rectangle(1000, 500, 400, 200); // a second monitor, to catch mixed-up offsets
        var behindDock = new Rectangle(1000, 580, 400, 40);

        using var picture = WallpaperService.Compose(file, position, Color.Lime, screen, behindDock);

        var seen = string.Concat(Enumerable.Range(0, 8).Select(i => picture.GetPixel(25 + i * 50, 20) switch
        {
            { R: > 200, G: < 50 } => 'R', { B: > 200 } => 'B', { G: > 200 } => 'G', _ => '?',
        }));
        Assert.Equal(expected.Replace(" ", ""), seen);
    }

    [Fact]
    public void Reads_this_pcs_wallpaper_and_only_redraws_when_it_changes()
    {
        var service = new WallpaperService();
        var strip = new Rectangle(Screen.PrimaryScreen!.Bounds.Location, new Size(300, 100));
        Assert.True(service.Update(strip));
        Assert.False(service.Update(strip));
        Assert.NotNull(service.Picture);
    }

    [Fact]
    public void System_info_reports_sensible_numbers()
    {
        const Measures all = Measures.Load | Measures.Graphics;
        using var info = new SystemInfo();
        info.Prepare(all);
        Thread.Sleep(300);
        var reading = info.Read(all);
        Assert.InRange(reading.Cpu, 0, 100);
        Assert.InRange(reading.Gpu ?? 0, 0, 100);
        Assert.InRange(reading.Memory, 1, 100);
        Assert.InRange(reading.MemoryUsed, 1, reading.MemoryTotal);
        Assert.True(reading.DriveFree > 0);

        // Without the graphics load, which is by far the most work, a reading takes next to nothing.
        TestContext.Current.TestOutputHelper!.WriteLine($"{Cost(all):0.000} ms with the graphics load, {Cost(Measures.Load):0.000} ms without");
        Assert.Null(info.Read(Measures.Load).Gpu);

        double Cost(Measures what)
        {
            var spent = new System.Diagnostics.Stopwatch();
            for (var i = 0; i < 5; i++)
            {
                Thread.Sleep(SystemInfo.TooSoon + 20);
                spent.Start();
                info.Read(what);
                spent.Stop();
            }

            return spent.Elapsed.TotalMilliseconds / 5;
        }
    }

    [Fact]
    public void Finds_the_colours_of_a_skin_among_all_its_black()
    {
        var red = _box.Picture("red.png", 900, 90, g =>
        {
            g.Clear(Color.FromArgb(18, 18, 18));
            g.FillRectangle(new SolidBrush(Color.FromArgb(255, 30, 30)), 0, 0, 900, 2);
            g.FillRectangle(new SolidBrush(Color.FromArgb(255, 170, 170)), 300, 88, 300, 2); // white-hot in the middle
        });
        var (top, bottom) = PictureColours.Find(red);
        Assert.Equal(top, bottom);
        var accent = ColorTranslator.FromHtml(top);
        Assert.True(accent is { R: 255, G: < 40, B: < 40 }, top);

        var twoColours = _box.Picture("two.png", 900, 90, g =>
        {
            g.Clear(Color.Black);
            g.FillRectangle(new SolidBrush(Color.FromArgb(0, 150, 255)), 0, 0, 900, 3);
            g.FillRectangle(new SolidBrush(Color.FromArgb(235, 0, 176)), 0, 87, 900, 3);
        });
        Assert.Equal(("#0096ff", "#ff00bf"), PictureColours.Find(twoColours));

        var white = _box.Picture("white.png", 900, 90, g =>
        {
            g.Clear(Color.Black);
            g.FillRectangle(Brushes.White, 0, 0, 900, 2);
        });
        Assert.Equal(("#ffffff", "#ffffff"), PictureColours.Find(white));
    }
}
