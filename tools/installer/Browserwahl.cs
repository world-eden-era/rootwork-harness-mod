// Die Seite für den Gerätecode von GitHub öffnen (Owner 26.11.2026: „Er hat alles bei mir über Chrome-Browser geöffnet. Das Agentenkonto öffnet er aber über Edge. Das ist ein bisschen merkwürdig.“).
// Privat (das Agentenkonto der Person, der Agent auf dem Firmenrechner): ein privates Fenster des Standardbrowsers, denn dort ist das eigene GitHub-Konto der Person nicht angemeldet und kann den Code nicht aus Versehen bestätigen.
// Chrome, Brave und Vivaldi mit --incognito, Edge mit --inprivate, Firefox mit -private-window, Opera mit --private. Ist der Standardbrowser keiner davon oder startet er nicht, nimmt der Installer Edge InPrivate (in Windows dabei), danach den Standardbrowser im normalen Fenster.
// Nicht privat (das eigene Konto der Person): der Standardbrowser wie bei jedem Link. Der Installer liest dafür nur die Zuordnung von https in der Registrierung (lesend, nichts wird geschrieben). Sprachstand C# 5.
using System;
using System.Diagnostics;
using System.IO;
using Microsoft.Win32;

namespace RootworkInstaller
{
    /// <summary>Ein Browser, der ein privates Fenster öffnen kann: Name für die Seite, Programm, Schalter und wie das Fenster dort heißt.</summary>
    public class BrowserFenster
    {
        public string Name = "", Programm = "", Schalter = "", FensterName = "";
        public bool Privat;
    }

    public static class Browserwahl
    {
        /// <summary>Die Seite von GitHub für den Gerätecode (nur zum Öffnen; sie steht auf keiner Seite, K2).</summary>
        public const string GeraeteAdresse = "https://github.com/login/device";

        /// <summary>Was Oeffnen meldet, wenn kein Browser startet (die Seite sagt es dann in Worten).</summary>
        public const string Nichts = "nichts (der Browser startete nicht)";

        /// <summary>Welches Fenster „GitHub öffnen“ mit privat öffnet: das private Fenster des Standardbrowsers, sonst Edge InPrivate; Privat falsch, wenn es keines gibt (dann der Standardbrowser).</summary>
        public static BrowserFenster PrivatesFenster()
        {
            BrowserFenster b = Bekannt(StandardProgramm());
            if (b != null) return b;
            string edge = EdgePfad();
            if (edge != null) return Edge(edge);
            return new BrowserFenster();
        }

        static BrowserFenster Edge(string pfad)
        {
            return new BrowserFenster { Name = "Microsoft Edge", Programm = pfad, Schalter = "--inprivate", FensterName = "InPrivate-Fenster", Privat = true };
        }

        static BrowserFenster Bekannt(string programm)
        {
            if (string.IsNullOrEmpty(programm)) return null;
            switch (Path.GetFileName(programm).ToLowerInvariant())
            {
                case "chrome.exe": return new BrowserFenster { Name = "Google Chrome", Programm = programm, Schalter = "--incognito", FensterName = "Inkognito-Fenster", Privat = true };
                case "brave.exe": return new BrowserFenster { Name = "Brave", Programm = programm, Schalter = "--incognito", FensterName = "privates Fenster", Privat = true };
                case "vivaldi.exe": return new BrowserFenster { Name = "Vivaldi", Programm = programm, Schalter = "--incognito", FensterName = "privates Fenster", Privat = true };
                case "msedge.exe": return Edge(programm);
                case "firefox.exe": return new BrowserFenster { Name = "Firefox", Programm = programm, Schalter = "-private-window", FensterName = "privates Fenster", Privat = true };
                case "opera.exe": return new BrowserFenster { Name = "Opera", Programm = programm, Schalter = "--private", FensterName = "privates Fenster", Privat = true };
                // Opera trägt sich mit seinem Startprogramm launcher.exe ein
                case "launcher.exe": return Path.GetFileName(Path.GetDirectoryName(programm) ?? "").StartsWith("Opera", StringComparison.OrdinalIgnoreCase) ? new BrowserFenster { Name = "Opera", Programm = programm, Schalter = "--private", FensterName = "privates Fenster", Privat = true } : null;
                default: return null;
            }
        }

        /// <summary>Das Programm des Standardbrowsers für https-Adressen (Zuordnung der Person, dann des Rechners); null, wenn es sich nicht lesen lässt.</summary>
        public static string StandardProgramm()
        {
            try
            {
                string progId = null;
                foreach (string schema in new string[] { "https", "http" })
                {
                    using (RegistryKey k = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\" + schema + "\\UserChoice"))
                        if (k != null) progId = k.GetValue("ProgId") as string;
                    if (!string.IsNullOrEmpty(progId)) break;
                }
                if (string.IsNullOrEmpty(progId)) return null;
                string befehl = null;
                using (RegistryKey k = Registry.ClassesRoot.OpenSubKey(progId + "\\shell\\open\\command"))
                    if (k != null) befehl = k.GetValue("") as string;
                string exe = ProgrammAus(befehl);
                return exe != null && File.Exists(exe) ? exe : null;
            }
            catch (Exception) { return null; }
        }

        /// <summary>Das Programm aus einer Befehlszeile der Registrierung („"C:\…\chrome.exe" --single-argument %1“ oder ohne Anführungszeichen).</summary>
        public static string ProgrammAus(string befehl)
        {
            string b = (befehl ?? "").Trim();
            if (b.Length == 0) return null;
            if (b[0] == '"')
            {
                int ende = b.IndexOf('"', 1);
                return ende > 1 ? Environment.ExpandEnvironmentVariables(b.Substring(1, ende - 1)) : null;
            }
            int exe = b.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
            return exe > 0 ? Environment.ExpandEnvironmentVariables(b.Substring(0, exe + 4)) : null;
        }

        static string EdgePfad()
        {
            foreach (string basis in new string[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") })
            {
                if (string.IsNullOrEmpty(basis)) continue;
                string edge = Path.Combine(basis, "Microsoft", "Edge", "Application", "msedge.exe");
                if (File.Exists(edge)) return edge;
            }
            return null;
        }

        /// <summary>Der Satz auf der Seite, bevor die Person „GitHub öffnen“ klickt: welches Fenster aufgeht und warum. agent: der Agent des Firmenrechners (sonst das Agentenkonto der Person).</summary>
        public static string Satz(bool agent)
        {
            BrowserFenster b = PrivatesFenster();
            string warum = agent ? "Dort ist kein anderes GitHub-Konto angemeldet, so meldest du den Agenten mit seinem eigenen Konto an." : "Dort ist dein eigenes GitHub-Konto nicht angemeldet, so bestätigst du den Code nicht aus Versehen damit.";
            if (b.Privat) return "„GitHub öffnen“ öffnet ein " + b.FensterName + " von " + b.Name + ". " + warum;
            return "„GitHub öffnen“ öffnet deinen Browser. Ist dort ein anderes GitHub-Konto angemeldet, melde dich dort zuerst von diesem Konto ab.";
        }

        /// <summary>Was Oeffnen wirklich öffnet: eine Adresse von GitHub, sonst die Seite für den Gerätecode von GitHub (jede andere Adresse bleibt abgewiesen).</summary>
        public static string Ziel(string adresse)
        {
            return adresse != null && adresse.StartsWith("https://github.com/", StringComparison.Ordinal) && adresse.IndexOf('"') < 0 && adresse.IndexOf(' ') < 0 ? adresse : GeraeteAdresse;
        }

        /// <summary>Öffnet die Seite für den Code; privat wie oben beschrieben. Liefert, was geöffnet wurde (für das Protokoll, ohne Adresse).</summary>
        public static string Oeffnen(string adresse, bool privat)
        {
            string url = Ziel(adresse);
            if (privat)
            {
                BrowserFenster b = PrivatesFenster();
                if (b.Privat && Starte(b, url)) return b.FensterName + " von " + b.Name;
                // der Standardbrowser startete nicht: Edge InPrivate, wenn es nicht schon Edge war
                string edge = EdgePfad();
                if (edge != null && !string.Equals(edge, b.Programm, StringComparison.OrdinalIgnoreCase) && Starte(Edge(edge), url)) return "InPrivate-Fenster von Microsoft Edge";
            }
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); return "Standardbrowser"; }
            catch (Exception) { return Nichts; }
        }

        static bool Starte(BrowserFenster b, string url)
        {
            try { Process.Start(new ProcessStartInfo(b.Programm, b.Schalter + " \"" + url + "\"") { UseShellExecute = false }); return true; }
            catch (Exception) { return false; }
        }
    }
}
