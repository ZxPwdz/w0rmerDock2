using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using W0rmerDock.Native;

namespace W0rmerDock.Services;

/// <param name="Cpu">Percent.</param>
/// <param name="Gpu">Percent, or null if this PC does not report it or nobody wants to know.</param>
/// <param name="Memory">Percent.</param>
/// <param name="MemoryUsed">Bytes.</param>
/// <param name="MemoryTotal">Bytes.</param>
/// <param name="DriveFree">Free bytes on the Windows drive.</param>
public sealed record SystemReading(int Cpu, int? Gpu, int Memory, long MemoryUsed, long MemoryTotal, long DriveFree);

/// <summary>
/// The read-outs v1 had, and memory. v1 loaded a hardware monitoring library with a kernel driver for them; Windows can
/// answer the same questions on its own. Only created while something on the dock shows them.
/// </summary>
/// <remarks>The graphics load takes more work than all the rest, so it is only read if asked for.</remarks>
public sealed class SystemInfo : IDisposable
{
    private readonly string _drive = Path.GetPathRoot(Environment.SystemDirectory)!;
    private readonly IntPtr _query;
    private readonly IntPtr _gpu;
    private (ulong Idle, ulong Total) _before = Times();

    public SystemInfo(bool graphics = true)
    {
        Graphics = graphics;
        if (!graphics || PdhOpenQuery(null, IntPtr.Zero, out _query) != 0) return;
        if (PdhAddEnglishCounter(_query, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out _gpu) != 0) _gpu = IntPtr.Zero;
        PdhCollectQueryData(_query);
    }

    public bool Graphics { get; }

    public SystemReading Read()
    {
        var now = Times();
        double total = now.Total - _before.Total;
        var cpu = total <= 0 ? 0 : 100 * (1 - (now.Idle - _before.Idle) / total);
        _before = now;
        var memory = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        GlobalMemoryStatusEx(ref memory);
        return new SystemReading((int)Math.Round(Math.Clamp(cpu, 0, 100)), ReadGpu(), (int)memory.dwMemoryLoad,
            (long)(memory.ullTotalPhys - memory.ullAvailPhys), (long)memory.ullTotalPhys, new DriveInfo(_drive).AvailableFreeSpace);
    }

    private static (ulong Idle, ulong Total) Times()
    {
        GetSystemTimes(out var idle, out var kernel, out var user);
        return (Ticks(idle), Ticks(kernel) + Ticks(user)); // "kernel" already includes idle
        static ulong Ticks(FILETIME t) => (ulong)(uint)t.dwHighDateTime << 32 | (uint)t.dwLowDateTime;
    }

    /// <summary>
    /// Windows counts per program and per GPU engine. Like Task Manager: add up the programs, then show the busiest
    /// engine.
    /// </summary>
    private int? ReadGpu()
    {
        if (_gpu == IntPtr.Zero || PdhCollectQueryData(_query) != 0) return null;
        var size = 0;
        if (PdhGetFormattedCounterArray(_gpu, PDH_FMT_DOUBLE, ref size, out _, IntPtr.Zero) != PDH_MORE_DATA) return null;
        var buffer = Marshal.AllocHGlobal(size);
        try
        {
            if (PdhGetFormattedCounterArray(_gpu, PDH_FMT_DOUBLE, ref size, out var count, buffer) != 0) return null;
            var engines = new Dictionary<string, double>();
            for (var i = 0; i < count; i++)
            {
                var item = Marshal.PtrToStructure<PDH_FMT_COUNTERVALUE_ITEM>(buffer + i * Marshal.SizeOf<PDH_FMT_COUNTERVALUE_ITEM>());
                if (item.Status != 0) continue;
                var name = Marshal.PtrToStringUni(item.Name) ?? ""; // pid_4_luid_0x0_0x1_phys_0_eng_0_engtype_3D
                var engine = name[Math.Max(0, name.IndexOf("luid", StringComparison.Ordinal))..];
                engines[engine] = engines.GetValueOrDefault(engine) + item.Value;
            }

            return engines.Count == 0 ? null : (int)Math.Round(Math.Clamp(engines.Values.Max(), 0, 100));
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    public void Dispose()
    {
        if (_query != IntPtr.Zero) PdhCloseQuery(_query);
    }

    private const uint PDH_FMT_DOUBLE = 0x200;
    private const uint PDH_MORE_DATA = 0x800007D2;

    [StructLayout(LayoutKind.Sequential)]
    private struct PDH_FMT_COUNTERVALUE_ITEM
    {
        public IntPtr Name;
        public uint Status;
        public double Value;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength, dwMemoryLoad;
        public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll")]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX status);

    [DllImport("kernel32.dll")]
    private static extern bool GetSystemTimes(out FILETIME idle, out FILETIME kernel, out FILETIME user);

    [DllImport("pdh.dll", EntryPoint = "PdhOpenQueryW", CharSet = CharSet.Unicode)]
    private static extern uint PdhOpenQuery(string? source, IntPtr user, out IntPtr query);

    [DllImport("pdh.dll", EntryPoint = "PdhAddEnglishCounterW", CharSet = CharSet.Unicode)]
    private static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);

    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);

    [DllImport("pdh.dll", EntryPoint = "PdhGetFormattedCounterArrayW")]
    private static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref int size, out int count, IntPtr buffer);

    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}
