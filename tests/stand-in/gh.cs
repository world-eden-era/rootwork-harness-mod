// gh.exe für Windows: Programme wie Python finden nur eine .exe. Sie startet node gh.mjs mit genau derselben Befehlszeile,
// reicht Ein- und Ausgabe unverändert durch und endet mit demselben Code. Gebaut wird sie mit build.mjs.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class StandinGh
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        public int cb;
        public string reserved, desktop, title;
        public int x, y, xSize, ySize, xCount, yCount, fill, flags;
        public short showWindow, reserved2;
        public IntPtr reserved3, input, output, error;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CreateProcess(string application, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
        bool inheritHandles, int flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInfo process);
    [DllImport("kernel32.dll")] private static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll")] private static extern bool SetHandleInformation(IntPtr handle, int mask, int flags);
    [DllImport("kernel32.dll")] private static extern int WaitForSingleObject(IntPtr handle, int milliseconds);
    [DllImport("kernel32.dll")] private static extern bool GetExitCodeProcess(IntPtr process, out int code);

    private static IntPtr Inherited(int which)
    {
        IntPtr handle = GetStdHandle(which);
        SetHandleInformation(handle, 1, 1);
        return handle;
    }

    private static int Main()
    {
        // Die Befehlszeile ohne den Programmnamen, Zeichen für Zeichen: Jedes Neu-Zusammensetzen verlöre Anführungszeichen oder Leeres.
        string line = Environment.CommandLine;
        int at = 0;
        if (line.Length > 0 && line[0] == '"') { at = line.IndexOf('"', 1); at = at < 0 ? line.Length : at + 1; }
        while (at < line.Length && line[at] != ' ' && line[at] != '\t') at++;
        string rest = line.Substring(at);

        string here = Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location);
        string nodeFile = Path.Combine(here, "gh.node");
        string node = File.Exists(nodeFile) ? File.ReadAllText(nodeFile, Encoding.UTF8).Trim() : "node.exe";
        StringBuilder command = new StringBuilder("\"" + node + "\" \"" + Path.Combine(here, "gh.mjs") + "\"" + rest);

        StartupInfo startup = new StartupInfo();
        startup.cb = Marshal.SizeOf(typeof(StartupInfo));
        startup.flags = 0x100; // die eigenen Standard-Kanäle weitergeben
        startup.input = Inherited(-10);
        startup.output = Inherited(-11);
        startup.error = Inherited(-12);
        ProcessInfo child;
        if (!CreateProcess(null, command, IntPtr.Zero, IntPtr.Zero, true, 0, IntPtr.Zero, null, ref startup, out child))
        {
            Console.Error.WriteLine("gh stand-in: cannot start node (" + node + "): " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
            return 1;
        }
        WaitForSingleObject(child.process, -1);
        int code;
        GetExitCodeProcess(child.process, out code);
        return code;
    }
}
