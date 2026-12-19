// Read-only Windows Core Audio peak meters. Neither audio buffers nor a microphone are opened.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class DeviceEnumerator {}

[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
interface IDevices {
    void EnumAudioEndpoints(int flow, uint mask, out IDeviceList list);
    void GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E")]
interface IDeviceList {
    void GetCount(out int count);
    void Item(int index, out IDevice device);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("D666063F-1587-4E43-81F1-B948E807363F")]
interface IDevice {
    void Activate(ref Guid iid, uint context, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object value);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")]
interface IManager {
    void GetAudioSessionControl();
    void GetSimpleAudioVolume();
    void GetSessionEnumerator(out ISessions sessions);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8")]
interface ISessions {
    void GetCount(out int count);
    void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")]
interface ISession {
    void GetState(out int state);
    void GetDisplayName();
    void SetDisplayName();
    void GetIconPath();
    void SetIconPath();
    void GetGroupingParam();
    void SetGroupingParam();
    void RegisterAudioSessionNotification();
    void UnregisterAudioSessionNotification();
    void GetSessionIdentifier();
    void GetSessionInstanceIdentifier();
    void GetProcessId(out int pid);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064")]
interface IMeter {
    void GetPeakValue(out float peak);
}

class AudioMeter {
    [DllImport("kernel32.dll")]
    static extern int GetApplicationUserModelId(IntPtr handle, ref uint length, StringBuilder name);

    [DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    static string Key(string value) {
        var result = new StringBuilder();
        foreach (char c in value.ToLowerInvariant()) if (Char.IsLetterOrDigit(c)) result.Append(c);
        return result.ToString();
    }
    static bool Matches(int pid, string source) {
        if (pid <= 0) return false;
        using (var p = Process.GetProcessById(pid)) {
            string process = Key(p.ProcessName);
            string app = Key(source.Replace(".exe",""));
            if (process.Length > 2 && (app == process || app.Contains(process))) return true;
            if ((process == "msedge" && app.Contains("microsoftedge")) ||
                (process == "browser" && app.Contains("yandexbrowser")) ||
                (process == "chrome" && app.Contains("chrome"))) return true;
            uint len = 512;
            var id = new StringBuilder((int)len);
            // Packaged players can have a different executable name. Only query their app ID.
            IntPtr handle = OpenProcess(0x1000, false, pid);
            if (handle == IntPtr.Zero) return false;
            try {
                return GetApplicationUserModelId(handle, ref len, id) == 0 &&
                    String.Equals(id.ToString(), source, StringComparison.OrdinalIgnoreCase);
            } finally { CloseHandle(handle); }
        }
    }
    static T Activate<T>(IDevice device) {
        var iid = typeof(T).GUID;
        object service;
        device.Activate(ref iid, 23, IntPtr.Zero, out service);
        return (T)service;
    }
    static void Release(object obj) {
        if (obj != null) Marshal.ReleaseComObject(obj);
    }
    static void FindMeters(IDevice device, string source, List<IMeter> meters) {
        IManager manager = null;
        ISessions sessions = null;
        try {
            manager = Activate<IManager>(device);
            manager.GetSessionEnumerator(out sessions);
            int count;
            sessions.GetCount(out count);
            for (int i = 0; i < count; i++) {
                object raw = null;
                try {
                    sessions.GetSession(i, out raw);
                    var session = (ISession)raw;
                    int pid, state;
                    session.GetState(out state);
                    if (state != 1) continue;
                    session.GetProcessId(out pid);
                    if (!Matches(pid, source)) continue;
                    meters.Add((IMeter)raw);
                    raw = null;
                } catch (Exception) { /* Session closed or process no longer accessible. */ }
                finally { Release(raw); }
            }
        } finally { Release(sessions); Release(manager); }
    }

    static string Refresh(IDevices devices, string source, List<IMeter> meters) {
        foreach (var m in meters) Release(m);
        meters.Clear();
        IDeviceList list = null;
        try {
            devices.EnumAudioEndpoints(0, 1, out list); // Active render devices only.
            int count;
            list.GetCount(out count);
            for (int i = 0; i < count; i++) {
                IDevice device = null;
                try {
                    list.Item(i, out device);
                    FindMeters(device, source, meters);
                } catch (COMException) { }
                finally { Release(device); }
            }
        } finally { Release(list); }
        if (meters.Count > 0) return "p";
        IDevice output = null;
        try {
            devices.GetDefaultAudioEndpoint(0, 1, out output);
            meters.Add(Activate<IMeter>(output));
        } finally { Release(output); }
        return "s";
    }

    [MTAThread]
    static void Main(string[] args) {
        if (args.Length != 1) return;
        var devices = (IDevices)new DeviceEnumerator();
        var meters = new List<IMeter>();
        var timer = Stopwatch.StartNew();
        long refresh = 0, send = 0;
        string mode = "e";
        float peak = 0, sum = 0;
        int samples = 0;
        while (true) {
            var now = timer.ElapsedMilliseconds;
            try {
                if (now >= refresh) {
                    mode = Refresh(devices, args[0].ToLowerInvariant(), meters);
                    refresh = now + (mode == "p" ? 2500 : 1000);
                }
                float level = 0;
                foreach (var meter in meters) {
                    float sample;
                    meter.GetPeakValue(out sample);
                    level = Math.Max(level, sample);
                }
                peak = Math.Max(peak, level);
                sum += level;
                samples++;
            } catch (COMException) {
                mode = "e";
                peak = sum = 0;
                samples = 0;
                refresh = now + 1000;
                foreach (var m in meters) Release(m);
                meters.Clear();
            }
            if (now >= send) {
                // A maximum alone loses the valleys between closely spaced,
                // compressed hits. Keep the mean as well as a fast peak component.
                float level = samples == 0 ? 0 : .35f * peak + .65f * sum / samples;
                try { Console.WriteLine(mode + (int)(Math.Min(1,level) * 10000)); }
                catch (IOException) { return; }
                send = now + 24;
                peak = sum = 0;
                samples = 0;
            }
            Thread.Sleep(9);
        }
    }
}
