// Paket 243: die Nutzlast, die der Browser beim Download hinter die vorgebaute .exe hängt: [JSON (UTF-8)][8 Byte Marke RWANHANG][4 Byte Länge, little endian].
// Sie trägt alles, was der Installer von Rootwork braucht: den einmaligen Kopplungscode, die Adresse und den öffentlichen Schlüssel, die Seite von Rootwork, die Ordner (für dieses System und die Vorgabe der Einstellung), die Adresse der Roadmap
// und die Auswahl der Zusatzwerkzeuge. Zwei Fassungen: v 1 (alter Katalog mit Adressen; ergibt keine Werkzeuge, die Rezepte stecken jetzt in der Werkzeug-Maschine) und v 2 (nur Kennungen mit Vorgabe, Entwurf werkzeuge-ueberarbeitung.md, Abschnitt 10).
// Fassung 2 kennt außerdem das optionale Feld modus („firma“ für einen Firmenrechner; fehlt es oder steht „person“ da, gilt Person; jeder andere Wert ist ein Fehlersatz). Im Modus firma trägt die Datei dieselben Schlüssel wie bei der Person (ordner, auswahl, vorgabeOrdner);
// der Name des Ordners kommt fertig von Rootwork. Eine Datei im Modus firma ohne ordner (der Stand vor der Fassung 4, ohne Harness) ist ein Fehlersatz, kein Start.
// Im Modus firma kann die Datei außerdem den Block runner tragen ({board, projektRepo, konto, grenzenUrl, zweig}, alle fünf Zeichenketten; design/ein-weg-firmenrechner.md, Abschnitt 9, S5 und S6): dann bereitet der Installer den Runner vor. Ohne Block gibt es keinen Runner und der Installer sagt nichts dazu;
// ein Block mit unbekanntem Inhalt (ein anderer Schlüssel, ein anderer Typ, eine falsche Form, ein Zeichen, das nie als Argument übergeben wird) ist ein Fehlersatz, kein Start. Im Modus person wird der Block nicht gelesen.
// Fassung 2 trägt zusätzlich, alle Felder optional (fehlend heißt leer; ein Feld, das der Installer nicht benutzt, nennt das Protokoll: Uebergangen; Vertrag K1 in design/korrekturen-ben-2026-11-16.md): `abteilungen` (Liste {key, name} aller Abteilungen), `person` ({abteilungen: [key], agentKonto}; nur bei der Person)
// und je Eintrag der `auswahl` die Liste `abteilungen` (zu welchen Abteilungen das Werkzeug gehört). Daraus rechnet der Installer die Vorauswahl der Werkzeuge (Klasse Vorauswahl unten).
// Geprüft wird gegen dieselbe feste Form wie im Browser (src/core/ai/connectFile.ts, installerFile.ts); ein schlechter Wert ist ein Fehlersatz, kein Programmstart. Sprachstand C# 5 (der in Windows eingebaute csc.exe).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace RootworkInstaller
{
    /// <summary>Ein Zusatzwerkzeug aus der Auswahl der Leitung: nur die Kennung eines geprüften Rezepts und ob es schon angehakt ist (kein Befehl, keine Adresse).</summary>
    public class AuswahlEintrag
    {
        public string Id = "";
        public bool Vorgabe;
        /// <summary>Die Kennungen der Abteilungen, zu denen das Werkzeug gehört (K1, optional; leer = keine).</summary>
        public List<string> Abteilungen = new List<string>();
        /// <summary>Der Werkzeugbereich, den Rootwork mitgibt (optionales Feld bereich, höchstens 40 Zeichen); leer: der Standard aus Werkzeugbereiche (Werkzeugauswahl.cs).</summary>
        public string Bereich = "";
    }

    /// <summary>issue-166, Plan R1 und I2: ein Rechner der Person, der den Ordner seines Harness gemeldet hat (Feld bekannteOrdner der Nutzlast; Form: docs/packages/issue-166/design/schnittstelle-rootwork.md, Abschnitt 2).</summary>
    public class BekannterOrdner
    {
        public string Rechner = "", Ordner = "";
    }

    /// <summary>Eine Abteilung aus der Liste der Nutzlast (K1): Kennung und Anzeigename.</summary>
    public class AbteilungEintrag
    {
        public string Key = "", Name = "";
    }

    /// <summary>Die Angaben für den Runner (Block runner der Nutzlast im Modus firma): kein Wert ist ein Geheimnis. Jeder Wert ist gegen eine feste Form geprüft und enthält nie ein Zeichen, das beim Aufruf eines Programms Ärger machte (Anführungszeichen, Dollarzeichen, Backtick, Apostroph, Rückstrich, Steuerzeichen).</summary>
    public class RunnerAngaben
    {
        public string Board = "";
        public string ProjektRepo = "";
        public string Konto = "";
        public string GrenzenUrl = "";
        public string Zweig = "";
    }

    public class Nutzlast
    {
        public const string Marke = "RWANHANG";
        /// <summary>Die höchste Fassung der Nutzlast, die dieses Programm liest.</summary>
        public const int HoechsteFassung = 2;
        public const int MaxAuswahl = 24;
        /// <summary>K1: höchstens 12 Abteilungen in der Liste, je Person und je Werkzeug.</summary>
        public const int MaxAbteilungen = 12;
        public const string SatzAlteFirmaDatei = "Diese Datei hat keine Angaben zum Harness der Firma. Lade den Installer bei Einstellungen › KI › Firmenrechner noch einmal.";
        public const string SatzRunnerUnbekannt = "Diese Datei hat Angaben zum Agenten, die dieser Installer nicht kennt. Lade den Installer bei Einstellungen › KI › Firmenrechner noch einmal.";

        public int Fassung = 1;
        /// <summary>Der Modus: „person“ (Vorgabe, auch wenn das Feld fehlt) oder „firma“ (Firmenrechner, Paket 243 E4). Er ist nur die Anzeige und der Ablauf: ein geänderter Modus gibt keine Rechte, den Geltungsbereich des Rechners liefert immer der Server und misst der Installer nach dem Koppeln.</summary>
        public string Modus = ModusPerson;
        public const string ModusPerson = "person";
        public const string ModusFirma = "firma";
        public bool IstFirma { get { return Modus == ModusFirma; } }
        /// <summary>issue-166, Nachtrag 03.12.2026: die Person hat auf der ersten Seite „Privater Harness“ gewählt (nur im Modus person; nie aus der Datei). Ein privater Harness heißt immer rootwork-harness-&lt;Name&gt;, arbeitet ohne Rootwork
        /// (Karten über die Boards auf GitHub) und wird ohne Verbindung installiert (Owner 03.12.2026: „willst du einen privaten Harness oder einen Firmenharness installieren … ganz zum Anfang“;
        /// „die haben immer vorne die bezeichnung (so wie jetzt auch mit rootwork-harness-''name'')“; „funktioniert der hanress ohne rootwork? einfach mit gh board dann erst mal?“).</summary>
        public bool Privat;
        /// <summary>Der Installer liegt im Harness und startet ohne Angaben von Rootwork: kein Kopplungscode, keine Verbindung. Der Ordner heißt, wie er heißt.</summary>
        public bool OhneRootwork;
        /// <summary>Die Aktion, die beim Aufruf genannt war (--weg): aktualisieren, reparieren, neu oder deinstallieren; leer ohne Angabe. Kommt nie aus der Datei.</summary>
        public string Wunschweg = "";
        /// <summary>Arbeitet dieser Lauf ohne Rootwork (ohne Angaben oder als privater Harness)?</summary>
        public bool OhneVerbindung { get { return OhneRootwork || (Privat && !IstFirma); } }
        /// <summary>Die Angaben eines Laufs ohne Rootwork für den Harness in diesem Ordner.</summary>
        public static Nutzlast OhneAngaben(string ordner)
        {
            Nutzlast p = new Nutzlast();
            p.Fassung = HoechsteFassung;
            p.OhneRootwork = true;
            p.Ordner = p.OrdnerRoh = p.VorgabeOrdner = ordner;
            return p;
        }
        public string Code = "";
        public string Url = "";
        public string Key = "";
        public string Seite = "";
        public string Ordner = "";
        /// <summary>Der Ordner genau so, wie ihn Rootwork mitgegeben hat (kann %USERPROFILE% enthalten); die Oberfläche ersetzt Ordner durch die Wahl der Person, OrdnerRoh bleibt.</summary>
        public string OrdnerRoh = "";
        /// <summary>Der Ordner, den Rootwork vorgibt (Einstellung Harness); Ordner kann die Person im Installer ändern, VorgabeOrdner bleibt.</summary>
        public string VorgabeOrdner = "";
        /// <summary>Das Repo mit dem Harness als Plugin für Claude; die Nutzlast kann ein anderes nennen (pluginRepo).</summary>
        public string PluginRepo = "world-eden-era/rootwork-harness-mod";
        /// <summary>Die Adresse der Roadmap (roadmap, optional): der Installer trägt sie im Harness ein.</summary>
        public string Roadmap = "";
        /// <summary>Die Namen der Angaben in der Datei, die der Installer nicht benutzt (zum Beispiel setupRepo und firmRepo aus der Zeit des alten Harness): sie stehen im Protokoll, nie werden sie still übergangen.</summary>
        public List<string> Uebergangen = new List<string>();
        static readonly string[] Angaben = new string[] { "v", "modus", "code", "url", "key", "seite", "ordner", "vorgabeOrdner", "gueltigBis", "pluginRepo", "roadmap", "auswahl", "runner", "abteilungen", "person", "bekannteOrdner" };
        /// <summary>Die Zusatzwerkzeuge zur Auswahl. Bei v 1 immer leer.</summary>
        public List<AuswahlEintrag> Auswahl = new List<AuswahlEintrag>();
        /// <summary>Die Angaben für den Runner; null, wenn die Datei keinen Block runner trägt oder der Modus person ist (dann richtet der Installer keinen Runner ein und sagt nichts dazu).</summary>
        public RunnerAngaben Runner;
        /// <summary>K1: alle Abteilungen (Kennung und Name), in der Reihenfolge der Nutzlast; leer, wenn Rootwork keine mitgibt.</summary>
        public List<AbteilungEintrag> Abteilungen = new List<AbteilungEintrag>();
        /// <summary>K1: die Kennungen der Abteilungen der Person (aus Rootwork). Der Firmenrechner trägt keine Person: dort immer leer.</summary>
        public List<string> PersonAbteilungen = new List<string>();
        /// <summary>issue-166, R1: die Rechner, die den Ordner ihres Harness gemeldet haben (höchstens 8; leer, wenn das Feld fehlt: dann gilt alles wie bisher). Nur ein Vorschlag für die Seite „Ordner“ (Startwahl.FruehererOrdner); Ordner und VorgabeOrdner bleiben, wie sie waren.</summary>
        public List<BekannterOrdner> BekannteOrdner = new List<BekannterOrdner>();
        public const int MaxBekannteOrdner = 8;
        static readonly Regex RechnerForm = new Regex("^[A-Za-z0-9][A-Za-z0-9._ -]{0,62}\\z");
        static readonly Regex BekannterOrdnerForm = new Regex("^[A-Za-z0-9 ._/\\\\:%~-]{1,200}\\z");

        /// <summary>Bis wann der Kopplungscode gilt (UTC), wenn Rootwork es in die Datei schreibt (optionales Feld gueltigBis, ein Zeitpunkt nach ISO 8601, zum Beispiel 2026-11-24T14:30:00Z); sonst HatGueltigBis falsch. Prüfung 24.11.2026, Abschnitt 3.0: der Code gilt in Rootwork 60 Minuten, die Datei kann Stunden später gestartet werden.</summary>
        public DateTime GueltigBis = DateTime.MinValue;
        public bool HatGueltigBis;
        public const string SatzCodeAbgelaufen = "Der Code dieses Installers ist abgelaufen. Klicke in Rootwork noch einmal auf den Installer und öffne die neue Datei.";
        public const string SatzGueltigBisUnlesbar = "Die Gültigkeit des Codes in dieser Datei ist nicht lesbar. Lade den Installer in Rootwork noch einmal.";

        /// <summary>Ist der Code abgelaufen? Ohne Angabe in der Datei nie (dann entscheidet erst Rootwork bei der Kopplung).</summary>
        public bool Abgelaufen(DateTime jetztUtc) { return HatGueltigBis && jetztUtc >= GueltigBis; }

        /// <summary>Wie viele Minuten der Code noch gilt (aufgerundet, nie unter 0); nur sinnvoll mit HatGueltigBis.</summary>
        public int MinutenBis(DateTime jetztUtc) { return HatGueltigBis ? Math.Max(0, (int)Math.Ceiling((GueltigBis - jetztUtc).TotalMinutes)) : 0; }

        /// <summary>K1: der Name des erwarteten Agentenkontos bei GitHub (nur bei der Person, sonst leer); er steht nur im Fehlerfall in einem Satz, nie als Zwang.</summary>
        public string AgentKonto = "";
        /// <summary>Das eigene GitHub-Konto der Person laut Rootwork (person.githubKonto; nur bei der Person, sonst leer): die Seite „Anmeldungen“ nennt es.</summary>
        public string EigenesKonto = "";
        /// <summary>Die Adresse der Person in Rootwork (person.adresse; nur bei der Person, sonst leer): die Seite „Anmeldungen“ nennt sie für die Anmeldung bei Claude.</summary>
        public string Adresse = "";
        /// <summary>Der Name der Person laut Rootwork (person.name, optional; heute trägt Rootwork keinen): die Git-Identität (issue-166, I7); leer: der Installer fragt einmal.</summary>
        public string Name = "";

        /// <summary>Eine flache Kopie (issue-166, Startfrage): das Deinstallieren arbeitet mit einem eigenen Ablauf für den gefundenen Harness-Ordner und ändert dabei nie die Angaben, mit denen die Person „Installieren“ oder „Aktualisieren“ wählt.</summary>
        public Nutzlast Kopie() { return (Nutzlast)MemberwiseClone(); }

        static readonly Regex AdresseForm = new Regex("^[^@\\s\"'<>]{1,64}@[A-Za-z0-9.-]{1,190}\\.[A-Za-z]{2,24}\\z");
        static readonly Regex BoardForm = new Regex("^[a-z][a-z0-9-]{0,39}\\z");
        static readonly Regex ZweigForm = new Regex("^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}\\z");
        static readonly Regex CodeForm = new Regex("^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}\\z");
        static readonly Regex KeyForm = new Regex("^[A-Za-z0-9_.-]{20,}\\z");
        static readonly Regex Verboten = new Regex("[%!^&\"' ]");
        static readonly Regex IdForm = new Regex("^[a-z0-9-]{1,40}\\z");
        static readonly Regex KontoForm = new Regex("^[A-Za-z0-9-]{1,39}\\z");
        static readonly Regex RepoForm = new Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,99}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\\z");

        /// <summary>Liest die Nutzlast hinter einer .exe; null, wenn keine angehängt ist.</summary>
        public static string LiesText(string exePfad)
        {
            byte[] b = File.ReadAllBytes(exePfad);
            int n = b.Length;
            if (n < 12) return null;
            if (Encoding.ASCII.GetString(b, n - 12, 8) != Marke) return null;
            int len = BitConverter.ToInt32(b, n - 4);
            if (len < 2 || len > 1024 * 1024 || n - 12 - len < 0) return null;
            return Encoding.UTF8.GetString(b, n - 12 - len, len);
        }

        public static Nutzlast Parse(string json)
        {
            object roh;
            try { roh = new JavaScriptSerializer().DeserializeObject(json); }
            catch (Exception) { throw new FormatException("Die Angaben von Rootwork sind nicht lesbar."); }
            Dictionary<string, object> d = roh as Dictionary<string, object>;
            if (d == null) throw new FormatException("Die Angaben von Rootwork sind nicht lesbar.");
            Nutzlast p = new Nutzlast();
            p.Fassung = LiesFassung(d);
            if (p.Fassung < 1 || p.Fassung > HoechsteFassung) throw new FormatException("Diese Datei hat eine Fassung der Angaben (" + p.Fassung + "), die dieser Installer nicht kennt. Lade den Installer in Rootwork noch einmal.");
            // der Modus gehört zur Fassung 2; ein anderer Wert als person oder firma ist ein Fehlersatz, kein Start (der Wert selbst steht nicht im Satz: er kommt aus einer Datei)
            if (p.Fassung >= 2)
            {
                string modus = Text(d, "modus");
                if (modus.Length == 0 || modus == ModusPerson) p.Modus = ModusPerson;
                else if (modus == ModusFirma) p.Modus = ModusFirma;
                else throw new FormatException("Diese Datei hat einen Modus, den dieser Installer nicht kennt. Lade den Installer in Rootwork noch einmal.");
            }
            p.Code = Text(d, "code").ToUpperInvariant();
            p.Url = Text(d, "url");
            p.Key = Text(d, "key");
            p.Seite = Text(d, "seite").TrimEnd('/');
            if (!CodeForm.IsMatch(p.Code)) throw new FormatException("Der Kopplungscode hat die Form XXXX-XXXX-XXXX. Lade den Installer in Rootwork noch einmal.");
            if (!ErlaubteAdresse(p.Url)) throw new FormatException("Die Adresse muss mit https beginnen oder auf localhost zeigen.");
            if (!KeyForm.IsMatch(p.Key)) throw new FormatException("Der öffentliche Schlüssel hat eine ungültige Form.");
            if (!ErlaubteAdresse(p.Seite) || new Uri(p.Seite).AbsolutePath != "/") throw new FormatException("Die Adresse der Seite von Rootwork hat eine ungültige Form.");
            p.Ordner = Text(d, "ordner");
            // ein Firmenrechner bekommt wie eine Person den Harness: eine Datei ohne Ordner kommt aus der Zeit davor (ein Befehl oder eine Datei, die vor der Auslieferung geladen wurde)
            if (p.IstFirma && p.Ordner.Length == 0) throw new FormatException(SatzAlteFirmaDatei);
            foreach (string name in d.Keys) if (Array.IndexOf(Angaben, name) < 0) p.Uebergangen.Add(Regex.IsMatch(name, "^[A-Za-z0-9_-]{1,40}\\z") ? name : "(ohne lesbaren Namen)");
            p.Roadmap = Text(d, "roadmap");
            if (p.Roadmap.Length > 0 && !ErlaubteAdresse(p.Roadmap)) throw new FormatException("Die Adresse der Roadmap hat eine ungültige Form.");
            if (Text(d, "pluginRepo").Length > 0) p.PluginRepo = Text(d, "pluginRepo");
            if (!RepoForm.IsMatch(p.PluginRepo)) throw new FormatException("Das Repo des Plugins hat eine ungültige Form (Besitzer/Name).");
            if (!OrdnerForm(p.Ordner)) throw new FormatException("Die Ordnervorgabe ist ungültig.");
            p.VorgabeOrdner = p.Ordner;
            p.OrdnerRoh = p.Ordner;
            if (p.Fassung >= 2)
            {
                // v 2: der Ordner für dieses System und, getrennt davon, der Ordner laut Einstellung
                string vorgabe = Text(d, "vorgabeOrdner");
                if (vorgabe.Length > 0)
                {
                    if (!OrdnerForm(vorgabe)) throw new FormatException("Die Ordnervorgabe ist ungültig.");
                    p.VorgabeOrdner = vorgabe;
                }
                string gueltig = Text(d, "gueltigBis");
                if (gueltig.Length > 0)
                {
                    DateTime bis;
                    if (!DateTime.TryParse(gueltig, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out bis)) throw new FormatException(SatzGueltigBisUnlesbar);
                    p.GueltigBis = bis; p.HatGueltigBis = true;
                }
                LiesAuswahl(d, p);
                if (p.IstFirma) LiesRunner(d, p);
                LiesAbteilungen(d, p);
                LiesBekannteOrdner(d, p);
            }
            // v 1 trägt noch einen Katalog mit Adressen und Befehlen: er wird nicht mehr gelesen (die Rezepte stecken in der Werkzeug-Maschine), die Auswahl der Zusatzwerkzeuge bleibt leer
            return p;
        }

        static int LiesFassung(Dictionary<string, object> d)
        {
            object v;
            if (!d.TryGetValue("v", out v) || v == null) return 1;
            try { return Convert.ToInt32(v); }
            catch (Exception) { throw new FormatException("Die Fassung der Angaben von Rootwork ist nicht lesbar."); }
        }

        static bool OrdnerForm(string ordner)
        {
            return ordner.Length > 0 && ordner.Length <= 240 && ordner.IndexOf("..", StringComparison.Ordinal) < 0;
        }

        static void LiesAuswahl(Dictionary<string, object> d, Nutzlast p)
        {
            object liste;
            if (!d.TryGetValue("auswahl", out liste) || !(liste is IEnumerable) || liste is string) return;
            foreach (object o in (IEnumerable)liste)
            {
                Dictionary<string, object> e = o as Dictionary<string, object>;
                if (e == null) continue;
                string id = Text(e, "id");
                // nur eine Kennung von der festen Form wird je an die Maschine gegeben; alles andere fällt weg
                if (!IdForm.IsMatch(id) || p.Auswahl.Exists(x => x.Id == id)) continue;
                if (p.Auswahl.Count >= MaxAuswahl) break;
                object v;
                object abt;
                // der Werkzeugbereich ist nur Anzeige (Filter der Seite Werkzeuge): ein Text ohne Steuerzeichen, höchstens 40 Zeichen, sonst leer
                string bereich = Regex.Replace(Text(e, "bereich"), "[\\x00-\\x1f\\x7f-\\x9f]", " ").Trim();
                if (bereich.Length > 40) bereich = "";
                p.Auswahl.Add(new AuswahlEintrag { Id = id, Vorgabe = e.TryGetValue("vorgabe", out v) && v is bool && (bool)v, Abteilungen = e.TryGetValue("abteilungen", out abt) ? Kennungen(abt) : new List<string>(), Bereich = bereich });
            }
        }

        static readonly string[] RunnerSchluessel = new string[] { "board", "projektRepo", "konto", "grenzenUrl", "zweig" };

        /// <summary>Ein Wert, der als Argument an ein Programm geht: kein Anführungszeichen, Dollarzeichen, Backtick, Apostroph, Rückstrich und kein Steuerzeichen.</summary>
        public static bool SicherFuerArgument(string s)
        {
            if (s == null) return false;
            foreach (char c in s) if (c == '"' || c == '$' || c == '`' || c == '\'' || c == '\\' || c < ' ' || c == '\u007f') return false;
            return true;
        }

        /// <summary>Liest den Block runner (nur im Modus firma): fehlt er oder ist er null, gibt es keinen Runner; sonst müssen genau die fünf Schlüssel da sein, alle als Zeichenkette in der festen Form (S5, S6), sonst ein Fehlersatz.</summary>
        static void LiesRunner(Dictionary<string, object> d, Nutzlast p)
        {
            object roh;
            if (!d.TryGetValue("runner", out roh) || roh == null) return;
            Dictionary<string, object> r = roh as Dictionary<string, object>;
            if (r == null || r.Count != RunnerSchluessel.Length) throw new FormatException(SatzRunnerUnbekannt);
            foreach (string k in RunnerSchluessel) if (!r.ContainsKey(k) || !(r[k] is string)) throw new FormatException(SatzRunnerUnbekannt);
            RunnerAngaben a = new RunnerAngaben();
            a.Board = (string)r["board"];
            a.ProjektRepo = (string)r["projektRepo"];
            a.Konto = (string)r["konto"];
            a.GrenzenUrl = (string)r["grenzenUrl"];
            a.Zweig = (string)r["zweig"];
            // die Form je Wert; das Konto darf Leerzeichen und Umlaute tragen, aber keines am Rand
            bool gut = BoardForm.IsMatch(a.Board) && RepoForm.IsMatch(a.ProjektRepo) && ZweigForm.IsMatch(a.Zweig)
                && a.Konto.Length >= 1 && a.Konto.Length <= 120 && a.Konto == a.Konto.Trim()
                && a.GrenzenUrl.Length <= 300 && ErlaubteAdresse(a.GrenzenUrl);
            foreach (string s in new string[] { a.Board, a.ProjektRepo, a.Konto, a.GrenzenUrl, a.Zweig }) if (!SicherFuerArgument(s)) gut = false;
            if (!gut) throw new FormatException(SatzRunnerUnbekannt);
            p.Runner = a;
        }

        /// <summary>Eine Liste von Kennungen (feste Form, ohne Doppelte, höchstens 12); alles, was nicht passt, fällt weg.</summary>
        static List<string> Kennungen(object liste)
        {
            List<string> r = new List<string>();
            if (!(liste is IEnumerable) || liste is string) return r;
            foreach (object o in (IEnumerable)liste)
            {
                string k = o as string;
                if (k == null || !IdForm.IsMatch(k) || r.Contains(k)) continue;
                if (r.Count >= MaxAbteilungen) break;
                r.Add(k);
            }
            return r;
        }

        /// <summary>K1: `abteilungen` (Liste {key, name}) und `person` ({abteilungen, agentKonto}). Ein Eintrag ohne gültige Form fällt weg; die Person gibt es nur im Modus person.</summary>
        static void LiesAbteilungen(Dictionary<string, object> d, Nutzlast p)
        {
            object liste;
            if (d.TryGetValue("abteilungen", out liste) && liste is IEnumerable && !(liste is string))
            {
                foreach (object o in (IEnumerable)liste)
                {
                    Dictionary<string, object> e = o as Dictionary<string, object>;
                    if (e == null) continue;
                    string key = Text(e, "key");
                    string name = Regex.Replace(Text(e, "name"), "[\\x00-\\x1f]", " ").Trim();
                    if (!IdForm.IsMatch(key) || name.Length == 0 || name.Length > 60 || p.Abteilungen.Exists(x => x.Key == key)) continue;
                    if (p.Abteilungen.Count >= MaxAbteilungen) break;
                    p.Abteilungen.Add(new AbteilungEintrag { Key = key, Name = name });
                }
            }
            object person;
            Dictionary<string, object> pd = d.TryGetValue("person", out person) ? person as Dictionary<string, object> : null;
            if (pd == null || p.IstFirma) return;
            object eigene;
            if (pd.TryGetValue("abteilungen", out eigene)) p.PersonAbteilungen = Kennungen(eigene);
            string konto = Text(pd, "agentKonto");
            if (KontoForm.IsMatch(konto)) p.AgentKonto = konto;
            string eigen = Text(pd, "githubKonto");
            if (KontoForm.IsMatch(eigen)) p.EigenesKonto = eigen;
            string adresse = Text(pd, "adresse").Trim();
            if (AdresseForm.IsMatch(adresse)) p.Adresse = adresse;
            // issue-166, I7: Rootwork trägt heute keinen Namen in `person` (installerFile.ts, InstallerPerson: abteilungen, agentKonto, githubKonto, adresse); steht dort einmal `name`, nimmt der Installer ihn für die Git-Identität, sonst fragt er einmal
            string personName = Regex.Replace(Text(pd, "name"), "[\\x00-\\x1f\\x7f-\\x9f]", " ").Trim();
            if (Ablauf.GitNameForm.IsMatch(personName)) p.Name = personName;
        }

        /// <summary>issue-166, R1: `bekannteOrdner` ({rechner, ordner}, höchstens 8). Ein Eintrag ohne gültige Form fällt weg (nie ein Fehlersatz: das Feld ist nur ein Vorschlag); ein Ordner mit „..“ oder einem Zeichen außerhalb der festen Form wird nie vorgeschlagen.</summary>
        static void LiesBekannteOrdner(Dictionary<string, object> d, Nutzlast p)
        {
            object liste;
            if (!d.TryGetValue("bekannteOrdner", out liste) || !(liste is IEnumerable) || liste is string) return;
            foreach (object o in (IEnumerable)liste)
            {
                Dictionary<string, object> e = o as Dictionary<string, object>;
                if (e == null) continue;
                string rechner = Text(e, "rechner"), ordner = Text(e, "ordner");
                if (!RechnerForm.IsMatch(rechner) || !BekannterOrdnerForm.IsMatch(ordner) || ordner.IndexOf("..", StringComparison.Ordinal) >= 0 || !Path.IsPathRooted(Environment.ExpandEnvironmentVariables(ordner))) continue;
                if (p.BekannteOrdner.Count >= MaxBekannteOrdner) break;
                p.BekannteOrdner.Add(new BekannterOrdner { Rechner = rechner, Ordner = ordner });
            }
        }

        static string Text(Dictionary<string, object> d, string key)
        {
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return "";
            return Convert.ToString(v).Trim();
        }

        static bool ErlaubteAdresse(string a)
        {
            if (a.Length == 0 || Verboten.IsMatch(a)) return false;
            Uri u;
            if (!Uri.TryCreate(a, UriKind.Absolute, out u)) return false;
            if (u.UserInfo.Length > 0) return false;
            bool lokal = u.Host == "localhost" || u.Host == "127.0.0.1" || u.Host == "[::1]";
            return u.Scheme == "https" || (u.Scheme == "http" && lokal);
        }
    }

    /// <summary>Eine Zeile der Auswahlliste „Vorauswahl“ auf der Seite Werkzeuge: der Schlüssel, der Text in der Liste und die Kennungen der Werkzeuge, die sie ankreuzt (nur Werkzeuge, die anwählbar sind).</summary>
    public class VorauswahlZeile
    {
        public string Schluessel = "", Titel = "";
        public List<string> Ids = new List<string>();
        public override string ToString() { return Titel; }
    }

    /// <summary>D7 (Plan Abschnitt 5 und 0): die Vorauswahl der Werkzeuge. Die wirksame Vorgabe eines Werkzeugs ist `vorgabe` oder: es gehört zu einer Abteilung der Person. Die Liste bietet „Empfehlung für meine Abteilung (Name)“ (ohne Abteilung der Person: „Empfehlung von Rootwork“),
    /// je Abteilung der Nutzlast eine Zeile „Abteilung: Name“, „Alle Werkzeuge“ und „Keine“; angekreuzt wird nur, was anwählbar ist („moeglich“). Jeder Haken bleibt danach einzeln änderbar.</summary>
    public static class Vorauswahl
    {
        public const string SchluesselEmpfehlung = "empfehlung", SchluesselAlle = "alle", SchluesselKeine = "keine", SchluesselEigene = "eigene", VorsatzAbteilung = "abteilung:";
        public const string TitelAlle = "Alle Werkzeuge", TitelKeine = "Keine", TitelEigene = "Eigene Auswahl", TitelRootwork = "Empfehlung von Rootwork";

        public static string AbteilungName(Nutzlast p, string key)
        {
            foreach (AbteilungEintrag a in p.Abteilungen) if (a.Key == key) return a.Name;
            return key;
        }

        /// <summary>Die wirksame Vorgabe: die Vorgabe der Leitung oder das Werkzeug gehört zu einer Abteilung der Person.</summary>
        public static bool Empfohlen(Nutzlast p, AuswahlEintrag a)
        {
            if (a.Vorgabe) return true;
            foreach (string k in a.Abteilungen) if (p.PersonAbteilungen.Contains(k)) return true;
            return false;
        }

        public static string TitelEmpfehlung(Nutzlast p)
        {
            if (p.PersonAbteilungen.Count == 0) return TitelRootwork;
            List<string> namen = new List<string>();
            foreach (string k in p.PersonAbteilungen) namen.Add(AbteilungName(p, k));
            return (namen.Count == 1 ? "Empfehlung für meine Abteilung (" : "Empfehlung für meine Abteilungen (") + string.Join(", ", namen.ToArray()) + ")";
        }

        /// <summary>Die Zeilen der Liste in fester Reihenfolge: Empfehlung, je Abteilung eine Zeile, „Alle Werkzeuge“, „Keine“. moegliche: die Kennungen der anwählbaren Werkzeuge in der Reihenfolge der Maschine.</summary>
        public static List<VorauswahlZeile> Zeilen(Nutzlast p, IList<string> moegliche)
        {
            List<VorauswahlZeile> l = new List<VorauswahlZeile>();
            VorauswahlZeile e = new VorauswahlZeile { Schluessel = SchluesselEmpfehlung, Titel = TitelEmpfehlung(p) };
            foreach (AuswahlEintrag a in p.Auswahl) if (moegliche.Contains(a.Id) && Empfohlen(p, a)) e.Ids.Add(a.Id);
            l.Add(e);
            foreach (AbteilungEintrag ab in p.Abteilungen)
            {
                VorauswahlZeile z = new VorauswahlZeile { Schluessel = VorsatzAbteilung + ab.Key, Titel = "Abteilung: " + ab.Name };
                foreach (AuswahlEintrag a in p.Auswahl) if (moegliche.Contains(a.Id) && a.Abteilungen.Contains(ab.Key)) z.Ids.Add(a.Id);
                l.Add(z);
            }
            VorauswahlZeile alle = new VorauswahlZeile { Schluessel = SchluesselAlle, Titel = TitelAlle };
            alle.Ids.AddRange(moegliche);
            l.Add(alle);
            l.Add(new VorauswahlZeile { Schluessel = SchluesselKeine, Titel = TitelKeine });
            return l;
        }
    }
}
