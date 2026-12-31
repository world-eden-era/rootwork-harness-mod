// Paket 243: die Oberfläche des Installers in Windows Forms (Sprachstand C# 5, gebaut mit dem in Windows eingebauten csc.exe). Neun Seiten: Willkommen, Ordner, Prüfliste, Grundinstallation (Node.js, Git, GitHub CLI, Claude Code, Verbindung,
// Zusatzwerkzeuge vorbereiten), Anmeldungen, Verbinden (Kopplung vor den Zusatzwerkzeugen), Werkzeuge, Installation der Werkzeuge, Fertig. Dieselben Schritte wie im Prüfmodus (Ablauf.cs); die Oberfläche zeigt sie nur.
// Den Harness lädt und richtet der Installer selbst ein (Ablauf.cs). Die Zusatzwerkzeuge installiert die Werkzeug-Maschine (Werkzeugkasten.cs): Zustände und Sätze kommen von ihr, nur „moeglich“ ist anwählbar, ein Werkzeug, das scheitert, hält nichts auf.
// Die Zusammenfassung nennt ehrlich, was fehlt: „Fertig. Alles ist installiert.“ steht nur da, wenn der Installer den Harness im Ordner selbst gemessen hat und alle angehakten Werkzeuge fertig sind.
// Im Modus firma der Nutzlast (Firmenrechner, Fassung 4) sind es dieselben neun Seiten und dieselben Schritte; die Texte sprechen von „diesem Rechner“, die Verbindung stellt ihn als Firmenrechner bereit (einrichten, Start, Bereitschaft). Die Zusammenfassung sagt
// „Fertig. Dieser Rechner ist als Firmenrechner mit Rootwork verbunden.“ nur, wenn der Installer den Harness und „Firmengerät: bereit“ selbst gelesen hat. Sie zeigt nur gemessene Zeilen und höchstens Sätze, nie einen Befehl und nie einen Knopf für die Zwischenablage (Owner 16.11.2026: „einmal auf Installieren klicken“): was der Installer selbst tun kann (den Harness aktualisieren, einen freien Ordner nehmen, Werkzeuge des Rechners installieren, die geplante Aufgabe einschalten), tut er; die Person klickt höchstens auf „Hier anmelden“.
// Alle Texte in Nutzersprache: „dein Rechner“ (Firmenrechner: „dieser Rechner“), „die Verbindung“; nie „Hilfsprogramm“, „Helper“, „pair“, „Maschine“. Keine Sätze zu Konten, Plänen oder Schlüsseln: den Grund nennt allein das Hilfsprogramm.
// Anmeldungen (Paket 69): beide Seiten („Anmeldungen“ und „Anmeldungen des Agenten“) melden bei GitHub mit dem Gerätecode an (der Installer zeigt den Code, „GitHub öffnen“ öffnet die Seite, alle 5 Sekunden misst die Seite von selbst) und schreiben nur in den Ordner des Harness (.accounts); der Ordner steht fest,
// sobald die Person die Seite „Ordner“ verlässt. Kein Anmelde- oder Umschaltbefehl von gh; der Code geht nie in die Zwischenablage.
// Zurück (Owner 16.11.2026, Plan Abschnitt 5 D8 und 0.6): ein Verlauf der besuchten Seiten statt einer Rechnung mit Indizes. Zurück ist an, wo keine Arbeit läuft und die Seite nicht „Willkommen“ ist. Die Seiten mit Ergebnis (Prüfliste, Grundinstallation, Verbinden, Installation der Werkzeuge) zeigen beim
// Zurückkehren das gespeicherte Ergebnis und starten nichts neu; die Kopplung wird nie wiederholt. Nach der gelungenen Kopplung steht der Ordner fest (Ordner schreibgeschützt). Nach einer fertigen Installation der Werkzeuge zeigt die Seite Werkzeuge das Ergebnis (Installiertes ohne Haken) und, wenn neue Haken
// gesetzt sind, den Knopf „Weitere Werkzeuge installieren“ (nur die neu Angehakten; die Maschine überspringt Vorhandenes). Die Auswahl der Haken bleibt beim Hin und Her erhalten.
// Gestaltung (Owner 26.11.2026: „richtig geil überarbeiten lassen, diese Ladezustände einfügen“; „nicht … klassischen 2000er Windows“; „eher apple like“): links eine helle Seitenleiste mit dem Weg durch die Schritte, rechts die Seite, unten die Knöpfe.
// Alle Bedienelemente zeichnet Gestaltung.cs selbst. Wo der Installer wartet (Prüfen, Anmelden, Code von GitHub, Bestätigung im Browser, Installieren, Laden des Harness, Zusammenfassung), dreht sich ein Kreis neben einem Satz, der sagt, was gerade geschieht;
// fertig wird er zum Haken. Die Seite „Zusätzliche Werkzeuge“ hat eine Filterleiste nach Abteilungen (vorausgewählt die der Person) und nach Werkzeugbereich (Werkzeugauswahl.cs); GitHub für ein anderes Konto öffnet ein privates Fenster des Standardbrowsers (Browserwahl.cs).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace RootworkInstaller
{
    /// <summary>Die Ordnerwahl mit dem heutigen Dialog von Windows (IFileOpenDialog mit FOS_PICKFOLDERS) statt des Baumdialogs „Ordner suchen“, den FolderBrowserDialog im .NET Framework öffnet (Owner 26.11.2026: „nicht … klassischen 2000er Windows“).
    /// Der Weg ist der von Windows Forms in .NET (github.com/dotnet/winforms, FolderBrowserDialog.cs, TryRunDialogVista, MIT-Lizenz): Dialog erzeugen, SetOptions, SetFolder, Show, GetResult. Die Reihenfolge der Methoden ist die von IFileDialog
    /// in shobjidl_core.h (Microsoft Learn); nach GetResult braucht der Installer keine.</summary>
    static class Ordnerwahl
    {
        const uint FosPickfolders = 0x20, FosForcefilesystem = 0x40, SigdnFilesyspath = 0x80058000;

        [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
        class FileOpenDialogCom { }

        [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileDialog
        {
            [PreserveSig] int Show(IntPtr besitzer);
            void SetFileTypes(uint anzahl, IntPtr arten);
            void SetFileTypeIndex(uint i);
            void GetFileTypeIndex(out uint i);
            void Advise(IntPtr ereignisse, out uint cookie);
            void Unadvise(uint cookie);
            void SetOptions(uint optionen);
            void GetOptions(out uint optionen);
            void SetDefaultFolder(IShellItem ordner);
            void SetFolder(IShellItem ordner);
            void GetFolder(out IShellItem ordner);
            void GetCurrentSelection(out IShellItem eintrag);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string titel);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
            void GetResult(out IShellItem eintrag);
        }

        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem
        {
            void BindToHandler(IntPtr kontext, ref Guid art, ref Guid iid, out IntPtr ergebnis);
            void GetParent(out IShellItem eltern);
            void GetDisplayName(uint form, [MarshalAs(UnmanagedType.LPWStr)] out string name);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern int SHCreateItemFromParsingName(string pfad, IntPtr kontext, ref Guid iid, out IShellItem eintrag);

        /// <summary>Der gewählte Ordner; null bei „Abbrechen“. Der Dialog beginnt im Ordner start, wenn es ihn gibt.</summary>
        public static string Waehle(IWin32Window besitzer, string titel, string start)
        {
            IFileDialog dialog = (IFileDialog)new FileOpenDialogCom();
            try
            {
                uint optionen;
                dialog.GetOptions(out optionen);
                dialog.SetOptions(optionen | FosPickfolders | FosForcefilesystem);
                dialog.SetTitle(titel);
                Guid iid = typeof(IShellItem).GUID;
                IShellItem ordner;
                if (!string.IsNullOrEmpty(start) && Directory.Exists(start) && SHCreateItemFromParsingName(Path.GetFullPath(start), IntPtr.Zero, ref iid, out ordner) == 0) dialog.SetFolder(ordner);
                if (dialog.Show(besitzer.Handle) != 0) return null;
                IShellItem ergebnis;
                dialog.GetResult(out ergebnis);
                string pfad;
                ergebnis.GetDisplayName(SigdnFilesyspath, out pfad);
                return pfad;
            }
            finally { Marshal.ReleaseComObject(dialog); }
        }
    }

    public static class Oberflaeche
    {
        public static int Starte(Nutzlast nutzlast)
        {
            // eine Ausnahme im Fenster selbst (nicht in einem Thread) zeigt sonst den Standarddialog von Windows Forms mit „Weiter“: danach liefe der Installer mit halbem Stand weiter; er endet stattdessen wie bei jedem unerwarteten Fehler (Programm.Absturz)
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate (object quelle, ThreadExceptionEventArgs e) { Programm.Absturz(e.Exception); };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            int seite = 0;
            string s = Environment.GetEnvironmentVariable("RW_INSTALLER_SEITE");
            int.TryParse(s, out seite);
            string bilder = Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER");
            if (!string.IsNullOrEmpty(bilder))
            {
                // Bildmodus (nur für die Belegbilder der Grundseiten): jede Seite als PNG, ohne etwas zu installieren oder anzumelden; die Seiten der Zusatzwerkzeuge zeigt er nie, die Bilder davon kommen aus einem echten Lauf
                InstallerFenster f = new InstallerFenster(nutzlast, 0);
                f.Bildmodus = true;
                f.Bilder(bilder);
                return 0;
            }
            Application.Run(new InstallerFenster(nutzlast, seite));
            return 0;
        }
    }

    public partial class InstallerFenster : Form
    {
        const int SWillkommen = 0, SOrdner = 1, SPruefliste = 2, SGrund = 3, SAnmeldung = 4, SVerbinden = 5, SWerkzeuge = 6, SWerkzeugInstall = 7, SFertig = 8, SFirmaAnmeldung = 9, SAgentkonto = 10;
        // issue-166: die Startfrage (vor allen Seiten, nicht in der Zählung „Schritt n von m“) und die Seiten des Deinstallierens (eine eigene Folge)
        const int SStart = 11, SDeinWas = 12, SDeinWerkzeuge = 13, SDeinLauf = 14, SDeinFertig = 15;
        // issue-166, Plan I3: die Seite „Google verbinden“ steht nach „Verbinden“ (nur auf dem Rechner einer Person)
        const int SGoogle = 16;
        // issue-166, Nachtrag 03.12.2026 (C23): die Seite „Was schon im Harness liegt“ steht in jedem Weg nach dem Laden des Harness (und nach „Google verbinden“), vor den Werkzeugen
        // (Owner 03.12.2026: „das ist doch bei allen wegen so???“; „c inkludiert a richtig? dann c.“)
        const int SZugaenge = 17;
        static readonly string[] Titel = new string[] { "Willkommen", "Ordner", "Prüfliste", "Grundinstallation", "Anmeldungen", "Verbinden", "Werkzeuge", "Installation der Werkzeuge", "Zusammenfassung", "Anmeldungen des Agenten", "Agentenkonto", "Start", "Das wird entfernt", "Werkzeuge", "Entfernen", "Zusammenfassung", "Google verbinden", "Was schon im Harness liegt" };
        static readonly int[] FolgeBasisGoogle = new int[] { SWillkommen, SOrdner, SPruefliste, SGrund, SAnmeldung, SVerbinden, SGoogle, SZugaenge, SWerkzeuge, SWerkzeugInstall, SFertig };
        static readonly int[] FolgePersonGoogle = new int[] { SWillkommen, SOrdner, SPruefliste, SGrund, SAnmeldung, SAgentkonto, SVerbinden, SGoogle, SZugaenge, SWerkzeuge, SWerkzeugInstall, SFertig };
        // das Deinstallieren (Owner 27.11.2026): zuerst was verschwindet (mit den eigenen Projekten), dann die Checkliste der Werkzeuge, dann das Entfernen, dann die Zusammenfassung
        static readonly int[] FolgeDein = new int[] { SDeinWas, SDeinWerkzeuge, SDeinLauf, SDeinFertig };
        // die Reihenfolge der Seiten (die Zahlen sind die Kennungen oben; bei der Person und beim Firmenrechner dieselbe); die Zählung „Schritt n von m“ folgt der Reihenfolge
        static readonly int[] FolgeBasis = new int[] { SWillkommen, SOrdner, SPruefliste, SGrund, SAnmeldung, SVerbinden, SZugaenge, SWerkzeuge, SWerkzeugInstall, SFertig };
        // im Modus firma mit Block runner steht an der Stelle der Anmeldungen die Seite „Anmeldungen des Agenten“: der Harness wird mit dem Konto des Agenten geladen (Owner 24.11.2026: „schritt 5 muss = schritt 7 sein schritt 5 ist irrelevant“)
        static readonly int[] FolgeMitFirmaAnmeldung = new int[] { SWillkommen, SOrdner, SPruefliste, SGrund, SFirmaAnmeldung, SVerbinden, SZugaenge, SWerkzeuge, SWerkzeugInstall, SFertig };
        // bei einer Person nach den Anmeldungen die Seite „Agentenkonto“: das zweite GitHub-Konto für die eigenständigen Läufe ihres Agenten (Owner 25.11.2026: „der installer muss beide Konten ausdrücklich abfragen“)
        static readonly int[] FolgePerson = new int[] { SWillkommen, SOrdner, SPruefliste, SGrund, SAnmeldung, SAgentkonto, SVerbinden, SZugaenge, SWerkzeuge, SWerkzeugInstall, SFertig };
        static readonly Color Gruen = Stil.Akzent;
        static readonly Color Rot = Stil.Fehler;
        static readonly Color Braun = Stil.Warnung;
        /// <summary>Was der Installer bei der Anmeldung sieht (Gegenprüfung 24.11.2026, Befund 54.4): das Passwort nie; das Token von GitHub nimmt er beim Gerätecode selbst entgegen und legt es nur im Ordner dieses Harness ab.</summary>
        public const string SatzToken = "Dein Passwort sieht der Installer nie. Die Anmeldung bei GitHub legt er nur im Ordner dieses Harness ab.";
        static readonly Color Grau = Stil.Nebel;
        /// <summary>Nach „GitHub öffnen“: keine Seite blättert von selbst weiter, der Installer erkennt nur die Anmeldung.</summary>
        const string SatzWartetImBrowser = "Der Installer wartet auf deine Bestätigung im Browser. Danach erkennt er die Anmeldung; wähle dann „Weiter“.";
        /// <summary>Dasselbe auf der Seite „Agentenkonto“: solange der Code wartet, gibt es dort keinen Knopf „Weiter“, nur „Ohne Agentenkonto weiter“, und der bricht die Anmeldung ab; darum nennt der Satz keinen Knopf.</summary>
        const string SatzWartetImBrowserAgentkonto = "Bestätige im Browser. Bleib dann auf dieser Seite, bis die Zeile „Agentenkonto“ einen grünen Haken hat.";
        const string SatzWartetBeiGitHub = "Der Installer wartet auf deine Bestätigung bei GitHub.";
        const string SatzBrowserStartetNicht = "✗ Der Browser lässt sich nicht öffnen. Prüfe, ob auf diesem Rechner ein Browser eingerichtet ist, und wähle „Noch einmal öffnen“.";

        readonly Nutzlast plan;
        readonly Ablauf ablauf;
        readonly Panel inhalt = new Panel();
        readonly Label kopf = new Label();
        readonly Label fuss = new Label();
        /// <summary>Der Weg durch die Schritte in der Seitenleiste (sein Punkt dreht sich, solange der Installer arbeitet).</summary>
        readonly Schrittweg weg = new Schrittweg();
        readonly Button zurueck = new Button();
        readonly Button weiter = new Button();
        readonly Button abbrechen = new Button();
        readonly Button protokollKnopf = new Button();
        int seite;
        /// <summary>Zählt die Seitenwechsel: ein Thread, der nach dem Wechsel fertig wird, ändert die neue Seite nie.</summary>
        int seitenZaehler;
        bool arbeit;
        /// <summary>Läuft gerade Arbeit (Prüfung, Installation, Kopplung)? Dann ist Zurück aus.</summary>
        bool beschaeftigt
        {
            get { return arbeit; }
            set { arbeit = value; ZurueckAktualisieren(); weg.Arbeitet = value; }
        }
        /// <summary>Die besuchten Seiten (Kennungen), die letzte zuletzt: Zurück geht dorthin.</summary>
        readonly List<int> verlauf = new List<int>();
        string ordner;
        /// <summary>Der früher gewählte Ordner dieses Rechners laut Rootwork (bekannteOrdner), sonst leer.</summary>
        string frueherOrdner = "";
        List<PruefZeile> pruefung = new List<PruefZeile>();
        string pruefungOrdner = "";
        /// <summary>Das Ergebnis einer Seite mit Schritten (Grundinstallation, Verbinden): wer zurückkehrt, sieht dieses Ergebnis, und nichts startet neu.</summary>
        class SeitenStand
        {
            public List<Schritt> Schritte; public Func<string> OkSatz; public bool Fertig; public bool Fehler; public string FehlerSatz = "";
        }
        SeitenStand grundStand, verbindenStand, aktuellerStand;
        SchrittAnzeige aktuelleAnzeige;
        bool fehler;
        // Zusatzwerkzeuge
        MaschinenLauf werkzeugLauf;
        string werkzeugHinweis = "";
        /// <summary>Die Liste der Werkzeuge auf der Seite Werkzeuge (null, solange geprüft wird).</summary>
        Werkzeugliste werkzeugListe;
        List<string> gewaehlteIds = new List<string>();
        /// <summary>Alle Werkzeuge, die in einer Runde installiert werden sollten (für die Zusammenfassung).</summary>
        readonly List<string> alleGewaehlt = new List<string>();
        List<Schritt> werkzeugSchritte = new List<Schritt>();
        /// <summary>Das gemeinsame Ergebnis aller Runden der Installation (null = es lief noch keine).</summary>
        MaschinenLauf installLauf;
        bool installStarten;
        string installSatz = "";
        Color installFarbe = Gruen;
        /// <summary>Welche Haken die Person gesetzt hat (je Kennung): sie bleiben beim Hin und Her erhalten.</summary>
        readonly Dictionary<string, bool> hakenStand = new Dictionary<string, bool>();
        /// <summary>Die Filter der Seite Werkzeuge: die gewählten Abteilungen (null vor dem ersten Besuch: dann die der Person; leer: alle) und der Werkzeugbereich (leer: alle). Sie bleiben beim Hin und Her erhalten.</summary>
        List<string> filterAbteilungen;
        string filterBereich = "";
        Label harnessLabel;
        /// <summary>Wie jeder schon besuchte Schritt ausging (je Seite beim Verlassen gemerkt); ein nie besuchter fehlt darin. Die Seitenleiste zeigt für ihn „nicht ausgeführt“.</summary>
        readonly Dictionary<int, Func<Stil.Art>> besucht = new Dictionary<int, Func<Stil.Art>>();
        /// <summary>Das Ergebnis der angezeigten Seite, wenn sie selbst eines kennt (die Anmeldungen, das Agentenkonto, die Werkzeuge); sonst gilt sie beim Verlassen als erledigt.</summary>
        Func<Stil.Art> seitenErgebnis;
        bool seiteGezeigt;

        /// <summary>Wie eine Seite der Anmeldungen ausging (Seitenleiste; der Selbsttest gibt es aus): ohne Zugang zum Harness bei GitHub gescheitert; ohne gemessenen Zugang oder mit einer fehlenden oder fremden Anmeldung „nicht alles erledigt“ (nie „übersprungen“: GitHub kann erledigt sein); sonst erledigt.</summary>
        public static Stil.Art AnmeldeErgebnis(string zugang, bool githubStimmt, bool claudeStimmt)
        {
            if (zugang == "nein") return Stil.Art.Fehler;
            return zugang == "ja" && githubStimmt && claudeStimmt ? Stil.Art.Fertig : Stil.Art.Hinweis;
        }

        /// <summary>Der Hinweis unter der Prüfliste, wenn eine Adresse nicht antwortet: ohne Rootwork geht es nicht, sonst kann die Installation scheitern; den Grund nennt die Zeile „Internetverbindung“. Der Selbsttest gibt beide Fälle aus.</summary>
        public static string NetzHinweis(string netzSatz, bool rootworkErreichbar)
        {
            if (netzSatz.Length == 0) return "";
            return (rootworkErreichbar ? "Weil mindestens eine Adresse nicht erreichbar ist (Zeile „Internetverbindung“), kann die Installation scheitern. " : "Ohne Verbindung zu Rootwork geht es nicht. ") + "Prüfe das Internet und die Firewall und wähle „Aktualisieren“. ";
        }

        /// <summary>Die Titel der Seiten in der Reihenfolge, in der das Fenster sie zeigt (dieselben Reihen wie für die Seiten selbst); der Selbsttest gibt sie aus, damit die Folge ohne Fenster prüfbar ist.</summary>
        public static string[] SeitenTitel() { return SeitenTitel(false); }

        /// <summary>Wie oben; bei einer Person (ohne Agentenkonto) steht „Google verbinden“ nach „Verbinden“ (issue-166).</summary>
        public static string[] SeitenTitel(bool person)
        {
            int[] folge = person ? FolgeBasisGoogle : FolgeBasis;
            string[] t = new string[folge.Length];
            for (int i = 0; i < folge.Length; i++) t[i] = Titel[folge[i]];
            return t;
        }

        /// <summary>Die Seiten dieses Laufs: bei einer Person zehn (mit „Agentenkonto“ nach den Anmeldungen), beim Firmenrechner neun, mit „Anmeldungen des Agenten“ an der Stelle der Anmeldungen, wenn die Nutzlast einen Block runner trägt.</summary>
        /// <summary>Der Titel einer Seite in diesem Lauf: beim privaten Harness heißt „Verbinden“ „Harness laden“ (es gibt dort keine Verbindung zu Rootwork).</summary>
        string TitelVon(int nr) { return plan.OhneVerbindung && nr == SVerbinden ? "Harness laden" : Titel[nr]; }

        int[] Folge
        {
            // die Seite bleibt in der Folge, sobald sie gezeigt wurde (nach den Anmeldungen meldet der Befehl nichts mehr als offen, die Person soll trotzdem von dieser Seite weiterkommen)
            // hier hängt später die Seite „Google verbinden“ nach „Verbinden“ (Plan I3, ein anderer Bauender); der Weg des Deinstallierens hat seine eigene Folge
            // „Google verbinden“ gibt es nur auf dem Rechner einer Person (ein Firmenrechner bekommt keinen Zugang für Mitarbeiter)
            // ein privater Harness (Nachtrag 03.12.2026): ohne Agentenkonto aus Rootwork, „Verbinden“ lädt dort nur den Harness; „Google verbinden“ holt den Zugang des eigenen Google-Projekts (übernommen oder aus Downloads), nie den Zugang für Mitarbeiter
            get { return deinstallieren ? FolgeDein : (ablauf.AgentModus ? FolgeMitFirmaAnmeldung : (plan.IstFirma ? FolgeBasis : (ablauf.AgentkontoGefragt ? FolgePersonGoogle : FolgeBasisGoogle))); }
        }

        // ---- Startfrage und Deinstallieren (issue-166)
        /// <summary>Was die Person auf der Startseite gewählt hat (vorbelegt: Aktualisieren mit gefundenem Harness, sonst Installieren).</summary>
        Startweg startWahl;
        /// <summary>Der Ordner des Harness, den der Installer auf diesem Rechner gefunden hat (leer: keiner).</summary>
        string startGefunden = "";
        /// <summary>Ordner der Nutzlast und Vorschlag der Seite „Ordner“ für den Firmen-Harness (issue-166, Nachtrag 03.12.2026: zurück von „Privater Harness“).</summary>
        string firmaOrdnerPlan = "", firmaOrdner = "";
        /// <summary>Die Person hat „Deinstallieren“ gewählt: die Seiten sind die des Deinstallierens.</summary>
        bool deinstallieren;
        /// <summary>Der Titel in der Seitenleiste (beim Deinstallieren: „… deinstallieren“).</summary>
        Label titelLabel;
        Ablauf deinAblauf;
        Deinstallation dein;
        List<ProjektZeile> deinProjekte = new List<ProjektZeile>();
        List<WerkzeugZeile> deinWerkzeuge = new List<WerkzeugZeile>();
        /// <summary>Welche Projekte und Werkzeuge die Person gewählt hat (Namen und Kennungen); beides beginnt leer.</summary>
        readonly List<string> deinLoeschProjekte = new List<string>(), deinWerkzeugIds = new List<string>();
        List<Schritt> deinSchritte;
        DeinErgebnis deinErgebnis;
        /// <summary>Das Entfernen hat begonnen: danach gibt es kein Zurück mehr.</summary>
        bool deinBegonnen;

        bool firmaAnmeldungenGezeigt;

        /// <summary>„dein Rechner“ oder, beim Firmenrechner, „dieser Rechner“ (Nominativ); Akkusativ: „deinen“ und „diesen“.</summary>
        string DeinRechner { get { return plan.IstFirma ? "dieser Rechner" : "dein Rechner"; } }
        string DeinenRechner { get { return plan.IstFirma ? "diesen Rechner" : "deinen Rechner"; } }

        int Naechste(int id)
        {
            int i = Array.IndexOf(Folge, id);
            return i >= 0 && i + 1 < Folge.Length ? Folge[i + 1] : id;
        }

        /// <summary>Der Text des Knopfes „Weiter“; ein langer Text (Weitere Werkzeuge installieren) bekommt einen breiteren Knopf, Zurück rückt nach links.</summary>
        string WeiterText
        {
            set
            {
                weiter.Text = value;
                // rechts der Hauptknopf, davor Zurück, davor leise Abbrechen (die Fußleiste ist 760 breit, 30 Rand)
                int breite = value.Length > 14 ? 240 : (value.Length > 12 ? 150 : 116);
                weiter.SetBounds(730 - breite, 17, breite, 38);
                zurueck.SetBounds(weiter.Left - 10 - 104, 17, 104, 38);
                abbrechen.SetBounds(zurueck.Left - 8 - 108, 17, 108, 38);
                fuss.Width = Math.Max(120, abbrechen.Left - 40);
            }
        }

        /// <summary>Zurück ist an, wo keine Arbeit läuft, die Seite nicht „Willkommen“ ist und es eine Seite davor gibt.</summary>
        void ZurueckAktualisieren()
        {
            // die Startseite ist die erste (es gibt kein Davor); nach dem Beginn des Entfernens gibt es kein Zurück mehr (der Ordner ist weg oder halb weg)
            zurueck.Enabled = !arbeit && seite != SStart && verlauf.Count > 0 && !(deinBegonnen && (seite == SDeinLauf || seite == SDeinFertig));
        }

        public InstallerFenster(Nutzlast nutzlast, int startseite)
        {
            plan = nutzlast;
            ablauf = new Ablauf(nutzlast);
            ordner = ablauf.HarnessOrdner;
            // issue-166, I2: hat dieser Rechner früher einen Ordner gemeldet (bekannteOrdner aus Rootwork), ist er vorgeschlagen; Ordner und Vorgabe der Nutzlast bleiben, wie sie waren
            frueherOrdner = Startwahl.FruehererOrdner(nutzlast).TrimEnd('\\', '/');
            if (frueherOrdner.Length > 0) ordner = frueherOrdner;
            // die Startfrage (issue-166, Plan I1): findet der Installer einen Harness, ist „Aktualisieren“ vorgewählt, sonst „Installieren“
            startGefunden = Startwahl.HarnessFinden(nutzlast);
            startWahl = Startwahl.Vorwahl(startGefunden, plan.Wunschweg);
            // der Ordner des Firmen-Harness, falls die Person auf der Startseite von „Privater Harness“ zurückwechselt
            firmaOrdnerPlan = plan.Ordner; firmaOrdner = ordner;
            Text = "Rootwork-Installer";
            ClientSize = new Size(1020, 640);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            Font = Stil.Text;
            BackColor = Stil.Flaeche;
            ForeColor = Stil.Tinte;
            Icon bild = Fensterbild.Erzeugen();
            if (bild != null) Icon = bild;

            // links die Seitenleiste: Zeichen, Titel, wo man ist, und der Weg durch die Schritte
            Panel leiste = new Panel { Dock = DockStyle.Left, Width = 260, BackColor = Stil.Leiste };
            leiste.Paint += delegate (object s, PaintEventArgs e) { using (Pen p = new Pen(Stil.Linie)) e.Graphics.DrawLine(p, leiste.Width - 1, 0, leiste.Width - 1, leiste.Height); };
            Markenzeichen marke = new Markenzeichen { Left = 26, Top = 28, Width = 200 };
            Label titel = titelLabel = new Label { Name = "titel", Text = plan.IstFirma ? "Rootwork-Firmenrechner einrichten" : "Rootwork-Harness installieren", ForeColor = Stil.Tinte, Font = Stil.Marke, AutoSize = false, Left = 26, Top = 80, Width = 226, Height = 46 };
            kopf.Name = "kopf"; kopf.ForeColor = Stil.Nebel; kopf.Font = Stil.Klein; kopf.AutoSize = false; kopf.SetBounds(26, 132, 214, 36);
            weg.SetBounds(8, 180, 244, 440);
            leiste.Controls.AddRange(new Control[] { marke, titel, kopf, weg });

            // rechts die Seite und unten die Knöpfe
            Panel rechts = new Panel { Dock = DockStyle.Fill, BackColor = Stil.Flaeche };
            Panel unten = new Panel { Dock = DockStyle.Bottom, Height = 72, BackColor = Stil.Flaeche };
            unten.Paint += delegate (object s, PaintEventArgs e) { using (Pen p = new Pen(Stil.Linie)) e.Graphics.DrawLine(p, 30, 0, unten.Width - 30, 0); };
            zurueck.Name = "zurueck"; zurueck.Text = "Zurück"; zurueck.Click += delegate { ZurueckGeklickt(); };
            weiter.Name = "weiter"; weiter.Text = "Weiter"; weiter.Click += delegate { WeiterGeklickt(); };
            abbrechen.Name = "abbrechen"; abbrechen.Text = "Abbrechen"; abbrechen.Click += delegate { if (AbbruchErlaubt()) Close(); };
            protokollKnopf.Name = "protokoll"; protokollKnopf.Text = "Protokoll öffnen"; protokollKnopf.SetBounds(22, 17, 150, 38); protokollKnopf.Visible = false; protokollKnopf.Click += delegate { ProtokollOeffnen(); };
            fuss.AutoSize = false; fuss.SetBounds(30, 6, 300, 60); fuss.ForeColor = Stil.Warnung; fuss.TextAlign = ContentAlignment.MiddleLeft; fuss.UseMnemonic = false;
            // der Satz im Fuß steht nur da, wenn er etwas sagt: sonst läge das leere Feld über „Protokoll öffnen“ und finge dessen Klicks ab (Prüfung vom 26.11.2026)
            fuss.Visible = false;
            fuss.TextChanged += delegate { fuss.Visible = fuss.Text.Length > 0; };
            unten.Controls.AddRange(new Control[] { protokollKnopf, zurueck, weiter, abbrechen, fuss });
            WeiterText = "Weiter";
            Stil.KnoepfeGestalten(unten);

            // die Seiten liegen mit absoluten Maßen in der Innenfläche (700 breit; ein angedockter Inhalt achtet auf den Rand des Elternfelds)
            Panel aussen = new Panel { Dock = DockStyle.Fill, Padding = new Padding(30, 30, 30, 8), BackColor = Stil.Flaeche };
            inhalt.Dock = DockStyle.Fill;
            inhalt.BackColor = Stil.Flaeche;
            inhalt.ForeColor = Stil.Tinte;
            Stil.KnoepfeGestalten(inhalt);
            aussen.Controls.Add(inhalt);
            rechts.Controls.Add(unten);
            rechts.Controls.Add(aussen);
            aussen.BringToFront();
            Controls.Add(leiste);
            Controls.Add(rechts);
            rechts.BringToFront();
            // kleiner Bildschirm (zum Beispiel 1366 × 768 mit 125 %): das Fenster wird so hoch wie die Arbeitsfläche, und die Seite bekommt einen Bildlauf, damit die Knöpfe unten immer zu sehen sind (Prüfung vom 26.11.2026)
            Rectangle arbeitsflaeche = Screen.FromPoint(Cursor.Position).WorkingArea;
            int zuHoch = Height - arbeitsflaeche.Height;
            if (zuHoch > 0) { ClientSize = new Size(ClientSize.Width, Math.Max(420, ClientSize.Height - zuHoch)); inhalt.AutoScroll = true; }

            FormClosing += delegate (object s, FormClosingEventArgs e)
            {
                // beendet Windows die Sitzung, fragt der Installer nicht: er beendet seine Prozesse und endet
                if (e.CloseReason != CloseReason.UserClosing) { abbruchBestaetigt = true; Ablauf.AllesAbbrechen(); }
                else if (!AbbruchErlaubt()) e.Cancel = true;
            };
            // schließt die Person das Fenster, endet auch das offene Fenster der Anmeldung bei Claude (nur das eigene)
            FormClosed += delegate { ablauf.ClaudeAnmeldungBeenden(); };
            // ohne Vorgabe (RW_INSTALLER_SEITE) beginnt jeder Lauf mit der Startfrage, auch wenn sich der Harness selbst aktualisiert
            // (im Bildmodus führt Bilder() die Seiten selbst)
            Shown += delegate { if (Bildmodus) return; if (startseite <= 0) Gehe(SStart); else Gehe(Folge[Math.Max(0, Math.Min(startseite, Folge.Length - 1))]); };
        }

        /// <summary>Führt etwas auf dem Thread der Oberfläche aus. Ist das Fenster schon zu (die Person hat abgebrochen), tut es nichts, statt den Thread mit einem Fehler zu beenden.</summary>
        void Ui(MethodInvoker m)
        {
            try { if (!IsDisposed && !Disposing) BeginInvoke(m); }
            catch (InvalidOperationException) { }   // auch ObjectDisposedException
        }

        /// <summary>Hat die Person den Abbruch schon bestätigt? Dann fragt das Schließen nicht noch einmal.</summary>
        bool abbruchBestaetigt;

        /// <summary>„Abbrechen“ und das Schließen des Fensters (Lücke 8 der Prüfung 23.11.2026): auch während langer Läufe erlaubt. Wo gearbeitet wird, fragt der Installer einmal nach; bei „Ja“ endet alles, was er gestartet hat, samt Kindprozessen, und das Protokoll sagt es.
        /// Schon Installiertes bleibt: beim nächsten Start misst der Installer neu, was da ist.</summary>
        bool AbbruchErlaubt()
        {
            if (abbruchBestaetigt) return true;
            if (!beschaeftigt) return true;
            string frage = deinstallieren ? "Der Installer entfernt gerade den Harness. Was schon entfernt ist, bleibt entfernt. Starte den Installer danach noch einmal, um den Rest zu entfernen." : "Der Installer arbeitet gerade. Was schon installiert ist, bleibt. Beim nächsten Start misst der Installer neu, was da ist.";
            if (!Rueckfrage.Frage(this, "Jetzt abbrechen?", frage, "Abbrechen", "Weitermachen")) return false;
            abbruchBestaetigt = true;
            ablauf.Log("Die Person hat abgebrochen; alle Prozesse des Installers werden beendet", false);
            Ablauf.AllesAbbrechen();
            return true;
        }

        /// <summary>Öffnet das Protokoll dieses Laufs mit dem Programm, das Windows für Textdateien hat.</summary>
        void ProtokollOeffnen()
        {
            try
            {
                // beim Deinstallieren liegt das Protokoll nicht im Harness-Ordner (er wird gelöscht), sondern im Temp-Ordner
                string datei = deinstallieren && dein != null ? dein.ProtokollSichern() : ablauf.LogDatei;
                if (datei.Length == 0 || !File.Exists(datei)) { Rueckfrage.Meldung(this, "Protokoll", "Es gibt noch kein Protokoll."); return; }
                Process.Start(new ProcessStartInfo(datei) { UseShellExecute = true });
            }
            catch (Exception) { Rueckfrage.Meldung(this, "Protokoll", "Das Protokoll liegt in: " + (deinstallieren && dein != null ? dein.ProtokollSichern() : ablauf.LogDatei)); }
        }

        // ---- Bildmodus

        public bool Bildmodus;

        /// <summary>Im Bildmodus nimmt das Fenster beim Zeigen keinem anderen Fenster den Fokus (siehe Bilder()); sonst wie immer.</summary>
        protected override bool ShowWithoutActivation { get { return Bildmodus; } }

        public void Bilder(string ordnerBilder)
        {
            Directory.CreateDirectory(ordnerBilder);
            // im Modus firma mit Block runner gehört die Seite „Anmeldungen des Agenten“ zu den Bildern (sie zeigt im Bildmodus den Stand „noch niemand angemeldet“)
            if (plan.IstFirma && plan.Runner != null) firmaAnmeldungenGezeigt = true;
            // nur für das Foto der Zusammenfassung mit offenen Punkten des Harness: RW_INSTALLER_BILDER_HARNESS_OFFEN nennt eine Textdatei, eine Zeile je Eintrag, wie ihn der Harness meldet
            string offen = Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_HARNESS_OFFEN");
            if (!string.IsNullOrEmpty(offen) && File.Exists(offen)) foreach (string z in File.ReadAllLines(offen, Encoding.UTF8)) if (z.Trim().Length > 0) ablauf.Harness.Offen.Add(z.Trim());
            // Die Tests fotografieren die Seiten im Bildmodus. Das Fenster muss dafür gezeigt sein (sonst gelten seine Felder als unsichtbar), aber niemand soll es sehen:
            // es steht links außerhalb aller Bildschirme, nicht in der Taskleiste, und nimmt keinem Fenster den Fokus (ShowWithoutActivation).
            // Gemessen 04.12.2026: Ein Gesamtlauf der Tests öffnete beim Owner Fenster des Installers, die sich vor sein Spiel schoben (Owner: „DIGGER DER INSTALLER> ÖFFNET SICH 10000 MAL“).
            StartPosition = FormStartPosition.Manual;
            Location = new Point(SystemInformation.VirtualScreen.Left - Width - 200, SystemInformation.VirtualScreen.Top);
            ShowInTaskbar = false;
            Show();
            // zuerst die Startseite (issue-166); danach die Seiten der Installation oder, mit RW_INSTALLER_BILDER_WEG=deinstallieren (und einem gefundenen Harness), die des Deinstallierens.
            // Das Deinstallieren entfernt im Bildmodus nichts; nur mit RW_INSTALLER_DEINSTALLIEREN=ja (ein Wegwerf-Ordner im Temp-Ordner) läuft es wirklich, und die Zusammenfassung ist dann die echte.
            // privater Harness (Nachtrag 03.12.2026): mit RW_INSTALLER_BILDER_PRIVAT=1 die Seiten des privaten Wegs
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_PRIVAT") == "1" && !plan.IstFirma) { plan.Privat = true; startGefunden = Startwahl.HarnessFinden(plan); startWahl = Startwahl.Vorwahl(startGefunden); }
            Gehe(SStart);
            BildSpeichern(SStart, ordnerBilder);
            if (Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_WEG") == "deinstallieren" && startGefunden.Length > 0) startWahl = Startweg.Deinstallieren;
            StartUebernehmen();
            bool echt = deinstallieren && Environment.GetEnvironmentVariable("RW_INSTALLER_DEINSTALLIEREN") == "ja";
            for (int pos = 0; pos < Folge.Length; pos++)
            {
                int nr = Folge[pos];
                // die Seiten der Zusatzwerkzeuge gibt es im Bildmodus nicht (Bilder davon kommen aus einem echten Lauf); nur die Seite Werkzeuge, wenn RW_INSTALLER_BILDER_WERKZEUGE eine Datei mit Zeilen der Prüfung nennt (Belegbilder der Filterleiste)
                if (nr == SWerkzeugInstall || (nr == SWerkzeuge && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_WERKZEUGE")))) continue;
                if (nr == SDeinFertig && !echt) continue;
                // wie im echten Lauf: vorwärts mit Verlauf, damit Zurück auf den Bildern so aussieht wie im Fenster
                Vor(nr);
                BildSpeichern(nr, ordnerBilder);
            }
            Close();
        }

        /// <summary>Wartet, bis die Seite fertig ist, und schreibt das Foto und den Text der Seite.</summary>
        void BildSpeichern(int nr, string ordnerBilder)
        {
            DateTime ende = DateTime.UtcNow.AddSeconds(60);
            while (beschaeftigt && DateTime.UtcNow < ende) { Application.DoEvents(); Thread.Sleep(50); }
            for (int i = 0; i < 6; i++) { Application.DoEvents(); Thread.Sleep(30); }
            string name = (plan.IstFirma ? "firma-seite-" : "seite-") + (nr + 1);
            using (Bitmap bmp = new Bitmap(Width, Height))
            {
                DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height));
                bmp.Save(Path.Combine(ordnerBilder, name + ".png"), System.Drawing.Imaging.ImageFormat.Png);
            }
            // neben dem Foto der Text, den ein Mensch auf dieser Seite liest (eine Probe prüft die Wörter am Text, nicht am Quelltext)
            File.WriteAllText(Path.Combine(ordnerBilder, name + ".texte.txt"), TexteDerSeite(), new UTF8Encoding(false));
        }

        /// <summary>Alle sichtbaren Beschriftungen des Fensters als Text, eine je Zeile: Titel, Überschrift, Sätze, Zeilen der Listen, Haken und Knöpfe.</summary>
        string TexteDerSeite()
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("Fenster: " + Text);
            SammleTexte(this, sb);
            return sb.ToString();
        }

        static void SammleTexte(Control c, StringBuilder sb)
        {
            foreach (Control k in c.Controls)
            {
                if (!k.Visible) continue;
                // die selbst gezeichneten Felder heißen wie ihre Grundart (Statuszeile, Codefeld und Markenzeichen sind Labels, Filterknopf und Haken sind CheckBoxen)
                string art = k is Button ? "Button" : (k is CheckBox ? "CheckBox" : (k is TextBox ? "TextBox" : (k is Label ? "Label" : null)));
                if (art != null && !string.IsNullOrEmpty(k.Text)) sb.AppendLine(art + ": " + Zeile(k.Text));
                // die Karten der Startseite: der Titel mit dem Stand der Wahl, darunter ihr Satz
                Wahlkarte wk = k as Wahlkarte;
                if (wk != null) { sb.AppendLine("Wahl: " + Zeile(wk.Titel) + (wk.Gewaehlt ? " (gewählt)" : "") + (wk.Waehlbar ? "" : " (nicht möglich)")); sb.AppendLine("Label: " + Zeile(wk.Satz)); }
                Schrittliste sl = k as Schrittliste;
                if (sl != null) foreach (Schrittzeile z in sl.Zeilen) sb.AppendLine("ListView: " + Zeile(z.Zeichen + " | " + z.Titel + " | " + z.Stand));
                Werkzeugliste wl = k as Werkzeugliste;
                if (wl != null)
                {
                    if (wl.Eintraege.Count == 0 && wl.Leer.Length > 0) sb.AppendLine("Label: " + Zeile(wl.Leer));
                    foreach (Werkzeugeintrag w in wl.Eintraege)
                    {
                        if (w.IstRubrik) { sb.AppendLine("Label: " + Zeile(w.Name)); continue; }
                        sb.AppendLine((w.Waehlbar ? "CheckBox: " : "Label: ") + Zeile(w.Name) + (w.Waehlbar ? (w.Angehakt ? " (angehakt)" : "") : ""));
                        if (w.Bereich.Length > 0) sb.AppendLine("Label: " + Zeile(w.Bereich));
                        if (w.Satz.Length > 0) sb.AppendLine("Label: " + Zeile(w.Satz));
                    }
                }
                Schrittweg sw = k as Schrittweg;
                if (sw != null)
                {
                    sb.AppendLine("Schrittweg: " + string.Join(" > ", sw.Schritte));
                    sb.AppendLine("Schrittweg-Stand: " + sw.StaendeText);
                    // die Wörter, die die Seitenleiste unter die Namen zeichnet
                    for (int i = 0; i < sw.Schritte.Length; i++) if (sw.Wort(i).Length > 0) sb.AppendLine("Schrittweg-Wort: " + sw.Schritte[i] + " = " + sw.Wort(i));
                }
                SammleTexte(k, sb);
            }
        }

        static string Zeile(string t) { return (t ?? "").Replace("\r", " ").Replace("\n", " "); }

        // ---- Seiten und Verlauf

        /// <summary>Vorwärts: die aktuelle Seite kommt in den Verlauf, dann die neue Seite.</summary>
        void Vor(int nr)
        {
            if (nr < 0 || nr >= Titel.Length || Array.IndexOf(Folge, nr) < 0) return;
            verlauf.Add(seite);
            Gehe(nr);
        }

        /// <summary>Zurück: die letzte Seite des Verlaufs. Es läuft nichts neu: die Seiten mit Ergebnis zeigen das gespeicherte.</summary>
        void ZurueckGeklickt()
        {
            if (beschaeftigt || verlauf.Count == 0) return;
            int nr = verlauf[verlauf.Count - 1];
            verlauf.RemoveAt(verlauf.Count - 1);
            Gehe(nr);
        }

        /// <summary>Zeigt eine Seite (ohne den Verlauf zu ändern).</summary>
        void Gehe(int nr)
        {
            // die Startseite gehört zu keiner Folge: auf sie gelangt die Person am Anfang und mit „Zurück“; dann gilt wieder die Folge der Installation
            if (nr == SStart) { deinstallieren = false; ablauf.AlsAktivMerken(); }
            if (nr < 0 || nr >= Titel.Length || (Array.IndexOf(Folge, nr) < 0 && nr != SStart)) return;
            // das Fenster der Anmeldung bei Claude gehört der Seite, auf der es geöffnet wurde: wer sie verlässt, beendet es (früher blieb es verwaist offen)
            ablauf.ClaudeAnmeldungBeenden();
            // beim Verlassen merkt sich das Fenster, wie der Schritt ausging (die Seitenleiste zeigt es)
            if (seiteGezeigt) besucht[seite] = Merken(seite, seitenErgebnis);
            seiteGezeigt = true;
            seitenErgebnis = null;
            seite = nr;
            seitenZaehler++;
            // die Felder der alten Seite werden entsorgt: was sich dreht, meldet sich beim Takt ab (sonst liefe er weiter)
            List<Control> alteFelder = new List<Control>();
            foreach (Control c in inhalt.Controls) alteFelder.Add(c);
            inhalt.Controls.Clear();
            foreach (Control c in alteFelder) c.Dispose();
            zusammenfassungsFeld = null;
            harnessLabel = null;
            fehler = false;
            kopf.Text = nr == SStart ? "Start" : "Schritt " +(Array.IndexOf(Folge, nr) + 1) + " von " + Folge.Length + ": " + TitelVon(nr);
            WegZeichnen();
            werkzeugListe = null;
            ZurueckAktualisieren();
            weiter.Enabled = true;
            weiter.Tag = null;
            WeiterText = nr == SPruefliste ? (grundStand != null ? "Weiter" : "Installieren") : (nr == SFertig ? "Fertig" : (nr == SDeinWerkzeuge ? "Deinstallieren" : (nr == SDeinFertig ? "Schließen" : "Weiter")));
            abbrechen.Enabled = true;
            abbrechen.Visible = nr != SFertig && nr != SDeinFertig;
            protokollKnopf.Visible = (nr >= SGrund && nr < SStart) || nr == SDeinLauf || nr == SDeinFertig || nr == SGoogle || nr == SZugaenge;
            fuss.Text = "";
            if (titelLabel != null) titelLabel.Text = deinstallieren ? "Rootwork-Harness deinstallieren" : (plan.IstFirma ? "Rootwork-Firmenrechner einrichten" : "Rootwork-Harness installieren");
            switch (nr)
            {
                case SStart: StartSeite(); break;
                case SDeinWas: DeinWasSeite(); break;
                case SDeinWerkzeuge: DeinWerkzeugeSeite(); break;
                case SDeinLauf: DeinLauf(); break;
                case SDeinFertig: DeinFertig(); break;
                case SGoogle: GoogleSeite(); break;
                case SZugaenge: ZugaengeSeite(); break;
                case SFirmaAnmeldung: FirmaAnmeldungenSeite(); break;
                case SWillkommen: Willkommen(); break;
                case SOrdner: OrdnerSeite(); break;
                case SPruefliste: Pruefliste(); break;
                case SGrund: Grundinstallation(); break;
                case SAnmeldung: Anmeldungen(); break;
                case SAgentkonto: AgentkontoSeite(); break;
                case SVerbinden: Verbinden(); break;
                case SWerkzeuge: WerkzeugeSeite(); break;
                case SWerkzeugInstall: WerkzeugInstallation(); break;
                default: Fertig(); break;
            }
        }

        /// <summary>Was die Seitenleiste sich beim Verlassen einer Seite merkt. Die zwei Seiten der Anmeldungen hängen am Zugang zum Harness, den „Verbinden“ neu messen kann: ihr Ergebnis wird bei jedem Zeichnen neu gerechnet. Jede andere Seite behält den Stand beim Verlassen.</summary>
        static Func<Stil.Art> Merken(int id, Func<Stil.Art> ergebnis)
        {
            if (ergebnis != null && (id == SAnmeldung || id == SFirmaAnmeldung)) return ergebnis;
            Stil.Art stand = ergebnis != null ? ergebnis() : Stil.Art.Fertig;
            return delegate { return stand; };
        }

        /// <summary>Die Seitenleiste: die Schritte dieses Laufs und für jeden davor sein Ergebnis (nie ein Haken nur, weil er davor steht).</summary>
        void WegZeichnen()
        {
            // auf der Startseite gibt es noch keinen Weg: er hängt davon ab, was die Person wählt
            if (seite == SStart) { weg.Setze(new string[0], new Stil.Art[0], -1); return; }
            string[] namen = new string[Folge.Length];
            Stil.Art[] staende = new Stil.Art[Folge.Length];
            for (int i = 0; i < Folge.Length; i++) { namen[i] = TitelVon(Folge[i]); staende[i] = ErgebnisVon(Folge[i]); }
            weg.Setze(namen, staende, Array.IndexOf(Folge, seite));
        }

        /// <summary>Das Ergebnis eines Schritts: Wartet = nie besucht oder nicht ausgeführt. Schritte mit gespeichertem Lauf (Grundinstallation, Verbinden, Werkzeuge installieren) gelten nach ihrem Stand jetzt, auch ein weich gescheiterter zählt als gescheitert.</summary>
        Stil.Art ErgebnisVon(int id)
        {
            Func<Stil.Art> gemerkt;
            if (!besucht.TryGetValue(id, out gemerkt)) return Stil.Art.Wartet;
            if (id == SGrund) return grundStand == null ? Stil.Art.Wartet : SchritteStand(grundStand.Schritte);
            if (id == SVerbinden)
            {
                if (verbindenStand == null) return Stil.Art.Wartet;
                if (ablauf.KopplungFehlt || ablauf.VerbindungFehler.Length > 0 || ablauf.Firma.Halt.Length > 0 || !ablauf.Harness.Belegt) return Stil.Art.Fehler;
                return SchritteStand(verbindenStand.Schritte);
            }
            if (id == SWerkzeugInstall) return installLauf == null ? Stil.Art.Wartet : (EndeText.WerkzeugeAlles(alleGewaehlt, installLauf) ? Stil.Art.Fertig : Stil.Art.Fehler);
            return gemerkt();
        }

        static Stil.Art SchritteStand(List<Schritt> schritte)
        {
            if (schritte.Exists(x => x.Zustand == SchrittZustand.Fehler)) return Stil.Art.Fehler;
            return schritte.Exists(x => x.Zustand == SchrittZustand.Hinweis) ? Stil.Art.Hinweis : Stil.Art.Fertig;
        }

        void WeiterGeklickt()
        {
            if (beschaeftigt) return;
            // die Seiten der Startfrage und des Deinstallierens (issue-166) haben ihren eigenen Weg
            if (seite == SStart) { StartWeiter(); return; }
            if (seite == SDeinWas || seite == SDeinWerkzeuge || seite == SDeinLauf || seite == SDeinFertig) { DeinWeiter(); return; }
            if (seite == SGoogle) { GoogleWeiter(); return; }
            if (seite == SZugaenge) { ZugaengeWeiter(); return; }
            if (fehler && (seite == SGrund || seite == SVerbinden))
            {
                if (seite == SVerbinden)
                {
                    // „Noch einmal“ gibt es, wo ein zweiter Versuch etwas ändern kann (das Netz war weg, die Startdatei oder der Start der Verbindung schlug fehl): nur die Schritte, die nicht fertig sind, die Kopplung nie nach einem ungültigen Code;
                    // sonst führt „Weiter“ zur Zusammenfassung, die den Grund nennt
                    if (!ablauf.VerbindenWiederholbar) { Vor(SFertig); return; }
                    WeiterText = "Weiter";
                    LaufeSchritte(aktuelleAnzeige, aktuellerStand);
                    return;
                }
                // „Noch einmal“ auf der Grundinstallation: der Installer misst zuerst neu, was inzwischen da ist, und führt nur aus, was fehlt
                grundStand = null;
                Gehe(SGrund);
                return;
            }
            if (seite == SOrdner && !ablauf.Gekoppelt)
            {
                string pruefText = OrdnerProblem(ordner, true);
                if (pruefText != null) { Rueckfrage.Meldung(this, "Dieser Ordner geht nicht", pruefText); return; }
                plan.Ordner = ordner;
                // ab hier kennt der Installer den Platz des Harness (Anmeldungen und Protokoll liegen dort); angelegt wird noch nichts
                ablauf.OrdnerFestlegen();
            }
            if (seite == SWerkzeuge)
            {
                // ohne Haken geht es gleich zum Ende; sonst installiert die Maschine genau die angehakten (nach einer fertigen Installation: nur die neu angehakten, die Maschine überspringt Vorhandenes)
                gewaehlteIds = Angehakt();
                HakenMerken();
                installStarten = gewaehlteIds.Count > 0;
                Vor(installStarten ? SWerkzeugInstall : SFertig);
                return;
            }
            if (seite == SFertig) { Close(); return; }
            // ohne Harness geht es nicht weiter, als wäre alles gut (Owner 24.12.2026): Google, Zugänge und Werkzeuge gehören in den Harness; die Zusammenfassung sagt, warum er fehlt
            if (seite == SVerbinden && !ablauf.Harness.Belegt) { Vor(SFertig); return; }
            Vor(Naechste(seite));
        }

        Label Ueberschrift(string text)
        {
            Label l = new Label { Text = text, Font = Stil.Titel, ForeColor = Stil.Tinte, AutoSize = true, Left = -2, Top = -4, UseMnemonic = false };
            inhalt.Controls.Add(l);
            return l;
        }

        /// <summary>Ein Absatz der Seite; als Statuszeile, damit er bei Bedarf einen laufenden Kreis oder einen Haken zeigen kann.</summary>
        Statuszeile Absatz(string text, int oben, int hoehe)
        {
            Statuszeile l = new Statuszeile { Text = text, Left = 0, Top = oben, Width = 700, Height = hoehe, ForeColor = Stil.Tinte };
            inhalt.Controls.Add(l);
            return l;
        }

        /// <summary>Nach „GitHub öffnen“ (geoeffnet: was Browserwahl.Oeffnen meldet): die Seite sagt, worauf der Installer wartet (wartet: der Satz dieser Seite). Startet kein Browser, sagt sie es in Worten, und der Knopf heißt „Noch einmal öffnen“ (sonst wäre der Code eine Sackgasse).
        /// Es gibt kein Feld mit der Adresse (K2 in docs/core/onboarding-weg.md; Owner 26.11.2026 „Ich habe den Link jetzt kopiert, hat mich nur verwirrt“).</summary>
        void NachGitHubOeffnen(string geoeffnet, string wofuer, Button knopf, Statuszeile stand, string wartet)
        {
            ablauf.Log("GitHub-Seite " + wofuer + " geöffnet: " + geoeffnet, false);
            bool nichts = geoeffnet == Browserwahl.Nichts;
            knopf.Text = nichts ? "Noch einmal öffnen" : "GitHub öffnen";
            stand.Text = nichts ? SatzBrowserStartetNicht : wartet;
            stand.ForeColor = nichts ? Rot : Grau;
            if (nichts) stand.Art = Stil.Art.Keine;
        }

        /// <summary>Nur im Bildmodus: das Bild nach „GitHub öffnen“, mit RW_INSTALLER_BILDER_BROWSER_FEHLT=1 „der Browser startet nicht“, mit RW_INSTALLER_BILDER_BROWSER_OFFEN=1 der Wartesatz der Seite (geöffnet wird nichts).</summary>
        void BildNachGitHubOeffnen(Button knopf, Statuszeile stand, string wartet)
        {
            bool fehlt = Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_BROWSER_FEHLT") == "1";
            if (fehlt || Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_BROWSER_OFFEN") == "1") NachGitHubOeffnen(fehlt ? Browserwahl.Nichts : "im Bildmodus nichts", "für den Code", knopf, stand, wartet);
        }

        /// <summary>Eine Zeile, die zeigt, was gerade geschieht (mit laufendem Kreis).</summary>
        Statuszeile Laufzeile(string name, int links, int oben, int breite, int hoehe)
        {
            Statuszeile l = new Statuszeile { Name = name, Left = links, Top = oben, Width = breite, Height = hoehe, ForeColor = Stil.Nebel };
            inhalt.Controls.Add(l);
            return l;
        }

        /// <summary>Die Gesamtgröße der vier Programme, auf zehn Megabyte aufgerundet; sie kommt aus der Tabelle der Quellen und aus dem Richtwert für Claude Code, nie fest aus dem Text (Abschnitt 3.1 der Prüfung 23.11.2026).</summary>
        string GroesseGesamt()
        {
            long bytes = 0;
            foreach (string id in new string[] { "node", "git", "gh", "claude" }) bytes += ablauf.GroesseVon(id);
            long mb = (bytes + 9999999L) / 10000000L * 10L;
            return mb + " MB";
        }

        /// <summary>Gibt die Datei die Gültigkeit des Codes an (Rootwork schreibt gueltigBis), steht sie unter den Sätzen der Willkommensseite: noch bis wann, oder dass der Code abgelaufen ist (Prüfung 24.11.2026, Abschnitt 3.0).
        /// Abgelaufen heißt nicht „Stopp“: ein Rechner, der schon verbunden ist, braucht den Code nicht (der Installer koppelt nie neu); nur die Kopplung selbst scheitert dann, und der Installer sagt es vor dem Laden.</summary>
        void GueltigkeitZeile(int oben)
        {
            if (!plan.HatGueltigBis) return;
            bool aus = plan.Abgelaufen(DateTime.UtcNow);
            Label l = new Label { Name = "willkommen-gueltig", Left = 0, Top = oben, Width = 700, Height = 44, ForeColor = aus ? Rot : Grau, UseMnemonic = false };
            l.Text = aus ? "Der Code dieses Installers ist abgelaufen. Ist dieser Rechner noch nicht mit Rootwork verbunden, lade den Installer in Rootwork noch einmal." : "Dieser Installer ist noch bis " + plan.GueltigBis.ToLocalTime().ToString("HH:mm") + " Uhr gültig.";
            inhalt.Controls.Add(l);
        }

        void Willkommen()
        {
            if (plan.IstFirma) { WillkommenFirma(); return; }
            if (ablauf.Reparieren) { WillkommenReparieren(); return; }
            if (plan.OhneRootwork && !plan.Privat) { WillkommenOhneRootwork(); return; }
            if (plan.Privat) { WillkommenPrivat(); return; }
            Ueberschrift("Hier wird der Rootwork-Harness installiert");
            int y = Absaetze(54, "Dieser Installer richtet deinen Rechner für Rootwork ein. Er prüft, was schon da ist, bringt mit, was fehlt (Node.js, Git, GitHub CLI und Claude Code, zusammen bis zu " + GroesseGesamt() + " aus dem Internet), und verbindet deinen Rechner mit Rootwork. Danach lädt dieser Installer den Harness von GitHub in deinen Ordner.",
                "Auf den nächsten Seiten wählst du den Ordner. Nichts wird installiert, bevor du „Installieren“ wählst. Zum Schluss kannst du, wenn du magst, zusätzliche Werkzeuge wählen; sie halten nichts anderes auf.",
                "Du brauchst nichts vorab zu installieren, keine Befehle und keine Administratorrechte. Für die Anmeldungen öffnet sich der Browser; dort bestätigst du.");
            GueltigkeitZeile(y + 6);
        }

        /// <summary>Die Willkommensseite des Firmenrechners (Fassung 4, F2): in wenigen Sätzen, was der Installer tut: den Rechner prüfen, installieren, was fehlt, ihn als Firmenrechner der Organisation mit Rootwork verbinden und den Harness der Firma von GitHub laden. Keine Aussage zu Konten, Plänen oder Schlüsseln.</summary>
        /// <summary>Die Willkommensseite des privaten Harness (issue-166, Nachtrag 03.12.2026): ohne Verbindung zu Rootwork; die Karten laufen über die Boards auf GitHub.</summary>
        void WillkommenPrivat()
        {
            Ueberschrift("Hier wird dein privater Harness installiert");
            int y = Absaetze(54, "Dieser Installer prüft deinen Rechner, bringt mit, was fehlt (Node.js, Git, GitHub CLI und Claude Code, zusammen bis zu " + GroesseGesamt() + " aus dem Internet), und lädt danach deinen privaten Harness von GitHub in deinen Ordner.",
                "Ein privater Harness arbeitet ohne Rootwork: Deine Karten laufen über die Boards auf GitHub. Sein Ordner heißt immer „" + Ablauf.PrivatPraefix + "“ und dann ein Name, den du auf der nächsten Seite wählst. Nichts wird installiert, bevor du „Installieren“ wählst.",
                "Du brauchst nichts vorab zu installieren, keine Befehle und keine Administratorrechte. Für die Anmeldungen öffnet sich der Browser; dort bestätigst du.");
        }

        void WillkommenOhneRootwork()
        {
            Ueberschrift("Hier wird der Rootwork-Harness installiert oder aktualisiert");
            Absaetze(54, "Dieser Installer prüft deinen Rechner, bringt mit, was fehlt (Node.js, Git, GitHub CLI und Claude Code, zusammen bis zu " + GroesseGesamt() + " aus dem Internet), und lädt danach den Harness von GitHub in deinen Ordner.",
                "Eine Verbindung zu Rootwork richtet er hier nicht ein; eine vorhandene bleibt, wie sie ist. Nichts wird installiert, bevor du „Installieren“ wählst.",
                "Du brauchst nichts vorab zu installieren, keine Befehle und keine Administratorrechte. Für die Anmeldungen öffnet sich der Browser; dort bestätigst du.");
        }

        void WillkommenReparieren()
        {
            Ueberschrift("Hier wird dein Harness repariert");
            Absaetze(54, "Dieser Installer lädt den Harness von GitHub und bringt seine Dateien auf den ausgelieferten Stand. Fehlt auf dem Rechner etwas, was er braucht, bringt er es mit.",
                "Deine Projekte, deine Anmeldungen und deine Einstellungen bleiben, wie sie sind.");
        }

        void WillkommenFirma()
        {
            Ueberschrift("Hier wird dieser Rechner als Firmenrechner eingerichtet");
            int y = Absaetze(54, "Dieser Installer prüft diesen Rechner und bringt mit, was fehlt (Node.js, Git, GitHub CLI und Claude Code, zusammen bis zu " + GroesseGesamt() + " aus dem Internet). Er verbindet diesen Rechner als Firmenrechner der Organisation mit Rootwork und lädt danach den Harness der Firma von GitHub.",
                "Auf der nächsten Seite wählst du den Ordner für den Harness. Nichts wird installiert, bevor du „Installieren“ wählst. Zum Schluss kannst du, wenn du magst, zusätzliche Werkzeuge wählen; sie halten nichts anderes auf.",
                "Du brauchst nichts vorab zu installieren, keine Befehle und keine Administratorrechte. Für die Anmeldungen öffnet sich der Browser; dort bestätigst du.");
            GueltigkeitZeile(y + 6);
        }

        /// <summary>Absätze untereinander, jeder so hoch wie sein Text: der erste etwas größer (er sagt, worum es geht), die anderen in der Grundschrift. Liefert die Stelle unter dem letzten.</summary>
        int Absaetze(int oben, params string[] texte)
        {
            int y = oben;
            for (int i = 0; i < texte.Length; i++)
            {
                Statuszeile l = Absatz(texte[i], y, 20);
                l.Font = i == 0 ? Stil.Einleitung : Stil.Text;
                l.ForeColor = i == 0 ? Stil.Tinte : Stil.Nebel;
                l.Height = Stil.HoeheVon(texte[i], l.Font, 700) + 4;
                y += l.Height + 18;
            }
            return y;
        }

        void OrdnerSeite()
        {
            Ueberschrift("Wo soll der Harness liegen?");
            string name = Path.GetFileName(ordner.TrimEnd('\\', '/'));
            // privater Harness (Nachtrag 03.12.2026): die Person wählt auch den Namen; der Ordner heißt immer rootwork-harness-<Name>
            bool privat = plan.Privat;
            string wahl = privat ? "Wähle den Ordner und den Namen deines privaten Harness. Sein Ordner heißt immer „" + Ablauf.PrivatPraefix + "“ und dann der Name. Liegen dort fremde Dateien, legt der Installer den Harness in den freien Ordner „Harness“ daneben und lässt die Dateien unberührt."
                : "Wähle den Ordner, in dem der Harness-Ordner „" + name + "“ angelegt wird. Liegen dort fremde Dateien, legt der Installer den Harness in den freien Ordner „Harness“ daneben und lässt die Dateien unberührt.";
            // so hoch wie der Satz (ein langer Ordnername macht drei Zeilen daraus); das Feld rückt darunter
            int feldOben = Math.Max(100, Absatz(wahl, 44, Stil.HoeheVon(wahl, Font, 700) + 6).Bottom + 8);
            string eltern = Ablauf.ElternOrdner(ordner);
            Label voll = new Label { Name = "ordner-ziel", Left = 0, Top = feldOben + (privat ? 104 : 52), Width = 700, Height = 46, Text = OrdnerZiel(ordner), ForeColor = Stil.Nebel, UseMnemonic = false };
            inhalt.Controls.Add(voll);
            // liegt der Ordner in OneDrive, würden die Anmeldungen im Harness-Ordner mit in die Cloud synchronisiert: ein Hinweis, kein Verbot
            Label cloud = new Label { Name = "ordner-onedrive", Left = 0, Top = 300, Width = 700, Height = 44, ForeColor = Braun, UseMnemonic = false, Text = Ablauf.OneDriveHinweis(ordner) ?? "" };
            inhalt.Controls.Add(cloud);
            // die Vorgabe aus Rootwork steht nur da, wenn der Harness woandershin kommt (sonst stünde derselbe Pfad zweimal)
            string vorgabePfad = Environment.ExpandEnvironmentVariables(plan.VorgabeOrdner);
            Statuszeile vorgabe = Absatz("Vorgabe aus Rootwork: " + vorgabePfad, 214, 44);
            vorgabe.Name = "ordner-vorgabe";
            Action vorgabeZeigen = delegate { vorgabe.Visible = !string.Equals((Ablauf.HarnessPlatz(ordner) ?? "").TrimEnd('\\', '/'), vorgabePfad.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase); };
            if (privat || plan.OhneRootwork) vorgabeZeigen = delegate { vorgabe.Visible = false; };
            vorgabeZeigen();
            // issue-166, I2: der Satz sagt, woher der vorgeschlagene Ordner kommt (er bleibt änderbar)
            if (frueherOrdner.Length > 0 && !ablauf.Gekoppelt && !privat)
            {
                string frSatz = "Auf diesem Rechner liegt der Harness in " + frueherOrdner + " (aus Rootwork).";
                Statuszeile fr = Absatz(frSatz, 258, Stil.HoeheVon(frSatz, Stil.Text, 700) + 6);
                fr.Name = "ordner-frueher";
                fr.ForeColor = Stil.Nebel;
            }
            TextBox box = new TextBox { Name = "ordner-feld", Left = 0, Top = feldOben, Width = 568, Text = eltern };
            box.TextChanged += delegate
            {
                string e = box.Text.Trim().TrimEnd('\\', '/');
                ordner = e.Length == 0 ? "" : Path.Combine(e, name);
                voll.Text = OrdnerZiel(ordner);
                cloud.Text = Ablauf.OneDriveHinweis(ordner) ?? "";
                vorgabeZeigen();
                weiter.Enabled = OrdnerProblem(ordner) == null; fuss.Text = OrdnerProblem(ordner) ?? "";
            };
            Button suchen = new Button { Name = "ordner-suchen", Text = "Durchsuchen …", Left = 580, Top = feldOben, Width = 120, Height = 40 };
            suchen.Click += delegate
            {
                try
                {
                    string gewaehlt = Ordnerwahl.Waehle(this, "Ordner für den Harness", box.Text.Trim());
                    if (gewaehlt != null) box.Text = gewaehlt;
                }
                // jede Ausnahme, nicht nur COMException: manche Fehlercodes von Windows werden in .NET zu anderen Arten und beendeten sonst den Installer (Programm.Absturz)
                catch (Exception x)
                {
                    ablauf.Log("Die Ordnerwahl ließ sich nicht öffnen: " + x.Message, false);
                    Rueckfrage.Meldung(this, "Durchsuchen", "Die Ordnerwahl ließ sich nicht öffnen. Tippe den Ordner in das Feld.");
                }
            };
            inhalt.Controls.Add(new Feldrahmen(box, 40)); inhalt.Controls.Add(suchen);
            if (privat)
            {
                Label praefix = new Label { Name = "ordner-praefix", Text = "Name:  " + Ablauf.PrivatPraefix, Left = 0, Top = feldOben + 60, Width = 190, Height = 28, UseMnemonic = false };
                TextBox nameFeld = new TextBox { Name = "ordner-name", Left = 196, Top = feldOben + 52, Width = 372, Text = name.Length > Ablauf.PrivatPraefix.Length ? name.Substring(Ablauf.PrivatPraefix.Length) : "" };
                nameFeld.TextChanged += delegate
                {
                    string teil = Ablauf.PrivatNamensteil(nameFeld.Text);
                    name = Ablauf.PrivatPraefix + (teil.Length > 0 ? teil : "privat");
                    string e = box.Text.Trim().TrimEnd(new char[] { (char)92, '/' });
                    ordner = e.Length == 0 ? "" : Path.Combine(e, name);
                    voll.Text = OrdnerZiel(ordner);
                    cloud.Text = Ablauf.OneDriveHinweis(ordner) ?? "";
                    weiter.Enabled = OrdnerProblem(ordner) == null; fuss.Text = OrdnerProblem(ordner) ?? "";
                };
                inhalt.Controls.Add(praefix);
                inhalt.Controls.Add(new Feldrahmen(nameFeld, 40));
            }
            if (ablauf.Gekoppelt && !privat)
            {
                // nach der Kopplung gilt der Ordner (Rootwork und der Harness kennen ihn): er lässt sich nicht mehr ändern
                box.ReadOnly = true; box.Enabled = false; suchen.Enabled = false;
                Label fest = Absatz("Der Ordner steht nach der Kopplung fest.", 262, 28);
                fest.Name = "ordner-fest";
                weiter.Enabled = true;
                fuss.Text = "";
                return;
            }
            weiter.Enabled = OrdnerProblem(ordner) == null;
            fuss.Text = OrdnerProblem(ordner) ?? "";
        }

        /// <summary>Wohin der Harness kommt (Owner 16.11.2026: die Seite sperrt nicht, sie zeigt nur den Ort): der gewählte Ordner, sonst ein Unterordner, wenn dort fremde Dateien liegen.</summary>
        static string OrdnerZiel(string gewaehlt)
        {
            string platz = Ablauf.HarnessPlatz(gewaehlt);
            if (string.Equals((platz ?? "").TrimEnd('\\', '/'), (gewaehlt ?? "").TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase)) return "Harness-Ordner: " + gewaehlt;
            // der gewählte Ordner ist frei (die Person hat ihn geräumt), aber neben ihm liegt schon ein Harness: der bleibt der Ort, es entsteht kein zweiter
            if (Ablauf.OrdnerFrei(gewaehlt) && Ablauf.HatEinenHarness(platz)) return "Harness-Ordner: " + platz + " (dort liegt schon ein Harness)";
            return "Harness-Ordner: " + platz + " (der gewählte Ordner hat fremde Dateien)";
        }

        string OrdnerProblem(string pfad)
        {
            return OrdnerProblem(pfad, false);
        }

        /// <summary>Ein Satz für die Person, wenn der Ordner nicht taugt, sonst null; je Ursache ein eigener Satz (Abschnitt 3.2 der Prüfung 23.11.2026). mitSchreibtest: der Installer legt probeweise eine Datei im nächsten vorhandenen Ordner an und löscht sie gleich wieder
        /// (Laufwerk fehlt, Ordner nicht beschreibbar), damit der Fehler hier kommt und nicht vier Seiten später beim Laden des Harness.</summary>
        string OrdnerProblem(string pfad, bool mitSchreibtest)
        {
            return OrdnerProblemFuer(pfad, plan.VorgabeOrdner, mitSchreibtest);
        }

        /// <summary>Wie OrdnerProblem, ohne das Fenster (vorgabeOrdner: der Ordner, den Rootwork vorgibt); der Selbsttest ruft es auf (RW_INSTALLER_ORDNER_PRUEFEN).</summary>
        public static string OrdnerProblemFuer(string pfad, string vorgabeOrdner, bool mitSchreibtest)
        {
            if (string.IsNullOrWhiteSpace(pfad)) return "Bitte gib einen Ordnerpfad an.";
            if (pfad.Length > 200) return "Der Pfad ist zu lang (höchstens 200 Zeichen). Wähle einen kürzeren Ordner.";
            if (pfad.IndexOf("..", StringComparison.Ordinal) >= 0) return "Der Pfad darf „..“ nicht enthalten. Gib den Ordner vollständig an.";
            if (!Path.IsPathRooted(pfad)) return "Bitte gib einen vollständigen Ordnerpfad an, zum Beispiel C:\\Users\\Name\\WORKSPACES.";
            // ein anderer Ordner als die Vorgabe wird dem Programm als Einstellung übergeben (Koppeln): dafür gilt dieselbe feste Form wie bei Rootwork
            string eltern = Ablauf.ElternOrdner(pfad);
            bool geaendert = !string.Equals(eltern, Ablauf.ElternOrdner(Environment.ExpandEnvironmentVariables(vorgabeOrdner)), StringComparison.OrdinalIgnoreCase);
            if (geaendert && !System.Text.RegularExpressions.Regex.IsMatch(eltern, "^[A-Za-z0-9 ._/\\\\:~-]{1,200}$"))
                return "Für einen anderen Ordner sind nur Buchstaben ohne Umlaute, Ziffern, Leerzeichen und die Zeichen . _ - : ~ erlaubt.";
            return mitSchreibtest ? Schreibtest(eltern) : null;
        }

        /// <summary>Legt probeweise eine Datei im nächsten vorhandenen Ordner über dem Ziel an und löscht sie gleich wieder; ein Satz, wenn das nicht geht (das Laufwerk fehlt, der Ordner ist schreibgeschützt), sonst null.</summary>
        static string Schreibtest(string eltern)
        {
            try
            {
                string wurzel = Path.GetPathRoot(eltern);
                if (string.IsNullOrEmpty(wurzel) || !Directory.Exists(wurzel)) return "Das Laufwerk " + (string.IsNullOrEmpty(wurzel) ? "" : wurzel) + " gibt es auf diesem Rechner nicht. Wähle einen Ordner auf einem vorhandenen Laufwerk.";
                string d = eltern;
                while (!string.IsNullOrEmpty(d) && !Directory.Exists(d)) d = Path.GetDirectoryName(d);
                if (string.IsNullOrEmpty(d)) return null;
                string probe = Path.Combine(d, ".rootwork-installer-probe-" + Guid.NewGuid().ToString("N"));
                File.WriteAllText(probe, "probe");
                File.Delete(probe);
                return null;
            }
            catch (UnauthorizedAccessException) { return "In diesen Ordner kann der Installer nichts schreiben. Wähle einen Ordner, in dem du Dateien anlegen darfst."; }
            catch (IOException) { return "In diesen Ordner kann der Installer nichts schreiben (nicht beschreibbar oder das Laufwerk antwortet nicht). Wähle einen anderen Ordner."; }
            catch (Exception) { return null; }
        }

        void Pruefliste()
        {
            Ueberschrift("Das prüft der Installer");
            Statuszeile hinweis = Absatz("Einen Moment, " + DeinRechner + " wird geprüft …", 50, 40);
            hinweis.Width = 540;
            hinweis.ForeColor = Stil.Nebel;
            Button neu = new Button { Name = "pruefliste-neu", Text = "Aktualisieren", Left = 560, Top = 44, Width = 140, Height = 36, Enabled = false };
            // die Liste zeigt beim ersten Messen schimmernde Platzhalter, danach je Zeile Zeichen, was und den Stand; sie ist so hoch wie ihre Zeilen (enge Zeilen, damit auch neun mit dem Hinweis darunter ohne Rollen zu sehen sind)
            Schrittliste liste = new Schrittliste { Name = "pruefliste", Left = 0, Top = 96, Width = 700, Height = 300, Kompakt = true };
            liste.Laedt = pruefung.Count == 0;
            // zu Claude Code: der Satz zum Befehl claude und dazu, dass die Claude-App unberührt bleibt; dazu der Satz zum Netz, wenn eine Adresse nicht antwortet
            Label claude = new Label { Name = "claude-hinweis", Left = 0, Top = 408, Width = 700, Height = 110, ForeColor = Grau, UseMnemonic = false };
            inhalt.Controls.Add(liste); inhalt.Controls.Add(claude); inhalt.Controls.Add(neu);
            Action<List<PruefZeile>> zeige = delegate (List<PruefZeile> z)
            {
                List<Schrittzeile> zeilen = new List<Schrittzeile>();
                foreach (PruefZeile p in z)
                    zeilen.Add(new Schrittzeile { Zeichen = p.Vorhanden ? "✓" : (p.Id == "netz" ? "✗" : "•"), Titel = p.Titel, Stand = p.Zustand, Art = p.Vorhanden ? Stil.Art.Fertig : (p.Id == "netz" ? Stil.Art.Fehler : Stil.Art.Offen) });
                liste.Setze(zeilen);
                hinweis.Laeuft = false;
                hinweis.Text = "Grün ist schon da. Was einen offenen Kreis hat, installiert der Installer auf den nächsten Seiten.";
                // den Grund nennt schon die Zeile „Internetverbindung“: hier steht nur, was daraus folgt, und der nächste Schritt
                string netz = NetzHinweis(ablauf.NetzSatz, ablauf.RootworkErreichbar);
                claude.Text = netz + ablauf.ClaudeHinweis + (ablauf.VorOrdnerSatz.Length > 0 ? " " + ablauf.VorOrdnerSatz : "");
                // die Liste so hoch wie ihr Inhalt, höchstens bis zum Platz für den Hinweis darunter (die Seite ist 530 hoch)
                int hinweisHoehe = claude.Text.Length > 0 ? Stil.HoeheVon(claude.Text, claude.Font, 700) + 4 : 0;
                liste.Height = Math.Min(liste.InhaltHoehe, 530 - liste.Top - (hinweisHoehe > 0 ? hinweisHoehe + 10 : 0));
                claude.Top = liste.Bottom + 10;
                claude.Height = Math.Max(hinweisHoehe, 1);
            };
            // bei jedem Betreten und bei „Aktualisieren“ misst der Installer neu (Owner 23.11.2026: „Wenn irgendwas geklickt wird, muss er neu checken.“): was die Person inzwischen selbst installiert oder entfernt hat, zeigt die Liste
            Action messen = delegate
            {
                weiter.Enabled = false; neu.Enabled = false;
                beschaeftigt = true;
                hinweis.Text = "Einen Moment, " + DeinRechner + " wird geprüft …";
                hinweis.Laeuft = true;
                int meine = seitenZaehler;
                Thread t = new Thread(delegate ()
                {
                    List<PruefZeile> z = ablauf.Pruefen();
                    Ui((MethodInvoker)delegate
                    {
                        pruefung = z;
                        pruefungOrdner = plan.Ordner;
                        beschaeftigt = false;
                        if (meine != seitenZaehler) return;
                        // fehlt nach einer Installation wieder etwas (außerhalb entfernt), gilt sie nicht mehr: „Installieren“ misst beim Klick noch einmal und baut die Schritte aus dieser Messung
                        if (grundStand != null && z.Exists(x => x.Werk != null && !x.Vorhanden)) grundStand = null;
                        zeige(z);
                        neu.Enabled = true;
                        WeiterText = grundStand != null ? "Weiter" : "Installieren";
                        // ohne Verbindung zu Rootwork kann der Installer nichts Sinnvolles tun (nach der Kopplung gilt das nicht mehr)
                        bool gesperrt = !ablauf.Gekoppelt && !ablauf.RootworkErreichbar;
                        weiter.Enabled = !gesperrt;
                        fuss.Text = gesperrt ? "Keine Verbindung zu Rootwork." : "";
                    });
                });
                t.IsBackground = true; t.Start();
            };
            neu.Click += delegate { if (!beschaeftigt) messen(); };
            messen();
        }

        // ---- Schrittseiten

        /// <summary>Eine Seite mit Schritten: der Satz der Seite, darunter „Gerade: …“ mit laufendem Kreis und wie viele Schritte erledigt sind, der Fortschritt und die Liste der Schritte.</summary>
        class SchrittAnzeige
        {
            public Schrittliste Liste; public Fortschritt Leiste; public Statuszeile Satz; public Statuszeile Jetzt; public Label Zaehler;
        }

        SchrittAnzeige Schrittseite(string ueberschrift, string text, bool mitHarness)
        {
            Ueberschrift(ueberschrift);
            SchrittAnzeige a = new SchrittAnzeige();
            // zwei Zeilen hoch: der Satz der Seite „Verbinden“ endet mit „Lass dieses Fenster offen.“ und brach in der zweiten Zeile ab (Bild vom 24.11.2026: der Satz war abgeschnitten)
            a.Satz = Absatz(text, 50, 42);
            a.Jetzt = Laufzeile("jetzt", 0, 100, 540, 22);
            a.Jetzt.Visible = false;
            a.Zaehler = new Label { Name = "zaehler", Left = 550, Top = 100, Width = 150, Height = 22, ForeColor = Stil.Nebel, Font = Stil.Klein, TextAlign = ContentAlignment.TopRight };
            a.Leiste = new Fortschritt { Name = "fortschritt", Left = 0, Top = 128, Width = 700, Height = 6 };
            a.Liste = new Schrittliste { Name = "schritte", Left = 0, Top = 150, Width = 700, Height = mitHarness ? 300 : 360 };
            inhalt.Controls.Add(a.Zaehler); inhalt.Controls.Add(a.Leiste); inhalt.Controls.Add(a.Liste);
            if (mitHarness) HarnessZeile(466);
            return a;
        }

        static Stil.Art ArtVon(SchrittZustand z)
        {
            switch (z) { case SchrittZustand.Fertig: return Stil.Art.Fertig; case SchrittZustand.Laeuft: return Stil.Art.Laeuft; case SchrittZustand.Hinweis: return Stil.Art.Hinweis; case SchrittZustand.Fehler: return Stil.Art.Fehler; default: return Stil.Art.Wartet; }
        }

        static string Zeichen(SchrittZustand z)
        {
            switch (z) { case SchrittZustand.Fertig: return "✓"; case SchrittZustand.Laeuft: return "…"; case SchrittZustand.Hinweis: return "i"; case SchrittZustand.Fehler: return "✗"; default: return "•"; }
        }

        void Zeige(SchrittAnzeige a, List<Schritt> schritte)
        {
            List<Schrittzeile> zeilen = new List<Schrittzeile>();
            int fertig = 0, erledigt = 0;
            Schritt jetzt = null;
            foreach (Schritt s in schritte)
            {
                string stand = s.Zustand == SchrittZustand.Wartet ? "wartet" : s.Zustand == SchrittZustand.Laeuft ? (s.Meldung.Length > 0 ? s.Meldung : "läuft …") : s.Meldung.Length > 0 ? s.Meldung : "fertig";
                zeilen.Add(new Schrittzeile { Zeichen = Zeichen(s.Zustand), Titel = s.Titel, Stand = stand, Art = ArtVon(s.Zustand) });
                if (s.Zustand == SchrittZustand.Fertig || s.Zustand == SchrittZustand.Hinweis || (s.Zustand == SchrittZustand.Fehler && s.Weich)) { fertig += 100; erledigt++; }
                else if (s.Zustand == SchrittZustand.Laeuft) { fertig += Math.Max(0, Math.Min(100, s.Prozent)); if (jetzt == null) jetzt = s; }
            }
            // viele Schritte (Firmenrechner mit Agent): enge Zeilen, damit keiner unten abgeschnitten ist
            a.Liste.Kompakt = schritte.Count > 7;
            a.Liste.Setze(zeilen);
            a.Leiste.Value = schritte.Count == 0 ? 100 : Math.Min(100, fertig / schritte.Count);
            a.Leiste.Laeuft = jetzt != null || beschaeftigt;
            a.Zaehler.Text = schritte.Count == 0 ? "" : erledigt + " von " + schritte.Count + " erledigt";
            // „Gerade: …“ nennt den laufenden Schritt und seinen Stand; zwischen zwei Schritten bleibt der letzte Satz stehen
            if (jetzt != null)
            {
                a.Jetzt.Text = "Gerade: " + jetzt.Titel + (jetzt.Meldung.Length > 0 ? " · " + jetzt.Meldung : " …");
                a.Jetzt.Laeuft = true;
                a.Jetzt.Visible = true;
            }
            else if (!beschaeftigt) { a.Jetzt.Visible = false; a.Jetzt.Laeuft = false; }
        }

        /// <summary>Am Ende einer Seite mit Schritten: der Kreis hört auf, „Gerade: …“ verschwindet.</summary>
        static void Beendet(SchrittAnzeige a)
        {
            a.Jetzt.Visible = false; a.Jetzt.Laeuft = false; a.Leiste.Laeuft = false;
        }

        /// <summary>Das gespeicherte Ergebnis einer Seite mit Schritten: wer zurückkehrt, sieht es, und nichts startet neu. Ein Fehler zeigt weiter „Noch einmal“ (Grundinstallation) beziehungsweise „Weiter“ (Verbinden).</summary>
        void ZeigeStand(SchrittAnzeige a, SeitenStand st)
        {
            aktuellerStand = st;
            aktuelleAnzeige = a;
            Zeige(a, st.Schritte);
            Beendet(a);
            // ein früherer Schritt kann sich durch die neue Messung geändert haben (Zugang zum Harness): die Seitenleiste zeigt den Stand jetzt
            WegZeichnen();
            a.Satz.Art = Stil.Art.Keine;
            fehler = st.Fehler;
            if (!st.Fehler) { a.Satz.Text = st.OkSatz(); weiter.Enabled = true; return; }
            a.Satz.Text = st.FehlerSatz;
            WeiterText = seite == SVerbinden && !ablauf.VerbindenWiederholbar ? "Weiter" : "Noch einmal";
            weiter.Enabled = true;
        }

        void LaufeSchritte(SchrittAnzeige a, SeitenStand st)
        {
            aktuellerStand = st;
            aktuelleAnzeige = a;
            List<Schritt> schritte = st.Schritte;
            fehler = false; st.Fehler = false; st.Fertig = false;
            a.Satz.Art = Stil.Art.Keine;
            if (Bildmodus)
            {
                for (int i = 0; i < schritte.Count; i++) schritte[i].Zustand = i < schritte.Count - 2 ? SchrittZustand.Fertig : (i == schritte.Count - 2 ? SchrittZustand.Laeuft : SchrittZustand.Wartet);
                if (schritte.Count == 1) schritte[0].Zustand = SchrittZustand.Laeuft;
                Zeige(a, schritte);
                weiter.Enabled = false;
                return;
            }
            beschaeftigt = true; weiter.Enabled = false; abbrechen.Enabled = true;
            Zeige(a, schritte);
            Thread t = new Thread(delegate ()
            {
                bool ok = true;
                foreach (Schritt s in schritte)
                {
                    if (s.Zustand == SchrittZustand.Fertig || s.Zustand == SchrittZustand.Hinweis) continue;
                    // auch während des Laufs zeichnet die Seitenleiste neu: eine neue Messung des Zugangs ändert einen früheren Schritt sofort
                    bool geschafft = ablauf.Fuehre(s, delegate { Ui((MethodInvoker)delegate { Zeige(a, schritte); WegZeichnen(); }); });
                    if (!geschafft) { ok = false; break; }
                }
                Ui((MethodInvoker)delegate
                {
                    Zeige(a, schritte);
                    beschaeftigt = false; abbrechen.Enabled = true;
                    Beendet(a);
                    st.Fertig = true;
                    st.Fehler = !ok;
                    fehler = !ok;
                    // „Verbinden“ misst den Zugang zum Harness neu: der Schritt „Anmeldungen“ in der Seitenleiste zeigt danach den Stand jetzt, nicht erst beim nächsten Seitenwechsel
                    WegZeichnen();
                    if (ok)
                    {
                        a.Satz.Text = st.OkSatz(); weiter.Enabled = true;
                    }
                    else
                    {
                        Schritt f = schritte.Find(x => x.Zustand == SchrittZustand.Fehler);
                        a.Satz.Text = "✗ " + (f != null ? f.Meldung : "Das hat nicht geklappt.");
                        // der Installer hat angehalten (der Rechner passt nicht zum Modus): der lange Satz steht in der Zusammenfassung, die Zeile hier bricht nicht um
                        if (ablauf.Firma.Halt.Length > 0) a.Satz.Text = "✗ Der Installer hat angehalten. Der Grund steht in der Zusammenfassung.";
                        st.FehlerSatz = a.Satz.Text;
                        WeiterText = seite == SVerbinden && !ablauf.VerbindenWiederholbar ? "Weiter" : "Noch einmal"; weiter.Enabled = true;
                    }
                });
            });
            t.IsBackground = true; t.Start();
        }

        void Grundinstallation()
        {
            SchrittAnzeige a = Schrittseite("Grundinstallation", "Der Installer richtet jetzt " + DeinenRechner + " ein. Das kann einige Minuten dauern.", false);
            // wer zurückkehrt, sieht das Ergebnis: nichts wird noch einmal installiert
            if (grundStand != null) { ZeigeStand(a, grundStand); return; }
            Func<string> okSatz = delegate { return "✓ Die Grundinstallation ist fertig." + (plan.Auswahl.Count > 0 ? " Zusatzwerkzeuge wählst du gleich, nach der Verbindung." : ""); };
            // der Klick auf „Installieren“ (und „Noch einmal“) misst zuerst neu, was da ist: die Schritte entstehen aus dieser Messung, nie aus der Liste von vorher (Lücke 3 der Prüfung 23.11.2026)
            if (Bildmodus && pruefung.Count > 0)
            {
                grundStand = new SeitenStand { Schritte = ablauf.Grundschritte(pruefung), OkSatz = okSatz };
                LaufeSchritte(a, grundStand);
                return;
            }
            a.Satz.Text = "Der Installer prüft noch einmal, was " + DeinenRechner + " schon hat …";
            a.Satz.Laeuft = true;
            a.Liste.Laedt = true;
            weiter.Enabled = false;
            beschaeftigt = true;
            int meine = seitenZaehler;
            Thread t = new Thread(delegate ()
            {
                List<PruefZeile> z = ablauf.Pruefen();
                Ui((MethodInvoker)delegate
                {
                    pruefung = z;
                    pruefungOrdner = plan.Ordner;
                    beschaeftigt = false;
                    if (meine != seitenZaehler) return;
                    a.Satz.Laeuft = false;
                    a.Satz.Text = "Der Installer richtet jetzt " + DeinenRechner + " ein. Das kann einige Minuten dauern.";
                    grundStand = new SeitenStand { Schritte = ablauf.Grundschritte(z), OkSatz = okSatz };
                    LaufeSchritte(a, grundStand);
                });
            });
            t.IsBackground = true; t.Start();
        }

        // ---- Anmeldungen (Person; beim Firmenrechner ohne Block runner dieselbe Seite, dort ist es der Agent). Die Anmeldungen liegen im Ordner des Harness (<Harness>\.accounts\<Konto>\gh und \claude), nicht bei diesem Windows-Konto (Owner 24.11.2026:
        // „es darf nie globale Anmeldungen von GitHub oder Versal oder sonst irgendeiner CLI geben“). Die GitHub-Anmeldung läuft wie beim Agenten über den Gerätecode von GitHub: der Installer zeigt den Code, öffnet auf Wunsch die Seite und merkt die Anmeldung von selbst.
        // Fälle (Owner 23.11.2026: „Wenn irgendwas geklickt wird, muss er neu checken.“): schon angemeldet (grün, Konto mit Namen, Zugang zum Harness gemessen) · noch nicht angemeldet (Knopf holt den Code) · die Person braucht länger (kein Zeitlimit; nach 15 Minuten endet der Code, der Knopf heißt „Neuen Code holen“) ·
        // Anmeldung woanders erledigt (die Seite misst alle 5 Sekunden selbst) · anderes Konto („Mit anderem Konto anmelden“ gibt nur den Ordner des Kontos frei) · Konto ohne Zugang zum Harness (Satz, „Zugang neu prüfen“) · Person verlässt die Seite (die Anmeldung wird beendet).
        // Claude lässt sich überspringen; „Weiter“ geht, sobald GitHub angemeldet ist.
        void Anmeldungen()
        {
            int meineSeite = seitenZaehler;
            Ueberschrift("Anmeldungen");
            // Firmenrechner (K8): zu Claude nur zwei Sätze, belegt durch das Hilfsprogramm (ohne die Anmeldung ist der Rechner nicht bereit); keine Aussage zu Konten oder Schlüsseln
            // Person (Owner 25.11.2026: „Er fragt mich bei dem privaten Installer wieder nicht, welches Konto. … Welches Konto soll ich da nehmen?“): die Seite nennt die Konten aus Rootwork, das eigene GitHub-Konto, die Adresse für Claude und das Agentenkonto für den nächsten Schritt
            string eigen = plan.EigenesKonto, adresse = plan.Adresse, agentName = plan.AgentKonto;
            // privater Harness (Nachtrag 03.12.2026): deine eigenen Konten, ohne Vorgabe aus Rootwork
            if (plan.OhneVerbindung) { eigen = ""; adresse = ""; agentName = ""; }
            // Claude hat nicht jede Person: den Zugang legt die Leitung auf Anfrage an (Owner 17.11.2026: „ansonsten müssen ja nicht alle User Claude haben“)
            string einleitung = plan.IstFirma ? "Melde dich mit dem GitHub-Konto an, mit dem dieser Rechner den Harness der Firma laden soll (ein Konto der Organisation), und bei Claude, jeweils im Browser. " + SatzToken
                : "Melde dich mit deinen eigenen Konten an: bei GitHub " + (eigen.Length > 0 ? "als @" + eigen : "mit deinem eigenen Konto") + ", bei Claude " + (adresse.Length > 0 ? "mit " + adresse : "mit deinem eigenen Konto") + "." + (agentName.Length > 0 ? " Dein Agentenkonto @" + agentName + " meldest du im nächsten Schritt an." : "") + (plan.OhneVerbindung ? " Bei Claude nur, wenn du einen Zugang hast." : " Bei Claude nur, wenn du einen Zugang hast; sonst fragst du ihn in Rootwork an.");
            Statuszeile kopfSatz = Absatz(einleitung, 50, Stil.HoeheVon(einleitung, Font, 700) + 6);
            int ghOben = kopfSatz.Bottom + 12;
            Statuszeile gh = new Statuszeile { Name = "github", Left = 0, Top = ghOben + 8, Width = 450, Height = 24 };
            Button ghKnopf = new Button { Name = "github-knopf", Text = "Bei GitHub anmelden", Left = 470, Top = ghOben, Width = 230, Height = 38 };
            Codefeld code = new Codefeld { Name = "github-code", Left = 0, Top = 160, Width = 450, Height = 64, Visible = false };
            Button codeKnopf = new Button { Name = "github-oeffnen", Text = "GitHub öffnen", Left = 470, Top = 173, Width = 230, Height = 38, Visible = false };
            Label codeSchritte = new Label { Name = "github-schritte", Text = "Im Browser diesen Code eintippen, „Continue“ und dann „Authorize GitHub“ klicken. Danach merkt der Installer die Anmeldung von selbst.", Left = 0, Top = 234, Width = 700, Height = 40, ForeColor = Grau, Visible = false };
            // beim Firmenrechner meldet sich hier ein Konto der Organisation an: die Seite sagt vorher, welches private Fenster aufgeht (Browserwahl)
            Label browser = new Label { Name = "github-browser", Text = plan.IstFirma ? Browserwahl.Satz(true) : "", Left = 0, Top = 276, Width = 700, Height = 40, ForeColor = Grau, UseMnemonic = false, Visible = false };
            // der echte Zugriff auf das Harness-Repo: GitHub angemeldet heißt noch nicht, dass der Klon gelingt (Probe am Firmenrechner 16.11.2026); bei fehlendem Zugang steht hier auch der nächste Schritt
            Statuszeile zugang = new Statuszeile { Name = "zugang", Left = 0, Top = 160, Width = 700, Height = 96, Visible = false };
            Button erneut = new Button { Name = "erneut", Text = "Zugang neu prüfen", Left = 0, Top = 258, Width = 170, Height = 36, Visible = false };
            Button rootwork = new Button { Name = "rootwork", Text = "Rootwork öffnen", Left = 180, Top = 258, Width = 170, Height = 36, Visible = false };
            Statuszeile cl = new Statuszeile { Name = "claude", Left = 0, Top = 308, Width = 450, Height = 24 };
            Button clKnopf = new Button { Name = "claude-knopf", Text = "Bei Claude anmelden", Left = 470, Top = 300, Width = 230, Height = 38 };
            Statuszeile stand = new Statuszeile { Name = "stand", Left = 0, Top = 352, Width = 700, Height = 40, ForeColor = Grau };
            string notizText = plan.IstFirma ? "GitHub ist nötig, damit dieser Installer den Harness laden kann. Claude kannst du auch später anmelden: Starte dafür den Installer noch einmal. Ohne diese Anmeldung holt dieser Rechner keine Aufträge ab. Die Anmeldungen gelten nur für diesen Harness und bleiben in seinem Ordner."
                : "GitHub ist nötig, damit dieser Installer den Harness laden kann. Claude kannst du auch später anmelden: Starte dafür den Installer noch einmal. Die Anmeldung läuft im Browser. " + SatzToken;
            Label notiz = Absatz(notizText, 410, Stil.HoeheVon(notizText, Font, 700) + 6);
            notiz.Name = "notiz";
            notiz.ForeColor = Stil.Nebel;
            inhalt.Controls.AddRange(new Control[] { gh, cl, ghKnopf, clKnopf, code, codeKnopf, codeSchritte, browser, zugang, erneut, rootwork, stand });
            weiter.Enabled = false;
            Ablauf.GhGeraeteAnmeldung laufend = null;
            // die Seite ordnet sich nach dem Stand: GitHub, darunter Code oder Zugang, dann Claude, der Satz zum Stand und die Notiz. Solange die GitHub-Anmeldung läuft, steht der Wartesatz bei GitHub (vor Claude)
            Action ordne = delegate
            {
                bool ghLaeuft = code.Visible || (laufend != null && !laufend.Beendet);
                int y = ghOben;
                ghKnopf.Top = y; gh.Top = y + 9; y += 54;
                if (code.Visible)
                {
                    code.Top = y; codeKnopf.Top = y + 13; y += 74;
                    codeSchritte.Top = y; y += 44;
                }
                if (ghLaeuft) { stand.Top = y; y += 44; }
                if (code.Visible && browser.Visible) { browser.Top = y; y += 44; }
                else if (!code.Visible && zugang.Visible)
                {
                    zugang.Height = Stil.HoeheVon(zugang.Text, zugang.Font, 670) + 6;
                    zugang.Top = y; y += zugang.Height + 8;
                    if (erneut.Visible || rootwork.Visible) { erneut.Top = y; rootwork.Top = y; y += 48; }
                }
                y += 6;
                clKnopf.Top = y; cl.Top = y + 9; y += 54;
                if (!ghLaeuft) { stand.Top = y; y += 48; }
                notiz.Top = y + 6;
                notiz.Visible = !code.Visible;
            };

            bool misst = false, claudeOffenFenster = false, gemessen = false;
            bool ghAn = false, clAn = false;
            string ghKonto = "", claudeSatz = "", clAdresse = "";
            System.Windows.Forms.Timer uhr = new System.Windows.Forms.Timer { Interval = 5000 };
            Func<bool> aufDieserSeite = delegate { return seitenZaehler == meineSeite && !IsDisposed; };
            // ist bei GitHub oder Claude ein anderes Konto angemeldet als das aus Rootwork (nur bei einer Person)?
            Func<bool> ghFremd = delegate { return !plan.IstFirma && ghAn && ghKonto.Length > 0 && eigen.Length > 0 && !string.Equals(ghKonto, eigen, StringComparison.OrdinalIgnoreCase); };
            Func<bool> clFremd = delegate { return !plan.IstFirma && clAn && clAdresse.Length > 0 && adresse.Length > 0 && !string.Equals(clAdresse, adresse, StringComparison.OrdinalIgnoreCase); };

            Action aktualisiere = delegate
            {
                gh.Text = "GitHub: " + (!gemessen ? "wird geprüft …" : (ghAn ? (ghFremd() ? "✗ angemeldet als @" + ghKonto + ", nicht als @" + eigen : "✓ angemeldet" + (ghKonto.Length > 0 ? " als @" + ghKonto : "")) : "noch nicht angemeldet"));
                gh.ForeColor = ghFremd() ? Rot : (ghAn ? Gruen : Braun);
                bool codeDa = !ghAn && laufend != null && !laufend.Beendet && laufend.Code.Length > 0;
                code.Visible = codeDa; codeKnopf.Visible = codeDa; codeSchritte.Visible = codeDa;
                if (codeDa) code.Text = "Code: " + laufend.Code; else codeKnopf.Text = "GitHub öffnen";
                bool nein = ghAn && ablauf.ZugangStatus == "nein";
                zugang.Visible = ghAn && !codeDa;
                if (ghAn)
                {
                    zugang.Text = ablauf.ZugangStatus == "ja" ? "Zugang zum Harness bei GitHub: ✓ ja" : (nein ? "Zugang zum Harness bei GitHub: ✗ nein. " + ablauf.ZugangGrund + (ablauf.ZugangWeg.Length > 0 ? " " + ablauf.ZugangWeg : "") : "Zugang zum Harness bei GitHub: nicht geprüft");
                    zugang.ForeColor = ablauf.ZugangStatus == "ja" ? Gruen : (nein ? Rot : Grau);
                }
                // auch bei „nicht geprüft“ (die Verbindung antwortete nicht): ein Knopf, der noch einmal misst
                erneut.Visible = nein || (ghAn && ablauf.ZugangStatus.Length == 0); rootwork.Visible = nein && !plan.OhneRootwork; erneut.Enabled = !misst;
                ghKnopf.Text = !ghAn ? (laufend != null && laufend.Beendet ? "Neuen Code holen" : "Bei GitHub anmelden") : "Mit anderem Konto anmelden";
                ghKnopf.Enabled = !misst && (laufend == null || laufend.Beendet);
                // je Zustand ein Knopf: solange ein Code läuft, nur „GitHub öffnen“
                ghKnopf.Visible = !codeDa;
                cl.Text = "Claude: " + (!gemessen ? "wird geprüft …" : (clAn ? (clFremd() ? "✗ angemeldet als " + clAdresse : "✓ angemeldet" + (clAdresse.Length > 0 && !plan.IstFirma ? " als " + clAdresse : "")) : "noch nicht angemeldet"));
                cl.ForeColor = clFremd() ? Rot : (clAn ? Gruen : Braun);
                // ein anderes Konto bei Claude: derselbe Knopf meldet neu an (im Ordner dieses Harness)
                clKnopf.Visible = !clAn || clFremd();
                clKnopf.Text = clFremd() ? "Mit anderem Konto anmelden" : "Bei Claude anmelden";
                if (clAn) claudeSatz = ""; else if (gemessen && !misst && claudeSatz.Length > 0 && stand.Text.Length == 0) stand.Text = claudeSatz;
                clKnopf.Enabled = !misst && !claudeOffenFenster;
                // Ladezustände: ein Kreis an GitHub und Claude, solange gemessen wird (Claude auch, solange sein Fenster offen ist); an GitHub und am Satz darunter, solange der Installer auf den Code oder die Bestätigung bei GitHub wartet
                bool ghWartet = laufend != null && !laufend.Beendet;
                gh.Art = !gemessen || misst || ghWartet ? Stil.Art.Laeuft : (ghFremd() ? Stil.Art.Fehler : (ghAn ? Stil.Art.Fertig : Stil.Art.Offen));
                cl.Art = !gemessen || misst || claudeOffenFenster ? Stil.Art.Laeuft : (clFremd() ? Stil.Art.Fehler : (clAn ? Stil.Art.Fertig : Stil.Art.Offen));
                zugang.Art = ablauf.ZugangStatus == "ja" ? Stil.Art.Fertig : (nein ? Stil.Art.Fehler : Stil.Art.Hinweis);
                stand.Art = !misst && ghWartet && stand.Text != SatzBrowserStartetNicht ? Stil.Art.Laeuft : Stil.Art.Keine;
                browser.Visible = codeDa && plan.IstFirma;
                ordne();
                weiter.Enabled = !misst && ghAn;
                beschaeftigt = misst;
            };
            seitenErgebnis = delegate { return AnmeldeErgebnis(ablauf.ZugangStatus, ghAn && !ghFremd(), clAn && !clFremd()); };

            // misst alles neu: GitHub und Claude im Ordner des Kontos, das Konto mit Namen und den Zugang zum Harness-Repo mit diesem Konto (dieselbe Messung wie vor dem Laden des Harness, Ablauf.HarnessZugangMehrfach:
            // meldet die erste „nein“ und kann eine zweite etwas ändern, misst der Installer gleich noch einmal)
            Action<string> neuMessen = delegate (string danach)
            {
                if (misst) return;
                misst = true; aktualisiere();
                stand.ForeColor = Grau; stand.Text = "Der Installer prüft die Anmeldungen …";
                Thread t = new Thread(delegate ()
                {
                    bool g = ablauf.GitHubAngemeldet(), c = ablauf.ClaudeAngemeldet();
                    if (g) ablauf.HarnessZugangMehrfach(2);
                    else { ablauf.GitHubKonto = ""; ablauf.ZugangStatus = ""; ablauf.ZugangGrund = ""; ablauf.ZugangWeg = ""; }
                    string konto = ablauf.GitHubKonto;
                    // bei einer Person: mit welcher Adresse ist Claude angemeldet (nie ein Token)
                    string claudeKonto = c && !plan.IstFirma ? ablauf.ClaudeAdresse() : "";
                    Ui((MethodInvoker)delegate
                    {
                        if (!aufDieserSeite()) return;
                        misst = false; gemessen = true; ghAn = g; clAn = c; ghKonto = konto; clAdresse = claudeKonto;
                        if (g && laufend != null && !laufend.Beendet) { laufend.Stoppen(); laufend = null; }
                        // ein anderes Konto als das aus Rootwork: die Seite sagt es mit beiden Namen
                        string fremd = ablauf.EigenesKontoSatz(konto);
                        if (fremd.Length == 0 && clFremd()) fremd = "Bei Claude ist " + clAdresse + " angemeldet, Rootwork nennt deine Adresse " + adresse + ". Klicke auf „Mit anderem Konto anmelden“ und melde dich mit " + adresse + " an.";
                        stand.Text = danach ?? (fremd.Length > 0 ? fremd : (ghAn ? ablauf.UebernommenSatz : ""));
                        stand.ForeColor = fremd.Length > 0 && danach == null ? Rot : Grau;
                        aktualisiere();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            Action ghStarten = delegate
            {
                stand.Text = "Der Installer holt einen Code bei GitHub …";
                stand.ForeColor = Grau;
                Ablauf.GhGeraeteAnmeldung a = ablauf.GhAnmeldungStarten(
                    delegate (Ablauf.GhGeraeteAnmeldung x) { Ui((MethodInvoker)delegate { if (!aufDieserSeite() || laufend != x) return; stand.Text = SatzWartetBeiGitHub; aktualisiere(); }); },
                    delegate (Ablauf.GhGeraeteAnmeldung x)
                    {
                        Ui((MethodInvoker)delegate
                        {
                            if (!aufDieserSeite() || laufend != x) return;
                            // die Anmeldung endet: angemeldet (Exitcode 0), oder der Code gilt nicht mehr, oder GitHub hat abgelehnt; gemessen wird in jedem Fall neu
                            neuMessen(x.Exitcode == 0 ? null : (x.Satz.Length > 0 ? x.Satz : "Die Anmeldung bei GitHub ist nicht zustande gekommen (der Code gilt 15 Minuten).") + " Klicke auf „Neuen Code holen“.");
                        });
                    });
                if (a == null) { stand.Text = "Der Installer kann die Anmeldung bei GitHub nicht starten. Starte den Installer noch einmal."; aktualisiere(); return; }
                laufend = a;
                aktualisiere();
            };

            if (Bildmodus)
            {
                gh.Text = "GitHub: noch nicht angemeldet"; gh.ForeColor = Braun; gh.Art = Stil.Art.Offen;
                cl.Text = "Claude: ✓ angemeldet"; cl.ForeColor = Gruen; cl.Art = Stil.Art.Fertig; clKnopf.Visible = false;
                ordne();
                return;
            }
            // ein Konto bei GitHub anmelden (nicht angemeldet) oder auf ein anderes Konto wechseln (angemeldet): der Ordner des Kontos wird freigegeben, danach kommt ein neuer Code; „Weiter“ ruht, solange die Anmeldung läuft
            ghKnopf.Click += delegate
            {
                if (!ghAn) { ghStarten(); return; }
                misst = true; aktualisiere(); stand.ForeColor = Grau; stand.Text = "Der Installer gibt die Anmeldung im Ordner dieses Harness frei …";
                Thread t = new Thread(delegate ()
                {
                    ablauf.GhAbmelden();
                    Ui((MethodInvoker)delegate { if (!aufDieserSeite()) return; misst = false; ghAn = false; ghKonto = ""; ablauf.ZugangStatus = ""; aktualisiere(); ghStarten(); });
                });
                t.IsBackground = true; t.Start();
            };
            codeKnopf.Click += delegate
            {
                if (laufend == null || laufend.Code.Length == 0) return;
                // die eigenen Konten der Person: der Standardbrowser; beim Firmenrechner ein privates Fenster (dort ist kein Konto einer Person angemeldet)
                NachGitHubOeffnen(Browserwahl.Oeffnen(laufend.Adresse, plan.IstFirma), "für den Code", codeKnopf, stand, SatzWartetImBrowser);
                aktualisiere();
            };
            clKnopf.Click += delegate
            {
                claudeOffenFenster = true; aktualisiere();
                stand.ForeColor = Grau; stand.Text = "Die Anmeldung bei Claude läuft: Es öffnen sich ein schwarzes Fenster und der Browser. Bestätige im Browser; das Fenster schließt sich danach, und der Installer prüft von selbst.";
                Thread t = new Thread(delegate ()
                {
                    bool claudeOk = ablauf.Anmelden("claude", int.MaxValue / 1000);
                    // endet das Fenster ohne eine Anmeldung (geschlossen, der Browser blieb ohne Bestätigung), sagt die Seite es, statt still den alten Stand zu zeigen
                    Ui((MethodInvoker)delegate { if (!aufDieserSeite()) return; claudeOffenFenster = false; claudeSatz = claudeOk ? "" : "Die Anmeldung bei Claude ist nicht zustande gekommen. Wähle „Bei Claude anmelden“ noch einmal."; neuMessen(null); });
                });
                t.IsBackground = true; t.Start();
            };
            erneut.Click += delegate { neuMessen(null); };
            rootwork.Click += delegate
            {
                try { Process.Start(new ProcessStartInfo(plan.Seite + "/") { UseShellExecute = true }); }
                catch (Exception) { Rueckfrage.Meldung(this, "Rootwork öffnen", "Der Browser startet nicht. Öffne Rootwork wie gewohnt in deinem Browser."); }
            };

            // alle 5 Sekunden: ist jemand inzwischen bei GitHub angemeldet (auch außerhalb des Installers)? Dann alles neu messen. Die kurze Messung läuft im Hintergrund.
            bool kurzLaeuft = false;
            int takte = 0;
            uhr.Tick += delegate
            {
                if (!aufDieserSeite()) { uhr.Stop(); uhr.Dispose(); if (laufend != null) laufend.Stoppen(); return; }
                if (misst || kurzLaeuft || (ghAn && clAn)) return;
                // Claude wird nur bei jedem dritten Takt gemessen (15 Sekunden): jede Messung startet ein Programm
                takte++;
                bool claudeDran = !clAn && takte % 3 == 0;
                if (ghAn && !claudeDran) return;
                kurzLaeuft = true;
                Thread t = new Thread(delegate ()
                {
                    // der Zeitgeber merkt, wenn die Person außerhalb des Installers (oder im offenen Fenster von Claude) fertig geworden ist: dann misst die Seite alles neu
                    bool jetzt = !ghAn && ablauf.GitHubAngemeldet();
                    bool claudeJetzt = claudeDran && ablauf.ClaudeAngemeldet();
                    Ui((MethodInvoker)delegate { kurzLaeuft = false; if ((jetzt || claudeJetzt) && aufDieserSeite()) neuMessen(null); });
                });
                t.IsBackground = true; t.Start();
            };
            // schließt die Person das Fenster, endet auch eine laufende Anmeldung (nur die eigene)
            FormClosed += delegate { if (laufend != null) laufend.Stoppen(); };
            aktualisiere();
            uhr.Start();
            // beim Betreten der Seite: messen, was schon da ist
            neuMessen(null);
        }

        // ---- Agentenkonto (nur bei einer Person, nach den Anmeldungen): das zweite GitHub-Konto für die eigenständigen Läufe ihres Agenten (Konzept des Harness, Frage 11b; harness/docs/agentenkonto-onboarding.md, Schritt 4; Owner 25.11.2026: „der installer muss beide Konten ausdrücklich abfragen“).
        // Der Name kommt aus Rootwork; die Anmeldung läuft über den Gerätecode in den Anmeldeordner des Agentenkontos im Harness-Ordner (GitHub öffnet sich in einem privaten Fenster des Standardbrowsers, Browserwahl.cs; im normalen ist meist das eigene Konto der Person angemeldet, und die Seite sagt vorher, welches Fenster aufgeht).
        // Nur das Konto aus Rootwork wird gespeichert; ein anderes schreibt nichts, und eine frühere Anmeldung bleibt, bis die neue gelungen ist.
        // Fälle: schon angemeldet (grün, kein Knopf) · noch nicht angemeldet (Knopf holt den Code) · ein anderes Konto im Ordner (Satz, „Mit anderem Konto anmelden“) · eine Anmeldung, deren Name sich nicht lesen lässt („Neu anmelden“) · im Browser ein anderes Konto
        // (Satz, nichts gespeichert, „Neuen Code holen“) · Rootwork nennt keines (Satz, kein Knopf) · die Person braucht länger (der Code gilt 15 Minuten) · Anmeldung woanders erledigt (die Seite misst alle 5 Sekunden) · Person verlässt die Seite (die Anmeldung wird beendet).
        // „Weiter“ geht immer: ohne Agentenkonto installiert der Installer alles andere.
        void AgentkontoSeite()
        {
            int meineSeite = seitenZaehler;
            string name = ablauf.AgentkontoName;
            Ueberschrift("Agentenkonto");
            Absatz("Dein Agent bearbeitet Software-Karten auch eigenständig. Dafür hat er ein eigenes GitHub-Konto: So steht auf GitHub, was er ohne dich getan hat, und eine Freigabe gibt weiter nur ein Mensch. Melde es hier an, nicht mit deinem eigenen Konto.", 50, 66);
            Statuszeile agent = new Statuszeile { Name = "agentenkonto", Left = 0, Top = 127, Width = 450, Height = 24 };
            Button knopf = new Button { Name = "agentenkonto-knopf", Text = "Agentenkonto anmelden", Left = 470, Top = 118, Width = 230, Height = 38 };
            Codefeld code = new Codefeld { Name = "agentenkonto-code", Left = 0, Top = 172, Width = 450, Height = 64, Visible = false };
            Button codeKnopf = new Button { Name = "agentenkonto-oeffnen", Text = "GitHub öffnen", Left = 470, Top = 185, Width = 230, Height = 38, Visible = false };
            Label codeSchritte = new Label { Name = "agentenkonto-schritte", Text = "Klicke auf „GitHub öffnen“, melde dich dort als Agentenkonto an, tippe diesen Code ein und klicke auf „Continue“ und „Authorize GitHub“. Danach merkt der Installer die Anmeldung von selbst.", Left = 0, Top = 246, Width = 700, Height = 40, ForeColor = Grau, Visible = false };
            // Owner 26.11.2026 („Das Agentenkonto öffnet er aber über Edge. … hat mich nur verwirrt“): die Seite sagt vorher, welches private Fenster aufgeht und warum (Browserwahl)
            Label browser = new Label { Name = "agentenkonto-browser", Text = Browserwahl.Satz(false), Left = 0, Top = 356, Width = 700, Height = 40, ForeColor = Grau, UseMnemonic = false };
            Statuszeile stand = new Statuszeile { Name = "agentenkonto-stand", Left = 0, Top = 404, Width = 700, Height = 44, ForeColor = Grau };
            const string ohneAgent = "Ohne Agentenkonto installiert der Installer alles andere, dein Agent bearbeitet dann aber keine Karten eigenständig. Ein neues Konto legst du selbst an, das Onboarding-Fenster in Rootwork führt dich dorthin.";
            Label notiz = Absatz(ohneAgent, 456, 60);
            notiz.Name = "agentenkonto-notiz";
            notiz.ForeColor = Stil.Nebel;
            inhalt.Controls.AddRange(new Control[] { agent, knopf, code, codeKnopf, codeSchritte, browser, stand });
            Ablauf.GhGeraeteAnmeldung laufend = null;
            // solange der Code wartet, ist „GitHub öffnen“ der Hauptknopf, und „Weiter“ sagt, was es dann tut: das Agentenkonto auslassen
            Action<bool> weiterBeimCode = delegate (bool codeDa)
            {
                codeKnopf.Tag = codeDa ? "haupt" : null;
                weiter.Tag = codeDa ? "zweit" : null;
                WeiterText = codeDa ? "Ohne Agentenkonto weiter" : "Weiter";
                notiz.Text = codeDa ? "„Ohne Agentenkonto weiter“ lässt das Agentenkonto aus und beendet diese Anmeldung. " + ohneAgent : ohneAgent;
                notiz.Height = Stil.HoeheVon(notiz.Text, notiz.Font, 700) + 6;
                codeKnopf.Invalidate(); weiter.Invalidate();
            };
            Action ordne = delegate
            {
                bool wartet = code.Visible || (laufend != null && !laufend.Beendet);
                int y = 118;
                knopf.Top = y; agent.Top = y + 9; y += 54;
                if (code.Visible)
                {
                    code.Top = y; codeKnopf.Top = y + 13; y += 74;
                    codeSchritte.Top = y; y += 44;
                }
                // solange die Anmeldung läuft, steht der Wartesatz direkt beim Code
                if (wartet) { stand.Top = y; y += 48; }
                if (browser.Visible) { browser.Top = y; y += 48; }
                if (!wartet) { stand.Top = y; y += stand.Text.Length > 0 ? 52 : 4; }
                notiz.Top = Math.Max(y, 300);
            };

            bool misst = false, gemessen = false, an = false, ungeprueft = false;
            string anders = "";
            System.Windows.Forms.Timer uhr = new System.Windows.Forms.Timer { Interval = 5000 };
            Func<bool> aufDieserSeite = delegate { return seitenZaehler == meineSeite && !IsDisposed; };

            Action aktualisiere = delegate
            {
                if (name.Length == 0)
                {
                    agent.Text = "Agentenkonto: Rootwork nennt noch keines"; agent.ForeColor = Braun; agent.Art = Stil.Art.Hinweis;
                    knopf.Visible = false; code.Visible = false; codeKnopf.Visible = false; codeSchritte.Visible = false; notiz.Visible = false; browser.Visible = false;
                    if (stand.Text.Length == 0) stand.Text = AgentkontoSaetze.OhneName;
                    ordne();
                    weiter.Enabled = true; beschaeftigt = false;
                    return;
                }
                agent.Text = "Agentenkonto @" + name + ": " + (!gemessen ? "wird geprüft …" : (an ? "✓ angemeldet" : (anders.Length > 0 ? "✗ angemeldet ist @" + anders : (ungeprueft ? "✗ die Anmeldung ließ sich nicht prüfen" : "noch nicht angemeldet"))));
                agent.ForeColor = an ? Gruen : (anders.Length > 0 || ungeprueft ? Rot : Braun);
                bool codeDa = !an && laufend != null && !laufend.Beendet && laufend.Code.Length > 0;
                code.Visible = codeDa; codeKnopf.Visible = codeDa; codeSchritte.Visible = codeDa;
                if (codeDa) code.Text = "Code: " + laufend.Code; else codeKnopf.Text = "GitHub öffnen";
                // je Zustand ein Knopf: solange ein Code läuft, nur „GitHub öffnen“
                knopf.Visible = !an && !codeDa;
                knopf.Text = anders.Length > 0 ? "Mit anderem Konto anmelden" : (ungeprueft ? "Neu anmelden" : (laufend != null && laufend.Beendet ? "Neuen Code holen" : "Agentenkonto anmelden"));
                knopf.Enabled = !misst && (laufend == null || laufend.Beendet);
                notiz.Visible = !an;
                weiterBeimCode(codeDa);
                // Ladezustände: der Kreis am Agentenkonto, solange gemessen wird; dort und am Satz darunter, solange der Installer auf den Code oder die Bestätigung im Browser wartet
                bool wartet = laufend != null && !laufend.Beendet;
                agent.Art = !gemessen || misst || wartet ? Stil.Art.Laeuft : (an ? Stil.Art.Fertig : (anders.Length > 0 || ungeprueft ? Stil.Art.Fehler : Stil.Art.Offen));
                stand.Art = !misst && wartet && stand.Text != SatzBrowserStartetNicht ? Stil.Art.Laeuft : Stil.Art.Keine;
                browser.Visible = !an;
                ordne();
                weiter.Enabled = !misst;
                beschaeftigt = misst;
            };
            seitenErgebnis = delegate { return an ? Stil.Art.Fertig : Stil.Art.Uebersprungen; };

            // misst den Anmeldeordner des Agentenkontos: wer ist dort angemeldet, und ist es das Konto aus Rootwork?
            Action<string> neuMessen = delegate (string danach)
            {
                if (misst || name.Length == 0) return;
                misst = true; aktualisiere();
                if (danach == null) stand.Text = "Der Installer prüft das Agentenkonto …";
                stand.ForeColor = Grau;
                Thread t = new Thread(delegate ()
                {
                    string login = ablauf.AgentkontoAngemeldet();
                    bool belegt = login.Length == 0 && ablauf.AgentkontoBelegt();
                    Ui((MethodInvoker)delegate
                    {
                        if (!aufDieserSeite()) return;
                        misst = false; gemessen = true;
                        an = login.Length > 0 && string.Equals(login, name, StringComparison.OrdinalIgnoreCase);
                        anders = login.Length > 0 && !an ? login : "";
                        ungeprueft = belegt;
                        if (an && laufend != null && !laufend.Beendet) { laufend.Stoppen(); laufend = null; }
                        stand.Text = danach ?? (anders.Length > 0 ? "Im Ordner des Agentenkontos ist @" + anders + " angemeldet. Klicke auf „Mit anderem Konto anmelden“; die bisherige Anmeldung bleibt, bis die neue gelungen ist."
                            : (ungeprueft ? "GitHub hat nicht geantwortet, oder die Anmeldung gilt nicht mehr. Klicke auf „Neu anmelden“; die bisherige Anmeldung bleibt, bis die neue gelungen ist." : ""));
                        // nach „der Browser startet nicht“ war der Satz rot: was jetzt dasteht, ist wieder grau
                        stand.ForeColor = Grau;
                        aktualisiere();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            Action starten = delegate
            {
                stand.Text = "Der Installer holt einen Code bei GitHub …";
                stand.ForeColor = Grau;
                Ablauf.GhGeraeteAnmeldung a = ablauf.AgentkontoAnmeldungStarten(
                    delegate (Ablauf.GhGeraeteAnmeldung x) { Ui((MethodInvoker)delegate { if (!aufDieserSeite() || laufend != x) return; stand.Text = SatzWartetBeiGitHub; aktualisiere(); }); },
                    delegate (Ablauf.GhGeraeteAnmeldung x)
                    {
                        Ui((MethodInvoker)delegate
                        {
                            if (!aufDieserSeite() || laufend != x) return;
                            // die Anmeldung endet: angemeldet, im Browser ein anderes Konto (nichts gespeichert), der Code gilt nicht mehr oder GitHub hat abgelehnt; gemessen wird in jedem Fall neu, und jede Fehlerlage nennt den Knopf
                            string satz = x.Satz.Length > 0 ? x.Satz : "Die Anmeldung bei GitHub ist nicht zustande gekommen (der Code gilt 15 Minuten).";
                            if (satz.IndexOf("Neuen Code holen", StringComparison.Ordinal) < 0) satz += " Klicke auf „Neuen Code holen“.";
                            neuMessen(x.Exitcode == 0 ? null : satz);
                        });
                    });
                if (a == null) { stand.Text = "Der Installer kann die Anmeldung des Agentenkontos nicht starten. Starte den Installer noch einmal."; aktualisiere(); return; }
                laufend = a;
                aktualisiere();
            };

            if (Bildmodus)
            {
                // das Bild zeigt den Stand nach „Agentenkonto anmelden“: der Code (ein Beispiel, kein echter) mit dem Knopf und den Schritten
                if (name.Length == 0) { aktualisiere(); return; }
                agent.Text = "Agentenkonto @" + name + ": noch nicht angemeldet"; agent.ForeColor = Braun; agent.Art = Stil.Art.Laeuft;
                knopf.Visible = false;
                code.Text = "Code: ABCD-1234"; code.Visible = true; codeKnopf.Visible = true; codeSchritte.Visible = true;
                weiterBeimCode(true);
                stand.Text = SatzWartetBeiGitHub; stand.Art = Stil.Art.Laeuft;
                BildNachGitHubOeffnen(codeKnopf, stand, SatzWartetImBrowserAgentkonto);
                // wartend wie im echten Lauf: der Wartesatz steht beim Code
                ordne();
                return;
            }
            // anmelden, auch über ein anderes Konto im Ordner oder eine Anmeldung, die sich nicht prüfen lässt: es kommt ein neuer Code; gespeichert wird erst, wenn sich das Konto aus Rootwork angemeldet hat (bis dahin bleibt die bisherige Anmeldung)
            knopf.Click += delegate { starten(); };
            codeKnopf.Click += delegate
            {
                if (laufend == null || laufend.Code.Length == 0) return;
                // ein privates Fenster des Standardbrowsers (dort ist das eigene Konto der Person nicht angemeldet); sonst Edge InPrivate, sonst der Standardbrowser
                NachGitHubOeffnen(Browserwahl.Oeffnen(laufend.Adresse, true), "für das Agentenkonto", codeKnopf, stand, SatzWartetImBrowserAgentkonto);
                aktualisiere();
            };

            // alle 5 Sekunden: ist das Agentenkonto inzwischen angemeldet (auch außerhalb des Installers)? Dann neu messen.
            bool kurzLaeuft = false;
            uhr.Tick += delegate
            {
                if (!aufDieserSeite()) { uhr.Stop(); uhr.Dispose(); if (laufend != null) laufend.Stoppen(); return; }
                if (misst || kurzLaeuft || an || name.Length == 0) return;
                kurzLaeuft = true;
                Thread t = new Thread(delegate ()
                {
                    string login = ablauf.AgentkontoAngemeldet();
                    Ui((MethodInvoker)delegate { kurzLaeuft = false; if (login.Length > 0 && !string.Equals(login, anders, StringComparison.OrdinalIgnoreCase) && aufDieserSeite()) neuMessen(null); });
                });
                t.IsBackground = true; t.Start();
            };
            FormClosed += delegate { if (laufend != null) laufend.Stoppen(); };
            aktualisiere();
            uhr.Start();
            neuMessen(null);
        }


        void Verbinden()
        {
            // ohne „Danach“: das Laden ist ein Schritt dieser Seite, und der Satz stimmt auch, wenn er schon fertig ist
            SchrittAnzeige a = plan.OhneVerbindung ? Schrittseite(ablauf.Reparieren ? "Dein Harness wird repariert" : "Dein Harness wird geladen", "Der Installer lädt oder aktualisiert deinen Harness von GitHub. Eine Verbindung zu Rootwork gibt es dabei nicht. Lass dieses Fenster offen.", false) : Schrittseite(plan.IstFirma ? "Dieser Rechner wird mit Rootwork verbunden" : "Dein Rechner wird mit Rootwork verbunden", plan.IstFirma ? (plan.Runner != null ? "Der Installer koppelt den Rechner, lädt oder aktualisiert den Harness und richtet den Agenten ein. Lass dieses Fenster offen." : "Der Installer koppelt den Rechner, lädt den Harness und stellt den Rechner als Firmenrechner bereit. Lass dieses Fenster offen.") : "Der Installer koppelt den Rechner, lädt den Harness und startet die Verbindung. Lass dieses Fenster offen.", false);
            // wer zurückkehrt, sieht das Ergebnis: die Kopplung läuft nie ein zweites Mal (der Code gilt einmal)
            if (verbindenStand != null)
            {
                ZeigeStand(a, verbindenStand);
                if (Bildmodus) return;
                // beim Zurückkehren und bei „Aktualisieren“ misst der Installer neu (Lücke 3): den Harness in beide Richtungen und bei einem Firmenrechner „bereit“ (die Person kann Claude inzwischen angemeldet haben).
                // Scheiterte der Harness, holt der Installer ihn bei jedem erneuten Besuch nach; lag es am Zugang oder an der Anmeldung (dafür führt „Zurück“ zur Seite „Anmeldungen“), misst er den vorher noch einmal;
                // die erledigten Schritte (Kopplung, Startdatei, Start) laufen nie noch einmal (LaufeSchritte führt nur Schritte mit Fehler aus). Kein Neustart des Installers.
                Button neu = new Button { Name = "verbinden-neu", Text = "Aktualisieren", Left = 560, Top = 46, Width = 140, Height = 36, Enabled = false };
                a.Satz.Width = 540;
                inhalt.Controls.Add(neu);
                neu.Click += delegate { if (!beschaeftigt) Gehe(SVerbinden); };
                beschaeftigt = true; weiter.Enabled = false;
                // solange neu gemessen wird, sagt die Seite es (sonst stünde der alte Satz ohne Kreis da)
                a.Satz.Art = Stil.Art.Laeuft;
                a.Satz.Text = "Der Installer prüft noch einmal, was sich seit dem letzten Mal geändert hat …";
                int meine = seitenZaehler;
                Thread t = new Thread(delegate ()
                {
                    bool bereit = ablauf.HarnessNachholenBereit();
                    if (!bereit) ablauf.VerbindenNeuMessen(verbindenStand.Schritte);
                    Ui((MethodInvoker)delegate
                    {
                        beschaeftigt = false;
                        if (meine != seitenZaehler) return;
                        if (bereit) { LaufeSchritte(a, verbindenStand); return; }
                        ZeigeStand(a, verbindenStand);
                        neu.Enabled = true;
                    });
                });
                t.IsBackground = true; t.Start();
                return;
            }
            // Kopplung (der Installer hält an, wenn der Rechner nicht zum Modus passt), dann der Harness (seine Schritte stehen im Stand der Zeile), beim Firmenrechner das Einrichten, dann Startdatei und Start der Verbindung, beim Firmenrechner die Bereitschaft;
            // scheitert der Harness, steht nur noch die Verbindung (Ablauf.Fuehre: BrauchtHarness). Der Satz steht in einer Zeile (sie bricht nicht um): lange Sätze stehen in der Zusammenfassung.
            verbindenStand = new SeitenStand
            {
                Schritte = ablauf.Verbindungsschritte(),
                OkSatz = delegate
                {
                    if (plan.OhneVerbindung) return ablauf.Harness.Belegt ? (ablauf.Reparieren ? "✓ Dein Harness ist repariert." : "✓ Dein Harness ist installiert.") : "✗ Der Harness fehlt noch: Der Grund steht in der Zusammenfassung.";
                    if (ablauf.KopplungFehlt) return "✗ Die Verbindung zu Rootwork fehlt.";
                    if (!ablauf.Harness.Belegt) return "✓ Verbunden. ✗ Der Harness fehlt noch: Der Grund steht in der Zusammenfassung.";
                    if (!plan.IstFirma) return "✓ Dein Rechner ist mit Rootwork verbunden, der Harness ist installiert.";
                    return ablauf.Firma.Bereit ? "✓ Dieser Rechner ist als Firmenrechner verbunden, der Harness ist installiert." : "✓ Verbunden. ✗ Noch nicht bereit: Der Grund steht in der Zusammenfassung.";
                }
            };
            LaufeSchritte(a, verbindenStand);
        }

        // ---- Anmeldungen des Agenten: im Modus firma mit Block runner Schritt 5, an der Stelle der Anmeldungen der Person (Owner 24.11.2026: „schritt 5 muss = schritt 7 sein schritt 5 ist irrelevant“,
        // „weil agent konto doch auch harness laden kann“). Auf dem Firmenrechner arbeitet der Agent: der Harness wird schon mit seinem GitHub-Konto geladen, und er wird mit seinen Konten eingerichtet.
        // Auf dieser Seite steht nie ein Befehl, nie ein Ordner und nie eine Anmeldung bei Supabase (Owner 21.11.2026: „In Claude gibt es keine Ordner.“).

        // Fälle dieser Seite (Owner 23.11.2026: „bei jedem Installerschritt ein What-If-Szenario … Wenn irgendwas geklickt wird, muss er neu checken.“; Plan design/was-waere-wenn-2026-11-23.md):
        // GitHub: schon angemeldet (grün, Konto mit Namen, Zugang zum Harness gemessen) · noch nicht angemeldet (Knopf holt einen Code; der Installer zeigt ihn groß und öffnet GitHub) · die Person braucht länger
        // (kein Zeitlimit; gilt der Code nach 15 Minuten nicht mehr, endet gh und der Knopf heißt „Neuen Code holen“) · Anmeldung woanders erledigt (die Seite misst alle 5 Sekunden selbst) · dasselbe Konto wie dieses
        // anderes Konto („Mit anderem Konto anmelden“ gibt nur den Ordner des Agenten frei) · Konto ohne Zugang zum Harness (Satz, „Weiter“ bleibt aus) · GitHub nicht erreichbar (Satz) · Person verlässt die Seite (die Anmeldung wird beendet) · „Aktualisieren“ misst alles neu.
        // Claude: das Fenster von `claude auth login` wird ohne Zeitlimit abgewartet; die Anmeldung lässt sich überspringen. „Weiter“ geht erst, wenn GitHub angemeldet ist und der Zugang zum Harness nicht „nein“ sagt.

        void FirmaAnmeldungenSeite()
        {
            firmaAnmeldungenGezeigt = true;
            int meineSeite = seitenZaehler;
            Ueberschrift("Anmeldungen des Agenten");
            Absatz("Auf dem Firmenrechner arbeitet der Agent der Firma. Melde ihn hier mit seinen eigenen Konten an, nicht mit deinen.", 50, 44);
            Statuszeile gh = new Statuszeile { Name = "firma-gh", Left = 0, Top = 114, Width = 450, Height = 22 };
            Label ghHinweis = new Label { Name = "firma-gh-hinweis", Text = "Damit der Agent den Harness laden und im Projekt arbeiten darf.", Left = 27, Top = 136, Width = 423, Height = 20, ForeColor = Grau, Font = Stil.Klein };
            Button ghKnopf = new Button { Name = "firma-gh-anmelden", Text = "Bei GitHub anmelden", Left = 460, Top = 110, Width = 240, Height = 38 };
            Codefeld code = new Codefeld { Name = "firma-gh-code", Left = 0, Top = 168, Width = 450, Height = 64, Visible = false };
            Button codeKnopf = new Button { Name = "firma-gh-oeffnen", Text = "GitHub öffnen", Left = 460, Top = 181, Width = 240, Height = 38, Visible = false };
            Label codeSchritte = new Label { Name = "firma-gh-schritte", Text = "Im Browser als Agent anmelden, diesen Code eintippen, „Continue“ und dann „Authorize GitHub“ klicken. Danach merkt der Installer die Anmeldung von selbst.", Left = 0, Top = 242, Width = 700, Height = 40, ForeColor = Grau, Visible = false };
            // welches private Fenster „GitHub öffnen“ aufmacht und warum (Browserwahl)
            Label browser = new Label { Name = "firma-gh-browser", Text = Browserwahl.Satz(true), Left = 0, Top = 284, Width = 700, Height = 40, ForeColor = Grau, UseMnemonic = false, Visible = false };
            Statuszeile zugang = new Statuszeile { Name = "firma-zugang", Left = 0, Top = 168, Width = 700, Height = 70, Visible = false };
            Statuszeile cl = new Statuszeile { Name = "firma-claude", Left = 0, Top = 224, Width = 450, Height = 22 };
            Label clHinweis = new Label { Name = "firma-claude-hinweis", Text = "Damit der Agent mit Claude arbeiten kann. Das geht auch später: Starte dafür den Installer noch einmal.", Left = 27, Top = 246, Width = 423, Height = 36, ForeColor = Grau, Font = Stil.Klein };
            Button clKnopf = new Button { Name = "firma-claude-anmelden", Text = "Bei Claude anmelden", Left = 460, Top = 220, Width = 240, Height = 38 };
            Statuszeile stand = new Statuszeile { Name = "firma-stand", Left = 0, Top = 280, Width = 700, Height = 40, ForeColor = Grau };
            // nur solange der Zugang nicht „ja“ ist (sonst misst die Seite von selbst, und es gibt nichts zu prüfen)
            Button pruefen = new Button { Name = "firma-zugang-pruefen", Text = "Zugang neu prüfen", Left = 0, Top = 330, Width = 170, Height = 36, Visible = false };
            Label ueberspringen = new Label { Text = "Claude kannst du überspringen; die Zusammenfassung sagt dann, was fehlt.", Left = 0, Top = 330, Width = 700, Height = 20, ForeColor = Stil.Nebel, Font = Stil.Klein };
            inhalt.Controls.AddRange(new Control[] { gh, ghHinweis, ghKnopf, code, codeKnopf, codeSchritte, browser, zugang, cl, clHinweis, clKnopf, stand, pruefen, ueberspringen });
            Haken einschalten = EinschaltenFeld();
            Ablauf.GhGeraeteAnmeldung laufend = null;
            // die Seite ordnet sich nach dem Stand: GitHub, darunter Code (mit Fenster) oder Zugang, dann Claude, der Satz zum Stand und die Einstellung zum Agenten. Solange die GitHub-Anmeldung läuft, steht der Wartesatz bei GitHub (vor Claude)
            Action ordne = delegate
            {
                bool ghLaeuft = code.Visible || (laufend != null && !laufend.Beendet);
                int y = 110;
                ghKnopf.Top = y; gh.Top = y + 4; ghHinweis.Top = y + 26; y += 58;
                if (code.Visible)
                {
                    code.Top = y; codeKnopf.Top = y + 13; y += 74;
                    codeSchritte.Top = y; y += 42;
                }
                if (ghLaeuft) { stand.Top = y; y += 48; }
                if (code.Visible) { browser.Top = y; y += 42; }
                else if (zugang.Visible)
                {
                    zugang.Height = Stil.HoeheVon(zugang.Text, zugang.Font, 670) + 6;
                    zugang.Top = y; y += zugang.Height + 8;
                    if (pruefen.Visible) { pruefen.Top = y; y += 44; }
                }
                clKnopf.Top = y; cl.Top = y + 4; clHinweis.Top = y + 26; y += 66;
                if (!ghLaeuft) { stand.Top = y; y += stand.Text.Length > 0 ? 40 : 0; }
                ueberspringen.Top = y; y += 26;
                if (einschalten != null) { einschalten.Top = y; inhalt.Controls["runner-einschalten-hinweis"].Top = y + 26; }
            };

            bool misst = false, claudeOffenFenster = false, gemessen = false;
            bool ghAn = false, clAn = false;
            string ghKonto = "", claudeSatz = "";
            System.Windows.Forms.Timer uhr = new System.Windows.Forms.Timer { Interval = 5000 };
            Func<bool> aufDieserSeite = delegate { return seitenZaehler == meineSeite && !IsDisposed; };

            Action aktualisiere = delegate
            {
                // grün nur nach einer Messung im Ordner des Agenten, und nur wenn der Harness dort auch misst (Befund 54.2: nennt er einen Ordner außerhalb seines Ordners, ist die Seite nicht grün und sagt es)
                bool aussen = ablauf.OrdnerAusserhalb;
                gh.Text = "GitHub-Konto des Agenten: " + (!gemessen ? "wird geprüft …" : (ghAn ? (aussen ? "angemeldet im Harness-Ordner, der Harness sucht die Anmeldung aber außerhalb" : "✓ angemeldet" + (ghKonto.Length > 0 ? " als @" + ghKonto : "")) : "noch niemand angemeldet"));
                gh.ForeColor = ghAn && !aussen ? Gruen : Braun;
                if (aussen && gemessen && !misst && stand.Text.Length == 0) stand.Text = "Der Harness sucht die Anmeldungen des Agenten außerhalb seines Ordners; dort legt der Installer nichts ab. Die Leitung stellt das in den Einstellungen des Harness um.";
                bool codeDa = !ghAn && laufend != null && !laufend.Beendet && laufend.Code.Length > 0;
                code.Visible = codeDa; codeKnopf.Visible = codeDa; codeSchritte.Visible = codeDa;
                if (codeDa) code.Text = "Code: " + laufend.Code; else codeKnopf.Text = "GitHub öffnen";
                bool zugangNein = ghAn && ablauf.ZugangStatus == "nein";
                zugang.Visible = ghAn && !codeDa;
                if (ghAn) { zugang.Text = ablauf.ZugangStatus == "ja" ? "Zugang zum Harness bei GitHub: ✓ ja" : (zugangNein ? "Zugang zum Harness bei GitHub: ✗ nein. " + ablauf.ZugangGrund + (ablauf.ZugangWeg.Length > 0 ? " " + ablauf.ZugangWeg : "") : "Zugang zum Harness bei GitHub: nicht geprüft"); zugang.ForeColor = ablauf.ZugangStatus == "ja" ? Gruen : (zugangNein ? Rot : Grau); }
                pruefen.Visible = ghAn && !codeDa && (ablauf.ZugangStatus != "ja" || aussen);
                // je Zustand ein Knopf: solange ein Code läuft, nur „GitHub öffnen“
                ghKnopf.Visible = (!ghAn || zugangNein) && !codeDa;
                ghKnopf.Text = !ghAn ? (laufend != null && laufend.Beendet ? "Neuen Code holen" : "Bei GitHub anmelden") : "Mit anderem Konto anmelden";
                ghKnopf.Enabled = !misst && (laufend == null || laufend.Beendet);
                cl.Text = "Claude-Konto des Agenten: " + (!gemessen ? "wird geprüft …" : (clAn ? "✓ angemeldet" : "noch niemand angemeldet")); cl.ForeColor = clAn ? Gruen : Braun;
                clKnopf.Visible = !clAn;
                if (clAn) claudeSatz = ""; else if (gemessen && !misst && claudeSatz.Length > 0 && stand.Text.Length == 0) stand.Text = claudeSatz;
                clKnopf.Enabled = !misst && !claudeOffenFenster;
                pruefen.Enabled = !misst;
                // Ladezustände wie auf der Seite „Anmeldungen“: Kreis an GitHub und Claude beim Messen, an GitHub und am Satz beim Warten auf Code und Bestätigung
                bool ghWartet = laufend != null && !laufend.Beendet;
                gh.Art = !gemessen || misst || ghWartet ? Stil.Art.Laeuft : (ghAn && !aussen ? Stil.Art.Fertig : Stil.Art.Offen);
                cl.Art = !gemessen || misst || claudeOffenFenster ? Stil.Art.Laeuft : (clAn ? Stil.Art.Fertig : Stil.Art.Offen);
                zugang.Art = ablauf.ZugangStatus == "ja" ? Stil.Art.Fertig : (zugangNein ? Stil.Art.Fehler : Stil.Art.Hinweis);
                stand.Art = !misst && ghWartet && stand.Text != SatzBrowserStartetNicht ? Stil.Art.Laeuft : Stil.Art.Keine;
                browser.Visible = codeDa;
                ordne();
                WeiterText = "Weiter";
                weiter.Enabled = !misst && ghAn && !zugangNein; abbrechen.Enabled = true;
                beschaeftigt = misst;
            };
            seitenErgebnis = delegate { return AnmeldeErgebnis(ablauf.ZugangStatus, ghAn && !ablauf.OrdnerAusserhalb, clAn); };

            // misst alles neu: GitHub und Claude im Ordner des Agenten, das Konto mit Namen und den Zugang zum Harness mit diesem Konto
            Action<string> neuMessen = delegate (string danach)
            {
                if (misst) return;
                misst = true; aktualisiere();
                stand.Text = "Der Installer prüft die Anmeldungen …";
                stand.ForeColor = Grau;
                Thread t = new Thread(delegate ()
                {
                    bool g = ablauf.GitHubAngemeldet(), c = ablauf.ClaudeAngemeldet();
                    string konto = g ? ablauf.GhKonto() : "";
                    if (g) ablauf.HarnessZugangMehrfach(2);
                    else { ablauf.ZugangStatus = ""; ablauf.ZugangGrund = ""; ablauf.ZugangWeg = ""; }
                    Ui((MethodInvoker)delegate
                    {
                        if (!aufDieserSeite()) return;
                        misst = false; gemessen = true; ghAn = g; clAn = c; ghKonto = konto;
                        if (g && laufend != null && !laufend.Beendet) { laufend.Stoppen(); laufend = null; }
                        stand.Text = danach ?? (ghAn ? ablauf.UebernommenSatz : "");
                        stand.ForeColor = Grau;
                        aktualisiere();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            Action ghStarten = delegate
            {
                stand.Text = "Der Installer holt einen Code bei GitHub …";
                stand.ForeColor = Grau;
                Ablauf.GhGeraeteAnmeldung a = ablauf.GhAnmeldungStarten(
                    delegate (Ablauf.GhGeraeteAnmeldung x) { Ui((MethodInvoker)delegate { if (!aufDieserSeite() || laufend != x) return; stand.Text = SatzWartetBeiGitHub; aktualisiere(); }); },
                    delegate (Ablauf.GhGeraeteAnmeldung x)
                    {
                        Ui((MethodInvoker)delegate
                        {
                            if (!aufDieserSeite() || laufend != x) return;
                            // gh endet: angemeldet (Exitcode 0), oder der Code gilt nicht mehr, oder GitHub hat abgelehnt; gemessen wird in jedem Fall neu
                            neuMessen(x.Exitcode == 0 ? null : (x.Satz.Length > 0 ? x.Satz : "Die Anmeldung bei GitHub ist nicht zustande gekommen (der Code gilt 15 Minuten).") + " Klicke auf „Neuen Code holen“.");
                        });
                    });
                if (a == null) { stand.Text = "Der Installer kann die Anmeldung bei GitHub nicht starten. Starte den Installer noch einmal."; aktualisiere(); return; }
                laufend = a;
                aktualisiere();
            };

            ghKnopf.Click += delegate
            {
                if (!ghAn) { ghStarten(); return; }
                // „Mit anderem Konto anmelden“: nur den Ordner des Agenten freigeben, dann einen neuen Code holen
                misst = true; aktualisiere(); stand.Text = "Der Installer gibt die Anmeldung des Agenten frei …";
                Thread t = new Thread(delegate ()
                {
                    ablauf.GhAbmelden();
                    Ui((MethodInvoker)delegate { if (!aufDieserSeite()) return; misst = false; ghAn = false; ghKonto = ""; ablauf.ZugangStatus = ""; aktualisiere(); ghStarten(); });
                });
                t.IsBackground = true; t.Start();
            };
            codeKnopf.Click += delegate
            {
                if (laufend == null || laufend.Code.Length == 0) return;
                NachGitHubOeffnen(Browserwahl.Oeffnen(laufend.Adresse, true), "für den Agenten", codeKnopf, stand, SatzWartetImBrowser);
                aktualisiere();
            };
            clKnopf.Click += delegate
            {
                claudeOffenFenster = true; aktualisiere();
                stand.ForeColor = Grau; stand.Text = "Die Anmeldung bei Claude läuft: Es öffnen sich ein schwarzes Fenster und der Browser. Bestätige im Browser; das Fenster schließt sich danach, und der Installer prüft von selbst.";
                Thread t = new Thread(delegate ()
                {
                    bool claudeOk = ablauf.Anmelden("claude", int.MaxValue / 1000);
                    // endet das Fenster ohne eine Anmeldung (geschlossen, der Browser blieb ohne Bestätigung), sagt die Seite es, statt still den alten Stand zu zeigen
                    Ui((MethodInvoker)delegate { if (!aufDieserSeite()) return; claudeOffenFenster = false; claudeSatz = claudeOk ? "" : "Die Anmeldung bei Claude ist nicht zustande gekommen. Wähle „Bei Claude anmelden“ noch einmal."; neuMessen(null); });
                });
                t.IsBackground = true; t.Start();
            };
            pruefen.Click += delegate { neuMessen(null); };

            // alle 5 Sekunden: ist der Agent inzwischen bei GitHub angemeldet (auch außerhalb des Installers)? Dann alles neu messen. Die kurze Messung läuft im Hintergrund.
            bool kurzLaeuft = false;
            int takte = 0;
            uhr.Tick += delegate
            {
                if (!aufDieserSeite()) { uhr.Stop(); uhr.Dispose(); if (laufend != null) laufend.Stoppen(); return; }
                if (misst || kurzLaeuft || (ghAn && clAn)) return;
                // Claude wird nur bei jedem dritten Takt gemessen (15 Sekunden): jede Messung startet ein Programm
                takte++;
                bool claudeDran = !clAn && takte % 3 == 0;
                if (ghAn && !claudeDran) return;
                kurzLaeuft = true;
                Thread t = new Thread(delegate ()
                {
                    // der Zeitgeber merkt, wenn die Person außerhalb des Installers (oder im offenen Fenster von Claude) fertig geworden ist: dann misst die Seite alles neu
                    bool jetzt = !ghAn && ablauf.GitHubAngemeldet();
                    bool claudeJetzt = claudeDran && ablauf.ClaudeAngemeldet();
                    Ui((MethodInvoker)delegate { kurzLaeuft = false; if ((jetzt || claudeJetzt) && aufDieserSeite()) neuMessen(null); });
                });
                t.IsBackground = true; t.Start();
            };

            if (Bildmodus)
            {
                // das Bild zeigt den Stand nach „Bei GitHub anmelden“: der Code (ein Beispiel, kein echter) mit dem Knopf und den Schritten
                gh.Text = "GitHub-Konto des Agenten: noch niemand angemeldet"; gh.ForeColor = Braun; gh.Art = Stil.Art.Laeuft;
                cl.Text = "Claude-Konto des Agenten: noch niemand angemeldet"; cl.ForeColor = Braun; cl.Art = Stil.Art.Offen;
                ghKnopf.Visible = false;
                code.Text = "Code: ABCD-1234"; code.Visible = true; codeKnopf.Visible = true; codeSchritte.Visible = true; browser.Visible = true;
                stand.Text = SatzWartetBeiGitHub; stand.Art = Stil.Art.Laeuft;
                BildNachGitHubOeffnen(codeKnopf, stand, SatzWartetImBrowser);
                ordne();
                WeiterText = "Weiter"; weiter.Enabled = false;
                return;
            }
            // schließt die Person das Fenster, endet auch eine laufende Anmeldung (nur der eigene gh-Prozess)
            FormClosed += delegate { if (laufend != null) laufend.Stoppen(); };
            aktualisiere();
            uhr.Start();
            // beim Betreten der Seite: messen, was schon da ist
            neuMessen(null);
        }

        // ---- der Stand des Harness (steht fest, wenn die Seiten der Zusatzwerkzeuge kommen: der Installer hat ihn selbst geladen und gemessen)

        Label HarnessZeile(int oben)
        {
            harnessLabel = new Statuszeile { Name = "harness", Left = 0, Top = oben, Width = 700, Height = 40, ForeColor = ablauf.Harness.Belegt ? Gruen : Braun };
            harnessLabel.Text = ablauf.Harness.Belegt ? "✓ Harness: installiert." : (ablauf.KopplungFehlt ? "✗ Harness: nicht installiert, weil die Verbindung zu Rootwork fehlt." : "✗ Harness: nicht installiert. Die Zusammenfassung sagt, was du tun kannst.");
            inhalt.Controls.Add(harnessLabel);
            return harnessLabel;
        }

        // ---- Zusatzwerkzeuge: Prüfung, Haken

        Dictionary<string, string> Namen()
        {
            Dictionary<string, string> n = new Dictionary<string, string>();
            if (werkzeugLauf != null) foreach (MaschinenWerkzeug w in werkzeugLauf.Werkzeuge) n[w.Id] = w.Anzeigename;
            return n;
        }

        string NameVon(string id)
        {
            string n;
            return Namen().TryGetValue(id, out n) ? n : id;
        }

        /// <summary>Die Kennungen, die die Person angehakt hat, in der Reihenfolge der Prüfung, auch die, die der Filter gerade nicht zeigt. Nur ein Werkzeug im Zustand „moeglich“ hat überhaupt einen Haken.</summary>
        List<string> Angehakt()
        {
            List<string> ids = new List<string>();
            if (werkzeugLauf == null || werkzeugListe == null) return ids;
            foreach (MaschinenWerkzeug w in werkzeugLauf.Werkzeuge)
            {
                bool h;
                if (w.Moeglich && hakenStand.TryGetValue(w.Id, out h) && h) ids.Add(w.Id);
            }
            return ids;
        }

        /// <summary>Merkt sich die Haken der sichtbaren Zeilen (je Kennung), damit sie beim Filtern und beim Hin und Her erhalten bleiben.</summary>
        void HakenMerken()
        {
            if (werkzeugListe == null) return;
            foreach (Werkzeugeintrag e in werkzeugListe.Eintraege) if (!e.IstRubrik && e.Waehlbar) hakenStand[e.Id] = e.Angehakt;
        }

        void WeiterTextAktualisieren()
        {
            // ohne Haken geht es gleich weiter; mit Haken installiert die Maschine genau die angehakten (nach einer fertigen Installation: die weiteren)
            WeiterText = Angehakt().Count > 0 ? (installLauf != null ? "Weitere Werkzeuge installieren" : "Installieren") : "Weiter";
        }

        void WerkzeugeSeite()
        {
            Ueberschrift("Zusätzliche Werkzeuge");
            gewaehlteIds = new List<string>();
            werkzeugHinweis = "";
            // im Bildmodus nur mit einer Datei von Zeilen der Prüfung (RW_INSTALLER_BILDER_WERKZEUGE): die Belegbilder der Filterleiste; sonst gibt es die Seite dort nicht
            string beispiel = Bildmodus ? Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_WERKZEUGE") : null;
            if (Bildmodus && string.IsNullOrEmpty(beispiel)) { Absatz("Im Bildmodus gibt es diese Seite nicht.", 50, 30); return; }
            seitenErgebnis = delegate { return plan.Auswahl.Count > 0 && (werkzeugLauf == null || werkzeugLauf.Werkzeuge.Count == 0) ? Stil.Art.Hinweis : Stil.Art.Fertig; };
            if (!Bildmodus && plan.Auswahl.Count == 0)
            {
                Absatz("Es sind keine zusätzlichen Werkzeuge eingerichtet. Du kannst gleich weitermachen.", 50, 40);
                WeiterText = "Weiter";
                HarnessZeile(504).Height = 24;
                return;
            }
            if (!Bildmodus && !ablauf.MaschineBereit)
            {
                werkzeugHinweis = ablauf.MaschineHinweis.Length > 0 ? ablauf.MaschineHinweis : "Die Installation der Zusatzwerkzeuge ist nicht geladen.";
                Statuszeile satz = Absatz("Zusatzwerkzeuge gibt es gerade nicht. " + werkzeugHinweis, 50, 70);
                satz.Art = Stil.Art.Hinweis;
                // ohne eine Aussage über den Rest: wie es um den Harness steht, sagt die Zeile unten (gemessen)
                Absatz("Du kannst die Zusatzwerkzeuge jetzt noch einmal laden oder später den Installer noch einmal starten.", 130, 50);
                // „Noch einmal laden“: der Installer lädt die Installation der Zusatzwerkzeuge von Rootwork noch einmal (das Netz war vielleicht nur kurz weg); solange er lädt, dreht sich der Kreis daneben
                Button laden = new Button { Name = "werkzeuge-laden", Text = "Noch einmal laden", Left = 0, Top = 192, Width = 180, Height = 38 };
                Statuszeile laedt = Laufzeile("werkzeuge-laedt-neu", 196, 200, 500, 24);
                laden.Click += delegate
                {
                    if (beschaeftigt) return;
                    laden.Enabled = false; beschaeftigt = true; weiter.Enabled = false;
                    laedt.Text = "Der Installer lädt die Zusatzwerkzeuge noch einmal …"; laedt.Laeuft = true;
                    int geladen = seitenZaehler;
                    Thread lt = new Thread(delegate ()
                    {
                        ablauf.MaschineNeuLaden();
                        Ui((MethodInvoker)delegate { beschaeftigt = false; if (geladen != seitenZaehler) return; Gehe(SWerkzeuge); });
                    });
                    lt.IsBackground = true; lt.Start();
                };
                inhalt.Controls.Add(laden);
                WeiterText = "Weiter";
                HarnessZeile(504).Height = 24;
                return;
            }
            Statuszeile hinweis = Absatz("Einen Moment, " + DeinRechner + " wird für die Zusatzwerkzeuge geprüft …", 48, 26);
            hinweis.ForeColor = Stil.Nebel;
            hinweis.Laeuft = true;
            HarnessZeile(504).Height = 24;
            // solange geprüft wird: Platzhalter-Zeilen, die schimmern
            Schrittliste platz = new Schrittliste { Name = "werkzeuge-laedt", Left = 0, Top = 88, Width = 700, Height = 220, Laedt = true };
            inhalt.Controls.Add(platz);
            werkzeugLauf = null;
            if (Bildmodus) { ZeigeWerkzeuge(hinweis, BeispielLauf(beispiel)); return; }
            // bei jedem Betreten wird neu geprüft (Lücke 3: was die Person inzwischen selbst installiert hat, steht dann ohne Haken da); die Haken, die sie gesetzt hat, bleiben erhalten (hakenStand, je Kennung)
            weiter.Enabled = false; abbrechen.Enabled = true;
            beschaeftigt = true;
            int meine = seitenZaehler;
            Thread t = new Thread(delegate ()
            {
                MaschinenLauf lauf = ablauf.WerkzeugePruefen(null);
                Ui((MethodInvoker)delegate
                {
                    if (meine != seitenZaehler) { beschaeftigt = false; return; }
                    ZeigeWerkzeuge(hinweis, lauf);
                });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>Nur im Bildmodus: die Werkzeuge aus einer Datei mit Zeilen der Prüfung ({"typ":"werkzeug", …}, eine je Zeile); es wird nichts geprüft und nichts installiert.</summary>
        static MaschinenLauf BeispielLauf(string datei)
        {
            MaschinenLauf l = new MaschinenLauf();
            try
            {
                foreach (string zeile in File.ReadAllLines(datei, Encoding.UTF8))
                {
                    Dictionary<string, object> d = Maschine.Zeile(zeile);
                    if (d != null && Maschine.T(d, "typ") == "werkzeug") l.Werkzeuge.Add(Maschine.LiesWerkzeug(d));
                }
            }
            catch (Exception) { }
            return l;
        }

        /// <summary>Die Einstellung „Agent hier arbeiten lassen“ auf der Seite „Anmeldungen des Agenten“ (nur Firmenrechner mit Block runner), vorbelegt an: ist sie an und ist alles erledigt, schaltet der Installer am Ende selbst die geplante Aufgabe ein
        /// (Owner 16.11.2026: „einmal auf Installieren klicken“). Ein Board läuft nur an einem Ort: wer den Agenten woanders arbeiten lässt, nimmt den Haken heraus. Liefert null ohne Block runner.</summary>
        Haken EinschaltenFeld()
        {
            if (!plan.IstFirma || plan.Runner == null) return null;
            Haken cb = new Haken { Name = "runner-einschalten", Text = "Agent hier arbeiten lassen", Left = 0, Top = 458, Width = 700, Height = 24, Checked = ablauf.RunnerEinschaltenGewuenscht };
            cb.CheckedChanged += delegate { ablauf.RunnerEinschaltenGewuenscht = cb.Checked; };
            inhalt.Controls.Add(cb);
            inhalt.Controls.Add(new Label { Name = "runner-einschalten-hinweis", Text = "Nur an einem Rechner einschalten.", Left = 32, Top = 484, Width = 668, Height = 20, Font = Stil.Klein, ForeColor = Stil.Nebel });
            return cb;
        }

        /// <summary>Eine Gruppe der Filterleiste: die Beschriftung, darunter die Knöpfe über die ganze Breite (sie brechen um, wenn die Zeile voll ist). Liefert die Höhe. Ein Knopf trägt seinen Schlüssel im Tag; leer heißt „alle“.</summary>
        int Filterzeile(string name, string beschriftung, int oben, List<KeyValuePair<string, string>> knoepfe, Action<string> geklickt, List<Filterknopf> ablage)
        {
            inhalt.Controls.Add(new Label { Name = name + "-text", Text = beschriftung, Left = 0, Top = oben, Width = 80, Height = 18, Font = Stil.KleinFett, ForeColor = Stil.Nebel });
            int x = 0, y = oben + 20;
            foreach (KeyValuePair<string, string> k in knoepfe)
            {
                int breite = Filterknopf.BreiteFuer(k.Value);
                if (x + breite > 700 && x > 0) { x = 0; y += 34; }
                Filterknopf f = new Filterknopf { Name = name + "-" + (k.Key.Length > 0 ? k.Key : "alle"), Text = k.Value, Left = x, Top = y, Width = breite, Tag = k.Key };
                string schluessel = k.Key;
                f.Click += delegate { geklickt(schluessel); };
                inhalt.Controls.Add(f);
                ablage.Add(f);
                x += breite + 6;
            }
            return y + 28 - oben;
        }

        static bool GleicheMenge(List<string> a, List<string> b)
        {
            return a.Count == b.Count && a.TrueForAll(x => b.Contains(x));
        }

        /// <summary>Die Seite Werkzeuge nach der Prüfung (Owner 26.11.2026: „in Rubriken unterteilt …, Abteilungen als so mit schöner Filterleiste … nach den Toolbereichen so filtern … in der Abteilung dann noch oder halt aller Abteilungen“):
        /// oben die Filterleiste (Abteilung, mehrere wählbar, vorausgewählt die der Person; Bereich, einer oder alle), darunter die Werkzeuge in Rubriken je Abteilung, unten „Alle auswählen“, „Alle abwählen“ und was angehakt ist.
        /// Die Haken bleiben beim Filtern erhalten; angehakt beim ersten Besuch ist die Empfehlung (Vorgabe der Leitung oder eine Abteilung der Person).</summary>
        void ZeigeWerkzeuge(Statuszeile hinweis, MaschinenLauf lauf)
        {
            beschaeftigt = false; weiter.Enabled = true; abbrechen.Enabled = true;
            hinweis.Laeuft = false;
            Control platz = inhalt.Controls["werkzeuge-laedt"];
            if (platz != null) { inhalt.Controls.Remove(platz); platz.Dispose(); }
            werkzeugLauf = lauf;
            if (lauf.Werkzeuge.Count == 0)
            {
                werkzeugHinweis = lauf.Fehler.Length > 0 ? lauf.Fehler : "Die Prüfung hat nichts gemeldet.";
                hinweis.Height = 70;
                hinweis.Art = Stil.Art.Hinweis;
                hinweis.ForeColor = Stil.Tinte;
                hinweis.Text = "Die Zusatzwerkzeuge ließen sich nicht prüfen. " + werkzeugHinweis + " Du kannst es noch einmal versuchen oder später den Installer noch einmal starten.";
                Button neuPruefen = new Button { Name = "werkzeuge-neu", Text = "Neu prüfen", Left = 0, Top = 130, Width = 170, Height = 38 };
                neuPruefen.Click += delegate { if (!beschaeftigt) Gehe(SWerkzeuge); };
                inhalt.Controls.Add(neuPruefen);
                WeiterText = "Weiter";
                return;
            }
            hinweis.ForeColor = Stil.Tinte;
            hinweis.Text = "Hake an, was zusätzlich auf " + DeinenRechner + " soll. Ohne Haken wird nichts geladen.";
            List<string> ids = new List<string>();
            foreach (MaschinenWerkzeug w in lauf.Werkzeuge) ids.Add(w.Id);
            // der Haken beim ersten Besuch: die Empfehlung; beim Zurückkehren der Stand, den die Person gesetzt hat
            foreach (MaschinenWerkzeug w in lauf.Werkzeuge)
            {
                if (!w.Moeglich || hakenStand.ContainsKey(w.Id)) continue;
                AuswahlEintrag a = plan.Auswahl.Find(x => x.Id == w.Id);
                hakenStand[w.Id] = a != null && Vorauswahl.Empfohlen(plan, a);
            }
            if (filterAbteilungen == null) filterAbteilungen = Werkzeugfilter.StartAbteilungen(plan);
            List<string> bereiche = Werkzeugbereiche.Alle(plan, ids);
            if (!bereiche.Contains(filterBereich)) filterBereich = "";

            List<Filterknopf> abteilungsKnoepfe = new List<Filterknopf>(), bereichsKnoepfe = new List<Filterknopf>();
            Action neuZeigen = null;
            int y = 76;
            // die Abteilungen der Person laut Rootwork (Owner 26.11.2026: „dass er nicht automatisch von dem angemeldeten Account Teams voraus wählt“): sie sind beim ersten Besuch gewählt; der Satz steht neben der Beschriftung „Abteilung“
            List<string> start = Werkzeugfilter.StartAbteilungen(plan);
            if (start.Count > 0)
            {
                List<string> namen = new List<string>();
                foreach (string key in start) namen.Add(Vorauswahl.AbteilungName(plan, key));
                inhalt.Controls.Add(new Label { Name = "werkzeuge-deine", Text = "Deine Abteilungen laut Rootwork: " + string.Join(", ", namen.ToArray()) + ".", Left = 86, Top = y, Width = 614, Height = 18, Font = Stil.Klein, ForeColor = Stil.Nebel, UseMnemonic = false, AutoEllipsis = true });
            }
            if (plan.Abteilungen.Count > 0)
            {
                List<KeyValuePair<string, string>> k = new List<KeyValuePair<string, string>> { new KeyValuePair<string, string>("", Werkzeugfilter.AlleAbteilungen) };
                foreach (AbteilungEintrag a in plan.Abteilungen) k.Add(new KeyValuePair<string, string>(a.Key, a.Name));
                // mehrere Abteilungen lassen sich wählen; „Alle Abteilungen“ hebt die Wahl auf
                y += Filterzeile("abteilung", "Abteilung", y, k, delegate (string key)
                {
                    if (key.Length == 0) filterAbteilungen.Clear();
                    else if (filterAbteilungen.Contains(key)) filterAbteilungen.Remove(key);
                    else filterAbteilungen.Add(key);
                    neuZeigen();
                }, abteilungsKnoepfe) + 6;
            }
            if (bereiche.Count > 1)
            {
                List<KeyValuePair<string, string>> k = new List<KeyValuePair<string, string>> { new KeyValuePair<string, string>("", Werkzeugfilter.AlleBereiche) };
                foreach (string b in bereiche) k.Add(new KeyValuePair<string, string>(b, b));
                y += Filterzeile("bereich", "Bereich", y, k, delegate (string key) { filterBereich = key; neuZeigen(); }, bereichsKnoepfe) + 6;
            }
            // unten: Sammelknöpfe, darunter in eigener Zeile über die ganze Breite, was angehakt ist, darunter der Stand des Harness
            int sammelOben = 440;
            Werkzeugliste liste = new Werkzeugliste { Name = "werkzeugliste", Left = 0, Top = y, Width = 700, Height = Math.Max(120, sammelOben - 10 - y) };
            werkzeugListe = liste;
            inhalt.Controls.Add(liste);
            Button alleZeigen = new Button { Name = "werkzeuge-alle-zeigen", Text = "Alle Werkzeuge zeigen", Left = 0, Top = y + 112, Width = 220, Height = 36, Visible = false };
            inhalt.Controls.Add(alleZeigen);
            alleZeigen.BringToFront();
            // „Alle auswählen“ hakt an, was die Liste gerade zeigt; „Auswahl aufheben“ nimmt jeden Haken heraus, auch die, die der Filter gerade nicht zeigt; „Empfohlene wählen“ stellt die Empfehlung wieder her
            // (Vorgabe der Leitung und die Abteilungen der Person; früher die Zeile „Empfehlung …“ der Liste „Vorauswahl“, Plan design/korrekturen-ben-2026-11-16.md, D7)
            Button alleAn = new Button { Name = "werkzeuge-alle-an", Text = "Alle auswählen", Left = 0, Top = sammelOben, Width = 140, Height = 34 };
            Button alleAb = new Button { Name = "werkzeuge-alle-ab", Text = "Auswahl aufheben", Left = 148, Top = sammelOben, Width = 154, Height = 34 };
            Button empfohlen = new Button { Name = "werkzeuge-empfohlen", Text = "Empfohlene wählen", Left = 310, Top = sammelOben, Width = 164, Height = 34 };
            Label angehakt = new Label { Name = "werkzeuge-angehakt", Left = 0, Top = 480, Width = 700, Height = 20, Font = Stil.Klein, ForeColor = Stil.Nebel, UseMnemonic = false };
            inhalt.Controls.Add(alleAn); inhalt.Controls.Add(alleAb); inhalt.Controls.Add(empfohlen); inhalt.Controls.Add(angehakt);
            // bei sehr vielen Abteilungen reicht die Liste bis hierher: die Knöpfe bleiben davor und klickbar
            alleAn.BringToFront(); alleAb.BringToFront(); empfohlen.BringToFront(); angehakt.BringToFront();

            Action auswahlSatz = delegate
            {
                // alle angehakten mit Namen; was der Filter gerade nicht zeigt, zählt der zweite Satz (installiert wird es trotzdem)
                List<string> n = new List<string>();
                int verborgen = 0;
                foreach (string id in Angehakt()) { n.Add(NameVon(id)); if (!liste.Eintraege.Exists(x => !x.IstRubrik && x.Id == id)) verborgen++; }
                angehakt.Text = n.Count == 0 ? "Kein Werkzeug gewählt." : "Angehakt: " + string.Join(", ", n.ToArray()) + "." + (verborgen == 0 ? "" : verborgen == 1 ? " 1 davon ist ausgeblendet." : " " + verborgen + " davon sind ausgeblendet.");
                // so hoch wie der Text, damit auch viele Namen ganz zu lesen sind; Knöpfe und Liste rücken mit
                angehakt.Height = Math.Max(20, Stil.HoeheVon(angehakt.Text, angehakt.Font, 700) + 2);
                angehakt.Top = 500 - angehakt.Height;
                alleAn.Top = alleAb.Top = empfohlen.Top = angehakt.Top - 40;
                // leer: die Liste wird niedrig (nur der Satz), der Knopf steht darunter
                liste.Height = liste.Eintraege.Count == 0 ? 96 : Math.Max(120, alleAn.Top - 10 - liste.Top);
                alleAn.Enabled = liste.Eintraege.Exists(x => x.Waehlbar && !x.Angehakt);
                alleAb.Enabled = n.Count > 0;
                empfohlen.Enabled = lauf.Werkzeuge.Exists(w => w.Moeglich);
                WeiterTextAktualisieren();
            };
            neuZeigen = delegate
            {
                foreach (Filterknopf f in abteilungsKnoepfe) { string key = (string)f.Tag; f.Checked = key.Length == 0 ? filterAbteilungen.Count == 0 : filterAbteilungen.Contains(key); }
                foreach (Filterknopf f in bereichsKnoepfe) f.Checked = (string)f.Tag == filterBereich;
                List<Werkzeugeintrag> eintraege = new List<Werkzeugeintrag>();
                // der Filter gilt streng (Owner 26.11.2026: „dass man das anklicken kann und dann meinetwegen auch nach den Toolbereichen so filtern kann“); angehakte, die er ausblendet, nennt die Zeile unter den Knöpfen
                foreach (WerkzeugRubrik r in Werkzeugfilter.Rubriken(plan, ids, filterAbteilungen, filterBereich))
                {
                    eintraege.Add(new Werkzeugeintrag { IstRubrik = true, Name = r.Name });
                    foreach (string id in r.Ids)
                    {
                        MaschinenWerkzeug w = lauf.Werkzeuge.Find(x => x.Id == id);
                        bool h;
                        hakenStand.TryGetValue(id, out h);
                        List<string> auch = Werkzeugfilter.WeitereAbteilungen(plan, id, r.Key);
                        // die Maschine sagt bei jedem anwählbaren Werkzeug „Wird installiert“, auch ohne Haken; die Zeile nennt den Zustand. Nur hier in der Anzeige: ihre Sätze gehören zur geprüften Maschine (Prüfsumme)
                        string zustand = w.Moeglich && w.AnzeigeSatz.StartsWith("Wird installiert", StringComparison.Ordinal) ? "Noch nicht installiert" + w.AnzeigeSatz.Substring("Wird installiert".Length) : w.AnzeigeSatz;
                        string satz = zustand + (auch.Count > 0 ? (zustand.Length > 0 ? " " : "") + "Auch in: " + string.Join(", ", auch.ToArray()) + "." : "");
                        eintraege.Add(new Werkzeugeintrag
                        {
                            Id = id, Name = w.Anzeigename, Satz = satz, Bereich = Werkzeugbereiche.Von(plan, id), Waehlbar = w.Moeglich, Angehakt = w.Moeglich && h,
                            Zeichen = w.Zustand == "installiert" ? Stil.Art.Fertig : (w.Zustand == "geht_nicht" ? Stil.Art.Fehler : Stil.Art.Wartet),
                            SatzFarbe = w.Zustand == "installiert" ? Gruen : (w.Zustand == "geht_nicht" ? Rot : Grau),
                        });
                    }
                }
                // leer: ein Satz und eine Handlung; sind es die Abteilungen der Person, sagt der Satz, wer die Werkzeuge zuordnet
                bool deine = filterAbteilungen.Count > 0 && filterBereich.Length == 0 && GleicheMenge(filterAbteilungen, start);
                liste.Leer = deine ? "In deinen Abteilungen ist in Rootwork noch kein Werkzeug vorgesehen. Über „Alle Abteilungen“ siehst du alle Werkzeuge; die Leitung ordnet sie in Rootwork den Abteilungen zu." : "Mit dieser Auswahl gibt es kein Werkzeug.";
                liste.Setze(eintraege);
                // leer mit gewähltem Bereich: ein Knopf, der Abteilung und Bereich aufhebt (ohne Bereich genügt der Filterknopf „Alle Abteilungen“)
                alleZeigen.Visible = eintraege.Count == 0 && filterBereich.Length > 0;
                auswahlSatz();
            };
            alleZeigen.Click += delegate { filterAbteilungen.Clear(); filterBereich = ""; neuZeigen(); };
            liste.Geaendert += delegate { HakenMerken(); auswahlSatz(); };
            alleAn.Click += delegate { foreach (Werkzeugeintrag e in liste.Eintraege) if (e.Waehlbar) e.Angehakt = true; liste.Invalidate(); HakenMerken(); auswahlSatz(); };
            alleAb.Click += delegate { foreach (MaschinenWerkzeug w in lauf.Werkzeuge) if (w.Moeglich) hakenStand[w.Id] = false; neuZeigen(); };
            empfohlen.Click += delegate
            {
                foreach (MaschinenWerkzeug w in lauf.Werkzeuge)
                {
                    if (!w.Moeglich) continue;
                    AuswahlEintrag a = plan.Auswahl.Find(x => x.Id == w.Id);
                    hakenStand[w.Id] = a != null && Vorauswahl.Empfohlen(plan, a);
                }
                neuZeigen();
            };
            neuZeigen();
        }

        // ---- Zusatzwerkzeuge: Installation durch die Maschine

        static SchrittZustand Zustand(string maschinenZustand)
        {
            switch (maschinenZustand)
            {
                case "laeuft": return SchrittZustand.Laeuft;
                case "fertig": return SchrittZustand.Fertig;
                case "nicht_installiert": return SchrittZustand.Fehler;
                case "uebersprungen": return SchrittZustand.Hinweis;
                default: return SchrittZustand.Wartet;
            }
        }

        /// <summary>Nimmt ein Ereignis `schritt` der Maschine in die Liste auf (auf dem Thread der Oberfläche).</summary>
        void SchrittUebernehmen(SchrittAnzeige a, Dictionary<string, object> d)
        {
            MaschinenSchritt m = Maschine.LiesSchritt(d);
            if (m.Id.Length == 0) return;
            Schritt s = werkzeugSchritte.Find(x => x.Id == m.Id);
            if (s == null) { s = new Schritt { Id = m.Id, Weich = true }; werkzeugSchritte.Add(s); }
            s.Titel = m.Titel;
            s.Zustand = Zustand(m.Zustand);
            s.Prozent = m.Prozent;
            s.Meldung = m.Satz;
            Zeige(a, werkzeugSchritte);
        }

        void WerkzeugInstallation()
        {
            SchrittAnzeige a = Schrittseite("Zusatzwerkzeuge werden installiert", "Das kann einige Minuten dauern. Ein Werkzeug, das nicht geht, hält die anderen nicht auf.", true);
            if (Bildmodus) return;
            // wer zurückkehrt, sieht das Ergebnis: es wird nichts noch einmal installiert (weitere Werkzeuge installiert die Seite Werkzeuge mit „Weitere Werkzeuge installieren“)
            if (!installStarten)
            {
                Zeige(a, werkzeugSchritte);
                a.Satz.Text = installSatz.Length > 0 ? installSatz : "Hier läuft nichts.";
                a.Satz.ForeColor = installFarbe;
                return;
            }
            installStarten = false;
            List<string> ids = new List<string>(gewaehlteIds);
            werkzeugSchritte = new List<Schritt>();
            foreach (string id in ids) werkzeugSchritte.Add(new Schritt { Id = id, Titel = NameVon(id), Weich = true });
            beschaeftigt = true; weiter.Enabled = false; abbrechen.Enabled = true;
            Zeige(a, werkzeugSchritte);
            Thread t = new Thread(delegate ()
            {
                MaschinenLauf lauf = ablauf.WerkzeugeInstallieren(ids, delegate (Dictionary<string, object> d)
                {
                    if (d.ContainsKey("typ") && Convert.ToString(d["typ"]) == "schritt") Ui((MethodInvoker)delegate { SchrittUebernehmen(a, d); });
                });
                Ui((MethodInvoker)delegate { WerkzeugeFertig(a, ids, lauf); });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>Fasst die Runden zusammen: die Schritte der späteren Runde ersetzen die der früheren; „alles“ meldet das Ergebnis nur, wenn jedes Werkzeug aller Runden fertig ist.</summary>
        static MaschinenLauf Zusammen(MaschinenLauf alt, MaschinenLauf neu, List<string> alle)
        {
            if (alt == null) return neu;
            MaschinenLauf z = new MaschinenLauf();
            z.Exitcode = neu.Exitcode; z.Fehler = neu.Fehler; z.Werkzeuge = neu.Werkzeuge;
            foreach (MaschinenSchritt s in alt.Schritte) z.Schritte.Add(s);
            foreach (MaschinenSchritt s in neu.Schritte)
            {
                int i = z.Schritte.FindIndex(x => x.Id == s.Id);
                if (i >= 0) z.Schritte[i] = s; else z.Schritte.Add(s);
            }
            if (neu.Ende != null)
            {
                MaschinenEnde e = new MaschinenEnde { Ergebnis = neu.Ende.Ergebnis, Protokoll = neu.Ende.Protokoll, Neustart = neu.Ende.Neustart || (alt.Ende != null && alt.Ende.Neustart) };
                e.Saetze.AddRange(neu.Ende.Saetze);
                bool alleFertig = alle.TrueForAll(id => { MaschinenSchritt s = z.Schritt(id); return s != null && s.Fertig; });
                if (e.Ergebnis == "alles" && !alleFertig) e.Ergebnis = "teilweise";
                z.Ende = e;
            }
            return z;
        }

        void WerkzeugeFertig(SchrittAnzeige a, List<string> ids, MaschinenLauf lauf)
        {
            // was nach dem Ende der Maschine noch „wartet“ oder „läuft“, ist nicht installiert (die Maschine hat es nicht zu Ende gebracht)
            foreach (Schritt s in werkzeugSchritte)
            {
                if (s.Zustand == SchrittZustand.Wartet || s.Zustand == SchrittZustand.Laeuft)
                {
                    s.Zustand = SchrittZustand.Fehler;
                    s.Meldung = lauf.Fehler.Length > 0 ? lauf.Fehler : "Nicht installiert: Die Installation wurde nicht zu Ende gebracht. Starte den Installer noch einmal.";
                }
            }
            Zeige(a, werkzeugSchritte);
            foreach (string id in ids) if (!alleGewaehlt.Contains(id)) alleGewaehlt.Add(id);
            installLauf = Zusammen(installLauf, lauf, alleGewaehlt);
            werkzeugHinweis = lauf.Fehler;
            bool alle = EndeText.WerkzeugeAlles(ids, lauf);
            beschaeftigt = false; abbrechen.Enabled = true; weiter.Enabled = true; WeiterText = "Weiter";
            Beendet(a);
            installSatz = alle ? "✓ Die Zusatzwerkzeuge sind installiert." : "✗ Nicht alles ist installiert. Auf der nächsten Seite steht, was fehlt.";
            installFarbe = alle ? Gruen : Braun;
            a.Satz.Text = installSatz;
            a.Satz.ForeColor = installFarbe;
        }

        // ---- Zusammenfassung: das Ende wird an einer Stelle berechnet (Ablauf.Ende, dieselbe Berechnung wie im Prüfmodus); „Fertig. Alles ist installiert.“ gibt es nur mit belegtem Harness

        void Fertig()
        {
            Ueberschrift("Zusammenfassung");
            Statuszeile warte = Absatz("Einen Moment, der Installer prüft noch einmal, was im Ordner liegt und was sich seit den Schritten geändert hat …", 50, 44);
            warte.ForeColor = Stil.Nebel;
            warte.Laeuft = true;
            weiter.Enabled = false; abbrechen.Enabled = true;
            beschaeftigt = true;
            List<string> ids = new List<string>(alleGewaehlt);
            Dictionary<string, string> namen = Namen();
            bool gefragt = werkzeugLauf != null && werkzeugLauf.Werkzeuge.Count > 0;
            int meine = seitenZaehler;
            Thread t = new Thread(delegate ()
            {
                // zuerst misst der Installer neu, was sich seit den Schritten geändert haben kann (Harness, Agent, „bereit“): die Person kann außerhalb angemeldet oder etwas installiert haben (Lücke 3)
                ablauf.VorEnde();
                // zuletzt schaltet der Installer, wenn das Feld an ist und alles erledigt ist, die geplante Aufgabe selbst ein (kein Befehl für die Person)
                ablauf.RunnerEinschaltenWennGewuenscht();
                EndeText ende = ablauf.Ende(ids, installLauf, namen, werkzeugHinweis, gefragt);
                Ui((MethodInvoker)delegate
                {
                    if (meine != seitenZaehler) { beschaeftigt = false; return; }
                    ZeigeEnde(warte, ende);
                });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>Das Feld der Zusammenfassung (wird beim Aufbau ersetzt).</summary>
        Panel zusammenfassungsFeld;

        static int Hoehe(string text, Font font, int breite, int mindestens)
        {
            return Math.Max(mindestens, TextRenderer.MeasureText(text, font, new Size(breite, 0), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix).Height + 6);
        }

        /// <summary>Die Zusammenfassung zeigt nur gemessene Zeilen und höchstens Sätze: nie einen Befehl, nie einen Knopf für die Zwischenablage (Owner 16.11.2026: „keine User-Befehle, keine Handlung außer installieren, weiterklicken und vielleicht mal auf den Hier-Anmelden-Knopf“). Was der Installer selbst tun kann, hat er getan; was fehlt, steht in einem Satz mit „Starte den Installer noch einmal.“.</summary>
        void ZeigeEnde(Statuszeile warte, EndeText ende)
        {
            if (warte != null) { inhalt.Controls.Remove(warte); warte.Dispose(); }
            if (zusammenfassungsFeld != null) { inhalt.Controls.Remove(zusammenfassungsFeld); zusammenfassungsFeld.Dispose(); zusammenfassungsFeld = null; }
            beschaeftigt = false; weiter.Enabled = true;
            // das Ende hat noch einmal gemessen (ein Harness kann inzwischen da sein): die Seitenleiste zeigt den neuen Stand
            WegZeichnen();
            // hat der Installer angehalten oder fehlt der Harness, steht nirgends „Fertig“, auch nicht auf dem Knopf
            bool ohne = ende.Kopf == EndeText.KopfHalt || ende.Kopf == EndeText.KopfOhneHarness;
            if (ohne) WeiterText = "Schließen";
            // fehlt etwas, gibt es „Aktualisieren“: der Installer misst alles noch einmal (die Person hat vielleicht gerade etwas erledigt), statt „Starte den Installer noch einmal“ allein
            if (!ende.Alles && ende.Kopf != EndeText.KopfHalt)
            {
                Button neu = new Button { Name = "ende-neu", Text = "Aktualisieren", Left = 560, Top = 2, Width = 140, Height = 36 };
                neu.Click += delegate { if (!beschaeftigt) Gehe(SFertig); };
                inhalt.Controls.Add(neu);
            }
            Gleitfeld feld = new Gleitfeld { Name = "zusammenfassung", Left = 0, Top = 52, Width = 700, Height = 470, BackColor = Stil.Flaeche };
            zusammenfassungsFeld = feld;
            inhalt.Controls.Add(feld);
            int y = 0;
            Func<string, Font, Color, int, Label> zeile = delegate (string text, Font font, Color farbe, int hoehe)
            {
                Label l = new Label { Text = text, Left = 0, Top = y, Width = 680, Height = hoehe, Font = font, ForeColor = farbe, UseMnemonic = false };
                feld.Innen.Controls.Add(l);
                y += hoehe + 4;
                return l;
            };
            Font normal = Stil.Text;
            // der Kopfsatz, dann was fehlt (zuerst der Harness, dann je Werkzeug Grund und nächster Schritt), dann was stimmt oder noch offen ist
            // der Kopfsatz groß, mit Haken (alles da), Kreuz (angehalten oder ohne Harness) oder Hinweis (es fehlt etwas)
            Statuszeile k = new Statuszeile { Text = ende.Kopf, Left = 0, Top = y, Width = 680, Height = Hoehe(ende.Kopf, Stil.Gross, 650, 30), Font = Stil.Gross, ForeColor = Stil.Tinte, Art = ende.Alles ? Stil.Art.Fertig : (ohne ? Stil.Art.Fehler : Stil.Art.Hinweis) };
            feld.Innen.Controls.Add(k);
            y += k.Height + 10;
            k.Name = "ende-kopf";
            foreach (string z in ende.Zeilen) { Label l = zeile("•  " + z, normal, Braun, Hoehe("•  " + z, normal, 680, 24)); l.Name = "ende-zeile"; }
            foreach (string z in ende.Info)
            {
                bool harness = z.StartsWith("Harness:", StringComparison.Ordinal);
                bool gruen = harness || z.StartsWith("Firmenrechner: bereit", StringComparison.Ordinal);
                bool braun = z.StartsWith("Zusatzwerkzeuge:", StringComparison.Ordinal) || z.StartsWith("Google: noch nicht", StringComparison.Ordinal) || z.StartsWith("Git: ", StringComparison.Ordinal);
                Label l = zeile(z, normal, gruen ? Gruen : (braun ? Braun : Grau), Hoehe(z, normal, 680, 24));
                l.Name = harness ? "harness" : "ende-info";
            }
            // der Abschnitt zum Runner (S10): die Überschrift und eine Zeile je gemessenem Schritt; nie ein Befehl
            Font mittel = Stil.TextFett;
            foreach (RunnerEintrag e in ende.RunnerFolge)
            {
                if (e.Art == "kopf") { y += 8; Label l = zeile(e.Text, mittel, Stil.Tinte, Hoehe(e.Text, mittel, 680, 26)); l.Name = "runner-kopf"; }
                else
                {
                    bool schlecht = e.Text.IndexOf("nicht", StringComparison.Ordinal) >= 0 || e.Text.IndexOf("fehlt", StringComparison.Ordinal) >= 0 || e.Text.IndexOf("folgt", StringComparison.Ordinal) >= 0 || e.Text.IndexOf("wird angelegt", StringComparison.Ordinal) >= 0 || e.Text.IndexOf("noch niemand", StringComparison.Ordinal) >= 0;
                    Label l = zeile(e.Text, normal, schlecht ? Braun : Grau, Hoehe(e.Text, normal, 680, 24)); l.Name = "runner-zeile";
                }
            }
            if (ende.Firma && ende.Alles) zeile("Lass diesen Rechner eingeschaltet: Er holt jetzt Aufträge der Organisation ab. In Rootwork steht sein Stand bei Einstellungen › KI › Firmenrechner. Die Verbindung startet nach jeder Anmeldung von selbst.", normal, Grau, 44);
            else if (ende.HarnessOk && !ende.Firma && plan.OhneRootwork) zeile("Starte Claude Code neu und öffne eine Sitzung in diesem Ordner.", normal, Grau, 44);
            else if (ende.HarnessOk && !ende.Firma && plan.Privat) zeile((ende.ClaudeAngemeldet ? "Starte Claude Code neu und öffne eine Sitzung in diesem Ordner. " : "") + "Deine Karten laufen über die Boards auf GitHub; eine Verbindung zu Rootwork gibt es nicht.", normal, Grau, 44);
            else if (ende.HarnessOk && !ende.Firma) zeile((ende.ClaudeAngemeldet ? "Starte Claude Code neu und öffne eine Sitzung in diesem Ordner. " : "") + "In Rootwork zeigt der Abschnitt „Lokale KI und Harness“ unter Einstellungen › Meine Verbindungen den Stand. Die Verbindung startet nach jeder Anmeldung von selbst.", normal, Grau, 44);
            // der Pfad des Protokolls steht nicht noch einmal da: „Protokoll öffnen“ unten öffnet es (und nennt den Pfad, wenn das nicht geht)
            feld.Inhalt(y);
        }

        // ---- Startfrage (issue-166, Plan I1; Owner 27.11.2026: „möchtest du den Harness installieren, aktualisieren oder deinstallieren?“)

        /// <summary>Die erste Seite: drei Karten zur Wahl. Gefunden ist ein Harness: „Aktualisieren“ ist vorgewählt; sonst „Installieren“. „Deinstallieren“ geht nur mit gefundenem Harness (die Karte sagt sonst, warum nicht).</summary>
        void StartSeite()
        {
            // issue-166, Nachtrag 03.12.2026 (Owner: „willst du einen privaten Harness oder einen Firmenharness installieren … ganz zum Anfang“): auf dem Rechner einer Person zuerst die Art des Harness; ein Wechsel sucht neu und baut die Seite neu
            bool artFrage = !plan.IstFirma && !plan.OhneRootwork;
            Ueberschrift(artFrage ? "Welcher Harness, und was soll geschehen?" : "Was soll geschehen?");
            int artOben = 50;
            if (artFrage)
            {
                string[] artTitel = new string[] { "Firmen-Harness", "Privater Harness" };
                string[] artSatz = new string[]
                {
                    "Der Harness deiner Organisation, mit Rootwork verbunden.",
                    "Dein eigener, ohne Rootwork. Er heißt rootwork-harness-…"
                };
                for (int i = 0; i < 2; i++)
                {
                    bool privat = i == 1;
                    Wahlkarte a = new Wahlkarte { Name = privat ? "art-privat" : "art-firma", Titel = artTitel[i], Satz = artSatz[i], Left = i * 358, Top = artOben, Width = 342, Height = 84, Gewaehlt = plan.Privat == privat };
                    a.Angeklickt += delegate
                    {
                        if (plan.Privat == privat) return;
                        plan.Privat = privat;
                        if (!privat) { plan.Ordner = firmaOrdnerPlan; ordner = firmaOrdner; }
                        // die Ordner der anderen Art gelten nicht mehr: suchen und vorwählen wie beim Start
                        startGefunden = Startwahl.HarnessFinden(plan);
                        startWahl = Startwahl.Vorwahl(startGefunden);
                        Gehe(SStart);
                    };
                    inhalt.Controls.Add(a);
                }
                artOben += 94;
            }
            bool gefunden = startGefunden.Length > 0;
            string satz = gefunden ? "Der Installer hat auf diesem Rechner einen " + (plan.Privat ? "privaten " : "") + "Harness gefunden: " + startGefunden : "Der Installer hat auf diesem Rechner keinen " + (plan.Privat ? "privaten " : "") + "Harness gefunden.";
            Statuszeile s = Absatz(satz, artOben, Stil.HoeheVon(satz, Stil.Text, 700) + 6);
            s.Name = "start-satz";
            s.ForeColor = Stil.Nebel;
            int oben = s.Bottom + (artFrage ? 8 : 16);
            string[] titel = new string[] { "Installieren", "Aktualisieren", "Reparieren", "Deinstallieren" };
            bool reparierbar = Startwahl.Reparierbar(startGefunden);
            string[] saetze = new string[]
            {
                "Der Installer richtet " + DeinenRechner + " ein und lädt den Harness in einen Ordner deiner Wahl.",
                gefunden && Ablauf.HatAltenHarness(startGefunden) ? "Dort liegt der alte Harness. Der Installer ersetzt ihn durch den neuen; deine Projekte und Anmeldungen bleiben, alles andere wird gesichert."
                    : gefunden && Ablauf.HatHarnessDatei(startGefunden) && !Ablauf.HarnessEingerichtet(startGefunden) ? "Der Harness auf diesem Rechner ist noch nicht fertig eingerichtet. Mit „Installieren“ bringt der Installer es zu Ende."
                    : gefunden ? "Der Harness liegt schon auf diesem Rechner. Der Installer bringt ihn auf den neuesten Stand." : "Du wählst gleich den Ordner, in dem der Harness liegt. Der Installer bringt ihn auf den neuesten Stand.",
                reparierbar ? "Die Dateien des Harness kommen auf den ausgelieferten Stand. Projekte, Anmeldungen und Einstellungen bleiben." : "Hier liegt kein Harness, den der Installer reparieren kann.",
                gefunden ? "Der Installer entfernt den Harness von diesem Rechner. Vorher zeigt er dir, was verschwindet, und du wählst, was bleibt." : "Auf diesem Rechner ist kein Harness gefunden. Es gibt nichts zu entfernen."
            };
            Startweg[] wege = new Startweg[] { Startweg.Installieren, Startweg.Aktualisieren, Startweg.Reparieren, Startweg.Deinstallieren };
            List<Wahlkarte> karten = new List<Wahlkarte>();
            // vier Karten: mit der Frage nach der Art oben stehen sie enger
            int hoehe = artFrage ? 72 : 84, schritt = artFrage ? 78 : 94;
            for (int i = 0; i < 4; i++)
            {
                Startweg wahl = wege[i];
                Wahlkarte k = new Wahlkarte { Name = "start-" + titel[i].ToLowerInvariant(), Titel = titel[i], Satz = saetze[i], Left = 0, Top = oben + i * schritt, Width = 700, Height = hoehe, Gewaehlt = startWahl == wahl, Waehlbar = wahl == Startweg.Reparieren ? reparierbar : wahl != Startweg.Deinstallieren || gefunden };
                k.Angeklickt += delegate
                {
                    startWahl = wahl;
                    foreach (Wahlkarte x in karten) x.Gewaehlt = x.Titel == wahl.ToString();
                };
                karten.Add(k);
                inhalt.Controls.Add(k);
            }
            WeiterText = "Weiter";
        }

        /// <summary>Übernimmt die Wahl der Startseite für die Seiten danach: „Deinstallieren“ stellt die Seiten auf das Deinstallieren um; „Aktualisieren“ nimmt den gefundenen Ordner als Ordner der Installation (die Seite „Ordner“ zeigt ihn); „Installieren“ bleibt, wie es war.</summary>
        void StartUebernehmen()
        {
            deinstallieren = startWahl == Startweg.Deinstallieren && startGefunden.Length > 0;
            if (deinstallieren) { DeinVorbereiten(); return; }
            ablauf.Reparieren = startWahl == Startweg.Reparieren && Startwahl.Reparierbar(startGefunden);
            if (ablauf.Reparieren) { plan.Ordner = startGefunden; ordner = startGefunden; }
            ablauf.AlsAktivMerken();
            if (startWahl == Startweg.Aktualisieren && startGefunden.Length > 0 && (!ablauf.Gekoppelt || plan.OhneVerbindung)) { plan.Ordner = startGefunden; ordner = startGefunden; }
            // ein neuer privater Harness: der Vorschlag rootwork-harness-<Name des Windows-Kontos> neben dem Ordner aus Rootwork (die Seite „Ordner“ zeigt ihn, der Name behält immer das Präfix)
            else if (plan.Privat && startWahl == Startweg.Installieren) { ordner = Ablauf.PrivatVorschlag(plan); plan.Ordner = ordner; }
        }

        void StartWeiter()
        {
            StartUebernehmen();
            Vor(Folge[0]);
        }

        // ---- Deinstallieren (issue-166, Plan I5)

        /// <summary>Stellt das Deinstallieren auf den gefundenen Harness ein: ein eigener Ablauf für diesen Ordner (die Angaben der Installation bleiben unberührt), Anmeldungen und Protokoll gehören dem Harness-Ordner, es wird noch nichts geändert.</summary>
        void DeinVorbereiten()
        {
            Nutzlast kopie = plan.Kopie();
            kopie.Ordner = startGefunden;
            deinAblauf = new Ablauf(kopie);
            // im Bildmodus gelten die Ersatzwerte des Prüfmodus (Registry-Zweig, Liste der Prozesse): die Fotos entfernen nichts auf diesem Rechner
            if (Bildmodus) deinAblauf.ProbeEinschalten();
            deinAblauf.OrdnerFestlegen();
            dein = new Deinstallation(deinAblauf, startGefunden, Bildmodus);
            deinLoeschProjekte.Clear(); deinWerkzeugIds.Clear();
            deinSchritte = null; deinErgebnis = null; deinBegonnen = false;
            deinProjekte = new List<ProjektZeile>(); deinWerkzeuge = new List<WerkzeugZeile>();
        }

        Werkzeugliste deinProjektListe;
        Werkzeugliste deinWerkzeugListe;

        /// <summary>Die Seite „Das wird entfernt“: oben, was verschwindet (der Harness, die Verbindung, Autostart und geplante Aufgaben), dann was in jedem Fall liegen bleibt und wo, darunter die eigenen Projekte mit dem Stand ihrer Sicherung. Projekte bleiben, wenn die Person sie nicht ausdrücklich anhakt.</summary>
        void DeinWasSeite()
        {
            Ueberschrift("Das wird entfernt");
            deinProjektListe = null;
            int y = 46;
            Absatz("Der Installer entfernt von diesem Rechner:", y, 24).ForeColor = Stil.Tinte;
            y += 28;
            foreach (string z in dein.WasVerschwindet())
            {
                int h = Stil.HoeheVon(z, Stil.Text, 680) + 4;
                Statuszeile l = new Statuszeile { Name = "dein-entfernt", Text = "•  " + z, Left = 12, Top = y, Width = 688, Height = h, ForeColor = Stil.Nebel };
                inhalt.Controls.Add(l);
                y += h + 4;
            }
            List<string> bleibt = dein.WasBleibt();
            if (bleibt.Count > 0)
            {
                Absatz("Das bleibt in diesem Ordner liegen:", y + 4, 24).ForeColor = Stil.Tinte;
                y += 32;
            }
            foreach (string z in bleibt)
            {
                int h = Stil.HoeheVon(z, Stil.Text, 680) + 4;
                inhalt.Controls.Add(new Statuszeile { Name = "dein-bleibt", Text = "•  " + z, Left = 12, Top = y, Width = 688, Height = h, ForeColor = Stil.Nebel });
                y += h + 4;
            }
            y += 10;
            inhalt.Controls.Add(new Label { Name = "dein-projekte-kopf", Text = "Deine eigenen Projekte", Left = 0, Top = y, Width = 700, Height = 24, Font = Stil.TextFett, ForeColor = Stil.Tinte, UseMnemonic = false });
            y += 26;
            string satz = "Sie bleiben auf diesem Rechner, solange du sie nicht anhakst. Angehakte Projekte werden gelöscht; das lässt sich nicht rückgängig machen. Andere Dateien und Ordner in user-projects bleiben immer.";
            int sh = Stil.HoeheVon(satz, Stil.Text, 700) + 4;
            Absatz(satz, y, sh).ForeColor = Stil.Nebel;
            y += sh + 8;
            Statuszeile hinweis = Absatz("Einen Moment, der Installer sieht nach, was in deinen Projekten gesichert ist …", y, 24);
            hinweis.Name = "dein-projekte-hinweis";
            hinweis.Laeuft = true;
            int listeOben = y;
            weiter.Enabled = false; beschaeftigt = true;
            int meine = seitenZaehler;
            Thread t = new Thread(delegate ()
            {
                List<ProjektZeile> projekte = dein.Projekte();
                Ui((MethodInvoker)delegate
                {
                    beschaeftigt = false;
                    if (meine != seitenZaehler) return;
                    deinProjekte = projekte;
                    hinweis.Laeuft = false;
                    weiter.Enabled = true;
                    if (projekte.Count == 0) { hinweis.Text = "Es gibt keine eigenen Projekte in diesem Harness."; return; }
                    inhalt.Controls.Remove(hinweis); hinweis.Dispose();
                    Werkzeugliste liste = new Werkzeugliste { Name = "dein-projekte", Left = 0, Top = listeOben, Width = 700, Height = Math.Max(120, 524 - listeOben), Leer = "Es gibt keine eigenen Projekte in diesem Harness." };
                    List<Werkzeugeintrag> eintraege = new List<Werkzeugeintrag>();
                    foreach (ProjektZeile p in projekte)
                        eintraege.Add(new Werkzeugeintrag { Id = p.Name, Name = p.Name, Bereich = p.Ungesichert ? "nicht gesichert" : "gesichert", Satz = p.Satz, Waehlbar = true, Angehakt = deinLoeschProjekte.Contains(p.Name), SatzFarbe = p.Ungesichert ? Stil.Warnung : Stil.Nebel });
                    liste.Setze(eintraege);
                    deinProjektListe = liste;
                    inhalt.Controls.Add(liste);
                });
            });
            t.IsBackground = true; t.Start();
        }

        Werkzeugliste zugangListe;
        readonly List<string> zugangEntfernen = new List<string>();

        /// <summary>Die Seite „Was schon im Harness liegt“ (C23; Owner 03.12.2026: „wenn da zusätzlich der firmen git und supabase und vercel und alles drinne lag auch und claude dann wurde das nicht angezeigt“;
        /// „c inkludiert a richtig? dann c.“): je Konto die Anmeldungen im Harness-Ordner, danach die Zugänge einzelner Projekte. Was dieser Lauf selbst einrichtet, steht mit „bleibt“ da;
        /// alles andere hat einen Haken zum Entfernen. Nichts ist vorgewählt, was die Person nicht anhakt, bleibt.</summary>
        void ZugaengeSeite()
        {
            Ueberschrift("Was schon im Harness liegt");
            zugangListe = null;
            string satz = "Diese Zugänge liegen schon im Ordner dieses Harness. Hake an, was der Installer entfernen soll; es ist nichts vorgewählt, und was du nicht anhakst, bleibt. Entfernt wird nur die Anmeldung im Harness, das Konto selbst bleibt bestehen.";
            int sh = Stil.HoeheVon(satz, Stil.Text, 700) + 4;
            Absatz(satz, 46, sh).ForeColor = Stil.Nebel;
            int oben = 46 + sh + 14;
            if (!ablauf.Harness.Belegt) { Absatz("Der Harness fehlt noch, darum liegt hier nichts.", oben, 24).Name = "zugaenge-hinweis"; ablauf.ZugaengeGefragt = false; return; }
            Statuszeile hinweis = Absatz("Einen Moment, der Installer sieht nach, was im Harness liegt …", oben, 24);
            hinweis.Name = "zugaenge-hinweis";
            hinweis.Laeuft = true;
            weiter.Enabled = false; beschaeftigt = true;
            int meine = seitenZaehler;
            Thread t = new Thread(delegate ()
            {
                List<Zugang> liste = ablauf.ZugaengeLesen();
                Ui((MethodInvoker)delegate
                {
                    beschaeftigt = false;
                    if (meine != seitenZaehler) return;
                    ablauf.Zugaenge = liste;
                    ablauf.ZugaengeGefragt = true;
                    hinweis.Laeuft = false;
                    weiter.Enabled = true;
                    // ließ sich der Stand der Konten nicht lesen, steht der Satz über der Liste (die Zugänge einzelner Projekte stehen trotzdem da)
                    int listeOben = oben;
                    if (ablauf.ZugaengeFehler.Length > 0)
                    {
                        int fh = Stil.HoeheVon(ablauf.ZugaengeFehler, Stil.Text, 700) + 4;
                        hinweis.Text = ablauf.ZugaengeFehler; hinweis.ForeColor = Stil.Warnung; hinweis.Height = fh;
                        if (liste.Count == 0) return;
                        listeOben = oben + fh + 10;
                    }
                    else
                    {
                        if (liste.Count == 0) { hinweis.Text = "Im Harness liegen noch keine Zugänge."; return; }
                        inhalt.Controls.Remove(hinweis); hinweis.Dispose();
                    }
                    Werkzeugliste l = new Werkzeugliste { Name = "zugaenge", Left = 0, Top = listeOben, Width = 700, Height = Math.Max(120, 524 - listeOben), Leer = "Im Harness liegen noch keine Zugänge." };
                    List<Werkzeugeintrag> eintraege = new List<Werkzeugeintrag>();
                    string bereich = null;
                    foreach (Zugang z in liste)
                    {
                        if (z.Bereich != bereich)
                        {
                            bereich = z.Bereich;
                            eintraege.Add(new Werkzeugeintrag { IstRubrik = true, Name = z.Konto.Length > 0 ? z.Bereich : "Zugänge einzelner Projekte" });
                        }
                        eintraege.Add(new Werkzeugeintrag { Id = z.Id, Name = z.Name, Bereich = z.Waehlbar ? "" : "bleibt", Satz = z.Satz, Waehlbar = z.Waehlbar, Angehakt = z.Waehlbar && zugangEntfernen.Contains(z.Id), Zeichen = z.Waehlbar ? Stil.Art.Keine : Stil.Art.Fertig });
                    }
                    l.Setze(eintraege);
                    zugangListe = l;
                    inhalt.Controls.Add(l);
                });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>„Weiter“ auf der Seite „Was schon im Harness liegt“: ohne Haken geht es einfach weiter; mit Haken fragt der Installer einmal nach (das Entfernen lässt sich nicht rückgängig machen)
        /// und entfernt dann nur die Kopie im Harness-Ordner, nie etwas bei Google, GitHub oder in Rootwork.</summary>
        void ZugaengeWeiter()
        {
            List<string> ids = Angehakte(zugangListe);
            zugangEntfernen.Clear(); zugangEntfernen.AddRange(ids);
            if (ids.Count == 0) { Vor(Naechste(seite)); return; }
            List<string> namen = new List<string>();
            foreach (Zugang z in ablauf.Zugaenge) if (ids.Contains(z.Id)) namen.Add(z.Konto.Length > 0 ? z.Name + " (" + z.Bereich + ")" : "Projekt " + z.Name);
            string text = "Der Installer entfernt aus diesem Harness: " + string.Join(", ", namen.ToArray()) + ". Die Konten selbst bleiben bestehen, auch bei Google, bei GitHub und in Rootwork; meldest du dich später wieder an, liegt der Zugang wieder im Harness. Das Entfernen lässt sich nicht rückgängig machen.";
            if (!Rueckfrage.Frage(this, "Diese Zugänge entfernen?", text, "Entfernen", "Zurück")) return;
            beschaeftigt = true; weiter.Enabled = false;
            int meine = seitenZaehler;
            int naechste = Naechste(seite);
            Thread t = new Thread(delegate ()
            {
                ablauf.ZugaengeEntfernen(ids);
                Ui((MethodInvoker)delegate
                {
                    beschaeftigt = false;
                    weiter.Enabled = true;
                    if (meine != seitenZaehler) return;
                    zugangEntfernen.Clear();
                    Vor(naechste);
                });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>Die angehakten Zeilen einer Liste (nach Kennung).</summary>
        static List<string> Angehakte(Werkzeugliste liste)
        {
            List<string> r = new List<string>();
            if (liste != null) foreach (Werkzeugeintrag e in liste.Eintraege) if (!e.IstRubrik && e.Waehlbar && e.Angehakt) r.Add(e.Id);
            return r;
        }

        /// <summary>Die Checkliste der Werkzeuge (Owner 27.11.2026: „schön Checkliste, ob er die Tools vom PC auch gleich mit deinstallieren soll“): nichts ist vorangehakt; an jeder Zeile steht, ob der Installer das Werkzeug selbst installiert hat, ob es schon da war oder ob er es nicht weiß.</summary>
        void DeinWerkzeugeSeite()
        {
            Ueberschrift("Werkzeuge mit entfernen?");
            string satz = "Wähle, welche Werkzeuge der Installer mit von diesem Rechner nimmt. Es ist nichts vorgewählt; was du nicht wählst, bleibt.";
            int sh = Stil.HoeheVon(satz, Stil.Text, 700) + 4;
            Absatz(satz, 46, sh).ForeColor = Stil.Nebel;
            deinWerkzeuge = dein.Werkzeuge();
            Werkzeugliste liste = new Werkzeugliste { Name = "dein-werkzeuge", Left = 0, Top = 46 + sh + 14, Width = 700, Height = 524 - (46 + sh + 14), Leer = "Es gibt keine Werkzeuge, die der Installer entfernen kann." };
            List<Werkzeugeintrag> eintraege = new List<Werkzeugeintrag>();
            foreach (WerkzeugZeile z in deinWerkzeuge)
                eintraege.Add(new Werkzeugeintrag { Id = z.Id, Name = z.Name + (z.Version.Length > 0 ? " " + z.Version : ""), Bereich = z.HerkunftWort, Satz = z.Satz, Waehlbar = z.Waehlbar, Angehakt = z.Waehlbar && deinWerkzeugIds.Contains(z.Id), Zeichen = z.Waehlbar ? Stil.Art.Keine : Stil.Art.Uebersprungen });
            liste.Setze(eintraege);
            deinWerkzeugListe = liste;
            inhalt.Controls.Add(liste);
        }

        /// <summary>Der Weg durch die Seiten des Deinstallierens: „Weiter“ merkt die Wahl der Seite und geht zur nächsten; „Deinstallieren“ fragt vorher einmal nach, weil das Löschen sich nicht rückgängig machen lässt.</summary>
        void DeinWeiter()
        {
            if (seite == SDeinFertig) { Close(); return; }
            if (seite == SDeinWas)
            {
                if (deinProjektListe != null) { deinLoeschProjekte.Clear(); deinLoeschProjekte.AddRange(Angehakte(deinProjektListe)); }
                Vor(SDeinWerkzeuge);
                return;
            }
            if (seite == SDeinWerkzeuge)
            {
                deinWerkzeugIds.Clear(); deinWerkzeugIds.AddRange(Angehakte(deinWerkzeugListe));
                List<string> namen = new List<string>();
                foreach (WerkzeugZeile z in deinWerkzeuge) if (deinWerkzeugIds.Contains(z.Id)) namen.Add(z.Name);
                string text = "Der Harness im Ordner " + dein.Ordner + " wird gelöscht. Deine Anmeldungen und Schlüssel bleiben dort liegen." + (namen.Count > 0 ? " Mit entfernt wird: " + string.Join(", ", namen.ToArray()) + "." : "") + (deinLoeschProjekte.Count > 0 ? " Gelöscht werden auch deine Projekte " + string.Join(", ", deinLoeschProjekte.ToArray()) + "." : " Deine Projekte bleiben.") + " Das lässt sich nicht rückgängig machen.";
                if (!Rueckfrage.Frage(this, "Jetzt deinstallieren?", text, "Deinstallieren", "Zurück")) return;
                deinSchritte = null;
                Vor(SDeinLauf);
                return;
            }
            // SDeinLauf: nach einem Fehler „Noch einmal“ (nur die Schritte, die nicht fertig sind), sonst zur Zusammenfassung
            if (fehler && aktuelleAnzeige != null) { WeiterText = "Weiter"; DeinSchritteLaufen(aktuelleAnzeige); return; }
            Vor(SDeinFertig);
        }

        void DeinLauf()
        {
            SchrittAnzeige a = Schrittseite("Der Harness wird entfernt", "Das kann einige Minuten dauern. Lass dieses Fenster offen.", false);
            aktuelleAnzeige = a;
            if (deinSchritte == null) deinSchritte = dein.Schritte(new List<string>(deinWerkzeugIds), new List<string>(deinLoeschProjekte));
            // die Fotos entfernen nichts: nur mit RW_INSTALLER_DEINSTALLIEREN=ja (ein Wegwerf-Ordner im Temp-Ordner) läuft es wirklich
            if (Bildmodus && Environment.GetEnvironmentVariable("RW_INSTALLER_DEINSTALLIEREN") != "ja")
            {
                Zeige(a, deinSchritte);
                weiter.Enabled = false;
                return;
            }
            DeinSchritteLaufen(a);
        }

        void DeinSchritteLaufen(SchrittAnzeige a)
        {
            List<Schritt> schritte = deinSchritte;
            deinBegonnen = true;
            ZurueckAktualisieren();
            fehler = false;
            a.Satz.Art = Stil.Art.Keine;
            beschaeftigt = true; weiter.Enabled = false; abbrechen.Enabled = true;
            Zeige(a, schritte);
            Thread t = new Thread(delegate ()
            {
                bool ok = true;
                foreach (Schritt s in schritte)
                {
                    if (s.Zustand == SchrittZustand.Fertig || s.Zustand == SchrittZustand.Hinweis) continue;
                    bool geschafft = dein.Fuehre(s, delegate { Ui((MethodInvoker)delegate { Zeige(a, schritte); WegZeichnen(); }); });
                    if (!geschafft) { ok = false; break; }
                }
                Ui((MethodInvoker)delegate
                {
                    Zeige(a, schritte);
                    beschaeftigt = false; abbrechen.Enabled = true;
                    Beendet(a);
                    fehler = !ok;
                    WegZeichnen();
                    if (ok) { a.Satz.Text = "✓ Der Installer hat den Harness entfernt."; weiter.Enabled = true; }
                    else
                    {
                        Schritt f = schritte.Find(x => x.Zustand == SchrittZustand.Fehler);
                        a.Satz.Text = "✗ " + (f != null ? f.Meldung : "Das hat nicht geklappt.");
                        WeiterText = "Noch einmal"; weiter.Enabled = true;
                    }
                });
            });
            t.IsBackground = true; t.Start();
        }

        /// <summary>Die Zusammenfassung des Deinstallierens: der Kopfsatz, was nicht geklappt hat (mit dem nächsten Schritt), was entfernt ist und was geblieben ist, und der Satz zu Rootwork. Nie ein Befehl.</summary>
        void DeinFertig()
        {
            Ueberschrift("Zusammenfassung");
            if (deinErgebnis == null && deinSchritte != null) deinErgebnis = dein.Ergebnis(deinSchritte);
            if (deinErgebnis == null) { Absatz("Hier läuft nichts.", 50, 30); return; }
            DeinErgebnis ende = deinErgebnis;
            weiter.Enabled = true;
            WegZeichnen();
            Gleitfeld feld = new Gleitfeld { Name = "zusammenfassung", Left = 0, Top = 52, Width = 700, Height = 470, BackColor = Stil.Flaeche };
            inhalt.Controls.Add(feld);
            int y = 0;
            Func<string, Font, Color, int, Label> zeile = delegate (string text, Font font, Color farbe, int hoehe)
            {
                Label l = new Label { Text = text, Left = 0, Top = y, Width = 680, Height = hoehe, Font = font, ForeColor = farbe, UseMnemonic = false };
                feld.Innen.Controls.Add(l);
                y += hoehe + 4;
                return l;
            };
            Statuszeile k = new Statuszeile { Name = "ende-kopf", Text = ende.Kopf, Left = 0, Top = y, Width = 680, Height = Hoehe(ende.Kopf, Stil.Gross, 650, 30), Font = Stil.Gross, ForeColor = Stil.Tinte, Art = ende.Alles ? Stil.Art.Fertig : Stil.Art.Hinweis };
            feld.Innen.Controls.Add(k);
            y += k.Height + 10;
            foreach (string z in ende.Zeilen) { Label l = zeile("•  " + z, Stil.Text, Braun, Hoehe("•  " + z, Stil.Text, 680, 24)); l.Name = "ende-zeile"; }
            foreach (string z in ende.Info) { Label l = zeile(z, Stil.Text, z.StartsWith("Entfernt:", StringComparison.Ordinal) ? Gruen : Grau, Hoehe(z, Stil.Text, 680, 24)); l.Name = "ende-info"; }
            feld.Inhalt(y);
        }
    }
}
