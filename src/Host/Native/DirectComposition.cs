using System.Runtime.InteropServices;

namespace W0rmerDock.Native;

/// <summary>
/// The small slice of DirectComposition needed to give a WebView2 a visual to draw into.
/// Method order must match dcomp.h exactly; anything after the last method used here is left out.
/// </summary>
internal static class DirectComposition
{
    public static IDCompositionDevice CreateDevice()
    {
        var iid = typeof(IDCompositionDevice).GUID;
        DCompositionCreateDevice2(IntPtr.Zero, in iid, out var device);
        return (IDCompositionDevice)device;
    }

    [DllImport("dcomp.dll", PreserveSig = false)]
    private static extern void DCompositionCreateDevice2(
        IntPtr renderingDevice, in Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object device);

    [ComImport, Guid("C37EA93A-E7AA-450D-B16F-9746CB0407F3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDCompositionDevice
    {
        void Commit();
        void WaitForCommitCompletion();
        void GetFrameStatistics(IntPtr statistics);
        void CreateTargetForHwnd(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool topmost, out IDCompositionTarget target);
        void CreateVisual(out IDCompositionVisual visual);
    }

    [ComImport, Guid("eacdd04c-117e-4e17-88f4-d1b12b0e3d89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDCompositionTarget
    {
        void SetRoot(IDCompositionVisual visual);
    }

    [ComImport, Guid("4d93059d-097b-4651-9a60-f0f25116e2f3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDCompositionVisual
    {
        // Only ever handed to WebView2 as the thing to draw into.
    }
}
