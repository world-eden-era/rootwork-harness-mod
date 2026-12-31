// Paket 243: Einstieg des Installers. Ohne Schalter öffnet sich die Oberfläche (Seiten: Willkommen, Ordner, Prüfliste, Grundinstallation, Anmeldungen, Verbinden, Werkzeuge, Installation der Werkzeuge, Zusammenfassung).
// --selbsttest liest und prüft die Nutzlast hinter der .exe und gibt eine Zeile aus (für die Tests, ohne Oberfläche).
// --auto führt dieselben Schritte wie die Oberfläche ohne Fenster aus (für die Probe mit Ersatzwerkzeugen im PATH; Anmeldungen werden dort nur gelesen, nie gestartet): Prüfliste, Grundinstallation, Zugang zum Harness-Repo, Kopplung,
// Harness laden und einrichten, Start der Verbindung, dann (nur mit Harness) die Zusatzwerkzeuge über die Werkzeug-Maschine. Exitcode 1, wenn der Harness fehlt oder die Verbindung gescheitert ist. Im Modus firma der Nutzlast (Firmenrechner) laufen dieselben Schritte; dazu kommt
// die Kopplung mit Halt, wenn der Rechner nicht zum Modus passt, das Einrichten als Firmenrechner nach dem Harness und die Bereitschaft nach dem Start; Exitcode 1, wenn der Harness fehlt oder der Rechner nicht „bereit“ ist. Welche Zusatzwerkzeuge die Person „anhakt“, steht in RW_INSTALLER_WERKZEUGE (Kennungen, mit Komma); installiert wird nur, was die Maschine als „moeglich“ meldet.
// --nutzlast <Datei> liest die Nutzlast aus einer Textdatei statt hinter der .exe (nur für Probe und Tests). Jede andere Angabe ist ein Fehlersatz, nie wird eine still übergangen.
// Prüfung vom 23.11.2026 (Lücken 3, 4, 8, 9, 10): ein zweiter Installer im selben Windows-Konto endet mit Exitcode 4 (Mutex); „Abbrechen“ beendet alle Prozesse des Installers samt Kindprozessen (Ablauf.AllesAbbrechen). Nur im Prüfmodus (--auto) gibt es dazu
// Schalter für die Tests: RW_INSTALLER_HALTEN_MS (hält den Lauf nach dem Mutex fest), RW_INSTALLER_ABBRUCH_BEI_SCHRITT (die Person bricht 1,5 Sekunden nach dem Beginn des Schritts ab), RW_INSTALLER_VOR_ENDE=1 (misst vor dem Ende neu, wie das Fenster bei jedem Besuch der
// Zusammenfassung), RW_INSTALLER_CLAUDE_ZEITLIMIT_SEK, RW_INSTALLER_HARNESS_ZEITLIMIT_SEK, RW_INSTALLER_VERSION_ZEITLIMIT_SEK, RW_INSTALLER_NETZ_ZEITLIMIT_SEK, RW_INSTALLER_START_WARTEN_MS; mit --selbsttest prüft RW_INSTALLER_ORDNER_PRUEFEN einen Ordner.
// Zweiter Durchgang (24.11.2026): ein unerwarteter Fehler in einem Thread oder im Fenster endet über Programm.Absturz (Protokoll, alle Prozesse beenden, Satz, Exitcode 5); nur im Prüfmodus löst RW_INSTALLER_ABSTURZ_BEI_SCHRITT=<Schritt> ihn aus.
// Anmeldungen (Paket 69): im Prüfmodus liest der Installer sie nur, nie startet er eine (ausgenommen die Wünsche aus RW_INSTALLER_FIRMA_ANMELDEN und, bei einer Person, RW_INSTALLER_AGENT_ANMELDEN=1 für das Agentenkonto); die GitHub-Anmeldung läuft über den Gerätecode von GitHub (Ersatzadressen RW_INSTALLER_GITHUB_URL und RW_INSTALLER_GITHUB_API_URL, nur hier).
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

namespace RootworkInstaller
{
    public static class Programm
    {
        /// <summary>Der Satz zu einer Angabe beim Aufruf, die es nicht gibt (nur ein lesbarer Name steht darin).</summary>
        static string AngabeUnbekannt(string angabe)
        {
            return "Der Installer kennt die Angabe " + (Regex.IsMatch(angabe, "^--?[A-Za-z][A-Za-z0-9-]{0,39}\\z") ? "„" + angabe + "“ " : "") + "nicht. Er braucht keine: Öffne ihn mit einem Doppelklick.";
        }

        [STAThread]
        public static int Main(string[] args)
        {
            // eine Fensteranwendung hat keine Konsole: Ausgabe (nur für --selbsttest und --auto) ausdrücklich als UTF-8 auf die Standardkanäle legen
            try
            {
                StreamWriter o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); o.AutoFlush = true; Console.SetOut(o);
                StreamWriter er = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false)); er.AutoFlush = true; Console.SetError(er);
            }
            catch (Exception) { }
            bool selbsttest = Array.IndexOf(args, "--selbsttest") >= 0;
            bool auto = Array.IndexOf(args, "--auto") >= 0;
            // im Bildmodus (RW_INSTALLER_BILDER, nur die Tests und Belegbilder) geht ein Fehler wie bei --auto auf den Fehlerkanal: ein Meldungsfenster spränge sonst vor alles, was die Person gerade offen hat (gemessen 04.12.2026)
            konsole = selbsttest || auto || !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER"));
            // ein unerwarteter Fehler in irgendeinem Thread (Prüfung 24.11.2026, „was, wenn ein Schritt abstürzt?“): der Installer schreibt eine Zeile ins Protokoll, beendet alle seine Prozesse samt Kindern und sagt in einem Satz, was zu tun ist;
            // sonst bliebe ein laufender `git clone` verwaist liegen, und Windows zeigte nur „funktioniert nicht mehr“
            AppDomain.CurrentDomain.UnhandledException += delegate (object quelle, UnhandledExceptionEventArgs e) { Absturz(e.ExceptionObject as Exception); };
            string nutzlastDatei = null, harnessOrdner = null, weg = "";
            // eine Angabe, die es nicht gibt, übergeht der Installer nie still (Fehlerliste 102: die Anleitung im Firmen-Repo nannte --firm)
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--selbsttest" || args[i] == "--auto") continue;
                if (args[i] == "--nutzlast" && i + 1 < args.Length) { nutzlastDatei = args[++i]; continue; }
                if (args[i] == "--harness" && i + 1 < args.Length) { harnessOrdner = args[++i]; continue; }
                if (args[i] == "--weg" && i + 1 < args.Length && Array.IndexOf(Startwahl.Wegnamen, args[i + 1]) >= 0) { weg = args[++i]; continue; }
                return Fehler(konsole, AngabeUnbekannt(args[i]));
            }

            // Liegt diese Datei in einem Harness, läuft eine Kopie aus dem Temp-Ordner weiter: Aktualisieren und Deinstallieren tauschen und löschen den Ordner, und eine laufende Datei ließe das nicht zu.
            string eigene = Assembly.GetExecutingAssembly().Location;
            string umschliessend = HarnessUm(eigene);
            if (umschliessend != null && !selbsttest) return StarteAusTemp(eigene, harnessOrdner ?? umschliessend, args);
            if (harnessOrdner == null) harnessOrdner = umschliessend;

            // ohne Voraussetzungen: zuerst TLS 1.2 für alle Downloads und die Prüfung von Windows-Version und Bauart (ein Satz, Exitcode 3, es wird nichts geladen)
            Rechner.NetzEinrichten();
            if (!selbsttest)
            {
                string os = Rechner.Pruefe(auto);
                if (os != null) { Fehler(konsole, os); return 3; }
            }

            // ein zweiter Installer gleichzeitig (Doppelklick, die Datei zweimal geladen) liefe in dieselben Ordner und Teildateien: er sagt es und endet (Lücke 8 der Prüfung 23.11.2026)
            if (!selbsttest)
            {
                if (!EinzigerInstaller()) return Fehler(konsole, "Der Installer läuft schon. Schau in der Taskleiste nach dem Fenster „Rootwork-Installer“ und schließe es, wenn du neu beginnen willst.", 4);
                // nur im Prüfmodus: den Installer eine Weile festhalten, damit ein Test den zweiten Start belegen kann
                int halten;
                if (auto && int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_HALTEN_MS") ?? "", out halten) && halten > 0) System.Threading.Thread.Sleep(halten);
            }

            Nutzlast nutzlast;
            try
            {
                string text = nutzlastDatei != null ? File.ReadAllText(nutzlastDatei, Encoding.UTF8) : Nutzlast.LiesText(eigene);
                // ohne Angaben von Rootwork: der Harness, in dem diese Datei liegt (oder der genannte), sonst ein neuer unter WORKSPACES
                nutzlast = text != null ? Nutzlast.Parse(text) : Nutzlast.OhneAngaben(harnessOrdner != null ? Path.GetFullPath(harnessOrdner) : StandardOrdner());
            }
            catch (Exception e)
            {
                return Fehler(konsole, e.Message);
            }
            nutzlast.Wunschweg = weg;

            if (selbsttest)
            {
                if (nutzlast.HatGueltigBis) Console.WriteLine("Code gilt bis " + nutzlast.GueltigBis.ToString("yyyy-MM-dd HH:mm") + " UTC (abgelaufen: " + (nutzlast.Abgelaufen(DateTime.UtcNow) ? "ja" : "nein") + ")");
                string[] seiten = InstallerFenster.SeitenTitel(!nutzlast.IstFirma);
                if (nutzlast.OhneRootwork)
                {
                    Console.WriteLine("Ohne Rootwork: Ordner " + nutzlast.Ordner);
                    Console.WriteLine(Startwahl.Zeile(nutzlast));
                    return 0;
                }
                Console.WriteLine("Nutzlast ok: Code " + nutzlast.Code.Substring(0, 4) + "-…, Seite " + nutzlast.Seite + ", Ordner " + nutzlast.Ordner + ", Werkzeuge " + nutzlast.Auswahl.Count + ", Fassung " + nutzlast.Fassung + ", Modus " + nutzlast.Modus + ", Seiten " + seiten.Length + " (" + string.Join(" > ", seiten) + ")");
                // die Prüfung des Ordners (Sätze je Ursache, Schreibtest) ohne Fenster: nur wenn der Prüfmodus einen Ordner nennt
                string ordnerProbe = Environment.GetEnvironmentVariable("RW_INSTALLER_ORDNER_PRUEFEN");
                if (!string.IsNullOrEmpty(ordnerProbe))
                {
                    Console.WriteLine("Ordner: " + (InstallerFenster.OrdnerProblemFuer(ordnerProbe, nutzlast.VorgabeOrdner, true) ?? "ok"));
                    Console.WriteLine("Ordner-Hinweis: " + (Ablauf.OneDriveHinweis(ordnerProbe) ?? "keiner"));
                }
                // privater Harness (Nachtrag 03.12.2026): mit RW_INSTALLER_PRIVAT_PROBE die Namensregel rootwork-harness-… für einen Ordner oder Namen
                string privatProbe = Environment.GetEnvironmentVariable("RW_INSTALLER_PRIVAT_PROBE");
                if (!string.IsNullOrEmpty(privatProbe))
                {
                    Console.WriteLine("Privat-Ordner: " + Ablauf.PrivatOrdner(privatProbe));
                    Console.WriteLine("Privat-Name: " + Ablauf.PrivatNamensteil(privatProbe));
                    nutzlast.Privat = true;
                    Console.WriteLine("Privat-Vorschlag: " + Ablauf.PrivatVorschlag(nutzlast));
                    Console.WriteLine("Privat-Gefunden: " + string.Join(" | ", Ablauf.PrivatGefunden(nutzlast).ToArray()));
                    // Name und Adresse, über die Git bisher lief (der Ordner der Probe gilt als Harness): so füllt die Seite „Google verbinden“ sie im privaten Weg vor
                    string gitName, gitAdresse;
                    Ablauf.GitBisher(privatProbe, "person", out gitName, out gitAdresse);
                    Console.WriteLine("Privat-Git: " + gitName + " | " + gitAdresse);
                    nutzlast.Privat = false;
                }
                // K1: Abteilungen, Person und die Vorauswahl, die daraus entsteht (hier gelten alle Werkzeuge der Auswahl als anwählbar)
                List<string> schluessel = new List<string>();
                foreach (AbteilungEintrag a in nutzlast.Abteilungen) schluessel.Add(a.Key + "=" + a.Name);
                Console.WriteLine("Abteilungen " + nutzlast.Abteilungen.Count + " (" + string.Join(", ", schluessel.ToArray()) + "), Person " + (nutzlast.PersonAbteilungen.Count > 0 ? string.Join(",", nutzlast.PersonAbteilungen.ToArray()) : "-") + ", Agentenkonto " + (nutzlast.AgentKonto.Length > 0 ? nutzlast.AgentKonto : "-"));
                List<string> alleIds = new List<string>();
                foreach (AuswahlEintrag a in nutzlast.Auswahl) { alleIds.Add(a.Id); Console.WriteLine("Werkzeug: " + a.Id + ", vorgabe " + (a.Vorgabe ? "ja" : "nein") + ", abteilungen " + (a.Abteilungen.Count > 0 ? string.Join(",", a.Abteilungen.ToArray()) : "-")); }
                foreach (VorauswahlZeile z in Vorauswahl.Zeilen(nutzlast, alleIds)) Console.WriteLine("Vorauswahl: " + z.Titel + " = " + (z.Ids.Count > 0 ? string.Join(",", z.Ids.ToArray()) : "-"));
                // die Filterleiste der Seite Werkzeuge (Werkzeugauswahl.cs): Bereich je Werkzeug, die vorausgewählten Abteilungen und die Rubriken mit dieser Wahl und mit allen Abteilungen
                foreach (string id in alleIds) Console.WriteLine("Werkzeugbereich: " + id + " = " + Werkzeugbereiche.Von(nutzlast, id));
                List<string> start = Werkzeugfilter.StartAbteilungen(nutzlast);
                Console.WriteLine("Abteilungsfilter: " + (start.Count > 0 ? string.Join(",", start.ToArray()) : "alle"));
                foreach (WerkzeugRubrik r in Werkzeugfilter.Rubriken(nutzlast, alleIds, start, "")) Console.WriteLine("Rubrik (vorausgewählt): " + r.Name + " = " + string.Join(",", r.Ids.ToArray()));
                foreach (WerkzeugRubrik r in Werkzeugfilter.Rubriken(nutzlast, alleIds, new List<string>(), "")) Console.WriteLine("Rubrik (alle): " + r.Name + " = " + string.Join(",", r.Ids.ToArray()));
                // welches private Fenster „GitHub öffnen“ für ein anderes Konto aufmacht (Browserwahl.cs; gelesen wird nur die Zuordnung von https); mit RW_INSTALLER_BROWSER_BEFEHL das Programm aus einer Befehlszeile der Registrierung
                BrowserFenster bf = Browserwahl.PrivatesFenster();
                Console.WriteLine("Privates Fenster: " + (bf.Privat ? bf.FensterName + " von " + bf.Name : "keins, der Standardbrowser"));
                string befehl = Environment.GetEnvironmentVariable("RW_INSTALLER_BROWSER_BEFEHL");
                if (!string.IsNullOrEmpty(befehl)) Console.WriteLine("Browserprogramm: " + (Browserwahl.ProgrammAus(befehl) ?? "-"));
                // wie die Seiten der Anmeldungen in der Seitenleiste ausgehen, je Stand des Zugangs zum Harness bei GitHub (GitHub in Ordnung; Claude in Ordnung oder nicht)
                foreach (string zugang in new string[] { "ja", "nein", "" })
                    Console.WriteLine("Anmeldeseite bei Zugang " + (zugang.Length > 0 ? zugang : "ungemessen") + ": " + InstallerFenster.AnmeldeErgebnis(zugang, true, true) + ", ohne Claude " + InstallerFenster.AnmeldeErgebnis(zugang, true, false));
                // der Hinweis unter der Prüfliste, je nachdem ob Rootwork erreichbar ist; ohne Netzfehler bleibt er leer
                foreach (bool erreichbar in new bool[] { true, false })
                    Console.WriteLine("Netzhinweis bei erreichbarem Rootwork " + (erreichbar ? "ja" : "nein") + ": " + InstallerFenster.NetzHinweis("eine Adresse antwortet nicht", erreichbar));
                Console.WriteLine("Netzhinweis ohne Netzfehler: [" + InstallerFenster.NetzHinweis("", true) + "]");
                // die Startfrage (issue-166): was die erste Seite vorwählt und ob Deinstallieren möglich ist
                Console.WriteLine(Startwahl.Zeile(nutzlast));
                // issue-166, I2: der früher gewählte Ordner dieses Rechners aus Rootwork (Vorschlag der Seite „Ordner“)
                Console.WriteLine("Ordner früher: " + (Startwahl.FruehererOrdner(nutzlast).Length > 0 ? Startwahl.FruehererOrdner(nutzlast) : "keiner"));
                // I7: woher die Git-Identität kommt
                Console.WriteLine("Git-Identität aus Rootwork: Name " + (nutzlast.Name.Length > 0 ? "ja" : "nein") + ", Adresse " + (nutzlast.Adresse.Length > 0 ? "ja" : "nein"));
                return 0;
            }
            // issue-166: das Deinstallieren im Prüfmodus (nur in einem Wegwerf-Ordner im Temp-Ordner; ohne RW_INSTALLER_DEINSTALLIEREN=ja liest es nur)
            if (auto && Environment.GetEnvironmentVariable("RW_INSTALLER_WEG") == "deinstallieren") { int rcd = DeinstallierenProbe(nutzlast); Ablauf.AbbruchAbwarten(); return rcd; }
            // issue-166: die Seite „Google verbinden“ ohne Fenster (nur im Prüfmodus, in einem Wegwerf-Harness)
            if (auto && Environment.GetEnvironmentVariable("RW_INSTALLER_WEG") == "google") { int rcg = GoogleProbe(nutzlast); Ablauf.AbbruchAbwarten(); return rcg; }
            // C23: die Seite „Was schon im Harness liegt“ ohne Fenster (ohne RW_INSTALLER_ZUGAENGE_ENTFERNEN liest sie nur)
            if (auto && Environment.GetEnvironmentVariable("RW_INSTALLER_WEG") == "zugaenge") { int rcz = ZugaengeProbe(nutzlast); Ablauf.AbbruchAbwarten(); return rcz; }
            if (auto) { int rc = Probe(nutzlast); Ablauf.AbbruchAbwarten(); return rc; }
            return Oberflaeche.Starte(nutzlast);
        }

        /// <summary>Wohin ein neuer Harness ohne Angaben von Rootwork kommt.</summary>
        static string StandardOrdner()
        {
            return Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "WORKSPACES", "rootwork-harness");
        }

        /// <summary>Der Harness-Ordner, wenn diese Datei in seinem eigenen Ordner (.rootwork-harness) liegt, sonst null.</summary>
        static string HarnessUm(string datei)
        {
            for (string o = Path.GetDirectoryName(datei); !string.IsNullOrEmpty(o); o = Path.GetDirectoryName(o))
                if (string.Equals(Path.GetFileName(o), Ablauf.HarnessEigenerOrdner, StringComparison.OrdinalIgnoreCase)) return Path.GetDirectoryName(o);
            return null;
        }

        /// <summary>Kopiert diese Datei in einen eigenen Temp-Ordner und startet sie dort für denselben Harness. Ältere Kopien, die nicht mehr laufen, räumt sie weg.</summary>
        static int StarteAusTemp(string eigene, string harness, string[] args)
        {
            try
            {
                foreach (string alt in Directory.GetDirectories(Path.GetTempPath(), "rootwork-installer-lauf-*"))
                    try { File.Delete(Path.Combine(alt, Path.GetFileName(eigene))); Directory.Delete(alt, true); } catch (Exception) { }
                string ziel = Path.Combine(Path.GetTempPath(), "rootwork-installer-lauf-" + Guid.NewGuid().ToString("N").Substring(0, 8));
                Directory.CreateDirectory(ziel);
                string kopie = Path.Combine(ziel, Path.GetFileName(eigene));
                File.Copy(eigene, kopie);
                StringBuilder a = new StringBuilder();
                for (int i = 0; i < args.Length; i++)
                {
                    if (args[i] == "--harness") { i++; continue; }
                    a.Append("\"" + args[i].TrimEnd('\\') + "\" ");
                }
                a.Append("--harness \"" + harness.TrimEnd('\\') + "\"");
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(kopie, a.ToString()) { UseShellExecute = false, WorkingDirectory = ziel });
                return 0;
            }
            catch (Exception e) { return Fehler(konsole, "Der Installer konnte sich nicht in den Temp-Ordner kopieren: " + e.Message); }
        }

        // gesetzt in Main: ohne Fenster (--selbsttest, --auto) geht jede Meldung auf die Fehlerausgabe
        static bool konsole;
        static int abgestuerzt;

        /// <summary>Ein unerwarteter Fehler (eine Ausnahme, die niemand gefangen hat, in einem Thread oder im Fenster): eine Zeile im Protokoll (nur Art und Satz der Ausnahme, geschwärzt), alle Prozesse des Installers samt Kindern beenden, ein Satz an die Person, Exitcode 5.
        /// Schon Installiertes bleibt; der nächste Lauf misst neu, was da ist. Ein zweiter Fehler währenddessen tut nichts mehr.</summary>
        public static void Absturz(Exception e)
        {
            if (System.Threading.Interlocked.Exchange(ref abgestuerzt, 1) == 1) return;
            string protokoll = "";
            try
            {
                Ablauf a = Ablauf.Aktiv;
                if (a != null) { a.Log("Unerwarteter Fehler im Installer (" + (e == null ? "unbekannt" : e.GetType().Name) + "): " + (e == null ? "" : e.Message), false); protokoll = a.LogDatei; }
            }
            catch (Exception) { }
            try { Ablauf.AllesAbbrechen(); } catch (Exception) { }
            try { Fehler(konsole, "Der Installer ist auf einen unerwarteten Fehler gestoßen und beendet sich. Was schon installiert ist, bleibt. Starte den Installer noch einmal: er misst dann neu, was da ist." + (protokoll.Length > 0 ? "\n\nProtokoll: " + protokoll : ""), 5); }
            catch (Exception) { }
            Environment.Exit(5);
        }

        static int Fehler(bool konsole, string text)
        {
            return Fehler(konsole, text, 2);
        }

        static int Fehler(bool konsole, string text, int exitcode)
        {
            if (konsole) { Console.Error.WriteLine("Fehler: " + text); return exitcode; }
            System.Windows.Forms.MessageBox.Show(text, "Rootwork-Installer", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Warning);
            return exitcode;
        }

        // gehalten, bis das Programm endet (der Mutex gehört dem Prozess; endet er, auch durch einen Absturz, gibt Windows ihn frei)
        static System.Threading.Mutex einzigerMutex;

        /// <summary>Gibt es keinen zweiten Installer dieses Windows-Kontos? Der Name des Mutex trägt den Benutzerordner: zwei Installer in verschiedenen Konten stören sich nicht (und die Läufe der Tests, die je einen eigenen Benutzerordner haben, auch nicht).</summary>
        static bool EinzigerInstaller()
        {
            try
            {
                string profil = (Environment.GetEnvironmentVariable("USERPROFILE") ?? "").ToLowerInvariant().TrimEnd('\\', '/');
                string hash;
                using (System.Security.Cryptography.SHA256 sha = System.Security.Cryptography.SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(profil))).Replace("-", "").Substring(0, 16);
                bool neu;
                einzigerMutex = new System.Threading.Mutex(true, "Local\\RootworkInstaller-" + hash, out neu);
                return neu;
            }
            catch (Exception) { return true; }
        }

        static List<string> Komma(string name)
        {
            List<string> r = new List<string>();
            foreach (string t in (Environment.GetEnvironmentVariable(name) ?? "").Split(',')) if (t.Trim().Length > 0) r.Add(t.Trim());
            return r;
        }

        /// <summary>Das Deinstallieren ohne Fenster (--auto mit RW_INSTALLER_WEG=deinstallieren): zeigt, was verschwindet, die Checkliste der Werkzeuge (nie etwas angehakt) und die Projekte. Mit RW_INSTALLER_DEINSTALLIEREN=ja entfernt es wirklich, genau die Werkzeuge aus
        /// RW_INSTALLER_DEINSTALLIEREN_WERKZEUGE und die Projekte aus RW_INSTALLER_DEINSTALLIEREN_PROJEKTE (Kennungen und Namen, mit Komma); im Prüfmodus nur im Temp-Ordner, mit dem Ersatz für winget aus RW_INSTALLER_WINGET.</summary>
        static int DeinstallierenProbe(Nutzlast nutzlast)
        {
            string gefunden = Startwahl.HarnessFinden(nutzlast);
            Console.WriteLine(Startwahl.Zeile(nutzlast));
            if (gefunden.Length == 0) { Console.Error.WriteLine("Fehler: Auf diesem Rechner ist kein Harness gefunden."); return 1; }
            Nutzlast kopie = nutzlast.Kopie();
            kopie.Ordner = gefunden;
            Ablauf ablauf = new Ablauf(kopie);
            ablauf.ProbeEinschalten();
            ablauf.OrdnerFestlegen();
            ablauf.Protokoll = delegate (string zeile) { Console.WriteLine(zeile); };
            // nur für die Prüfung der Wächter: RW_INSTALLER_DEINSTALLIEREN_ORDNER richtet das Entfernen auf einen anderen Ordner (ein Wegwerf-Ordner, der Benutzerordner, ein Elternordner, die Laufwerkswurzel); der Ablauf bleibt der des gefundenen Harness, die Wächter entscheiden
            string probeOrdner = Environment.GetEnvironmentVariable("RW_INSTALLER_DEINSTALLIEREN_ORDNER") ?? "";
            Deinstallation d = new Deinstallation(ablauf, probeOrdner.Length > 0 ? probeOrdner : gefunden, true);
            foreach (string z in d.WasVerschwindet()) Console.WriteLine("[wird-entfernt] " + z);
            foreach (string z in d.WasBleibt()) Console.WriteLine("[bleibt] " + z);
            foreach (WerkzeugZeile w in d.Werkzeuge()) Console.WriteLine("[werkzeug] " + w.Id + " | " + w.Name + " | " + w.HerkunftWort + " | " + (w.Waehlbar ? "wählbar" : "nicht wählbar") + " | angehakt: nein | " + w.Satz);
            foreach (ProjektZeile p in d.Projekte()) Console.WriteLine("[projekt] " + p.Name + " | " + (p.Ungesichert ? "nicht gesichert" : "gesichert") + " | " + p.Satz);
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_DEINSTALLIEREN") != "ja") return 0;
            List<Schritt> schritte = d.Schritte(Komma("RW_INSTALLER_DEINSTALLIEREN_WERKZEUGE"), Komma("RW_INSTALLER_DEINSTALLIEREN_PROJEKTE"));
            foreach (Schritt s in schritte) if (!d.Fuehre(s, delegate { })) break;
            DeinErgebnis e = d.Ergebnis(schritte);
            Console.WriteLine("[ende] " + e.Kopf);
            foreach (string z in e.Zeilen) Console.WriteLine("[ende-zeile] " + z);
            foreach (string z in e.Info) Console.WriteLine("[ende-info] " + z);
            Console.WriteLine("[protokoll] " + d.ProtokollSichern());
            return e.Alles ? 0 : 1;
        }

        /// <summary>Die Seite „Google verbinden“ und die Git-Identität ohne Fenster (--auto mit RW_INSTALLER_WEG=google), gegen den gefundenen Harness: dieselben Aufrufe wie die Seite. RW_INSTALLER_GOOGLE_ADRESSEN: Adressen, die die Person anmeldet (Komma); RW_INSTALLER_GOOGLE_DATEI=1: die Person lädt die Zugangsdatei herunter;
        /// RW_INSTALLER_GIT_NAME und RW_INSTALLER_GIT_ADRESSE: was die Person für Git eingibt, wenn Rootwork es nicht kennt. Nichts wird gefragt; einen Browser öffnet nur der Harness (in den Tests ein Ersatz).</summary>
        static int GoogleProbe(Nutzlast nutzlast)
        {
            string gefunden = Startwahl.HarnessFinden(nutzlast);
            if (gefunden.Length == 0) { Console.Error.WriteLine("Fehler: Auf diesem Rechner ist kein Harness gefunden."); return 1; }
            Nutzlast kopie = nutzlast.Kopie();
            kopie.Ordner = gefunden;
            Ablauf ablauf = new Ablauf(kopie);
            ablauf.ProbeEinschalten();
            ablauf.OrdnerFestlegen();
            ablauf.ArbeitBeginnt();
            ablauf.Harness.Belegt = true; ablauf.Harness.Ordner = gefunden;
            ablauf.Protokoll = delegate (string zeile) { Console.WriteLine(zeile); };
            ablauf.GoogleGefragt = true;
            if (!ablauf.GoogleMoeglich) { Console.WriteLine("[google] nicht möglich"); foreach (string z in ablauf.GoogleEndeZeilen()) Console.WriteLine("[ende] " + z); return 1; }
            List<string> eigene = new List<string>();
            if (kopie.Adresse.Length > 0) eigene.Add(kopie.Adresse);
            GoogleLage lage = ablauf.GooglePruefen(eigene);
            Console.WriteLine("[google-lage] zugang " + (lage.ZugangDa ? "ja (" + lage.Herkunft + ")" : "nein") + ", konten " + string.Join(",", lage.Konten.ToArray()));
            // die Zeilen der Seite, wörtlich (R18: Herkunft, ein Google-Konto einmal)
            foreach (GoogleKontoZeile z in lage.Zeilen) Console.WriteLine("[google-konto] " + z.Text());
            if (lage.Satz.Length > 0) Console.WriteLine("[google-satz] " + lage.Satz);
            if (!lage.ZugangDa) Console.WriteLine("[google-weg] " + lage.Weg);
            if (!lage.ZugangDa && Environment.GetEnvironmentVariable("RW_INSTALLER_GOOGLE_DATEI") == "1")
            {
                string satz;
                lage.ZugangDa = ablauf.ZugangAusDownloads(out satz);
                Console.WriteLine("[google-datei] " + (lage.ZugangDa ? "geholt" : "nicht geholt") + ": " + satz);
            }
            if (lage.ZugangDa)
                foreach (string a in Komma("RW_INSTALLER_GOOGLE_ADRESSEN"))
                {
                    string satz;
                    bool ok = ablauf.GoogleAnmelden(a, out satz);
                    Console.WriteLine("[google-anmeldung] " + (ok ? "verbunden" : "nicht verbunden") + (satz.Length > 0 ? ": " + satz : ""));
                    if (ok) { if (!lage.Konten.Contains(a)) lage.Konten.Add(a); ablauf.GoogleZeilenBilden(lage); ablauf.GoogleKontenZahl = lage.Zeilen.Count; ablauf.GoogleVerbunden = true; ablauf.GoogleBinden(); }
                }
            // „Entfernen“ an einem Konto der Seite „Google verbinden“ (ohne Rückfrage, die stellt nur die Oberfläche): steht die Adresse in einer Zeile, geht das Google-Konto mit allen Adressen dieser Zeile
            foreach (string genannt in Komma("RW_INSTALLER_GOOGLE_ENTFERNEN"))
            {
                GoogleKontoZeile zeile = lage.Zeilen.Find(z => z.Adressen.Exists(x => string.Equals(x, genannt, StringComparison.OrdinalIgnoreCase)));
                List<string> adressen = zeile != null ? new List<string>(zeile.Adressen) : new List<string> { genannt };
                List<string> andere = new List<string>();
                foreach (GoogleKontoZeile z in lage.Zeilen) if (z != zeile) andere.AddRange(z.Adressen);
                bool alle = true;
                foreach (string a in adressen)
                {
                    string satz;
                    bool ok = ablauf.GoogleEntfernen(a, out satz, andere);
                    if (ok) lage.Konten.RemoveAll(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase)); else alle = false;
                    Console.WriteLine("[google-entfernt] " + a + ": " + (ok ? "entfernt" : "nicht entfernt: " + satz));
                }
                if (zeile != null && alle) lage.Zeilen.Remove(zeile);
                ablauf.GoogleKontenZahl = lage.Zeilen.Count; ablauf.GoogleVerbunden = lage.Konten.Count > 0;
            }
            string name = Environment.GetEnvironmentVariable("RW_INSTALLER_GIT_NAME") ?? kopie.Name;
            string gitAdresse = Environment.GetEnvironmentVariable("RW_INSTALLER_GIT_ADRESSE") ?? kopie.Adresse;
            string gitSatz;
            bool gitOk = ablauf.GitIdentitaetEintragen(name, gitAdresse, out gitSatz);
            Console.WriteLine("[git] " + (gitOk ? "eingetragen" : "nicht eingetragen: " + gitSatz));
            foreach (string z in ablauf.GoogleEndeZeilen()) Console.WriteLine("[ende] " + z);
            return 0;
        }

        /// <summary>Die Seite „Was schon im Harness liegt“ ohne Fenster (--auto mit RW_INSTALLER_WEG=zugaenge), gegen den gefundenen Harness: liest dieselbe Liste wie die Seite, eine Zeile je Zugang (Kennung, Name, Satz, ob er bleibt oder wählbar ist).
        /// Mit RW_INSTALLER_ZUGAENGE_ENTFERNEN (Kennungen, mit Komma) entfernt sie genau diese aus dem Harness-Ordner, ohne Rückfrage (die stellt nur die Oberfläche); sonst ändert sie nichts. RW_INSTALLER_PRIVAT=1: der private Weg.</summary>
        static int ZugaengeProbe(Nutzlast nutzlast)
        {
            string gefunden = Startwahl.HarnessFinden(nutzlast);
            if (gefunden.Length == 0) { Console.Error.WriteLine("Fehler: Auf diesem Rechner ist kein Harness gefunden."); return 1; }
            Nutzlast kopie = nutzlast.Kopie();
            kopie.Ordner = gefunden;
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_PRIVAT") == "1" && !kopie.IstFirma) kopie.Privat = true;
            Ablauf ablauf = new Ablauf(kopie);
            ablauf.ProbeEinschalten();
            ablauf.OrdnerFestlegen();
            List<string> entfernen = Komma("RW_INSTALLER_ZUGAENGE_ENTFERNEN");
            // nur wer entfernt, schreibt ein Protokoll in den Harness; das Lesen ändert nichts
            if (entfernen.Count > 0) ablauf.ArbeitBeginnt();
            ablauf.Harness.Belegt = true; ablauf.Harness.Ordner = gefunden;
            ablauf.Protokoll = delegate (string zeile) { Console.WriteLine(zeile); };
            ablauf.Zugaenge = ablauf.ZugaengeLesen();
            ablauf.ZugaengeGefragt = true;
            if (ablauf.ZugaengeFehler.Length > 0) Console.WriteLine("[zugaenge-fehler] " + ablauf.ZugaengeFehler);
            foreach (Zugang z in ablauf.Zugaenge) Console.WriteLine("[zugang] " + z.Id + " | " + z.Name + " | " + z.Bereich + " | " + (z.Waehlbar ? "wählbar" : "bleibt") + " | " + z.Satz);
            if (entfernen.Count > 0)
            {
                ablauf.ZugaengeEntfernen(entfernen);
                foreach (string id in entfernen) Console.WriteLine("[zugang-entfernt] " + id + ": " + (ablauf.ZugaengeEntfernt.Contains(id) ? "entfernt" : "nicht entfernt"));
            }
            foreach (string z in ablauf.ZugaengeEndeZeilen()) Console.WriteLine("[ende] " + z);
            return ablauf.ZugaengeFehler.Length > 0 ? 1 : 0;
        }

        static int Probe(Nutzlast nutzlast)
        {
            bool reparieren = Environment.GetEnvironmentVariable("RW_INSTALLER_WEG") == "reparieren";
            // wie die Ordnerseite der Oberfläche: eine andere Wahl der Person ersetzt die Vorgabe (VorgabeOrdner bleibt); liegen dort fremde Dateien, nimmt der Installer selbst einen freien Unterordner
            string anderer = Environment.GetEnvironmentVariable("RW_INSTALLER_ORDNER");
            if (!string.IsNullOrEmpty(anderer)) nutzlast.Ordner = anderer;
            // der private Weg (Nachtrag 03.12.2026) ohne Fenster: wie die Wahl „Privater Harness“ auf der ersten Seite
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_PRIVAT") == "1" && !nutzlast.IstFirma) nutzlast.Privat = true;
            Ablauf ablauf = new Ablauf(nutzlast);
            ablauf.ProbeEinschalten();
            ablauf.Reparieren = reparieren;
            // wie die Ordnerseite der Oberfläche: der Ordner steht fest, bevor etwas geprüft oder angemeldet wird (Anmeldungen und Protokoll liegen im Harness-Ordner)
            ablauf.OrdnerFestlegen();
            ablauf.Protokoll = delegate (string zeile) { Console.WriteLine(zeile); };
            List<PruefZeile> pruefung = ablauf.Pruefen();
            foreach (PruefZeile z in pruefung) Console.WriteLine("[pruefung] " + z.Id + ": " + z.Zustand);
            if (ablauf.ClaudeHinweis.Length > 0) Console.WriteLine("[pruefung] hinweis: " + ablauf.ClaudeHinweis);
            if (ablauf.VorOrdnerSatz.Length > 0) Console.WriteLine("[pruefung] hinweis: " + ablauf.VorOrdnerSatz);

            // 1. Grundinstallation: Node.js, Git, GitHub CLI, Claude Code, Verbindung, Werkzeug-Maschine
            bool ok = true;
            foreach (Schritt s in ablauf.Grundschritte(pruefung)) if (!ablauf.Fuehre(s, delegate { })) { ok = false; break; }
            if (!ok) return 1;
            // nur im Prüfmodus (RW_INSTALLER_ORDNER_WECHSEL): die Person geht nach der Grundinstallation „Zurück“ zur Seite „Ordner“ und wählt einen anderen; die Anmeldung und das Protokoll ziehen mit, am alten Platz bleibt nichts liegen, was der Installer angelegt hat
            string wechsel = Environment.GetEnvironmentVariable("RW_INSTALLER_ORDNER_WECHSEL");
            if (!string.IsNullOrEmpty(wechsel)) { nutzlast.Ordner = wechsel; ablauf.OrdnerFestlegen(); Console.WriteLine("[ordner] gewechselt: " + ablauf.Platz); }
            // nur für die Probe der mitgebrachten Werkzeuge: hier enden (keine Anmeldung, keine Kopplung)
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_NUR_WERKZEUGE") == "1") { Console.WriteLine("[werkzeuge] fertig"); return 0; }

            // 2. Anmeldung (gelesen, nie gestartet), danach der Zugang zum Harness-Repo; bei der Person und beim Firmenrechner gleich. Beim Firmenrechner wird auch die Anmeldung bei Claude gelesen und gezeigt (ohne sie ist er nicht bereit, das Ende sagt es).
            Console.WriteLine("[anmeldung] github: " + (ablauf.GitHubAngemeldet() ? "angemeldet" : "nicht angemeldet"));
            if (nutzlast.IstFirma) Console.WriteLine("[anmeldung] claude: " + (ablauf.ClaudeAngemeldet() ? "angemeldet" : "nicht angemeldet"));
            if (!ablauf.GitHubAngemeldet()) return 1;
            // dieselbe Messung wie auf der Seite „Anmeldungen“ des Fensters (zwei Messungen, wenn die erste „nein“ meldet und eine zweite etwas ändern kann)
            ablauf.HarnessZugangMehrfach(2);
            // bei einer Person: ist das eigene Konto aus Rootwork angemeldet? (die Seite „Anmeldungen“ sagt es mit beiden Namen)
            if (!nutzlast.IstFirma && nutzlast.EigenesKonto.Length > 0)
            {
                string fremd = ablauf.EigenesKontoSatz(ablauf.GhKonto());
                Console.WriteLine("[anmeldung] eigenes-konto: " + (fremd.Length == 0 ? "passt (@" + nutzlast.EigenesKonto + ")" : fremd));
            }
            // 2a. das Agentenkonto (nur bei einer Person; die Seite „Agentenkonto“ des Fensters): gelesen; angemeldet wird es im Prüfmodus nur mit RW_INSTALLER_AGENT_ANMELDEN=1 (mit dem Ersatz von GitHub, nur für die Probe)
            if (ablauf.AgentkontoGefragt)
            {
                // wie der Knopf der Seite: angemeldet wird, solange nicht das Konto aus Rootwork im Ordner steht (auch über ein anderes Konto; gespeichert wird nur das richtige)
                if (Environment.GetEnvironmentVariable("RW_INSTALLER_AGENT_ANMELDEN") == "1" && ablauf.AgentkontoName.Length > 0 && !string.Equals(ablauf.AgentkontoAngemeldet(), ablauf.AgentkontoName, StringComparison.OrdinalIgnoreCase))
                    Console.WriteLine("[agentenkonto-anmeldung] " + (ablauf.AgentkontoAnmeldenWarten(120) ? "beendet" : "nicht beendet"));
                string agentLogin = ablauf.AgentkontoAngemeldet();
                Console.WriteLine("[anmeldung] agentenkonto: " + (ablauf.AgentkontoName.Length == 0 ? "Rootwork nennt keines" : agentLogin.Length == 0 ? (ablauf.AgentkontoBelegt() ? "nicht prüfbar" : "nicht angemeldet") : string.Equals(agentLogin, ablauf.AgentkontoName, StringComparison.OrdinalIgnoreCase) ? "angemeldet" : "anderes Konto"));
            }

            // 3. Kopplung, Harness installieren, Startdatei, Start der Verbindung (H2). Scheitert der Harness, steht nur noch die Verbindung, und das Ende heißt „Nicht fertig“; scheitert die Kopplung, endet der Lauf.
            List<Schritt> verbinden = ablauf.Verbindungsschritte();
            foreach (Schritt s in verbinden) if (!ablauf.Fuehre(s, delegate { })) break;
            // nur im Prüfmodus mit RW_INSTALLER_NACHHOLEN=1: der erneute Besuch der Seite „Verbinden“ (Zurück zu „Anmeldungen“, dort anmelden, Weiter), dieselbe Entscheidung wie im Fenster (Ablauf.HarnessNachholenBereit);
            // nur die Schritte mit Fehler laufen noch einmal, die erledigten nie
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_NACHHOLEN") == "1" && ablauf.HarnessNachholenBereit())
                foreach (Schritt s in verbinden)
                {
                    if (s.Zustand == SchrittZustand.Fertig || s.Zustand == SchrittZustand.Hinweis) continue;
                    if (!ablauf.Fuehre(s, delegate { })) break;
                }
            bool verbunden = !ablauf.KopplungFehlt && ablauf.VerbindungFehler.Length == 0;

            // 3a. Runner (Teil 2): die Anmeldungen des Agenten (GitHub-Konto, Claude-Konto) klickt im Fenster die Person auf der Seite „Anmeldungen des Agenten“ an; im Prüfmodus nur, was RW_INSTALLER_FIRMA_ANMELDEN nennt (gh, claude; mit Ersatzprogrammen, nur für die Probe).
            // Nach jeder Anmeldung misst der Installer den Befehl noch einmal. RW_INSTALLER_RUNNER_EINSCHALTEN=0 nimmt den Haken „Agent hier arbeiten lassen“ heraus (vorbelegt ist er an).
            if (ablauf.Runner != null && ablauf.Runner.FirmaSeiteNoetig)
            {
                string gewuenscht = "," + (Environment.GetEnvironmentVariable("RW_INSTALLER_FIRMA_ANMELDEN") ?? "") + ",";
                foreach (string art in new string[] { "gh", "claude" })
                    if (gewuenscht.IndexOf("," + art + ",", StringComparison.Ordinal) >= 0 && ablauf.Runner != null && ablauf.Runner.Status("anmeldung-" + art) == "offen")
                        Console.WriteLine("[firma-anmeldung] " + art + ": " + (ablauf.RunnerNachAnmeldung(art, 120) ? "beendet" : "nicht beendet"));
            }
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_RUNNER_EINSCHALTEN") == "0") ablauf.RunnerEinschaltenGewuenscht = false;

            // 4. Zusatzwerkzeuge: pruefen, dann nur „moeglich“ und angehakt installieren (nicht ohne Verbindung und nicht ohne Harness, wie im Fenster: Oberflaeche.WeiterGeklickt)
            List<string> angehakt = new List<string>();
            string liste = "," + (Environment.GetEnvironmentVariable("RW_INSTALLER_WERKZEUGE") ?? "") + ",";
            foreach (AuswahlEintrag a in nutzlast.Auswahl) if (liste.IndexOf("," + a.Id + ",", StringComparison.Ordinal) >= 0) angehakt.Add(a.Id);
            List<string> gewaehlt = new List<string>();
            MaschinenLauf installiert = null;
            Dictionary<string, string> namen = new Dictionary<string, string>();
            string werkzeugFehler = "";
            bool gefragt = false;
            if (!verbunden) Console.WriteLine("[werkzeuge] nicht ohne Verbindung zu Rootwork");
            else if (!ablauf.Harness.Belegt) Console.WriteLine("[werkzeuge] nicht ohne Harness");
            else if (nutzlast.Auswahl.Count == 0) Console.WriteLine("[werkzeuge] keine Zusatzwerkzeuge zur Auswahl");
            else if (!ablauf.MaschineBereit) { werkzeugFehler = ablauf.MaschineHinweis; Console.WriteLine("[werkzeuge] nicht verfügbar: " + ablauf.MaschineHinweis); }
            else
            {
                MaschinenLauf geprueft = ablauf.WerkzeugePruefen(null);
                List<string> ids = new List<string>();
                foreach (MaschinenWerkzeug w in geprueft.Werkzeuge)
                {
                    namen[w.Id] = w.Anzeigename;
                    // nur ein Werkzeug im Zustand „moeglich“ ist anwählbar, alles andere nie
                    if (w.Moeglich && angehakt.Contains(w.Id)) ids.Add(w.Id);
                }
                if (geprueft.Fehler.Length > 0 && geprueft.Werkzeuge.Count == 0) { werkzeugFehler = geprueft.Fehler; gewaehlt = angehakt; }
                else
                {
                    gefragt = true;
                    gewaehlt = ids;
                    if (ids.Count > 0) installiert = ablauf.WerkzeugeInstallieren(ids, null);
                }
            }

            // 5. das ehrliche Ende, an einer Stelle berechnet (dieselbe Berechnung wie im Fenster): „Fertig. Alles ist installiert.“ nur mit belegtem Harness und allen angehakten Werkzeugen
            // zuletzt schaltet der Installer, wenn der Haken an ist (vorbelegt) und alles erledigt ist, die geplante Aufgabe selbst ein; dazu gehört kein Befehl für die Person
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_VOR_ENDE") == "1") ablauf.VorEnde(); else ablauf.HarnessAbschliessen();
            ablauf.RunnerEinschaltenWennGewuenscht();
            EndeText ende = ablauf.Ende(gewaehlt, installiert, namen, werkzeugFehler, gefragt);
            foreach (string z in ende.Zeilenfolge()) Console.WriteLine("[ende] " + z);
            Console.WriteLine("[protokoll] " + ablauf.LogDatei);
            // Exitcode 1, wenn der Harness fehlt, ein Firmenrechner nicht „bereit“ ist, die Verbindung gescheitert ist oder der Installer angehalten hat; ein Zusatzwerkzeug, das fehlt, steht im Ende, ändert den Exitcode aber nicht
            return ende.Ok && verbunden ? 0 : 1;
        }
    }
}
