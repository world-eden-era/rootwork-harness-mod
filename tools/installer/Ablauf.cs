// Paket 243: der Ablauf des Installers ohne Oberfläche (Prüfliste, Grundinstallation, Kopplung, Zusatzwerkzeuge), damit dieselben Schritte in der Oberfläche und im Prüfmodus laufen (--auto, mit Ersatzquellen und leerem PATH).
// Ohne Voraussetzungen (Owner 14.11.2026: „JEDER muss ohne requirements den insaller benutzen können“): Node.js, Git und die GitHub CLI lädt der Installer selbst von den offiziellen Quellen (Quellen.cs, Werkzeugkasten.cs), Claude Code über den
// offiziellen Weg von Anthropic (native Programmdatei, Prüfsumme aus dem Manifest, dann `claude.exe install`, wie das offizielle install.ps1). Kein winget für diese vier, kein npm, keine Adminrechte. Sonst wird nur Vorhandenes genutzt: pair, config
// und run des Hilfsprogramms.
// Zusatzwerkzeuge (Nacharbeit 15.11.2026): der Installer hat dafür keinen eigenen Weg mehr (kein winget, kein Katalog). Er lädt nach der Grundinstallation die Werkzeug-Maschine (Manifest, Prüfsumme), koppelt und startet die Verbindung, und erst danach
// ruft er die Maschine auf: `pruefen`, dann `installieren` mit den angehakten Werkzeugen. Ein Zusatzwerkzeug hält die Grundinstallation, die Kopplung und den Harness nie auf; das Ende nennt ehrlich, was fehlt.
// Harness (Owner 24.12.2026: „NUR NEUER HARNESS“): der Installer lädt das Repo des Plugins rootwork-harness und ruft dessen install.mjs, nach der Kopplung und vor dem Start der Verbindung; das Token läuft nie durch die Aufrufe. Danach spricht er mit dem Harness nur über dessen
// einen Befehl (HarnessBefehl). Scheitert der Harness, beginnt kein Schritt, der ihn braucht (Schritt.BrauchtHarness), und das Ende heißt „Nicht fertig“. „Alles ist installiert“ gibt es nur, wenn der Installer den Harness selbst gemessen hat (EndeText.Berechne, Werkzeugkasten.cs).
// Firmenrechner (Owner 16.11.2026: „Ja, ein Installer“, design/ein-weg-firmenrechner.md, E4 bis E6 und Fassung 4): der Modus firma der Nutzlast ist dieselbe Installation wie bei der Person (Prüfliste mit GitHub CLI, GitHub-Anmeldung mit Zugangsprüfung, Harness im Ordner aus der Nutzlast,
// Zusatzwerkzeuge). Dazu kommt: der Installer koppelt nicht neu, wenn der Rechner schon als Person gekoppelt ist (Halt, nichts wird gestartet), liest den Bereich des Rechners direkt nach dem Koppeln aus der Konfiguration des Hilfsprogramms (`config`, „scope“; der Server entscheidet, nie der Modus)
// und hält an, wenn er nicht zum Modus passt (auch eine Person mit einem Rechner im Bereich firma: kein Harness unter dem Namen einer Person). Er schaltet ein, was das Hilfsprogramm zum Abholen von Aufträgen verlangt (config --set useClaudeCode=true --yes, autostart=true; von der Ausgabe dieses
// Aufrufs steht nur der Exitcode im Protokoll), startet die Verbindung und liest danach `status` („Firmengerät: bereit“ oder „nicht eingerichtet. <Grund>“). Der Installer sagt nichts zu Konten, Plänen oder Schlüsseln; den Grund nennt allein das Hilfsprogramm.
// Protokoll: jede Zeile des Ablaufs und jeder Befehl (Exitcode, die ersten 400 Zeichen der Ausgabe, Zeit) steht in <Harness>\runtime\installer\installer-<Zeit>.log; bis die Person „Installieren“ wählt, steht sie nur im Speicher (Owner 24.11.2026: außer den Werkzeugen
// liegt alles im Harness-Ordner, nichts mehr unter %USERPROFILE%\RootworkKI außer den Grundwerkzeugen, die der Installer mitbringt, wenn sie fehlen: werkzeuge\ mit Node.js, Git und der GitHub CLI; Verbindung, Startdatei und Werkzeug-Maschine liegen in <Harness>\runtime\verbindung).
// Kopplungscode, Schlüssel, Token und Zugangskopf werden vorher geschwärzt.
// Anmeldungen (Paket 69, Entscheidung E1 und E2): die GitHub-Anmeldung führt der Installer selbst aus (Gerätecode von GitHub, kein Anmelde- oder Umschaltbefehl von gh, der den Windows-Tresor anfasste) und schreibt hosts.yml und config.yml nur in <Harness>\.accounts\<Konto>\gh
// (Person: person, Firmenrechner: agent); Claude meldet `claude auth login` mit CLAUDE_CONFIG_DIR im Ordner des Kontos an (dateibasiert). Jeder Prozess des Installers läuft mit GH_CONFIG_DIR und CLAUDE_CONFIG_DIR dieses Kontos und ohne GH_TOKEN und GITHUB_TOKEN.
// Jeder Befehl läuft über cmd /c mit einer festen Zeichenfolge; Werte aus der Nutzlast sind vorher gegen eine feste Form geprüft. Ausnahme: die Aufrufe des Harness starten node direkt ohne cmd (HarnessAufruf), damit ein Ordner mit Umlaut oder Leerzeichen unverändert ankommt.
// Der Installer fragt nie nach einem Passwort; das Token von GitHub nimmt er nur beim Gerätecode entgegen (oder liest es bei einer Anmeldung von früher aus dem Windows-Tresor) und schreibt es nur nach hosts.yml im Ordner des Kontos im Harness-Ordner, nie ins Protokoll.
// Korrekturen nach Bens Installation (Owner 16.11.2026, Plan design/korrekturen-ben-2026-11-16.md): Claude Code wird gegen die neueste Fassung (…/latest) gemessen („fehlt, wird installiert“, „Version v, neuere Version n: wird aktualisiert“, „aktuell“), ein Befehl an einem bekannten Ort ohne Suchpfad
// wird erkannt und dem Suchpfad hinzugefügt, nach der Einrichtung prüft der Installer die Fassung (D1, D2); die Zugangsprüfung nennt das angemeldete GitHub-Konto (gh api user --jq .login, nie ein Token) und, nur im Fehlerfall, das Agentenkonto (D9); die Programmliste von Windows ist ein zweiter Weg,
// ein schon installiertes Werkzeug zu erkennen (D10, Programmliste in Werkzeugkasten.cs); Gekoppelt hält fest, dass der Ordner nach der Kopplung feststeht (D8).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace RootworkInstaller
{
    public class Werkzeug
    {
        public string Id, Titel, Mindest, Pruefbefehl;
        public Werkzeug(string id, string titel, string mindest, string pruefbefehl)
        {
            Id = id; Titel = titel; Mindest = mindest; Pruefbefehl = pruefbefehl;
        }
    }

    public class LaufErgebnis
    {
        public int Exitcode;
        public string Ausgabe = "";
        public bool Fehlt;
        public bool Ok { get { return Exitcode == 0 && !Fehlt; } }
    }

    public class PruefZeile
    {
        public string Id, Titel, Zustand, Version;
        public bool Vorhanden;
        /// <summary>Das Werkzeug ist da, aber nicht die neueste (oder eine zu alte) Fassung: der Schritt heißt „aktualisieren“, nicht „installieren“.</summary>
        public bool Aktualisieren;
        /// <summary>Nur Claude Code: der Ordner mit dem Befehl, der nicht im Suchpfad steht und ihm hinzugefügt wird (sonst null).</summary>
        public string PfadOrdner;
        public Werkzeug Werk;
    }

    public enum SchrittZustand { Wartet, Laeuft, Fertig, Hinweis, Fehler }

    public class Schritt
    {
        public string Id, Titel, Meldung = "";
        public int Prozent;
        public SchrittZustand Zustand = SchrittZustand.Wartet;
        public Func<string> Aktion;
        /// <summary>Ein Fehler hält den Lauf nicht an (Zusatzwerkzeug): der Schritt zählt als beendet, bleibt aber rot.</summary>
        public bool Weich;
        /// <summary>Der Schritt baut auf dem Harness auf: fehlt der, beginnt er nicht und wartet; wird der Harness nachgeholt, läuft er dann.</summary>
        public bool BrauchtHarness;
    }

    public partial class Ablauf
    {
        /// <summary>Die vier Voraussetzungen mit Mindestversion und Prüfbefehl (die Tabelle des Installers im Harness, lib/einrichtung-voraussetzungen.mjs); die Quellen dazu stehen in Quellen.cs.</summary>
        public static readonly Werkzeug[] Voraussetzungen = new Werkzeug[]
        {
            new Werkzeug("node", "Node.js", "20.9", "node --version"),
            new Werkzeug("git", "Git", "2.31", "git --version"),
            new Werkzeug("gh", "GitHub CLI", "2.40", "gh --version"),
            new Werkzeug("claude", "Claude Code", "2.1", "claude --version"),
        };

        /// <summary>Richtwert für die Größe der Programmdatei von Claude Code (Manifest, 14.11.2026: 372 461 728 Byte); der echte Wert kommt beim Laden aus dem Manifest.</summary>
        public const long ClaudeRichtwert = 372461728L;

        public const string Programm = "rootwork-ai-helper.mjs";
        public const string StartDatei = "KI-Hilfsprogramm-starten.cmd";

        public Nutzlast Plan;
        /// <summary>Anzeige der Ablaufzeilen (im Prüfmodus die Konsole); das Protokoll in der Datei schreibt Log unabhängig davon.</summary>
        public Action<string> Protokoll = delegate { };
        public Werkzeugkasten Kasten;
        /// <summary>Nur im Prüfmodus: Ersatzquellen, Ersatz-Registry-Zweig, Claude nicht einrichten (RW_INSTALLER_OHNE_CLAUDE_INSTALL).</summary>
        public bool Probe;
        /// <summary>Die Protokolldatei dieses Laufs: &lt;Harness&gt;\runtime\installer\installer-&lt;Zeit&gt;.log; leer, solange das Protokoll nur im Speicher steht (vor der Ordnerwahl und bevor die Person „Installieren“ wählt).</summary>
        public string LogDatei { get { return logDatei; } }
        string logDatei = "";
        /// <summary>Der Dateiname des Protokolls dieses Laufs (die Zeit des Starts).</summary>
        readonly string logName;
        /// <summary>Die Zeilen des Protokolls, solange es keine Datei im Harness-Ordner gibt.</summary>
        readonly StringBuilder logSpeicher = new StringBuilder();
        /// <summary>Der Harness-Ordner steht fest (die Person hat ihn gewählt): ab hier kennt der Installer den Ort für Anmeldungen und Protokolle.</summary>
        string platz = "";
        /// <summary>Der erste Schritt, der etwas ändert, hat begonnen: erst ab hier legt der Installer etwas im Harness-Ordner an (Protokoll, Anmeldungen).</summary>
        bool schreibenErlaubt;
        /// <summary>Die Werkzeug-Maschine ist geladen und gegen das Manifest geprüft (sonst bleibt die Auswahl der Zusatzwerkzeuge leer).</summary>
        public bool MaschineBereit;
        /// <summary>Warum die Maschine nicht bereit ist (ein Satz für die Person), sonst leer.</summary>
        public string MaschineHinweis = "";
        /// <summary>Der Stand des Harness, vom Installer selbst gemessen (HarnessGemessen).</summary>
        public readonly HarnessZustand Harness = new HarnessZustand();
        /// <summary>Zugang zum Repo des Harness: leer = nicht geprüft oder nicht erkennbar, ja, nein.</summary>
        public string ZugangStatus = "";
        /// <summary>Warum der Zugang fehlt: ein Satz für die Person.</summary>
        public string ZugangGrund = "";
        /// <summary>Das angemeldete GitHub-Konto (gh api user --jq .login; das Token läuft nie durch den Installer); leer, wenn es sich nicht lesen lässt.</summary>
        public string GitHubKonto = "";
        /// <summary>Was die Person bei fehlendem Zugang als Nächstes tun kann (ein Satz, ohne Namen als Zwang); leer, wenn der Zugang da ist oder nicht geprüft wurde.</summary>
        public string ZugangWeg = "";
        /// <summary>Der Grundcode der letzten Messung (kein_konto, kein_zugriff, netz, unbekannt), leer bei „ja“ oder wenn nicht gemessen: daran erkennt der Ablauf, ob eine zweite Messung etwas ändern kann.</summary>
        string zugangGrundCode = "";
        /// <summary>Wie oft der Zugang in diesem Lauf gemessen wurde (steht im Protokoll: „Messung n“).</summary>
        int zugangMessungen;
        /// <summary>Die Kopplung ist gelungen (der Schritt „koppeln“ ist fertig): ab hier steht der Ordner fest, die Seiten davor sind schreibgeschützt.</summary>
        public bool Gekoppelt;
        /// <summary>Die neueste Version von Claude Code laut downloads.claude.ai (…/latest); leer = nicht gelesen oder nicht lesbar.</summary>
        public string ClaudeNeueste = "";
        /// <summary>Sätze zu Claude Code unter der Prüfliste (Suchpfad, Claude-App bleibt unberührt); leer, wenn es nichts zu sagen gibt.</summary>
        public string ClaudeHinweis = "";
        /// <summary>Der Suchpfad dieses Prozesses, wie er beim Start war (vor allem, was der Installer ergänzt): daran erkennt die Prüfliste einen Befehl, der nicht im Suchpfad steht.</summary>
        readonly string urspruenglicherPfad = Environment.GetEnvironmentVariable("PATH") ?? "";
        /// <summary>Die Kopplung ist gescheitert: der Harness wurde nicht geladen, der Lauf endet ohne Zusatzwerkzeuge.</summary>
        public bool KopplungFehlt;
        /// <summary>Warum die Kopplung oder der Start der Verbindung gescheitert ist (die Meldung des Schritts), sonst leer.</summary>
        public string VerbindungFehler = "";
        /// <summary>Der Stand als Firmenrechner: Modus, gemessener Bereich, Halt, „bereit“ (siehe FirmaZustand).</summary>
        public readonly FirmaZustand Firma = new FirmaZustand();

        public const string SatzSchonPerson = "Dieser Rechner ist als dein Rechner mit Rootwork verbunden. Trenne ihn in Rootwork unter Einstellungen › Meine Verbindungen › Lokale KI und Harness (in der Zeile dieses Rechners auf „Trennen“) und starte diesen Installer noch einmal.";
        public const string SatzKeinFirmenCode = "Dieser Code gehört zu keinem Firmenrechner. Lade den Installer bei Einstellungen › KI › Firmenrechner noch einmal.";
        /// <summary>K3: der Installer der Person hält an, wenn der Rechner als Firmenrechner gekoppelt ist (zum Beispiel nach einem Code der Verwaltung von Hand): kein Harness unter dem Namen einer Person, der Firmenrechner bekommt genau einen Harness, den der Firma.</summary>
        public const string SatzFirmenrechnerPerson = "Dieser Rechner ist als Firmenrechner mit Rootwork verbunden. Sein Installer liegt bei Einstellungen › KI › Firmenrechner.";

        Schritt aktuell;
        Action<Schritt> aenderung;
        readonly object logSperre = new object();

        /// <summary>Der Ablauf dieses Laufs (es gibt genau einen): der Handler für unerwartete Fehler (Programm.Absturz) schreibt die Zeile ins Protokoll und beendet alle Prozesse, bevor der Installer endet.</summary>
        public static Ablauf Aktiv;

        public Ablauf(Nutzlast nutzlast)
        {
            Aktiv = this;
            Plan = nutzlast;
            Firma.ModusFirma = nutzlast != null && nutzlast.IstFirma;
            Kasten = new Werkzeugkasten(Path.Combine(ProgrammOrdner, "werkzeuge"), false);
            Kasten.Meldung = delegate (string z) { Log(z, false); };
            logName = "installer-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".log";
            // eine Angabe, die der Installer nicht benutzt, übergeht er nie still
            if (nutzlast != null && nutzlast.Uebergangen.Count > 0) Log("Diese Angaben in der Datei aus Rootwork benutzt der Installer nicht: " + string.Join(", ", nutzlast.Uebergangen.ToArray()), false);
        }

        // ---- Konten im Harness-Ordner (Paket 69; Owner 24.11.2026: „es darf nie globale Anmeldungen von GitHub oder Versal oder sonst irgendeiner CLI geben. Das darf immer nur in dem jeweiligen Harness sein.“;
        // „schritt 5 muss = schritt 7 sein schritt 5 ist irrelevant“, „weil agent konto doch auch harness laden kann“). Die Anmeldungen liegen in <Harness>\.accounts\<Konto>\gh und \claude: bei der Person im Konto person,
        // auf dem Firmenrechner im Konto agent (dort arbeitet der Agent; die Seite „Anmeldungen des Agenten“ steht an der Stelle der Anmeldungen, vor dem Laden des Harness).
        // Der Ordner des Harness steht fest, sobald die Person ihn gewählt hat (OrdnerFestlegen); angelegt wird dort erst, wenn der erste Schritt etwas ändert (ArbeitBeginnt). Nennt der Harness nach dem Laden einen anderen Ordner
        // im Harness-Ordner (pfade.ghDir und pfade.claudeDir des Runners), übernimmt der Installer die Anmeldung dorthin, wenn dort noch keine liegt. Liegt der Ordner, den der Harness nennt, außerhalb des
        // Harness-Ordners, ignoriert der Installer ihn: er legt keine Anmeldung außerhalb ab.
        // gh: nie ein Anmelde- oder Umschaltbefehl von gh. Er fasst den Windows-Tresor an und überschreibt dort den aktiven Eintrag, auch mit --insecure-storage (Quelltext von gh, gelesen 24.11.2026). Der Installer führt den Gerätecode-Fluss
        // von GitHub selbst aus und schreibt hosts.yml und config.yml. „Angemeldet“ gilt nur mit einem Token in der Host-Zeile von hosts.yml: ohne sie fragt gh den Tresor und antwortete mit der Anmeldung der Person, darum ruft der Installer
        // gh in einem Ordner ohne diese Zeile nie auf.

        /// <summary>Firmenrechner mit Block runner: die Seite „Anmeldungen des Agenten“ steht an der Stelle der Anmeldungen, und der Befehl des Harness nennt die Ordner der Anmeldungen.</summary>
        public bool AgentModus { get { return Plan != null && Plan.IstFirma && Plan.Runner != null; } }

        /// <summary>Der Name des Kontos im Ordner .accounts: auf einem Firmenrechner agent, sonst person.</summary>
        public string KontoName { get { return Plan != null && Plan.IstFirma ? "agent" : "person"; } }

        public const string KontenOrdnerName = ".accounts";
        /// <summary>Die Schlüssel eigener Vorhaben und die eigenen Projekte im Harness-Ordner: beides gehört der Person und bleibt auch beim Deinstallieren.</summary>
        public const string SchluesselOrdnerName = ".secrets", ProjekteOrdnerName = "user-projects";
        public const string LaufzeitOrdnerName = "runtime";

        /// <summary>Variablen der Umgebung der Person, die den Ordner des Kontos überstimmen würden: ein Token (mit GH_TOKEN bricht ein Anmeldebefehl von gh sofort ab, und gh wertete das Token der Umgebung als Konto) und GH_HOST (hat die Person einen anderen Host
        /// als Vorgabe, fragte `gh api user` dort statt bei github.com und das Konto ließe sich nicht lesen; Prüfung 24.11.2026).</summary>
        static readonly string[] GhTokenVariablen = new string[] { "GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GH_HOST" };
        static readonly string[] ClaudeTokenVariablen = new string[] { "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN" };

        /// <summary>Was im Harness-Ordner liegt und Git nie einchecken darf (Zugänge, Projekte, Laufzeitdaten, der Harness selbst), von der Wurzel aus verankert (ein Quelltext-Ordner runtime weiter unten bleibt sichtbar).</summary>
        static readonly string[] AusnahmeZeilen = new string[] { "/.accounts/", "/runtime/", "/.secrets/", "/.rootwork-harness/", "/user-projects/", "/.claude/settings.local.json" };

        /// <summary>Der Platz des Harness nach der Ordnerwahl (leer davor): hier liegen Anmeldungen und Protokoll.</summary>
        public string Platz { get { return platz; } }

        /// <summary>Hat der Installer den Platz selbst angelegt (er war vorher nicht da)? Nur dann räumt er ihn wieder auf, wenn die Person den Ordner ändert.</summary>
        bool platzNeuAngelegt;

        /// <summary>Hat der Installer schon einmal gemeldet, dass der Harness einen Ordner außerhalb seines Ordners nennt?</summary>
        bool ausserhalbGemeldet;

        /// <summary>Hat der Installer schon einmal gemeldet, dass der Harness einen Ordner außerhalb von .accounts nennt?</summary>
        bool kontenOrdnerGemeldet;

        static bool GleicherPfad(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
            try { return string.Equals(Path.GetFullPath(a).TrimEnd('\\', '/'), Path.GetFullPath(b).TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase); }
            catch (Exception) { return string.Equals(a.TrimEnd('\\', '/'), b.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase); }
        }

        /// <summary>Der Ordner, in dem der Installer den Harness sucht und seine Anmeldungen ablegt: der Platz nach der Ordnerwahl, davor der gewählte Ordner.</summary>
        string Wurzel() { return platz.Length > 0 ? platz : GewaehlterOrdner; }

        /// <summary>Liegt der Pfad im Harness-Ordner (oder ist er es)?</summary>
        bool ImHarnessOrdner(string pfad)
        {
            string wurzel = Wurzel();
            if (string.IsNullOrEmpty(pfad) || string.IsNullOrEmpty(wurzel)) return false;
            try
            {
                string w = Path.GetFullPath(wurzel).TrimEnd('\\', '/') + "\\";
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/') + "\\";
                return p.StartsWith(w, StringComparison.OrdinalIgnoreCase);
            }
            catch (Exception) { return false; }
        }

        /// <summary>Liegt der Pfad im Kontenordner .accounts des Harness-Ordners (unter einem Konto)? Nur dort legt der Installer Anmeldungen ab: ein Ordner im Harness, aber außerhalb von .accounts (zum Beispiel der zweite Kontenordner früherer Fassungen) wird nicht benutzt und nie neu angelegt.</summary>
        bool ImKontenOrdner(string pfad)
        {
            string wurzel = Wurzel();
            if (string.IsNullOrEmpty(pfad) || string.IsNullOrEmpty(wurzel)) return false;
            try
            {
                string w = Path.Combine(Path.GetFullPath(wurzel).TrimEnd('\\', '/'), KontenOrdnerName).TrimEnd('\\', '/') + "\\";
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/') + "\\";
                return p.StartsWith(w, StringComparison.OrdinalIgnoreCase) && p.Length > w.Length;
            }
            catch (Exception) { return false; }
        }

        /// <summary>Die Person hat den Ordner gewählt (im Prüfmodus gibt ihn die Nutzlast vor): ab hier kennt der Installer den Platz des Harness, an dem Anmeldungen und Protokoll liegen, und stellt die Umgebung seiner Prozesse auf die Ordner des Kontos.
        /// Angelegt wird dabei nichts (das Protokoll steht bis dahin im Speicher). Wechselt der Platz, nachdem schon etwas dort liegt (die Person ändert den Ordner nach einer Anmeldung), zieht die Anmeldung mit, und der Installer räumt auf, was er selbst am alten Platz angelegt hat.</summary>
        public void OrdnerFestlegen()
        {
            string neu = HarnessPlatz(GewaehlterOrdner);
            if (string.IsNullOrEmpty(neu)) return;
            KontoVorherMerken(neu);
            if (platz.Length > 0 && !GleicherPfad(platz, neu) && schreibenErlaubt) PlatzWechseln(platz, neu);
            platz = neu;
            if (schreibenErlaubt) ProtokollEinrichten();
            UmgebungSetzen();
            // liegt der Ordner in OneDrive, steht es im Protokoll (die Seite „Ordner“ hat es der Person schon gesagt)
            string cloud = OneDriveHinweis(neu);
            if (cloud != null && !cloudGemeldet) { cloudGemeldet = true; Log("Hinweis: " + cloud, false); }
        }

        bool cloudGemeldet;

        /// <summary>Der erste Schritt, der etwas ändert, beginnt (die Person hat „Installieren“ gewählt): ab hier legt der Installer das Protokoll und die Anmeldungen im Harness-Ordner an.</summary>
        public void ArbeitBeginnt()
        {
            if (schreibenErlaubt) return;
            if (platz.Length == 0) OrdnerFestlegen();
            schreibenErlaubt = true;
            ProtokollEinrichten();
            UmgebungSetzen();
        }

        /// <summary>Setzt im Prozess des Installers GH_CONFIG_DIR und CLAUDE_CONFIG_DIR auf die Ordner des Kontos und entfernt die Tokens von GitHub aus der Umgebung: jeder Befehl, den der Installer startet (Zugang, Laden des Harness, Hilfsprogramm, Runner), arbeitet damit im Konto des Harness.</summary>
        public void UmgebungSetzen()
        {
            if (platz.Length == 0) return;
            string gh = KontoOrdner("gh"), claude = KontoOrdner("claude");
            if (schreibenErlaubt) GhOrdnerSichern(gh);
            Environment.SetEnvironmentVariable("GH_CONFIG_DIR", gh);
            Environment.SetEnvironmentVariable("CLAUDE_CONFIG_DIR", claude);
            // Gegenprüfung 24.11.2026, Befunde 54.1 und 56.1: der Zustand des Hilfsprogramms (Kopplung, Einstellungen, Autostart, Agenten-Ordner) gehört dem Harness: jeder Aufruf erbt ROOTWORK_KI_HOME = <Harness>\.accounts\<Konto>\rootwork-ki
            Environment.SetEnvironmentVariable(KiHomeVariable, KiHome);
            foreach (string v in GhTokenVariablen) Environment.SetEnvironmentVariable(v, null);
        }

        /// <summary>Die Umgebungsvariable, die dem Hilfsprogramm den Ordner seines Zustands nennt (rootwork-ai-helper.mjs: KI_HOME_ENV; --home ist dasselbe als Argument).</summary>
        public const string KiHomeVariable = "ROOTWORK_KI_HOME";

        /// <summary>Der Ordner des Zustands des Hilfsprogramms für diesen Harness: &lt;Harness&gt;\.accounts\&lt;Konto&gt;\rootwork-ki (der Aufbau, den das Hilfsprogramm erwartet: aus diesem Ordner leitet es das Konto ab und bindet gh, git und claude daran); leer vor der Ordnerwahl.
        /// Er bleibt im eigenen Konto-Ordner des Installers, auch wenn der Harness die Anmeldungen des Agenten in einem anderen Ordner im Harness-Ordner führt (der Installer gleicht sie zwischen beiden Ordnern ab, AgentAnmeldungUebertragen): Kopplung und Autostart zeigen nie auf einen Ordner, der später wechselt.</summary>
        public string KiHome { get { return EigenerKontoOrdner("rootwork-ki"); } }

        /// <summary>Der eigene Ordner des Installers für gh oder claude: &lt;Harness&gt;\.accounts\&lt;Konto&gt;\&lt;art&gt;; leer vor der Ordnerwahl.</summary>
        public string EigenerKontoOrdner(string art)
        {
            return platz.Length == 0 ? "" : Path.Combine(platz, KontenOrdnerName, KontoName, art);
        }

        /// <summary>Der Ordner, in dem die Anmeldung für gh oder claude gilt: beim Firmenrechner mit Agent der Ordner, den der Harness für den Agenten nennt (pfade.ghDir, pfade.claudeDir), solange er im Harness-Ordner liegt;
        /// sonst der eigene Ordner des Installers (EigenerKontoOrdner).</summary>
        public string KontoOrdner(string art)
        {
            if (AgentModus)
            {
                string dir = HarnessAnmeldeOrdner(art);
                if (dir.Length > 0) return dir;
            }
            return EigenerKontoOrdner(art);
        }

        /// <summary>Der Ordner, den der Harness für die Anmeldung des Agenten bei gh oder claude nennt (pfade.ghDir, pfade.claudeDir). Leer, wenn er keinen nennt oder der genannte Ordner außerhalb des Harness-Ordners liegt (dort legt der Installer nichts ab).</summary>
        string HarnessAnmeldeOrdner(string art)
        {
            string dir = Runner == null ? "" : (art == "gh" ? Runner.GhDir : Runner.ClaudeDir);
            if (dir.Length == 0) return "";
            if (ImKontenOrdner(dir)) return dir;
            if (ImHarnessOrdner(dir))
            {
                if (!kontenOrdnerGemeldet) { kontenOrdnerGemeldet = true; Log("Der Harness nennt einen Ordner für Anmeldungen außerhalb des Ordners .accounts; der Installer legt dort nichts ab und nimmt den Ordner in .accounts", false); }
                return "";
            }
            if (!ausserhalbGemeldet) { ausserhalbGemeldet = true; Log("Der Harness nennt einen Ordner für Anmeldungen außerhalb seines Ordners; der Installer legt dort nichts ab", false); }
            return "";
        }

        /// <summary>Firmenrechner: gleicht die Anmeldung des Agenten zwischen dem eigenen Ordner des Installers und dem Ordner ab, den der Harness nennt, in beide Richtungen (nur dorthin, wo noch keine liegt; nichts wird überschrieben), und stellt die Umgebung auf die Ordner um.
        /// Die Person meldet sich im Ordner an, der gerade gilt: vor dem Runner im eigenen, danach in dem des Harness. Claude Code benutzt danach nur den Ordner des Harness: der Runner ohnehin, die Verbindung über ihre Einstellung firmConfigDir (VerbindungClaudeOrdner),
        /// damit keine zwei Kopien derselben Claude-Anmeldung nebeneinander erneuert werden.</summary>
        public void AgentAnmeldungUebertragen()
        {
            if (platz.Length == 0) return;
            if (AgentModus)
            {
                AnmeldungUebertragen("gh", "hosts.yml");
                AnmeldungUebertragen("claude", ".credentials.json");
            }
            UmgebungSetzen();
        }

        void AnmeldungUebertragen(string art, string merkmal)
        {
            string eigen = EigenerKontoOrdner(art), harness = HarnessAnmeldeOrdner(art);
            if (eigen.Length == 0 || harness.Length == 0 || GleicherPfad(eigen, harness)) return;
            // bei gh gilt nur eine hosts.yml mit Token in der Host-Zeile (GhBelegt), bei Claude die Datei .credentials.json
            bool imEigenen = art == "gh" ? GhBelegt(eigen) : File.Exists(Path.Combine(eigen, merkmal));
            bool imHarness = art == "gh" ? GhBelegt(harness) : File.Exists(Path.Combine(harness, merkmal));
            // liegt sie an beiden Orten oder an keinem, gibt es nichts abzugleichen
            if (imEigenen == imHarness) return;
            string von = imEigenen ? eigen : harness, nach = imEigenen ? harness : eigen;
            bool ok = true;
            try
            {
                OrdnerUebernehmen(von, nach);
                if (art == "gh") GhOrdnerSichern(nach);
                // die Anmeldung bleibt auch am Ort, von dem sie kommt; beide Orte liegen im Harness-Ordner und nie in Git
                ok = art == "gh" ? GhBelegt(nach) : File.Exists(Path.Combine(nach, merkmal));
            }
            catch (Exception) { ok = false; }
            Log("Anmeldung des Agenten (" + art + ") in den Ordner " + (imEigenen ? "des Harness" : "des Hilfsprogramms") + " übernommen -> " + (ok ? "ok" : "fehlgeschlagen"), false);
        }

        static void OrdnerUebernehmen(string von, string nach)
        {
            Directory.CreateDirectory(nach);
            foreach (string f in Directory.GetFiles(von))
            {
                string ziel = Path.Combine(nach, Path.GetFileName(f));
                if (!File.Exists(ziel)) File.Copy(f, ziel);
            }
            foreach (string d in Directory.GetDirectories(von)) OrdnerUebernehmen(d, Path.Combine(nach, Path.GetFileName(d)));
        }

        static void OrdnerLoeschen(string ordner)
        {
            try { if (Directory.Exists(ordner)) Directory.Delete(ordner, true); } catch (Exception) { }
        }

        /// <summary>Löscht einen Ordner nur, wenn er leer ist.</summary>
        static void LeerLoeschen(string ordner)
        {
            try { if (Directory.Exists(ordner) && Directory.GetFileSystemEntries(ordner).Length == 0) Directory.Delete(ordner); } catch (Exception) { }
        }

        /// <summary>Die Person hat den Ordner geändert, nachdem der Installer dort schon etwas angelegt hat: die Anmeldung zieht an den neuen Platz (nur wenn dort noch keine liegt), das Protokoll folgt (ProtokollEinrichten), und der alte Platz wird aufgeräumt, soweit der Installer ihn angelegt hat.</summary>
        void PlatzWechseln(string alt, string neu)
        {
            bool ok = true;
            string wie = KontoWechseln(alt, neu, KontoName, ref ok);
            // bei einer Person zieht auch das Agentenkonto mit (sein Anmeldeordner liegt im selben Harness-Ordner)
            string wieAgent = AgentkontoGefragt && Directory.Exists(Path.Combine(alt, KontenOrdnerName, AgentkontoSlug)) ? KontoWechseln(alt, neu, AgentkontoSlug, ref ok) : null;
            // die Verbindung (Hilfsprogramm und Startdatei) zieht mit an den neuen Platz, nichts wird überschrieben; am alten Platz bleibt sie nur, wenn es ihn schon vor diesem Lauf gab
            string vonVerbindung = Path.Combine(alt, LaufzeitOrdnerName, VerbindungUnterordner);
            if (Directory.Exists(vonVerbindung))
            {
                try { AusnahmenSichern(neu); OrdnerUebernehmen(vonVerbindung, Path.Combine(neu, LaufzeitOrdnerName, VerbindungUnterordner)); if (platzNeuAngelegt || !VerbindungVorherDa(alt)) OrdnerLoeschen(vonVerbindung); }
                catch (Exception) { ok = false; }
            }
            bool alterPlatzNeu = platzNeuAngelegt;
            platz = neu;
            platzNeuAngelegt = false;
            ProtokollEinrichten();
            ListeVonAltemPlatz(alt);
            Log("Der Ordner des Harness wurde geändert (" + alt + " -> " + neu + "); die Anmeldung: " + wie + (wieAgent != null ? "; das Agentenkonto: " + wieAgent : "") + " -> " + (ok ? "ok" : "nicht vollständig"), false);
            LeerAufraeumen(alt, alterPlatzNeu);
        }

        /// <summary>Ein Konto-Ordner (.accounts\&lt;Konto&gt;) zieht an den neuen Platz: nichts wird überschrieben; gehörte er schon vor diesem Lauf zum alten Platz, kommen nur die Anmeldungen von gh und claude mit. Liefert, was geschah.</summary>
        string KontoWechseln(string alt, string neu, string konto, ref bool ok)
        {
            string vonKonto = Path.Combine(alt, KontenOrdnerName, konto), nachKonto = Path.Combine(neu, KontenOrdnerName, konto);
            string wie = "nichts zu übernehmen";
            if (Directory.Exists(vonKonto))
            {
                bool schonDa = GhBelegt(Path.Combine(nachKonto, "gh")) || File.Exists(Path.Combine(nachKonto, "claude", ".credentials.json"));
                if (schonDa) wie = "am neuen Platz liegt schon eine Anmeldung, nichts überschrieben";
                else if (KontoVorherDa(alt, konto))
                {
                    // Gegenprüfung 24.11.2026, Befund 54.3: der Konto-Ordner gehörte schon vor diesem Lauf zum alten Platz (ein bestehender Harness mit eigenen Anmeldungen, zum Beispiel vercel oder gcloud): der Installer kopiert nur die Anmeldungen
                    // von gh und claude, die er braucht, und lässt am alten Platz alles, wie es war (A1, O17: nichts entfernen ohne Auftrag)
                    try { AusnahmenSichern(neu); AnmeldungsDateienMitnehmen(vonKonto, nachKonto); wie = "kopiert (gh/hosts.yml, gh/config.yml, claude/.credentials.json); am alten Platz bleibt der Konto-Ordner unverändert"; }
                    catch (Exception) { ok = false; }
                }
                else
                {
                    // den Konto-Ordner hat der Installer in diesem Lauf selbst angelegt: er zieht ganz mit, am alten Platz bleibt nichts
                    try { AusnahmenSichern(neu); OrdnerUebernehmen(vonKonto, nachKonto); OrdnerLoeschen(vonKonto); wie = "verschoben (der Installer hatte den Konto-Ordner in diesem Lauf angelegt)"; }
                    catch (Exception) { ok = false; }
                }
            }
            return wie;
        }

        /// <summary>Gab es den Konto-Ordner (.accounts\&lt;Konto&gt;) an einem Platz schon, bevor der Installer dort etwas anlegte? Gemerkt beim ersten Festlegen des Platzes in diesem Lauf (KontoVorherMerken).</summary>
        readonly Dictionary<string, bool> kontoVorher = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);

        static string PlatzSchluessel(string p)
        {
            try { return Path.GetFullPath(p).TrimEnd('\\', '/'); } catch (Exception) { return (p ?? "").TrimEnd('\\', '/'); }
        }

        void KontoVorherMerken(string ort)
        {
            // je Konto-Ordner (das Konto des Installers und, bei einer Person, das Agentenkonto)
            foreach (string konto in AgentkontoGefragt ? new string[] { KontoName, AgentkontoSlug } : new string[] { KontoName })
            {
                string k = PlatzSchluessel(ort) + "|" + konto;
                if (!kontoVorher.ContainsKey(k)) kontoVorher[k] = Directory.Exists(Path.Combine(ort, KontenOrdnerName, konto));
            }
            // und die Verbindung: lag sie schon vor diesem Lauf hier, bleibt sie bei einem Ordnerwechsel liegen; sonst zieht sie ganz mit
            string v = PlatzSchluessel(ort) + "|" + LaufzeitOrdnerName + "|" + VerbindungUnterordner;
            if (!kontoVorher.ContainsKey(v)) kontoVorher[v] = Directory.Exists(Path.Combine(ort, LaufzeitOrdnerName, VerbindungUnterordner));
        }

        bool KontoVorherDa(string ort, string konto)
        {
            bool da;
            return kontoVorher.TryGetValue(PlatzSchluessel(ort) + "|" + konto, out da) ? da : true;
        }

        /// <summary>Lag die Verbindung (runtime\verbindung) an diesem Platz schon vor diesem Lauf? Gemerkt mit KontoVorherMerken; ohne Merkzeichen gilt „ja“ (dann bleibt sie, wo sie ist).</summary>
        bool VerbindungVorherDa(string ort)
        {
            bool da;
            return kontoVorher.TryGetValue(PlatzSchluessel(ort) + "|" + LaufzeitOrdnerName + "|" + VerbindungUnterordner, out da) ? da : true;
        }

        /// <summary>Nimmt nur die Anmeldungen von gh und claude (hosts.yml, config.yml, .credentials.json) von einem Konto-Ordner in einen anderen; nichts wird überschrieben, nichts am alten Ort gelöscht.</summary>
        static void AnmeldungsDateienMitnehmen(string vonKonto, string nachKonto)
        {
            foreach (string[] d in new string[][] { new string[] { "gh", "hosts.yml" }, new string[] { "gh", "config.yml" }, new string[] { "claude", ".credentials.json" } })
            {
                string von = Path.Combine(vonKonto, d[0], d[1]), nach = Path.Combine(nachKonto, d[0], d[1]);
                if (!File.Exists(von) || File.Exists(nach)) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(nach));
                File.Copy(von, nach);
            }
        }

        /// <summary>Entfernt, was der Installer in einem Ordner angelegt hat, wenn es leer geblieben ist: Protokollordner, Konto, die Git-Ausnahmen (nur wenn sie nur seine Zeilen enthalten) und, wenn der Installer den Ordner selbst angelegt hat und er jetzt leer ist, den Ordner.</summary>
        void LeerAufraeumen(string ordner, bool ordnerSelbstAngelegt)
        {
            try
            {
                LeerLoeschen(Path.Combine(ordner, LaufzeitOrdnerName, "installer"));
                LeerLoeschen(Path.Combine(ordner, LaufzeitOrdnerName, VerbindungUnterordner));
                LeerLoeschen(Path.Combine(ordner, LaufzeitOrdnerName));
                LeerLoeschen(Path.Combine(ordner, KontenOrdnerName, KontoName, "gh"));
                LeerLoeschen(Path.Combine(ordner, KontenOrdnerName, KontoName, "claude"));
                LeerLoeschen(Path.Combine(ordner, KontenOrdnerName, KontoName));
                if (AgentkontoGefragt) { LeerLoeschen(Path.Combine(ordner, KontenOrdnerName, AgentkontoSlug, "gh")); LeerLoeschen(Path.Combine(ordner, KontenOrdnerName, AgentkontoSlug)); }
                LeerLoeschen(Path.Combine(ordner, KontenOrdnerName));
                string exclude = Path.Combine(ordner, ".git", "info", "exclude");
                if (File.Exists(exclude) && NurAusnahmeZeilen(File.ReadAllText(exclude, Encoding.UTF8)) && Directory.GetFileSystemEntries(Path.Combine(ordner, ".git")).Length == 1 && Directory.GetFileSystemEntries(Path.Combine(ordner, ".git", "info")).Length == 1)
                {
                    File.Delete(exclude);
                    LeerLoeschen(Path.Combine(ordner, ".git", "info"));
                    LeerLoeschen(Path.Combine(ordner, ".git"));
                }
                if (ordnerSelbstAngelegt) LeerLoeschen(ordner);
            }
            catch (Exception) { }
        }

        static bool NurAusnahmeZeilen(string text)
        {
            foreach (string z0 in (text ?? "").Split('\n'))
            {
                string z = z0.Trim();
                if (z.Length == 0 || z.StartsWith("#", StringComparison.Ordinal)) continue;
                if (Array.IndexOf(AusnahmeZeilen, z) < 0) return false;
            }
            return true;
        }

        /// <summary>Trägt die AusnahmeZeilen in .git\info\exclude des Harness-Ordners ein (nur, was dort fehlt; nichts wird entfernt), bevor der Installer dort etwas anlegt und bevor er den Ordner sichert (`git add -A`): ein Token im Ordner
        /// des Kontos käme sonst in den ersten Stand des Harness. `git init` lässt eine vorhandene Datei info\exclude unberührt (gemessen mit Git 2.54). Eine .git-Datei (Arbeitsbaum) fasst der Installer nicht an.</summary>
        void AusnahmenSichern(string ordner)
        {
            try
            {
                if (string.IsNullOrEmpty(ordner)) return;
                string git = Path.Combine(ordner, ".git");
                if (File.Exists(git)) return;
                string info = Path.Combine(git, "info");
                Directory.CreateDirectory(info);
                string datei = Path.Combine(info, "exclude");
                string alt = File.Exists(datei) ? File.ReadAllText(datei, Encoding.UTF8) : "";
                List<string> vorhanden = new List<string>();
                foreach (string z in alt.Split('\n')) vorhanden.Add(z.Trim());
                StringBuilder neu = new StringBuilder(alt);
                bool geaendert = false;
                foreach (string zeile in AusnahmeZeilen)
                {
                    if (vorhanden.Contains(zeile) || vorhanden.Contains(zeile.TrimStart('/'))) continue;
                    if (neu.Length > 0 && neu[neu.Length - 1] != '\n') neu.Append('\n');
                    neu.Append(zeile).Append('\n');
                    geaendert = true;
                }
                if (geaendert) File.WriteAllText(datei, neu.ToString(), new UTF8Encoding(false));
            }
            catch (Exception e) { Log("Die Git-Ausnahmen für den Harness-Ordner ließen sich nicht eintragen: " + e.Message, false); }
        }

        /// <summary>Legt das Protokoll in &lt;Harness&gt;\runtime\installer an und schreibt hinein, was bis dahin nur im Speicher stand; liegt es schon an einem anderen Platz, zieht es mit.</summary>
        void ProtokollEinrichten()
        {
            if (platz.Length == 0 || !schreibenErlaubt) return;
            string datei = Path.Combine(platz, LaufzeitOrdnerName, "installer", logName);
            if (string.Equals(datei, logDatei, StringComparison.OrdinalIgnoreCase)) return;
            try
            {
                if (!Directory.Exists(platz)) platzNeuAngelegt = true;
                AusnahmenSichern(platz);
                Directory.CreateDirectory(Path.GetDirectoryName(datei));
                lock (logSperre)
                {
                    string text = logSpeicher.ToString();
                    string alt = logDatei;
                    if (alt.Length > 0 && File.Exists(alt)) text = File.ReadAllText(alt, Encoding.UTF8) + text;
                    File.WriteAllBytes(datei, new UTF8Encoding(false).GetBytes(text));
                    logSpeicher.Length = 0;
                    logDatei = datei;
                    if (alt.Length > 0 && File.Exists(alt)) { try { File.Delete(alt); } catch (Exception) { } }
                }
            }
            catch (Exception) { /* das Protokoll bleibt im Speicher; ein Fehler beim Schreiben hält nie den Ablauf auf */ }
        }

        /// <summary>Schützt den Windows-Tresor dieses Windows-Kontos: liegt im Ordner von gh eine hosts.yml ohne config.yml, „zieht“ gh beim nächsten Aufruf die alte Anmeldung „um“ und schreibt dabei das zuletzt aktive Token
        /// des Tresors unter dem Kontonamen aus hosts.yml ab (gemessen 24.11.2026: Tresor-Eintrag gh:github.com:coastcoder439 in derselben Sekunde überschrieben wie der Testordner angelegt).
        /// Mit config.yml (version 1) gilt der Ordner als umgezogen und gh fasst den Tresor nicht an. Die Anmeldung des Installers schreibt config.yml selbst; das hier fängt einen Ordner ab, den ein anderes Programm angelegt hat.</summary>
        static void GhOrdnerSichern(string dir)
        {
            try
            {
                if (string.IsNullOrEmpty(dir) || !File.Exists(Path.Combine(dir, "hosts.yml"))) return;
                string konfig = Path.Combine(dir, "config.yml");
                if (!File.Exists(konfig)) File.WriteAllText(konfig, "version: \"1\"\n", new UTF8Encoding(false));
            }
            catch (Exception) { }
        }

        /// <summary>Steht im Ordner von gh ein Token in der Host-Zeile von hosts.yml (github.com, Einzug auf der Ebene des Hosts, nicht erst unter users)? Nur dann gilt dort jemand als angemeldet; der Wert selbst wird nie gelesen oder ausgegeben.</summary>
        public static bool GhBelegt(string dir)
        {
            try
            {
                if (string.IsNullOrEmpty(dir)) return false;
                string datei = Path.Combine(dir, "hosts.yml");
                if (!File.Exists(datei)) return false;
                bool imHost = false;
                foreach (string z0 in File.ReadAllLines(datei, Encoding.UTF8))
                {
                    string z = z0.TrimEnd();
                    if (z.Length == 0 || z.TrimStart().StartsWith("#", StringComparison.Ordinal)) continue;
                    if (!char.IsWhiteSpace(z[0])) { imHost = string.Equals(z, "github.com:", StringComparison.OrdinalIgnoreCase); continue; }
                    if (imHost && Regex.IsMatch(z, "^[ \\t]{1,7}oauth_token:[ \\t]*\\S")) return true;
                }
            }
            catch (Exception) { }
            return false;
        }

        /// <summary>Die Umgebung für gh und claude in einem Prozess des Installers: die Ordner des Kontos, keine Fragen von gh, keine Tokens aus der Umgebung der Person.</summary>
        void KontoUmgebung(ProcessStartInfo psi, bool fuerClaude)
        {
            string gh = KontoOrdner("gh"), claude = KontoOrdner("claude");
            if (gh.Length > 0) { GhOrdnerSichern(gh); psi.EnvironmentVariables["GH_CONFIG_DIR"] = gh; }
            if (claude.Length > 0) psi.EnvironmentVariables["CLAUDE_CONFIG_DIR"] = claude;
            psi.EnvironmentVariables["GH_PROMPT_DISABLED"] = "1";
            if (KiHome.Length > 0) psi.EnvironmentVariables[KiHomeVariable] = KiHome;
            foreach (string v in GhTokenVariablen) psi.EnvironmentVariables.Remove(v);
            if (fuerClaude) foreach (string v in ClaudeTokenVariablen) psi.EnvironmentVariables.Remove(v);
        }

        // ---- Anmeldungen von früher übernehmen (Owner 24.11.2026: „Ich habe keinen Bock, mich da neu anzumelden. Wenn ich jetzt den neuen Harness von uns, den neuen Rootwork Harness installiere, hat sich basically ja an dem System nichts geändert.
        // Deshalb will ich dann die ganzen Sachen, die wir hier jetzt einmal sauber angelegt haben, einfach übertragen.“). War der Agent auf diesem Firmenrechner schon angemeldet (der Harness davor legte die Anmeldung des Agenten unter %LOCALAPPDATA%\RootworkHarness\agentenkonto\<art> ab,
        // oder der Harness nennt selbst einen Ordner außerhalb seines Ordners), holt der Installer keinen neuen Code: er übernimmt die Anmeldung einmal in den Ordner des Kontos im Harness-Ordner, bevor er zum ersten Mal misst, ob dort jemand angemeldet ist. Steht das Token von gh in hosts.yml,
        // kopiert er die Datei; steht dort nur der Name des Kontos (gemessen 24.11.2026 an agentenkonto: das Token liegt im Windows-Tresor), liest er das Token lesend mit `gh auth token --user <Konto>` (GH_CONFIG_DIR des alten Ortes, dessen config.yml version 1 trägt: gh zieht dann nichts um und
        // schreibt nichts in den Tresor) und schreibt es in den Ordner des Kontos; das Token geht nie ins Protokoll und nie auf die Seite. Am alten Ort und im Tresor wird nichts geändert und nichts gelöscht; lehnt gh oder claude die Übernahme ab, nimmt der Installer sie wieder weg, und es bleibt beim Code.
        // Es gibt keine Suche in anderen Ordnern der Firmen (firms\<Firma>): dort lag das Konto der Person bei der Firma, nicht das des Agenten, ein falsches Konto wäre schlimmer als keines. Eine Person hat keinen alten Ort: ihre bisherige Anmeldung liegt im Windows-Tresor, und den Konto-Namen kennt der Installer nicht.
        // Ist im Ordner des Kontos schon jemand angemeldet (auch im gewählten Harness-Ordner von einem früheren Lauf), geschieht nichts. Ein Mal je Anmeldeart und Lauf; „Mit anderem Konto anmelden“ holt sie nie zurück.

        bool altGhVersucht, altClaudeVersucht;

        /// <summary>Ein Satz für die Seite, wenn der Installer eine Anmeldung von früher übernommen hat (sonst leer).</summary>
        public string UebernommenSatz = "";

        /// <summary>Die Orte, an denen früher die Anmeldung des Agenten lag (nur auf einem Firmenrechner mit Agent), in der Reihenfolge der Suche: der Vor-Ordner früherer Läufe, ein Ordner, den der Harness außerhalb seines Ordners nennt, der Ordner aus dem Firmenprofil des alten Harness, dann agentenkonto.</summary>
        List<string> AlteOrte(string art)
        {
            List<string> r = new List<string>();
            if (!AgentModus) return r;
            // der Vor-Ordner früherer Läufe dieses Installers hielt genau die Anmeldung des Agenten (Befund 54.7)
            r.Add(Path.Combine(VorOrdner, art));
            string harnessNennt = Runner == null ? "" : (art == "gh" ? Runner.GhDir : Runner.ClaudeDir);
            if (harnessNennt.Length > 0 && !ImHarnessOrdner(harnessNennt)) r.Add(harnessNennt);
            string alt = AltesFirmenprofil();
            if (alt.Length > 0 && !GleicherPfad(Path.Combine(alt, art), EigenerKontoOrdner(art))) r.Add(Path.Combine(alt, art));
            string lokal = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (string.IsNullOrEmpty(lokal)) lokal = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "AppData", "Local");
            r.Add(Path.Combine(lokal, "RootworkHarness", "agentenkonto", art));
            return r;
        }

        /// <summary>Der Name des GitHub-Kontos aus der Zeile `user:` der Host-Zeile in hosts.yml (nie ein Token); leer, wenn die Datei oder die Zeile fehlt oder der Name nicht taugt.</summary>
        static string GhHostsKonto(string dir)
        {
            try
            {
                string datei = Path.Combine(dir, "hosts.yml");
                if (string.IsNullOrEmpty(dir) || !File.Exists(datei)) return "";
                bool imHost = false;
                foreach (string z0 in File.ReadAllLines(datei, Encoding.UTF8))
                {
                    string z = z0.TrimEnd();
                    if (z.Length == 0 || z.TrimStart().StartsWith("#", StringComparison.Ordinal)) continue;
                    if (!char.IsWhiteSpace(z[0])) { imHost = string.Equals(z, "github.com:", StringComparison.OrdinalIgnoreCase); continue; }
                    Match m = Regex.Match(z, "^[ \\t]{1,7}user:[ \\t]*([A-Za-z0-9][A-Za-z0-9-]{0,38})[ \\t]*$");
                    if (imHost && m.Success) return m.Groups[1].Value;
                }
            }
            catch (Exception) { }
            return "";
        }

        /// <summary>Trägt die config.yml im Ordner von gh die Fassung 1? Nur dann zieht gh bei einem Aufruf nichts um und schreibt nichts in den Windows-Tresor (GhOrdnerSichern).</summary>
        static bool GhKonfigFassung1(string dir)
        {
            try
            {
                string k = Path.Combine(dir, "config.yml");
                return File.Exists(k) && Regex.IsMatch(File.ReadAllText(k, Encoding.UTF8), "(?m)^version:[ \\t]*\"?1\"?[ \\t]*\\r?$");
            }
            catch (Exception) { return false; }
        }

        /// <summary>Liest das Token, das gh für ein Konto im Windows-Tresor hält (`gh auth token --hostname github.com --user &lt;Konto&gt;`, nur lesend, GH_CONFIG_DIR ist der alte Ort); leer, wenn gh keines liefert. Das Token bleibt im Speicher: nie im Protokoll, nie auf der Seite.</summary>
        string GhTokenAusTresor(string altDir, string konto)
        {
            if (!Regex.IsMatch(konto, "^[A-Za-z0-9][A-Za-z0-9-]{0,38}$")) return "";
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c gh auth token --hostname github.com --user " + konto);
            KontoUmgebung(psi, false);
            psi.EnvironmentVariables["GH_CONFIG_DIR"] = altDir;
            LaufErgebnis r = StarteProzess(psi, 30000, null, null);
            string t = r.Exitcode == 0 ? (r.Ausgabe ?? "").Trim() : "";
            return Regex.IsMatch(t, "^[A-Za-z0-9_.~+/=-]{8,512}$") ? t : "";
        }

        /// <summary>Übernimmt einmal die Anmeldung von früher für gh (hosts.yml) oder claude (.credentials.json) in den Ordner des Kontos, wenn dort noch niemand angemeldet ist und der Installer schreiben darf (die Person hat „Installieren“ gewählt).</summary>
        void AlteAnmeldungUebernehmen(string art)
        {
            bool istGh = art == "gh";
            if (istGh ? altGhVersucht : altClaudeVersucht) return;
            if (!schreibenErlaubt || platz.Length == 0) return;
            if (istGh) altGhVersucht = true; else altClaudeVersucht = true;
            string ziel = KontoOrdner(art);
            if (ziel.Length == 0) return;
            string merkmal = istGh ? "hosts.yml" : ".credentials.json";
            if (istGh ? GhBelegt(ziel) : File.Exists(Path.Combine(ziel, merkmal))) return;
            foreach (string alt in AlteOrte(art))
            {
                if (GleicherPfad(alt, ziel)) continue;
                // wie die Anmeldung kommt: als Datei (gh mit Token in hosts.yml, claude mit .credentials.json) oder aus dem Windows-Tresor (gh: nur der Name des Kontos steht in hosts.yml)
                string konto = "";
                bool ausTresor = false;
                if (istGh)
                {
                    if (!GhBelegt(alt))
                    {
                        konto = GhHostsKonto(alt);
                        if (konto.Length == 0 || !GhKonfigFassung1(alt)) continue;
                        ausTresor = true;
                    }
                }
                else if (!File.Exists(Path.Combine(alt, merkmal))) continue;
                bool ok = false, geschrieben = false;
                string grund = "von " + (istGh ? "gh" : "claude") + " nicht angenommen, die Kopie ist entfernt";
                try
                {
                    Directory.CreateDirectory(ziel);
                    if (ausTresor)
                    {
                        string token = GhTokenAusTresor(alt, konto);
                        if (token.Length == 0) grund = "gh lieferte kein Token, nichts übernommen";
                        else { GitHubGeraetecode.AnmeldungSchreiben(ziel, "github.com", konto, token); geschrieben = true; }
                    }
                    else { File.Copy(Path.Combine(alt, merkmal), Path.Combine(ziel, merkmal), true); geschrieben = true; }
                    // gh: config.yml mit version 1 schützt den Windows-Tresor (GhOrdnerSichern); die alte config.yml wird nicht mitgenommen
                    if (istGh && geschrieben) GhOrdnerSichern(ziel);
                    ok = geschrieben && (istGh ? GitHubGemessen() : ClaudeGemessen());
                }
                catch (Exception) { ok = false; }
                if (!ok && geschrieben) { try { File.Delete(Path.Combine(ziel, merkmal)); } catch (Exception) { } }
                Log("Anmeldung von früher (" + art + ") aus " + alt + (ausTresor ? " (das Token las gh aus dem Windows-Tresor, nur lesend)" : "") + " in den Ordner des Harness übernommen -> " + (ok ? "ok" : grund), false);
                if (ok) { UebernommenSatz = "Die Anmeldung von früher ist übernommen. Du musst dich nicht noch einmal anmelden."; return; }
            }
        }

        /// <summary>Ist im Ordner des Kontos jemand bei GitHub angemeldet? Nur mit einem Token in hosts.yml (GhBelegt) und wenn gh es gelten lässt (`gh auth status`, Exitcode 0). Beim ersten Mal übernimmt der Installer vorher eine Anmeldung von früher (AlteAnmeldungUebernehmen).</summary>
        public bool GitHubAngemeldet()
        {
            AlteAnmeldungUebernehmen("gh");
            return GitHubGemessen();
        }

        bool GitHubGemessen()
        {
            if (!GhBelegt(KontoOrdner("gh"))) return false;
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c gh auth status --hostname github.com");
            KontoUmgebung(psi, false);
            return StarteProzess(psi, 30000, null, null).Exitcode == 0;
        }

        /// <summary>Ist im Ordner des Kontos jemand bei Claude angemeldet (`claude auth status`, Exitcode 0; abgemeldet: Exitcode 1, gemessen 24.11.2026)? Ein Ordner, den es noch nicht gibt, gilt als „nein“ ohne Aufruf (`claude auth status` legte ihn an).
        /// Beim ersten Mal übernimmt der Installer vorher eine Anmeldung von früher (AlteAnmeldungUebernehmen).</summary>
        public bool ClaudeAngemeldet()
        {
            AlteAnmeldungUebernehmen("claude");
            return ClaudeGemessen();
        }

        /// <summary>Die Adresse des Kontos, das im Ordner des Kontos bei Claude angemeldet ist (`claude auth status`, Feld email; nie ein Token); leer, wenn niemand angemeldet ist oder sie sich nicht lesen lässt.</summary>
        public string ClaudeAdresse()
        {
            string dir = KontoOrdner("claude");
            if (dir.Length == 0 || !Directory.Exists(dir)) return "";
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c claude auth status");
            KontoUmgebung(psi, true);
            LaufErgebnis r = StarteProzess(psi, 30000, null, null);
            if (r.Exitcode != 0) return "";
            try
            {
                Dictionary<string, object> d = new JavaScriptSerializer().DeserializeObject((r.Ausgabe ?? "").Trim()) as Dictionary<string, object>;
                object email;
                string s = d != null && d.TryGetValue("email", out email) ? (email as string ?? "") : "";
                return Regex.IsMatch(s, "^[^@\\s\"'<>]{1,64}@[A-Za-z0-9.-]{1,190}\\.[A-Za-z]{2,24}$") ? s : "";
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Der Satz zum eigenen GitHub-Konto der Person, wenn ein anderes angemeldet ist als das aus Rootwork (leer, wenn es passt oder Rootwork keines nennt).</summary>
        public string EigenesKontoSatz(string angemeldet)
        {
            string eigen = Plan == null ? "" : Plan.EigenesKonto;
            if (Plan == null || Plan.IstFirma || Plan.OhneVerbindung || eigen.Length == 0 || angemeldet.Length == 0 || string.Equals(angemeldet, eigen, StringComparison.OrdinalIgnoreCase)) return "";
            if (Plan.AgentKonto.Length > 0 && string.Equals(angemeldet, Plan.AgentKonto, StringComparison.OrdinalIgnoreCase))
                return "Angemeldet ist dein Agentenkonto @" + angemeldet + ". Hier gehört dein eigenes Konto @" + eigen + " hin: Klicke auf „Mit anderem Konto anmelden“.";
            return "Angemeldet ist @" + angemeldet + ", Rootwork nennt dein eigenes Konto @" + eigen + ". Klicke auf „Mit anderem Konto anmelden“ und melde dich als @" + eigen + " an.";
        }

        bool ClaudeGemessen()
        {
            string dir = KontoOrdner("claude");
            if (dir.Length == 0 || !Directory.Exists(dir)) return false;
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c claude auth status");
            KontoUmgebung(psi, true);
            return StarteProzess(psi, 30000, null, null).Exitcode == 0;
        }

        /// <summary>Der Name des GitHub-Kontos im Ordner des Kontos (`gh api user --jq .login`; nie ein Token); leer, wenn niemand angemeldet ist oder er sich nicht lesen lässt. Ohne Eintrag in hosts.yml ruft der Installer gh nicht auf.</summary>
        public string GhKonto()
        {
            if (!GhBelegt(KontoOrdner("gh"))) return "";
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c gh api user --jq .login");
            KontoUmgebung(psi, false);
            LaufErgebnis r = StarteProzess(psi, 30000, null, null);
            string login = r.Exitcode == 0 ? (r.Ausgabe ?? "").Trim() : "";
            return Regex.IsMatch(login, "^[A-Za-z0-9-]{1,39}$") ? login : "";
        }


        /// <summary>Die Werkzeug-Maschine dieses Laufs liegt neben der Verbindung im Harness-Ordner (&lt;Harness&gt;\runtime\verbindung): nur der Installer ruft sie auf, sie gehört zu diesem Harness wie die Verbindung (Owner 26.11.2026: „Oder gibt es einen logischen
        /// Grund, warum du ganz alleine nur noch diese Rootwork-Werkzeuge MJS-Datei dort alleine noch liegen lässt? In dem Rootwork-KI-Ordner, der außerhalb des Harness-Ordners liegt.“). Was sie installiert, sind Werkzeuge des Rechners; die liegen, wo jedes Programm liegt.</summary>
        public string MaschineDatei { get { return Path.Combine(VerbindungOrdner, Maschine.Datei); } }

        /// <summary>Schaltet den Prüfmodus ein: Ersatzquellen und Registry-Zweig aus den Umgebungsvariablen RW_INSTALLER_QUELLEN und RW_INSTALLER_REGISTRY.</summary>
        public void ProbeEinschalten()
        {
            Probe = true;
            Netz.PauseMs = 50;
            Kasten = new Werkzeugkasten(Path.Combine(ProgrammOrdner, "werkzeuge"), true);
            Kasten.Meldung = delegate (string z) { Log(z, false); };
        }

        /// <summary>Der Ordner, den die Person gewählt hat (oder die Vorgabe aus Rootwork).</summary>
        public string GewaehlterOrdner { get { return Environment.ExpandEnvironmentVariables(Plan.Ordner); } }

        /// <summary>Liegen im gewählten Ordner fremde Dateien oder kennt der dortige Harness seine Installation nicht, nimmt der Installer selbst einen freien Platz (Owner 16.11.2026: kein Fenster, keine Frage), wie das Mac-Skript (harness_ordner_pruefen): der Name der Installation bleibt (letzter Teil des gewählten Ordners), der Elternordner bekommt einen Zwischenordner: `&lt;Eltern&gt;\Harness\&lt;Name&gt;`, sonst `&lt;Eltern&gt;\Harness-2\&lt;Name&gt;` …
        /// Hier steht der Name des Zwischenordners („Harness“, „Harness-2“ …), sonst leer. So gilt für Rootwork dieselbe Regel wie im Hilfsprogramm (harnessTarget): `harnessFolder` plus Name der Installation.</summary>
        string harnessZwischenordner = "";

        /// <summary>Der Name der Installation: der letzte Teil des gewählten Ordners (Rootwork gibt ihn vor, er bleibt).</summary>
        public string HarnessName { get { return Path.GetFileName(GewaehlterOrdner.TrimEnd('\\', '/')); } }

        /// <summary>Der Elternordner des Harness, so wie ihn das Hilfsprogramm als `harnessFolder` kennen muss: der Elternordner des gewählten Ordners, sonst darin der Zwischenordner.</summary>
        public string HarnessEltern
        {
            get
            {
                string eltern = ElternOrdner(GewaehlterOrdner);
                return harnessZwischenordner.Length == 0 ? eltern : Path.Combine(eltern, harnessZwischenordner);
            }
        }

        /// <summary>Der Ordner des Harness: der gewählte Ordner, sonst `&lt;Eltern&gt;\&lt;Zwischenordner&gt;\&lt;Name&gt;`, den der Installer genommen hat.</summary>
        public string HarnessOrdner
        {
            get { return harnessZwischenordner.Length == 0 ? GewaehlterOrdner : Path.Combine(HarnessEltern, HarnessName); }
        }

        public static string ElternOrdner(string ordner)
        {
            string e = Path.GetDirectoryName((ordner ?? "").TrimEnd('\\', '/'));
            return e ?? "";
        }

        /// <summary>Ein Satz, wenn der Ordner in OneDrive liegt (die Ordner, die Windows in den Variablen OneDrive, OneDriveConsumer und OneDriveCommercial nennt), sonst null. Die Anmeldungen liegen im Harness-Ordner (.accounts) als Dateien: in OneDrive würden sie mit in die Cloud synchronisiert
        /// (Plan Paket 69, Abschnitt Risiken: Klartext-Token im Ordner). Ein Hinweis, keine Sperre: der Installer verbietet den Ordner nie, die Person entscheidet.</summary>
        public static string OneDriveHinweis(string pfad)
        {
            try
            {
                if (string.IsNullOrEmpty(pfad)) return null;
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/') + "\\";
                foreach (string name in new string[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" })
                {
                    string basis = Environment.GetEnvironmentVariable(name);
                    if (string.IsNullOrEmpty(basis)) continue;
                    string b = Path.GetFullPath(basis).TrimEnd('\\', '/') + "\\";
                    if (p.StartsWith(b, StringComparison.OrdinalIgnoreCase)) return "Dieser Ordner liegt in OneDrive. Die Anmeldungen des Harness lägen dann auch in der Cloud. Wähle besser einen Ordner außerhalb von OneDrive.";
                }
            }
            catch (Exception) { }
            return null;
        }

        /// <summary>Der Ordner der Werkzeuge (für alle Harnesse dieses Windows-Kontos): nur in werkzeuge\ die Grundwerkzeuge, die der Installer mitbringt, wenn sie auf dem Rechner fehlen (Node.js, Git, GitHub CLI). Sonst liegt hier nichts, auch nicht die Werkzeug-Maschine
        /// (Owner 24.11.2026: „… dass alles bis auf die Tools harnesgebunden sein muss“). Was frühere Installer hier abgelegt haben, räumt AlteVerbindungAufraeumen weg; ist der Ordner danach leer, verschwindet er.</summary>
        public string ProgrammOrdner { get { return Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "RootworkKI"); } }

        /// <summary>Der Ordner der Verbindung dieses Harness: das Hilfsprogramm und seine Startdatei, im Harness-Ordner (&lt;Harness&gt;\runtime\verbindung; Git ignoriert runtime). Owner 24.11.2026: „Es darf nur in dem Harness-Ordner liegen. Das ist der Zweck eines Harness-Ordners.“</summary>
        public string VerbindungOrdner { get { return Path.Combine(Wurzel(), LaufzeitOrdnerName, VerbindungUnterordner); } }
        public const string VerbindungUnterordner = "verbindung";

        // ---- Die Liste dessen, was der Installer installiert hat (issue-166, Plan I4; Form: docs/packages/issue-166/design/schnittstelle-installerliste.md): <Harness>\runtime\installer\installiert.json. Der Installer merkt sich, was er selbst installiert hat und was schon da war,
        // damit das Deinstallieren der Person sagen kann, was er mit entfernen darf. Geschrieben wird erst, wenn der erste Schritt etwas ändert (nie bei der Prüfliste, nie im Bildmodus); ein zweiter Lauf stuft nichts zurück (Installierliste.FuehreZusammen).
        readonly List<ListenEintrag> listeMerk = new List<ListenEintrag>();
        string listeOrt = "";

        public static string WerkzeugName(string id)
        {
            switch (id) { case "node": return "Node.js"; case "git": return "Git"; case "gh": return "GitHub CLI"; case "claude": return "Claude Code"; default: return id; }
        }

        /// <summary>Merkt einen Eintrag der Liste vor (in den Speicher). Ein Eintrag bleibt, wie er zuerst gemerkt wurde; nur „vorhanden“ wird durch „installiert“ ersetzt (das Werkzeug fehlte später und der Installer hat es installiert).</summary>
        public void ListeMerken(string art, string id, string name, string zustand, string version, string[] orte)
        {
            lock (listeMerk)
            {
                ListenEintrag e = listeMerk.Find(x => x.Art == art && x.Id == id);
                if (e == null) { e = new ListenEintrag(); e.Art = art; e.Id = id; listeMerk.Add(e); }
                else if (!(e.Zustand == "vorhanden" && zustand == "installiert")) return;
                e.Name = name; e.Zustand = zustand; e.Version = version ?? "";
                e.Orte = new List<string>(orte ?? new string[0]);
                e.Zeit = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture);
            }
        }

        /// <summary>Schreibt die gemerkten Einträge in die Liste im Harness-Ordner (zusammengeführt mit dem, was dort schon steht). Vor dem ersten Schritt, der etwas ändert, tut es nichts; ein Fehler beim Schreiben hält den Ablauf nie auf und steht im Protokoll.</summary>
        public void ListeSchreiben()
        {
            if (!schreibenErlaubt || platz.Length == 0) return;
            List<ListenEintrag> kopie;
            lock (listeMerk) kopie = new List<ListenEintrag>(listeMerk);
            if (kopie.Count == 0) return;
            try { Installierliste.FuehreZusammen(platz, kopie); listeOrt = Installierliste.Pfad(platz); }
            catch (Exception e) { Log("Die Liste des Installierten ließ sich nicht schreiben: " + e.Message, false); }
        }

        /// <summary>Wechselt der Platz des Harness (der Installer nimmt einen Zwischenordner), schreibt der nächste Schritt die Liste am neuen Platz; die Datei, die der Installer am alten Platz geschrieben hat, geht weg.</summary>
        void ListeVonAltemPlatz(string alt)
        {
            try
            {
                string datei = Installierliste.Pfad(alt);
                if (listeOrt.Length > 0 && GleicherPfad(listeOrt, datei) && File.Exists(datei)) File.Delete(datei);
            }
            catch (Exception) { }
        }

        // ---- Befehle

        // ---- Protokoll

        static readonly Regex CodeMuster = new Regex("[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}");
        static readonly Regex SchluesselMuster = new Regex("eyJ[A-Za-z0-9_.-]{20,}");
        // Token von GitHub, der Kopf der Anmeldung („AUTHORIZATION: basic …“) und andere Zugangsdaten: der Installer ruft nie `gh auth token` und gibt nie ein Token weiter, aber ein Programm könnte eines ausgeben
        static readonly Regex TokenMuster = new Regex("\\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,})\\b");
        static readonly Regex KopfMuster = new Regex("authorization:?\\s*(?:basic|bearer)\\s+\\S+", RegexOptions.IgnoreCase);
        static readonly Regex BasicMuster = new Regex("\\bBasic\\s+[A-Za-z0-9+/=]{20,}");
        static readonly Regex BearerMuster = new Regex("\\bBearer\\s+[A-Za-z0-9._~+/=-]{20,}", RegexOptions.IgnoreCase);
        static readonly Regex AdressZugangMuster = new Regex("([a-z][a-z0-9+.-]{0,31}://)[^/\\s:@]+:[^/\\s@]+@", RegexOptions.IgnoreCase);

        /// <summary>Kopplungscode, Schlüssel, Token und Zugangskopf kommen nie in ein Protokoll oder auf eine Seite: der Code und der Schlüssel dieses Laufs und alles, was nach einem Code, Schlüssel, Token oder Kopf („AUTHORIZATION: basic …“) aussieht, wird ersetzt.</summary>
        public string Schwaerze(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";
            if (Plan != null && Plan.Code.Length > 0) text = text.Replace(Plan.Code, "(Code)").Replace(Plan.Code.ToLowerInvariant(), "(Code)");
            if (Plan != null && Plan.Key.Length > 0) text = text.Replace(Plan.Key, "(Schlüssel)");
            text = CodeMuster.Replace(text, "(Code)");
            text = KopfMuster.Replace(text, "AUTHORIZATION: (entfernt)");
            text = TokenMuster.Replace(text, "(Token)");
            text = BasicMuster.Replace(text, "Basic (entfernt)");
            text = BearerMuster.Replace(text, "Bearer (entfernt)");
            text = AdressZugangMuster.Replace(text, "$1(entfernt)@");
            return SchluesselMuster.Replace(text, "(Schlüssel)");
        }

        /// <summary>Schreibt eine Zeile ins Protokoll (mit Zeit, geschwärzt): in die Datei im Harness-Ordner, solange es sie gibt, sonst in den Speicher (davor: bis die Person „Installieren“ wählt). anAnzeige: zusätzlich an die Anzeige (im Prüfmodus die Konsole).
        /// Ein Fehler beim Schreiben hält nie den Ablauf auf.</summary>
        public void Log(string zeile, bool anAnzeige)
        {
            string t = Schwaerze(zeile);
            if (anAnzeige) { try { Protokoll(t); } catch (Exception) { } }
            string text = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + t.Replace("\r", "") + "\r\n";
            try
            {
                lock (logSperre)
                {
                    if (logDatei.Length == 0) { logSpeicher.Append(text); return; }
                    byte[] b = new UTF8Encoding(false).GetBytes(text);
                    // die Maschine hängt an dieselbe Datei an: Mitlesen und Mitschreiben bleibt erlaubt
                    using (FileStream f = new FileStream(logDatei, FileMode.Append, FileAccess.Write, FileShare.ReadWrite)) f.Write(b, 0, b.Length);
                }
            }
            catch (Exception) { }
        }

        /// <summary>Wie Starte, dazu eine Zeile im Protokoll: der Befehl (geschwärzt), der Exitcode und die ersten 400 Zeichen der Ausgabe.</summary>
        public LaufErgebnis Lauf(string befehlszeile, int timeoutMs, string arbeitsordner)
        {
            return Lauf(befehlszeile, timeoutMs, arbeitsordner, null);
        }

        public LaufErgebnis Lauf(string befehlszeile, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile)
        {
            LaufErgebnis r = Starte(befehlszeile, timeoutMs, arbeitsordner, stdoutZeile);
            string aus = (r.Ausgabe ?? "").Replace("\r", "").Replace("\n", " / ");
            if (aus.Length > 400) aus = aus.Substring(0, 400) + " …";
            Log("Befehl: " + befehlszeile + " -> Exitcode " + r.Exitcode + (r.Fehlt ? " (Programm nicht gefunden)" : "") + (aus.Length > 0 ? " | " + aus : ""), false);
            return r;
        }

        /// <summary>Wie Lauf, aber ins Protokoll kommt nur der Befehl und der Exitcode, nie die Ausgabe (für einen Aufruf, dessen Ausgabe ein Satz des Hilfsprogramms ist, den der Installer nicht weitergibt; K2).</summary>
        public LaufErgebnis LaufNurExitcode(string befehlszeile, int timeoutMs, string arbeitsordner)
        {
            LaufErgebnis r = Starte(befehlszeile, timeoutMs, arbeitsordner, null);
            Log("Befehl: " + befehlszeile + " -> Exitcode " + r.Exitcode + (r.Fehlt ? " (Programm nicht gefunden)" : ""), false);
            return r;
        }

        /// <summary>Wie Lauf, aber ohne cmd: für Aufrufe mit einem Ordner als Argument (der Ordner der Nutzlast kann %USERPROFILE% enthalten, das das Hilfsprogramm selbst auflöst, und Umlaute im Profilnamen gehen so unverändert durch).</summary>
        public LaufErgebnis LaufDirekt(string programm, string argumente, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile)
        {
            return LaufDirekt(programm, argumente, timeoutMs, arbeitsordner, stdoutZeile, null);
        }

        /// <summary>Wie oben; umgebung (wenn gesetzt) ersetzt Variablen der Umgebung nur für diesen Prozess (zum Beispiel TEMP und TMP).</summary>
        public LaufErgebnis LaufDirekt(string programm, string argumente, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile, Dictionary<string, string> umgebung)
        {
            ProcessStartInfo psi = new ProcessStartInfo(programm, argumente);
            if (umgebung != null) foreach (KeyValuePair<string, string> e in umgebung) psi.EnvironmentVariables[e.Key] = e.Value;
            LaufErgebnis r = StarteProzess(psi, timeoutMs, arbeitsordner, stdoutZeile);
            string aus = (r.Ausgabe ?? "").Replace("\r", "").Replace("\n", " / ");
            if (aus.Length > 400) aus = aus.Substring(0, 400) + " …";
            Log("Befehl: " + programm + " " + argumente + " -> Exitcode " + r.Exitcode + (r.Fehlt ? " (Programm nicht gefunden)" : "") + (aus.Length > 0 ? " | " + aus : ""), false);
            return r;
        }

        public static LaufErgebnis Starte(string befehlszeile, int timeoutMs, string arbeitsordner)
        {
            return Starte(befehlszeile, timeoutMs, arbeitsordner, null);
        }

        /// <summary>Startet einen Befehl über cmd /c. stdoutZeile (wenn gesetzt) bekommt jede Zeile der Standardausgabe sofort, auf dem Thread der Ausgabe.</summary>
        public static LaufErgebnis Starte(string befehlszeile, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile)
        {
            LaufErgebnis r = StarteProzess(new ProcessStartInfo("cmd.exe", "/d /c " + befehlszeile), timeoutMs, arbeitsordner, stdoutZeile);
            // cmd meldet ein fehlendes Programm mit Exitcode 9009 (nicht gefunden)
            if (r.Exitcode == 9009 || r.Exitcode == 1 && r.Ausgabe.IndexOf("nicht als interner oder externer Befehl", StringComparison.OrdinalIgnoreCase) >= 0) r.Fehlt = true;
            return r;
        }

        /// <summary>Startet ein Programm ohne cmd (die Argumente gehen unverändert an das Programm, ein %VAR% wird nicht von cmd ersetzt) und liest Ausgabe und Exitcode wie Starte. Bei einem Zeitlimit endet immer der ganze Prozessbaum
        /// (Lücke 4 der Prüfung 23.11.2026: früher beendete nur ein Teil der Aufrufe auch die Kindprozesse, ein `git clone` oder `claude.exe install` lief nach dem Zeitlimit weiter).</summary>
        static LaufErgebnis StarteProzess(ProcessStartInfo psi, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile)
        {
            return StarteProzess(psi, timeoutMs, arbeitsordner, stdoutZeile, true);
        }

        // ---- Abbrechen (Lücke 8): jeder Prozess, den der Installer startet, ist hier vermerkt; „Abbrechen“ beendet sie alle samt Kindprozessen (nur die eigenen, nie einen fremden Prozess).
        static readonly List<Process> laufendeProzesse = new List<Process>();
        static volatile bool abgebrochen;
        public const int ExitAbgebrochen = -4;

        /// <summary>Hat die Person „Abbrechen“ gewählt? Danach startet der Installer nichts mehr und wartet auf nichts mehr.</summary>
        public static bool Abgebrochen { get { return abgebrochen; } }

        /// <summary>Die Person bricht ab: ab hier startet der Installer keinen Prozess mehr, und alles, was er gestartet hat, endet samt Kindprozessen. Schon Installiertes bleibt; der nächste Lauf misst neu, was da ist.</summary>
        public static void AllesAbbrechen()
        {
            abgebrochen = true;
            try
            {
                List<Process> liste;
                lock (laufendeProzesse) liste = new List<Process>(laufendeProzesse);
                foreach (Process p in liste)
                {
                    try { if (!p.HasExited) BaumBeenden(p.Id); } catch (Exception) { }
                    try { if (!p.HasExited) p.Kill(); } catch (Exception) { }
                }
                Action danach = nachAbbruch;
                if (danach != null) danach();
            }
            finally { abbruchFertig = true; }
        }

        static volatile bool abbruchFertig;

        /// <summary>Was auch nach „Abbrechen“ noch geschehen muss, damit der Rechner bleibt, wie er war (die geplanten Aufgaben des alten Agenten wieder einschalten); null, wenn nichts offen ist.</summary>
        static volatile Action nachAbbruch;
        /// <summary>Dieser Thread nimmt gerade etwas zurück: seine Prozesse starten und laufen auch nach „Abbrechen“.</summary>
        [ThreadStatic] static bool trotzAbbruch;

        /// <summary>Wartet (höchstens 30 Sekunden), bis „Abbrechen“ alle Prozessbäume beendet hat: der Prüfmodus endet sonst vielleicht vor dem Ende des Beendens, und ein Kindprozess bliebe liegen.</summary>
        public static void AbbruchAbwarten()
        {
            DateTime ende = DateTime.UtcNow.AddSeconds(30);
            while (abgebrochen && !abbruchFertig && DateTime.UtcNow < ende) Thread.Sleep(50);
        }

        static void Vermerken(Process p) { lock (laufendeProzesse) laufendeProzesse.Add(p); }
        static void Streichen(Process p) { lock (laufendeProzesse) laufendeProzesse.Remove(p); }

        /// <summary>Beendet einen Prozess und alle seine Kindprozesse (taskkill /T /F /PID): nur den eigenen, den der Installer selbst gestartet hat, nie einen fremden. Ohne das bliebe zum Beispiel ein laufender `git clone` verwaist liegen.</summary>
        static void BaumBeenden(int pid)
        {
            try
            {
                string taskkill = Path.Combine(Environment.GetEnvironmentVariable("SystemRoot") ?? "C:\\Windows", "System32", "taskkill.exe");
                ProcessStartInfo psi = new ProcessStartInfo(taskkill, "/T /F /PID " + pid);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process k = Process.Start(psi)) { k.WaitForExit(20000); }
            }
            catch (Exception) { }
        }

        /// <summary>Wie oben; mit baumBeenden endet bei einer Zeitüberschreitung der ganze Prozessbaum (taskkill /T /F /PID), nicht nur der Prozess selbst.</summary>
        static LaufErgebnis StarteProzess(ProcessStartInfo psi, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile, bool baumBeenden)
        {
            return StarteProzess(psi, timeoutMs, arbeitsordner, stdoutZeile, null, baumBeenden);
        }

        /// <summary>Wie oben; stderrZeile (wenn gesetzt) bekommt jede Zeile der Fehlerausgabe sofort (Fortschritt langer Befehle). „Abbrechen“ beendet den Prozess samt Kindern (Exitcode ExitAbgebrochen), ein Zeitlimit mit baumBeenden den ganzen Baum (Exitcode -1, Ausgabe „Zeitüberschreitung“).</summary>
        static LaufErgebnis StarteProzess(ProcessStartInfo psi, int timeoutMs, string arbeitsordner, Action<string> stdoutZeile, Action<string> stderrZeile, bool baumBeenden)
        {
            LaufErgebnis r = new LaufErgebnis();
            bool abbrechbar = !trotzAbbruch;
            if (abgebrochen && abbrechbar) { r.Exitcode = ExitAbgebrochen; r.Ausgabe = "Abgebrochen"; return r; }
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            if (arbeitsordner != null && Directory.Exists(arbeitsordner)) psi.WorkingDirectory = arbeitsordner;
            try
            {
                using (Process p = Process.Start(psi))
                {
                    Vermerken(p);
                    try
                    {
                        StringBuilder sb = new StringBuilder();
                        p.OutputDataReceived += delegate (object s, DataReceivedEventArgs e)
                        {
                            if (e.Data == null) return;
                            lock (sb) sb.AppendLine(e.Data);
                            if (stdoutZeile != null) { try { stdoutZeile(e.Data); } catch (Exception) { } }
                        };
                        p.ErrorDataReceived += delegate (object s, DataReceivedEventArgs e)
                        {
                            if (e.Data == null) return;
                            lock (sb) sb.AppendLine(e.Data);
                            if (stderrZeile != null) { try { stderrZeile(e.Data); } catch (Exception) { } }
                        };
                        p.BeginOutputReadLine();
                        p.BeginErrorReadLine();
                        // in kurzen Abständen warten, damit „Abbrechen“ den Prozess sofort beendet
                        DateTime ende = DateTime.UtcNow.AddMilliseconds(Math.Max(1, timeoutMs));
                        bool fertig = false;
                        while (!fertig)
                        {
                            if (abgebrochen && abbrechbar)
                            {
                                BaumBeenden(p.Id);
                                try { p.Kill(); } catch (Exception) { }
                                r.Exitcode = ExitAbgebrochen;
                                r.Ausgabe = "Abgebrochen";
                                return r;
                            }
                            double rest = (ende - DateTime.UtcNow).TotalMilliseconds;
                            if (rest <= 0) break;
                            fertig = p.WaitForExit((int)Math.Min(200, rest));
                        }
                        // „Abbrechen“ hat den Prozess vielleicht schon beendet, bevor die Schleife es sah: dann gilt er als abgebrochen, nicht als gescheitert
                        if (abgebrochen && abbrechbar)
                        {
                            r.Exitcode = ExitAbgebrochen;
                            r.Ausgabe = "Abgebrochen";
                            return r;
                        }
                        if (!fertig)
                        {
                            if (baumBeenden) BaumBeenden(p.Id);
                            try { p.Kill(); } catch (Exception) { }
                            r.Exitcode = -1;
                            r.Ausgabe = "Zeitüberschreitung";
                            return r;
                        }
                        p.WaitForExit();
                        r.Exitcode = p.ExitCode;
                        lock (sb) r.Ausgabe = sb.ToString().Trim();
                    }
                    finally { Streichen(p); }
                }
            }
            catch (Exception e)
            {
                r.Fehlt = true;
                r.Exitcode = -2;
                r.Ausgabe = e.Message;
            }
            return r;
        }

        /// <summary>Die mitgebrachten Werkzeuge und der Ordner von Claude Code stehen im PATH dieses Prozesses (nur, was es gibt).</summary>
        public void WerkzeugPfadAnreichern()
        {
            List<string> o = new List<string>();
            foreach (string id in new string[] { "node", "git", "gh" }) o.AddRange(Kasten.PfadOrdner(id));
            o.Add(Werkzeugkasten.ClaudeOrdner());
            Werkzeugkasten.ProzessPfad(o);
        }

        public static string ErsteVersion(string text)
        {
            Match m = Regex.Match(text ?? "", "(\\d+)\\.(\\d+)(?:\\.(\\d+))?");
            return m.Success ? m.Value : "";
        }

        /// <summary>Ist Version a mindestens so hoch wie b (nur Zahlen, je Teil)?</summary>
        public static bool MindestensVersion(string a, string b)
        {
            if (string.IsNullOrEmpty(b)) return true;
            if (string.IsNullOrEmpty(a)) return false;
            string[] x = a.Split('.'), y = b.Split('.');
            for (int i = 0; i < Math.Max(x.Length, y.Length); i++)
            {
                int xi = i < x.Length ? SafeInt(x[i]) : 0, yi = i < y.Length ? SafeInt(y[i]) : 0;
                if (xi != yi) return xi > yi;
            }
            return true;
        }

        static int SafeInt(string s) { int v; return int.TryParse(s, out v) ? v : 0; }

        // ---- Prüfliste

        public long GroesseVon(string id)
        {
            if (id == "claude") return ClaudeRichtwert;
            Quelle q = Kasten.Finde(id);
            return q == null ? 0 : q.Groesse;
        }

        // ---- Claude Code: die neueste Fassung, bekannte Orte, Suchpfad (Owner 16.11.2026, Plan Abschnitt 0.2 und 0.3: „wird aktualisiert, wenn du auf Weiter klickst“, nicht „nicht installiert“)

        static bool PfadEnthaelt(string pfadListe, string ordner)
        {
            string soll = Environment.ExpandEnvironmentVariables(ordner ?? "").TrimEnd('\\', '/');
            foreach (string t in (pfadListe ?? "").Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries))
                if (string.Equals(Environment.ExpandEnvironmentVariables(t.Trim().Trim('"')).TrimEnd('\\', '/'), soll, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>Steht der Ordner im Suchpfad, den eine neue Eingabeaufforderung bekommt: im Suchpfad dieses Prozesses vor dem Start oder im dauerhaften Suchpfad der Person (Registry; im Prüfmodus der Probe-Zweig)?</summary>
        bool ImSuchpfad(string ordner)
        {
            return PfadEnthaelt(urspruenglicherPfad, ordner) || PfadEnthaelt(Kasten.DauerhafterPfad(), ordner);
        }

        /// <summary>Die bekannten Orte, an denen Claude Code liegen kann, auch wenn der Befehl nicht im Suchpfad steht: der Ordner der eigenen Einrichtung und der Ordner von npm.</summary>
        public static string[] ClaudeOrte()
        {
            string profil = Environment.GetEnvironmentVariable("USERPROFILE") ?? "";
            string daten = Environment.GetEnvironmentVariable("APPDATA") ?? "";
            return new string[] { Path.Combine(profil, ".local", "bin", "claude.exe"), Path.Combine(daten, "npm", "claude.cmd") };
        }

        /// <summary>Die erste Datei, die `where` für einen Befehl nennt (die, die eine Eingabeaufforderung starten würde); leer, wenn es keine gibt.</summary>
        string ErsterTreffer(string programm)
        {
            LaufErgebnis w = Lauf("where " + programm, 20000, null);
            if (!w.Ok) return "";
            foreach (string z in w.Ausgabe.Split('\n')) { string t = z.Trim(); if (t.Length > 0) return t; }
            return "";
        }

        /// <summary>Liest die neueste Version von Claude Code (…/latest, höchstens 15 Sekunden) einmal je Lauf; leer, wenn sie sich nicht lesen lässt (dann gilt die Mindestversion).</summary>
        public string NeuesteClaudeVersion()
        {
            // nur eine gelesene Fassung bleibt für den ganzen Lauf; war sie nicht lesbar (Netz kurz weg), versucht es die nächste Prüfliste noch einmal (Abschnitt 4 der Prüfung 23.11.2026)
            if (ClaudeNeueste.Length > 0) return ClaudeNeueste;
            try
            {
                string v = Werkzeugkasten.Text(Kasten.ClaudeBasis.TrimEnd('/') + "/latest", 15000).Trim();
                if (Regex.IsMatch(v, "^\\d+\\.\\d+\\.\\d+$")) ClaudeNeueste = v;
            }
            catch (Exception) { }
            Log("[pruefung] claude: neueste Version " + (ClaudeNeueste.Length > 0 ? ClaudeNeueste : "nicht lesbar"), false);
            return ClaudeNeueste;
        }

        /// <summary>Die Zeile von Claude Code in der Prüfliste: fehlt (wird installiert), Version v und neuere Version n (wird aktualisiert), aktuell. Ist die neueste Version nicht lesbar, bleibt die Mindestversion die Untergrenze. Findet sich der Befehl nur an einem bekannten Ort (nicht im Suchpfad), sagt ClaudeHinweis es, und die Grundinstallation fügt den Ordner dem Suchpfad hinzu.</summary>
        PruefZeile PruefeClaude(Werkzeug w)
        {
            PruefZeile z = new PruefZeile();
            z.Id = w.Id; z.Titel = w.Titel; z.Werk = w;
            string neueste = NeuesteClaudeVersion();
            string groesse = " (rund " + Werkzeugkasten.Mb(GroesseVon("claude")) + ")";
            LaufErgebnis r = VersionMessen(w.Pruefbefehl);
            string ort = r.Ok ? ErsterTreffer("claude") : "";
            if (!r.Ok)
            {
                foreach (string kandidat in ClaudeOrte())
                {
                    if (!File.Exists(kandidat)) continue;
                    LaufErgebnis k = Lauf("\"" + kandidat + "\" --version", 20000, null);
                    if (!k.Ok || ErsteVersion(k.Ausgabe).Length == 0) continue;
                    r = k; ort = kandidat;
                    break;
                }
            }
            z.Version = ErsteVersion(r.Ausgabe);
            bool laeuft = r.Ok && z.Version.Length > 0;
            if (laeuft && ort.Length > 0 && Path.GetDirectoryName(ort) != null && !ImSuchpfad(Path.GetDirectoryName(ort))) z.PfadOrdner = Path.GetDirectoryName(ort);
            if (!laeuft) z.Zustand = (r.Ok ? "Version nicht lesbar, wird neu installiert" : "fehlt, wird installiert") + groesse;
            else if (neueste.Length > 0 && MindestensVersion(z.Version, neueste)) { z.Vorhanden = true; z.Zustand = "aktuell (" + z.Version + ")"; }
            else if (neueste.Length > 0) { z.Aktualisieren = true; z.Zustand = "Version " + z.Version + ", neuere Version " + neueste + ": wird aktualisiert" + groesse; }
            else if (MindestensVersion(z.Version, w.Mindest)) { z.Vorhanden = true; z.Zustand = "vorhanden (" + z.Version + "); ob es eine neuere Version gibt, ließ sich nicht lesen"; }
            else { z.Aktualisieren = true; z.Zustand = "Version " + z.Version + ", zu alt: wird aktualisiert" + groesse; }
            List<string> hinweis = new List<string>();
            if (z.PfadOrdner != null) hinweis.Add("Der Befehl claude ist da (" + ort + "), Windows findet ihn aber noch nicht von selbst; der Installer richtet das ein.");
            if (!z.Vorhanden) hinweis.Add("Die Claude-App auf " + (Plan.IstFirma ? "diesem" : "deinem") + " Rechner bleibt unberührt; der Harness braucht den Befehl claude.");
            ClaudeHinweis = string.Join(" ", hinweis.ToArray());
            if (ClaudeHinweis.Length > 0) Log("[pruefung] claude: " + ClaudeHinweis, false);
            return z;
        }

        static bool ZeitlimitErgebnis(LaufErgebnis r) { return r.Exitcode == -1 && r.Ausgabe == "Zeitüberschreitung"; }

        /// <summary>Misst die Fassung eines Programms (`--version`, 20 Sekunden). Ein frisch installiertes oder von einem Virenscanner geprüftes Programm startet beim ersten Mal manchmal langsam: bei einem Zeitlimit einmal mit 60 Sekunden noch einmal, bevor die Zeile „antwortet nicht“ sagt (Abschnitt 3.3 der Prüfung 23.11.2026).</summary>
        LaufErgebnis VersionMessen(string befehl)
        {
            int erst = 20000, zweit = 60000, sek;
            // nur im Prüfmodus: kürzere Zeiten, damit ein Test das Zeitlimit belegen kann (das zweite Mal dreimal so lang)
            if (Probe && int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_VERSION_ZEITLIMIT_SEK") ?? "", out sek) && sek > 0) { erst = sek * 1000; zweit = erst * 3; }
            LaufErgebnis r = Lauf(befehl, erst, null);
            if (ZeitlimitErgebnis(r))
            {
                Log("[pruefung] " + befehl + " antwortet nicht innerhalb von " + erst / 1000 + " Sekunden; der Installer versucht es noch einmal mit " + zweit / 1000 + " Sekunden", false);
                r = Lauf(befehl, zweit, null);
            }
            return r;
        }

        /// <summary>Ein Satz zum Netz, wenn die Prüfung etwas fand (sonst leer): welche Adresse nicht antwortet und warum.</summary>
        public string NetzSatz = "";
        /// <summary>Antworten Rootwork (die Seite und die Datenbank der Kopplung) von diesem Rechner aus? Ohne sie kann der Installer nichts Sinnvolles tun.</summary>
        public bool RootworkErreichbar = true;

        static void AdresseMerken(List<string> liste, string adresse)
        {
            Uri u;
            if (string.IsNullOrEmpty(adresse) || !Uri.TryCreate(adresse, UriKind.Absolute, out u)) return;
            liste.Add(u.GetLeftPart(UriPartial.Authority) + "/");
        }

        /// <summary>Die Zeile „Internetverbindung“ der Prüfliste: der Installer fragt jede Adresse an, von der dieser Lauf lädt (Rootwork, die Quellen der fehlenden Werkzeuge, GitHub). Jede Antwort zählt, auch ein Fehlerstatus: nur keine Antwort heißt „nicht erreichbar“;
        /// ein Proxy, der eine Anmeldung verlangt, wird als solcher genannt. Geladen wird nichts.</summary>
        PruefZeile NetzZeile(List<PruefZeile> zeilen)
        {
            PruefZeile n = new PruefZeile();
            n.Id = "netz"; n.Titel = "Internetverbindung";
            List<string> adressen = new List<string>();
            List<string> rootwork = new List<string>();
            AdresseMerken(rootwork, Plan.Seite); AdresseMerken(rootwork, Plan.Url);
            adressen.AddRange(rootwork);
            foreach (PruefZeile z in zeilen)
            {
                if (z.Werk == null || z.Vorhanden) continue;
                if (z.Id == "claude") AdresseMerken(adressen, Kasten.ClaudeBasis);
                else { Quelle q = Kasten.Finde(z.Id); if (q != null) AdresseMerken(adressen, q.Url); }
            }
            // GitHub: die Anmeldung mit dem Gerätecode und der Klon des Harness; im Prüfmodus nur der Ersatz (nie das echte github.com in einem Test)
            GitHubGeraetecode g = new GitHubGeraetecode();
            // api.github.com gehört dazu: nach der Eingabe des Codes liest der Installer dort den Namen des Kontos (ein Netz, das github.com durchlässt und api.github.com sperrt, ließe die Anmeldung erst dann scheitern)
            if (Probe) { if (Environment.GetEnvironmentVariable("RW_INSTALLER_GITHUB_URL") != null) { g.FuerProbe(); AdresseMerken(adressen, g.GithubUrl); AdresseMerken(adressen, g.ApiUrl); } }
            else { AdresseMerken(adressen, g.GithubUrl); AdresseMerken(adressen, g.ApiUrl); }
            List<NetzErgebnis> ergebnisse = Netz.PruefeAlle(adressen, NetzZeitlimitMs());
            List<string> nein = new List<string>(), hosts = new List<string>();
            RootworkErreichbar = true;
            NetzSatz = "";
            foreach (NetzErgebnis e in ergebnisse)
            {
                hosts.Add(e.Host);
                if (e.Erreichbar) continue;
                nein.Add(e.Satz);
                foreach (string r in rootwork) if (string.Equals(new Uri(r).Host, e.Host, StringComparison.OrdinalIgnoreCase)) RootworkErreichbar = false;
            }
            n.Vorhanden = nein.Count == 0;
            if (n.Vorhanden) n.Zustand = "erreichbar (" + string.Join(", ", hosts.ToArray()) + ")";
            else
            {
                NetzSatz = nein[0] + (nein.Count == 2 ? " Auch eine weitere Adresse antwortet nicht." : nein.Count > 2 ? " Auch " + (nein.Count - 1) + " weitere Adressen antworten nicht." : "");
                n.Zustand = "nicht erreichbar: " + NetzSatz;
            }
            return n;
        }

        int NetzZeitlimitMs()
        {
            int sek;
            if (Probe && int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_NETZ_ZEITLIMIT_SEK") ?? "", out sek) && sek > 0) return sek * 1000;
            return 10000;
        }

        /// <summary>Der Vor-Ordner früherer Installer-Läufe (bis zum Stand vor Paket 69): %USERPROFILE%\RootworkKI\agent mit gh\hosts.yml und claude\.credentials.json.</summary>
        public string VorOrdner { get { return Path.Combine(ProgrammOrdner, "agent"); } }

        /// <summary>Der Satz zum Vor-Ordner unter der Prüfliste (leer, wenn dort nichts liegt).</summary>
        public string VorOrdnerSatz = "";

        public const string SatzVorOrdnerAgent = "Unter RootworkKI\\agent liegt noch eine Anmeldung aus einem früheren Lauf des Installers. Liegt im Ordner des Harness noch keine, übernimmt der Installer sie dorthin; am alten Ort löscht er nichts.";
        public const string SatzVorOrdnerPerson = "Unter RootworkKI\\agent liegt noch eine Anmeldung aus einem früheren Lauf des Installers. Sie wird nicht mehr benutzt; der Installer löscht sie nicht.";

        /// <summary>Die Zeile der Prüfliste zum Vor-Ordner, wenn dort eine Anmeldung liegt (gh mit Token in hosts.yml oder claude mit .credentials.json); sonst null. Sie hält nichts auf.</summary>
        PruefZeile VorOrdnerZeile()
        {
            VorOrdnerSatz = "";
            bool gh = GhBelegt(Path.Combine(VorOrdner, "gh")), claude = File.Exists(Path.Combine(VorOrdner, "claude", ".credentials.json"));
            if (!gh && !claude) return null;
            PruefZeile z = new PruefZeile();
            z.Id = "alte-anmeldung"; z.Titel = "Alte Anmeldung"; z.Vorhanden = true;
            // in der Liste nur kurz (die Spalte ist schmal); der ganze Satz steht unter der Liste (VorOrdnerSatz)
            z.Zustand = "von einem früheren Lauf, unter RootworkKI\\agent";
            VorOrdnerSatz = AgentModus ? SatzVorOrdnerAgent : SatzVorOrdnerPerson;
            return z;
        }

        public List<PruefZeile> Pruefen()
        {
            WerkzeugPfadAnreichern();
            List<PruefZeile> zeilen = new List<PruefZeile>();
            PruefZeile os = new PruefZeile();
            os.Id = "windows"; os.Titel = "Windows"; os.Vorhanden = true;
            os.Zustand = Rechner.Produkt() + " (Build " + Rechner.Build() + ")";
            zeilen.Add(os);
            foreach (Werkzeug w in Voraussetzungen)
            {
                if (w.Id == "claude") { zeilen.Add(PruefeClaude(w)); continue; }
                PruefZeile z = new PruefZeile();
                z.Id = w.Id; z.Titel = w.Titel; z.Werk = w;
                LaufErgebnis r = VersionMessen(w.Pruefbefehl);
                z.Version = ErsteVersion(r.Ausgabe);
                z.Vorhanden = r.Ok && MindestensVersion(z.Version, w.Mindest);
                string groesse = " (" + Werkzeugkasten.Mb(GroesseVon(w.Id)) + ")";
                z.Zustand = z.Vorhanden ? "vorhanden (" + z.Version + ")" : (r.Ok && z.Version.Length > 0 ? "zu alt (" + z.Version + "), wird aktualisiert" + groesse : (ZeitlimitErgebnis(r) ? "antwortet nicht (Zeitlimit), wird neu installiert" + groesse : "wird installiert" + groesse));
                zeilen.Add(z);
            }
            // ein privater Harness arbeitet ohne Rootwork: keine Verbindung (issue-166, Nachtrag 03.12.2026)
            if (!Privat)
            {
                PruefZeile v = new PruefZeile();
                v.Id = "verbindung"; v.Titel = "Verbindung zu Rootwork";
                v.Vorhanden = File.Exists(Path.Combine(VerbindungOrdner, Programm));
                v.Zustand = v.Vorhanden ? "vorhanden, wird auf den neuesten Stand gebracht" : "wird installiert";
                zeilen.Add(v);
            }
            PruefZeile h = new PruefZeile();
            h.Id = "harness"; h.Titel = "Harness";
            // der Platz, an den der Harness kommt (Owner 16.11.2026: ein Ordner mit fremden Dateien sperrt nichts; der Installer nimmt einen freien Unterordner)
            string platz = HarnessPlatz(GewaehlterOrdner);
            bool andererPlatz = !string.Equals(platz.TrimEnd('\\', '/'), GewaehlterOrdner.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase);
            h.Vorhanden = HarnessEingerichtet(platz);
            h.Zustand = h.Vorhanden ? "vorhanden, wird auf den neuesten Stand gebracht" : HatHarnessDatei(platz) ? "noch nicht fertig eingerichtet, wird zu Ende gebracht" : (andererPlatz ? "wird von GitHub in den freien Ordner „" + Path.GetFileName(Path.GetDirectoryName(platz)) + "\\" + Path.GetFileName(platz) + "“ geladen" : "wird von GitHub geladen");
            zeilen.Add(h);
            // Gegenprüfung 24.11.2026, Befund 54.7: eine Anmeldung im alten Vor-Ordner früherer Installer-Läufe (%USERPROFILE%\RootworkKI\agent, Token im Klartext) wird genannt, nie still übergangen; gelöscht wird sie nicht (A1: nur mit Auftrag)
            PruefZeile alt = VorOrdnerZeile();
            if (alt != null) zeilen.Add(alt);
            // das Netz: jede Adresse, von der dieser Lauf lädt, antwortet? (Lücke 9; die Zeile steht gleich unter „Windows“)
            zeilen.Insert(1, NetzZeile(zeilen));
            // jede Zeile steht auch im Protokoll (bei der Fehlersuche: was die Prüfliste gezeigt hat)
            foreach (PruefZeile z in zeilen) Log("[pruefung] " + z.Id + ": " + z.Zustand, false);
            return zeilen;
        }

        // ---- Schritte der Grundinstallation: nur, was fehlt (Node.js, Git, GitHub CLI, Claude Code), dann die Verbindung und, wenn es Zusatzwerkzeuge zur Auswahl gibt, die Werkzeug-Maschine

        public List<Schritt> Grundschritte(List<PruefZeile> pruefung)
        {
            List<Schritt> plan = new List<Schritt>();
            foreach (PruefZeile z in pruefung)
            {
                // die Liste des Installierten (I4): was die Prüfliste schon fand, war da; geschrieben wird erst, wenn ein Schritt etwas ändert. Claude Code, das nur aktualisiert wird, war auch da.
                if (z.Werk != null && (z.Vorhanden || z.Aktualisieren)) ListeMerken("werkzeug", z.Id, WerkzeugName(z.Id), "vorhanden", z.Version ?? "", null);
                // Claude Code ist neu genug, der Befehl steht aber nicht im Suchpfad: nur der Suchpfad wird ergänzt (nichts wird geladen)
                if (z.Werk != null && z.Vorhanden && z.Id == "claude" && z.PfadOrdner != null)
                {
                    string ordnerImPfad = z.PfadOrdner;
                    plan.Add(new Schritt { Id = "claude-pfad", Titel = z.Werk.Titel + " für Windows auffindbar machen", Aktion = delegate { return ClaudePfadErgaenzen(ordnerImPfad); } });
                    continue;
                }
                if (z.Werk == null || z.Vorhanden) continue;
                string id = z.Werk.Id;
                bool aktualisieren = z.Aktualisieren;
                Schritt s = new Schritt();
                s.Id = id;
                if (id == "claude") s.Titel = z.Werk.Titel + (aktualisieren ? " aktualisieren" : " installieren") + " (rund " + Werkzeugkasten.Mb(GroesseVon(id)) + ")";
                else s.Titel = z.Werk.Titel + " laden und installieren (" + Werkzeugkasten.Mb(GroesseVon(id)) + ")";
                Schritt dieser = s;
                if (id == "claude") s.Aktion = delegate { return ClaudeInstallieren(dieser, aktualisieren); };
                else s.Aktion = delegate { return WerkzeugInstallieren(dieser, id); };
                plan.Add(s);
            }
            if (!Privat)
            {
                Schritt laden = new Schritt();
                laden.Id = "verbindung"; laden.Titel = "Verbindung zu Rootwork laden";
                laden.Aktion = VerbindungLaden;
                plan.Add(laden);
            }
            // Zusatzwerkzeuge gibt es nur bei einer Auswahl in der Nutzlast (v 2); ohne Auswahl wird die Maschine nicht geladen. Scheitert das Laden, bleibt es ein Hinweis: die Grundinstallation und die Kopplung laufen weiter.
            if (Plan.Auswahl.Count > 0)
                plan.Add(new Schritt { Id = "werkzeuge-laden", Titel = "Installation der Zusatzwerkzeuge vorbereiten", Aktion = MaschineLaden });
            return plan;
        }

        /// <summary>Kopplung, Harness installieren, Startdatei, Start der Verbindung (Reihenfolge H2). Scheitert der Harness, bleibt der Schritt rot, und kein Schritt beginnt, der auf ihm aufbaut (BrauchtHarness); nur die Verbindung steht dann (Rootwork zeigt den Rechner und kann den Harness nachholen), und das Ende heißt „Nicht fertig“.
        /// Scheitert die Kopplung oder hält der Installer an, geht es gar nicht weiter. Firmenrechner (Modus firma): dieselben Schritte; dazu nach dem Harness „Als Firmenrechner einrichten“ (vor dem Start der Verbindung: das Hilfsprogramm liest die Einstellungen beim Start) und nach dem Start „Bereitschaft prüfen“.</summary>
        public List<Schritt> Verbindungsschritte()
        {
            List<Schritt> plan = new List<Schritt>();
            // ein privater Harness: nur der Harness selbst, ohne Kopplung und ohne Verbindung (issue-166, Nachtrag 03.12.2026)
            if (!Privat) plan.Add(new Schritt { Id = "koppeln", Titel = "Rechner mit Rootwork koppeln", Aktion = Koppeln });
            plan.Add(new Schritt { Id = "harness-installieren", Titel = "Harness von GitHub laden und einrichten", Weich = true, Aktion = HarnessInstallieren });
            if (Privat) return plan;
            // bei einer Person: das Agentenkonto im Harness eintragen (weich: ohne Agentenkonto installiert der Installer alles andere)
            if (AgentkontoGefragt) plan.Add(new Schritt { Id = "agentenkonto", Titel = "Agentenkonto eintragen", Weich = true, BrauchtHarness = true, Aktion = AgentkontoEinrichten });
            if (Plan.IstFirma) plan.Add(new Schritt { Id = "firma-einrichten", Titel = "Als Firmenrechner einrichten", Weich = true, BrauchtHarness = true, Aktion = FirmaEinrichten });
            plan.Add(new Schritt { Id = "startdatei", Titel = "Start der Verbindung vorbereiten", Aktion = StartdateiAblegen });
            plan.Add(new Schritt { Id = "start", Titel = "Verbindung starten", Aktion = VerbindungStarten });
            if (Plan.IstFirma) plan.Add(new Schritt { Id = "firma-bereit", Titel = "Bereitschaft prüfen", BrauchtHarness = true, Aktion = FirmaBereitPruefen });
            // der Runner (Teil 2): nur im Modus firma mit Block runner, nach „bereit“, weich (scheitert er, bleibt der Rechner verbunden und das Ende nennt es)
            if (Plan.IstFirma && Plan.Runner != null)
            {
                plan.Add(new Schritt { Id = "runner", Titel = "Agent einrichten", Weich = true, BrauchtHarness = true, Aktion = RunnerVorbereiten });
                // fehlen Werkzeuge des Rechners (python3, jq, pgrep), lässt der Installer sie vom Harness installieren und misst danach
                plan.Add(new Schritt { Id = "runner-werkzeuge", Titel = "Werkzeuge des Rechners für den Agenten", Weich = true, BrauchtHarness = true, Aktion = RunnerWerkzeuge });
            }
            return plan;
        }

        /// <summary>Ein Schritt, der keinen Fehler meldet, aber auch nicht gelungen ist (zum Beispiel Rootwork hat den Harness noch nicht installiert, oder die Werkzeug-Maschine ließ sich nicht laden): zählt nicht als Abbruch.</summary>
        public class HinweisException : Exception { public HinweisException(string text) : base(text) { } }

        /// <summary>Der Rechner passt nicht zum Modus (zum Beispiel ein Firmen-Installer auf einem Rechner, der als Person gekoppelt ist): der Lauf hält an, es wird nichts gestartet, und das Ende sagt nie „Fertig“.</summary>
        public class HaltException : Exception { public HaltException(string text) : base(text) { } }

        /// <summary>Führt einen Schritt aus; ein Hinweis (kein automatischer Weg) ist kein Fehler. Liefert false nur bei einem Fehler.</summary>
        public bool Fuehre(Schritt s, Action<Schritt> geaendert)
        {
            // die Person hat „Abbrechen“ gewählt: kein weiterer Schritt beginnt
            if (abgebrochen) { s.Zustand = SchrittZustand.Fehler; s.Meldung = "Abgebrochen."; geaendert(s); return false; }
            // ohne Harness geht es nicht weiter, als wäre alles gut: was auf ihm aufbaut, beginnt nicht (Owner 24.12.2026)
            if (s.BrauchtHarness && !Harness.Belegt)
            {
                s.Zustand = SchrittZustand.Wartet; s.Meldung = "folgt, sobald der Harness eingerichtet ist"; geaendert(s);
                Log("[" + s.Id + "] nicht begonnen: der Harness fehlt", true);
                return true;
            }
            ArbeitBeginnt();
            // „Noch einmal“ führt einen gescheiterten Schritt der Verbindung wieder aus: sein früherer Fehler zählt dann nicht mehr
            if (s.Id == "koppeln" || s.Id == "startdatei" || s.Id == "start") { VerbindungFehler = ""; if (s.Id == "koppeln") KopplungFehlt = false; }
            s.Zustand = SchrittZustand.Laeuft; s.Meldung = ""; s.Prozent = 0; geaendert(s);
            // nur im Prüfmodus: die Person bricht eineinhalb Sekunden nach dem Beginn des genannten Schritts ab (wie „Abbrechen“ im Fenster)
            if (Probe && s.Id == (Environment.GetEnvironmentVariable("RW_INSTALLER_ABBRUCH_BEI_SCHRITT") ?? "-"))
            {
                int nachMs;
                if (!int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_ABBRUCH_NACH_MS") ?? "", out nachMs) || nachMs < 0) nachMs = 1500;
                Thread abbruch = new Thread(delegate () { Thread.Sleep(nachMs); Console.WriteLine("[abbruch] die Person bricht ab"); AllesAbbrechen(); });
                abbruch.IsBackground = true; abbruch.Start();
            }
            // nur im Prüfmodus: ein Thread des Installers stürzt ab (eine Ausnahme, die niemand fängt), wie ein unerwarteter Fehler im Fenster; Programm.Absturz schreibt das Protokoll, beendet alle Prozesse und den Installer
            if (Probe && s.Id == (Environment.GetEnvironmentVariable("RW_INSTALLER_ABSTURZ_BEI_SCHRITT") ?? "-"))
            {
                Thread absturz = new Thread(delegate () { throw new InvalidOperationException("Absturz zum Test"); });
                absturz.IsBackground = true; absturz.Start();
                Thread.Sleep(30000);
            }
            aktuell = s;
            aenderung = geaendert;
            Kasten.Fortschritt = delegate (string satz, int prozent) { Melde(satz, prozent); };
            if (s.Aktion == null) { s.Zustand = SchrittZustand.Fertig; s.Prozent = 100; geaendert(s); return true; }
            try
            {
                string text = s.Aktion();
                s.Meldung = text ?? "";
                s.Prozent = 100;
                s.Zustand = SchrittZustand.Fertig;
            }
            catch (HinweisException h) { s.Zustand = SchrittZustand.Hinweis; s.Meldung = h.Message; }
            catch (HaltException h) { s.Zustand = SchrittZustand.Fehler; s.Meldung = h.Message; Firma.Halt = h.Message; }
            catch (Exception e) { s.Zustand = SchrittZustand.Fehler; s.Meldung = e.Message; }
            // ab der gelungenen Kopplung steht der Ordner fest (die Seiten davor sind schreibgeschützt)
            if (s.Id == "koppeln" && s.Zustand == SchrittZustand.Fertig) Gekoppelt = true;
            geaendert(s);
            Log("[" + s.Id + "] " + s.Zustand + (s.Meldung.Length > 0 ? ": " + s.Meldung : ""), true);
            // nach jedem Schritt steht in der Liste des Installierten, was bis hierher installiert ist (I4)
            ListeSchreiben();
            aktuell = null;
            // gescheiterte Kopplung oder gescheiterter Start der Verbindung: das Ende nennt es (der Harness kann ohne Kopplung nicht geladen werden)
            if (s.Zustand == SchrittZustand.Fehler && !s.Weich && (s.Id == "koppeln" || s.Id == "startdatei" || s.Id == "start"))
            {
                if (VerbindungFehler.Length == 0) VerbindungFehler = s.Meldung;
                if (s.Id == "koppeln") KopplungFehlt = true;
            }
            // ein weicher Schritt (Harness, Zusatzwerkzeug) hält den Lauf nie an
            return s.Zustand != SchrittZustand.Fehler || s.Weich;
        }

        void Melde(string satz, int prozent)
        {
            Schritt s = aktuell;
            Action<Schritt> a = aenderung;
            if (s == null) return;
            s.Meldung = satz; s.Prozent = prozent;
            if (a != null) a(s);
        }

        // ---- einzelne Schritte

        /// <summary>Node.js, Git oder GitHub CLI: laden, SHA-256 prüfen, in den Ordner der Person entpacken, Probeaufruf, PATH ergänzen (Prozess und dauerhaft).</summary>
        string WerkzeugInstallieren(Schritt s, string id)
        {
            Quelle q = Kasten.Finde(id);
            if (q == null) throw new Exception("Für " + id + " gibt es auf diesem Rechner keine Quelle. Wähle „Noch einmal“.");
            PlatzGemessen(Kasten.Wurzel, Werkzeugkasten.Bedarf(q.Art, q.Groesse));
            string temp = Path.Combine(Path.GetTempPath(), "rootwork-installer");
            string datei = Path.Combine(temp, Path.GetFileName(new Uri(q.Url).LocalPath));
            string ziel = Kasten.Ordner(id);
            Kasten.Lade(q.Url, datei, q.Groesse, q.Sha256, q.Titel);
            try
            {
                Melde(q.Titel + " wird entpackt …", 100);
                try
                {
                    if (q.Art == "zip") Kasten.EntpackeZip(datei, ziel);
                    else Kasten.EntpackeSelbstentpacker(datei, ziel);
                }
                // der Zielordner ist in Benutzung (ein laufendes node oder git, ein Virenscanner) oder der Platz ging aus: ein Satz mit dem Weg statt eines Systemtexts (Abschnitt 3.4 der Prüfung 23.11.2026)
                catch (UnauthorizedAccessException) { throw new Exception(EntpackenSatz(q.Titel, ziel)); }
                catch (IOException) { throw new Exception(EntpackenSatz(q.Titel, ziel)); }
            }
            finally { Werkzeugkasten.Weg(datei); TempAufraeumen(); }
            Werkzeugkasten.ProzessPfad(Kasten.PfadOrdner(id));
            string pruef = null;
            foreach (Werkzeug w in Voraussetzungen) if (w.Id == id) pruef = w.Pruefbefehl;
            LaufErgebnis r = Lauf(pruef, 30000, null);
            // ein frisch entpacktes Programm startet beim ersten Mal manchmal langsam (Virenscanner): bei einem Zeitlimit einmal nach einer Pause mit mehr Zeit noch einmal
            if (r.Exitcode == -1 && r.Ausgabe == "Zeitüberschreitung")
            {
                Log("Probeaufruf von " + q.Titel + " antwortet nicht innerhalb von 30 Sekunden; der Installer versucht es noch einmal mit mehr Zeit", false);
                SchlafeAbbrechbar(Probe ? 100 : 10000);
                r = Lauf(pruef, 90000, null);
            }
            // die Ausgabe des Programms steht im Protokoll (Lauf), nicht bei der Person
            if (!r.Ok) throw new Exception(q.Titel + " wurde entpackt, lässt sich aber nicht starten. Wähle „Noch einmal“.");
            string fassung = ErsteVersion(r.Ausgabe);
            // die Liste des Installierten (I4): diese eigene Kopie liegt im Ordner der Werkzeuge; das Deinstallieren löscht sie nur, wenn die Person es wählt
            ListeMerken("werkzeug", id, WerkzeugName(id), "installiert", fassung, new string[] { Kasten.Ordner(id) });
            string pfadFehler = PfadMerken(id == "git" ? Kasten.GitBash() : null, Kasten.PfadOrdner(id));
            if (pfadFehler != null) throw new HinweisException("installiert (" + fassung + "). " + pfadFehler);
            return "installiert (" + fassung + ")";
        }

        /// <summary>Misst den freien Platz; ließ er sich nicht messen (Netzlaufwerk), steht das im Protokoll (der Installer prüft dann nichts).</summary>
        void PlatzGemessen(string ordner, long bedarf)
        {
            if (!Werkzeugkasten.PlatzPruefen(ordner, bedarf)) Log("Der freie Platz auf dem Laufwerk von " + ordner + " ließ sich nicht messen; der Installer prüft ihn nicht", false);
        }

        static string EntpackenSatz(string titel, string ziel)
        {
            return titel + " ließ sich nicht entpacken, weil der Ordner " + ziel + " in Benutzung ist oder der Platz nicht reicht. Schließe Fenster und Programme, in denen " + titel + " läuft, prüfe den freien Platz und wähle „Noch einmal“.";
        }

        /// <summary>Löscht einen Ordner mit allem darin, auch schreibgeschützte Dateien (git legt seine Objekte schreibgeschützt an); Fehler halten nie auf.</summary>
        static void RekursivLoeschen(string ordner)
        {
            try
            {
                if (!Directory.Exists(ordner)) return;
                foreach (string f in Directory.GetFiles(ordner, "*", SearchOption.AllDirectories)) { try { File.SetAttributes(f, FileAttributes.Normal); } catch (Exception) { } }
                Directory.Delete(ordner, true);
            }
            catch (Exception) { }
        }

        /// <summary>Ein eigener, frisch angelegter Ordner des Installers im Temp-Ordner (%TEMP%\rootwork-installer\&lt;name&gt;); was von einem früheren Lauf darin liegt (der Installer wurde beendet), wird zuerst gelöscht. Leer, wenn sich der Ordner nicht anlegen lässt (dann gilt der Temp-Ordner der Person).</summary>
        public static string EigenesTemp(string name)
        {
            try
            {
                string ordner = Path.Combine(Path.GetTempPath(), "rootwork-installer", name);
                RekursivLoeschen(ordner);
                Directory.CreateDirectory(ordner);
                return ordner;
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Wartet, bis die Zeit um ist oder die Person abbricht (Schritte von 100 Millisekunden).</summary>
        static void SchlafeAbbrechbar(int ms)
        {
            DateTime ende = DateTime.UtcNow.AddMilliseconds(ms);
            while (!abgebrochen && DateTime.UtcNow < ende) Thread.Sleep(100);
        }

        /// <summary>Löscht den Arbeitsordner des Installers im Temp-Ordner (rootwork-installer), wenn nichts mehr darin liegt: der Installer lässt dort nichts zurück.</summary>
        static void TempAufraeumen()
        {
            LeerLoeschen(Path.Combine(Path.GetTempPath(), "rootwork-installer"));
        }

        /// <summary>Ergänzt den dauerhaften Suchpfad der Person. Darf der Installer ihn nicht ändern (eine Richtlinie sperrt die Registry), liefert die Methode einen Satz für die Person (das Werkzeug läuft für den Installer trotzdem, der Suchpfad dieses Prozesses ist ergänzt); sonst null.</summary>
        string PfadMerken(string gitBash, string[] ordner)
        {
            try { Kasten.PfadDauerhaft(ordner, gitBash != null && File.Exists(gitBash) ? gitBash : null); return null; }
            catch (UnauthorizedAccessException) { return PfadSperreSatz(); }
            catch (System.Security.SecurityException) { return PfadSperreSatz(); }
        }

        string PfadSperreSatz()
        {
            Log("Der dauerhafte Suchpfad dieses Windows-Kontos ließ sich nicht ändern (gesperrt)", false);
            return "Der Installer darf in den Einstellungen dieses Windows-Kontos nichts eintragen (eine Richtlinie sperrt das). Er findet das Werkzeug selbst; andere Programme finden es nicht von allein.";
        }

        /// <summary>Claude Code: Version und Prüfsumme aus dem Manifest von downloads.claude.ai, die native Programmdatei laden und prüfen, dann `claude.exe install` (der offizielle Weg, wie install.ps1; kein Node, keine Adminrechte).</summary>
        /// <summary>Der Ordner mit dem Befehl claude kommt in den Suchpfad (dieser Prozess und dauerhaft, ohne Adminrechte); geladen wird nichts.</summary>
        string ClaudePfadErgaenzen(string ordner)
        {
            string fehler = PfadMerken(null, new string[] { ordner });
            Werkzeugkasten.ProzessPfad(new string[] { ordner });
            if (fehler != null) throw new HinweisException("hinzugefügt (" + ordner + ") für den Installer. " + fehler);
            return "hinzugefügt (" + ordner + ")";
        }

        string ClaudeInstallieren(Schritt s, bool aktualisieren)
        {
            string plattform = Rechner.IstArm64 ? "win32-arm64" : "win32-x64";
            string basis = Kasten.ClaudeBasis.TrimEnd('/');
            string version = Werkzeugkasten.Text(basis + "/latest", 30000).Trim();
            if (!Regex.IsMatch(version, "^\\d+\\.\\d+\\.\\d+$")) throw new Exception("Der Installer konnte die aktuelle Version von Claude Code nicht lesen (unerwartete Antwort von downloads.claude.ai). Wähle „Noch einmal“.");
            ClaudeNeueste = version;
            Dictionary<string, object> manifest = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 }.DeserializeObject(Werkzeugkasten.Text(basis + "/" + version + "/manifest.json", 30000)) as Dictionary<string, object>;
            Dictionary<string, object> plattformen = manifest != null && manifest.ContainsKey("platforms") ? manifest["platforms"] as Dictionary<string, object> : null;
            Dictionary<string, object> eintrag = plattformen != null && plattformen.ContainsKey(plattform) ? plattformen[plattform] as Dictionary<string, object> : null;
            string summe = eintrag != null && eintrag.ContainsKey("checksum") ? Convert.ToString(eintrag["checksum"]).ToLowerInvariant() : "";
            if (!Regex.IsMatch(summe, "^[a-f0-9]{64}$")) throw new Exception("Für Claude Code auf diesem Rechner fehlt die Angabe, mit der sich die Datei prüfen lässt. Es wurde nichts geladen. Wähle „Noch einmal“.");
            long groesse = eintrag.ContainsKey("size") ? Convert.ToInt64(eintrag["size"]) : 0;
            string temp = Path.Combine(Path.GetTempPath(), "rootwork-installer");
            PlatzGemessen(temp, 3 * (groesse > 0 ? groesse : ClaudeRichtwert));
            string datei = Path.Combine(temp, "claude-" + version + "-" + plattform + ".exe");
            Kasten.Lade(basis + "/" + version + "/" + plattform + "/claude.exe", datei, groesse, summe, "Claude Code " + version);
            bool zeitlimit = false;
            try
            {
                if (Probe && Environment.GetEnvironmentVariable("RW_INSTALLER_OHNE_CLAUDE_INSTALL") == "1")
                {
                    PfadMerken(null, new string[] { Werkzeugkasten.ClaudeOrdner() });
                    return "geladen und gegen das Manifest geprüft (Prüfmodus: nicht eingerichtet)";
                }
                Melde("Claude Code wird eingerichtet …", 100);
                LaufErgebnis r = Lauf("\"" + datei + "\" install", ZeitlimitMs(10, "RW_INSTALLER_CLAUDE_ZEITLIMIT_SEK"), null);
                // das Zeitlimit beendet den ganzen Prozessbaum (Lücke 4); ob die Einrichtung vorher schon fertig war, misst der Installer danach selbst (nie das Zeitlimit allein entscheidet)
                zeitlimit = r.Exitcode == -1 && r.Ausgabe == "Zeitüberschreitung";
                if (r.Exitcode == ExitAbgebrochen) throw new Exception("Die Einrichtung von Claude Code wurde abgebrochen.");
                if (zeitlimit) Log("Die Einrichtung von Claude Code dauerte länger als erlaubt und wurde mit allen Kindprozessen beendet; der Installer misst, ob Claude Code trotzdem da ist", false);
                // Exitcode und Ausgabe stehen im Protokoll (Lauf), nicht bei der Person
                else if (!r.Ok) throw new Exception("Die Einrichtung von Claude Code ist fehlgeschlagen. Wähle „Noch einmal“.");
            }
            finally { Werkzeugkasten.Weg(datei); TempAufraeumen(); }
            string pfadFehler = PfadMerken(null, new string[] { Werkzeugkasten.ClaudeOrdner() });
            Werkzeugkasten.ProzessPfad(new string[] { Werkzeugkasten.ClaudeOrdner() });
            LaufErgebnis v = Lauf("claude --version", 30000, null);
            if (zeitlimit && (!v.Ok || ErsteVersion(v.Ausgabe).Length == 0 || !MindestensVersion(ErsteVersion(v.Ausgabe), version)))
                throw new Exception("Die Einrichtung von Claude Code hat zu lange gedauert und wurde beendet. Wähle „Noch einmal“; der Installer misst dann zuerst neu, was da ist.");
            if (!v.Ok) throw new Exception("Claude Code ist eingerichtet, lässt sich aber noch nicht starten. Wähle „Noch einmal“; der Installer misst dann neu.");
            // die Liste des Installierten (I4): neu eingerichtet heißt „installiert“ (mit den zwei Orten des offiziellen Weges); ein nur aktualisiertes Claude Code war schon da und steht seit der Prüfliste als „vorhanden“ in der Liste
            if (!aktualisieren) ListeMerken("werkzeug", "claude", WerkzeugName("claude"), "installiert", ErsteVersion(v.Ausgabe), Installierliste.ClaudeOrte());
            if (pfadFehler != null) throw new HinweisException((aktualisieren ? "aktualisiert" : "installiert") + " (" + ErsteVersion(v.Ausgabe) + "). " + pfadFehler);
            string ist = ErsteVersion(v.Ausgabe);
            string wort = aktualisieren ? "aktualisiert" : "installiert";
            // Nachprüfung: meldet der Befehl nicht die Version, die gerade eingerichtet wurde, steht eine ältere Datei vorn im Suchpfad (ein Hinweis, kein Abbruch)
            if (ist.Length > 0 && !MindestensVersion(ist, version))
            {
                string wo = ErsterTreffer("claude");
                throw new HinweisException(wort + ", aber der Befehl claude meldet noch die Version " + ist + " (neueste: " + version + "). Windows startet zuerst eine ältere Datei" + (wo.Length > 0 ? ": " + wo : "") + ".");
            }
            return wort + " (" + ist + ")";
        }

        string VerbindungLaden()
        {
            Directory.CreateDirectory(VerbindungOrdner);
            string ziel = Path.Combine(VerbindungOrdner, Programm);
            string neu = ziel + ".neu";
            string manifest;
            byte[] daten;
            // mit Zeitlimit (früher ein WebClient ohne eigenes Limit), mit bis zu drei Versuchen (Netz.Bytes) und über den Proxy mit der Windows-Anmeldung der Person; reißt die Verbindung beim Lesen ab, kommt derselbe Satz statt des Systemtexts
            try
            {
                manifest = Netz.Text(Plan.Seite + "/ai-helper/manifest.json", 60000);
                daten = Netz.Bytes(Plan.Seite + "/ai-helper/" + Programm, 120000);
            }
            catch (WebException) { throw new Exception(SatzVerbindungNichtGeladen); }
            catch (IOException) { throw new Exception(SatzVerbindungNichtGeladen); }
            try
            {
                Dictionary<string, object> m = new JavaScriptSerializer().DeserializeObject(manifest) as Dictionary<string, object>;
                string soll = m != null && m.ContainsKey("sha256") ? Convert.ToString(m["sha256"]).ToLowerInvariant() : "";
                string ist;
                using (SHA256 sha = SHA256.Create()) ist = BitConverter.ToString(sha.ComputeHash(daten)).Replace("-", "").ToLowerInvariant();
                if (soll.Length != 64 || ist != soll) throw new Exception("Die geladene Datei stimmt nicht mit der Angabe von Rootwork überein. Sie wurde nicht benutzt. Wähle „Noch einmal“; hilft das nicht, melde dich bei der Leitung von Rootwork.");
                File.WriteAllBytes(neu, daten);
                if (File.Exists(ziel)) File.Delete(ziel);
                File.Move(neu, ziel);
            }
            // die Datei ließ sich nicht ablegen (ein Programm hält sie offen, der Platz reicht nicht): ein Satz mit dem Weg statt des Systemtexts
            catch (UnauthorizedAccessException) { throw new Exception(SatzVerbindungNichtAbgelegt); }
            catch (IOException) { throw new Exception(SatzVerbindungNichtAbgelegt); }
            finally
            {
                try { if (File.Exists(neu)) File.Delete(neu); } catch (Exception) { }
            }
            return "geladen";
        }

        const string SatzVerbindungNichtGeladen = "Die Verbindung ließ sich nicht von Rootwork laden. Prüfe das Internet und versuche es noch einmal.";
        const string SatzVerbindungNichtAbgelegt = "Die Verbindung ließ sich nicht im Ordner des Harness ablegen. Schließe Programme, die diese Datei offen halten, prüfe den freien Platz und wähle „Noch einmal“.";

        /// <summary>Lädt die Werkzeug-Maschine von der Seite (Manifest mit SHA-256, dann die Datei), prüft sie und legt sie neben die Verbindung. Jeder Fehler ist ein Hinweis, nie ein Abbruch: ohne Maschine bleibt die Auswahl der Zusatzwerkzeuge leer, alles andere läuft.</summary>
        string MaschineLaden()
        {
            MaschineBereit = false;
            MaschineHinweis = "";
            string ziel = MaschineDatei;
            string neu = ziel + ".neu";
            try
            {
                Directory.CreateDirectory(VerbindungOrdner);
                string manifest;
                byte[] daten;
                try
                {
                    manifest = Netz.Text(Plan.Seite + Maschine.Pfad + "manifest.json", 60000);
                    daten = Netz.Bytes(Plan.Seite + Maschine.Pfad + Maschine.Datei, 120000);
                }
                catch (WebException)
                {
                    throw new Exception("Die Installation der Zusatzwerkzeuge ließ sich nicht von Rootwork laden. Prüfe das Internet und starte den Installer noch einmal, wenn du Zusatzwerkzeuge möchtest.");
                }
                catch (IOException)
                {
                    throw new Exception("Die Installation der Zusatzwerkzeuge ließ sich nicht von Rootwork laden. Prüfe das Internet und starte den Installer noch einmal, wenn du Zusatzwerkzeuge möchtest.");
                }
                Dictionary<string, object> m = new JavaScriptSerializer().DeserializeObject(manifest) as Dictionary<string, object>;
                string soll = m != null && m.ContainsKey("sha256") ? Convert.ToString(m["sha256"]).ToLowerInvariant() : "";
                string ist;
                using (SHA256 sha = SHA256.Create()) ist = BitConverter.ToString(sha.ComputeHash(daten)).Replace("-", "").ToLowerInvariant();
                long groesse;
                bool laengeFalsch = m != null && m.ContainsKey("size") && long.TryParse(Convert.ToString(m["size"]), out groesse) && groesse != daten.Length;
                if (soll.Length != 64 || ist != soll || laengeFalsch) throw new Exception("Die geladene Datei für die Zusatzwerkzeuge stimmt nicht mit der Angabe von Rootwork überein. Sie wurde nicht benutzt. Wähle „Noch einmal“ oder starte den Installer noch einmal; hilft das nicht, melde dich bei der Leitung von Rootwork.");
                File.WriteAllBytes(neu, daten);
                if (File.Exists(ziel)) File.Delete(ziel);
                File.Move(neu, ziel);
            }
            catch (Exception e)
            {
                MaschineHinweis = e.Message;
                throw new HinweisException(e.Message);
            }
            finally
            {
                try { if (File.Exists(neu)) File.Delete(neu); } catch (Exception) { }
            }
            MaschineBereit = true;
            return "geladen";
        }

        /// <summary>Lädt die Werkzeug-Maschine noch einmal von Rootwork (Knopf „Noch einmal laden“ auf der Seite „Werkzeuge“, wenn das Netz beim ersten Mal weg war). Wahr, wenn sie jetzt bereit ist; sonst steht der Grund in MaschineHinweis.</summary>
        public bool MaschineNeuLaden()
        {
            ArbeitBeginnt();
            try { MaschineLaden(); }
            catch (Exception) { }
            Log("[werkzeuge-laden] erneut: " + (MaschineBereit ? "geladen" : MaschineHinweis), false);
            return MaschineBereit;
        }

        // ---- Zusatzwerkzeuge über die Maschine

        static string Anfuehrung(string pfad) { return "\"" + pfad + "\""; }

        /// <summary>Schreibt die Auswahl aus der Nutzlast (`[{ "id": "comfyui", "vorgabe": true }]`) in eine Datei für die Maschine; die Rezepte stecken in der Maschine, Code und Schlüssel nie hier.</summary>
        string AuswahlSchreiben()
        {
            List<Dictionary<string, object>> liste = new List<Dictionary<string, object>>();
            foreach (AuswahlEintrag a in Plan.Auswahl) liste.Add(new Dictionary<string, object> { { "id", a.Id }, { "vorgabe", a.Vorgabe } });
            string ordner = Path.Combine(Path.GetTempPath(), "rootwork-installer");
            Directory.CreateDirectory(ordner);
            string datei = Path.Combine(ordner, "auswahl.json");
            File.WriteAllText(datei, new JavaScriptSerializer().Serialize(liste), new UTF8Encoding(false));
            return datei;
        }

        /// <summary>`pruefen` (ids == null) oder `installieren --ids a,b`: ruft die Maschine auf und liest jede Zeile ihrer Ausgabe sofort. ereignis bekommt jedes Ereignis (typ rechner, werkzeug, schritt, ende) auf dem Thread der Ausgabe.</summary>
        public MaschinenLauf MaschineAufrufen(string verb, List<string> ids, Action<Dictionary<string, object>> ereignis)
        {
            MaschinenLauf lauf = new MaschinenLauf();
            if (!MaschineBereit || !File.Exists(MaschineDatei)) { lauf.Fehler = MaschineHinweis.Length > 0 ? MaschineHinweis : "Die Installation der Zusatzwerkzeuge ist nicht geladen."; lauf.Exitcode = -3; return lauf; }
            string auswahl = null;
            try
            {
                auswahl = AuswahlSchreiben();
                string zeile = "node " + Anfuehrung(MaschineDatei) + " " + verb + " --auswahl " + Anfuehrung(auswahl) + (ids != null ? " --ids " + string.Join(",", ids.ToArray()) : "") + (LogDatei.Length > 0 ? " --protokoll " + Anfuehrung(LogDatei) : "");
                // pruefen darf nicht lange dauern (Messungen und winget); installieren lädt große Dateien
                int timeout = ids == null ? 10 * 60 * 1000 : 90 * 60 * 1000;
                LaufErgebnis r = Lauf(zeile, timeout, VerbindungOrdner, delegate (string z)
                {
                    Dictionary<string, object> d = Maschine.Zeile(z);
                    if (d == null) return;
                    lock (lauf) Maschine.Aufnehmen(lauf, d);
                    if (ereignis != null) ereignis(d);
                });
                lauf.Exitcode = r.Exitcode;
                if (r.Fehlt) lauf.Fehler = "Node.js lässt sich nicht starten.";
                else if (r.Exitcode == -1) lauf.Fehler = "Die Installation der Zusatzwerkzeuge hat zu lange gedauert und wurde abgebrochen.";
                else if (r.Exitcode != 0)
                {
                    string aus = (r.Ausgabe ?? "").Replace("\r", " ").Replace("\n", " ");
                    foreach (string z in (r.Ausgabe ?? "").Split('\n')) if (Maschine.Zeile(z) == null && z.Trim().Length > 0) { aus = z.Trim(); break; }
                    // Exitcode und Rohausgabe nur ins Protokoll; die Person liest den Satz, der Weg steht daneben
                    Log("[werkzeuge] Exitcode " + r.Exitcode + (aus.Length > 0 ? ": " + (aus.Length > 160 ? aus.Substring(0, 160) : aus) : ""), false);
                    lauf.Fehler = "Die Installation der Zusatzwerkzeuge meldet einen Fehler.";
                }
                else if (verb == "installieren" && lauf.Ende == null) lauf.Fehler = "Die Installation der Zusatzwerkzeuge hat kein Ende gemeldet.";
                else if (verb == "pruefen" && lauf.Werkzeuge.Count == 0) lauf.Fehler = "Die Prüfung der Zusatzwerkzeuge hat nichts gemeldet.";
            }
            catch (Exception e) { lauf.Fehler = "Die Zusatzwerkzeuge ließen sich nicht starten: " + e.Message; lauf.Exitcode = -2; }
            finally { Werkzeugkasten.Weg(auswahl); TempAufraeumen(); }
            if (lauf.Fehler.Length > 0) Log("[werkzeuge] Fehler: " + lauf.Fehler, true);
            return lauf;
        }

        /// <summary>Die Programmliste von Windows: die echte, im Prüfmodus nur der Probe-Zweig der Registry (nie die echte Liste dieses Rechners).</summary>
        List<ProgrammEintrag> ProgrammlisteLesen()
        {
            if (!Probe) return Programmliste.Lies(null);
            return Kasten.RegistrySchluessel == "Environment" ? new List<ProgrammEintrag>() : Programmliste.Lies(Kasten.RegistrySchluessel);
        }

        /// <summary>D10: meldet die Maschine ein Werkzeug als „moeglich“ oder „geht_nicht“, steht es aber in der Programmliste von Windows (der Anzeigename enthält den Namen des Rezepts), gilt es als schon installiert und bekommt keinen Haken.</summary>
        void ProgrammlisteAnwenden(MaschinenLauf lauf)
        {
            List<ProgrammEintrag> liste = null;
            foreach (MaschinenWerkzeug w in lauf.Werkzeuge)
            {
                if (w.Zustand != "moeglich" && w.Zustand != "geht_nicht") continue;
                if (liste == null) liste = ProgrammlisteLesen();
                ProgrammEintrag e = Programmliste.Finde(liste, w.Anzeigename);
                if (e == null) continue;
                w.Zustand = "installiert";
                w.Fassung = e.Version;
                w.AusProgrammliste = true;
                // „<Name> <Version>“; steht die Version schon im Namen („Video2X Qt6 version 6.4.0“), kommt sie nicht noch einmal dazu
                w.Satz = "Schon installiert (in der Windows-Programmliste: " + e.Name + (e.Version.Length > 0 && e.Name.IndexOf(e.Version, StringComparison.OrdinalIgnoreCase) < 0 ? " " + e.Version : "") + ").";
            }
        }

        public MaschinenLauf WerkzeugePruefen(Action<Dictionary<string, object>> ereignis)
        {
            MaschinenLauf lauf = MaschineAufrufen("pruefen", null, ereignis);
            ProgrammlisteAnwenden(lauf);
            foreach (MaschinenWerkzeug w in lauf.Werkzeuge) Log("[werkzeug] " + w.Id + ": " + w.Zustand + (w.AnzeigeSatz.Length > 0 ? ": " + w.AnzeigeSatz : ""), true);
            // die Liste des Installierten (I4, Regel 1 der Schnittstelle: „Ein Werkzeug, das die Prüfliste schon fand, bekommt vorhanden“): was die Prüfung schon installiert vorfand, war vor dem Installer da.
            // Ein Werkzeug, das ein Lauf selbst installiert hat, bleibt „installiert“ (ListeMerken und Installierliste.FuehreZusammen stufen nie zurück). Gemessen 03.12.2026 am Rechner des Owners: ohne diese Zeile hießen
            // ComfyUI, LightCraft und PhotoCraft beim Deinstallieren „unbekannt“, obwohl der Installer sie als „Schon installiert“ gemessen hatte.
            foreach (MaschinenWerkzeug w in lauf.Werkzeuge) if (w.Zustand == "installiert") ListeMerken("werkzeug", w.Id, w.Anzeigename, "vorhanden", w.Fassung, null);
            ListeSchreiben();
            return lauf;
        }

        public MaschinenLauf WerkzeugeInstallieren(List<string> ids, Action<Dictionary<string, object>> ereignis)
        {
            Log("[werkzeuge] installieren: " + string.Join(",", ids.ToArray()), true);
            MaschinenLauf lauf = MaschineAufrufen("installieren", ids, ereignis);
            foreach (MaschinenSchritt s in lauf.Schritte) Log("[schritt] " + s.Id + ": " + s.Zustand + (s.Satz.Length > 0 ? ": " + s.Satz : ""), true);
            // die Liste des Installierten (I4): jedes Werkzeug (und jede Voraussetzung), das die Maschine fertig installiert hat
            foreach (MaschinenSchritt s in lauf.Schritte) if (s.Fertig) ListeMerken("werkzeug", s.Id, s.Titel.Length > 0 ? s.Titel : s.Id, "installiert", "", null);
            ListeSchreiben();
            return lauf;
        }

        // Anmeldungen: GitHubAngemeldet, ClaudeAngemeldet, GhKonto, GhAnmeldungStarten und Anmelden stehen oben bei den Konten im Harness-Ordner.

        /// <summary>Die Kopplung ist am Netz gescheitert, nicht am Code: der Code wurde nie verbraucht, ein zweiter Versuch („Noch einmal“) kann gelingen.</summary>
        public bool KopplungNetzFehler;

        /// <summary>Die Einstellungen des Hilfsprogramms, wie `status` sie vor den Änderungen dieses Laufs gemeldet hat (null, wenn sie sich nicht lesen ließen).</summary>
        Dictionary<string, object> konfigVorher;
        /// <summary>Hat dieser Lauf Einstellungen geändert, die die laufende Verbindung erst beim nächsten Start liest (Claude Code, Autostart, Adresse für Aktualisierungen, Ordner)?</summary>
        bool einstellungGeaendert;
        /// <summary>Die Verbindung lief schon, als der Installer Einstellungen geändert hat: sie kennt sie erst nach einem Neustart (die Zusammenfassung sagt es).</summary>
        public bool VerbindungNeustart;
        public const string SatzVerbindungNeustart = "Die Verbindung lief schon und übernimmt die Einstellungen von eben erst nach einem Neustart. Melde dich in Windows ab und wieder an, oder starte den Rechner neu.";

        static bool WahrIn(Dictionary<string, object> d, string schluessel)
        {
            object o;
            return d != null && d.TryGetValue(schluessel, out o) && o is bool && (bool)o;
        }

        /// <summary>Kann die Seite „Verbinden“ nach einem Fehler noch einmal laufen („Noch einmal“)? Ja, wenn die Kopplung am Netz scheiterte (der Code gilt weiter) oder die Kopplung gelang und danach nur die Startdatei oder der Start der Verbindung scheiterte; nie nach einem Halt und nie nach einem ungültigen Code.</summary>
        public bool VerbindenWiederholbar { get { return Firma.Halt.Length == 0 && (KopplungNetzFehler || (Gekoppelt && !KopplungFehlt)); } }

        /// <summary>Der Satz, wenn `pair` scheitert: ist Rootwork von diesem Rechner aus nicht erreichbar, heißt es so (der Code gilt weiter, Prüfung 23.11.2026, Abschnitt 3.6), sonst „abgelaufen oder ungültig“.</summary>
        string PairFehlerSatz()
        {
            List<string> adressen = new List<string>();
            foreach (string a in new string[] { Plan.Seite, Plan.Url })
            {
                Uri u;
                if (!string.IsNullOrEmpty(a) && Uri.TryCreate(a, UriKind.Absolute, out u)) adressen.Add(u.GetLeftPart(UriPartial.Authority) + "/");
            }
            foreach (NetzErgebnis n in Netz.PruefeAlle(adressen, 10000))
            {
                if (n.Erreichbar) continue;
                KopplungNetzFehler = true;
                Log("Kopplung: Rootwork ist nicht erreichbar (" + n.Host + "); der Code wurde nicht verbraucht", false);
                return "Rootwork ist von diesem Rechner aus gerade nicht erreichbar. " + n.Satz + " Der Code gilt weiter (er wurde nicht verbraucht): Prüfe das Internet und wähle „Noch einmal“.";
            }
            return "Der Code ist abgelaufen oder ungültig. Klicke in Rootwork noch einmal auf den Installer und öffne die neue Datei.";
        }

        string Koppeln()
        {
            KopplungNetzFehler = false;
            LaufErgebnis status = Lauf("node " + Programm + " status", 60000, VerbindungOrdner);
            konfigVorher = KonfigAus(status.Ausgabe);
            if (status.Fehlt) throw new Exception("Node.js lässt sich nicht starten, darum kann die Verbindung nicht geprüft werden. Öffne ein neues Fenster und starte den Installer noch einmal.");
            // ein schon gekoppelter Rechner wird nie neu gekoppelt (der Code gilt einmal): die Datei des Hilfsprogramms ist in der Grundinstallation schon durch die aktuelle ersetzt.
            // Ein Gerät, das in Rootwork getrennt wurde („Rootwork: Gerät getrennt“ in der Ausgabe von status), gilt als nicht gekoppelt und koppelt mit dem neuen Code.
            bool getrennt = status.Ausgabe.IndexOf("Gerät getrennt", StringComparison.OrdinalIgnoreCase) >= 0;
            if (getrennt || status.Ausgabe.IndexOf("nicht gekoppelt", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                // der Code gilt in Rootwork nur eine Zeit (die Datei nennt sie, wenn Rootwork sie mitgibt): ist sie um, scheitert pair sicher; der Satz sagt es gleich, ohne dass der Installer es bei Rootwork versucht
                if (Plan.Abgelaufen(DateTime.UtcNow)) { Log("Kopplung: der Code in der Datei ist abgelaufen (gilt bis " + Plan.GueltigBis.ToString("yyyy-MM-dd HH:mm") + " UTC); pair wird nicht aufgerufen", false); throw new Exception(Nutzlast.SatzCodeAbgelaufen); }
                LaufErgebnis pair = Lauf("node " + Programm + " pair " + Plan.Code + " --url " + Plan.Url + " --key " + Plan.Key, 120000, VerbindungOrdner);
                if (!pair.Ok) throw new Exception(PairFehlerSatz());
                // der Bereich des Rechners kommt von Rootwork (der Server entscheidet, nie der Modus der Datei): direkt nach dem Koppeln lesen, vor der Startdatei und dem Start der Verbindung
                string bereich = BereichNachKoppeln(pair.Ausgabe);
                Firma.Bereich = bereich;
                HaltWennBereichNichtPasst(bereich, true);
                LaufErgebnis cfg = Lauf("node " + Programm + " config --set updateOrigin=" + Plan.Seite, 60000, VerbindungOrdner);
                if (!cfg.Ok) throw new Exception("Die Adresse für Aktualisierungen ließ sich nicht speichern.");
                string eltern = ElternOrdner(HarnessOrdner);
                if (!string.Equals(eltern, ElternOrdner(Environment.ExpandEnvironmentVariables(Plan.VorgabeOrdner)), StringComparison.OrdinalIgnoreCase))
                {
                    // die Person hat im Installer einen anderen Ordner gewählt: das Programm legt ihn lokal fest, Rootwork setzt weiter nur den Namen (harnessFolder, siehe tools/ai-helper)
                    if (!Regex.IsMatch(eltern, "^[A-Za-z0-9 ._/\\\\:~-]{1,200}$") || eltern.IndexOf("..", StringComparison.Ordinal) >= 0) throw new Exception("Der gewählte Ordner enthält Zeichen, die nicht erlaubt sind. Wähle einen einfacheren Pfad.");
                    LaufErgebnis ord = Lauf("node " + Programm + " config --set \"harnessFolder=" + eltern + "\"", 60000, VerbindungOrdner);
                    if (!ord.Ok) throw new Exception("Der gewählte Ordner ließ sich nicht speichern.");
                }
                return (getrennt ? "gekoppelt (das Gerät war in Rootwork getrennt)" : "gekoppelt") + (bereich == "firma" ? " (Firmenrechner)" : "");
            }
            // schon gekoppelt: der Bereich steht in der Ausgabe von status (fehlt er, gilt wie im Hilfsprogramm Person)
            string vorhanden = BereichAus(status.Ausgabe);
            if (vorhanden.Length == 0) vorhanden = "person";
            Firma.Bereich = vorhanden;
            HaltWennBereichNichtPasst(vorhanden, false);
            EinstellungenAbgleichen(status.Ausgabe);
            return "war schon gekoppelt" + (vorhanden == "firma" ? " (Firmenrechner)" : "");
        }

        /// <summary>Die Einstellungen des Hilfsprogramms aus der Ausgabe von `status` oder `config` (sie beginnen mit der Konfiguration als JSON); null, wenn sich keine lesen lässt.</summary>
        public static Dictionary<string, object> KonfigAus(string ausgabe)
        {
            string text = ausgabe ?? "";
            int a = text.IndexOf('{');
            if (a < 0) return null;
            int tiefe = 0;
            bool inText = false;
            for (int i = a; i < text.Length; i++)
            {
                char c = text[i];
                if (inText) { if (c == '\\') i++; else if (c == '"') inText = false; continue; }
                if (c == '"') inText = true;
                else if (c == '{') tiefe++;
                else if (c == '}' && --tiefe == 0)
                {
                    try { return new JavaScriptSerializer().DeserializeObject(text.Substring(a, i - a + 1)) as Dictionary<string, object>; }
                    catch (Exception) { return null; }
                }
            }
            return null;
        }

        static string OrdnerVergleich(string pfad)
        {
            return (pfad ?? "").Trim().Replace('/', '\\').TrimEnd('\\').ToLowerInvariant();
        }

        /// <summary>Ein Rechner, der schon gekoppelt ist (der Code gilt nur einmal, der Installer koppelt nie neu), behält seine Einstellungen von damals. Brach ein früherer Lauf zwischen `pair` und den Einstellungen ab, fehlt die Adresse für Aktualisierungen (updateOrigin): die Verbindung aktualisiert sich dann nie (Prüfung 24.11.2026, Abschnitt 9.4).
        /// Wählt die Person diesmal einen anderen Ordner (oder wieder den von Rootwork), kennt Rootwork den Harness dort nicht, solange harnessFolder auf den Ordner von damals zeigt. Der Installer liest beides aus der Ausgabe von `status` und setzt nur, was dort steht und abweicht; nennt die Ausgabe den Schlüssel nicht, ändert er nichts.
        /// Ein Zwischenordner („Harness“, „Harness-2“ …) des gewählten Elternordners bleibt, wie er ist: ihn setzt das Laden des Harness selbst (HarnessOrdnerMerken).</summary>
        void EinstellungenAbgleichen(string statusAusgabe)
        {
            Dictionary<string, object> c = KonfigAus(statusAusgabe);
            if (c == null) return;
            object o;
            if (c.TryGetValue("updateOrigin", out o) && (o == null || Convert.ToString(o).Trim().Length == 0))
            {
                LaufErgebnis cfg = Lauf("node " + Programm + " config --set updateOrigin=" + Plan.Seite, 60000, VerbindungOrdner);
                if (cfg.Ok) einstellungGeaendert = true;
                Log("Einstellung nachgetragen: die Adresse für Aktualisierungen fehlte -> " + (cfg.Ok ? "ok" : "fehlgeschlagen"), false);
            }
            if (!c.TryGetValue("harnessFolder", out o)) return;
            string jetzt = o == null ? "" : Convert.ToString(o).Trim();
            string eltern = ElternOrdner(HarnessOrdner);
            bool andererOrdner = !string.Equals(eltern, ElternOrdner(Environment.ExpandEnvironmentVariables(Plan.VorgabeOrdner)), StringComparison.OrdinalIgnoreCase);
            string soll = andererOrdner ? eltern : "";
            if (OrdnerVergleich(jetzt) == OrdnerVergleich(soll)) return;
            string vergleichJetzt = OrdnerVergleich(jetzt), vergleichEltern = OrdnerVergleich(eltern);
            if (vergleichJetzt.StartsWith(vergleichEltern + "\\", StringComparison.Ordinal) && Regex.IsMatch(vergleichJetzt.Substring(vergleichEltern.Length + 1), "^harness(-[0-9]+)?$")) return;
            if (soll.Length > 0 && (!Regex.IsMatch(soll, "^[A-Za-z0-9 ._/\\\\:~-]{1,200}$") || soll.IndexOf("..", StringComparison.Ordinal) >= 0)) return;
            LaufErgebnis ord = Lauf("node " + Programm + " config --set \"harnessFolder=" + (soll.Length > 0 ? soll : "null") + "\"", 60000, VerbindungOrdner);
            if (ord.Ok) einstellungGeaendert = true;
            Log("Einstellung nachgetragen: der Ordner für den Harness (" + (soll.Length > 0 ? "der gewählte" : "wieder der von Rootwork") + ") -> " + (ord.Ok ? "ok" : "fehlgeschlagen"), false);
        }

        /// <summary>Der Bereich des Rechners (vom Server, nie aus der Datei) muss zum Modus passen, sonst hält der Installer an und startet nichts: ein Firmen-Installer auf einem Rechner der Person (frisch mit einem falschen Code gekoppelt oder schon als Person verbunden) und der Installer der Person auf einem Firmenrechner (kein Harness unter dem Namen einer Person, K3).</summary>
        void HaltWennBereichNichtPasst(string bereich, bool frischGekoppelt)
        {
            if (Plan.IstFirma && bereich != "firma") throw new HaltException(frischGekoppelt ? SatzKeinFirmenCode : SatzSchonPerson);
            if (!Plan.IstFirma && bereich == "firma") throw new HaltException(SatzFirmenrechnerPerson);
        }

        static readonly Regex BereichMuster = new Regex("\"scope\"\\s*:\\s*\"(person|firma)\"");

        /// <summary>Der Bereich aus der Ausgabe von `config` oder `status` des Hilfsprogramms (beide beginnen mit der Konfiguration als JSON, darin steht „scope“); leer, wenn er fehlt.</summary>
        public static string BereichAus(string ausgabe)
        {
            Match m = BereichMuster.Match(ausgabe ?? "");
            return m.Success ? m.Groups[1].Value : "";
        }

        /// <summary>Liest den Bereich, den `pair` gerade in die Konfiguration geschrieben hat (`config` ohne Einstellung gibt sie aus, ohne Netz und ohne Prüfung). Fehlt „scope“ dort, entscheidet die Zeile von `pair` („Gekoppelt als NAME (Firmengerät).“).</summary>
        string BereichNachKoppeln(string pairAusgabe)
        {
            LaufErgebnis c = Lauf("node " + Programm + " config", 60000, VerbindungOrdner);
            string b = c.Ok ? BereichAus(c.Ausgabe) : "";
            if (b.Length > 0) return b;
            return (pairAusgabe ?? "").IndexOf("(Firmengerät)", StringComparison.Ordinal) >= 0 ? "firma" : "person";
        }

        // ---- Firmenrechner: einrichten und „bereit“ messen

        /// <summary>Schaltet ein, was das Hilfsprogramm zum Abholen von Aufträgen auf einem Firmenrechner verlangt (Einstellungen; die Bereitschaft misst es selbst: Schalter an, Claude Code da, Anmeldung gültig): den Schalter für Claude Code (mit --yes, das Hilfsprogramm verlangt es) und den Autostart. Das Token läuft nie durch den Installer.
        /// Vom Aufruf mit --yes steht nur der Exitcode im Protokoll, nie seine Ausgabe (K2): der Installer gibt keinen Satz des Hilfsprogramms zu Konten oder Schlüsseln weiter.</summary>
        string FirmaEinrichten()
        {
            // der Schritt läuft auch noch einmal („Noch einmal“, erneuter Besuch von „Verbinden“): ein Fehler von vorhin zählt dann nicht mehr
            Firma.EinrichtenFehler = string.Empty;
            AgentAnmeldungUebertragen();
            // stand Claude Code oder der Autostart vorher nicht an, ändert dieser Schritt etwas, das eine schon laufende Verbindung erst beim Start liest
            if (konfigVorher != null && !(WahrIn(konfigVorher, "useClaudeCode") && WahrIn(konfigVorher, "autostart"))) einstellungGeaendert = true;
            try
            {
                LaufErgebnis erlaubnis = LaufNurExitcode("node " + Programm + " config --set useClaudeCode=true --yes", 60000, VerbindungOrdner);
                if (!erlaubnis.Ok) throw new Exception("Die Erlaubnis für Claude Code ließ sich auf diesem Rechner nicht speichern. Starte den Installer noch einmal.");
                LaufErgebnis autostart = Lauf("node " + Programm + " config --set autostart=true", 60000, VerbindungOrdner);
                if (!autostart.Ok) throw new Exception("Der Autostart ließ sich auf diesem Rechner nicht einschalten. Starte den Installer noch einmal.");
            }
            catch (Exception e)
            {
                Firma.EinrichtenFehler = e.Message;
                throw;
            }
            return "eingerichtet";
        }

        /// <summary>Firmenrechner: liegt die Claude-Anmeldung des Agenten im Ordner, den der Harness für den Agenten nennt (pfade.claudeDir, im Harness-Ordner), und ist es ein anderer als der des Installers, bekommt die Verbindung diesen Ordner als ihre Einstellung firmConfigDir
        /// (rootwork-ai-helper.mjs, firmAccountDirs: auf einem Firmengerät mit firmConfigDir läuft Claude Code mit &lt;firmConfigDir&gt;\claude). Verbindung und Runner benutzen dann dieselbe Claude-Anmeldung, statt dass zwei Kopien nebeneinander erneuert werden und
        /// auseinanderlaufen. Liegt dort keine Anmeldung, bleibt die Verbindung bei ihrem Konto im Harness-Ordner (sonst wäre sie danach nicht mehr angemeldet). Welcher Ordner es ist, steht erst fest, wenn der Harness den Agenten eingerichtet hat (RunnerPruefen); da läuft die Verbindung meist schon
        /// und liest die Einstellung erst beim nächsten Start (VerbindungNeustart). Scheitert der Aufruf, steht es im Protokoll; der Schritt bleibt eingerichtet.</summary>
        void VerbindungClaudeOrdner()
        {
            string claude = HarnessAnmeldeOrdner("claude");
            if (claude.Length == 0 || !string.Equals(Path.GetFileName(claude.TrimEnd('\\', '/')), "claude", StringComparison.OrdinalIgnoreCase)) return;
            if (!File.Exists(Path.Combine(claude, ".credentials.json"))) return;
            string ordner = Path.GetDirectoryName(claude.TrimEnd('\\', '/'));
            if (string.IsNullOrEmpty(ordner)) return;
            string bisher = verbindungClaude.Length > 0 ? verbindungClaude : konfigVorher != null ? Maschine.T(konfigVorher, "firmConfigDir") : "";
            // ohne eigene Einstellung arbeitet die Verbindung mit dem Konto, in dem auch der Installer anmeldet
            if (GleicherPfad(bisher.Length > 0 ? bisher : Path.GetDirectoryName(EigenerKontoOrdner("claude")), ordner)) return;
            LaufErgebnis r = LaufNurExitcode("node " + Programm + " config --set " + Anfuehrung("firmConfigDir=" + ordner), 60000, VerbindungOrdner);
            Log("Verbindung und Runner auf dieselbe Claude-Anmeldung gestellt (config firmConfigDir) -> " + (r.Ok ? "ok" : "Exitcode " + r.Exitcode), false);
            if (!r.Ok) return;
            verbindungClaude = ordner;
            if (VerbindungLaeuftSchon()) VerbindungNeustart = true;
        }

        /// <summary>Der Ordner, den die Verbindung in diesem Lauf als firmConfigDir bekommen hat; leer, solange der Installer nichts geändert hat.</summary>
        string verbindungClaude = "";

        /// <summary>Liest `status` und merkt sich, ob der Rechner als Firmenrechner bereit ist („Firmengerät: bereit“) oder warum nicht („Firmengerät: nicht eingerichtet. &lt;Grund&gt;“). Der Installer misst das selbst; ohne diese Zeile gilt der Rechner nicht als bereit.</summary>
        public void FirmaStandLesen()
        {
            // eine Anmeldung, die die Person gerade auf der Seite des Agenten gemacht hat, liegt im Ordner des Harness: erst abgleichen, dann misst das Hilfsprogramm im eigenen Ordner
            AgentAnmeldungUebertragen();
            Firma.Gemessen = true; Firma.Bereit = false; Firma.Grund = "";
            // status prüft die Anmeldung bei Claude mit einem kleinen echten Aufruf: das kann eine halbe Minute dauern
            LaufErgebnis st = Lauf("node " + Programm + " status", 4 * 60 * 1000, VerbindungOrdner);
            if (st.Fehlt) { Firma.Grund = "Node.js lässt sich nicht starten, darum konnte der Stand des Rechners nicht gelesen werden. Starte den Rechner neu und öffne den Installer noch einmal."; return; }
            if (st.Exitcode == -1) { Firma.Grund = "Die Prüfung des Rechners hat zu lange gedauert. Starte den Installer noch einmal."; return; }
            foreach (string z in (st.Ausgabe ?? "").Split('\n'))
            {
                string zeile = z.Trim();
                if (!zeile.StartsWith("Firmengerät:", StringComparison.Ordinal)) continue;
                // der Protokolleintrag von Lauf zeigt nur den Anfang der Ausgabe (die Konfiguration): die Zeile selbst steht hier
                Log("[firma] status: " + zeile, false);
                string rest = zeile.Substring("Firmengerät:".Length).Trim();
                if (rest == "bereit") { Firma.Bereit = true; return; }
                const string nicht = "nicht eingerichtet";
                if (rest.StartsWith(nicht, StringComparison.Ordinal)) rest = rest.Substring(nicht.Length).TrimStart('.', ' ');
                Firma.Grund = rest.Length > 0 ? OhneBefehl(Schwaerze(rest)) : "Der Rechner nennt keinen Grund. Starte den Installer noch einmal.";
                return;
            }
            Firma.Grund = "Der Rechner meldet seinen Stand als Firmenrechner nicht. Starte den Installer noch einmal.";
        }

        /// <summary>Ein Grund aus `status` kann einen Befehl nennen („Bitte mit `claude auth login` anmelden.“): Personen sehen nie einen Befehl (K2). Sätze mit Befehl fallen weg wie in Rootwork (personReason in FirmDevicePairCard.tsx) und im Mac-Skript; dann sagt der Installer den Weg.</summary>
        static string OhneBefehl(string grund)
        {
            string[] saetze = Regex.Split(grund, "(?<=[.!?])\\s+");
            List<string> bleiben = new List<string>();
            foreach (string s in saetze) if (s.IndexOf('`') < 0 && s.IndexOf("auth login", StringComparison.OrdinalIgnoreCase) < 0) bleiben.Add(s);
            if (bleiben.Count == saetze.Length) return grund;
            if (bleiben.Count == 0) bleiben.Add("Claude ist auf diesem Rechner nicht angemeldet.");
            return string.Join(" ", bleiben.ToArray()) + " Starte den Installer noch einmal und melde den Agenten bei Claude an.";
        }

        string FirmaBereitPruefen()
        {
            Melde("Der Rechner wird geprüft …", 50);
            FirmaStandLesen();
            if (Firma.Bereit) return "bereit";
            // die Verbindung steht, aber der Rechner holt noch keine Aufträge: kein Abbruch, das Ende nennt den Grund
            throw new HinweisException("noch nicht bereit. " + Firma.Grund);
        }

        // ---- Runner (Teil 2, Abschnitt 9 der Vorgaben, nach der Anweisung des Owners vom 16.11.2026: „einmal auf Installieren klicken“, keine Befehle für die Person): der Installer ruft den Bereich runner des Harness auf (einrichten, werkzeuge, einschalten, stand) und tut, was dabei offen bleibt, selbst:
        // die Werkzeuge des Rechners, die Anmeldungen des Agenten (die Person bestätigt im Browser) und das Einschalten der geplanten Aufgabe (nur auf Wunsch, vorbelegt an). Er zeigt nie einen Befehl.

        /// <summary>Was der Installer beim letzten Aufruf des Befehls gelesen hat; null, wenn die Datei keinen Block runner trägt oder der Schritt nicht lief.</summary>
        public RunnerErgebnis Runner;

        public const int RunnerZeitlimitMinuten = 30;
        public const int WerkzeugeZeitlimitMinuten = 10;
        /// <summary>Ob der Installer am Ende die geplante Aufgabe einschaltet (der Haken auf der Seite „Anmeldungen des Agenten“, vorbelegt an).</summary>
        public bool RunnerEinschaltenGewuenscht = true;

        /// <summary>Ein Argument nach den Windows-Regeln (C# 5 kennt kein ArgumentList): in Anführungszeichen, nie mit einem Anführungszeichen im Wert (der Wert käme aus einer geprüften Nutzlast), Rückstriche am Ende verdoppelt, damit sie das schließende Anführungszeichen nicht entwerten. Umlaute und Leerzeichen gehen so als EIN Argument durch.</summary>
        public static string Quote(string wert)
        {
            if (wert == null || wert.IndexOf('"') >= 0) throw new ArgumentException("Ein Wert mit einem Anführungszeichen wird nie als Argument übergeben.");
            int rueck = 0;
            for (int i = wert.Length - 1; i >= 0 && wert[i] == '\\'; i--) rueck++;
            return "\"" + wert + new string('\\', rueck) + "\"";
        }

        int ZeitlimitMs(int minuten, string probeVariable)
        {
            int sek = minuten * 60;
            if (Probe)
            {
                // nur im Prüfmodus: ein kurzes Zeitlimit, damit ein Test den Abbruch (taskkill auf den Prozessbaum) belegen kann
                int n;
                if (int.TryParse(Environment.GetEnvironmentVariable(probeVariable) ?? "", out n) && n > 0) sek = n;
            }
            return sek * 1000;
        }

        string HarnessWurzel { get { return HarnessOrdner.Length > 3 ? HarnessOrdner.TrimEnd('\\', '/') : HarnessOrdner; } }

        // Sätze, die der Installer selbst gemessen hat und die der Befehl nicht kennt (zum Beispiel: die geplante Aufgabe ließ sich nicht einschalten); sie stehen im Abschnitt zum Runner und bleiben über jeden Aufruf des Befehls hinweg
        readonly Dictionary<string, string> runnerZusatz = new Dictionary<string, string>();

        void ZusatzSetzen(string schluessel, string satz)
        {
            if (satz == null) runnerZusatz.Remove(schluessel); else runnerZusatz[schluessel] = satz;
            if (Runner != null) Runner.Zusatz = new List<string>(runnerZusatz.Values);
        }

        /// <summary>Ein Aufruf von „runner einrichten“ (für den Schritt und nach jeder Handlung des Installers, die den Stand ändert): legt an, was fehlt, die geplante Aufgabe immer ausgeschaltet, und meldet je Schritt den Zustand. Zeitlimit 30 Minuten, bei Ablauf endet der ganze Prozessbaum.
        /// Ins Protokoll kommen der Exitcode und je Schritt die Id mit dem Zustand, nie die Argumente. Liefert das Ergebnis und merkt es sich in Runner.</summary>
        public RunnerErgebnis RunnerPruefen()
        {
            RunnerErgebnis r = RunnerPruefenRoh();
            // der Zugang des Agenten zu Rootwork (Paket 259; Owner 08.11.2026: „Ich muss bei GitHub nie ein Token eingeben.“): meldet der Befehl, dass die Datei mit dem Lesetoken fehlt, legt das Hilfsprogramm sie aus der Kopplung dieses Firmenrechners an (die Person tut nichts); danach misst der Befehl noch einmal
            if (r.Stufe == RunnerErgebnis.StufeErgebnis && r.Status("lesetoken") == "offen" && ZugangAusKopplungAnlegen(r)) r = RunnerPruefenRoh();
            Runner = r;
            // nennt der Befehl die Ordner der Anmeldungen (pfade.ghDir, pfade.claudeDir), gelten ab jetzt diese: die Anmeldung des Agenten wird dorthin übernommen und die Umgebung umgestellt
            AgentAnmeldungUebertragen();
            VerbindungClaudeOrdner();
            // Gegenprüfung 24.11.2026, Befund 54.2: nennt der Harness einen Ordner für die Anmeldungen oder das Lesetoken außerhalb seines Ordners, misst er dort, während der Installer nur im Harness-Ordner anmeldet (Owner 24.11.2026: nie außerhalb):
            // die Seite ist dann nicht grün, und die Zusammenfassung sagt es mit einem festen Satz statt „Starte den Installer noch einmal“ (ein neuer Lauf änderte nichts)
            r.OrdnerAusserhalb = AnmeldeOrdnerAusserhalb(r);
            OrdnerAusserhalb = r.OrdnerAusserhalb;
            ZusatzSetzen("ordner-aussen", r.OrdnerAusserhalb ? RunnerSaetze.SatzOrdnerAusserhalb : null);
            if (r.OrdnerAusserhalb) Log("Der Harness nennt einen Ordner für Anmeldungen oder Lesetoken außerhalb seines Ordners; der Installer legt dort nichts ab", false);
            // weiß der Installer nicht, wo der Harness die Anmeldung des Agenten ablegt, kann er sie nicht öffnen: ein Satz ohne Befehl
            foreach (string art in new string[] { "gh", "claude" })
            {
                string schluessel = "anmeldung-" + art;
                bool offenOhneOrdner = r.Stufe == RunnerErgebnis.StufeErgebnis && r.Status(schluessel) == "offen" && KontoOrdner(art).Length == 0;
                ZusatzSetzen(schluessel, offenOhneOrdner ? "Der Installer kann sich nicht beim " + (art == "gh" ? "GitHub" : "Claude") + "-Konto des Agenten anmelden: Dieser Harness sagt ihm nicht, wo er die Anmeldung ablegt." : null);
            }
            r.Zusatz = new List<string>(runnerZusatz.Values);
            return r;
        }

        /// <summary>Nennt der Harness einen Ordner für die Anmeldungen des Agenten oder eine Datei für das Lesetoken außerhalb seines Ordners? Nur auf einem Firmenrechner mit Agent.</summary>
        public bool OrdnerAusserhalb;

        bool AnmeldeOrdnerAusserhalb(RunnerErgebnis r)
        {
            if (!AgentModus || r == null || r.Stufe != RunnerErgebnis.StufeErgebnis || platz.Length == 0) return false;
            foreach (string p in new string[] { r.GhDir, r.ClaudeDir, r.LesetokenDatei })
                if (p.Length > 0 && !ImHarnessOrdner(p)) return true;
            return false;
        }

        /// <summary>Hat der Installer in diesem Lauf schon versucht, den Zugang des Agenten zu Rootwork aus der Kopplung anzulegen?</summary>
        bool zugangVersucht;
        /// <summary>Hat die Zusammenfassung dem Zugang des Agenten schon den zweiten Versuch gegeben?</summary>
        bool zugangNachgeholt;

        /// <summary>Der Zugang des Agenten zu den Grenzen seiner Läufe aus der Kopplung dieses Firmenrechners (Paket 259): das Hilfsprogramm ab Version 1.11.0 legt die Datei mit dem Lesetoken, die der Harness liest, aus seinem Gerätegeheimnis an, nachdem Rootwork das Gerät angenommen hat (Unterbefehl runner-zugang). Ein älteres Hilfsprogramm, ein Rechner ohne Kopplung als Firmengerät oder eine Funktion in Rootwork, die das Gerät noch nicht kennt, ergeben einen Exitcode ungleich 0: dann bleibt der Satz in der Zusammenfassung („Dem Agenten fehlt noch der Zugang zu Rootwork …“). Ins Protokoll kommt nur der Exitcode, nie eine Ausgabe.</summary>
        bool ZugangAusKopplungAnlegen(RunnerErgebnis r)
        {
            if (!Plan.IstFirma || Plan.Runner == null || r.LesetokenDatei.Length == 0) return false;
            // das Lesetoken ist ein Zugang: der Installer legt es nur im Harness-Ordner an, nie außerhalb (Befund 54.2)
            if (!ImHarnessOrdner(r.LesetokenDatei)) { Log("Zugang des Agenten aus der Kopplung: nicht angelegt, der Harness nennt eine Datei außerhalb seines Ordners", false); return false; }
            string helfer = Path.Combine(VerbindungOrdner, Programm);
            if (!File.Exists(helfer)) return false;
            // ein Versuch je Lauf des Installers: dass das Gerät angenommen wird, hängt nicht von den Anmeldungen ab, die danach kommen
            if (zugangVersucht) return false;
            zugangVersucht = true;
            string argumente = Quote(helfer) + " runner-zugang --datei " + Quote(r.LesetokenDatei) + " --grenzen-url " + Quote(Plan.Runner.GrenzenUrl) + " --board " + Quote(Plan.Runner.Board);
            LaufErgebnis l = StarteProzess(new ProcessStartInfo("node", argumente), 90 * 1000, null, null, true);
            Log("Zugang des Agenten aus der Kopplung -> Exitcode " + l.Exitcode + (l.Fehlt ? " (Programm nicht gefunden)" : ""), false);
            return !l.Fehlt && l.Exitcode == 0;
        }

        /// <summary>Der Satz für eine Zeile, die der Befehl des Harness auf der Fehlerausgabe meldet: ein fester Satz je Art, nie der Text der Zeile (er kann Adressen, Pfade und Konten nennen).</summary>
        static string RunnerFortschrittSatz(string zeile)
        {
            string z = (zeile ?? "").TrimStart();
            if (z.StartsWith("klone", StringComparison.OrdinalIgnoreCase)) return "Das Projekt wird geladen (das kann einige Minuten dauern) …";
            return "Der Agent wird eingerichtet …";
        }

        RunnerErgebnis RunnerPruefenRoh()
        {
            AgentAnmeldungUebertragen();
            RunnerAngaben a = Plan.Runner;
            if (!Harness.Belegt) return new RunnerErgebnis { Board = a.Board, Stufe = RunnerErgebnis.StufeHarnessFehlt };
            // der Runner sucht die Git-Bash nur unter Program Files: der Installer legt sie nach RootworkKI\werkzeuge\git und hat sie in der Registry vermerkt; hier auch im eigenen Prozess, den der Befehl erbt
            Werkzeugkasten.GitBashImProzess(Kasten.GitBash());
            // Fortschritt (Lücke 10): der Befehl meldet auf der Fehlerausgabe, was er tut (zum Beispiel den Klon); der Installer zeigt davon nur einen festen Satz, nie die Zeile selbst (sie kann Pfade nennen), und alle 20 Sekunden die Zeit
            DateTime beginn = DateTime.UtcNow;
            string letzterSatz = "Der Agent wird eingerichtet (das Projekt wird geladen, das kann einige Minuten dauern) …";
            RunnerErgebnis r;
            using (new System.Threading.Timer(delegate
            {
                int min = (int)(DateTime.UtcNow - beginn).TotalMinutes;
                Melde(letzterSatz + (min >= 1 ? " Seit " + min + (min == 1 ? " Minute" : " Minuten") + "." : ""), 35);
            }, null, 20000, 20000))
            {
                HarnessAntwort h = HarnessBefehl("Runner einrichten", "runner einrichten --board " + Quote(a.Board) + " --projekt-repo " + Quote(a.ProjektRepo) + " --konto " + Quote(a.Konto) + " --grenzen-url " + Quote(a.GrenzenUrl) + " --zweig " + Quote(a.Zweig),
                    ZeitlimitMs(RunnerZeitlimitMinuten, "RW_INSTALLER_RUNNER_ZEITLIMIT_SEK"), delegate (string z) { letzterSatz = RunnerFortschrittSatz(z); Melde(letzterSatz, 35); });
                r = RunnerErgebnis.Aus(h);
                if (r.Stufe == RunnerErgebnis.StufeAbgelehnt) r.Grund = HarnessGrund(h, "Der Harness hat keinen Grund genannt.");
            }
            r.Board = a.Board;
            foreach (RunnerSchritt s in r.Schritte) Log("[runner] " + s.Id + ": " + s.Status, true);
            return r;
        }

        /// <summary>Der Schritt „Runner vorbereiten“ (weich): ruft den Befehl auf und merkt sich das Ergebnis. Was der Runner noch braucht, tut der Installer in den nächsten Schritten und auf der Seite „Anmeldungen des Agenten“; hier steht nur ein Satz zum Zustand (nie „läuft“).</summary>
        string RunnerVorbereiten()
        {
            Melde("Der Agent wird eingerichtet (das Projekt wird geladen, das kann einige Minuten dauern) …", 30);
            RunnerErgebnis r = RunnerPruefen();
            switch (r.Stufe)
            {
                case RunnerErgebnis.StufeHarnessFehlt: throw new HinweisException("Der Harness fehlt: der Agent wird erst danach eingerichtet.");
                case RunnerErgebnis.StufeDateiFehlt: throw new HinweisException("Dieser Harness kann den Agenten noch nicht einrichten.");
                case RunnerErgebnis.StufeZeitlimit: throw new Exception("Die Vorbereitung hat zu lange gedauert und wurde abgebrochen.");
                case RunnerErgebnis.StufeStartFehler: throw new Exception("Node.js lässt sich nicht starten.");
                case RunnerErgebnis.StufeKeinJson: throw new Exception("Der Harness hat nicht verständlich geantwortet.");
                case RunnerErgebnis.StufeAbgelehnt: throw new Exception(r.Grund);
            }
            if (r.NichtAngemeldet) throw new HinweisException("wartet auf die Anmeldung beim GitHub-Konto des Agenten");
            if (r.ExitCode == 0) return "geprüft";
            throw new HinweisException("nicht eingerichtet; die Zusammenfassung nennt den Stand");
        }

        /// <summary>Der Schritt „Werkzeuge des Rechners“ (weich): fehlen python3, jq oder pgrep (der Harness meldet voraussetzungen offen), lässt der Installer sie vom Harness installieren („runner werkzeuge“, Zeitlimit 10 Minuten) und misst danach noch einmal.</summary>
        string RunnerWerkzeuge()
        {
            RunnerErgebnis r = Runner;
            if (r == null || r.Stufe != RunnerErgebnis.StufeErgebnis) throw new HinweisException("folgt, sobald der Agent eingerichtet ist");
            if (!r.WerkzeugeOffen) { ZusatzSetzen("werkzeuge", null); return r.Status("voraussetzungen") == "ok" ? "sind da" : "nichts zu tun"; }
            Melde("Die Programme für den Agenten werden installiert (das kann einige Minuten dauern) …", 40);
            HarnessBefehl("Werkzeuge des Rechners", "runner werkzeuge", ZeitlimitMs(WerkzeugeZeitlimitMinuten, "RW_INSTALLER_WERKZEUGE_ZEITLIMIT_SEK"));
            Melde("Der Installer misst, ob die Werkzeuge jetzt da sind …", 90);
            RunnerPruefen();
            if (Runner.Status("voraussetzungen") == "ok") { ZusatzSetzen("werkzeuge", null); return "installiert"; }
            ZusatzSetzen("werkzeuge", "Die Programme für den Agenten sind nicht alle installiert.");
            throw new HinweisException("nicht alle installiert");
        }

        /// <summary>Der Ordner, in dem der alte Harness die Anmeldungen der Firma führte (firm.firmConfigDir in seiner Datei .rootwork-harness.local.json, %HARNESS% durch den Harness-Ordner ersetzt): nur, damit sich der Agent beim Wechsel nicht neu anmelden muss (AlteOrte). Leer, wenn die Datei fehlt oder der Wert nicht taugt.</summary>
        string AltesFirmenprofil()
        {
            try
            {
                string datei = Path.Combine(Wurzel(), ".rootwork-harness.local.json");
                if (!File.Exists(datei)) return "";
                Dictionary<string, object> d = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(datei, Encoding.UTF8)) as Dictionary<string, object>;
                Dictionary<string, object> f = d != null && d.ContainsKey("firm") ? d["firm"] as Dictionary<string, object> : null;
                string roh = f != null && f.ContainsKey("firmConfigDir") ? f["firmConfigDir"] as string : null;
                if (string.IsNullOrEmpty(roh) || roh.Length > 260) return "";
                string wurzel = Wurzel().TrimEnd('\\', '/');
                string s = Regex.Replace(roh, "%HARNESS%", delegate (Match m) { return wurzel; }, RegexOptions.IgnoreCase);
                s = Environment.ExpandEnvironmentVariables(s).Replace('/', '\\');
                // die Kurzform des Harness (.accounts\<Konto>) liegt unter seiner Wurzel
                if (Regex.IsMatch(s, "^\\.accounts\\\\[^\\\\]+\\\\?$", RegexOptions.IgnoreCase)) s = Path.Combine(wurzel, s);
                if (s.IndexOf('"') >= 0 || s.IndexOf('%') >= 0 || !Path.IsPathRooted(s)) return "";
                return s;
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Das Fenster der Anmeldung bei Claude, solange es offen ist (sonst null): wer die Seite verlässt oder abbricht, beendet es samt Kindprozessen (Lücke 8: früher blieb es verwaist offen).</summary>
        Process sichtbaresFenster;

        /// <summary>Beendet das offene Fenster der Anmeldung bei Claude (nur dieses eigene), wenn die Person die Seite verlässt.</summary>
        public void ClaudeAnmeldungBeenden()
        {
            Process p = sichtbaresFenster;
            if (p == null) return;
            try { if (!p.HasExited) { BaumBeenden(p.Id); if (!p.HasExited) p.Kill(); } } catch (Exception) { }
            Log("Fenster der Anmeldung beendet, weil die Person die Seite verlassen hat", false);
        }

        /// <summary>Startet einen Prozess, wartet bis zu maxSekunden und liefert seinen Exitcode (-1: nicht beendet, -2: ließ sich nicht starten, ExitAbgebrochen: abgebrochen); ins Protokoll kommt nur der Name und der Exitcode, nie die Ausgabe. Einen Prozess, der nach der Zeit noch läuft, beendet der Installer nicht (die Person kann das Fenster noch benutzen); „Abbrechen“ und das Verlassen der Seite beenden ihn.</summary>
        int StarteSichtbar(ProcessStartInfo psi, int maxSekunden, string name)
        {
            int exit = -2;
            if (abgebrochen) return ExitAbgebrochen;
            try
            {
                using (Process p = Process.Start(psi))
                {
                    Vermerken(p);
                    sichtbaresFenster = p;
                    try
                    {
                        DateTime ende = DateTime.UtcNow.AddSeconds(Math.Max(1, maxSekunden));
                        bool fertig = false;
                        while (!fertig && !abgebrochen && DateTime.UtcNow < ende) fertig = p.WaitForExit(200);
                        if (abgebrochen && !fertig) exit = ExitAbgebrochen;
                        else if (!fertig) exit = -1;
                        else exit = p.ExitCode;
                    }
                    finally { sichtbaresFenster = null; Streichen(p); }
                }
            }
            catch (Exception) { exit = -2; }
            Log(name + " -> " + (exit == -1 ? "noch offen nach " + maxSekunden + " Sekunden" : exit == ExitAbgebrochen ? "abgebrochen" : "Exitcode " + exit), false);
            return exit;
        }

        /// <summary>Meldet im Ordner des Kontos an und wartet: bei GitHub mit dem Gerätecode (GhAnmeldungStarten, kein Anmeldebefehl von gh), bei Claude mit `claude auth login` und CLAUDE_CONFIG_DIR des Kontos in einem sichtbaren Fenster (der Browser öffnet sich von selbst; die Umgebungsvariable gilt nur für diesen Prozess).
        /// Der Installer sieht nie ein Passwort; das Token von GitHub geht nur nach hosts.yml im Ordner des Kontos. Liefert wahr, wenn die Anmeldung mit Exitcode 0 endet.</summary>
        public bool Anmelden(string art, int maxSekunden)
        {
            if (art != "gh" && art != "claude") return false;
            ArbeitBeginnt();
            string name = AgentModus ? "Anmeldung des Agenten (" + art + ")" : "Anmeldung (" + art + ")";
            if (art == "gh") return GhAnmeldenWarten(maxSekunden, name);
            string dir = KontoOrdner("claude");
            if (dir.Length == 0) return false;
            try { Directory.CreateDirectory(dir); } catch (Exception) { }
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c claude auth login");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = Probe;
            KontoUmgebung(psi, true);
            return StarteSichtbar(psi, maxSekunden, name) == 0;
        }

        bool GhAnmeldenWarten(int maxSekunden, string name)
        {
            GhGeraeteAnmeldung a = GhAnmeldungStarten(null, null);
            if (a == null) { Log(name + " -> ließ sich nicht starten", false); return false; }
            DateTime ende = DateTime.UtcNow.AddSeconds(Math.Max(1, maxSekunden));
            while (!a.Beendet && !abgebrochen && DateTime.UtcNow < ende) Thread.Sleep(100);
            int exit = a.Beendet ? a.Exitcode : -1;
            if (!a.Beendet) a.Stoppen();
            Log(name + " -> " + (exit == -1 ? "noch offen nach " + maxSekunden + " Sekunden" : "Exitcode " + exit), false);
            return exit == 0;
        }

        // ---- GitHub-Anmeldung ohne schwarzes Fenster und ohne gh (gemessen am Firmenrechner 23.11.2026, Protokoll installer-20261123-165703.log: drei Versuche, „noch offen nach 600 Sekunden“, Exitcode -1073741510 = Fenster geschlossen, wieder 600 Sekunden;
        // der Anmeldebefehl von gh wartete im Fenster auf Fragen und auf Enter, die Seite sagte davon nichts. Owner 23.11.2026: „Gucken, was da ist, scannen, Liste zum Installieren. Wenn irgendwas geklickt wird, muss er neu checken.“).
        // Seit Paket 69 (E1) führt der Installer den Gerätecode-Fluss von GitHub selbst aus (GitHubGeraetecode): er zeigt den Code, öffnet auf Wunsch die Seite und schreibt hosts.yml und config.yml in den Ordner des Kontos; der Windows-Tresor bleibt unberührt.
        // Kein festes Zeitlimit des Installers: der Code von GitHub gilt 15 Minuten, danach endet die Anmeldung von selbst.

        /// <summary>Eine laufende Anmeldung bei GitHub: der Code und die Adresse, sobald GitHub sie nennt; der Exitcode, wenn sie endet.</summary>
        public class GhGeraeteAnmeldung
        {
            public string Code = "";
            public string Adresse = "https://github.com/login/device";
            public volatile bool Beendet;
            /// <summary>0 angemeldet; 1 nicht zustande gekommen (Code abgelaufen, abgelehnt oder die Seite verlassen); 2 GitHub nicht erreichbar oder unerwartete Antwort; -3 läuft noch.</summary>
            public int Exitcode = -3;
            /// <summary>Ein Satz für die Person, wenn es nicht geklappt hat; sonst leer.</summary>
            public string Satz = "";
            /// <summary>Hat sich im Browser ein anderes Konto angemeldet als das erwartete (beim Agentenkonto), steht hier sein Name; geschrieben wurde dann nichts.</summary>
            public string AnderesKonto = "";
            public volatile bool Stopp;
            /// <summary>Beendet die Anmeldung (nur diese eigene), etwa wenn die Person die Seite verlässt oder die Anmeldung anders gelungen ist.</summary>
            public void Stoppen() { Stopp = true; }
        }

        /// <summary>Startet die Anmeldung bei GitHub im Hintergrund (Gerätecode, Ordner des Kontos): codeDa bekommt den Code, fertig den Exitcode (beides auf dem Thread der Anmeldung). Null, wenn der Ordner nicht bekannt ist. Ins Protokoll kommen nur Start, Exitcode und der Name des Kontos, nie der Code oder ein Token.</summary>
        public GhGeraeteAnmeldung GhAnmeldungStarten(Action<GhGeraeteAnmeldung> codeDa, Action<GhGeraeteAnmeldung> fertig)
        {
            ArbeitBeginnt();
            return GhAnmeldungImOrdner(KontoOrdner("gh"), "", "Anmeldung bei GitHub (Gerätecode)", codeDa, fertig);
        }

        /// <summary>Die Anmeldung per Gerätecode in einen bestimmten Ordner von gh. erwartet: der Name des Kontos, das sich anmelden soll (beim Agentenkonto); meldet sich im Browser ein anderes an, schreibt sie nichts und endet mit Exitcode 1 und einem Satz. Leer: jedes Konto gilt.</summary>
        GhGeraeteAnmeldung GhAnmeldungImOrdner(string dir, string erwartet, string name, Action<GhGeraeteAnmeldung> codeDa, Action<GhGeraeteAnmeldung> fertig)
        {
            if (dir.Length == 0) return null;
            GhGeraeteAnmeldung a = new GhGeraeteAnmeldung();
            Log(name + " gestartet", false);
            Thread t = new Thread(delegate ()
            {
                int exit = 2;
                try { exit = GhGeraetecodeAblauf(a, dir, codeDa, erwartet); }
                catch (Exception) { a.Satz = "Die Anmeldung bei GitHub ist nicht zustande gekommen. Versuche es noch einmal."; }
                a.Exitcode = exit;
                a.Beendet = true;
                Log(name + " -> Exitcode " + exit, false);
                if (fertig != null) { try { fertig(a); } catch (Exception) { } }
            });
            t.IsBackground = true;
            t.Start();
            return a;
        }

        int GhGeraetecodeAblauf(GhGeraeteAnmeldung a, string dir, Action<GhGeraeteAnmeldung> codeDa, string erwartet)
        {
            GitHubGeraetecode g = new GitHubGeraetecode();
            if (Probe) g.FuerProbe();
            g.Meldung = delegate (string satz) { Log(satz, false); };
            try
            {
                g.Anfordern();
                lock (a) { a.Code = g.Benutzercode; a.Adresse = g.Adresse; }
                if (codeDa != null) { try { codeDa(a); } catch (Exception) { } }
                string token = g.Warten(delegate { return a.Stopp || abgebrochen; });
                string login = g.KontoLesen(token);
                // das Agentenkonto: nur das Konto, das Rootwork nennt (im normalen Browserfenster ist meist das eigene Konto der Person angemeldet); ein anderes schreibt nichts, eine frühere Anmeldung bleibt
                if (erwartet.Length > 0 && !string.Equals(login, erwartet, StringComparison.OrdinalIgnoreCase))
                {
                    a.AnderesKonto = login;
                    a.Satz = AgentkontoSaetze.AnderesImBrowser(login, erwartet);
                    Log("Anmeldung bei GitHub: im Browser war ein anderes Konto angemeldet als das Agentenkonto, nichts geschrieben", false);
                    return 1;
                }
                GitHubGeraetecode.AnmeldungSchreiben(dir, g.Host, login, token);
                Log("Anmeldung bei GitHub: angemeldet als @" + login, false);
                return 0;
            }
            catch (GitHubGeraetecode.AnmeldeFehler e)
            {
                a.Satz = e.Message;
                Log("Anmeldung bei GitHub: " + e.Art, false);
                return e.Art == "netz" || e.Art == "antwort" ? 2 : 1;
            }
        }

        /// <summary>Gibt den Ordner des Kontos für ein anderes GitHub-Konto frei: nur die Datei hosts.yml in seinem Ordner wird entfernt, nie ein Abmelden durch gh (es fasste den Windows-Tresor an; Prüfung was-waere-wenn-2026-11-23.md, Lücke 6).</summary>
        public void GhAbmelden()
        {
            string dir = KontoOrdner("gh");
            if (dir.Length == 0) return;
            // die Person wechselt das Konto: eine Anmeldung von früher kommt nicht noch einmal zurück
            altGhVersucht = true; UebernommenSatz = "";
            string hosts = Path.Combine(dir, "hosts.yml");
            bool ok = true;
            try { if (File.Exists(hosts)) File.Delete(hosts); } catch (Exception) { ok = false; }
            Log("Anmeldung im Ordner des Kontos (gh) freigegeben -> " + (ok ? "ok" : "ließ sich nicht entfernen"), false);
        }

        /// <summary>Öffnet die Seite für den Code. privat: in einem privaten Fenster von Edge, wenn Edge da ist (der Agent ist dort noch nicht angemeldet, die Person meldet ihn an); sonst im Standardbrowser (dort ist die Person schon bei GitHub angemeldet).</summary>
        public static void GitHubSeiteOeffnen(string adresse, bool privat)
        {
            string url = adresse.StartsWith("https://github.com/", StringComparison.Ordinal) ? adresse : "https://github.com/login/device";
            if (privat)
            {
                foreach (string basis in new string[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") })
                {
                    if (string.IsNullOrEmpty(basis)) continue;
                    string edge = Path.Combine(basis, "Microsoft", "Edge", "Application", "msedge.exe");
                    if (!File.Exists(edge)) continue;
                    try { Process.Start(new ProcessStartInfo(edge, "--inprivate " + url) { UseShellExecute = false }); return; } catch (Exception) { }
                }
            }
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch (Exception) { }
        }

        // ---- Das Agentenkonto der Person (Konzept des Harness, Frage 11b in docs/konzept/brain-und-anwendungen.md; Anleitung harness/docs/agentenkonto-onboarding.md, Schritte 3 und 4; Owner 25.11.2026: „der installer muss beide Konten ausdrücklich abfragen“).
        // Auf dem Rechner einer Person liegen zwei GitHub-Konten im Harness-Ordner: das eigene (Konto person: Handarbeit, Zuweisen, Freigabe; der Installer trägt es in Rootwork ein) und das Agentenkonto (die eigenständigen Läufe von super-board).
        // Der Installer meldet das Agentenkonto mit einem eigenen Gerätecode in dem Ordner an, den der Harness dafür vorsieht (<Harness>\.accounts\agent\gh), lässt nur das Konto gelten, das Rootwork nennt,
        // und trägt es nach dem Laden des Harness dort als Konto agent ein. Den Namen des Agentenkontos bekommt der Harness bei der Einrichtung (HarnessEinrichtung). Der Firmenrechner hat ein Konto, den Agenten der Firma.

        /// <summary>Der Name des Konto-Ordners des Agentenkontos im Harness-Ordner.</summary>
        public const string AgentkontoSlug = "agent";

        /// <summary>Fragt der Installer auf diesem Rechner das Agentenkonto ab? Bei einer Person ja; der Firmenrechner hat den Agenten der Firma und keine Seite dafür.</summary>
        public bool AgentkontoGefragt { get { return Plan != null && !Plan.IstFirma && !Plan.OhneVerbindung; } }

        /// <summary>Der Name des Agentenkontos laut Rootwork (das verbundene Konto, sonst der Name nach der Regel der Organisation); leer, wenn Rootwork keinen nennt.</summary>
        public string AgentkontoName { get { return Plan == null ? "" : Plan.AgentKonto; } }

        /// <summary>Der Anmeldeordner des Agentenkontos: &lt;Harness&gt;\.accounts\agent\gh; leer vor der Ordnerwahl.</summary>
        public string AgentkontoOrdner { get { return platz.Length == 0 ? "" : Path.Combine(platz, KontenOrdnerName, AgentkontoSlug, "gh"); } }

        /// <summary>Der Name des Kontos, das im Anmeldeordner des Agentenkontos angemeldet ist (`gh api user --jq .login` mit diesem Ordner; nie ein Token); leer, wenn dort niemand angemeldet ist.</summary>
        public string AgentkontoAngemeldet()
        {
            string dir = AgentkontoOrdner;
            if (dir.Length == 0 || !GhBelegt(dir)) return "";
            GhOrdnerSichern(dir);
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c gh api user --jq .login");
            KontoUmgebung(psi, false);
            psi.EnvironmentVariables["GH_CONFIG_DIR"] = dir;
            LaufErgebnis r = StarteProzess(psi, 30000, null, null);
            string login = r.Exitcode == 0 ? (r.Ausgabe ?? "").Trim() : "";
            return Regex.IsMatch(login, "^[A-Za-z0-9-]{1,39}$") ? login : "";
        }

        /// <summary>Startet die Anmeldung des Agentenkontos (Gerätecode, sein Anmeldeordner, nur das Konto, das Rootwork nennt). Null, wenn der Ordner oder der Name fehlt.</summary>
        public GhGeraeteAnmeldung AgentkontoAnmeldungStarten(Action<GhGeraeteAnmeldung> codeDa, Action<GhGeraeteAnmeldung> fertig)
        {
            if (AgentkontoName.Length == 0) return null;
            ArbeitBeginnt();
            return GhAnmeldungImOrdner(AgentkontoOrdner, AgentkontoName, "Anmeldung des Agentenkontos bei GitHub (Gerätecode)", codeDa, fertig);
        }

        /// <summary>Im Prüfmodus: die Anmeldung des Agentenkontos starten und abwarten (mit dem Ersatz von GitHub). Liefert wahr, wenn sie gelungen ist.</summary>
        public bool AgentkontoAnmeldenWarten(int maxSekunden)
        {
            GhGeraeteAnmeldung a = AgentkontoAnmeldungStarten(null, null);
            if (a == null) return false;
            DateTime ende = DateTime.UtcNow.AddSeconds(Math.Max(1, maxSekunden));
            while (!a.Beendet && !abgebrochen && DateTime.UtcNow < ende) Thread.Sleep(100);
            if (!a.Beendet) a.Stoppen();
            return a.Beendet && a.Exitcode == 0;
        }

        /// <summary>Liegt im Anmeldeordner des Agentenkontos eine Anmeldung (hosts.yml mit Token)? Ist das so und lässt sich der Name trotzdem nicht lesen, ist die Anmeldung „nicht prüfbar“ (GitHub antwortete nicht, oder sie gilt nicht mehr), nicht „niemand angemeldet“.</summary>
        public bool AgentkontoBelegt()
        {
            string dir = AgentkontoOrdner;
            return dir.Length > 0 && GhBelegt(dir);
        }

        /// <summary>Der Stand des Agentenkontos nach dem Schritt „Agentenkonto eintragen“: ok, offen (niemand angemeldet), ungeprueft (eine Anmeldung liegt da, ihr Name ließ sich nicht lesen), anders (ein anderes Konto angemeldet), ohne-name (Rootwork nennt keines), fehler; leer, solange der Schritt nicht lief (ohne Harness beginnt er nicht).</summary>
        public string AgentkontoStand = "";
        /// <summary>Bei „anders“: der Name des angemeldeten Kontos.</summary>
        public string AgentkontoAnderes = "";

        /// <summary>Der Schritt nach dem Laden des Harness (nur bei einer Person): ist das Agentenkonto angemeldet und ist es das Konto aus Rootwork, trägt der Harness es als Konto agent ein. Sonst ein Hinweis; der Rest der Installation läuft weiter.</summary>
        string AgentkontoEinrichten()
        {
            AgentkontoAnderes = "";
            string name = AgentkontoName;
            if (name.Length == 0) { AgentkontoStand = "ohne-name"; throw new HinweisException(AgentkontoSaetze.OhneName); }
            string login = AgentkontoAngemeldet();
            if (login.Length == 0 && AgentkontoBelegt()) { AgentkontoStand = "ungeprueft"; throw new HinweisException(AgentkontoSaetze.Ungeprueft(name)); }
            if (login.Length == 0) { AgentkontoStand = "offen"; throw new HinweisException(AgentkontoSaetze.Offen(name)); }
            if (!string.Equals(login, name, StringComparison.OrdinalIgnoreCase)) { AgentkontoStand = "anders"; AgentkontoAnderes = login; throw new HinweisException(AgentkontoSaetze.Anders(login, name)); }
            if (!HarnessBefehl("Agentenkonto im Harness eintragen", "konto anlegen " + AgentkontoSlug + " --art agent --erwartet gh=" + name, 60000).Ok) { AgentkontoStand = "fehler"; throw new HinweisException(AgentkontoSaetze.Fehler(name)); }
            AgentkontoStand = "ok";
            return "eingetragen (@" + name + ")";
        }

        /// <summary>Der Satz der Zusammenfassung zum Agentenkonto (leer, wenn der Schritt nicht lief).</summary>
        public string AgentkontoSatz()
        {
            string name = AgentkontoName;
            switch (AgentkontoStand)
            {
                case "ok": return AgentkontoSaetze.Ok(name);
                case "offen": return AgentkontoSaetze.Offen(name);
                case "ungeprueft": return AgentkontoSaetze.Ungeprueft(name);
                case "anders": return AgentkontoSaetze.Anders(AgentkontoAnderes, name);
                case "ohne-name": return AgentkontoSaetze.OhneName;
                case "fehler": return AgentkontoSaetze.Fehler(name);
                default: return "";
            }
        }


        /// <summary>Die Anmeldung des Agenten und danach der Befehl noch einmal (er liest den Stand neu und holt nach, was nur die Anmeldung gebremst hat, zum Beispiel den Klon des Projekts).</summary>
        public bool RunnerNachAnmeldung(string art, int maxSekunden)
        {
            bool ok = Anmelden(art, maxSekunden);
            RunnerPruefen();
            return ok;
        }

        /// <summary>Ist alles erledigt, was der Befehl misst, sodass die geplante Aufgabe laufen darf (Projekt, Programme, Konfiguration, Werkzeuge, Prüfung, Einstellungen, Anmeldungen, Lesetoken)? Einträge des Harness für den Owner (Prüfliste, Umzug, Eintrag in Rootwork) sind Sache der Leitung und halten das Einschalten nicht auf.</summary>
        static bool BereitZumEinschalten(RunnerErgebnis r)
        {
            if (r == null || r.Stufe != RunnerErgebnis.StufeErgebnis || r.ExitCode != 0) return false;
            string[,] soll = new string[,] { { "projekt", "ok vorhanden neu" }, { "projekt-programme", "ok" }, { "board-konfig", "ok" }, { "voraussetzungen", "ok" }, { "pruefung", "ok" }, { "host-datei", "neu vorhanden ergaenzt" }, { "aufgabe", "neu vorhanden repariert" }, { "anmeldung-gh", "angemeldet ok" }, { "anmeldung-claude", "angemeldet ok" }, { "lesetoken", "vorhanden" } };
            for (int i = 0; i < soll.GetLength(0); i++)
            {
                string status = r.Status(soll[i, 0]);
                if (status.Length == 0 || (" " + soll[i, 1] + " ").IndexOf(" " + status + " ", StringComparison.Ordinal) < 0) return false;
            }
            return true;
        }

        /// <summary>Das Einschalten (Haken „Agent hier arbeiten lassen“ auf der Seite „Anmeldungen des Agenten“, vorbelegt an): ist es an und ist alles erledigt, schaltet der Installer sie am Ende über den Harness ein („runner einschalten“) und misst danach noch einmal. Sonst steht ein Satz ohne Befehl da.</summary>
        public void RunnerEinschaltenWennGewuenscht()
        {
            if (Plan.Runner == null || !Plan.IstFirma || !RunnerEinschaltenGewuenscht || Runner == null || Runner.Stufe != RunnerErgebnis.StufeErgebnis) return;
            if (Runner.AufgabeHier == "eingeschaltet") { ZusatzSetzen("einschalten", null); return; }
            if (!BereitZumEinschalten(Runner)) { ZusatzSetzen("einschalten", "Die geplante Aufgabe ist nicht eingeschaltet, weil noch etwas fehlt."); return; }
            HarnessAntwort h = HarnessBefehl("Aufgabe des Runners einschalten", "runner einschalten --board " + Quote(Plan.Runner.Board), 2 * 60 * 1000);
            RunnerPruefen();
            // der Harness hat es bestätigt, und seine Messung danach widerspricht nicht
            bool an = h.Ok && Runner.AufgabeHier != "ausgeschaltet";
            if (an) Runner.AufgabeHier = "eingeschaltet";
            // die Liste des Installierten (I4): die geplante Aufgabe gehört zu diesem Harness (das Deinstallieren des Harness entfernt sie mit)
            if (an) { ListeMerken("aufgabe", "agent", "Geplante Aufgabe des Agenten", "installiert", "", null); ListeSchreiben(); }
            ZusatzSetzen("einschalten", an ? null : "Die geplante Aufgabe ließ sich nicht einschalten.");
        }

        string StartdateiAblegen()
        {
            // mit dem Ordner des Zustands dieses Harness (in einer .cmd-Datei steht % doppelt, sonst löst cmd es auf)
            string home = KiHome.Length > 0 ? " --home \"" + KiHome.Replace("%", "%%") + "\"" : "";
            string[] zeilen = new string[] { "@echo off", "cd /d \"%~dp0\"", "node " + Programm + " run" + home, "pause" };
            File.WriteAllText(Path.Combine(VerbindungOrdner, StartDatei), string.Join("\r\n", zeilen) + "\r\n", new UTF8Encoding(false));
            return "abgelegt";
        }

        static readonly Regex VerbindungProzess = new Regex("rootwork-ai-helper\\.mjs\"?\\s+run(\\s|$)", RegexOptions.IgnoreCase);
        static readonly Regex HomeArgument = new Regex("--home\\s+(?:\"([^\"]*)\"|(\\S+))", RegexOptions.IgnoreCase);

        /// <summary>Läuft schon eine Verbindung eines früheren Installers ohne Harness-Ordner (run ohne --home)? Sie ist eine eigene Kopplung; der Installer beendet sie nie (fremder Prozess), die Zusammenfassung nennt sie.</summary>
        public bool AlteVerbindungLaeuft;

        /// <summary>Die Befehlszeilen der laufenden node-Prozesse, nur gelesen (kein Prozess wird beendet oder verändert): Get-CimInstance über PowerShell (wmic fehlt in neuen Windows-Fassungen). Im Prüfmodus liefert RW_INSTALLER_PROZESSLISTE den Ersatz: ein Dateipfad (eine Befehlszeile je Zeile) oder „echt“ für die echte Abfrage; ohne die Variable ist die Liste leer, damit ein Test nie die Prozesse dieses Rechners liest. Eine Abfrage, die scheitert, ergibt eine leere Liste.</summary>
        List<string> ProzessListe()
        {
            List<string> zeilen = new List<string>();
            if (Probe)
            {
                string ersatz = Environment.GetEnvironmentVariable("RW_INSTALLER_PROZESSLISTE") ?? "";
                if (ersatz.Length == 0) return zeilen;
                // nur im Prüfmodus: „fehler“ spielt eine Abfrage nach, die scheitert (PowerShell gesperrt, Zeitlimit)
                if (ersatz == "fehler") { prozessabfrageOk = false; return zeilen; }
                if (ersatz != "echt")
                {
                    try { zeilen.AddRange(File.ReadAllLines(ersatz, Encoding.UTF8)); } catch (Exception) { }
                    return zeilen;
                }
            }
            string powershell = Path.Combine(Environment.GetEnvironmentVariable("SystemRoot") ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
            LaufErgebnis r = LaufDirekt(powershell, "-NoProfile -NonInteractive -Command \"Get-CimInstance Win32_Process -Filter 'Name=''node.exe''' | Select-Object -ExpandProperty CommandLine\"", 30000, null, null);
            if (r.Ok) { foreach (string z in r.Ausgabe.Split('\n')) if (z.Trim().Length > 0) zeilen.Add(z.Trim()); }
            else prozessabfrageOk = false;
            return zeilen;
        }

        /// <summary>Hat die letzte Abfrage der Prozesse geklappt? Scheitert sie (PowerShell gesperrt, Zeitlimit), weiß der Installer nicht, ob die Verbindung läuft, und startet keine zweite (Abschnitt 3.6 der Prüfung 23.11.2026).</summary>
        bool prozessabfrageOk = true;

        /// <summary>Läuft die Verbindung schon (ein Prozess `node` mit rootwork-ai-helper.mjs und `run` in der Befehlszeile)? Das Hilfsprogramm schützt nicht vor einem zweiten Start: zwei Verbindungen auf einem Rechner wären die Folge.</summary>
        public bool VerbindungLaeuftSchon()
        {
            prozessabfrageOk = true;
            AlteVerbindungLaeuft = false;
            bool diese = false;
            foreach (string z in ProzessListe())
            {
                if (!VerbindungProzess.IsMatch(z)) continue;
                // Befund 54.1: jeder Harness hat seine eigene Verbindung (--home); nur eine mit dem Ordner dieses Harness ist „diese Verbindung“. Eine ohne --home stammt von einem früheren Installer (Zustand im Benutzerordner), eine mit anderem Ordner gehört einem anderen Harness.
                Match m = HomeArgument.Match(z);
                if (!m.Success) { AlteVerbindungLaeuft = true; continue; }
                string home = m.Groups[1].Success && m.Groups[1].Value.Length > 0 ? m.Groups[1].Value : m.Groups[2].Value;
                if (KiHome.Length > 0 && GleicherPfad(home, KiHome)) diese = true;
            }
            if (AlteVerbindungLaeuft) Log("Verbindung: eine Verbindung ohne Harness-Ordner (von einem früheren Installer) läuft noch; der Installer beendet sie nicht", false);
            return diese;
        }

        /// <summary>Wie lange der Installer nach dem Start der Verbindung wartet, ob sie sich sofort wieder beendet (Millisekunden); im Prüfmodus kürzer, RW_INSTALLER_START_WARTEN_MS ersetzt die Zeit.</summary>
        int StartWartenMs()
        {
            int n;
            if (Probe && int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_START_WARTEN_MS") ?? "", out n) && n >= 0) return n;
            return Probe ? 1500 : 5000;
        }

        // ---- Altlast der Verbindung in RootworkKI (Owner 25.11.2026: „Ja, du sagst, die alte Datei in Root.KI bleibt liegen, aber das ist doch falsch.“; Regel vom 24.11.2026: „Bitte immer daran denken, altlassen, löschen.“):
        // frühere Installer legten das Hilfsprogramm und seine Startdatei in %USERPROFILE%\RootworkKI ab und starteten es ohne Harness-Ordner (run ohne --home). Seit die Verbindung im Harness-Ordner liegt, räumt der Installer das weg, bevor er die neue startet:
        // die laufende alte Verbindung (nur ein Prozess dieses Hilfsprogramms ohne --home, aus RootworkKI), die drei Dateien mit genau den Namen, die er selbst angelegt hat (Hilfsprogramm, Startdatei, Werkzeug-Maschine), und die Verknüpfung „Rootwork KI-Hilfsprogramm.lnk“
        // im Startup-Ordner, wenn sie auf RootworkKI zeigt. Die Grundwerkzeuge in RootworkKI\werkzeuge bleiben; nichts Fremdes wird angefasst. Ist RootworkKI danach leer, wird der Ordner entfernt (Owner 26.11.2026: „Ich will, dass es eine secluded Umgebung ist.“).

        /// <summary>Die laufenden node-Prozesse mit Prozessnummer und Befehlszeile (Get-CimInstance). Im Prüfmodus aus RW_INSTALLER_PROZESSLISTE: je Zeile „&lt;Nummer&gt;&lt;Tab&gt;&lt;Befehlszeile&gt;“ oder nur die Befehlszeile (Nummer 0: nichts zu beenden).</summary>
        List<KeyValuePair<int, string>> NodeProzesse()
        {
            List<KeyValuePair<int, string>> liste = new List<KeyValuePair<int, string>>();
            List<string> zeilen = new List<string>();
            if (Probe)
            {
                string ersatz = Environment.GetEnvironmentVariable("RW_INSTALLER_PROZESSLISTE") ?? "";
                if (ersatz.Length == 0 || ersatz == "fehler" || ersatz == "echt") return liste;
                try { zeilen.AddRange(File.ReadAllLines(ersatz, Encoding.UTF8)); } catch (Exception) { }
            }
            else
            {
                string powershell = Path.Combine(Environment.GetEnvironmentVariable("SystemRoot") ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
                LaufErgebnis r = LaufDirekt(powershell, "-NoProfile -NonInteractive -Command \"Get-CimInstance Win32_Process -Filter 'Name=''node.exe''' | ForEach-Object { [string]$_.ProcessId + [char]9 + $_.CommandLine }\"", 30000, null, null);
                if (r.Ok) zeilen.AddRange(r.Ausgabe.Split('\n'));
            }
            foreach (string roh in zeilen)
            {
                string z = roh.Trim();
                if (z.Length == 0) continue;
                Match m = Regex.Match(z, "^(\\d{1,9})\\t(.*)$");
                liste.Add(m.Success ? new KeyValuePair<int, string>(int.Parse(m.Groups[1].Value), m.Groups[2].Value) : new KeyValuePair<int, string>(0, z));
            }
            return liste;
        }

        /// <summary>Räumt die Verbindung früherer Installer in RootworkKI weg (siehe oben). Liegt die Verbindung dieses Laufs selbst dort (es gibt keinen Harness-Ordner), geschieht nichts.</summary>
        public void AlteVerbindungAufraeumen()
        {
            string alt = ProgrammOrdner;
            if (string.IsNullOrEmpty(alt) || GleicherPfad(alt, VerbindungOrdner)) return;
            string altDatei = Path.Combine(alt, Programm);
            // 1. die laufende alte Verbindung: das Hilfsprogramm aus RootworkKI ohne --home (mit Pfad, oder ohne Pfad wie aus der alten Startdatei, die in RootworkKI startete; ohne Pfad nur außerhalb des Prüfmodus, damit ein Test nie eine Verbindung dieses Rechners trifft)
            foreach (KeyValuePair<int, string> p in NodeProzesse())
            {
                string z = p.Value;
                if (p.Key <= 0 || !VerbindungProzess.IsMatch(z) || HomeArgument.IsMatch(z)) continue;
                bool mitPfad = z.IndexOf(altDatei, StringComparison.OrdinalIgnoreCase) >= 0;
                bool ohnePfad = Regex.IsMatch(z, "(^|[\\s\"])rootwork-ai-helper\\.mjs\"?\\s+run", RegexOptions.IgnoreCase);
                if (!mitPfad && !(ohnePfad && !Probe)) continue;
                BaumBeenden(p.Key);
                Log("Alte Verbindung aus RootworkKI beendet (Prozess " + p.Key + ")", false);
            }
            // 2. die Dateien, die frühere Installer dort angelegt haben (genau diese Namen): Verbindung, Startdatei und die Werkzeug-Maschine (sie liegt jetzt neben der Verbindung im Harness-Ordner)
            foreach (string name in new string[] { Programm, StartDatei, Maschine.Datei })
            {
                string datei = Path.Combine(alt, name);
                if (!File.Exists(datei)) continue;
                bool ok = true;
                try { File.Delete(datei); } catch (Exception) { ok = false; }
                Log("Alte Datei in RootworkKI gelöscht (" + name + ") -> " + (ok ? "ok" : "ließ sich nicht löschen"), false);
            }
            // ist RootworkKI danach leer (keine Grundwerkzeuge in werkzeuge\, nichts Fremdes), verschwindet der Ordner; sonst bleibt alles, was dort liegt
            LeerLoeschen(Path.Combine(alt, "werkzeuge"));
            LeerLoeschen(alt);
            if (!Directory.Exists(alt)) Log("RootworkKI war leer und ist entfernt", false);
            // 3. der alte Autostart: die Verknüpfung ohne Harness, wenn sie auf RootworkKI zeigt (die neue Verbindung legt ihre eigene an)
            string lnk = Path.Combine(AutostartOrdner(), "Rootwork KI-Hilfsprogramm.lnk");
            if (!File.Exists(lnk) || !VerknuepfungZeigtAuf(lnk, alt)) return;
            bool weg = true;
            try { File.Delete(lnk); } catch (Exception) { weg = false; }
            Log("Alter Autostart der Verbindung (Verknüpfung auf RootworkKI) entfernt -> " + (weg ? "ok" : "ließ sich nicht entfernen"), false);
        }

        /// <summary>Der Startordner dieses Windows-Kontos: was dort liegt, startet nach der Anmeldung.</summary>
        static string AutostartOrdner()
        {
            return Path.Combine(Environment.GetEnvironmentVariable("APPDATA") ?? "", "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
        }

        /// <summary>Nennt die Verknüpfung den Ordner (als Text in der Datei, Unicode oder ANSI)? Ohne COM: eine .lnk-Datei trägt Ziel, Argumente und Arbeitsordner als Text.</summary>
        static bool VerknuepfungZeigtAuf(string lnk, string ordner)
        {
            try
            {
                byte[] b = File.ReadAllBytes(lnk);
                if (b.Length > 1024 * 1024) return false;
                string suche = ordner.TrimEnd('\\', '/');
                return Encoding.Unicode.GetString(b).IndexOf(suche, StringComparison.OrdinalIgnoreCase) >= 0 || Encoding.Default.GetString(b).IndexOf(suche, StringComparison.OrdinalIgnoreCase) >= 0;
            }
            catch (Exception) { return false; }
        }

        /// <summary>Beendet die laufende Verbindung genau dieses Harness (issue-166, Deinstallieren): ein Prozess des Hilfsprogramms mit `run`, dessen Befehlszeile einen der Zustandsordner (--home) oder die Datei des Hilfsprogramms in diesem Harness-Ordner nennt.
        /// Eine Verbindung eines anderen Harness oder eine ohne Ordner (von einem früheren Installer) bleibt unberührt, ebenso jeder andere Prozess. Liefert, wie viele Prozesse beendet wurden. Im Prüfmodus kommt die Liste der Prozesse aus RW_INSTALLER_PROZESSLISTE.</summary>
        public int VerbindungBeenden(List<string> zustandsOrdner, string verbindungOrdner)
        {
            int beendet = 0;
            string datei = Path.Combine(verbindungOrdner, Programm);
            foreach (KeyValuePair<int, string> p in NodeProzesse())
            {
                string z = p.Value;
                if (!VerbindungProzess.IsMatch(z)) continue;
                bool dieser = z.IndexOf(datei, StringComparison.OrdinalIgnoreCase) >= 0;
                Match m = HomeArgument.Match(z);
                if (m.Success)
                {
                    string home = m.Groups[1].Success && m.Groups[1].Value.Length > 0 ? m.Groups[1].Value : m.Groups[2].Value;
                    foreach (string k in zustandsOrdner) if (GleicherPfad(home, k)) dieser = true;
                }
                if (!dieser) continue;
                Log("Verbindung dieses Harness beendet (Prozess " + p.Key + ")", false);
                if (p.Key > 0) { BaumBeenden(p.Key); beendet++; }
            }
            return beendet;
        }

        /// <summary>Wie LaufDirekt, aber die Ausgabe kommt nie ins Protokoll (nur der Aufruf und der Exitcode): für Aufrufe, deren Ausgabe Namen von Dateien der Person nennt (git status eines Projekts).</summary>
        public LaufErgebnis LaufDirektStill(string programm, string argumente, int timeoutMs, string arbeitsordner)
        {
            LaufErgebnis r = StarteProzess(new ProcessStartInfo(programm, argumente), timeoutMs, arbeitsordner, null);
            Log("Befehl: " + programm + " (Ausgabe nicht im Protokoll) -> Exitcode " + r.Exitcode + (r.Fehlt ? " (Programm nicht gefunden)" : ""), false);
            return r;
        }

        /// <summary>Schreibt das Protokoll, das noch im Speicher steht, in eine Datei außerhalb des Harness-Ordners (das Deinstallieren löscht den Ordner, in dem das Protokoll sonst läge). Liefert den Pfad, sonst leer.</summary>
        public string ProtokollSichern(string datei)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(datei));
                string text;
                lock (logSperre) text = logSpeicher.ToString();
                File.WriteAllBytes(datei, new UTF8Encoding(false).GetBytes(text));
                return datei;
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Der Ablauf, der gerade läuft, ist dieser (nach dem Wechsel zwischen den Wegen der Startfrage): der Handler für unerwartete Fehler schreibt in sein Protokoll.</summary>
        public void AlsAktivMerken() { Aktiv = this; }

        string VerbindungStarten()
        {
            // zuerst die Verbindung früherer Installer aus RootworkKI wegräumen (Prozess, Dateien, Autostart), dann diese aus dem Harness-Ordner
            AlteVerbindungAufraeumen();
            // bei einem zweiten Start des Installers läuft die Verbindung schon: keine zweite starten (ein fremder Prozess wird nie beendet)
            if (VerbindungLaeuftSchon())
            {
                // das Hilfsprogramm liest die Einstellungen einmal beim Start (runLoop): hat dieser Lauf etwas geändert, gilt es für die laufende Verbindung erst nach einem Neustart. Der Installer startet sie nicht selbst neu (sie könnte mitten in einem Auftrag sein)
                if (!einstellungGeaendert) return "Verbindung: läuft schon";
                VerbindungNeustart = true;
                Log("Verbindung: läuft schon; die Einstellungen von eben übernimmt sie erst nach einem Neustart", false);
                return "Verbindung: läuft schon (neue Einstellungen gelten nach einem Neustart)";
            }
            // ließ sich die Liste der Prozesse nicht lesen, weiß der Installer nicht, ob die Verbindung läuft: keine zweite starten
            if (!prozessabfrageOk) throw new HinweisException("Der Installer konnte nicht prüfen, ob die Verbindung schon läuft, und startet sie darum nicht ein zweites Mal. Starte den Installer noch einmal.");
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c node " + Programm + " run" + (KiHome.Length > 0 ? " --home \"" + KiHome + "\"" : ""));
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WorkingDirectory = VerbindungOrdner;
            if (KiHome.Length > 0) psi.EnvironmentVariables[KiHomeVariable] = KiHome;
            Process p = Process.Start(psi);
            // der Installer misst, ob die Verbindung lebt: ein Prozess, der sich gleich mit einem Fehler beendet (Node.js nicht startbar, das Programm bricht ab), ist nicht „gestartet“
            if (p != null && p.WaitForExit(StartWartenMs()) && p.ExitCode != 0)
            {
                Log("Verbindung: der Prozess endete gleich nach dem Start mit Exitcode " + p.ExitCode, false);
                throw new Exception("Die Verbindung hat sich gleich nach dem Start mit einem Fehler beendet. Wähle „Noch einmal“; hilft das nicht, öffne das Protokoll.");
            }
            // die Liste des Installierten (I4): den Autostart legt das Hilfsprogramm beim ersten Start selbst an; das Deinstallieren nennt ihn und trennt die Verbindung
            ListeMerken("autostart", "verbindung", "Start der Verbindung nach der Anmeldung", "installiert", "", null);
            return "gestartet (den Autostart richtet das Programm selbst ein)";
        }

        // ---- Harness (Owner 24.12.2026: „NUR NEUER HARNESS“): der Installer richtet nur das Plugin rootwork-harness ein. Er lädt dessen Repo (Plan.PluginRepo) mit der GitHub-Anmeldung im Ordner des Kontos und ruft die install.mjs darin;
        // danach spricht er mit dem Harness nur über dessen einen Befehl (core\cli.mjs im eingerichteten Plugin, HarnessBefehl). Einen alten Harness (harness-core) startet er nie; liegt einer im Ordner, löst er ihn ab (AltenHarnessAbloesen).

        /// <summary>Der eigene Ordner des Harness im Harness-Ordner.</summary>
        public const string HarnessEigenerOrdner = ".rootwork-harness";

        /// <summary>Die Datei, in der die Einrichtung des Harness zuletzt festhält, was sie angelegt hat: das Merkmal eines eingerichteten Harness.</summary>
        static string HarnessMerkmal(string ordner) { return Path.Combine(ordner, HarnessEigenerOrdner, "install.json"); }

        /// <summary>Eine Datei im Ordner core des eingerichteten Harness.</summary>
        public static string HarnessKern(string ordner, params string[] teile)
        {
            string p = Path.Combine(ordner, HarnessEigenerOrdner, "plugin", "rootwork-harness", "core");
            foreach (string t in teile) p = Path.Combine(p, t);
            return p;
        }

        /// <summary>Ein Befehl des eingerichteten Harness (node core\cli.mjs, Bereich, Befehl, --json), mit den Anmeldungen des Kontos. Die Antwort hat immer dieselbe Form (HarnessAntwort). name steht im Protokoll, dazu der Ausgang und bei einem Fehler der Grund; nie die Argumente.</summary>
        public HarnessAntwort HarnessBefehl(string name, string argumente, int timeoutMs, Action<string> fortschritt = null)
        {
            string cli = HarnessKern(HarnessWurzel, "cli.mjs");
            if (!File.Exists(cli)) { Log(name + ": der Harness fehlt oder ist nicht vollständig", false); return new HarnessAntwort { Code = HarnessAntwort.BefehlFehlt }; }
            return HarnessAufruf(name, Quote(cli) + " " + argumente, timeoutMs, HarnessWurzel, fortschritt);
        }

        internal HarnessAntwort HarnessAufruf(string name, string argumente, int timeoutMs, string arbeitsordner, Action<string> fortschritt = null)
        {
            // nennt die Antwort ihr Ergebnis Schritt für Schritt (das Einrichten des Agenten), steht im Protokoll nur der Code: ihr Satz trägt Konto und Pfade, und die Schritte schreibt der Aufrufer mit ihrem Stand auf
            ProcessStartInfo psi = new ProcessStartInfo("node", argumente + " --json");
            KontoUmgebung(psi, false);
            LaufErgebnis r = StarteProzess(psi, timeoutMs, arbeitsordner, null, fortschritt, true);
            HarnessAntwort a = HarnessAntwort.Aus(r);
            Log(name + " -> Exitcode " + r.Exitcode + (a.NodeFehlt ? " (Programm nicht gefunden)" : a.Zeitlimit ? " (Zeitlimit)" : !a.Gelesen ? " (keine lesbare Antwort)" : a.Ok ? "" : " | " + a.Code + (a.Daten.ContainsKey("ergebnis") ? "" : ": " + AdresseImText.Replace(a.Satz, "(Adresse)"))), false);
            return a;
        }

        static readonly Regex AdresseImText = new Regex("[^\\s@„“\"]+@[^\\s@„“\"]+\\.[A-Za-z]{2,24}");

        /// <summary>Ein Aufruf mit seinen Angaben (node "…" …), ein genannter Befehl („claude plugin …“) und woran man einen Befehl im Rest erkennt: Personen sehen nie einen Befehl (K2). Dieselben drei Ausdrücke stehen im Mac-Skript und im Hilfsprogramm.</summary>
        static readonly Regex BefehlAufruf = new Regex("\\bnode (?:\"[^\"]*\"|\\S+\\.mjs)(?: (?:--[a-z][a-z-]*(?:[ =](?:\"[^\"]*\"|<[^>]*>|[^\\s\"]*[^\\s\".,;:!?)\u201C]))?|\"[^\"]*\"|<[^>]*>|[a-zäöü][a-zäöü0-9-]*))*");
        static readonly Regex BefehlGenannt = new Regex("\u201E(?:claude|gh|git|harness|node|npx|aktualisierung|einstellung|konto|profil|projekt|rechner|runner|umstellung) [^\u201C]*\u201C");
        static readonly Regex BefehlImSatz = new Regex("[\\u0001\\u0002\x60]|(?<![A-Za-z0-9ÄÖÜäöüß\\\\/._-])(?:harness (?!(?:fehlt|gehört|gibt|hat|ist|lässt|liegt|nicht|oder|und|wurde)(?:[ .,;:]|$))[a-zäöü]|(?:gh|claude) (?:auth|config|login|mcp|plugin|repo)(?:[ .,;:)]|$)|git (?:clone|config|init|pull|push|stash|worktree)(?:[ .,;:)]|$)|np[mx] [a-z@])|(?:^|[ \u201E(\"=])--[a-z]");

        /// <summary>Ein Satz des Harness für die Person (jeder Satz: src/test/harnessSaetze.ts). Nur der Befehl fällt weg, der Grund bleibt immer: eine Klammer mit einem Befehl ganz, hinter einem Doppelpunkt der Teil mit dem Befehl, sonst der Teilsatz. Leer, wenn nichts übrig bleibt.
        /// Zuerst stehen die Aufrufe selbst als Zeichen U+0001 und U+0002 im Text.</summary>
        public static string OhneBefehlsteile(string text)
        {
            string t = Regex.Replace(text ?? "", "\\s+", " ").Trim();
            t = Regex.Replace(t, "([^.!?:;,]) (?=(?:Die Einrichtung ist darum noch nicht fertig|Behebe das und |Auch das Zurücknehmen ging |Es ist alles wieder wie vorher|Der Harness ist noch da))", "$1. ");
            t = BefehlGenannt.Replace(BefehlAufruf.Replace(t, "\u0001"), "\u0002");
            t = Regex.Replace(t, "(Schalter|Angabe) --([a-z][a-z-]*)", "$1 \u201E$2\u201C");
            t = Regex.Replace(t, " ?\\([^()]*\\)", delegate (Match m) { return BefehlImSatz.IsMatch(m.Value) ? "" : m.Value; });
            t = t.Replace("\u0002 abgelehnt", "das abgelehnt").Replace("\u0002 gibt es nicht", "Diesen Befehl gibt es im Harness nicht");
            List<string> bleibt = new List<string>();
            foreach (string satz in Regex.Split(t, "(?<=[.!?]) "))
            {
                string rest = satz.StartsWith("Es gibt: ", StringComparison.Ordinal) ? "" : satz;
                Match befehl = BefehlImSatz.Match(rest);
                if (befehl.Success)
                {
                    int doppelpunkt = rest.Substring(0, Math.Min(rest.Length, befehl.Index + 2)).LastIndexOf(": ", StringComparison.Ordinal);
                    string anfang = doppelpunkt > 0 ? rest.Substring(0, doppelpunkt) : "";
                    // abwechselnd Teil und Trennzeichen; ein Teil mit einem Befehl geht samt dem Trennzeichen davor
                    string[] teile = Regex.Split(Regex.Replace(rest.Substring(doppelpunkt > 0 ? doppelpunkt + 2 : 0), "[.!?]$", ""), "(; |, (?=(?:aber|oder|run|sonst|try|und|use) )| (?=oder ))");
                    string ende = "";
                    for (int i = 0; i < teile.Length; i += 2) if (teile[i].Length > 0 && !BefehlImSatz.IsMatch(teile[i])) ende += (ende.Length > 0 ? teile[i - 1] : "") + teile[i];
                    // der Anfang kündigt nur den Befehl an: „Was fehlt, zeigt: …“ fällt ganz weg, bei „Schließ es und ruf dann auf: …“ nur der letzte Teil
                    if (ende.Length == 0 && Regex.IsMatch(anfang, " (?:auf|mit|holt dieser Befehl sie)$")) anfang = anfang.Substring(0, Math.Max(0, Math.Max(anfang.LastIndexOf(" und ", StringComparison.Ordinal), anfang.LastIndexOf(", ", StringComparison.Ordinal))));
                    else if (ende.Length == 0 && Regex.IsMatch(anfang, " (?:Beispiel|lautet|zeigt)$")) anfang = "";
                    rest = anfang + (anfang.Length > 0 && ende.Length > 0 ? ": " : "") + ende;
                }
                if (rest.Length > 0) bleibt.Add(Regex.IsMatch(rest, "[.!?]$") ? rest : rest + ".");
            }
            // der Harness meint mit „sie“ seine Einrichtung: die Person startet den Installer
            return string.Join(" ", bleibt.ToArray()).Replace("starte sie noch einmal, sie macht dann dort weiter", "starte den Installer noch einmal, er macht dann dort weiter")
                .Replace("ruf den Befehl dann noch einmal auf", "starte den Installer dann noch einmal");
        }

        /// <summary>Warum der Harness einen Aufruf nicht erledigt hat, für die Person: sein Satz ohne Befehle, sonst der Ersatz; danach der nächste Schritt.</summary>
        string HarnessGrund(HarnessAntwort a, string ersatz)
        {
            if (a.NodeFehlt) return "Node.js lässt sich nicht starten. Starte den Rechner neu und öffne den Installer noch einmal.";
            if (a.Zeitlimit) return "Es hat zu lange gedauert und wurde abgebrochen. " + RunnerSaetze.NochEinmal;
            string satz = Schwaerze(OhneBefehlsteile(a.Satz));
            if (satz.Length == 0) satz = ersatz;
            return satz.IndexOf("Installer noch einmal", StringComparison.Ordinal) >= 0 ? satz : satz + " " + RunnerSaetze.NochEinmal;
        }

        /// <summary>Der Pfad in Rootwork, wo die Person ihr Agentenkonto verbindet und die Einladung der Organisation annimmt (Wortlaut wie src/wee/harness/karteLokal.ts: connectionsLink).</summary>
        public const string PfadRootwork = "Einstellungen › Meine Verbindungen";

        /// <summary>Liest das angemeldete GitHub-Konto mit `gh api user --jq .login` (nur der Name; das Token läuft nie durch den Installer). Gibt den Namen zurück, leer, wenn er sich nicht lesen lässt oder keine feste Form hat.</summary>
        public string GitHubKontoLesen()
        {
            GitHubKonto = "";
            if (!GhBelegt(KontoOrdner("gh"))) return "";
            LaufErgebnis r = Lauf("gh api user --jq .login", 30000, null);
            if (!r.Ok) return "";
            foreach (string z in (r.Ausgabe ?? "").Split('\n'))
            {
                string t = z.Trim();
                if (t.Length == 0) continue;
                if (Regex.IsMatch(t, "^[A-Za-z0-9-]{1,39}$")) GitHubKonto = t;
                break;
            }
            return GitHubKonto;
        }

        /// <summary>Der Satz bei „kein Zugriff“ (D9): mit dem Namen des angemeldeten Kontos, wenn er sich lesen ließ. Der Name des Agentenkontos steht nur hier, im Fehlerfall, und nie als Zwang: ein anderes Konto der Organisation geht auch (Owner 12.11.2026).</summary>
        string KeinZugriffSatz(string repo)
        {
            if (GitHubKonto.Length == 0) return (Plan.IstFirma ? "Das angemeldete GitHub-Konto" : "Dein GitHub-Konto") + " hat keinen Zugriff auf " + repo + " bei GitHub.";
            string k = "@" + GitHubKonto;
            if (Plan.IstFirma) return "Das angemeldete Konto " + k + " hat keinen Zugang zu " + repo + ". Melde dich mit einem Konto der Organisation an.";
            if (Plan.AgentKonto.Length > 0 && string.Equals(Plan.AgentKonto, GitHubKonto, StringComparison.OrdinalIgnoreCase)) return "Dein Agentenkonto " + k + " hat noch keinen Zugang zu " + repo + ".";
            if (Plan.AgentKonto.Length > 0) return "Dein Konto " + k + " hat keinen Zugang zu " + repo + ". Dein Agentenkonto laut Rootwork ist @" + Plan.AgentKonto + "; ein anderes Konto der Organisation geht auch.";
            return "Dein Konto " + k + " hat keinen Zugang zu " + repo + ". Melde dich mit einem Konto der Organisation an.";
        }

        /// <summary>Was die Person auf der Seite der Anmeldungen bei fehlendem Zugang als Nächstes tun kann, je Grund (ein Satz); beim Firmenrechner gibt es keinen Weg über ein Agentenkonto.</summary>
        string ZugangWegSatz(string grund)
        {
            switch (grund)
            {
                case "kein_konto": return "Wähle „Mit anderem Konto anmelden“ und melde dich neu an.";
                case "netz": return "Wähle dann „Zugang neu prüfen“.";
                case "kein_zugriff": break;
                default: return "Wähle „Zugang neu prüfen“; hilft das nicht, starte den Installer noch einmal.";
            }
            // beim Firmenrechner sagt der Satz mit dem Namen schon, dass ein Konto der Organisation gebraucht wird
            if (Plan.IstFirma) return ZugangGrund.IndexOf("Melde dich", StringComparison.Ordinal) >= 0 ? "Wähle „Mit anderem Konto anmelden“ und prüfe danach erneut." : "Wähle „Mit anderem Konto anmelden“ und melde dich mit einem Konto der Organisation an. Danach prüfe erneut.";
            return "Wähle „Mit anderem Konto anmelden“, oder verbinde in Rootwork unter " + PfadRootwork + " dein Agentenkonto und nimm die Einladung der Organisation an. Danach prüfe erneut.";
        }

        string ZugangSatz(string grund, string repo)
        {
            switch (grund)
            {
                case "kein_konto": return "Du bist bei GitHub nicht angemeldet.";
                case "kein_zugriff": return KeinZugriffSatz(repo);
                case "netz": return "GitHub ist von diesem Rechner aus nicht erreichbar. Prüfe das Internet.";
                default: return "Der Zugang zu " + repo + " bei GitHub ließ sich nicht bestätigen.";
            }
        }

        /// <summary>Darf das angemeldete Konto das Repo des Harness lesen (gh repo view; das Token läuft nie durch den Installer)? Setzt ZugangStatus (ja, nein) und ZugangGrund; lässt sich gh nicht starten, bleibt der Status leer, und die Installation versucht es trotzdem.</summary>
        public void HarnessZugang()
        {
            ZugangStatus = ""; ZugangGrund = ""; ZugangWeg = ""; zugangGrundCode = "";
            zugangMessungen++;
            // das angemeldete Konto zuerst: die Seite zeigt es, und der Satz bei fehlendem Zugang nennt es (nur der Name, nie ein Token)
            if (GitHubKontoLesen().Length > 0) Log("[zugang] konto: @" + GitHubKonto, false);
            // ohne Anmeldung im Ordner des Kontos fragte gh den Windows-Tresor und antwortete mit der Anmeldung der Person: gh wird dann nie gefragt
            if (!GhBelegt(KontoOrdner("gh"))) { ZugangNein("kein_konto"); return; }
            LaufErgebnis r = Lauf("gh repo view " + Plan.PluginRepo + " --json name", 60000, null);
            if (r.Fehlt) { Log("[zugang] unbekannt: die GitHub CLI lässt sich nicht starten", true); return; }
            if (!r.Ok) { string grund = ZugangGrundAus(r); ZugangNein(grund); ZugangWeg = ZugangWegSatz(grund); return; }
            ZugangStatus = "ja";
            Log("[zugang] Messung " + zugangMessungen + (GitHubKonto.Length > 0 ? " (Konto @" + GitHubKonto + ")" : " (Konto nicht gelesen)") + ": ja", false);
            Log("[zugang] ja", true);
        }

        void ZugangNein(string grund)
        {
            ZugangStatus = "nein"; zugangGrundCode = grund;
            ZugangGrund = Schwaerze(ZugangSatz(grund, Plan.PluginRepo));
            Log("[zugang] Messung " + zugangMessungen + (GitHubKonto.Length > 0 ? " (Konto @" + GitHubKonto + ")" : " (Konto nicht gelesen)") + ": nein, Grund " + grund, false);
            Log("[zugang] nein: " + ZugangGrund, true);
        }

        /// <summary>Warum gh das Repo nicht lesen konnte: kein_konto (die Anmeldung gilt nicht mehr), netz (Internet, Zeit, Server oder zu viele Anfragen), kein_zugriff (GitHub zeigt dem Konto das Repo nicht) oder unbekannt.</summary>
        static string ZugangGrundAus(LaufErgebnis r)
        {
            string t = r.Ausgabe ?? "";
            if (r.Exitcode == -1 || Regex.IsMatch(t, "rate limit|too many requests|HTTP 429", RegexOptions.IgnoreCase)) return "netz";
            if (Regex.IsMatch(t, "HTTP 401|bad credentials|gh auth login", RegexOptions.IgnoreCase)) return "kein_konto";
            if (Regex.IsMatch(t, "could not resolve to a repository|HTTP 40[34]|not accessible|SAML", RegexOptions.IgnoreCase)) return "kein_zugriff";
            if (Regex.IsMatch(t, "error connecting|no such host|dial tcp|timed? ?out|connection|certificate|proxy|HTTP 5\\d\\d|network", RegexOptions.IgnoreCase)) return "netz";
            return "unbekannt";
        }

        /// <summary>Die Pause zwischen zwei Messungen des Zugangs und vor einem neuen Versuch, den Harness zu laden (Millisekunden). Im Prüfmodus keine, außer RW_INSTALLER_ZUGANG_PAUSE_MS nennt eine.</summary>
        int ZugangPauseMs()
        {
            if (!Probe) return 4000;
            int n;
            return int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_ZUGANG_PAUSE_MS") ?? "", out n) && n >= 0 ? n : 0;
        }

        /// <summary>Kann eine zweite Messung etwas ändern? Ja bei „kein Konto“, „kein Zugriff“ und „kein Netz“: kurz nach der Anmeldung, nach einer eben angenommenen Einladung oder bei einem kurzen Ausfall kann die erste Messung „nein“ sagen, die wenige Sekunden später „ja“ sagt.</summary>
        bool ZugangNochmalSinnvoll()
        {
            return zugangGrundCode == "kein_zugriff" || zugangGrundCode == "kein_konto" || zugangGrundCode == "netz";
        }

        /// <summary>Die eine Messung des Zugangs für jeden Schritt (Seite „Anmeldungen“, Gegenprobe, Harness laden): misst bis zu `versuche`-mal, solange sie „nein“ meldet und eine zweite Messung etwas ändern kann; die letzte Messung gilt. So steht nach „Hier anmelden“ in jedem Schritt dieselbe Messung, und ein Ergebnis von vorher entscheidet nie allein (Probe vom 17.11.2026: „ja“ auf der Seite, im nächsten Schritt „kein Zugriff“, erst ein Neustart des Installers half).</summary>
        public void HarnessZugangMehrfach(int versuche)
        {
            for (int i = 1; i <= versuche; i++)
            {
                HarnessZugang();
                if (ZugangStatus != "nein" || !ZugangNochmalSinnvoll()) return;
                if (i < versuche)
                {
                    Log("[zugang] Messung " + zugangMessungen + " sagt nein; der Installer misst gleich noch einmal (" + (i + 1) + " von " + versuche + ")", false);
                    Thread.Sleep(ZugangPauseMs());
                }
            }
        }

        /// <summary>Der Weg, den der Installer wirklich anbietet, wenn der Zugang fehlt und eine Anmeldung ihn herstellen kann: „Zurück“ führt zur Seite „Anmeldungen“, dort gibt es „Bei GitHub anmelden“ beziehungsweise „Mit anderem Konto anmelden“ (Oberflaeche.Anmeldungen), und „Weiter“ führt zur Seite „Verbinden“, die den Zugang dann noch einmal misst und den Harness lädt (Oberflaeche.Verbinden, Ablauf.HarnessNachholenBereit). Kein Neustart des Installers, kein Befehl.</summary>
        public const string ZugangWegAnmelden = "Wähle „Zurück“ bis zur Seite „Anmeldungen“, melde dich dort mit „Bei GitHub anmelden“ oder „Mit anderem Konto anmelden“ an (oder nimm die Einladung der Organisation an) und wähle „Weiter“ bis zur Seite „Verbinden“: dort prüft der Installer den Zugang noch einmal und lädt den Harness.";
        /// <summary>Derselbe Weg ohne Anmeldung (kein Netz, Git, ein Fehlschlag, den eine neue Messung klärt): „Zurück“ und wieder „Weiter“, die Seite „Verbinden“ misst noch einmal und lädt den Harness.</summary>
        public const string ZugangWegNochmal = "Wähle „Zurück“ bis zur Seite „Anmeldungen“ und danach „Weiter“ bis zur Seite „Verbinden“: dort prüft der Installer den Zugang noch einmal und lädt den Harness.";

        /// <summary>Der Satz, wenn der Zugang zum Harness-Repo fehlt (nach der letzten Messung): der Grund und der Weg, den der Installer wirklich anbietet (siehe ZugangWegAnmelden).</summary>
        string ZugangFehlerSatz()
        {
            return "Der Zugang zum Harness bei GitHub fehlt. " + ZugangGrund + " " + (zugangGrundCode == "kein_zugriff" || zugangGrundCode == "kein_konto" ? ZugangWegAnmelden : ZugangWegNochmal);
        }

        /// <summary>Der Harness scheiterte am Zugang oder am Laden (nach den Versuchen und der Gegenprobe): bevor der Installer ihn noch einmal lädt, misst er den Zugang neu.</summary>
        public bool HarnessZugangsfehler;

        /// <summary>Der Schritt „Harness installieren“ ist gelaufen und gescheitert (kein Harness, oder der vorhandene kam nicht auf den neuesten Stand).</summary>
        bool harnessGescheitert;

        /// <summary>Die Entscheidung der Seite „Verbinden“ beim erneuten Besuch (Oberflaeche.Verbinden; im Prüfmodus mit RW_INSTALLER_NACHHOLEN=1 Programm.Probe): ist der Harness gescheitert, holt der Installer ihn nach; lag es am Zugang, misst er den zuerst noch einmal.
        /// Wahr, wenn der Aufrufer die Schritte mit Fehler noch einmal ausführen soll (nur der Harness, die erledigten Schritte nie); falsch, wenn nichts nachzuholen ist oder der Zugang weiter fehlt (der Stand bleibt, wie er war).</summary>
        public bool HarnessNachholenBereit()
        {
            if (!harnessGescheitert) return false;
            if (HarnessZugangsfehler)
            {
                HarnessZugangMehrfach(2);
                if (ZugangStatus == "nein") { Log("[harness] erneuter Besuch: der Zugang fehlt weiter, der Harness wird nicht geladen", true); return false; }
            }
            Log("[harness] erneuter Besuch: der Installer lädt den Harness noch einmal", true);
            return true;
        }

        /// <summary>Ist der Harness im Ordner eingerichtet (HarnessEingerichtet) und steuert dort kein alter Harness mehr mit? Der Installer misst das selbst, er glaubt keiner Meldung.</summary>
        public bool HarnessGemessen() { return HarnessEingerichtet(HarnessOrdner) && !AlterSteuertMit(HarnessOrdner); }

        /// <summary>Die Datei der Einrichtung; null, wenn sie fehlt oder nicht lesbar ist.</summary>
        static Dictionary<string, object> HarnessDatei(string ordner)
        {
            try { return new JavaScriptSerializer().DeserializeObject(File.ReadAllText(HarnessMerkmal(ordner), Encoding.UTF8).TrimStart('\uFEFF')) as Dictionary<string, object>; }
            catch (Exception) { return null; }
        }

        /// <summary>Die eingerichtete Fassung aus der Datei der Einrichtung; leer, wenn sie fehlt oder nicht lesbar ist.</summary>
        static string HarnessVersion(string ordner)
        {
            Dictionary<string, object> d = HarnessDatei(ordner);
            return d == null ? "" : Maschine.T(d, "version");
        }

        Exception HarnessFehler(string satz)
        {
            Harness.Belegt = false;
            Harness.Grund = Schwaerze(satz);
            return new Exception(Harness.Grund);
        }

        const int MaxFreierOrdner = 20;

        /// <summary>Die Namen der Zwischenordner, in denen der Installer einen Harness sucht oder anlegt, wenn der gewählte Ordner nicht taugt: „Harness“, „Harness-2“ … (n ab 1). Fremde Dateien bleiben unberührt.</summary>
        public static string HarnessUnterordnerName(int n) { return n <= 1 ? "Harness" : "Harness-" + n; }

        /// <summary>Der Platz `&lt;Eltern&gt;\&lt;Zwischenordner&gt;\&lt;Name&gt;` für den n-ten Versuch (n ab 1): derselbe Name der Installation, ein Zwischenordner mehr (Vorbild: harness_ordner_pruefen im Mac-Skript).</summary>
        public static string HarnessPlatzNr(string gewaehlt, int n)
        {
            string g = gewaehlt.TrimEnd('\\', '/');
            return Path.Combine(ElternOrdner(g), HarnessUnterordnerName(n), Path.GetFileName(g));
        }

        /// <summary>Kann dort ein Harness hin? Der Zwischenordner darf keine Datei sein, der Platz selbst muss frei sein oder schon einen Harness tragen.</summary>
        static bool PlatzBrauchbar(string platz)
        {
            try { if (File.Exists(Path.GetDirectoryName(platz))) return false; } catch (Exception) { return false; }
            return OrdnerFrei(platz) || HatEinenHarness(platz);
        }

        /// <summary>Liegt in diesem Ordner die Datei der Einrichtung? Sie allein heißt noch nicht, dass der Harness eingerichtet ist (HarnessEingerichtet).</summary>
        public static bool HatHarnessDatei(string pfad) { return File.Exists(HarnessMerkmal(pfad)); }

        /// <summary>Ist der Harness in diesem Ordner eingerichtet? Die Einrichtung schreibt ihre Datei als Erstes, bei einer ersten Einrichtung mit „unfertig“, und nimmt das Feld erst weg, wenn Claude das Plugin kennt.
        /// Eine Datei mit „unfertig“ oder eine, die sich nicht lesen lässt, ist darum kein eingerichteter Harness; ein neuer Lauf bringt ihn zu Ende.</summary>
        public static bool HarnessEingerichtet(string pfad)
        {
            Dictionary<string, object> d = HarnessDatei(pfad);
            object unfertig;
            return d != null && !(d.TryGetValue("unfertig", out unfertig) && unfertig is bool && (bool)unfertig);
        }

        /// <summary>Liegt in diesem Ordner noch der alte Harness (die Datei seiner Selbstaktualisierung)? Der Installer startet ihn nie; er richtet den neuen im selben Ordner ein und löst den alten ab.</summary>
        public static bool HatAltenHarness(string pfad) { return File.Exists(Path.Combine(pfad, "harness-core", "self-update", "update-cli.mjs")); }

        /// <summary>Der Zettel, dass ein Umstellen angefangen hat. Bleibt es auf halbem Weg stehen, ist die Datei, an der man den alten Harness erkennt, vielleicht schon in der Sicherung, anderes von ihm aber noch im Ordner: dann stellt der nächste Lauf weiter um.</summary>
        static string UmstellungOffen(string ordner) { return Path.Combine(ordner, LaufzeitOrdnerName, "installer", "umstellung-offen.txt"); }

        /// <summary>Steuert der alte Harness in diesem Ordner noch mit, ganz oder zum Teil?</summary>
        static bool AlterSteuertMit(string ordner) { return HatAltenHarness(ordner) || File.Exists(UmstellungOffen(ordner)); }

        /// <summary>Gehört der Ordner einem Harness: eingerichtet, angefangen (in seinem eigenen Ordner liegt schon etwas) oder alt? Die Ordnerseite, die Startfrage und das Deinstallieren finden ihn damit.
        /// Was nach dem Deinstallieren bleibt (Anmeldungen, Schlüssel, Projekte, die Sicherung des alten Harness), ist kein Harness mehr.</summary>
        public static bool HatEinenHarness(string pfad)
        {
            string eigener = Path.Combine(pfad, HarnessEigenerOrdner);
            return HatAltenHarness(pfad) || Directory.Exists(eigener) && !NurSicherung(eigener);
        }

        /// <summary>Liegt im eigenen Ordner des Harness (.rootwork-harness) nur noch die Sicherung des alten Harness oder gar nichts?</summary>
        static bool NurSicherung(string eigener)
        {
            try
            {
                foreach (string e in Directory.GetFileSystemEntries(eigener))
                {
                    string n = Path.GetFileName(e);
                    if (!string.Equals(n, UmstellungName, StringComparison.OrdinalIgnoreCase) && !string.Equals(n, UmstellungBeiseite, StringComparison.OrdinalIgnoreCase)) return false;
                }
                return true;
            }
            catch (Exception) { return false; }
        }

        // Der Ordner, in den das Umstellen den alten Harness legt, und der Name, den er hat, solange sich der Harness beim Deinstallieren abmeldet
        const string UmstellungName = "umstellung", UmstellungBeiseite = "umstellung-bleibt";

        /// <summary>Die Sicherung des alten Harness aus dem Umstellen.</summary>
        public static string SicherungsOrdner(string ordner) { return Path.Combine(ordner, HarnessEigenerOrdner, UmstellungName); }

        static string SicherungBeiseite(string ordner) { return Path.Combine(ordner, HarnessEigenerOrdner, UmstellungBeiseite); }

        static bool HatOrdnerDarin(string pfad)
        {
            try { return Directory.Exists(pfad) && Directory.GetDirectories(pfad).Length > 0; }
            catch (Exception) { return true; }
        }

        /// <summary>Gibt es eine Sicherung, unter einem der beiden Namen?</summary>
        public static bool HatSicherung(string ordner) { return HatOrdnerDarin(SicherungsOrdner(ordner)) || HatOrdnerDarin(SicherungBeiseite(ordner)); }

        /// <summary>Wo sie gerade liegt: an ihrem Platz, oder noch beiseite, wenn ein Programm sie festhält.</summary>
        public static string SicherungsPlatz(string ordner) { return !HatOrdnerDarin(SicherungsOrdner(ordner)) && HatOrdnerDarin(SicherungBeiseite(ordner)) ? SicherungBeiseite(ordner) : SicherungsOrdner(ordner); }

        /// <summary>Ist dieser Eintrag im eigenen Ordner des Harness die Sicherung? Den löscht der Installer nie.</summary>
        public static bool IstSicherung(string eintrag)
        {
            string name = Path.GetFileName(eintrag);
            return string.Equals(name, UmstellungName, StringComparison.OrdinalIgnoreCase) || string.Equals(name, UmstellungBeiseite, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Vor dem Abmelden des Harness: sein uninstall holt den alten Harness aus der Sicherung in den Ordner zurück, und den leert der Installer gleich danach. Damit die Sicherung bleibt, heißt sie so lange anders. Falsch, wenn sich der Ordner nicht umbenennen lässt.</summary>
        internal static bool SicherungFesthalten(string ordner)
        {
            if (!HatOrdnerDarin(SicherungsOrdner(ordner))) return true;
            try { Directory.Move(SicherungsOrdner(ordner), SicherungBeiseite(ordner)); return true; }
            catch (Exception) { return false; }
        }

        /// <summary>Danach heißt sie wieder, wie der Harness sie kennt. Läuft auch zu Beginn eines Laufs: ein früherer kann dazwischen geendet haben.</summary>
        internal static void SicherungFreigeben(string ordner)
        {
            string beiseite = SicherungBeiseite(ordner), ziel = SicherungsOrdner(ordner);
            try
            {
                if (!Directory.Exists(beiseite)) return;
                if (!Directory.Exists(ziel)) { Directory.Move(beiseite, ziel); return; }
                foreach (string e in Directory.GetFileSystemEntries(beiseite))
                {
                    string neu = Path.Combine(ziel, Path.GetFileName(e));
                    for (int n = 2; Directory.Exists(neu) || File.Exists(neu); n++) neu = Path.Combine(ziel, Path.GetFileName(e) + "-" + n);
                    Directory.Move(e, neu);
                }
                if (Directory.GetFileSystemEntries(beiseite).Length == 0) Directory.Delete(beiseite);
            }
            catch (Exception) { }
        }

        /// <summary>Die Marke, die der Installer vor dem Entfernen des Harness in dessen Ordner legt (issue-166): Bricht das Entfernen ab, nachdem der Harness seine eigenen Dateien schon genommen hat, erkennt der nächste Lauf an ihr den Rest dieses Harness und macht dort weiter.</summary>
        public const string DeinstallationsMarke = "deinstallation-begonnen.txt";

        public static string DeinstallationsMarkePfad(string pfad) { return Path.Combine(pfad, "runtime", "installer", DeinstallationsMarke); }

        /// <summary>Ist das der Rest eines Harness, dessen Entfernen der Installer begonnen hat (Marke da, die Datei seiner Einrichtung nicht mehr)?</summary>
        public static bool HatDeinstallationsRest(string pfad) { return !HatHarnessDatei(pfad) && !HatAltenHarness(pfad) && File.Exists(DeinstallationsMarkePfad(pfad)); }

        /// <summary>Der Ordner mit dem Rest eines halb entfernten Harness: der gewählte Ordner oder einer der Zwischenordner („Harness“, „Harness-2“ …) daneben; sonst leer.</summary>
        public static string DeinstallationsRestFinden(string gewaehlt)
        {
            if (string.IsNullOrEmpty(gewaehlt)) return "";
            if (HatDeinstallationsRest(gewaehlt)) return gewaehlt;
            for (int n = 1; n <= MaxFreierOrdner; n++)
            {
                string c = HarnessPlatzNr(gewaehlt, n);
                if (HatDeinstallationsRest(c)) return c;
            }
            return "";
        }

        /// <summary>Der erste Zwischenordner („Harness“, „Harness-2“ …) neben dem gewählten Ordner, in dem ein Harness liegt; sonst leer.</summary>
        public static string ZwischenHarness(string gewaehlt)
        {
            if (string.IsNullOrEmpty(gewaehlt)) return "";
            for (int n = 1; n <= MaxFreierOrdner; n++)
            {
                string c = HarnessPlatzNr(gewaehlt, n);
                if (HatEinenHarness(c)) return c;
            }
            return "";
        }

        /// <summary>Ein Ordner, in den der Installer einen Harness legen darf: nicht vorhanden, leer oder mit nur dem, was der Installer selbst dort anlegt (`.git` als Rest eines früheren Versuchs oder mit den Ausnahmen für Git, `.accounts` mit den Anmeldungen, `runtime\installer` mit dem Protokoll) oder beim Deinstallieren dort lässt (Anmeldungen, Schlüssel, Projekte, die Sicherung des alten Harness).
        /// Fremde Dateien fasst der Installer nie an und zählt sie nie zu den eigenen.</summary>
        public static bool OrdnerFrei(string pfad)
        {
            try
            {
                if (File.Exists(pfad)) return false;
                if (!Directory.Exists(pfad)) return true;
                foreach (string eintrag in Directory.GetFileSystemEntries(pfad)) if (!EigenerEintrag(eintrag)) return false;
                return true;
            }
            catch (Exception) { return false; }
        }

        /// <summary>Gehört der Eintrag (Datei oder Ordner im Harness-Ordner) dem Installer oder ist er vom Deinstallieren geblieben? `.git` (wie bisher), `.accounts`, `.secrets` und `user-projects` (nur Ordner), `.rootwork-harness`, wenn darin nur die Sicherung des alten Harness liegt,
        /// und `runtime`, wenn darin nur `installer` (das Protokoll) und `verbindung` (die Verbindung) liegen.</summary>
        static bool EigenerEintrag(string eintrag)
        {
            string name = Path.GetFileName(eintrag);
            if (string.Equals(name, ".git", StringComparison.OrdinalIgnoreCase)) return true;
            foreach (string bleibt in new string[] { KontenOrdnerName, SchluesselOrdnerName, ProjekteOrdnerName }) if (string.Equals(name, bleibt, StringComparison.OrdinalIgnoreCase)) return Directory.Exists(eintrag);
            if (string.Equals(name, HarnessEigenerOrdner, StringComparison.OrdinalIgnoreCase)) return Directory.Exists(eintrag) && NurSicherung(eintrag);
            if (string.Equals(name, LaufzeitOrdnerName, StringComparison.OrdinalIgnoreCase))
            {
                if (!Directory.Exists(eintrag)) return false;
                foreach (string e in Directory.GetFileSystemEntries(eintrag))
                {
                    string n = Path.GetFileName(e);
                    if (!string.Equals(n, "installer", StringComparison.OrdinalIgnoreCase) && !string.Equals(n, VerbindungUnterordner, StringComparison.OrdinalIgnoreCase)) return false;
                }
                return true;
            }
            return false;
        }

        /// <summary>Wohin der Harness kommt, soweit sich das vorher an den Dateien sehen lässt (für die Ordnerseite, der volle Pfad): der gewählte Ordner, wenn er frei ist oder schon einen Harness enthält, sonst der erste Platz `&lt;Eltern&gt;\Harness\&lt;Name&gt;`, `&lt;Eltern&gt;\Harness-2\&lt;Name&gt;` …, der frei ist oder einen Harness enthält. Der Schritt „Harness installieren“ nimmt genau diesen Platz.</summary>
        public static string HarnessPlatz(string gewaehlt)
        {
            if (string.IsNullOrEmpty(gewaehlt)) return gewaehlt;
            if (HatEinenHarness(gewaehlt)) return gewaehlt;
            // issue-166 (Mangel aus Paket 243): hat der Installer den Harness früher in einen Zwischenordner gelegt, weil im gewählten Ordner fremde Dateien lagen, und räumt die Person diesen Ordner später leer, bleibt der vorhandene Harness der Ort:
            // ein zweiter Harness im geräumten Ordner entstünde neben dem ersten, und Rootwork (harnessFolder) fände nur den alten
            string vorhanden = ZwischenHarness(gewaehlt);
            if (vorhanden.Length > 0) return vorhanden;
            if (OrdnerFrei(gewaehlt)) return gewaehlt;
            for (int n = 1; n <= MaxFreierOrdner; n++)
            {
                string c = HarnessPlatzNr(gewaehlt, n);
                if (PlatzBrauchbar(c)) return c;
            }
            return gewaehlt;
        }

        /// <summary>Ist der Harness an einen anderen Platz gekommen (Zwischenordner), muss das Hilfsprogramm den neuen Elternordner kennen, sonst sucht es ihn unter `harnessFolder` plus Name am alten Ort und Rootwork sieht ihn als „nicht installiert“ (harnessTarget in rootwork-ai-helper.mjs): `config --set harnessFolder=&lt;neuer Elternordner&gt;`, wie es beim anderen Ordner der Person schon geschieht.
        /// Lässt sich das nicht speichern, steht ein Satz im Ende und der Lauf ist nicht „Fertig“.</summary>
        void HarnessOrdnerMerken()
        {
            Harness.OrdnerFehler = "";
            if (harnessZwischenordner.Length == 0 || Privat) return;
            string eltern = HarnessEltern;
            bool formOk = Regex.IsMatch(eltern, "^[A-Za-z0-9 ._/\\\\:~-]{1,200}$") && eltern.IndexOf("..", StringComparison.Ordinal) < 0;
            LaufErgebnis c = formOk ? Lauf("node " + Programm + " config --set \"harnessFolder=" + eltern + "\"", 60000, VerbindungOrdner) : null;
            if (c == null || !c.Ok)
                Harness.OrdnerFehler = "Rootwork findet den Harness im Ordner " + Harness.Ordner + " nicht, weil sich die Einstellung dafür auf diesem Rechner nicht speichern ließ. " + RunnerSaetze.NochEinmal;
        }

        /// <summary>Wie oft der Installer den Harness laden will, wenn das Laden scheitert und der Zugang trotzdem als „ja“ gemessen ist (ein Ausfall des Augenblicks).</summary>
        const int HarnessVersuche = 3;

        /// <summary>Schritt „Harness installieren“ (Owner 16.11.2026: kein Fenster, keine Frage, der Installer entscheidet selbst): der Platz ist der, den die Ordnerseite genannt hat (HarnessPlatz). Dort richtet er den Harness ein, bringt einen vorhandenen auf den neuesten Stand oder löst den alten ab.
        /// Gelungen ist es erst, wenn der Installer den Harness selbst gemessen hat. Ein Fehler wirft einen Satz für die Person; war der Harness schon da, bleibt der bisherige Stand (Harness.AktualisierungFehler).</summary>
        string HarnessInstallieren()
        {
            Harness.Grund = ""; Harness.Aktualisierung = ""; Harness.AktualisierungFehler = ""; Harness.GewaehlterOrdner = ""; Harness.OrdnerFehler = "";
            HarnessZugangsfehler = false; harnessGescheitert = true;
            string gewaehlt = GewaehlterOrdner, ziel = HarnessPlatz(gewaehlt);
            bool anderer = !GleicherPfad(ziel, gewaehlt);
            harnessZwischenordner = anderer ? Path.GetFileName(Path.GetDirectoryName(ziel)) : "";
            Harness.Ordner = HarnessOrdner; Harness.NeuereFassung = ""; Harness.AlterRest = ""; Harness.AlteBoards.Clear();
            if (!PlatzBrauchbar(ziel))
                throw HarnessFehler("Der gewählte Ordner " + gewaehlt + " ist belegt, und neben ihm war unter „Harness“ bis „" + HarnessUnterordnerName(MaxFreierOrdner) + "“ kein Platz für den Harness. Der Installer fasst fremde Dateien nie an. " + RunnerSaetze.NochEinmal);
            if (anderer) { Harness.GewaehlterOrdner = gewaehlt; Log("Harness: der gewählte Ordner ist nicht frei, oder daneben liegt schon ein Harness; der Installer nimmt " + Harness.Ordner, false); }
            bool warDa = HarnessGemessen(), alt = AlterSteuertMit(HarnessOrdner);
            string vorher = HarnessVersion(HarnessOrdner), fehler = null;
            Harness.WarSchonDa = warDa;
            SicherungFreigeben(HarnessOrdner);
            AlteAufgabenHeilen(HarnessOrdner);
            try { HarnessEinrichten(HarnessOrdner); }
            catch (Exception e) { fehler = e.Message; }
            Harness.Belegt = HarnessGemessen();
            // Rootwork soll den Harness an seinem Platz finden, auch wenn das Aktualisieren scheitert
            if (Harness.Belegt) { Harness.Version = HarnessVersion(HarnessOrdner); PlatzAbgleichen(); HarnessOrdnerMerken(); }
            if (fehler != null && !Harness.Belegt) throw HarnessFehler(fehler);
            if (fehler != null)
            {
                Harness.AktualisierungFehler = Schwaerze((warDa ? "Der Harness konnte nicht auf den neuesten Stand gebracht werden. Der bisherige Stand bleibt erhalten. " : "Der Harness liegt im Ordner, seine Einrichtung ist aber nicht zu Ende gekommen. ") + fehler);
                throw new Exception(Harness.AktualisierungFehler);
            }
            if (!Harness.Belegt) throw HarnessFehler("Der Harness ist im Ordner " + HarnessOrdner + " nicht zu finden, obwohl seine Einrichtung ihn meldet. " + RunnerSaetze.NochEinmal);
            harnessGescheitert = false;
            if (Reparieren && Harness.NeuereFassung.Length == 0) { Harness.Aktualisierung = "aktuell"; Log("[harness] repariert (Version " + Harness.Version + ")", true); return "repariert: die Dateien sind auf dem ausgelieferten Stand"; }
            if (!warDa) { Log("[harness] installiert (Version " + Harness.Version + ")", true); return alt ? "installiert, der alte Harness ist abgelöst" : "installiert"; }
            if (Harness.NeuereFassung.Length > 0) { Harness.Aktualisierung = "aktuell"; return "war schon installiert, in einer neueren Fassung (" + Harness.NeuereFassung + ")"; }
            Harness.Aktualisierung = Harness.Version != vorher ? "aktualisiert" : "aktuell";
            if (Harness.Aktualisierung == "aktuell") return "war schon installiert, ist aktuell";
            Log("[harness] aktualisiert auf " + Harness.Version, true);
            return "aktualisiert auf Version " + Harness.Version;
        }

        /// <summary>Die Person hat „Reparieren“ gewählt: die Dateien des Harness kommen auf den ausgelieferten Stand; Projekte, Anmeldungen und Einstellungen bleiben.</summary>
        public bool Reparieren;

        /// <summary>Geänderte und fehlende Dateien ersetzt die Einrichtung selbst. Zwei Dateien, die sie nur liest, halten sie an, wenn sie unlesbar sind: Die kommen vorher zur Seite (nie gelöscht).</summary>
        void KaputtesBeiseite(string ziel)
        {
            foreach (string datei in new string[] { HarnessMerkmal(ziel), Path.Combine(ziel, HarnessEigenerOrdner, "plugin", ".claude-plugin", "marketplace.json") })
            {
                if (!File.Exists(datei)) continue;
                try { if (new System.Web.Script.Serialization.JavaScriptSerializer().DeserializeObject(File.ReadAllText(datei, Encoding.UTF8)) is Dictionary<string, object>) continue; }
                catch (Exception) { }
                string beiseite = Path.Combine(ziel, "runtime", "installer", "vor-reparatur");
                Directory.CreateDirectory(beiseite);
                string nach = Path.Combine(beiseite, DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Path.GetFileName(datei));
                File.Move(datei, nach);
                Log("[reparieren] unlesbar, liegt jetzt in " + nach, true);
            }
        }

        /// <summary>Zugang prüfen, laden, den Ordner als Git-Repo anlegen (falls er noch keines ist), einrichten, einen alten Harness ablösen, das Konto binden. Jeder Fehler ist ein Satz für die Person mit dem nächsten Schritt.</summary>
        void HarnessEinrichten(string ziel)
        {
            // der Zugang gilt, wie er jetzt ist, nie allein, wie er auf der Seite „Anmeldungen“ war (Probe vom 17.11.2026)
            if (ZugangStatus != "ja" || !GhBelegt(KontoOrdner("gh")))
            {
                Melde("Der Zugang zum Harness bei GitHub wird noch einmal geprüft …", 5);
                HarnessZugangMehrfach(3);
            }
            if (ZugangStatus == "nein") { HarnessZugangsfehler = true; throw new Exception(ZugangFehlerSatz()); }
            Harness.Versucht = true;
            string temp = EigenesTemp("h");
            if (temp.Length == 0) throw new Exception("Der Installer kann im Temp-Ordner nichts ablegen. Starte den Rechner neu und öffne den Installer noch einmal.");
            try
            {
                string installer = Path.Combine(HarnessLaden(temp), "install.mjs");
                if (Reparieren) KaputtesBeiseite(ziel);
                Melde("Der Harness wird eingerichtet …", 40);
                GitRepoSichern(ziel);
                HarnessEinrichtungOderFehler(installer, ziel);
                if (AlterSteuertMit(ziel))
                {
                    AltenHarnessAbloesen(ziel);
                    // die Sicherung nimmt auch das Git-Repo des alten mit: der Ordner bekommt ein eigenes, und die Einrichtung trägt sich darin ein
                    if (GitRepoSichern(ziel)) HarnessEinrichtungOderFehler(installer, ziel);
                }
                KontoBinden();
            }
            finally { RekursivLoeschen(temp); TempAufraeumen(); }
        }

        /// <summary>Lädt das Repo des Harness mit der GitHub-Anmeldung im Ordner des Kontos in den eigenen Temp-Ordner. Scheitert das, misst der Installer den Zugang noch einmal: „nein“ erklärt den Fehler mit demselben Satz wie die Seite „Anmeldungen“; „ja“ heißt, es war ein Ausfall des Augenblicks, und er versucht es noch einmal (höchstens dreimal).</summary>
        string HarnessLaden(string temp)
        {
            for (int versuch = 1; ; versuch++)
            {
                string klon = Path.Combine(temp, "harness-" + versuch);
                Melde("Der Harness wird von GitHub geladen …", 10);
                LaufErgebnis k;
                using (StilleWaechter("Der Harness wird geladen.")) k = Lauf("gh repo clone " + Plan.PluginRepo + " " + Quote(klon) + " -- --depth 1", ZeitlimitMs(20, "RW_INSTALLER_HARNESS_ZEITLIMIT_SEK"), temp);
                if (k.Ok && File.Exists(Path.Combine(klon, "install.mjs"))) return klon;
                if (k.Ok) throw new Exception("Im Repo des Harness fehlt die Datei für die Einrichtung. Melde dich bei der Leitung von Rootwork.");
                if (k.Fehlt) throw new Exception("Die GitHub CLI lässt sich nicht starten, darum konnte der Harness nicht geladen werden. Starte den Rechner neu und öffne den Installer noch einmal.");
                if (k.Exitcode == -1) throw new Exception("Das Laden des Harness hat zu lange gedauert und wurde abgebrochen. " + RunnerSaetze.NochEinmal);
                HarnessZugangsfehler = true;
                HarnessZugangMehrfach(2);
                if (ZugangStatus == "nein") throw new Exception(ZugangFehlerSatz());
                if (versuch >= HarnessVersuche || abgebrochen) throw new Exception("Der Harness ließ sich nicht von GitHub laden. " + ZugangWegNochmal);
                Log("[harness] Versuch " + versuch + " von " + HarnessVersuche + " ist gescheitert, der Zugang ist " + (ZugangStatus == "ja" ? "gemessen: ja" : "nicht messbar") + "; der Installer versucht es noch einmal", true);
                Melde("Das Laden hat nicht geklappt, der Zugang ist aber da. Der Installer versucht es noch einmal …", 5);
                Thread.Sleep(ZugangPauseMs());
            }
        }

        /// <summary>Der Harness-Ordner als Git-Repo, mit den Ausnahmen für Zugänge und Laufzeitdaten vor jedem Sichern; ein vorhandenes Repo bleibt. Wahr, wenn es hier neu entstand.</summary>
        bool GitRepoSichern(string ziel)
        {
            Directory.CreateDirectory(ziel);
            AusnahmenSichern(ziel);
            string git = Path.Combine(ziel, ".git");
            if (File.Exists(git) || File.Exists(Path.Combine(git, "HEAD"))) return false;
            if (!Lauf("git -C " + Quote(ziel) + " init -b main", 60000, null).Ok) throw new Exception("Der Ordner " + ziel + " ließ sich nicht als Git-Repo anlegen. " + RunnerSaetze.NochEinmal);
            return true;
        }

        void HarnessEinrichtungOderFehler(string installer, string ziel)
        {
            HarnessAntwort a = HarnessEinrichtung(installer, ziel);
            string eigene = HarnessKern(ziel, "update", "install.mjs");
            if (a.Code == "AELTERE_FASSUNG" && File.Exists(eigene))
            {
                // im Ordner liegt schon eine neuere Fassung: sie bleibt, und ihre eigene Einrichtung schließt an, was dieser Lauf weiß (eine unfertige bringt sie damit zu Ende)
                string neuer = Maschine.T(a.Daten, "installiert");
                Harness.NeuereFassung = neuer.Length > 0 ? neuer : HarnessVersion(ziel);
                Log("[harness] eine neuere Fassung ist schon eingerichtet (" + Harness.NeuereFassung + "); der Installer lässt sie stehen", true);
                a = HarnessEinrichtung(eigene, ziel);
            }
            if (!a.Ok) throw new Exception(HarnessGrund(a, "Die Einrichtung des Harness ist gescheitert."));
        }

        /// <summary>Ein Lauf der Einrichtung des Harness mit allem, was der Installer weiß: Konto, Name und Adresse für Git, Rootwork, Roadmap und Agentenkonto. Ein weiterer Lauf ändert nichts und schließt an, was inzwischen möglich ist.</summary>
        HarnessAntwort HarnessEinrichtung(string installer, string ziel)
        {
            StringBuilder b = new StringBuilder(Quote(installer) + " install --target " + Quote(ziel) + " --konto " + KontoName);
            // ein privater Harness arbeitet ohne Rootwork und nimmt auch Name und Adresse nicht von dort
            if (!Privat)
            {
                b.Append(" --rootwork " + Quote(Plan.Seite));
                if (!Plan.IstFirma && GitNameForm.IsMatch(Plan.Name) && GoogleAdresseForm.IsMatch(Plan.Adresse)) b.Append(" --git-name " + Quote(Plan.Name) + " --git-email " + Quote(Plan.Adresse));
                string agent = Plan.IstFirma ? GitHubKonto : Plan.AgentKonto;
                if (agent.Length > 0) b.Append(" --agentenkonto " + Quote(agent));
            }
            if (Plan.Roadmap.Length > 0) b.Append(" --roadmap " + Quote(Plan.Roadmap));
            using (StilleWaechter("Der Harness wird eingerichtet."))
                return HarnessAufruf("Harness einrichten", b.ToString(), ZeitlimitMs(20, "RW_INSTALLER_HARNESS_ZEITLIMIT_SEK"), ziel);
        }

        /// <summary>Im Ordner liegt noch der alte Harness, der neue ist daneben eingerichtet: der neue stellt um. Er legt alles außer Projekten und Zugängen in eine Sicherung und löscht nichts. Damit der alte Agent währenddessen nichts anfängt, hält der Installer vorher dessen geplante Aufgaben an;
        /// Autostart und Aufgaben verschwinden erst, wenn das Umstellen gelungen ist. Scheitert es, schaltet er genau die Aufgaben wieder ein, die vorher an waren: der alte steuert weiter mit, der Harness ist nicht eingerichtet, und der Grund sagt es.</summary>
        void AltenHarnessAbloesen(string ziel)
        {
            Melde("Der alte Harness wird abgelöst …", 70);
            bool fertig = false;
            string grund = "", offen = "", sicherung = "";
            nachAbbruch = delegate { AlteAufgabenZurueck(ziel); };
            try
            {
                string fest = AlteAufgabenAnhalten(ziel);
                if (fest.Length > 0) grund = fest + RunnerSaetze.NochEinmal;
                else
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(UmstellungOffen(ziel)));
                    File.WriteAllText(UmstellungOffen(ziel), "Der Installer hat begonnen, den alten Harness abzulösen.", new UTF8Encoding(false));
                    HarnessAntwort u = HarnessBefehl("Umstellen vom alten Harness", "umstellung einschalten", ZeitlimitMs(20, "RW_INSTALLER_HARNESS_ZEITLIMIT_SEK"));
                    lock (aufgabenSperre) fertig = umgestellt = u.Ok && !HatAltenHarness(ziel);
                    if (fertig) sicherung = Maschine.T(u.Daten, "sicherung");
                    else grund = u.Code == "NUR_PERSON" ? "Das Umstellen darf nur ein Mensch starten. Öffne den Installer selbst mit einem Doppelklick." : HarnessGrund(u, "Das Umstellen ist gescheitert.");
                }
            }
            finally
            {
                // liegt der alte noch erkennbar da, braucht der nächste Lauf den Zettel nicht
                if (fertig || HatAltenHarness(ziel)) File.Delete(UmstellungOffen(ziel));
                if (!fertig) offen = AlteAufgabenZurueck(ziel);
                nachAbbruch = null;
            }
            if (!fertig) throw new Exception("Der neue Harness liegt im Ordner, der alte ist aber noch nicht abgelöst und steuert weiter mit. " + MitOffenen(grund, offen));
            Harness.Sicherung = sicherung.Length > 0 ? sicherung : SicherungsOrdner(ziel);
            AlteAufgabenWegraeumen(ziel);
        }

        /// <summary>Der Satz des Harness, dass alles wieder wie vorher sei, gilt nur, wenn auch die geplanten Aufgaben des alten Agenten wieder laufen: blieb eine aus, steht dort stattdessen, welche.</summary>
        static string MitOffenen(string grund, string offen)
        {
            const string wieVorher = "Es ist alles wieder wie vorher. ";
            if (offen.Length == 0) return grund;
            string g = grund.Replace(wieVorher, "");
            return g.EndsWith(RunnerSaetze.NochEinmal, StringComparison.Ordinal) ? g.Substring(0, g.Length - RunnerSaetze.NochEinmal.Length) + offen + RunnerSaetze.NochEinmal : g + " " + offen + RunnerSaetze.NochEinmal;
        }

        // ---- Autostart und geplante Aufgaben des alten Harness. Beides liegt außerhalb seines Ordners; die Aufgaben ändert nur sein eigener Befehl (harness-core\firm\runner-aufgabe.mjs), nur im Lauf, den die Person gestartet hat.

        readonly object aufgabenSperre = new object();
        /// <summary>Die Boards, deren geplante Aufgabe an war und die der Installer gerade angehalten hat. Dieselbe Liste steht auf der Platte (AlteAufgabenZettel): endet der Installer mittendrin, holt der nächste Lauf es nach (AlteAufgabenHeilen).</summary>
        List<string> angehalten = new List<string>();
        /// <summary>Das Umstellen ist gelungen: ab hier schaltet niemand die Aufgaben des alten Agenten wieder ein.</summary>
        bool umgestellt;

        static string AlteAufgabenZettel(string ordner) { return Path.Combine(ordner, LaufzeitOrdnerName, "installer", "alte-aufgaben.json"); }

        void ZettelSchreiben(string ordner)
        {
            string datei = AlteAufgabenZettel(ordner);
            try
            {
                if (angehalten.Count == 0) { File.Delete(datei); return; }
                Directory.CreateDirectory(Path.GetDirectoryName(datei));
                File.WriteAllText(datei, new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "boards", angehalten } }), new UTF8Encoding(false));
            }
            catch (Exception e) { Log("Die Liste der angehaltenen Aufgaben ließ sich nicht schreiben: " + e.Message, false); }
        }

        const string BoardForm = "^[A-Za-z0-9][A-Za-z0-9._-]*\\z";

        /// <summary>Der Befehl des alten Harness für seine geplanten Aufgaben: im Ordner oder, nach dem Umstellen, in der neuesten Sicherung; sonst leer.</summary>
        static string AlterAufgabenBefehl(string ordner)
        {
            string teil = Path.Combine("harness-core", "firm", "runner-aufgabe.mjs"), sicherungen = SicherungsOrdner(ordner);
            if (File.Exists(Path.Combine(ordner, teil))) return Path.Combine(ordner, teil);
            if (!Directory.Exists(sicherungen)) return "";
            string[] alle = Directory.GetDirectories(sicherungen, "alt-*");
            Array.Sort(alle, StringComparer.Ordinal);
            for (int i = alle.Length - 1; i >= 0; i--) if (File.Exists(Path.Combine(alle[i], teil))) return Path.Combine(alle[i], teil);
            return "";
        }

        static bool AlterBefehlImOrdner(string ordner) { return File.Exists(Path.Combine(ordner, "harness-core", "firm", "runner-aufgabe.mjs")); }

        /// <summary>Die Boards des alten Agenten: je Einstellungsdatei in runtime\runner eines.</summary>
        static List<string> AlteBoards(string ordner)
        {
            List<string> boards = new List<string>();
            string einstellungen = Path.Combine(ordner, LaufzeitOrdnerName, "runner");
            if (AlterAufgabenBefehl(ordner).Length == 0 || !Directory.Exists(einstellungen)) return boards;
            foreach (string datei in Directory.GetFiles(einstellungen, "*.json"))
            {
                string board = Path.GetFileNameWithoutExtension(datei);
                if (!board.EndsWith(".zustand", StringComparison.OrdinalIgnoreCase) && Regex.IsMatch(board, BoardForm)) boards.Add(board);
            }
            return boards;
        }

        /// <summary>Ein Aufruf des alten Befehls: status, ausschalten, einschalten oder entfernen.</summary>
        LaufErgebnis AlteAufgabe(string ordner, string befehl, string board)
        {
            // die Aufgabe heißt nach dem Ordner des Harness; aus der Sicherung heraus kennt der Befehl ihn nicht mehr
            string argumente = Quote(AlterAufgabenBefehl(ordner)) + " " + befehl + " --board " + board + (AlterBefehlImOrdner(ordner) ? "" : " --harness-wurzel " + Quote(ordner));
            LaufErgebnis r = StarteProzess(new ProcessStartInfo("node", argumente), 2 * 60 * 1000, ordner, null, true);
            string grund = r.Ok || AufgabeFehlte(r) ? "" : AlterGrund(r);
            Log("Geplante Aufgabe des alten Agenten, " + befehl + " (" + board + ") -> Exitcode " + r.Exitcode + (AufgabeFehlte(r) ? " (es gibt keine)" : grund.Length > 0 ? grund : ""), false);
            return r;
        }

        /// <summary>Windows nennt MSFT_ScheduledTask im Fehler, wenn es die Aufgabe nicht gibt.</summary>
        static bool AufgabeFehlte(LaufErgebnis r) { return !r.Ok && (r.Ausgabe ?? "").IndexOf("MSFT_ScheduledTask", StringComparison.OrdinalIgnoreCase) >= 0; }

        /// <summary>Warum Windows die Änderung an einer Aufgabe ablehnte („: Zugriff verweigert“), ohne den Namen des Befehls und ohne die Stelle im Skript; leer, wenn es nichts sagte.</summary>
        static string AlterGrund(LaufErgebnis r)
        {
            Match m = Regex.Match(r.Ausgabe ?? "", "FEHLER: (?:Aufgabe [^:\\r\\n]+: )?(.*)", RegexOptions.Singleline);
            string t = Regex.Replace(m.Groups[1].Value, "(?:In Zeile:|At line:).*", "", RegexOptions.Singleline);
            t = OhneBefehlsteile(Regex.Replace(Regex.Replace(t, "\\s+", " ").Trim(), "^[A-Za-z]+-[A-Za-z]+ ?: ?", ""));
            return t.Length > 0 ? ": " + t.TrimEnd('.', ' ') : "";
        }

        /// <summary>Hält vor dem Umstellen jede geplante Aufgabe des alten Agenten an, die an ist, und merkt sie sich. Eine, die schon aus ist oder die es nicht gibt, bleibt, wie sie ist. Liefert den Satz, warum es nicht ging; leer, wenn alle stillstehen.</summary>
        string AlteAufgabenAnhalten(string ordner)
        {
            foreach (string board in AlteBoards(ordner))
            {
                bool gemerkt = angehalten.Contains(board);
                if (!gemerkt)
                {
                    LaufErgebnis stand = AlteAufgabe(ordner, "status", board);
                    if (AufgabeFehlte(stand) || stand.Ok && Regex.IsMatch(stand.Ausgabe ?? "", "\"zustand\"\\s*:\\s*\"Disabled\"")) continue;
                    // lässt sich der Stand nicht lesen, sind die Angaben des Agenten für dieses Board kaputt: die Aufgabe gilt als eingeschaltet (mit kaputten Angaben startet sie nichts)
                    lock (aufgabenSperre) { angehalten.Add(board); ZettelSchreiben(ordner); }
                }
                LaufErgebnis r = AlteAufgabe(ordner, "ausschalten", board);
                if (r.Ok) continue;
                // Windows hat abgelehnt: die Aufgabe ist, wie sie war. Nur nach einem Zeitlimit oder Abbruch ist das nicht sicher, dann bleibt sie gemerkt
                if (!gemerkt && r.Exitcode >= 0) lock (aufgabenSperre) { angehalten.Remove(board); ZettelSchreiben(ordner); }
                if (!AufgabeFehlte(r)) return "Die geplante Aufgabe seines Agenten für das Board „" + board + "“ ließ sich nicht anhalten" + AlterGrund(r) + ". ";
            }
            return "";
        }

        /// <summary>Schaltet genau die Aufgaben wieder ein, die der Installer angehalten hat, auch nach „Abbrechen“. Liefert je Aufgabe, bei der es nicht ging, einen Satz; sie bleibt gemerkt, und der nächste Lauf versucht es wieder.</summary>
        string AlteAufgabenZurueck(string ordner)
        {
            lock (aufgabenSperre)
            {
                if (umgestellt) return "";
                string satz = "";
                bool vorher = trotzAbbruch;
                trotzAbbruch = true;
                try
                {
                    foreach (string board in angehalten.ToArray())
                    {
                        LaufErgebnis r = AlteAufgabe(ordner, "einschalten", board);
                        // ist der alte Harness schon umgezogen (ein halbes Umstellen), räumt der nächste Lauf seine Aufgabe weg: sie bleibt gemerkt
                        if ((r.Ok || AufgabeFehlte(r)) && AlterBefehlImOrdner(ordner)) angehalten.Remove(board);
                        if (!r.Ok && !AufgabeFehlte(r)) satz += "Die geplante Aufgabe des alten Agenten für das Board „" + board + "“ ist noch ausgeschaltet, denn sie ließ sich nicht wieder einschalten" + AlterGrund(r) + ". ";
                    }
                    ZettelSchreiben(ordner);
                }
                finally { trotzAbbruch = vorher; }
                return satz;
            }
        }

        /// <summary>Was ein früherer Lauf angehalten und nicht wieder eingeschaltet hat (der Rechner ging aus, Windows ließ es nicht zu): liegt der alte Harness noch im Ordner, läuft sein Agent ab jetzt weiter; ist er schon abgelöst, verschwinden die Aufgaben.</summary>
        void AlteAufgabenHeilen(string ordner)
        {
            string datei = AlteAufgabenZettel(ordner);
            lock (aufgabenSperre) { umgestellt = false; angehalten = new List<string>(); }
            if (!File.Exists(datei))
            {
                // blieb beim letzten Mal nur der Autostart liegen, geht er jetzt mit
                if (AlterAufgabenBefehl(ordner).Length > 0 && !AlterBefehlImOrdner(ordner)) AlterAutostartEntfernen(ordner);
                return;
            }
            Dictionary<string, object> d = null;
            try { d = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(datei, Encoding.UTF8)) as Dictionary<string, object>; } catch (Exception) { }
            object boards;
            if (d != null && d.TryGetValue("boards", out boards) && boards is IEnumerable && !(boards is string))
                foreach (object b in (IEnumerable)boards) if (b is string && Regex.IsMatch((string)b, BoardForm)) angehalten.Add((string)b);
            Log("Ein früherer Lauf hat geplante Aufgaben des alten Agenten angehalten: " + string.Join(", ", angehalten.ToArray()), false);
            if (AlterBefehlImOrdner(ordner)) AlteAufgabenZurueck(ordner);
            else AlteAufgabenWegraeumen(ordner);
        }

        /// <summary>Nach dem gelungenen Umstellen: der Autostart und die geplanten Aufgaben des alten Harness verschwinden. Was sich nicht entfernen lässt, startet nichts mehr (die Aufgabe ist aus, das Dashboard liegt in der Sicherung); das Ende nennt es, und der nächste Lauf räumt es weg.</summary>
        void AlteAufgabenWegraeumen(string ordner)
        {
            lock (aufgabenSperre)
            {
                // angehalten sind hier genau die, die an waren
                foreach (string board in angehalten) if (!Harness.AlteBoards.Contains(board)) Harness.AlteBoards.Add(board);
                umgestellt = true; angehalten = AlteBoards(ordner); ZettelSchreiben(ordner);
            }
            if (AlteAufgabenEntfernen(ordner)) return;
            Harness.AlterRest = "Ein Autostart oder eine geplante Aufgabe des alten Harness ließ sich nicht entfernen. Beides startet nichts mehr, und der nächste Lauf des Installers räumt es weg.";
        }

        /// <summary>Entfernt, was der alte Harness außerhalb seines Ordners angelegt hat: den Autostart seines Dashboards (die Verknüpfung im Startordner, die in diesen Ordner zeigt) und die geplanten Aufgaben seines Agenten mit dessen eigenem Befehl.
        /// Beides liefe sonst nach dem Umstellen oder Entfernen weiter. Falsch, wenn etwas blieb.</summary>
        internal bool AlteAufgabenEntfernen(string ordner)
        {
            bool alle = AlterAutostartEntfernen(ordner);
            foreach (string board in AlteBoards(ordner))
            {
                LaufErgebnis r = AlteAufgabe(ordner, "entfernen", board);
                if (r.Ok || AufgabeFehlte(r)) lock (aufgabenSperre) { if (angehalten.Remove(board)) ZettelSchreiben(ordner); }
                else alle = false;
            }
            return alle;
        }

        bool AlterAutostartEntfernen(string ordner)
        {
            bool alle = true;
            if (Directory.Exists(AutostartOrdner()))
                foreach (string lnk in Directory.GetFiles(AutostartOrdner(), "Rootwork Dashboard (*).lnk"))
                {
                    if (!VerknuepfungZeigtAuf(lnk, Path.Combine(ordner, "dashboard"))) continue;
                    bool weg = true;
                    try { File.Delete(lnk); } catch (Exception) { weg = false; }
                    Log("Autostart des alten Dashboards entfernen -> " + (weg ? "ok" : "ließ sich nicht entfernen"), false);
                    alle &= weg;
                }
            return alle;
        }

        /// <summary>Vor dem Entfernen des Harness: nimmt die geplanten Aufgaben seines Agenten weg (je Board eine Datei runtime\harness\runner\&lt;Board&gt;.json). Falsch, wenn eine blieb.</summary>
        internal bool AgentAufgabenEntfernen()
        {
            string ordner = Path.Combine(HarnessWurzel, LaufzeitOrdnerName, "harness", "runner");
            if (!Directory.Exists(ordner)) return true;
            bool alle = true;
            foreach (string datei in Directory.GetFiles(ordner, "*.json"))
            {
                string board = Path.GetFileNameWithoutExtension(datei);
                if (!Regex.IsMatch(board, "^[a-z][a-z0-9-]{0,39}\\z")) continue;
                alle &= HarnessBefehl("Geplante Aufgabe des Agenten entfernen", "runner entfernen --board " + board, 2 * 60 * 1000).Ok;
            }
            return alle;
        }

        /// <summary>Nach den Anmeldungen und vor der Zusammenfassung: die Einrichtung läuft noch einmal aus dem eingerichteten Harness (ohne Netz) und schließt an, was erst jetzt möglich ist; danach prüft sich der Harness selbst. Was er findet, steht in der Zusammenfassung, nie als Befehl.</summary>
        public void HarnessAbschliessen()
        {
            Harness.Offen.Clear(); Harness.Hinweise.Clear(); Harness.Geprueft = false;
            if (abgebrochen || !Harness.Belegt) return;
            HarnessAntwort a = HarnessEinrichtung(HarnessKern(HarnessWurzel, "update", "install.mjs"), HarnessWurzel);
            if (!a.Ok) Harness.Offen.Add(HarnessGrund(a, "Die Anmeldungen ließen sich nicht anschließen."));
            HarnessAntwort p = HarnessBefehl("Harness prüft sich", "rechner pruefen", 5 * 60 * 1000);
            List<Dictionary<string, object>> punkte = p.Punkte();
            foreach (Dictionary<string, object> punkt in punkte)
            {
                // ein privater Harness arbeitet ohne Rootwork: was dazu fehlt, ist dort kein Punkt
                if (Privat && Maschine.T(punkt, "id").StartsWith("rootwork", StringComparison.OrdinalIgnoreCase)) continue;
                bool fehler = Maschine.T(punkt, "stufe") == "fehler";
                if (Maschine.T(punkt, "id") == "agentenkonto")
                {
                    // auf einem Firmenrechner arbeitet nur der Agent: dass sein Konto das einzige ist, ist dort richtig. Einer Person, der Rootwork keines nennt, sagt es AgentkontoSatz; das andere ist auch ohne Agentenkonto fertig
                    if (Plan.IstFirma ? GitHubKonto.Length > 0 : !Privat && Plan.AgentKonto.Length == 0) continue;
                    if (Privat) fehler = false;
                }
                string satz = Schwaerze(OhneBefehlsteile(Maschine.T(punkt, "satz")));
                if (satz.Length == 0 && fehler) satz = "Ein Punkt der Einrichtung fehlt noch. " + RunnerSaetze.NochEinmal;
                List<string> liste = fehler ? Harness.Offen : Harness.Hinweise;
                if (satz.Length > 0 && !liste.Contains(satz)) liste.Add(satz);
            }
            Harness.Geprueft = p.Gelesen && (p.Ok || punkte.Count > 0);
            if (!Harness.Geprueft) Harness.Offen.Add("Der Harness konnte sich nicht selbst prüfen. " + HarnessGrund(p, "Die Prüfung hat nicht geantwortet."));
            Log("[harness] Selbstprüfung: " + (Harness.Geprueft ? Harness.Offen.Count + " offen, " + Harness.Hinweise.Count + " Hinweise" : "keine Antwort"), true);
        }

        /// <summary>Trägt das Konto dieses Laufs im Harness ein (mit dem GitHub-Konto, das dort angemeldet ist: ein anderes meldet der Harness später als Abweichung) und bindet ihn daran: jede Sitzung arbeitet dann mit den Anmeldungen aus .accounts, wie die Verbindung.
        /// Eine Anmeldung, ein Ordner (Owner 26.11.2026: „wo da sich seine Anmeldedaten aus dem Harness rausziehen soll, das Terminal … dann sollte es ja eigentlich keine Probleme geben.“). Klappt es nicht, meldet es die Selbstprüfung am Ende (HarnessAbschliessen).</summary>
        void KontoBinden()
        {
            Melde("Das Konto wird angeschlossen …", 85);
            if (GitHubKonto.Length > 0) HarnessBefehl("Konto im Harness eintragen", "konto anlegen " + KontoName + " --erwartet gh=" + GitHubKonto, 60000);
            HarnessBefehl("Konto im Harness binden", "konto bind --konto " + KontoName, 2 * 60 * 1000);
        }

        /// <summary>Der Harness steht fest: Anmeldungen und Protokoll liegen in seinem Ordner (kam er an einen anderen Platz als gedacht, ziehen sie dorthin), und .gitinfoexclude trägt die Ausnahmen.</summary>
        void PlatzAbgleichen()
        {
            string ziel = HarnessOrdner;
            if (platz.Length > 0 && !GleicherPfad(platz, ziel) && schreibenErlaubt) PlatzWechseln(platz, ziel);
            else if (platz.Length > 0 && !GleicherPfad(platz, ziel)) platz = ziel;
            AusnahmenSichern(ziel);
            UmgebungSetzen();
        }

        // ---- Privater Harness (issue-166, Nachtrag 03.12.2026; Owner: „willst du einen privaten Harness oder einen Firmenharness installieren … ganz zum Anfang“; „die haben immer vorne die bezeichnung (so wie jetzt auch mit
        // rootwork-harness-''name'')“; „funktioniert der hanress ohne rootwork? einfach mit gh board dann erst mal?“). Ohne Kopplung und ohne Verbindung: der Installer richtet denselben Harness ein, nur ohne die Adresse von Rootwork.
        // Die Karten laufen dann über die Boards auf GitHub.

        /// <summary>Hat die Person „Privater Harness“ gewählt? Nur im Modus person.</summary>
        public bool Privat { get { return Plan != null && Plan.OhneVerbindung; } }

        /// <summary>Jeder private Harness heißt rootwork-harness-&lt;Name&gt;.</summary>
        public const string PrivatPraefix = "rootwork-harness-";

        /// <summary>Der Ordner mit dem Namen eines privaten Harness: trägt der letzte Teil das Präfix nicht, setzt der Installer es davor (aus „Leon Pösken“ wird „rootwork-harness-leon-poesken“). Leer bleibt leer.</summary>
        public static string PrivatOrdner(string ordner)
        {
            string o = (ordner ?? "").Trim().TrimEnd('\\', '/');
            if (o.Length == 0) return o;
            string name = Path.GetFileName(o);
            string eltern = Path.GetDirectoryName(o) ?? "";
            if (name.StartsWith(PrivatPraefix, StringComparison.OrdinalIgnoreCase) && PrivatNamensteil(name.Substring(PrivatPraefix.Length)).Length > 0) return o;
            string rest = PrivatNamensteil(name);
            return Path.Combine(eltern, PrivatPraefix + (rest.Length > 0 ? rest : "privat"));
        }

        /// <summary>Der Name hinter dem Präfix: Kleinbuchstaben, Ziffern und Bindestriche (Umlaute ausgeschrieben); ein schon vorhandenes „rootwork-harness“ am Anfang fällt weg.</summary>
        public static string PrivatNamensteil(string name)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in (name ?? "").ToLowerInvariant())
            {
                if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) b.Append(c);
                else if (c == 'ä') b.Append("ae");
                else if (c == 'ö') b.Append("oe");
                else if (c == 'ü') b.Append("ue");
                else if (c == 'ß') b.Append("ss");
                else if (b.Length > 0 && b[b.Length - 1] != '-') b.Append('-');
            }
            string r = b.ToString().Trim('-');
            if (r.StartsWith("rootwork-harness", StringComparison.Ordinal)) r = r.Substring("rootwork-harness".Length).Trim('-');
            return r;
        }

        /// <summary>Der Elternordner der Harnesse auf diesem Rechner: der Elternordner des Ordners aus Rootwork, sonst %USERPROFILE%\WORKSPACES.</summary>
        public static string PrivatEltern(Nutzlast p)
        {
            string vorgabe = Environment.ExpandEnvironmentVariables(p == null ? "" : (p.VorgabeOrdner.Length > 0 ? p.VorgabeOrdner : p.OrdnerRoh.Length > 0 ? p.OrdnerRoh : p.Ordner)).TrimEnd('\\', '/');
            string eltern = vorgabe.Length > 0 ? (Path.GetDirectoryName(vorgabe) ?? "") : "";
            return eltern.Length > 0 ? eltern : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "WORKSPACES");
        }

        /// <summary>Der Vorschlag für einen neuen privaten Harness: rootwork-harness-&lt;Name des Windows-Kontos&gt; im Elternordner.</summary>
        public static string PrivatVorschlag(Nutzlast p)
        {
            return PrivatOrdner(Path.Combine(PrivatEltern(p), Environment.UserName));
        }

        /// <summary>Die privaten Harnesse im Elternordner (Ordner rootwork-harness-…, in denen ein Harness liegt), nach Name sortiert.</summary>
        public static List<string> PrivatGefunden(Nutzlast p)
        {
            List<string> r = new List<string>();
            try
            {
                string eltern = PrivatEltern(p);
                if (!Directory.Exists(eltern)) return r;
                foreach (string d in Directory.GetDirectories(eltern, PrivatPraefix + "*"))
                {
                    // auch ein Harness, dem der Installer wegen fremder Dateien in den freien Ordner „Harness“ daneben ausgewichen ist (HarnessPlatz)
                    string platz = (HarnessPlatz(d.TrimEnd('\\', '/')) ?? "").TrimEnd('\\', '/');
                    if (platz.Length > 0 && HatEinenHarness(platz) && !r.Exists(x => string.Equals(x, platz, StringComparison.OrdinalIgnoreCase))) r.Add(platz);
                }
                r.Sort(StringComparer.OrdinalIgnoreCase);
            }
            catch (Exception) { }
            return r;
        }

        /// <summary>Stille-Wächter (Abschnitt 3.6 der Prüfung 23.11.2026): ein langer Befehl, der keine Zeile meldet (der Klon eines großen Projekts), bleibt für die Person nicht still: nach drei Minuten sagt die Seite es und nennt „Abbrechen“.
        /// Der Wächter beendet nichts selbst (ein langsames Netz ist keine Störung); er endet mit dem Aufruf (using).</summary>
        System.Threading.Timer StilleWaechter(string satz)
        {
            DateTime beginn = DateTime.UtcNow;
            return new System.Threading.Timer(delegate
            {
                int min = (int)(DateTime.UtcNow - beginn).TotalMinutes;
                if (min >= 3) Melde(satz + " Das dauert länger als gewöhnlich (seit " + min + " Minuten). Lass das Fenster offen; mit „Abbrechen“ kannst du jederzeit aufhören.", 50);
            }, null, 30000, 30000);
        }

        /// <summary>Misst, ob der Harness im Ordner liegt, und führt den Stand nach, in beide Richtungen (Owner 23.11.2026: „Wenn irgendwas geklickt wird, muss er neu checken.“): ein Harness, der nach einem Zeitlimit oder in einem Hintergrundprozess doch fertig wurde, gilt jetzt als installiert;
        /// einer, der aus dem Ordner verschwunden ist, nicht mehr. Hat sich nichts geändert, bleibt der Stand, wie er ist.</summary>
        public void HarnessNeuMessen()
        {
            bool da = HarnessGemessen();
            if (da && !Harness.Belegt)
            {
                Harness.Belegt = true; Harness.Grund = ""; Harness.Ordner = HarnessOrdner;
                Harness.Version = HarnessVersion(HarnessOrdner);
                Log("[harness] gemessen: der Harness ist jetzt im Ordner installiert", false);
            }
            else if (!da && Harness.Belegt)
            {
                Harness.Belegt = false; Harness.Grund = "Im Ordner " + HarnessOrdner + " ist der Harness nicht mehr zu finden. Starte den Installer noch einmal.";
                Log("[harness] gemessen: der Harness ist nicht mehr im Ordner", false);
            }
        }

        /// <summary>Vor der Zusammenfassung: der Installer misst noch einmal, was sich seit den Schritten geändert haben kann (Abschnitt 3.10 und 4 der Prüfung 23.11.2026): den Harness, bei einem Firmenrechner mit Agent die Anmeldungen und den Stand des Agenten
        /// und „bereit“ (die Person kann nach dem Schritt Claude angemeldet haben). Im Prüfmodus nur auf Wunsch (RW_INSTALLER_VOR_ENDE=1); das Fenster tut es bei jedem Besuch der Zusammenfassung.</summary>
        public void VorEnde()
        {
            if (abgebrochen) return;
            HarnessNeuMessen();
            if (Plan.IstFirma && Plan.Runner != null && Harness.Belegt && Runner != null && Firma.Halt.Length == 0 && !KopplungFehlt)
            {
                // der Zugang des Agenten aus der Kopplung bekommt hier einen zweiten Versuch (Rootwork nimmt das Gerät manchmal erst nach dem Lauf an), einmal je Lauf
                if (!zugangNachgeholt) { zugangNachgeholt = true; zugangVersucht = false; }
                RunnerPruefen();
            }
            if (Plan.IstFirma && Firma.Gemessen && Firma.Halt.Length == 0 && !KopplungFehlt) FirmaStandLesen();
            // bei einer Person: hat sie das Agentenkonto nach dem Schritt angemeldet (Zurück zur Seite „Agentenkonto“), trägt der Installer es jetzt ein
            if (AgentkontoGefragt && AgentkontoStand.Length > 0 && AgentkontoStand != "ok" && Harness.Belegt && !KopplungFehlt)
            {
                try { AgentkontoEinrichten(); } catch (HinweisException) { }
                Log("Agentenkonto vor der Zusammenfassung neu gemessen -> " + AgentkontoStand, false);
            }
            // alle Anmeldungen sind gemacht: der Harness schließt an, was jetzt da ist, und prüft sich selbst
            HarnessAbschliessen();
        }

        /// <summary>Beim erneuten Besuch der Seite „Verbinden“: misst den Harness (in beide Richtungen) und bei einem Firmenrechner „bereit“ noch einmal und führt die Zeilen der Schritte nach (Harness, Bereitschaft), damit die Seite nicht den Stand von damals zeigt.</summary>
        public void VerbindenNeuMessen(List<Schritt> schritte)
        {
            if (abgebrochen || KopplungFehlt || Firma.Halt.Length > 0 || schritte == null) return;
            bool vorher = Harness.Belegt;
            HarnessNeuMessen();
            Schritt h = schritte.Find(x => x.Id == "harness-installieren");
            if (h != null && Harness.Belegt && !vorher && h.Zustand == SchrittZustand.Fehler) { h.Zustand = SchrittZustand.Fertig; h.Meldung = "installiert (gemessen)"; }
            else if (h != null && !Harness.Belegt && vorher && h.Zustand == SchrittZustand.Fertig) { h.Zustand = SchrittZustand.Fehler; h.Meldung = Harness.Grund; }
            if (Plan.IstFirma && Firma.Gemessen)
            {
                FirmaStandLesen();
                Schritt b = schritte.Find(x => x.Id == "firma-bereit");
                if (b != null)
                {
                    if (Firma.Bereit) { b.Zustand = SchrittZustand.Fertig; b.Meldung = "bereit"; }
                    else { b.Zustand = SchrittZustand.Hinweis; b.Meldung = "noch nicht bereit. " + Firma.Grund; }
                }
            }
        }

        public const string SatzClaudeAngemeldet = "Claude: angemeldet.";
        /// <summary>Privater Harness (Nachtrag 03.12.2026): ohne Rootwork gibt es dort nichts anzufragen.</summary>
        public const string SatzClaudeFehltPrivat = "Claude: noch nicht angemeldet. Hast du einen Zugang, starte den Installer noch einmal und melde dich an.";
        public const string SatzClaudeFehlt = "Claude: noch nicht angemeldet. Hast du einen Zugang, starte den Installer noch einmal und melde dich an; sonst fragst du ihn in Rootwork unter " + PfadRootwork + " mit „Claude anfragen“ an.";

        /// <summary>Das Ende, an einer Stelle berechnet (Fenster und Prüfmodus benutzen dieselbe Berechnung): misst den Harness noch einmal, rechnet den Kopfsatz und schreibt `[harness] …` und `[ende] …` ins Protokoll. „Alles ist installiert“ gibt es nur, wenn der Installer den Harness selbst gemessen hat.</summary>
        public EndeText Ende(List<string> gewaehlt, MaschinenLauf lauf, Dictionary<string, string> namen, string werkzeugFehler, bool werkzeugeGefragt)
        {
            TempAufraeumen();
            // vor dem Ende misst der Installer noch einmal, in beide Richtungen: ein Harness, der nach einem Zeitlimit doch fertig wurde, zählt jetzt; einer, der verschwunden ist, nicht mehr (Lücke 4 der Prüfung 23.11.2026)
            HarnessNeuMessen();
            AgentAnmeldungUebertragen();
            RunnerErgebnis agent = Plan.IstFirma && Plan.Runner != null ? Runner : null;
            // ohne Harness hat das Einrichten des Agenten nie begonnen (Schritt.BrauchtHarness): das Ende sagt es trotzdem
            if (agent == null && Plan.IstFirma && Plan.Runner != null && !Harness.Belegt && !KopplungFehlt && Firma.Halt.Length == 0) agent = new RunnerErgebnis { Board = Plan.Runner.Board, Stufe = RunnerErgebnis.StufeHarnessFehlt };
            EndeText t = EndeText.Berechne(Harness, VerbindungFehler, KopplungFehlt, gewaehlt, lauf, namen, werkzeugFehler, werkzeugeGefragt, Firma, agent);
            // privater Harness (Nachtrag 03.12.2026): eine Verbindung zu Rootwork gibt es nicht, also auch keinen Satz darüber
            if (Privat) t.Info.Remove("Dein Rechner ist mit Rootwork verbunden.");
            if (VerbindungNeustart && Firma.Halt.Length == 0 && !Privat) t.Info.Add(SatzVerbindungNeustart);
            // bei einer Person: der Stand des Agentenkontos in einem Satz (ohne Agentenkonto ist alles andere installiert; der Kopfsatz bleibt)
            if (AgentkontoGefragt && !KopplungFehlt) { string satz = AgentkontoSatz(); if (satz.Length > 0) t.Info.Add(satz); }
            // issue-166: der Stand von Google und der Git-Identität, wenn die Seite „Google verbinden“ gezeigt wurde
            foreach (string g in GoogleEndeZeilen()) t.Info.Add(g);
            // C23 (Owner 03.12.2026: „c inkludiert a richtig? dann c.“): was außer den Zugängen dieses Laufs im Harness liegt und was die Person entfernen ließ
            foreach (string z in ZugaengeEndeZeilen()) t.Info.Add(z);
            // bei einer Person: der Stand bei Claude, frisch gemessen (nicht jede Person hat Claude; den Zugang legt die Leitung auf Anfrage an)
            if (!Plan.IstFirma && !KopplungFehlt && Firma.Halt.Length == 0)
            {
                t.ClaudeAngemeldet = ClaudeGemessen();
                t.Info.Add(t.ClaudeAngemeldet ? SatzClaudeAngemeldet : Privat ? SatzClaudeFehltPrivat : SatzClaudeFehlt);
            }
            if (Firma.Halt.Length > 0) Log("[firmenrechner] angehalten: " + Firma.Halt, true);
            else
            {
                if (Harness.Belegt) Log("[harness] " + (Harness.Aktualisierung == "aktualisiert" ? "aktualisiert" : Harness.WarSchonDa ? "war schon installiert" : "installiert") + (Harness.AktualisierungFehler.Length > 0 ? " (Aktualisierung gescheitert)" : ""), true);
                else
                {
                    // die erste Zeile des Endes ist die Zeile zum Harness
                    string erste = t.Zeilen.Count > 0 ? t.Zeilen[0] : Harness.Zeile;
                    Log("[harness] fehler: " + (erste.StartsWith("Harness: ", StringComparison.Ordinal) ? erste.Substring("Harness: ".Length) : erste), true);
                }
                // ein Firmenrechner: dazu der gemessene Stand aus status
                if (Firma.IstFirma) Log("[firmenrechner] " + (Firma.Bereit ? "bereit" : "nicht bereit: " + (Firma.Grund.Length > 0 ? Firma.Grund : "Der Rechner meldet nicht, dass er bereit ist.")), true);
            }
            foreach (string z in t.Zeilenfolge()) Log("[ende] " + z, false);
            return t;
        }
    }

    /// <summary>Die GitHub-Anmeldung ohne den Anmeldebefehl von gh (Paket 69, Entscheidung E1; derselbe Ablauf wie die GitHub-Anmeldung des Harness): der Gerätecode-Fluss von GitHub (RFC 8628) mit der öffentlichen OAuth-App der GitHub-CLI.
    /// Warum nicht gh selbst: es fasst den Windows-Tresor auch mit --insecure-storage an (`setActiveCredential` in internal/config/config.go löscht den aktiven Eintrag `gh:github.com:` und schreibt das Token eines gleichnamigen Tresor-Eintrags zurück; gelesen 24.11.2026).
    /// gh liest das Token zuerst aus der Umgebung oder der Host-Zeile `oauth_token` in hosts.yml und fragt dann den Tresor nicht: darum schreibt der Installer hosts.yml (Host-Zeile und users.&lt;Konto&gt;) und config.yml (version 1) selbst, nur in den Ordner des Kontos.
    /// Die Kennung der App steht im Quelltext der GitHub-CLI (internal/authflow/flow.go, oauthClientID, „The GitHub CLI OAuth app“) und in der installierten gh.exe (2.96.0); der Gerätecode-Fluss braucht kein Secret. Bereiche: repo, read:org, workflow, project, gist.
    /// Adressen: POST /login/device/code und POST /login/oauth/access_token auf github.com, GET /user auf api.github.com. Nur im Prüfmodus lassen sie sich ersetzen (RW_INSTALLER_GITHUB_URL, RW_INSTALLER_GITHUB_API_URL, RW_INSTALLER_GITHUB_ABSTAND_MS für den Abstand der Nachfragen).
    /// Das Token verlässt diese Klasse nie: es wird weder angezeigt noch protokolliert.</summary>
    public class GitHubGeraetecode
    {
        public const string ClientId = "178c6fc778ccc68e1d6a";
        public const string Bereiche = "repo read:org workflow project gist";
        public const string KonfigInhalt = "version: \"1\"\n";
        public string GithubUrl = "https://github.com";
        public string ApiUrl = "https://api.github.com";
        public string Host = "github.com";
        public string Benutzercode = "";
        public string Adresse = "https://github.com/login/device";
        /// <summary>Nur im Prüfmodus: ein fester Abstand der Nachfragen in Millisekunden statt dem von GitHub (0 = der von GitHub).</summary>
        public int AbstandMs;
        string geraetecode = "";
        int abstand = 5;
        int laeuftAbIn = 900;

        /// <summary>Ein Fehler der Anmeldung mit einem Satz für die Person; Art: netz, antwort, abgelaufen, abgelehnt, geraetefluss_aus, token_ungueltig, gestoppt.</summary>
        public class AnmeldeFehler : Exception
        {
            public readonly string Art;
            public AnmeldeFehler(string art, string text) : base(text) { Art = art; }
        }

        // ein Rechnername mit Anschluss und höchstens drei Pfadteile (der Ersatz-Server der Tests legt GitHub und die Schnittstelle unter /gh und /gh-api ab)
        static readonly Regex AdressForm = new Regex("^https?://[A-Za-z0-9.:-]{1,100}(/[A-Za-z0-9._-]{1,40}){0,3}$");

        /// <summary>Im Prüfmodus: Ersatzadressen und ein fester Abstand aus den Umgebungsvariablen (nur http oder https auf einen Rechnernamen).</summary>
        public void FuerProbe()
        {
            string g = Environment.GetEnvironmentVariable("RW_INSTALLER_GITHUB_URL") ?? "";
            string a = Environment.GetEnvironmentVariable("RW_INSTALLER_GITHUB_API_URL") ?? "";
            int ms;
            if (AdressForm.IsMatch(g)) GithubUrl = g;
            if (AdressForm.IsMatch(a)) ApiUrl = a;
            if (int.TryParse(Environment.GetEnvironmentVariable("RW_INSTALLER_GITHUB_ABSTAND_MS") ?? "", out ms) && ms > 0) AbstandMs = ms;
        }

        static string Lies(HttpWebResponse p)
        {
            using (Stream s = p.GetResponseStream())
            using (StreamReader sr = new StreamReader(s, Encoding.UTF8)) return sr.ReadToEnd();
        }

        static string Anfrage(string methode, string url, string formular, string bearer, int timeoutMs, out int status)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
            r.Method = methode;
            r.UserAgent = "rootwork-installer";
            r.Accept = methode == "GET" ? "application/vnd.github+json" : "application/json";
            r.Timeout = timeoutMs;
            r.ReadWriteTimeout = timeoutMs;
            r.ServicePoint.Expect100Continue = false;
            if (bearer != null) r.Headers[HttpRequestHeader.Authorization] = "Bearer " + bearer;
            try
            {
                if (formular != null)
                {
                    byte[] b = Encoding.UTF8.GetBytes(formular);
                    r.ContentType = "application/x-www-form-urlencoded";
                    r.ContentLength = b.Length;
                    using (Stream s = r.GetRequestStream()) s.Write(b, 0, b.Length);
                }
                using (HttpWebResponse p = (HttpWebResponse)r.GetResponse()) { status = (int)p.StatusCode; return Lies(p); }
            }
            catch (WebException e)
            {
                HttpWebResponse p = e.Response as HttpWebResponse;
                if (p == null) throw new AnmeldeFehler("netz", "GitHub ist von diesem Rechner aus nicht erreichbar. Prüfe das Internet.");
                using (p) { status = (int)p.StatusCode; return Lies(p); }
            }
        }

        static Dictionary<string, object> Json(string text)
        {
            try { return new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string, object>; }
            catch (Exception) { return null; }
        }

        static string Feld(Dictionary<string, object> d, string name)
        {
            object o;
            return d != null && d.TryGetValue(name, out o) && o != null ? Convert.ToString(o) : "";
        }

        static int Zahl(Dictionary<string, object> d, string name, int vorgabe)
        {
            int n;
            return int.TryParse(Feld(d, name), out n) ? n : vorgabe;
        }

        /// <summary>Schritt 1: den Code anfordern (POST /login/device/code). Danach stehen Benutzercode und Adresse da.</summary>
        public void Anfordern()
        {
            int status;
            string text = Anfrage("POST", GithubUrl.TrimEnd('/') + "/login/device/code", "client_id=" + ClientId + "&scope=" + Uri.EscapeDataString(Bereiche), null, 30000, out status);
            Dictionary<string, object> d = Json(text);
            if (Feld(d, "error") == "device_flow_disabled") throw new AnmeldeFehler("geraetefluss_aus", "GitHub lässt diese Anmeldung gerade nicht zu.");
            string dc = Feld(d, "device_code"), uc = Feld(d, "user_code"), uri = Feld(d, "verification_uri");
            if (status < 200 || status >= 300 || Feld(d, "error").Length > 0 || dc.Length == 0 || !Regex.IsMatch(uc, "^[A-Za-z0-9-]{4,20}$") || !Regex.IsMatch(uri, "^https?://\\S{1,200}$"))
                throw new AnmeldeFehler("antwort", "GitHub hat keinen Code geliefert. Versuche es noch einmal.");
            geraetecode = dc; Benutzercode = uc; Adresse = uri;
            abstand = Math.Max(1, Zahl(d, "interval", 5));
            laeuftAbIn = Zahl(d, "expires_in", 900);
        }

        /// <summary>Wie viele Nachfragen nacheinander ohne brauchbare Antwort (das Netz ist kurz weg, GitHub meldet einen Serverfehler, ein Proxy liefert eine Seite statt der Antwort) die Anmeldung hinnimmt, bevor sie aufgibt (Prüfung 24.11.2026: früher beendete schon die erste die Anmeldung, und die Person musste mit einem neuen Code von vorn beginnen, obwohl der erste noch 15 Minuten galt).</summary>
        public const int MaxStoerungen = 6;

        /// <summary>Ein Hinweis des Ablaufs an das Protokoll (nur Sätze ohne Code und Token); null = keiner.</summary>
        public Action<string> Meldung;

        void Melde(string satz)
        {
            if (Meldung != null) { try { Meldung(satz); } catch (Exception) { } }
        }

        /// <summary>Schritt 2: auf die Bestätigung im Browser warten (POST /login/oauth/access_token im Abstand von GitHub, bei slow_down länger). Liefert das Token oder wirft AnmeldeFehler (abgelaufen, abgelehnt, gestoppt). stopp wird alle 100 Millisekunden gefragt.
        /// Eine Nachfrage ohne brauchbare Antwort (netz, Serverfehler, keine lesbare Antwort) ist eine Störung: der Installer fragt weiter und gibt erst nach MaxStoerungen Störungen hintereinander auf (netz).</summary>
        public string Warten(Func<bool> stopp)
        {
            DateTime ende = DateTime.UtcNow.AddSeconds(laeuftAbIn);
            int wartMs = AbstandMs > 0 ? AbstandMs : abstand * 1000;
            int stoerungen = 0;
            while (true)
            {
                DateTime bis = DateTime.UtcNow.AddMilliseconds(wartMs);
                while (DateTime.UtcNow < bis)
                {
                    if (stopp()) throw new AnmeldeFehler("gestoppt", "Die Anmeldung bei GitHub wurde beendet.");
                    Thread.Sleep(50);
                }
                if (DateTime.UtcNow > ende) throw new AnmeldeFehler("abgelaufen", "Der Code ist abgelaufen. Hole einen neuen Code.");
                Dictionary<string, object> d = null;
                bool stoerung = false;
                try
                {
                    int status;
                    string text = Anfrage("POST", GithubUrl.TrimEnd('/') + "/login/oauth/access_token", "client_id=" + ClientId + "&device_code=" + Uri.EscapeDataString(geraetecode) + "&grant_type=" + Uri.EscapeDataString("urn:ietf:params:oauth:grant-type:device_code"), null, 30000, out status);
                    d = Json(text);
                    stoerung = status >= 500 || d == null;
                }
                catch (AnmeldeFehler e)
                {
                    if (e.Art != "netz") throw;
                    stoerung = true;
                }
                if (stoerung)
                {
                    stoerungen++;
                    if (stoerungen == 1) Melde("Anmeldung bei GitHub: die Nachfrage ist gestört (Netz oder GitHub); der Installer fragt weiter");
                    if (stoerungen >= MaxStoerungen) throw new AnmeldeFehler("netz", "GitHub ist von diesem Rechner aus nicht erreichbar. Prüfe das Internet und hole einen neuen Code.");
                    continue;
                }
                if (stoerungen > 0) { Melde("Anmeldung bei GitHub: die Nachfrage geht wieder"); stoerungen = 0; }
                string token = Feld(d, "access_token");
                if (token.Length > 0) return token;
                string fehler = Feld(d, "error");
                if (fehler == "authorization_pending") continue;
                if (fehler == "slow_down") { int n = Zahl(d, "interval", 0); wartMs = AbstandMs > 0 ? AbstandMs : (n > 0 ? n * 1000 : wartMs + 5000); continue; }
                if (fehler == "expired_token") throw new AnmeldeFehler("abgelaufen", "Der Code ist abgelaufen. Hole einen neuen Code.");
                if (fehler == "access_denied") throw new AnmeldeFehler("abgelehnt", "Die Anmeldung wurde bei GitHub abgelehnt.");
                if (fehler == "device_flow_disabled") throw new AnmeldeFehler("geraetefluss_aus", "GitHub lässt diese Anmeldung gerade nicht zu.");
                throw new AnmeldeFehler("antwort", "GitHub hat die Anmeldung nicht angenommen. Versuche es noch einmal.");
            }
        }

        /// <summary>Schritt 3: den Kontonamen zum Token lesen (GET /user). Liefert nur den Namen. Das Token ist zu diesem Zeitpunkt schon da und gilt nur einmal: ein Netzfehler oder Serverfehler beim Lesen des Namens wird bis zu dreimal wiederholt, bevor die Anmeldung scheitert (Prüfung 24.11.2026).</summary>
        public string KontoLesen(string token)
        {
            for (int versuch = 1; ; versuch++)
            {
                int status = 0;
                string text = "";
                AnmeldeFehler netz = null;
                try { text = Anfrage("GET", ApiUrl.TrimEnd('/') + "/user", null, token, 30000, out status); }
                catch (AnmeldeFehler e) { if (e.Art != "netz") throw; netz = e; }
                if ((netz != null || status >= 500) && versuch < 3)
                {
                    Melde("Anmeldung bei GitHub: das Konto ließ sich nicht lesen (Versuch " + versuch + " von 3); der Installer versucht es noch einmal");
                    Thread.Sleep(AbstandMs > 0 ? Math.Min(AbstandMs, 2000) : 2000);
                    continue;
                }
                if (netz != null) throw netz;
                if (status == 401 || status == 403) throw new AnmeldeFehler("token_ungueltig", "GitHub hat die Anmeldung nicht angenommen. Versuche es noch einmal.");
                string login = Feld(Json(text), "login");
                if (status < 200 || status >= 300 || !Regex.IsMatch(login, "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")) throw new AnmeldeFehler("antwort", "GitHub hat keinen Kontonamen geliefert. Versuche es noch einmal.");
                return login;
            }
        }

        /// <summary>Der Text von hosts.yml, wie gh ihn schreibt: die Host-Zeile mit oauth_token, git_protocol und user, dazu users.&lt;Konto&gt;.oauth_token (vier Leerzeichen Einzug, Zeilenende LF).</summary>
        public static string HostsYml(string host, string login, string token)
        {
            return host + ":\n    users:\n        " + login + ":\n            oauth_token: " + token + "\n    git_protocol: https\n    oauth_token: " + token + "\n    user: " + login + "\n";
        }

        /// <summary>Schreibt die Anmeldung in den Ordner von gh im Konto: erst config.yml (version 1, wenn es sie nicht gibt), dann hosts.yml. Nie der Windows-Tresor.</summary>
        public static void AnmeldungSchreiben(string ghOrdner, string host, string login, string token)
        {
            if (!Regex.IsMatch(host, "^[A-Za-z0-9.-]{1,100}$") || !Regex.IsMatch(login, "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")) throw new AnmeldeFehler("antwort", "GitHub hat die Anmeldung nicht angenommen. Versuche es noch einmal.");
            if (!Regex.IsMatch(token, "^[A-Za-z0-9_.~+/=-]{8,512}$")) throw new AnmeldeFehler("token_ungueltig", "GitHub hat die Anmeldung nicht angenommen. Versuche es noch einmal.");
            Directory.CreateDirectory(ghOrdner);
            string konfig = Path.Combine(ghOrdner, "config.yml");
            if (!File.Exists(konfig)) Schreibe(konfig, KonfigInhalt);
            Schreibe(Path.Combine(ghOrdner, "hosts.yml"), HostsYml(host, login, token));
        }

        static void Schreibe(string datei, string text)
        {
            string neu = datei + ".neu";
            try
            {
                File.WriteAllText(neu, text, new UTF8Encoding(false));
                if (File.Exists(datei)) File.Replace(neu, datei, null); else File.Move(neu, datei);
            }
            finally { try { if (File.Exists(neu)) File.Delete(neu); } catch (Exception) { } }
        }
    }
}
