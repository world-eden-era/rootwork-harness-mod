// Paket 243 (ohne Voraussetzungen): der Installer bringt Node.js, Git und die GitHub CLI selbst mit. Jede Datei kommt von der offiziellen Quelle aus der Tabelle Quellen.cs, wird beim Laden mit SHA-256 geprüft (bei Abweichung gelöscht, nichts
// entpackt) und ohne Adminrechte in %USERPROFILE%\RootworkKI\werkzeuge gelegt. Der PATH wird für den eigenen Prozess sofort und für die Person dauerhaft im Zweig HKEY_CURRENT_USER\Environment ergänzt (als REG_EXPAND_SZ, damit vorhandene Einträge
// mit %USERPROFILE% erhalten bleiben). Im Prüfmodus (--auto) lassen sich Quellen und Registry-Zweig ersetzen (RW_INSTALLER_QUELLEN, RW_INSTALLER_REGISTRY); im Fenster gilt das nie.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace RootworkInstaller
{
    public class Werkzeugkasten
    {
        public readonly string Wurzel;
        public readonly bool Probe;
        public Quelle[] Tabelle;
        public string ClaudeBasis = Quellen.ClaudeBasis;
        public string RegistrySchluessel = "Environment";
        /// <summary>Satz und Prozent (0 bis 100) für die Anzeige; kommt von dem Thread, der lädt.</summary>
        public Action<string, int> Fortschritt = delegate { };

        public Werkzeugkasten(string wurzel, bool probe)
        {
            Wurzel = wurzel;
            Probe = probe;
            Tabelle = Rechner.IstArm64 ? Quellen.Arm64 : Quellen.X64;
            if (probe) ProbeErsatz();
        }

        // ---- nur Prüfmodus

        void ProbeErsatz()
        {
            string reg = Environment.GetEnvironmentVariable("RW_INSTALLER_REGISTRY");
            if (!string.IsNullOrEmpty(reg) && Regex.IsMatch(reg, @"^Software\\RootworkInstallerProbe\\[A-Za-z0-9_-]{1,60}$")) RegistrySchluessel = reg;
            string datei = Environment.GetEnvironmentVariable("RW_INSTALLER_QUELLEN");
            if (string.IsNullOrEmpty(datei) || !File.Exists(datei)) return;
            Dictionary<string, object> d = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(datei, Encoding.UTF8)) as Dictionary<string, object>;
            if (d == null) return;
            object basis;
            if (d.TryGetValue("claudeBasis", out basis)) ClaudeBasis = Convert.ToString(basis);
            object liste;
            if (!d.TryGetValue("eintraege", out liste) || !(liste is System.Collections.IEnumerable)) return;
            List<Quelle> q = new List<Quelle>();
            foreach (object o in (System.Collections.IEnumerable)liste)
            {
                Dictionary<string, object> e = o as Dictionary<string, object>;
                if (e == null) continue;
                q.Add(new Quelle(Convert.ToString(e["id"]), Convert.ToString(e["titel"]), Convert.ToString(e["version"]), Convert.ToString(e["url"]), Convert.ToString(e["sha256"]).ToLowerInvariant(), Convert.ToString(e["art"]), Convert.ToString(e["ziel"]), Convert.ToInt64(e["groesse"])));
            }
            Tabelle = q.ToArray();
        }

        // ---- Orte

        public Quelle Finde(string id)
        {
            foreach (Quelle q in Tabelle) if (q.Id == id) return q;
            return null;
        }

        public string Ordner(string id)
        {
            Quelle q = Finde(id);
            return Path.Combine(Wurzel, q == null ? id : q.Ziel);
        }

        /// <summary>Die Ordner mit den Programmen des Werkzeugs, die in den PATH kommen.</summary>
        public string[] PfadOrdner(string id)
        {
            string o = Ordner(id);
            if (id == "node") return new string[] { o };
            if (id == "git") return new string[] { Path.Combine(o, "cmd") };
            if (id == "gh") return new string[] { Path.Combine(o, "bin") };
            return new string[0];
        }

        public static string ClaudeOrdner()
        {
            return Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", ".local", "bin");
        }

        public string GitBash() { return Path.Combine(Ordner("git"), "bin", "bash.exe"); }

        /// <summary>Der dauerhafte Suchpfad der Person (HKCU, Zweig Environment, im Prüfmodus der Probe-Zweig), ohne Ersetzung von %…%; leer, wenn es ihn nicht gibt.</summary>
        public string DauerhafterPfad()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RegistrySchluessel))
                    return k == null ? "" : Convert.ToString(k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames));
            }
            catch (Exception) { return ""; }
        }

        // ---- PATH

        /// <summary>Stellt die Ordner, die es gibt, an den Anfang des PATH dieses Prozesses (Kindprozesse erben ihn).</summary>
        public static void ProzessPfad(IEnumerable<string> ordner)
        {
            List<string> teile = new List<string>((Environment.GetEnvironmentVariable("PATH") ?? "").Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries));
            List<string> neu = new List<string>();
            foreach (string o in ordner) if (Directory.Exists(o) && !neu.Exists(x => Gleich(x, o))) neu.Add(o);
            foreach (string t in teile) if (!neu.Exists(x => Gleich(x, t))) neu.Add(t);
            Environment.SetEnvironmentVariable("PATH", string.Join(";", neu.ToArray()));
        }

        static bool Gleich(string a, string b)
        {
            return string.Equals(Environment.ExpandEnvironmentVariables(a).TrimEnd('\\'), Environment.ExpandEnvironmentVariables(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Ergänzt den PATH der Person dauerhaft (vorne, ohne Doppelte, als REG_EXPAND_SZ) und setzt CLAUDE_CODE_GIT_BASH_PATH, wenn es noch nicht gesetzt ist. Kein Adminrecht nötig.</summary>
        public void PfadDauerhaft(IEnumerable<string> ordner, string gitBash)
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RegistrySchluessel))
            {
                string alt = Convert.ToString(k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames));
                List<string> teile = new List<string>(alt.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries));
                List<string> vorne = new List<string>();
                foreach (string o in ordner) if (!vorne.Exists(x => Gleich(x, o))) vorne.Add(o);
                List<string> alle = new List<string>(vorne);
                foreach (string t in teile) if (!vorne.Exists(x => Gleich(x, t))) alle.Add(t);
                k.SetValue("Path", string.Join(";", alle.ToArray()), RegistryValueKind.ExpandString);
                if (!string.IsNullOrEmpty(gitBash) && k.GetValue("CLAUDE_CODE_GIT_BASH_PATH") == null) k.SetValue("CLAUDE_CODE_GIT_BASH_PATH", gitBash, RegistryValueKind.String);
            }
            // auch im eigenen Prozess (die Registry erreicht ihn nicht): Programme, die der Installer jetzt startet (der Befehl des Harness für den Runner), erben die Variable
            GitBashImProzess(gitBash);
            if (RegistrySchluessel == "Environment")
            {
                UIntPtr r;
                SendMessageTimeout(new IntPtr(0xffff), 0x1A, UIntPtr.Zero, "Environment", 2, 5000, out r);
            }
        }

        /// <summary>Das Gegenstück zu PfadDauerhaft (issue-166, Deinstallieren): nimmt die Ordner aus dem dauerhaften Suchpfad der Person (nur genau diese Einträge, alles andere bleibt, wie es war) und löscht CLAUDE_CODE_GIT_BASH_PATH, wenn der Wert genau auf gitBash zeigt.
        /// Liefert, wie viele Einträge es entfernt hat. Ein Zweig, den es nicht gibt, ist nichts zu tun; eine gesperrte Registry wirft wie bei PfadDauerhaft.</summary>
        public int PfadAustragen(IEnumerable<string> ordner, string gitBash)
        {
            int entfernt = 0;
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RegistrySchluessel, true))
            {
                if (k == null) return 0;
                string alt = Convert.ToString(k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames));
                List<string> neu = new List<string>();
                List<string> weg = new List<string>(ordner);
                foreach (string t in alt.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (weg.Exists(x => Gleich(x, t))) entfernt++; else neu.Add(t);
                }
                if (entfernt > 0) k.SetValue("Path", string.Join(";", neu.ToArray()), RegistryValueKind.ExpandString);
                object bash = k.GetValue("CLAUDE_CODE_GIT_BASH_PATH");
                if (bash != null && !string.IsNullOrEmpty(gitBash) && string.Equals(Convert.ToString(bash), gitBash, StringComparison.OrdinalIgnoreCase)) { k.DeleteValue("CLAUDE_CODE_GIT_BASH_PATH", false); entfernt++; }
            }
            if (RegistrySchluessel == "Environment")
            {
                UIntPtr r;
                SendMessageTimeout(new IntPtr(0xffff), 0x1A, UIntPtr.Zero, "Environment", 2, 5000, out r);
            }
            return entfernt;
        }

        /// <summary>Setzt CLAUDE_CODE_GIT_BASH_PATH im eigenen Prozess (Prozessebene), nur wenn sie dort fehlt und die bash.exe da ist: der Runner findet die Git-Bash des Installers (RootworkKI\werkzeuge\git\bin) sonst nicht, weil er nur unter Program Files sucht. Der Aufrufer, der Befehl des Harness, erbt sie.</summary>
        public static void GitBashImProzess(string bash)
        {
            if (string.IsNullOrEmpty(bash) || !File.Exists(bash)) return;
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("CLAUDE_CODE_GIT_BASH_PATH"))) return;
            Environment.SetEnvironmentVariable("CLAUDE_CODE_GIT_BASH_PATH", bash);
        }

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, UIntPtr wParam, string lParam, uint flags, uint timeout, out UIntPtr result);

        // ---- Laden

        /// <summary>Megabyte wie bei den Herstellern angegeben (1 MB = 1 000 000 Byte).</summary>
        public static string Mb(long bytes) { return Math.Max(1, (long)Math.Round(bytes / 1000000.0)).ToString() + " MB"; }

        static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-", "").ToLowerInvariant(); }

        /// <summary>Faktor für den Platz: geladene Datei plus entpackter Inhalt, gemessen am 14.11.2026 (Node.js 41 MB → 108 MB, GitHub CLI 15 MB → 40 MB, Git 60 MB → 392 MB).</summary>
        public static long Bedarf(string art, long groesse) { return groesse * (art == "selbstentpacker" ? 8 : 4); }

        /// <summary>Genug Platz (Bedarf in Byte) auf dem Laufwerk des Ordners? Wahr, wenn gemessen und genug da ist; falsch, wenn sich der Platz nicht messen ließ (zum Beispiel bei einem Netzlaufwerk): dann prüft der Installer nichts, und der Aufrufer schreibt es ins Protokoll (Lücke aus Abschnitt 3.4 der Prüfung 23.11.2026).</summary>
        public static bool PlatzPruefen(string ordner, long bedarf)
        {
            try
            {
                string root = Path.GetPathRoot(Path.GetFullPath(ordner));
                DriveInfo d = new DriveInfo(root);
                if (d.AvailableFreeSpace < bedarf) throw new Exception("Auf " + root + " sind nur " + Mb(d.AvailableFreeSpace) + " frei; für diese Installation werden rund " + Mb(bedarf) + " gebraucht. Schaffe Platz und starte den Installer noch einmal.");
                return true;
            }
            catch (ArgumentException) { return false; }
            catch (IOException) { return false; }
        }

        /// <summary>Eine Zeile fürs Protokoll (der Ablauf hängt sie ein): so steht dort, wenn ein Download unterbrochen war und fortgesetzt wurde.</summary>
        public Action<string> Meldung = delegate { };

        /// <summary>Wie oft ein unterbrochener Download automatisch fortgesetzt wird, bevor der Satz kommt (Lücke 9: früher war nach dem ersten Abbruch der Teil gelöscht und die Person musste von vorn beginnen).</summary>
        public const int LadeVersuche = 3;

        /// <summary>Ein Abbruch der Verbindung mitten im Laden (kein Fehler beim Speichern): der Download wird fortgesetzt, wenn es Sinn hat.</summary>
        class VerbindungAbbruch : Exception { public int Status; public VerbindungAbbruch(string text, int status) : base(text) { Status = status; } }

        /// <summary>Pause vor dem nächsten Versuch (Millisekunden); im Prüfmodus kurz.</summary>
        int LadePauseMs(int versuch) { return Probe ? 100 : 2000 * versuch; }

        /// <summary>Lädt eine Datei, prüft Größe (wenn bekannt) und SHA-256 (wenn bekannt) und legt sie unter zielDatei ab. Bei Abweichung wird nichts abgelegt und ein Satz geworfen.
        /// Bricht die Verbindung mitten im Laden ab, setzt der Installer den Download an der Stelle fort (HTTP Range, bis zu dreimal); bietet der Server das nicht an oder passt Länge oder Prüfsumme danach nicht, beginnt er einmal von vorn.</summary>
        public void Lade(string url, string zielDatei, long erwarteteGroesse, string erwarteteSumme, string anzeige)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(zielDatei));
            string teil = zielDatei + ".teil";
            string ist = "";
            long gelesen = 0;
            bool vonVorn = true;      // das erste Mal beginnt der Installer immer von vorn: ein Rest von einem früheren Lauf gilt nicht
            bool fortgesetzt = false;
            int versuch = 0;
            bool nochmalVonVorn = true;
            while (true)
            {
                versuch++;
                try
                {
                    gelesen = LadeEinmal(url, teil, erwarteteGroesse, anzeige, vonVorn, out ist, out fortgesetzt);
                }
                catch (VerbindungAbbruch e)
                {
                    bool serverFehler = e.Status >= 400 && e.Status < 500;
                    if (Ablauf.Abgebrochen || versuch >= LadeVersuche || serverFehler)
                    {
                        Weg(teil);
                        string host = new Uri(url).Host;
                        if (Ablauf.Abgebrochen) throw new Exception("Das Laden wurde abgebrochen.");
                        if (e.Status == 407) throw new Exception("„" + anzeige + "“ ließ sich nicht laden: Dieses Netz verlangt eine eigene Anmeldung, die dieser Rechner nicht mitbringt. Melde dich bei der Stelle, die das Netz verwaltet.");
                        throw new Exception("„" + anzeige + "“ ließ sich nicht laden. Prüfe die Internetverbindung (oder ob eine Firewall " + host + " sperrt) und versuche es noch einmal.");
                    }
                    Meldung("Download " + anzeige + " unterbrochen (Versuch " + versuch + " von " + LadeVersuche + "); der Installer setzt ihn fort");
                    Fortschritt(anzeige + ": Die Verbindung wurde unterbrochen. Der Installer versucht es noch einmal …", 0);
                    System.Threading.Thread.Sleep(LadePauseMs(versuch));
                    vonVorn = false;
                    continue;
                }
                catch (IOException)
                {
                    Weg(teil);
                    throw new Exception("„" + anzeige + "“ ließ sich nicht speichern. Prüfe den freien Platz und versuche es noch einmal.");
                }
                // ein fortgesetzter Download, dessen Länge oder Prüfsumme nicht stimmt, beginnt einmal von vorn (der Rest war von einer anderen Fassung oder beschädigt)
                bool langeFalsch = erwarteteGroesse > 0 && gelesen != erwarteteGroesse;
                bool summeFalsch = !string.IsNullOrEmpty(erwarteteSumme) && ist != erwarteteSumme;
                if ((langeFalsch || summeFalsch) && fortgesetzt && nochmalVonVorn)
                {
                    nochmalVonVorn = false;
                    Weg(teil);
                    Meldung("Download " + anzeige + ": der fortgesetzte Teil passte nicht; der Installer beginnt von vorn");
                    vonVorn = true;
                    continue;
                }
                break;
            }
            if (erwarteteGroesse > 0 && gelesen != erwarteteGroesse)
            {
                Weg(teil);
                throw new Exception("„" + anzeige + "“ wurde nicht vollständig geladen (" + Mb(gelesen) + " statt " + Mb(erwarteteGroesse) + "). Versuche es noch einmal.");
            }
            if (!string.IsNullOrEmpty(erwarteteSumme) && ist != erwarteteSumme)
            {
                Weg(teil);
                throw new Exception("Die geladene Datei „" + anzeige + "“ ist nicht die, die der Anbieter veröffentlicht hat. Sie wurde nicht benutzt. Starte den Installer noch einmal; hilft das nicht, melde dich bei der Leitung von Rootwork.");
            }
            Weg(zielDatei);
            File.Move(teil, zielDatei);
        }

        /// <summary>Ein Versuch: vonVorn lädt alles neu; sonst setzt er einen vorhandenen Teil fort (Range ab seiner Länge). Liefert die Länge der ganzen Datei und deren SHA-256; fortgesetzt sagt, ob der Server den Teil wirklich fortgesetzt hat.
        /// Ein Abbruch der Verbindung (auch ein Fehler des Servers oder 407) wird zu VerbindungAbbruch; ein Fehler beim Schreiben bleibt eine IOException.</summary>
        long LadeEinmal(string url, string teil, long erwarteteGroesse, string anzeige, bool vonVorn, out string summe, out bool fortgesetzt)
        {
            fortgesetzt = false;
            long vorhanden = 0;
            if (!vonVorn && File.Exists(teil)) vorhanden = new FileInfo(teil).Length;
            if (vorhanden > 0 && erwarteteGroesse > 0 && vorhanden >= erwarteteGroesse) vorhanden = 0;
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "Rootwork-Installer";
            req.Timeout = 60000;
            req.ReadWriteTimeout = 60000;
            if (vorhanden > 0) req.AddRange(vorhanden);
            HttpWebResponse res;
            try { res = (HttpWebResponse)req.GetResponse(); }
            catch (WebException e)
            {
                HttpWebResponse p = e.Response as HttpWebResponse;
                int status = p == null ? 0 : (int)p.StatusCode;
                if (p != null) p.Close();
                // 416: der Teil passt nicht zur Datei auf dem Server; er wird verworfen, der nächste Versuch beginnt von vorn
                if (status == 416 && vorhanden > 0) { Weg(teil); throw new VerbindungAbbruch("Range nicht erfüllbar", 0); }
                throw new VerbindungAbbruch(e.Message, status);
            }
            using (res)
            using (Stream s = res.GetResponseStream())
            {
                bool fort = vorhanden > 0 && res.StatusCode == HttpStatusCode.PartialContent;
                using (FileStream f = new FileStream(teil, fort ? FileMode.Append : FileMode.Create, FileAccess.Write))
                using (SHA256 sha = SHA256.Create())
                {
                    long gelesen = 0;
                    if (fort)
                    {
                        // die Prüfsumme läuft über die ganze Datei: der vorhandene Teil geht zuerst durch
                        using (FileStream alt = new FileStream(teil, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                        {
                            byte[] pufferAlt = new byte[81920];
                            int m;
                            while ((m = alt.Read(pufferAlt, 0, pufferAlt.Length)) > 0) { sha.TransformBlock(pufferAlt, 0, m, null, 0); gelesen += m; }
                        }
                        fortgesetzt = true;
                    }
                    long erwartetGanz = fort ? (erwarteteGroesse > 0 ? erwarteteGroesse : gelesen + Math.Max(0, res.ContentLength)) : (res.ContentLength > 0 ? res.ContentLength : erwarteteGroesse);
                    byte[] puffer = new byte[81920];
                    DateTime zuletzt = DateTime.MinValue;
                    while (true)
                    {
                        if (Ablauf.Abgebrochen) throw new VerbindungAbbruch("abgebrochen", 0);
                        int n;
                        try { n = s.Read(puffer, 0, puffer.Length); }
                        catch (IOException e) { throw new VerbindungAbbruch(e.Message, 0); }
                        catch (WebException e) { throw new VerbindungAbbruch(e.Message, 0); }
                        if (n <= 0) break;
                        f.Write(puffer, 0, n);
                        sha.TransformBlock(puffer, 0, n, null, 0);
                        gelesen += n;
                        if ((DateTime.UtcNow - zuletzt).TotalMilliseconds > 300)
                        {
                            zuletzt = DateTime.UtcNow;
                            Fortschritt(anzeige + ": " + Mb(gelesen) + " von " + Mb(erwartetGanz), erwartetGanz > 0 ? (int)Math.Min(100, gelesen * 100 / erwartetGanz) : 0);
                        }
                    }
                    sha.TransformFinalBlock(new byte[0], 0, 0);
                    summe = Hex(sha.Hash);
                    // eine Antwort, die vor dem Ende endet, ohne einen Fehler zu melden (Verbindung geschlossen): zu kurz heißt unterbrochen
                    if (erwartetGanz > 0 && gelesen < erwartetGanz) throw new VerbindungAbbruch("zu kurz", 0);
                    return gelesen;
                }
            }
        }

        public static void Weg(string datei)
        {
            try { if (File.Exists(datei)) File.Delete(datei); } catch (Exception) { }
        }

        public static string Text(string url, int timeoutMs)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.UserAgent = "Rootwork-Installer";
                req.Timeout = timeoutMs;
                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                using (StreamReader r = new StreamReader(res.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
            }
            catch (WebException)
            {
                throw new Exception("Rootwork erreicht " + new Uri(url).Host + " nicht. Prüfe die Internetverbindung (oder ob eine Firewall den Zugriff sperrt) und versuche es noch einmal.");
            }
        }

        // ---- Entpacken

        static string Lang(string pfad)
        {
            string voll = Path.GetFullPath(pfad);
            return voll.StartsWith(@"\\?\", StringComparison.Ordinal) ? voll : @"\\?\" + voll;
        }

        static void ZielFrei(string ordner)
        {
            if (Directory.Exists(Lang(ordner))) Directory.Delete(Lang(ordner), true);
        }

        /// <summary>Entpackt ein Zip nach ziel (eine einzige oberste Ebene wie node-v…-win-x64 wird abgestreift). Pfade außerhalb des Ziels werden abgelehnt. Ein schon vorhandener Zielordner dieses Werkzeugs wird ersetzt.</summary>
        public void EntpackeZip(string zip, string ziel)
        {
            try { EntpackeZipInnen(zip, ziel); }
            catch (Exception)
            {
                // ein halb entpackter Ordner bleibt nicht liegen
                try { ZielFrei(ziel + ".neu"); } catch (Exception) { }
                throw;
            }
        }

        void EntpackeZipInnen(string zip, string ziel)
        {
            string tmp = ziel + ".neu";
            ZielFrei(tmp);
            Directory.CreateDirectory(Lang(tmp));
            string wurzel = Path.GetFullPath(tmp).TrimEnd('\\') + "\\";
            using (ZipArchive a = ZipFile.OpenRead(zip))
            {
                foreach (ZipArchiveEntry e in a.Entries)
                {
                    string name = e.FullName.Replace('/', '\\');
                    string voll = Path.GetFullPath(Path.Combine(tmp, name));
                    if (!voll.StartsWith(wurzel, StringComparison.OrdinalIgnoreCase)) throw new Exception("Das Archiv enthält einen ungültigen Pfad und wurde nicht entpackt.");
                    if (name.EndsWith("\\", StringComparison.Ordinal)) { Directory.CreateDirectory(Lang(voll)); continue; }
                    Directory.CreateDirectory(Lang(Path.GetDirectoryName(voll)));
                    using (Stream ein = e.Open())
                    using (FileStream aus = new FileStream(Lang(voll), FileMode.Create, FileAccess.Write)) ein.CopyTo(aus);
                }
            }
            string quelle = tmp;
            string[] ordner = Directory.GetDirectories(Lang(tmp)), dateien = Directory.GetFiles(Lang(tmp));
            if (dateien.Length == 0 && ordner.Length == 1) quelle = ordner[0].Replace(@"\\?\", "");
            ZielFrei(ziel);
            Directory.CreateDirectory(Path.GetDirectoryName(ziel));
            Directory.Move(Lang(quelle), Lang(ziel));
            ZielFrei(tmp);
        }

        /// <summary>Startet den 7-Zip-Selbstentpacker von PortableGit mit -y und -o&lt;Ordner&gt; (ohne Adminrechte, ohne Fenster) und ersetzt den Zielordner.</summary>
        public void EntpackeSelbstentpacker(string exe, string ziel)
        {
            string tmp = ziel + ".neu";
            ZielFrei(tmp);
            ProcessStartInfo psi = new ProcessStartInfo(exe, "-y -o\"" + tmp + "\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            using (Process p = Process.Start(psi))
            {
                p.OutputDataReceived += delegate { };
                p.ErrorDataReceived += delegate { };
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                // in kurzen Abständen warten: „Abbrechen“ beendet das Entpacken sofort, und nach drei Minuten ohne Ende sagt der Installer es (Stille-Wächter, Abschnitt 3.4 der Prüfung 23.11.2026), statt zwanzig Minuten still zu bleiben
                DateTime beginn = DateTime.UtcNow, ende = beginn.AddMinutes(20);
                bool fertig = false, gemeldet = false;
                while (!fertig && DateTime.UtcNow < ende)
                {
                    if (Ablauf.Abgebrochen)
                    {
                        try { p.Kill(); } catch (Exception) { }
                        throw new Exception("Das Entpacken von Git wurde abgebrochen.");
                    }
                    fertig = p.WaitForExit(500);
                    if (!fertig && !gemeldet && (DateTime.UtcNow - beginn).TotalMinutes >= 3)
                    {
                        gemeldet = true;
                        Meldung("Das Entpacken von Git dauert länger als gewöhnlich (ein Virenscanner prüft vielleicht jede Datei)");
                        Fortschritt("Git wird entpackt. Das dauert länger als gewöhnlich; lass das Fenster offen.", 100);
                    }
                }
                if (!fertig)
                {
                    try { p.Kill(); } catch (Exception) { }
                    throw new Exception("Das Entpacken von Git dauert zu lange und wurde abgebrochen. Wähle „Noch einmal“.");
                }
                p.WaitForExit();
                // der Exitcode steht im Protokoll, nicht bei der Person
                if (p.ExitCode != 0) { Meldung("Entpacken von Git -> Exitcode " + p.ExitCode); throw new Exception("Das Entpacken von Git ist fehlgeschlagen. Wähle „Noch einmal“."); }
            }
            if (!Directory.Exists(tmp) || !File.Exists(Path.Combine(tmp, "cmd", "git.exe"))) throw new Exception("Das Entpacken von Git hat nicht die erwarteten Dateien ergeben. Wähle „Noch einmal“.");
            ZielFrei(ziel);
            Directory.CreateDirectory(Path.GetDirectoryName(ziel));
            Directory.Move(Lang(tmp), Lang(ziel));
        }
    }

    // ---- Die Werkzeug-Maschine (Paket 243, Nacharbeit 15.11.2026): die Zusatzwerkzeuge installiert nicht der Installer, sondern eine eigene Node-Datei (rootwork-werkzeuge.mjs, von der Seite geladen und gegen das Manifest geprüft).
    // Der Installer ruft sie auf und liest ihre Antwort: eine JSON-Zeile je Ereignis auf stdout (Entwurf werkzeuge-ueberarbeitung.md, Abschnitt 5). Er kennt keine Rezepte, Adressen oder Befehle der Werkzeuge; Sätze und Zustände kommen von der Maschine.

    /// <summary>Eine Zeile `werkzeug` der Maschine: Zustand und Satz eines Zusatzwerkzeugs. Nur der Zustand „moeglich“ ist anwählbar.</summary>
    public class MaschinenWerkzeug
    {
        public string Id = "", Name = "", Zustand = "", Satz = "", Fassung = "", Groesse = "";
        public bool Erlaubnis;
        /// <summary>Der Installer hat das Werkzeug in der Windows-Programmliste gefunden (D10), die Maschine hatte es als „moeglich“ oder „geht_nicht“ gemeldet; es gilt als installiert.</summary>
        public bool AusProgrammliste;
        public List<string> Mitkommt = new List<string>();

        public bool Moeglich { get { return Zustand == "moeglich"; } }
        public string Anzeigename { get { return Name.Length > 0 ? Name : Id; } }

        /// <summary>Der Satz an der Zeile: der Satz der Maschine wörtlich; fehlt er, steht der Satz aus der Tabelle „Sätze“ (Entwurf Abschnitt 10). Bei „moeglich“ gehört der Hinweis auf Mitkommendes und auf die Erlaubnis dazu.</summary>
        public string AnzeigeSatz
        {
            get
            {
                string s = Satz;
                if (s.Length == 0)
                {
                    switch (Zustand)
                    {
                        case "installiert": s = "Schon installiert" + (Fassung.Length > 0 ? " (" + Fassung + ")" : "") + "."; break;
                        case "moeglich": s = "Wird installiert" + (Groesse.Length > 0 ? " (" + Groesse + ")" : "") + "."; break;
                        case "geht_nicht": s = "Geht auf diesem Rechner nicht."; break;
                        case "gibt_es_nicht": s = "Gibt es für Windows nicht."; break;
                        case "ungeprueft": s = "Noch nicht geprüft, darum nicht angeboten."; break;
                        default: s = ""; break;
                    }
                }
                if (Moeglich)
                {
                    if (Mitkommt.Count > 0 && s.IndexOf("Mit:", StringComparison.Ordinal) < 0) s += " Mit: " + string.Join(", ", Mitkommt.ToArray()) + ".";
                    if (Erlaubnis && s.IndexOf("Erlaubnis", StringComparison.Ordinal) < 0 && s.IndexOf("Kennwort", StringComparison.Ordinal) < 0) s += " Windows fragt dafür einmal nach der Erlaubnis.";
                }
                return s.Trim();
            }
        }
    }

    /// <summary>Eine Zeile `schritt` der Maschine: ein Werkzeug oder eine Voraussetzung auf dem Weg.</summary>
    public class MaschinenSchritt
    {
        public string Id = "", Titel = "", Zustand = "wartet", Satz = "";
        public int Prozent;
        public bool Fertig { get { return Zustand == "fertig"; } }
        public bool Beendet { get { return Zustand == "fertig" || Zustand == "nicht_installiert" || Zustand == "uebersprungen"; } }
    }

    /// <summary>Die Zeile `ende`: ergebnis (alles, teilweise, nichts), Neustart und je Werkzeug ein Satz mit Grund und nächstem Schritt.</summary>
    public class MaschinenEnde
    {
        public string Ergebnis = "", Protokoll = "";
        public bool Neustart;
        public List<string> Saetze = new List<string>();
    }

    /// <summary>Alles, was ein Aufruf der Maschine ergeben hat. Fehler ist nur gesetzt, wenn die Maschine selbst nicht lief oder nichts Lesbares geliefert hat.</summary>
    public class MaschinenLauf
    {
        public List<MaschinenWerkzeug> Werkzeuge = new List<MaschinenWerkzeug>();
        public List<MaschinenSchritt> Schritte = new List<MaschinenSchritt>();
        public MaschinenEnde Ende;
        public int Exitcode;
        public string Fehler = "";

        public MaschinenSchritt Schritt(string id)
        {
            foreach (MaschinenSchritt s in Schritte) if (s.Id == id) return s;
            return null;
        }
    }

    /// <summary>Ein Eintrag der Programmliste von Windows: der Anzeigename und die Anzeigeversion (DisplayName, DisplayVersion).</summary>
    public class ProgrammEintrag
    {
        public string Name = "", Version = "";
    }

    /// <summary>D10 (Plan Abschnitt 0.8): der zweite Weg, ein schon installiertes Programm zu erkennen. Die Maschine fragt winget; ein Programm, das von Hand mit dem Installer des Herstellers installiert wurde, ordnet winget nicht immer der Kennung zu. Darum liest der Installer
    /// zusätzlich die Programmliste von Windows (die Uninstall-Schlüssel in HKLM, HKLM Wow6432Node und HKCU) und sucht einen DisplayName, der den Namen des Rezepts enthält (ohne Beachtung der Groß- und Kleinschreibung). Die Maschine und ihre Rezepte bleiben unverändert.</summary>
    public static class Programmliste
    {
        public const string Unterschluessel = "Uninstall";
        const string Windows = @"Microsoft\Windows\CurrentVersion\Uninstall";

        /// <summary>Alle Einträge mit Anzeigename. probeSchluessel (nur im Prüfmodus): ein Zweig unter HKCU, dessen Unterschlüssel „Uninstall“ gelesen wird; die echte Programmliste dieses Rechners wird dann nie gelesen. Ohne probeSchluessel: die drei echten Orte.</summary>
        public static List<ProgrammEintrag> Lies(string probeSchluessel)
        {
            List<ProgrammEintrag> l = new List<ProgrammEintrag>();
            if (probeSchluessel != null) { Lese(Registry.CurrentUser, probeSchluessel + "\\" + Unterschluessel, l); return l; }
            foreach (RegistryView ansicht in new RegistryView[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (RegistryKey hklm = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, ansicht)) Lese(hklm, "SOFTWARE\\" + Windows, l);
                    using (RegistryKey hkcu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, ansicht)) Lese(hkcu, "Software\\" + Windows, l);
                }
                catch (Exception) { }
            }
            return l;
        }

        static void Lese(RegistryKey basis, string pfad, List<ProgrammEintrag> l)
        {
            try
            {
                using (RegistryKey k = basis.OpenSubKey(pfad))
                {
                    if (k == null) return;
                    foreach (string name in k.GetSubKeyNames())
                    {
                        try
                        {
                            using (RegistryKey u = k.OpenSubKey(name))
                            {
                                if (u == null) continue;
                                string anzeige = Convert.ToString(u.GetValue("DisplayName", "")).Trim();
                                if (anzeige.Length == 0) continue;
                                l.Add(new ProgrammEintrag { Name = anzeige, Version = Convert.ToString(u.GetValue("DisplayVersion", "")).Trim() });
                            }
                        }
                        catch (Exception) { }
                    }
                }
            }
            catch (Exception) { }
        }

        /// <summary>Der erste Eintrag, dessen Anzeigename den Namen des Rezepts enthält (ohne Beachtung der Groß- und Kleinschreibung); null, wenn es keinen gibt. Ein Name unter drei Zeichen wird nie gesucht (er träfe zu vieles).</summary>
        public static ProgrammEintrag Finde(List<ProgrammEintrag> liste, string rezeptName)
        {
            if (liste == null || rezeptName == null || rezeptName.Trim().Length < 3) return null;
            foreach (ProgrammEintrag e in liste) if (e.Name.IndexOf(rezeptName.Trim(), StringComparison.OrdinalIgnoreCase) >= 0) return e;
            return null;
        }
    }

    public static class Maschine
    {
        public const string Datei = "rootwork-werkzeuge.mjs";
        public const string Pfad = "/installer/werkzeuge/";

        /// <summary>Eine Zeile der Ausgabe als Wörterbuch; null, wenn es keine JSON-Zeile mit `typ` ist.</summary>
        public static Dictionary<string, object> Zeile(string zeile)
        {
            string t = (zeile ?? "").Trim();
            if (t.Length < 2 || t[0] != '{') return null;
            try
            {
                Dictionary<string, object> d = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 }.DeserializeObject(t) as Dictionary<string, object>;
                return d != null && d.ContainsKey("typ") ? d : null;
            }
            catch (Exception) { return null; }
        }

        public static string T(Dictionary<string, object> d, string key)
        {
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return "";
            return Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture).Trim();
        }

        static string Groesse(Dictionary<string, object> d)
        {
            string g = T(d, "groesse");
            long bytes;
            // eine Zahl ist eine Größe in Byte; ein Text („3 GB“) kommt wörtlich
            if (g.Length > 0 && long.TryParse(g, out bytes)) return bytes >= 1000000000L ? Math.Round(bytes / 1000000000.0, 1).ToString(System.Globalization.CultureInfo.GetCultureInfo("de-DE")) + " GB" : Werkzeugkasten.Mb(bytes);
            return g;
        }

        public static List<string> Liste(object o)
        {
            List<string> r = new List<string>();
            if (o is string) { if (((string)o).Trim().Length > 0) r.Add(((string)o).Trim()); return r; }
            IEnumerable e = o as IEnumerable;
            if (e == null) return r;
            foreach (object x in e)
            {
                Dictionary<string, object> d = x as Dictionary<string, object>;
                string s = d != null ? (T(d, "satz").Length > 0 ? T(d, "satz") : T(d, "text")) : Convert.ToString(x);
                if (!string.IsNullOrEmpty(s) && s.Trim().Length > 0) r.Add(s.Trim());
            }
            return r;
        }

        public static MaschinenWerkzeug LiesWerkzeug(Dictionary<string, object> d)
        {
            MaschinenWerkzeug w = new MaschinenWerkzeug();
            w.Id = T(d, "id"); w.Name = T(d, "name"); w.Zustand = T(d, "zustand"); w.Satz = T(d, "satz"); w.Fassung = T(d, "fassung"); w.Groesse = Groesse(d);
            w.Erlaubnis = T(d, "erlaubnis") == "ja" || T(d, "erlaubnis") == "True";
            object m;
            if (d.TryGetValue("mitkommt", out m)) w.Mitkommt = Liste(m);
            return w;
        }

        public static MaschinenSchritt LiesSchritt(Dictionary<string, object> d)
        {
            MaschinenSchritt s = new MaschinenSchritt();
            s.Id = T(d, "id"); s.Titel = T(d, "titel"); s.Zustand = T(d, "zustand"); s.Satz = T(d, "satz");
            int p;
            if (int.TryParse(T(d, "prozent"), out p)) s.Prozent = Math.Max(0, Math.Min(100, p));
            if (s.Titel.Length == 0) s.Titel = s.Id;
            return s;
        }

        public static MaschinenEnde LiesEnde(Dictionary<string, object> d)
        {
            MaschinenEnde e = new MaschinenEnde();
            e.Ergebnis = T(d, "ergebnis"); e.Protokoll = T(d, "protokoll");
            e.Neustart = T(d, "neustart") == "ja" || T(d, "neustart") == "True";
            object s;
            if (d.TryGetValue("saetze", out s)) e.Saetze = Liste(s);
            return e;
        }

        /// <summary>Nimmt ein Ereignis in den Lauf auf (Werkzeug-Zeilen in der Reihenfolge der Maschine, Schritte nach Kennung fortgeschrieben).</summary>
        public static void Aufnehmen(MaschinenLauf lauf, Dictionary<string, object> d)
        {
            string typ = T(d, "typ");
            if (typ == "werkzeug") { MaschinenWerkzeug w = LiesWerkzeug(d); if (w.Id.Length > 0) lauf.Werkzeuge.Add(w); }
            else if (typ == "schritt")
            {
                MaschinenSchritt neu = LiesSchritt(d);
                if (neu.Id.Length == 0) return;
                MaschinenSchritt alt = lauf.Schritt(neu.Id);
                if (alt == null) lauf.Schritte.Add(neu);
                else { alt.Titel = neu.Titel; alt.Zustand = neu.Zustand; alt.Prozent = neu.Prozent; alt.Satz = neu.Satz; }
            }
            else if (typ == "ende") lauf.Ende = LiesEnde(d);
        }
    }

    /// <summary>Die Antwort eines Befehls des Harness: eine Zeile {ok, satz, daten, code}, für jeden Befehl gleich (Ablauf.HarnessBefehl).</summary>
    public class HarnessAntwort
    {
        /// <summary>Der Harness hat keine Befehlsdatei (nicht oder nicht vollständig eingerichtet).</summary>
        public const string BefehlFehlt = "BEFEHL_FEHLT";
        public bool Ok, NodeFehlt, Zeitlimit;
        /// <summary>Die Antwort war lesbar; sonst sagen Exitcode, NodeFehlt oder Zeitlimit, was war.</summary>
        public bool Gelesen;
        public string Satz = "", Code = "";
        public int Exitcode = -1;
        public Dictionary<string, object> Daten = new Dictionary<string, object>();

        /// <summary>Kennt dieser Harness den Befehl nicht (ein älterer Stand)?</summary>
        public bool KenntBefehlNicht { get { return Array.IndexOf(new string[] { BefehlFehlt, "BEREICH_UNBEKANNT", "BEREICH_FEHLT", "BEFEHL_UNBEKANNT" }, Code) >= 0; } }

        /// <summary>Liest die Antwort aus der Ausgabe: die letzte Zeile, die ein JSON-Objekt mit dem Feld ok ist (davor kann Fortschritt stehen).</summary>
        public static HarnessAntwort Aus(LaufErgebnis r)
        {
            HarnessAntwort a = new HarnessAntwort { Exitcode = r.Exitcode, NodeFehlt = r.Fehlt };
            if (r.Fehlt) return a;
            if (r.Exitcode == -1 && r.Ausgabe == "Zeitüberschreitung") { a.Zeitlimit = true; return a; }
            string[] zeilen = (r.Ausgabe ?? "").Split('\n');
            for (int i = zeilen.Length - 1; i >= 0; i--)
            {
                string z = zeilen[i].Trim();
                if (!z.StartsWith("{", StringComparison.Ordinal)) continue;
                Dictionary<string, object> d;
                try { d = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 }.DeserializeObject(z) as Dictionary<string, object>; }
                catch (Exception) { continue; }
                object ok, daten;
                if (d == null || !d.TryGetValue("ok", out ok) || !(ok is bool)) continue;
                a.Gelesen = true;
                // Erfolg nur, wenn Antwort und Ausgang dasselbe sagen
                a.Ok = (bool)ok && r.Exitcode == 0;
                a.Satz = Maschine.T(d, "satz");
                a.Code = Maschine.T(d, "code");
                if (d.TryGetValue("daten", out daten) && daten is Dictionary<string, object>) a.Daten = (Dictionary<string, object>)daten;
                return a;
            }
            return a;
        }

        /// <summary>Eine Liste von Objekten aus den Daten; leer, wenn es sie nicht gibt.</summary>
        public List<Dictionary<string, object>> Liste(string feld)
        {
            List<Dictionary<string, object>> l = new List<Dictionary<string, object>>();
            object o;
            if (Daten.TryGetValue(feld, out o) && o is IEnumerable && !(o is string))
                foreach (object e in (IEnumerable)o) if (e is Dictionary<string, object>) l.Add((Dictionary<string, object>)e);
            return l;
        }

        /// <summary>Was der Harness bei der Selbstprüfung gefunden hat: je Punkt id, stufe (fehler oder hinweis) und satz.</summary>
        public List<Dictionary<string, object>> Punkte() { return Daten.ContainsKey("fehlt") ? Liste("fehlt") : Liste("punkte"); }
    }

    /// <summary>Der Stand des Harness, wie ihn der Installer selbst gemessen hat (Ablauf.HarnessGemessen): Belegt heißt, im Harness-Ordner steht .rootwork-harness\install.json ohne „unfertig“ (die Einrichtung schreibt die Datei zuerst und nimmt das Feld erst am Ende weg), und kein alter Harness steuert dort mehr mit.</summary>
    public class HarnessZustand
    {
        /// <summary>Vom Installer selbst gemessen: der Harness ist eingerichtet und der einzige im Ordner.</summary>
        public bool Belegt;
        /// <summary>Der Harness war schon da, es wurde nichts geladen.</summary>
        public bool WarSchonDa;
        /// <summary>Das Laden des Harness wurde begonnen.</summary>
        public bool Versucht;
        public string Ordner = "";
        public string Version = "";
        /// <summary>Warum der Harness fehlt: ein Satz für die Person (ohne Token), sonst leer.</summary>
        public string Grund = "";
        /// <summary>Der Ordner, in den der alte Harness beim Umstellen gesichert wurde; leer, wenn es keinen gab.</summary>
        public string Sicherung = "";
        /// <summary>Die Fassung, die schon im Ordner lag, wenn sie neuer ist als die geladene: der Installer lässt sie stehen. Sonst leer.</summary>
        public string NeuereFassung = "";
        /// <summary>Ein Satz, wenn nach dem Umstellen vom alten Harness etwas übrig blieb, das nichts mehr startet (ein Autostart, eine ausgeschaltete Aufgabe); der nächste Lauf räumt es weg. Sonst leer.</summary>
        public string AlterRest = "";
        /// <summary>Die Boards, die der Agent des alten Harness auf diesem Rechner bis zum Umstellen von selbst abgearbeitet hat (seine geplante Aufgabe war an): das Ende sagt, dass er damit aufhört.</summary>
        public List<string> AlteBoards = new List<string>();
        /// <summary>Der Satz dazu; leer, wenn es keinen solchen Agenten gab oder der neue dieselben Boards übernimmt (neuesBoard).</summary>
        public string AlterAgentSatz(bool firma, string neuesBoard)
        {
            List<string> weg = AlteBoards.FindAll(delegate(string b) { return b != neuesBoard; });
            if (weg.Count == 0) return "";
            if (neuesBoard.Length > 0) return "Der Agent des alten Harness hat hier auch für „" + string.Join("“, „", weg.ToArray()) + "“ gearbeitet. Das tut er nicht mehr: Dieser Installer richtet den neuen Agenten nur für „" + neuesBoard + "“ ein.";
            return "Der Agent des alten Harness hat auf diesem Rechner bisher von selbst gearbeitet. Er ist mit dem alten Harness abgelöst und arbeitet nicht mehr. "
                + (firma ? "Dieser Installer richtet keinen neuen ein; warum, steht in Rootwork neben dem Installer." : "Einen neuen richtet der Installer nur auf einem Firmenrechner ein.");
        }
        /// <summary>Hat sich der Harness am Ende selbst geprüft (Ablauf.HarnessAbschliessen)?</summary>
        public bool Geprueft;
        /// <summary>Was der Harness bei seiner Prüfung als Fehler meldet: Sätze für die Person, nie ein Befehl. Solange etwas darin steht, heißt das Ende nie „Alles ist installiert“.</summary>
        public List<string> Offen = new List<string>();
        /// <summary>Was der Harness nur anmerkt (kein Fehler).</summary>
        public List<string> Hinweise = new List<string>();
        /// <summary>Was der Installer mit einem schon installierten Harness getan hat (Owner 16.11.2026: er bringt ihn selbst auf den neuesten Stand): „aktualisiert“, „aktuell“ oder leer (neu geladen oder nicht gemessen).</summary>
        public string Aktualisierung = "";
        /// <summary>Ein Satz, wenn das Aktualisieren gescheitert ist (der bisherige Stand bleibt, das Ende sagt nie „Fertig“), sonst leer.</summary>
        public string AktualisierungFehler = "";
        /// <summary>Der Ordner, den die Person gewählt hat, wenn der Installer einen anderen genommen hat (fremde Dateien im gewählten Ordner); sonst leer. Die fremden Dateien blieben unberührt.</summary>
        public string GewaehlterOrdner = "";
        /// <summary>Ein Satz, wenn sich `harnessFolder` für den anderen Platz nicht speichern ließ (Rootwork fände den Harness dann nicht); der Lauf ist nicht „Fertig“. Sonst leer.</summary>
        public string OrdnerFehler = "";

        /// <summary>Die Zeile zum Harness für das Protokoll und die Zusammenfassung.</summary>
        public string Zeile
        {
            get
            {
                if (Belegt && Aktualisierung == "aktualisiert") return "Harness: auf den neuesten Stand gebracht" + (Version.Length > 0 ? " (" + Version + ")" : "") + " in " + Ordner + ".";
                if (Belegt) return "Harness: " + (WarSchonDa ? "war schon installiert in " : "installiert in ") + Ordner + ".";
                return "Harness: nicht installiert. " + (Grund.Length > 0 ? Grund : "Der Installer hat den Harness nicht geladen. Starte den Installer noch einmal.");
            }
        }

        /// <summary>Der Satz zum anderen Ordner (ohne Befehl): wohin der Harness gekommen ist und dass fremde Dateien unberührt blieben; leer, wenn der gewählte Ordner genommen wurde.</summary>
        public string SatzAndererOrdner
        {
            get
            {
                if (GewaehlterOrdner.Length == 0) return "";
                return Belegt ? "Im gewählten Ordner " + GewaehlterOrdner + " lagen fremde Dateien. Der Harness liegt darum in " + Ordner + "; die Dateien im gewählten Ordner blieben unberührt."
                    : "Der gewählte Ordner " + GewaehlterOrdner + " war nicht frei; die Dateien darin blieben unberührt.";
            }
        }
    }

    public class RunnerSchritt { public string Id = "", Status = ""; }

    /// <summary>Was der Installer vom Runner weiß (Paket 243, Teil 2, Abschnitt 9 der Vorgaben, nach der Anweisung des Owners „einmal auf Installieren klicken“): entweder ließ sich der Befehl des Harness („runner einrichten“) nicht ausführen (Stufe) oder der Installer hat seine Antwort gelesen.
    /// Vom Harness behält der Installer nur Ids, Zustände und die Ordner der Anmeldungen: nie ihre Texte (sie können Namen und Pfade nennen), nie einen Befehl, nie ein Konto. Die Oberfläche zeigt nie einen Befehl: was der Installer tun muss, tut er selbst.</summary>
    public class RunnerErgebnis
    {
        /// <summary>Der Harness ist nicht installiert (gemessen): der Runner wird nicht vorbereitet.</summary>
        public const string StufeHarnessFehlt = "harness-fehlt";
        /// <summary>Dieser Harness kennt den Bereich runner nicht (ein älterer Stand): ein Satz ohne Befehl.</summary>
        public const string StufeDateiFehlt = "datei-fehlt";
        /// <summary>Der Befehl hat Ergebnis und Schritte geliefert.</summary>
        public const string StufeErgebnis = "ergebnis";
        /// <summary>Der Befehl ist ohne lesbare Antwort zu Ende gegangen (Exitcode steht in ExitCode).</summary>
        public const string StufeKeinJson = "kein-json";
        public const string StufeZeitlimit = "zeitlimit";
        /// <summary>Node.js ließ sich nicht starten.</summary>
        public const string StufeStartFehler = "start-fehler";
        /// <summary>Der Harness hat den Befehl mit einem Satz abgelehnt (Grund), ohne die Schritte zu nennen.</summary>
        public const string StufeAbgelehnt = "abgelehnt";
        /// <summary>Nur bei StufeAbgelehnt: warum, ein Satz ohne Befehl (Ablauf.HarnessGrund).</summary>
        public string Grund = "";

        public string Board = "";
        public string Stufe = "";
        public int ExitCode = -1;
        /// <summary>fertig, offen oder nicht_angemeldet.</summary>
        public string Ergebnis = "";
        public List<RunnerSchritt> Schritte = new List<RunnerSchritt>();
        /// <summary>Die Ids aus `offen` (nur die Ids, nie Befehl oder Text).</summary>
        public List<string> OffenIds = new List<string>();
        /// <summary>Wie die geplante Aufgabe steht (daten.aufgabe): eingeschaltet, ausgeschaltet, keine oder nicht-windows; leer, wenn der Harness es nicht sagt.</summary>
        public string AufgabeHier = "";
        /// <summary>pfade.ghDir und pfade.claudeDir, wenn der Harness sie nennt und sie als Ordner taugen; sonst leer.</summary>
        public string GhDir = "";
        public string ClaudeDir = "";
        /// <summary>pfade.lesetokenDatei: die Datei, aus der der Runner des Harness seinen Zugang zu den Grenzen in Rootwork liest (Paket 259: das Hilfsprogramm legt sie aus der Kopplung an); leer, wenn der Harness sie nicht nennt.</summary>
        public string LesetokenDatei = "";
        /// <summary>Sätze, die der Installer selbst gemessen hat und die der Befehl nicht kennt (zum Beispiel: die geplante Aufgabe ließ sich nicht einschalten); sie stehen im Abschnitt zum Runner.</summary>
        public List<string> Zusatz = new List<string>();

        /// <summary>Nennt der Harness einen Ordner für die Anmeldungen des Agenten oder das Lesetoken außerhalb seines Ordners (vom Installer gemessen, Befund 54.2)? Dann ersetzt RunnerSaetze.SatzOrdnerAusserhalb den Satz „Starte den Installer noch einmal.“</summary>
        public bool OrdnerAusserhalb;

        /// <summary>Fehlt dem Agenten eine Anmeldung, ohne die es nicht weitergeht?</summary>
        public bool NichtAngemeldet { get { return Stufe == StufeErgebnis && Ergebnis == "nicht_angemeldet"; } }

        public string Status(string id)
        {
            foreach (RunnerSchritt s in Schritte) if (s.Id == id) return s.Status;
            return "";
        }

        public bool Offen(string id) { return OffenIds.Contains(id); }

        /// <summary>Ist eine der zwei Anmeldungen des Agenten (GitHub-Konto, Claude-Konto) noch offen?</summary>
        public bool AnmeldungOffen { get { return Stufe == StufeErgebnis && (Status("anmeldung-gh") == "offen" || Status("anmeldung-claude") == "offen"); } }
        /// <summary>Fehlen Werkzeuge des Rechners (python3, jq, pgrep; der Installer ruft selbst die Installation des Harness auf)?</summary>
        public bool WerkzeugeOffen { get { return Stufe == StufeErgebnis && Status("voraussetzungen") == "offen"; } }
        /// <summary>Braucht die Person die Seite „Anmeldungen des Agenten“ (GitHub-Konto, Claude-Konto)? Der Zugang des Agenten zu Rootwork gehört nicht dazu: er verlangt von der Person nichts, die Zusammenfassung nennt den Zustand (Owner 21.11.2026).</summary>
        public bool FirmaSeiteNoetig { get { return AnmeldungOffen; } }

        /// <summary>Fehlt noch etwas, das der Installer selbst nicht herstellen konnte? Dann steht ein Satz mit „Starte den Installer noch einmal.“ da. Nur Zustände zählen (offen, fehler, wartet), nie ein Eintrag des Harness für den Owner.</summary>
        public bool ProblemOffen
        {
            get
            {
                if (Stufe != StufeErgebnis) return true;
                if (ExitCode != 0) return true;
                // der Zugang des Agenten zu Rootwork ist keine Sache der Person (die Zeile dazu nennt den Zustand); „Starte den Installer noch einmal“ würde daran nichts ändern
                foreach (RunnerSchritt s in Schritte) if (s.Id != "lesetoken" && (s.Status == "offen" || s.Status == "fehler" || s.Status == "wartet")) return true;
                return Zusatz.Count > 0;
            }
        }

        static string Zeichenkette(object o) { return o is string ? (string)o : ""; }

        /// <summary>Ein Ordner aus der Ausgabe des Harness, der später als Wert einer Umgebungsvariable dient: ein absoluter Pfad ohne Anführungszeichen, Steuerzeichen und Prozentzeichen.</summary>
        static string Ordner(object o)
        {
            string s = Zeichenkette(o);
            if (s.Length == 0 || s.Length > 260 || s.IndexOf('"') >= 0 || s.IndexOf('%') >= 0) return "";
            foreach (char c in s) if (c < ' ') return "";
            try { return Path.IsPathRooted(s) ? s : ""; } catch (Exception) { return ""; }
        }

        /// <summary>Liest die Antwort von „runner einrichten“. Ids und Zustände werden nur übernommen, wenn sie die feste Form haben.</summary>
        public static RunnerErgebnis Aus(HarnessAntwort a)
        {
            RunnerErgebnis r = new RunnerErgebnis { ExitCode = a.Exitcode };
            Dictionary<string, object> d = a.Daten;
            if (a.NodeFehlt) { r.Stufe = StufeStartFehler; return r; }
            if (a.Zeitlimit) { r.Stufe = StufeZeitlimit; return r; }
            if (a.KenntBefehlNicht) { r.Stufe = StufeDateiFehlt; return r; }
            if (!d.ContainsKey("ergebnis") || !d.ContainsKey("schritte")) { r.Stufe = a.Gelesen && !a.Ok ? StufeAbgelehnt : StufeKeinJson; return r; }
            r.Stufe = StufeErgebnis;
            r.Ergebnis = Zeichenkette(d["ergebnis"]);
            Regex form = new Regex("^[a-z][a-z0-9-]{0,39}$");
            string aufgabe = Zeichenkette(d.ContainsKey("aufgabe") ? d["aufgabe"] : null);
            if (form.IsMatch(aufgabe)) r.AufgabeHier = aufgabe;
            IEnumerable schritte = d["schritte"] as IEnumerable;
            if (schritte != null && !(d["schritte"] is string))
                foreach (object o in schritte)
                {
                    Dictionary<string, object> s = o as Dictionary<string, object>;
                    if (s == null) continue;
                    string id = Zeichenkette(s.ContainsKey("id") ? s["id"] : null), status = Zeichenkette(s.ContainsKey("status") ? s["status"] : null);
                    if (form.IsMatch(id) && form.IsMatch(status)) r.Schritte.Add(new RunnerSchritt { Id = id, Status = status });
                }
            object offen;
            if (d.TryGetValue("offen", out offen) && offen is IEnumerable && !(offen is string))
                foreach (object o in (IEnumerable)offen)
                {
                    Dictionary<string, object> e = o as Dictionary<string, object>;
                    if (e == null) continue;
                    string id = Zeichenkette(e.ContainsKey("id") ? e["id"] : null);
                    if (form.IsMatch(id)) r.OffenIds.Add(id);
                }
            object pfade;
            if (d.TryGetValue("pfade", out pfade) && pfade is Dictionary<string, object>)
            {
                Dictionary<string, object> p = (Dictionary<string, object>)pfade;
                if (p.ContainsKey("ghDir")) r.GhDir = Ordner(p["ghDir"]);
                if (p.ContainsKey("claudeDir")) r.ClaudeDir = Ordner(p["claudeDir"]);
                if (p.ContainsKey("lesetokenDatei")) r.LesetokenDatei = Ordner(p["lesetokenDatei"]);
            }
            return r;
        }
    }

    /// <summary>Die Sätze zum Agentenkonto der Person (Seite „Agentenkonto“ und Zusammenfassung; wortgleich mit dem Mac-Skript): kein Befehl, keine Anleitung zum Selbermachen; was die Person tun soll, nennt den Installer oder das Onboarding-Fenster (Prüfliste K2 und K3 in docs/core/onboarding-weg.md).</summary>
    public static class AgentkontoSaetze
    {
        public static string Ok(string name) { return "Agentenkonto @" + name + ": angemeldet und im Harness als Konto deines Agenten eingetragen."; }
        public static string Offen(string name) { return "Beim Agentenkonto @" + name + " ist noch niemand angemeldet. Ohne diese Anmeldung bearbeitet dein Agent keine Karten eigenständig. Starte den Installer noch einmal und melde das Agentenkonto auf seiner Seite an."; }
        public static string Ungeprueft(string name) { return "Die Anmeldung des Agentenkontos @" + name + " ließ sich nicht prüfen: GitHub hat nicht geantwortet, oder die Anmeldung gilt nicht mehr. Starte den Installer noch einmal; steht das Agentenkonto auf seiner Seite nicht als angemeldet, melde es dort neu an."; }
        public static string Anders(string login, string name) { return "Im Ordner des Agentenkontos ist @" + login + " angemeldet, Rootwork nennt @" + name + ". Starte den Installer noch einmal und melde auf der Seite „Agentenkonto“ @" + name + " an."; }
        public const string OhneName = "Rootwork nennt für dich noch kein Agentenkonto. Das Onboarding-Fenster in Rootwork führt dich dorthin; danach startest du den Installer noch einmal.";
        public static string Fehler(string name) { return "Das Agentenkonto @" + name + " ließ sich im Harness nicht eintragen. Starte den Installer noch einmal; das Protokoll nennt den Grund."; }
        public static string AnderesImBrowser(string login, string name) { return "Im Browser war @" + login + " angemeldet, nicht dein Agentenkonto @" + name + ". Der Installer hat nichts gespeichert. Klicke auf „Neuen Code holen“ und melde dich im Browser als @" + name + " an."; }
    }

    /// <summary>Die Sätze der Zusammenfassung zum Runner (Abschnitt 9, S10 der Vorgaben, wortgleich mit dem Mac-Skript, soweit dort gebaut): vom Harness kommt nie ein Satz. Jeder Satz ist durch den Zustand belegt, der daneben steht; „läuft“ steht nirgends; kein Satz nennt einen Befehl.</summary>
    public static class RunnerSaetze
    {
        /// <summary>Die Einstellungen des Agenten für diesen Rechner (Host-Datei des Runners) stimmen nicht oder ließen sich nicht schreiben; welche Datei, steht im Protokoll des Harness, nie hier (nie ein Text des Befehls).</summary>
        public const string SatzHostDateiFehler = "Die Einstellungen des Agenten für diesen Rechner passen nicht zu Rootwork oder ließen sich nicht schreiben. Die Leitung passt sie in Rootwork an.";
        public const string HarnessZuAlt = "Dieser Harness kann den Agenten noch nicht einrichten. Starte den Installer noch einmal, sobald es einen neueren Stand des Harness gibt.";
        public const string NichtVorbereitet = "Der Agent konnte nicht eingerichtet werden.";
        public const string NochEinmal = "Starte den Installer noch einmal.";
        /// <summary>Befund 54.2: der Harness misst die Anmeldungen des Agenten (oder liest das Lesetoken) außerhalb seines Ordners, der Installer legt dort nichts ab (Owner 24.11.2026: Anmeldungen nur im jeweiligen Harness). Den Ort ändert nur die Leitung in den Einstellungen des Harness.</summary>
        public const string SatzOrdnerAusserhalb = "Dieser Harness legt die Anmeldungen des Agenten außerhalb seines Ordners ab. Dort legt der Installer nichts ab. Die Leitung stellt das in den Einstellungen des Harness um; danach den Installer noch einmal starten.";

        static bool In(string s, params string[] liste) { return Array.IndexOf(liste, s) >= 0; }

        /// <summary>Die Zeile zu einem Schritt der Ausgabe (id, status, und wie die geplante Aufgabe steht); null, wenn die Tabelle keinen Satz dafür hat.</summary>
        public static string Zeile(string id, string status, string hier)
        {
            switch (id)
            {
                case "projekt":
                    if (In(status, "ok", "vorhanden", "neu")) return "Das Projekt liegt auf diesem Rechner.";
                    if (In(status, "wartet", "uebersprungen")) return "Das Projekt ist noch nicht auf diesem Rechner (es fehlt die Anmeldung beim GitHub-Konto des Agenten).";
                    if (status == "fehler") return "Das Projekt konnte nicht geladen werden.";
                    return null;
                case "projekt-programme":
                    if (status == "ok") return "Die Programme des Projekts sind da.";
                    if (In(status, "offen", "fehler")) return "Die Programme des Projekts fehlen.";
                    return null;
                case "board-konfig":
                    if (status == "ok") return "Die Konfiguration des Boards stimmt.";
                    if (In(status, "offen", "fehler")) return "Die Konfiguration des Boards fehlt oder passt nicht.";
                    return null;
                case "voraussetzungen":
                    if (status == "ok") return "Die Werkzeuge dieses Rechners für den Agenten sind da.";
                    if (In(status, "offen", "fehler")) return "Auf diesem Rechner fehlen Werkzeuge für den Agenten.";
                    if (status == "nicht-windows") return "Die Werkzeuge dieses Systems prüft der Installer nicht.";
                    return null;
                case "pruefung":
                    if (status == "ok") return "Die Probeprüfung des Boards ist bestanden.";
                    if (status == "fehler") return "Die Prüfung des Boards ist nicht bestanden.";
                    if (In(status, "wartet", "uebersprungen")) return "Die Prüfung des Boards folgt, sobald das Projekt geladen ist.";
                    return null;
                case "host-datei":
                    if (In(status, "neu", "vorhanden", "ergaenzt")) return "Die Einstellungen des Agenten für diesen Rechner stehen.";
                    // Gegenprüfung 24.11.2026, Befund 54.6: „fehler“ kommt seit E3 nie mehr vom fehlenden Konto (das ergänzt der Harness), sondern von einer Datei, die nicht lesbar, nicht schreibbar, ungültig oder anders als Rootwork ist: der Satz nennt nur, was sicher ist
                    if (status == "fehler") return SatzHostDateiFehler;
                    return null;
                case "aufgabe":
                    // „neu“ legt die Aufgabe immer ausgeschaltet an; bei „vorhanden“ und „repariert“ sagt hier, wie sie steht (leer: der Harness hat es nicht gesagt)
                    if (status == "neu" && hier != "eingeschaltet") return "Die geplante Aufgabe ist angelegt und ausgeschaltet.";
                    if (In(status, "neu", "vorhanden", "repariert")) return "Die geplante Aufgabe ist angelegt" + (hier == "eingeschaltet" ? " und eingeschaltet." : hier == "ausgeschaltet" ? " und ausgeschaltet." : ".");
                    if (status == "wartet") return "Die geplante Aufgabe wird angelegt, sobald das Projekt mit der Konfiguration des Boards da ist.";
                    if (status == "fehler") return "Die geplante Aufgabe ließ sich nicht anlegen.";
                    if (status == "nicht-windows") return "Auf diesem System legt der Installer keine geplante Aufgabe an.";
                    return null;
                case "anmeldung-gh":
                    if (In(status, "angemeldet", "ok")) return "Beim GitHub-Konto des Agenten ist jemand angemeldet.";
                    if (status == "offen") return "Beim GitHub-Konto des Agenten ist noch niemand angemeldet.";
                    return null;
                case "anmeldung-claude":
                    if (In(status, "angemeldet", "ok")) return "Beim Claude-Konto des Agenten ist jemand angemeldet.";
                    if (status == "offen") return "Beim Claude-Konto des Agenten ist noch niemand angemeldet.";
                    return null;
                case "lesetoken":
                    // der Installer verlangt dafür von der Person nichts (kein Token, keine Anmeldung bei Supabase, kein Skript; Owner 21.11.2026 und 08.11.2026: kein Token von Hand); der Satz nennt nur den Zustand
                    if (status == "vorhanden") return "Der Agent kann seine Grenzen aus Rootwork lesen.";
                    if (status == "offen") return "Dem Agenten fehlt noch der Zugang zu Rootwork, um seine Grenzen zu lesen.";
                    return null;
                case "profil":
                    return status == "fehler" ? "Das Profil des Agenten ließ sich im Harness nicht einrichten." : null;
            }
            return null;
        }
    }

    /// <summary>Eine Zeile des Abschnitts zum Runner in der Reihenfolge der Anzeige: Art „kopf“ (die Überschrift) oder „zeile“.</summary>
    public class RunnerEintrag
    {
        public string Art = "";
        public string Text = "";
        public RunnerEintrag(string art, string text) { Art = art; Text = text; }
    }

    /// <summary>Der Stand des Rechners als Firmenrechner (Paket 243, E5): der Modus der Nutzlast, der Bereich, den das Hilfsprogramm nach dem Koppeln meldet („person“ oder „firma“; vom Server, nie vom Modus), ein Halt, wenn beides nicht zusammenpasst (die Person mit einem Firmen-Rechner und umgekehrt), und ob `status` „Firmengerät: bereit“ meldet. Ende und Exitcode eines Firmenrechners hängen am gemessenen Harness und an „bereit“.</summary>
    public class FirmaZustand
    {
        /// <summary>Der Modus der Nutzlast war firma.</summary>
        public bool ModusFirma;
        /// <summary>Der Bereich des Rechners laut Hilfsprogramm: „person“, „firma“; leer = nicht gemessen (die Kopplung fehlt).</summary>
        public string Bereich = "";
        /// <summary>Warum der Installer angehalten hat (ein Satz), sonst leer: der Rechner passt nicht zum Modus, die Verbindung wurde nicht gestartet.</summary>
        public string Halt = "";
        /// <summary>`status` wurde gelesen (der Installer misst „bereit“ selbst, er glaubt keiner Anzeige in Rootwork).</summary>
        public bool Gemessen;
        /// <summary>`status` meldet „Firmengerät: bereit“.</summary>
        public bool Bereit;
        /// <summary>Warum der Rechner nicht bereit ist: ein Satz für die Person (der Grund aus `status`), sonst leer.</summary>
        public string Grund = "";
        /// <summary>Was beim Einrichten schiefging (zum Beispiel eine Einstellung ließ sich nicht speichern), sonst leer.</summary>
        public string EinrichtenFehler = "";
        /// <summary>Ist dieser Lauf der eines Firmenrechners (Modus firma der Nutzlast)? Der Bereich selbst wird gegen den Modus geprüft (Halt), er ändert den Lauf nie.</summary>
        public bool IstFirma { get { return ModusFirma; } }
    }

    /// <summary>Das ehrliche Ende, an EINER Stelle berechnet (Fenster und Prüfmodus benutzen dieselbe Berechnung): „Fertig. Alles ist installiert.“ (Firmenrechner: „Fertig. Dieser Rechner ist als Firmenrechner mit Rootwork verbunden.“) steht nur da, wenn der Harness eingerichtet ist (vom Installer gemessen) und seine Selbstprüfung keinen Fehler nennt, bei einem Firmenrechner „status“ „Firmengerät: bereit“ meldet und jedes angehakte Zusatzwerkzeug als installiert gemeldet ist.
    /// Fehlt der Harness, heißt es „Nicht fertig“, und die erste Zeile sagt warum. Sonst steht „Fertig, aber nicht alles ist installiert:“ und zuerst, was am Harness fehlt, dann bei einem Firmenrechner der Grund aus „status“, dann je Werkzeug Grund und nächster Schritt. Der Exitcode ist 0 nur mit Harness und (beim Firmenrechner) „bereit“. Hat der Installer angehalten, steht nie „Fertig“ da.</summary>
    public class EndeText
    {
        public bool Alles;
        /// <summary>Der Harness ist eingerichtet (vom Installer selbst gemessen).</summary>
        public bool HarnessOk;
        /// <summary>Der Rechner ist so weit, wie sein Modus es verlangt: der Harness belegt, bei einem Firmenrechner dazu „bereit“; dazu die Verbindung (der Prüfmodus endet sonst mit Exitcode 1).</summary>
        public bool Ok;
        /// <summary>Das Ende eines Firmenrechners (Modus firma).</summary>
        public bool Firma;
        /// <summary>Bei einer Person: ist Claude angemeldet (Ablauf.Ende misst es)? Nur dann sagt die Zusammenfassung, Claude Code neu zu starten.</summary>
        public bool ClaudeAngemeldet;
        public string Kopf = "";
        /// <summary>Was fehlt: zuerst der Harness, dann bei einem Firmenrechner der Grund aus `status`, dann die Zusatzwerkzeuge.</summary>
        public List<string> Zeilen = new List<string>();
        /// <summary>Was stimmt oder offen ist (verbunden, Harness im Ordner, „Noch offen: …“, Hinweise zu Zusatzwerkzeugen), in der Reihenfolge der Anzeige.</summary>
        public List<string> Info = new List<string>();
        /// <summary>Der Abschnitt zum Runner (nur im Modus firma mit Block runner; sonst leer), nach den Zeilen zu Harness und „bereit“: die Überschrift und die Zeilen, nie ein Befehl.</summary>
        public List<RunnerEintrag> RunnerFolge = new List<RunnerEintrag>();

        public const string KopfAlles = "Fertig. Alles ist installiert.";
        public const string KopfAllesNeustart = "Fertig. Nach einem Neustart ist alles bereit.";
        public const string KopfTeilweise = "Fertig, aber nicht alles ist installiert:";
        /// <summary>Ohne Harness ist die Einrichtung nie „fertig“, auch wenn die Verbindung zu Rootwork steht (Owner 24.12.2026).</summary>
        public const string KopfOhneHarness = "Nicht fertig: Der Harness ist nicht eingerichtet.";
        /// <summary>So viele Punkte aus der Selbstprüfung des Harness nennt die Zusammenfassung einzeln.</summary>
        const int HarnessPunkte = 6;
        public const string SatzKopplungFehlt = "Die Verbindung zu Rootwork fehlt. Lade den Installer in Rootwork noch einmal.";
        public const string KopfFirmaBereit = "Fertig. Dieser Rechner ist als Firmenrechner mit Rootwork verbunden.";
        public const string KopfHalt = "Der Installer hat angehalten.";
        public const string SatzKopplungFehltFirma = "Die Verbindung zu Rootwork fehlt. Lade den Installer bei Einstellungen › KI › Firmenrechner noch einmal.";
        /// <summary>Wo die Anmeldungen auf einem Firmenrechner liegen (Paket 69, Gegenprüfung 24.11.2026, Befund 54.5): dort meldet der Installer nur den Agenten an, und zwar im Ordner des Harness (Konto agent); eine Anmeldung der Person gibt es auf diesem Weg nicht.
        /// Der Satz ist vom Ablauf belegt (der Installer schreibt Anmeldungen nur nach .accounts im Harness-Ordner) und ersetzt den früheren Satz zur GitHub-Anmeldung der Person (N2, aus der Zeit der globalen Anmeldung mit gh).</summary>
        public const string SatzGitHubBleibt = "Die Anmeldungen des Agenten legt der Installer nur im Ordner dieses Harness ab.";

        public override string ToString() { return Kopf + (Zeilen.Count > 0 ? " " + string.Join(" ", Zeilen.ToArray()) : ""); }

        /// <summary>Alle Zeilen des Endes in der Reihenfolge der Anzeige: der Kopf, was fehlt, dann was stimmt oder offen ist, dann der Abschnitt zum Runner. Das Protokoll und der Prüfmodus geben genau diese Folge aus; sie enthält nie einen Befehl.</summary>
        public List<string> Zeilenfolge()
        {
            List<string> l = new List<string>();
            l.Add(Kopf);
            l.AddRange(Zeilen);
            l.AddRange(Info);
            foreach (RunnerEintrag e in RunnerFolge) l.Add(e.Text);
            return l;
        }

        /// <summary>Sind alle angehakten Zusatzwerkzeuge fertig und meldet die Maschine „alles“? Ohne Haken: ja.</summary>
        public static bool WerkzeugeAlles(List<string> gewaehlt, MaschinenLauf lauf)
        {
            if (gewaehlt == null || gewaehlt.Count == 0) return true;
            if (lauf == null || lauf.Ende == null || lauf.Ende.Ergebnis != "alles") return false;
            foreach (string id in gewaehlt)
            {
                MaschinenSchritt s = lauf.Schritt(id);
                if (s == null || !s.Fertig) return false;
            }
            return true;
        }

        /// <param name="harness">der Stand des Harness (vom Installer selbst gemessen)</param>
        /// <param name="verbindungFehler">warum die Kopplung oder der Start der Verbindung gescheitert ist, sonst leer</param>
        /// <param name="kopplungFehlt">die Kopplung ist gescheitert (dann konnte der Harness nicht geladen werden)</param>
        /// <param name="gewaehlt">Kennungen, die die Person angehakt hat (nur „moeglich“)</param>
        /// <param name="lauf">die Antwort der Maschine auf `installieren`; null, wenn sie nicht gelaufen ist</param>
        /// <param name="namen">Anzeigenamen je Kennung</param>
        /// <param name="werkzeugFehler">warum die Maschine nicht lief oder nicht prüfen konnte, sonst leer</param>
        /// <param name="werkzeugeGefragt">die Zusatzwerkzeuge wurden der Person angeboten (die Seite Werkzeuge war da)</param>
        public static EndeText Berechne(HarnessZustand harness, string verbindungFehler, bool kopplungFehlt, List<string> gewaehlt, MaschinenLauf lauf, Dictionary<string, string> namen, string werkzeugFehler, bool werkzeugeGefragt)
        {
            return Berechne(harness, verbindungFehler, kopplungFehlt, gewaehlt, lauf, namen, werkzeugFehler, werkzeugeGefragt, null);
        }

        /// <param name="firma">der Stand als Firmenrechner (Modus, gemessener Bereich, Halt, „bereit“); null = Person ohne Messung</param>
        public static EndeText Berechne(HarnessZustand harness, string verbindungFehler, bool kopplungFehlt, List<string> gewaehlt, MaschinenLauf lauf, Dictionary<string, string> namen, string werkzeugFehler, bool werkzeugeGefragt, FirmaZustand firma)
        {
            return Berechne(harness, verbindungFehler, kopplungFehlt, gewaehlt, lauf, namen, werkzeugFehler, werkzeugeGefragt, firma, null);
        }

        /// <param name="runner">was der Installer vom Runner weiß (nur im Modus firma mit Block runner); null = kein Block, der Abschnitt entfällt. Kopf und Exitcode hängen nie am Runner (K7, S13).</param>
        public static EndeText Berechne(HarnessZustand harness, string verbindungFehler, bool kopplungFehlt, List<string> gewaehlt, MaschinenLauf lauf, Dictionary<string, string> namen, string werkzeugFehler, bool werkzeugeGefragt, FirmaZustand firma, RunnerErgebnis runner)
        {
            EndeText t = new EndeText();
            Func<string, string> name = delegate (string id) { string n; return namen != null && namen.TryGetValue(id, out n) && n.Length > 0 ? n : id; };
            if (harness == null) harness = new HarnessZustand();
            if (firma == null) firma = new FirmaZustand();
            if (gewaehlt == null) gewaehlt = new List<string>();
            if (verbindungFehler == null) verbindungFehler = "";
            if (werkzeugFehler == null) werkzeugFehler = "";
            t.Firma = firma.IstFirma;
            bool verbunden = verbindungFehler.Length == 0 && !kopplungFehlt;

            // 0. angehalten: der Rechner passt nicht zum Modus (nichts wurde gestartet); das ist nie „Fertig“
            if (firma.Halt.Length > 0)
            {
                t.Kopf = KopfHalt;
                t.Zeilen.Add(firma.Halt);
                t.Info.Add("Die Verbindung wurde nicht gestartet.");
                if (firma.IstFirma) t.Info.Add(SatzGitHubBleibt);
                return t;
            }

            // 1. der Harness steht immer da, auch wenn die Kopplung scheiterte (die erste Zeile des Endes); bei einem Firmenrechner folgt, wenn status nicht „bereit“ meldet, der Grund aus status
            t.HarnessOk = harness.Belegt;
            if (harness.Belegt) { }
            else if (kopplungFehlt) t.Zeilen.Add("Harness: nicht installiert, weil die Verbindung zu Rootwork fehlt. " + (firma.IstFirma ? "Lade den Installer bei Einstellungen › KI › Firmenrechner noch einmal." : "Lade den Installer in Rootwork noch einmal."));
            else t.Zeilen.Add(harness.Zeile);
            if (verbindungFehler.Length > 0 && !kopplungFehlt) t.Zeilen.Add("Verbindung: " + verbindungFehler);
            bool bereitOk = true;
            if (firma.IstFirma && verbunden && !firma.Bereit)
            {
                bereitOk = false;
                string grund = firma.Grund.Length > 0 ? firma.Grund : "Der Rechner meldet nicht, dass er bereit ist.";
                // der Fehler beim Einrichten steht vor dem Grund aus status; sein nächster Schritt rückt ans Ende der Zeile
                string davor = firma.EinrichtenFehler.EndsWith(" " + RunnerSaetze.NochEinmal, StringComparison.Ordinal) ? firma.EinrichtenFehler.Substring(0, firma.EinrichtenFehler.Length - RunnerSaetze.NochEinmal.Length - 1) : firma.EinrichtenFehler;
                if (davor.Length > 0 && grund.IndexOf(davor, StringComparison.Ordinal) < 0) grund = davor + " " + grund;
                // jede Fehlzeile nennt den nächsten Schritt, auch wenn der Grund aus status selbst keinen nennt
                if (grund.IndexOf("Installer", StringComparison.Ordinal) < 0) grund = grund.TrimEnd() + " Starte den Installer noch einmal.";
                t.Zeilen.Add("Firmenrechner: noch nicht bereit. " + grund);
            }
            // ließ sich beim Einrichten eine Einstellung nicht speichern, ist der Rechner auch dann nicht fertig, wenn status „bereit“ meldet (ohne Autostart holt er nach dem nächsten Start keine Aufträge)
            bool eingerichtet = !(firma.IstFirma && verbunden && firma.Bereit && firma.EinrichtenFehler.Length > 0);
            if (!eingerichtet) t.Zeilen.Add("Firmenrechner: " + firma.EinrichtenFehler);
            // ein Harness, den der Installer nicht auf den neuesten Stand bringen konnte, ist nicht „fertig“: die Zeile dazu steht gleich nach der zum Harness (der bisherige Stand läuft weiter)
            bool harnessAktuell = harness.AktualisierungFehler.Length == 0 && harness.OrdnerFehler.Length == 0;
            if (harness.AktualisierungFehler.Length > 0) t.Zeilen.Add("Harness: " + harness.AktualisierungFehler);
            if (harness.OrdnerFehler.Length > 0) t.Zeilen.Add("Harness: " + harness.OrdnerFehler);
            // was der Harness bei seiner Selbstprüfung als Fehler nennt, fehlt noch: der Rechner ist erst danach fertig
            for (int i = 0; i < harness.Offen.Count && i < HarnessPunkte; i++) t.Zeilen.Add("Harness: " + harness.Offen[i]);
            if (harness.Offen.Count > HarnessPunkte) t.Zeilen.Add("Harness: Dazu kommen " + (harness.Offen.Count - HarnessPunkte) + " weitere Punkte; das Protokoll nennt sie.");
            t.Ok = harness.Belegt && verbunden && bereitOk && eingerichtet && harnessAktuell && harness.Offen.Count == 0;

            // 2. die Zusatzwerkzeuge: nur was angehakt war, kann fehlen
            bool werkzeugeOk = true;
            if (gewaehlt.Count > 0)
            {
                if (lauf == null || lauf.Ende == null)
                {
                    string grund = !string.IsNullOrEmpty(werkzeugFehler) ? werkzeugFehler : (lauf != null && lauf.Fehler.Length > 0 ? lauf.Fehler : "Die Installation hat kein Ende gemeldet");
                    t.Zeilen.Add("Nicht installiert: " + grund.TrimEnd('.') + ". Starte den Installer noch einmal.");
                    werkzeugeOk = false;
                }
                else
                {
                    List<string> fehlt = new List<string>();
                    foreach (string id in gewaehlt)
                    {
                        MaschinenSchritt s = lauf.Schritt(id);
                        if (s == null || !s.Fertig) fehlt.Add(id);
                    }
                    werkzeugeOk = fehlt.Count == 0 && lauf.Ende.Ergebnis == "alles";
                    if (!werkzeugeOk)
                    {
                        foreach (string s in lauf.Ende.Saetze) t.Zeilen.Add(s);
                        foreach (string id in fehlt)
                        {
                            MaschinenSchritt s = lauf.Schritt(id);
                            // der Satz der Maschine steht schon in der Liste, wenn er dort vorkommt; sonst ergänzt ihn der Installer (auch für ein Werkzeug, das die Maschine nie gemeldet hat)
                            if (s != null && s.Satz.Length > 0)
                            {
                                bool vorhanden = false;
                                foreach (string z in t.Zeilen) if (z.IndexOf(s.Satz, StringComparison.Ordinal) >= 0) vorhanden = true;
                                if (!vorhanden) t.Zeilen.Add(name(id) + ": " + s.Satz);
                            }
                            else if (s == null) t.Zeilen.Add("Nicht installiert: " + name(id) + " wurde nicht gemeldet. Starte den Installer noch einmal.");
                            else t.Zeilen.Add("Nicht installiert: " + name(id) + ". Starte den Installer noch einmal.");
                        }
                        if (lauf.Ende.Saetze.Count == 0 && fehlt.Count == 0) t.Zeilen.Add("Die Installation meldet nicht alles als fertig. Öffne das Protokoll.");
                    }
                }
            }
            else if (werkzeugFehler.Length > 0)
            {
                // Zusatzwerkzeuge waren vorgesehen, ließen sich aber nicht anbieten: das ist nicht „alles“ (die Person konnte nichts anhaken)
                t.Zeilen.Add("Zusatzwerkzeuge: " + werkzeugFehler);
                werkzeugeOk = false;
            }
            else if (werkzeugeGefragt) t.Info.Add("Du hast keine Zusatzwerkzeuge gewählt.");

            // 3. der Kopfsatz: „Alles“ nur mit belegtem Harness, bestehender Verbindung, bei einem Firmenrechner „bereit“ und allen angehakten Werkzeugen
            t.Alles = t.Ok && werkzeugeOk;
            if (t.Alles) t.Kopf = (lauf != null && lauf.Ende != null && lauf.Ende.Neustart && gewaehlt.Count > 0) ? KopfAllesNeustart : (firma.IstFirma ? KopfFirmaBereit : KopfAlles);
            else t.Kopf = harness.Belegt ? KopfTeilweise : KopfOhneHarness;

            // 4. was neben dem Kopf steht: Verbindung, Harness im Ordner, bei einem Firmenrechner „bereit“, dann was noch offen ist (die Anmeldungen des Agenten bestätigt die Person selbst; das nimmt den Kopf „Fertig“ nie weg)
            List<string> vorn = new List<string>();
            if (verbunden) vorn.Add(firma.IstFirma ? "Dieser Rechner ist mit Rootwork verbunden." : "Dein Rechner ist mit Rootwork verbunden.");
            if (harness.Belegt) vorn.Add(harness.Zeile);
            if (harness.Belegt && harness.NeuereFassung.Length > 0) vorn.Add("Auf diesem Rechner ist schon eine neuere Fassung des Harness eingerichtet (Version " + harness.NeuereFassung + "). Der Installer lässt sie stehen.");
            // der Installer hat selbst einen freien Ordner genommen: ein Satz, wohin der Harness gekommen ist (Owner 16.11.2026: kein Fenster, keine Frage)
            if (harness.SatzAndererOrdner.Length > 0) vorn.Add(harness.SatzAndererOrdner);
            if (firma.IstFirma && verbunden && firma.Bereit) vorn.Add("Firmenrechner: bereit.");
            string alterAgent = harness.AlterAgentSatz(firma.IstFirma, runner != null && firma.IstFirma ? runner.Board : "");
            if (alterAgent.Length > 0) vorn.Add(alterAgent);
            t.Info.InsertRange(0, vorn);
            if (harness.Sicherung.Length > 0) t.Info.Add("Der alte Harness ist abgelöst. Seine Dateien liegen gesichert in " + harness.Sicherung + "; deine Projekte und Anmeldungen blieben am Ort.");
            if (harness.AlterRest.Length > 0) t.Info.Add(harness.AlterRest);
            if (harness.Geprueft && harness.Offen.Count == 0) t.Info.Add("Der Harness hat sich geprüft" + (harness.Hinweise.Count == 0 ? ": Alles ist in Ordnung." : " und keinen Fehler gefunden."));
            for (int i = 0; i < harness.Hinweise.Count && i < HarnessPunkte; i++) t.Info.Add("Hinweis zum Harness: " + harness.Hinweise[i]);
            // der Abschnitt zum Runner (S10): nur Zeilen, die gemessen sind, und höchstens Sätze ohne Befehl
            if (runner != null && firma.IstFirma) BaueRunner(t, runner);
            if (firma.IstFirma) t.Info.Add(SatzGitHubBleibt);
            return t;
        }

        /// <summary>Baut den Abschnitt zum Runner: Überschrift, eine Zeile je Schritt mit einem Satz aus der Tabelle (S10), die Sätze, die der Installer selbst gemessen hat (Zusatz), und, wenn noch etwas fehlt, „Starte den Installer noch einmal.“. Nie ein Befehl, nie ein Satz des Harness.</summary>
        static void BaueRunner(EndeText t, RunnerErgebnis r)
        {
            t.RunnerFolge.Add(new RunnerEintrag("kopf", "Agent für die Software-Karten (Läufe des Firmenagenten)"));
            if (r.Stufe == RunnerErgebnis.StufeHarnessFehlt)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", "Der Agent wird eingerichtet, sobald der Harness installiert ist. " + RunnerSaetze.NochEinmal));
            else if (r.Stufe == RunnerErgebnis.StufeDateiFehlt)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.HarnessZuAlt));
            else if (r.Stufe == RunnerErgebnis.StufeAbgelehnt)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NichtVorbereitet + " " + r.Grund));
            else if (r.Stufe == RunnerErgebnis.StufeZeitlimit)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NichtVorbereitet + " Die Vorbereitung hat zu lange gedauert und wurde abgebrochen. " + RunnerSaetze.NochEinmal));
            else if (r.Stufe == RunnerErgebnis.StufeStartFehler)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NichtVorbereitet + " Node.js lässt sich nicht starten. " + RunnerSaetze.NochEinmal));
            else if (r.Stufe == RunnerErgebnis.StufeKeinJson)
                t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NichtVorbereitet + " Der Harness hat nicht verständlich geantwortet. " + RunnerSaetze.NochEinmal));
            else
            {
                if (r.ExitCode != 0) t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NichtVorbereitet));
                foreach (RunnerSchritt s in r.Schritte)
                {
                    string z = RunnerSaetze.Zeile(s.Id, s.Status, r.AufgabeHier);
                    if (z != null) t.RunnerFolge.Add(new RunnerEintrag("zeile", z));
                }
                foreach (string z in r.Zusatz) t.RunnerFolge.Add(new RunnerEintrag("zeile", z));
                // liegen die Ordner des Harness außerhalb seines Ordners, ändert ein neuer Lauf nichts: der Satz dazu nennt den Weg, „Starte den Installer noch einmal.“ entfällt
                if (r.ProblemOffen && !r.OrdnerAusserhalb) t.RunnerFolge.Add(new RunnerEintrag("zeile", RunnerSaetze.NochEinmal));
            }
        }
    }
}
