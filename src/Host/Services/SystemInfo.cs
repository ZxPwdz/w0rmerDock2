using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace W0rmerDock.Services;

/// <summary>What can be measured. Every part of it takes some work, so only what somebody can see right now is.</summary>
[Flags]
public enum Measures
{
    None = 0,

    /// <summary>The processor and the memory. They cost next to nothing, and every reading has them.</summary>
    Load = 1,

    /// <summary>More work than all the rest.</summary>
    Graphics = 2,

    Network = 4,
    Drives = 8,
}

/// <param name="Cpu">Percent.</param>
/// <param name="Gpu">Percent, or null if this PC does not report it or nobody wants to know.</param>
/// <param name="Memory">Percent.</param>
/// <param name="MemoryUsed">Bytes.</param>
/// <param name="MemoryTotal">Bytes.</param>
/// <param name="DriveFree">Free bytes on the Windows drive.</param>
/// <param name="Down">Bytes a second. Like "Up", null if nobody wants to know.</param>
/// <param name="Drives">Null if nobody wants to know, or while they have not answered yet.</param>
public sealed record SystemReading(
    int Cpu, int? Gpu, int Memory, long MemoryUsed, long MemoryTotal, long DriveFree, long? Down = null, long? Up = null, IReadOnlyList<DriveReading>? Drives = null);

/// <param name="Name">Such as "C:".</param>
/// <param name="Label">What somebody called it, or nothing.</param>
public sealed record DriveReading(string Name, string Label, long Free, long Total);

/// <summary>
/// The read-outs v1 had, and memory, network and drives. v1 loaded a hardware monitoring library with a kernel driver for
/// them; Windows can answer the same questions on its own. Only created while something on the dock or the desktop shows them.
/// </summary>
public sealed class SystemInfo : IDisposable
{
    /// <summary>In milliseconds. The dock and the panels may both ask at the same moment, and over less than this nothing can be measured.</summary>
    internal const int TooSoon = 100;

    private readonly string _drive = Path.GetPathRoot(Environment.SystemDirectory)!;
    private (ulong Idle, ulong Total) _before = Times();
    private int _cpu;
    private GraphicsLoad? _graphics;
    private NetworkLoad? _network;
    private DriveList? _drives;

    /// <summary>Gets ready for all that may be asked for, and lets go of what is not needed any more.</summary>
    public void Prepare(Measures what)
    {
        if (what.HasFlag(Measures.Graphics))
        {
            _graphics ??= new GraphicsLoad();
        }
        else
        {
            _graphics?.Dispose();
            _graphics = null;
        }

        _network = what.HasFlag(Measures.Network) ? _network ?? new NetworkLoad() : null;
        _drives = what.HasFlag(Measures.Drives) ? _drives ?? new DriveList() : null;
    }

    /// <summary>One was plugged in or taken away.</summary>
    public void DrivesChanged() => _drives?.Look();

    public SystemReading Read(Measures what)
    {
        var memory = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        GlobalMemoryStatusEx(ref memory);
        var network = what.HasFlag(Measures.Network) ? _network?.Read() : null;
        return new SystemReading(ReadCpu(), what.HasFlag(Measures.Graphics) ? _graphics?.Read() : null, (int)memory.dwMemoryLoad,
            (long)(memory.ullTotalPhys - memory.ullAvailPhys), (long)memory.ullTotalPhys, new DriveInfo(_drive).AvailableFreeSpace,
            network?.Down, network?.Up, what.HasFlag(Measures.Drives) ? _drives?.Read() : null);
    }

    private int ReadCpu()
    {
        var now = Times();
        double total = now.Total - _before.Total;
        if (total < TooSoon * 10_000.0 * Environment.ProcessorCount) return _cpu; // every processor counts for itself
        _cpu = (int)Math.Round(Math.Clamp(100 * (1 - (now.Idle - _before.Idle) / total), 0, 100));
        _before = now;
        return _cpu;
    }

    private static (ulong Idle, ulong Total) Times()
    {
        GetSystemTimes(out var idle, out var kernel, out var user);
        return (Ticks(idle), Ticks(kernel) + Ticks(user)); // "kernel" already includes idle
        static ulong Ticks(FILETIME t) => (ulong)(uint)t.dwHighDateTime << 32 | (uint)t.dwLowDateTime;
    }

    public void Dispose() => _graphics?.Dispose();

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
}

internal sealed class GraphicsLoad : IDisposable
{
    private readonly IntPtr _query;
    private readonly IntPtr _counter;
    private int? _last = 0;
    private long _at = Environment.TickCount64;

    public GraphicsLoad()
    {
        if (PdhOpenQuery(null, IntPtr.Zero, out _query) != 0
            || PdhAddEnglishCounter(_query, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out _counter) != 0) _counter = IntPtr.Zero;
        if (_counter != IntPtr.Zero) PdhCollectQueryData(_query);
    }

    /// <summary>
    /// Windows counts per program and per GPU engine. Like Task Manager: add up the programs, then show the busiest
    /// engine.
    /// </summary>
    public int? Read()
    {
        if (_counter == IntPtr.Zero) return null;
        if (Environment.TickCount64 - _at < SystemInfo.TooSoon) return _last;
        _at = Environment.TickCount64;
        return _last = Collect();
    }

    private int? Collect()
    {
        if (PdhCollectQueryData(_query) != 0) return null;
        var size = 0;
        if (PdhGetFormattedCounterArray(_counter, PDH_FMT_DOUBLE, ref size, out _, IntPtr.Zero) != PDH_MORE_DATA) return null;
        var buffer = Marshal.AllocHGlobal(size);
        try
        {
            if (PdhGetFormattedCounterArray(_counter, PDH_FMT_DOUBLE, ref size, out var count, buffer) != 0) return null;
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

    [DllImport("pdh.dll", EntryPoint = "PdhOpenQueryW", CharSet = CharSet.Unicode)]
    private static extern uint PdhOpenQuery(string? source, IntPtr user, out IntPtr query);

    [DllImport("pdh.dll", EntryPoint = "PdhAddEnglishCounterW", CharSet = CharSet.Unicode)]
    private static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);

    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);

    [DllImport("pdh.dll", EntryPoint = "PdhGetFormattedCounterArrayW")]
    private static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref int size, out int count, IntPtr buffer);

    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}

/// <summary>
/// What goes through the network adapters. Windows lists dozens, because filters and virtual adapters count the same bytes
/// once more. Picking the real ones takes a while, so that happens in the background and only now and then.
/// </summary>
internal sealed class NetworkLoad
{
    private const int LookAgain = 30_000, LookForOne = 5_000; // milliseconds: with an adapter, and without any

    /// <summary>What an adapter has counted since it was switched on, and when it was asked.</summary>
    internal readonly record struct Counters(ulong Down, ulong Up, long At);

    private Dictionary<ulong, Counters> _adapters = [];
    private Task<Dictionary<ulong, Counters>>? _looking = Task.Run(Find);
    private long _looked = Environment.TickCount64;
    private long _at;
    private (long Down, long Up) _last;

    /// <summary>Bytes a second since the last time.</summary>
    public (long Down, long Up) Read()
    {
        if (Environment.TickCount64 - _at < SystemInfo.TooSoon) return _last;
        _at = Environment.TickCount64;
        if (_looking is { IsCompleted: true } done)
        {
            _looking = null;
            if (done.IsCompletedSuccessfully) // those that were known before go on from where they were
                _adapters = done.Result.ToDictionary(a => a.Key, a => _adapters.GetValueOrDefault(a.Key, a.Value));
        }

        double down = 0, up = 0;
        var gone = false;
        foreach (var (id, before) in _adapters.ToList())
        {
            if (Ask(id) is not { } now)
            {
                gone = _adapters.Remove(id);
                continue;
            }

            _adapters[id] = now;
            var (d, u) = PerSecond(before, now);
            (down, up) = (down + d, up + u);
        }

        if (_looking is null && (gone || Environment.TickCount64 - _looked > (_adapters.Count == 0 ? LookForOne : LookAgain)))
        {
            _looked = Environment.TickCount64;
            _looking = Task.Run(Find);
        }

        return _last = ((long)down, (long)up);
    }

    /// <summary>Nothing for an adapter that has started from zero again, as they do when they are switched off and on.</summary>
    internal static (double Down, double Up) PerSecond(Counters before, Counters now)
    {
        var seconds = Stopwatch.GetElapsedTime(before.At, now.At).TotalSeconds;
        return seconds <= 0 || now.Down < before.Down || now.Up < before.Up ? (0, 0) : ((now.Down - before.Down) / seconds, (now.Up - before.Up) / seconds);
    }

    /// <summary>The real adapters that are connected.</summary>
    internal static Dictionary<ulong, Counters> Find()
    {
        const int first = 8, size = 1352, flags = 1152, hardware = 1, filter = 2;
        var found = new Dictionary<ulong, Counters>();
        if (GetIfTable2(out var table) != 0) return found;
        try
        {
            for (var i = 0; i < Marshal.ReadInt32(table); i++)
            {
                var row = table + first + i * size;
                if ((Marshal.ReadByte(row, flags) & (hardware | filter)) != hardware) continue;
                var id = (ulong)Marshal.ReadInt64(row);
                if (Ask(id) is { } counters) found[id] = counters;
            }
        }
        finally
        {
            FreeMibTable(table);
        }

        return found;
    }

    /// <summary>Null if it is not connected any more.</summary>
    private static Counters? Ask(ulong adapter)
    {
        const int connected = 1;
        var row = new MIB_IF_ROW2 { InterfaceLuid = adapter };
        return GetIfEntry2(ref row) == 0 && row.OperStatus == connected ? new Counters(row.InOctets, row.OutOctets, Stopwatch.GetTimestamp()) : null;
    }

    /// <summary>The few things of interest in it.</summary>
    [StructLayout(LayoutKind.Explicit, Size = 1352)]
    private struct MIB_IF_ROW2
    {
        [FieldOffset(0)] public ulong InterfaceLuid;
        [FieldOffset(1156)] public int OperStatus;
        [FieldOffset(1208)] public ulong InOctets;
        [FieldOffset(1280)] public ulong OutOctets;
    }

    [DllImport("iphlpapi.dll")] private static extern uint GetIfTable2(out IntPtr table);
    [DllImport("iphlpapi.dll")] private static extern uint GetIfEntry2(ref MIB_IF_ROW2 row);
    [DllImport("iphlpapi.dll")] private static extern void FreeMibTable(IntPtr table);
}

/// <summary>
/// The drives and how full they are. One that sleeps or is about to fail takes its time to answer, and the dock must not
/// wait for it, so they are asked in the background.
/// </summary>
internal sealed class DriveList
{
    private const int LookAgain = 30_000, FirstAnswer = 50; // milliseconds

    private volatile IReadOnlyList<DriveReading>? _found;
    private Task _looking = Task.CompletedTask;
    private long _looked;
    private bool _again, _asked;

    public DriveList() => Look();

    /// <summary>The same list as before if nothing has changed, and null until they have answered.</summary>
    public IReadOnlyList<DriveReading>? Read()
    {
        if (_looking.IsCompleted && (_again || Environment.TickCount64 - _looked > LookAgain)) Look();
        if (!_asked) Task.WaitAny([_looking], FirstAnswer); // nearly always enough, and then there is something to show from the start
        _asked = true;
        return _found;
    }

    public void Look()
    {
        _again = !_looking.IsCompleted; // that one may have missed what is new
        if (_again) return;
        _looked = Environment.TickCount64;
        _looking = Task.Run(() =>
        {
            var found = List();
            if (_found is not { } before || !before.SequenceEqual(found)) _found = found;
        });
    }

    private static List<DriveReading> List()
    {
        var found = new List<DriveReading>();
        foreach (var drive in DriveInfo.GetDrives())
        {
            try
            {
                if (drive.DriveType is DriveType.Fixed or DriveType.Removable && drive.IsReady && drive.TotalSize > 0)
                    found.Add(new DriveReading(drive.Name.TrimEnd('\\'), drive.VolumeLabel, drive.AvailableFreeSpace, drive.TotalSize));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // taken away at this very moment, or locked
            }
        }

        return found;
    }
}
