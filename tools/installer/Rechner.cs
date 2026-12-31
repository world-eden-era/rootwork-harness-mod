// Paket 243 (ohne Voraussetzungen): was der Rechner mitbringen muss und was der Installer vorher prüft. Der Installer zielt auf .NET Framework 4.7.2 (ab Windows 10 Version 1809 im System, Microsoft: „.NET Framework versions and dependencies“);
// Windows 10 ab 1809 ist auch die Grenze von Claude Code („Windows 10 1809+ or Windows Server 2019+“). Die Prüfung steht vor allem anderen: ein älteres oder 32-Bit-Windows bekommt einen Satz, es wird nichts geladen.
using System;
using System.Net;
using System.Reflection;
using System.Runtime.Versioning;
using Microsoft.Win32;

[assembly: TargetFramework(".NETFramework,Version=v4.7.2", FrameworkDisplayName = ".NET Framework 4.7.2")]

namespace RootworkInstaller
{
    public static class Rechner
    {
        /// <summary>Windows 10 Version 1809 (Oktober 2018), gleich Windows Server 2019.</summary>
        public const int MindestBuild = 17763;

        /// <summary>Windows auf ARM64: dieselben Quellen, andere Dateien.</summary>
        public static bool IstArm64
        {
            get
            {
                string a = Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "";
                return a.Equals("ARM64", StringComparison.OrdinalIgnoreCase);
            }
        }

        static string Lies(string name)
        {
            try
            {
                using (RegistryKey basis = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                using (RegistryKey k = basis.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion"))
                    return k == null ? "" : Convert.ToString(k.GetValue(name));
            }
            catch (Exception) { return ""; }
        }

        public static int Build()
        {
            int b;
            return int.TryParse(Lies("CurrentBuildNumber"), out b) ? b : 0;
        }

        public static string Produkt()
        {
            string p = Lies("ProductName");
            if (p.Length == 0) return "Windows";
            // Windows 11 trägt in der Registry weiter den Namen „Windows 10 …“; ab Build 22000 ist es Windows 11
            if (Build() >= 22000 && p.StartsWith("Windows 10", StringComparison.Ordinal)) p = "Windows 11" + p.Substring("Windows 10".Length);
            return p;
        }

        /// <summary>null, wenn der Rechner den Installer tragen kann; sonst ein Satz für die Person. Nur im Prüfmodus (--auto) ersetzt RW_INSTALLER_BUILD die gelesene Build-Nummer.</summary>
        public static string Pruefe(bool probe)
        {
            if (!Environment.Is64BitOperatingSystem) return "Dieser Rechner hat ein 32-Bit-Windows. Der Installer braucht Windows 10 ab Version 1809 (Build 17763), 64 Bit.";
            int build = Build();
            int ersatz;
            if (probe && int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_BUILD"), out ersatz)) build = ersatz;
            if (build < MindestBuild) return "Dieser Rechner hat " + Produkt() + " (Build " + build + "). Der Installer braucht Windows 10 ab Version 1809 (Build 17763), 64 Bit.";
            return null;
        }

        /// <summary>TLS 1.2 für alle Downloads ausdrücklich setzen (3072 = SecurityProtocolType.Tls12); der Proxy kommt aus den Einstellungen des Systems und bekommt die Windows-Anmeldung der Person (Netz.ProxyEinrichten).</summary>
        public static void NetzEinrichten()
        {
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; } catch (Exception) { }
            ServicePointManager.DefaultConnectionLimit = 8;
            ServicePointManager.Expect100Continue = false;
            Netz.ProxyEinrichten();
        }
    }
}
