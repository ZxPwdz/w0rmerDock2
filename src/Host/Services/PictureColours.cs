using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace W0rmerDock.Services;

/// <summary>Finds the accent colours of a skin, so that menus and folders can match the picture.</summary>
public static class PictureColours
{
    /// <summary>
    /// The main colour of the upper and of the lower half, as "#rrggbb". The two are the same unless they clearly
    /// differ. A skin without any colour gives white.
    /// </summary>
    public static (string Top, string Bottom) Find(string file)
    {
        using var picture = new Bitmap(file);
        using var image = picture.Clone(new Rectangle(Point.Empty, picture.Size), PixelFormat.Format32bppArgb);
        var data = image.LockBits(new Rectangle(Point.Empty, image.Size), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var halves = new[] { new double[4], new double[4] };
        var row = new byte[data.Stride];
        for (var y = 0; y < image.Height; y++)
        {
            Marshal.Copy(data.Scan0 + y * data.Stride, row, 0, row.Length);
            var sum = halves[y * 2 / image.Height];
            for (var i = 0; i < image.Width * 4; i += 4)
            {
                // As it looks on a dark desktop. Bright, colourful pixels count most: the rest of a skin is black and
                // grey, and a faint glow often still has the colour of the skin it was made from.
                var alpha = row[i + 3] / 255.0;
                double b = row[i] * alpha, g = row[i + 1] * alpha, r = row[i + 2] * alpha;
                var bright = Math.Max(r, Math.Max(g, b)) / 255;
                var chroma = bright - Math.Min(r, Math.Min(g, b)) / 255;
                var weight = chroma * chroma * bright * bright;
                sum[0] += weight * r;
                sum[1] += weight * g;
                sum[2] += weight * b;
                sum[3] += weight;
            }
        }

        image.UnlockBits(data);
        var enough = image.Width * image.Height * 1e-5; // less than this is only compression noise
        Color? top = Vivid(halves[0], enough), bottom = Vivid(halves[1], enough);
        var first = top ?? bottom ?? Color.White;
        var second = bottom ?? first;
        if (HueBetween(first, second) < 25) second = first;
        return (Hex(first), Hex(second));
    }

    private static Color? Vivid(double[] sum, double enough)
    {
        if (sum[3] < enough) return null;
        double r = sum[0] / sum[3], g = sum[1] / sum[3], b = sum[2] / sum[3];
        // White-hot highlights and dark shadows are averaged in; take both back out.
        var grey = 0.95 * Math.Min(r, Math.Min(g, b));
        var scale = 255 / (Math.Max(r, Math.Max(g, b)) - grey);
        int Channel(double value) => (int)Math.Round((value - grey) * scale);
        return Color.FromArgb(Channel(r), Channel(g), Channel(b));
    }

    /// <summary>Degrees around the colour circle.</summary>
    private static double HueBetween(Color a, Color b)
    {
        var turn = Math.Abs(a.GetHue() - b.GetHue());
        return Math.Min(turn, 360 - turn);
    }

    private static string Hex(Color c) => $"#{c.R:x2}{c.G:x2}{c.B:x2}";
}
