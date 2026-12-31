// issue-166, Plan I3 und I7 (docs/packages/issue-166/design/plan.md): die Seite „Google verbinden“ und die Git-Identität des Windows-Installers. Sprachstand C# 5.
// Owner 27.11.2026: „der Installer alle Sachen aus Rootwork übernimmt und im Harness ablegt“; „jeder Zugang liegt im Harness und wird darüber aufgerufen“; „Ich habe keinen Bock, mich da neu anzumelden“ (24.11.2026).
// Der Installer baut nichts nach, was der Harness hat (Regeln A2 und A8): er ruft die Befehle des Harness auf (Ablauf.HarnessBefehl) und liest ihre Antwort:
//   konto uebernehmen --konto K --clis workspace-mcp [--google-adresse A]   (ohne Adresse meldet er nur, welche Adressen früher auf diesem Rechner angemeldet waren)
//   konto login google --konto K --google-adresse A                         (ein Konto je Aufruf; der Harness öffnet den Browser, kehrt sofort zurück und wartet im Hintergrund auf die Zustimmung)
//   konto warten google --konto K                                           (endet mit dem Ergebnis: erst dann ist das Konto angemeldet)
//   konto bind --konto K --mcp                                              (Eintrag des Google-Connectors und Freigabe)
//   konto anlegen K --git-name N --git-email E, danach konto bind --konto K (Git-Identität)
// Den Ablageort (<Harness>\.accounts\<Konto>\google-workspace\) bestimmt allein der Harness; der Installer legt dorthin nur die Zugangsdatei des eigenen Projekts (client.json), und zwar durch Verschieben aus Downloads (die Datei wandert, es bleibt keine zweite).
// Der Zugang für Mitarbeiter kommt über die Abfrage des Hilfsprogramms (design/schnittstelle-rootwork.md): die Sätze der Antwort stehen unverändert da, nie code, grund, ein Befehl oder ein Pfad. Ein Firmenrechner bekommt ihn nie.
// Ob schon eine Anmeldung da ist, liest der Installer aus der Ausgabe der Befehle des Harness, nicht aus Dateien. Nie steht ein Befehl als Handlung für die Person auf der Seite.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace RootworkInstaller
{
    /// <summary>Was die Prüfung der Seite „Google verbinden“ ergeben hat.</summary>
    public class GoogleLage
    {
        /// <summary>Die Zugangsdatei des Projekts liegt im Konto (übernommen, vom Zugang für Mitarbeiter oder aus Downloads).</summary>
        public bool ZugangDa;
        /// <summary>Die Adressen, die im Konto des Harness angemeldet sind (laut Ausgabe von `uebernehmen`).</summary>
        public List<string> Konten = new List<string>();
        /// <summary>Ein Satz zur Lage des Zugangs, wörtlich aus der Antwort von Rootwork (nur wenn der Zugang fehlt); sonst leer.</summary>
        public string Satz = "";
        /// <summary>Woher der Zugang kam: „uebernommen“, „mitarbeiter“ oder leer.</summary>
        public string Herkunft = "";
        /// <summary>Was die Seite nach einem Fehler der Abfrage anbietet (die Tabelle in design/schnittstelle-rootwork.md, Abschnitt 1): „eigenes-projekt“ (kein Zugang hinterlegt: die Zugangsdatei des eigenen Projekts aus Downloads, oder „Später“),
        /// „noch-einmal“ (Netz, zu viele Anfragen, Speichern: ein neuer Versuch kann helfen) oder „spaeter“ (nur „Später“; ein neuer Versuch hilft nicht).</summary>
        public string Weg = "spaeter";
        /// <summary>Je Google-Konto eine Zeile der Seite (R18; Owner 03.12.2026: „ich habe nicht 2 private Konten. Codecoder ist Mail @“): die Adressen desselben Kontos stehen zusammen, dazu die Herkunft.
        /// Gebildet mit Ablauf.GoogleZeilenBilden aus `konto google-konten`; antwortet der Harness nicht, steht je Adresse eine Zeile.</summary>
        public List<GoogleKontoZeile> Zeilen = new List<GoogleKontoZeile>();
    }

    /// <summary>Eine Zeile der Seite „Google verbinden“: ein Google-Konto mit allen Adressen, unter denen der Harness es gespeichert hat (die erste nennt Google heute), und woher es kommt.</summary>
    public class GoogleKontoZeile
    {
        public List<string> Adressen = new List<string>();
        /// <summary>„uebernommen“, „abgeleitet“ (eine Anmeldung derselben Adresse liegt an einem früheren Ort), „angemeldet“ oder leer (unbekannt).</summary>
        public string HerkunftArt = "";
        public string HerkunftOrt = "";
        public string HerkunftZeit = "";
        /// <summary>Wie viele Adressen der Zeile Google angenommen und wie viele es abgelehnt hat (abgelaufen oder zurückgezogen).</summary>
        public int Gut, Abgelehnt;

        /// <summary>Der Satz zur Herkunft in Worten der Person, ohne Pfad (Prüfliste: kein Pfad in einem Satz, den die Person liest).</summary>
        public string HerkunftSatz()
        {
            DateTime zeit;
            string am = DateTime.TryParse(HerkunftZeit, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal, out zeit) ? " am " + zeit.ToLocalTime().ToString("dd.MM.yyyy") : "";
            if (HerkunftArt == "angemeldet") return "im Harness angemeldet" + am;
            if (HerkunftArt == "uebernommen" || HerkunftArt == "abgeleitet")
            {
                // „abgeleitet“ heißt nur: eine Anmeldung derselben Adresse liegt an diesem Ort; die Zeile sagt darum „vermutlich“ (Fund der Prüfung vom 04.12.2026)
                string vor = HerkunftArt == "abgeleitet" ? "vermutlich " : "";
                string ort = (HerkunftOrt ?? "").Replace('/', '\\');
                foreach (string teil in ort.Split('\\'))
                    if (teil.StartsWith(".google_workspace_mcp", StringComparison.OrdinalIgnoreCase)) return vor + "von diesem Rechner übernommen (Ordner " + teil + ")" + am;
                if (ort.IndexOf("\\.secrets\\", StringComparison.OrdinalIgnoreCase) >= 0) return vor + "aus dem Harness-Ordner übernommen" + am;
                return vor + "von diesem Rechner übernommen" + am;
            }
            return "Herkunft unbekannt";
        }

        /// <summary>Der Text der Zeile, zum Beispiel „mail@beispiel.example: verbunden, dasselbe Google-Konto wie alt@gmail.example, von diesem Rechner übernommen (Ordner .google_workspace_mcp)“.</summary>
        public string Text()
        {
            if (Adressen.Count == 0) return "";
            string s = Adressen[0] + (Gut == 0 && Abgelehnt > 0 ? ": Google hat die Anmeldung beendet, melde das Konto neu an" : ": verbunden");
            if (Adressen.Count > 1) s += ", dasselbe Google-Konto wie " + string.Join(", ", Adressen.GetRange(1, Adressen.Count - 1).ToArray());
            return s + ", " + HerkunftSatz();
        }
    }

    public partial class Ablauf
    {
        /// <summary>Der Name der Person für die Git-Identität: ein Buchstabe am Anfang, dann Buchstaben, Leerzeichen, Punkt, Bindestrich und Apostroph, höchstens 100 Zeichen (dieselbe Form wie in Rootwork, src/core/ai/installerFile.ts: \p{L} und \p{M}, also auch ein Buchstabe mit getrenntem Akzentzeichen).
        /// Am Ende steht \z, nicht $: ein Zeilenende am Schluss gehört nicht zur Form.</summary>
        public static readonly Regex GitNameForm = new Regex("^[\\p{L}\\p{M}][\\p{L}\\p{M} .'’-]{0,99}\\z");
        public static readonly Regex GoogleAdresseForm = new Regex("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\\.[A-Za-z]{2,24}\\z");

        /// <summary>Die Seite „Google verbinden“ wurde gezeigt: nur dann nennt die Zusammenfassung den Stand von Google und der Git-Identität.</summary>
        public bool GoogleGefragt;
        /// <summary>Mindestens ein Google-Konto ist im Konto des Harness angemeldet.</summary>
        public bool GoogleVerbunden;
        public int GoogleKontenZahl;
        /// <summary>Der Eintrag für Claude Code (`bind --mcp`) ließ sich nicht schreiben.</summary>
        public bool GoogleBindFehler;
        /// <summary>Stand der Git-Identität: leer (nicht gefragt), „ok“, „name-fehlt“ oder „fehler“.</summary>
        public string GitStand = "";

        /// <summary>Die Seite „Google verbinden“ gibt es nur auf dem Rechner einer Person (ein Firmenrechner bekommt keinen Zugang für Mitarbeiter) und nur mit eingerichtetem Harness.</summary>
        public bool GoogleMoeglich { get { return Plan != null && !Plan.IstFirma && Harness.Belegt; } }

        /// <summary>Der JSON-Text einer Ausgabe: ab der ersten „{“ (die Ausgabe von --json steht über mehrere Zeilen); leer, wenn es keinen gibt.</summary>
        static Dictionary<string, object> JsonAus(string text)
        {
            try
            {
                int i = (text ?? "").IndexOf('{');
                if (i < 0) return null;
                return new JavaScriptSerializer().DeserializeObject(text.Substring(i)) as Dictionary<string, object>;
            }
            catch (Exception) { return null; }
        }

        static string Zeichen(Dictionary<string, object> d, string key)
        {
            object v;
            return d != null && d.TryGetValue(key, out v) && v != null ? Convert.ToString(v) : "";
        }

        static List<object> Liste(object o)
        {
            List<object> r = new List<object>();
            if (o is IEnumerable && !(o is string)) foreach (object e in (IEnumerable)o) r.Add(e);
            return r;
        }

        /// <summary>Die Liste der Google-Adressen, die die Person auf der Seite „Google verbinden“ entfernt hat (eine je Zeile, im Ordner des Installers im Harness). Der Installer übernimmt sie nicht wieder von einem früheren Ort;
        /// meldet die Person sie selbst wieder an, kommt sie von der Liste. [Owner 03.12.2026: „Füg einfach die Funktion hinzu, dass ich Zugänge löschen kann und neu anlegen kann.“]</summary>
        public const string GoogleEntferntDatei = "google-entfernt.txt";

        string GoogleEntferntPfad { get { return Path.Combine(HarnessWurzel, LaufzeitOrdnerName, "installer", GoogleEntferntDatei); } }

        public List<string> GoogleEntfernt()
        {
            List<string> l = new List<string>();
            try { if (File.Exists(GoogleEntferntPfad)) foreach (string z in File.ReadAllLines(GoogleEntferntPfad)) GoogleAdresseMerken(l, z); }
            catch (Exception e) { Log("Google: die Liste der entfernten Zugänge ließ sich nicht lesen: " + e.GetType().Name, false); }
            return l;
        }

        void GoogleEntferntSetzen(string adresse, bool entfernt)
        {
            List<string> l = GoogleEntfernt();
            l.RemoveAll(x => string.Equals(x, adresse, StringComparison.OrdinalIgnoreCase));
            if (entfernt) l.Add(adresse.Trim());
            try
            {
                if (l.Count == 0) { if (File.Exists(GoogleEntferntPfad)) File.Delete(GoogleEntferntPfad); return; }
                Directory.CreateDirectory(Path.GetDirectoryName(GoogleEntferntPfad));
                File.WriteAllLines(GoogleEntferntPfad, l.ToArray());
            }
            catch (Exception e) { Log("Google: die Liste der entfernten Zugänge ließ sich nicht schreiben: " + e.GetType().Name, false); }
        }

        /// <summary>Der Name der Anmeldedatei einer Adresse im Konto des Harness, wie ihn der Harness bildet (core/accounts/google-anmeldung.mjs, googleDateiname): UTF-8, jedes Byte außer A–Z, a–z, 0–9 und _ . ~ @ - als %XX.</summary>
        public static string GoogleDateiname(string adresse)
        {
            StringBuilder sb = new StringBuilder();
            foreach (byte b in Encoding.UTF8.GetBytes(adresse ?? ""))
            {
                char c = (char)b;
                if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '~' || c == '@' || c == '-') sb.Append(c);
                else sb.Append('%').Append(b.ToString("X2"));
            }
            return sb.ToString() + ".json";
        }

        /// <summary>Entfernt den Google-Zugang einer Adresse aus dem Konto des Harness: die eine Anmeldedatei im Ordner google-workspace des Kontos (nie etwas anderes, nie etwas außerhalb des Harness), und merkt die Adresse, damit der Installer sie nicht wieder übernimmt.
        /// Die Quelle einer früheren Übernahme an einem anderen Ort bleibt unberührt. Wahr, wenn die Datei danach fehlt. bleiben: die Adressen der anderen Konten der Seite; deren eigene Datei bleibt,
        /// auch wenn sie wie die ältere Form dieser Adresse aussieht (die ältere Form von a+b@x ist a_b@x, das kann ein anderes Konto sein).</summary>
        public bool GoogleEntfernen(string adresse, out string satz, IEnumerable<string> bleiben = null)
        {
            satz = "";
            adresse = (adresse ?? "").Trim();
            if (!GoogleAdresseForm.IsMatch(adresse)) { satz = "Die Google-Adresse sieht nicht richtig aus."; return false; }
            string ordner = Path.Combine(HarnessWurzel, KontenOrdnerName, KontoName, "google-workspace");
            string datei = Path.Combine(ordner, GoogleDateiname(adresse));
            if (!GleicherPfad(Path.GetDirectoryName(Path.GetFullPath(datei)), Path.GetFullPath(ordner))) { satz = "Die Google-Adresse sieht nicht richtig aus."; return false; }
            // jede Form des Dateinamens, die der Harness kennt (core/accounts/google-anmeldung.mjs, gehoertZurAdresse): die kodierte, die ältere mit „_“ und die Adresse selbst;
            // so bleibt auch bei einer Adresse mit „+“ keine Datei der älteren Form liegen
            List<string> schutz = new List<string>();
            if (bleiben != null) foreach (string b in bleiben) if (!string.Equals(b, adresse, StringComparison.OrdinalIgnoreCase)) schutz.Add(b);
            string kodiert = GoogleDateiname(adresse).ToLowerInvariant();
            string aelter = (Regex.Replace(adresse, "[^a-zA-Z0-9@._-]", "_") + ".json").ToLowerInvariant();
            List<string> treffer = new List<string>();
            try
            {
                if (Directory.Exists(ordner))
                    foreach (string f in Directory.GetFiles(ordner, "*.json"))
                    {
                        string name = Path.GetFileName(f);
                        string roh = Path.GetFileNameWithoutExtension(name);
                        try { roh = Uri.UnescapeDataString(roh); } catch (Exception) { }
                        if (!string.Equals(roh, adresse, StringComparison.OrdinalIgnoreCase) && schutz.Exists(b => string.Equals(b, roh, StringComparison.OrdinalIgnoreCase))) continue;
                        if (name.ToLowerInvariant() == kodiert || name.ToLowerInvariant() == aelter || string.Equals(roh, adresse, StringComparison.OrdinalIgnoreCase)) treffer.Add(f);
                    }
                foreach (string f in treffer) File.Delete(f);
            }
            catch (Exception e) { Log("Google: Zugang ließ sich nicht entfernen: " + e.GetType().Name, false); satz = "Der Zugang ließ sich nicht entfernen. Schließe Claude Code in diesem Harness und versuche es noch einmal."; return false; }
            if (treffer.Exists(f => File.Exists(f))) { satz = "Der Zugang ließ sich nicht entfernen. Schließe Claude Code in diesem Harness und versuche es noch einmal."; return false; }
            GoogleEntferntSetzen(adresse, true);
            Log("Google: ein Zugang wurde auf Wunsch der Person aus dem Konto des Harness entfernt", false);
            return true;
        }

        static void GoogleAdresseMerken(List<string> liste, string a)
        {
            a = (a ?? "").Trim();
            if (!GoogleAdresseForm.IsMatch(a)) return;
            if (!liste.Exists(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase))) liste.Add(a);
        }

        /// <summary>Ein Aufruf von `konto uebernehmen` für den Google-Connector. Liefert den Stand des Eintrags workspace-mcp aus der Ausgabe („uebernommen“, „vorhanden“, „offen“ …; leer: nicht lesbar). Die Adressen, die der Harness an früheren Orten gefunden hat
        /// (Kandidaten, nur beim Aufruf ohne Adresse sinnvoll), und die, die er schon im Konto fand, kommen in die Listen.</summary>
        string UebernehmenAufruf(string adresse, List<string> kandidaten, List<string> imKonto)
        {
            HarnessAntwort antwort = HarnessBefehl("Google-Zugänge dieses Rechners übernehmen", "konto uebernehmen --konto " + KontoName + " --clis workspace-mcp" + (adresse.Length > 0 ? " --google-adresse " + adresse : ""), 120000);
            foreach (Dictionary<string, object> e in antwort.Liste("ergebnisse"))
            {
                if (Zeichen(e, "cli") != "workspace-mcp") continue;
                foreach (object k in Liste(e.ContainsKey("kandidaten") ? e["kandidaten"] : null))
                {
                    Dictionary<string, object> kd = k as Dictionary<string, object>;
                    foreach (string a in Zeichen(kd, "benutzer").Split(new char[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries)) GoogleAdresseMerken(kandidaten, a);
                }
                // was der Harness im Konto vorfand: die Namen der Anmeldedateien tragen die Adresse (mit %-Kodierung)
                foreach (object n in Liste(e.ContainsKey("vorhanden") ? e["vorhanden"] : null)) { string name = Path.GetFileNameWithoutExtension(Convert.ToString(n) ?? ""); try { name = Uri.UnescapeDataString(name); } catch (Exception) { } GoogleAdresseMerken(imKonto, name); }
                return Zeichen(e, "status");
            }
            return "";
        }

        /// <summary>Die Prüfung der Seite: (1) vorhandene Zugänge dieses Rechners übernehmen, ohne neue Anmeldung (`uebernehmen`: zuerst ohne Adresse, das meldet nur, welche Adressen früher angemeldet waren; dann je Adresse einmal);
        /// (2) fehlt danach der Zugang des Projekts, der Zugang für Mitarbeiter über die Abfrage des Hilfsprogramms; (3) sind Konten da, trägt `bind --mcp` den Connector ein. Die Adressen kommen aus Rootwork (eigene) und aus den Funden des Harness.</summary>
        public GoogleLage GooglePruefen(List<string> eigene)
        {
            GoogleLage l = new GoogleLage();
            List<string> adressen = new List<string>(), kandidaten = new List<string>(), imKonto = new List<string>();
            if (eigene != null) foreach (string a in eigene) GoogleAdresseMerken(adressen, a);
            // 1. ohne Adresse meldet der Befehl nur: welche Adressen lagen früher auf diesem Rechner?
            string st0 = UebernehmenAufruf("", kandidaten, imKonto);
            foreach (string a in kandidaten) GoogleAdresseMerken(adressen, a);
            foreach (string a in imKonto) { GoogleAdresseMerken(adressen, a); GoogleAdresseMerken(l.Konten, a); }
            if (st0 == "vorhanden") { l.ZugangDa = true; l.Herkunft = "uebernommen"; }
            // was die Person auf dieser Seite entfernt hat, übernimmt der Installer nicht wieder von einem früheren Ort (sie meldet es selbst wieder an)
            List<string> entfernt = GoogleEntfernt();
            foreach (string a in adressen)
            {
                if (entfernt.Exists(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase)) && !l.Konten.Exists(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase))) continue;
                List<string> k2 = new List<string>(), konto2 = new List<string>();
                string st = UebernehmenAufruf(a, k2, konto2);
                if (st == "uebernommen" || st == "vorhanden") { l.ZugangDa = true; l.Herkunft = "uebernommen"; GoogleAdresseMerken(l.Konten, a); foreach (string x in konto2) GoogleAdresseMerken(l.Konten, x); }
            }
            // 2. der Zugang für Mitarbeiter, wenn das Projekt noch keine Zugangsdatei hat; ein privater Harness hat keine Verbindung zu Rootwork: dort gleich die Zugangsdatei des eigenen Projekts aus Downloads
            if (!l.ZugangDa && Plan != null && Plan.OhneVerbindung) l.Weg = "eigenes-projekt";
            else if (!l.ZugangDa)
            {
                string satz, weg;
                if (MitarbeiterZugang(out satz, out weg)) { l.ZugangDa = true; l.Herkunft = "mitarbeiter"; }
                else { l.Satz = satz; l.Weg = weg; }
            }
            // 3. je Google-Konto eine Zeile mit Herkunft (R18), dann wird der Connector eingetragen und freigegeben
            GoogleZeilenBilden(l);
            if (l.ZugangDa && l.Konten.Count > 0) GoogleBinden();
            GoogleKontenZahl = l.Zeilen.Count;
            GoogleVerbunden = l.Konten.Count > 0;
            Log("Google: " + l.Konten.Count + " Konto(en) im Konto des Harness, Zugang " + (l.ZugangDa ? "da (" + l.Herkunft + ")" : "fehlt"), false);
            return l;
        }

        /// <summary>Bildet die Zeilen der Seite aus den Adressen in l.Konten: `konto google-konten --konto K` nennt je Anmeldung die Gruppe (dasselbe Google-Konto),
        /// die Adresse, die Google heute nennt, die Herkunft und ob Google die Anmeldung ablehnt. Ohne lesbare Antwort (Zeitablauf, Fehler) oder ohne Antwort von Google steht
        /// je Adresse eine Zeile, auch für jede Anmeldedatei im Konto, die nur im Harness liegt; die Herkunft heißt dann „Herkunft unbekannt“.</summary>
        public void GoogleZeilenBilden(GoogleLage l)
        {
            l.Zeilen = new List<GoogleKontoZeile>();
            Dictionary<string, Dictionary<string, object>> info = new Dictionary<string, Dictionary<string, object>>(StringComparer.OrdinalIgnoreCase);
            // der Harness meldet einen Fehler, sobald eine der Anmeldungen einen hat: die Liste zählt auch dann
            HarnessAntwort antwort = HarnessBefehl("Google-Konten lesen", "konto google-konten --konto " + KontoName, 90000);
            bool gelesen = antwort.Daten.ContainsKey("anmeldungen");
            foreach (Dictionary<string, object> e in antwort.Liste("anmeldungen"))
            {
                if (Zeichen(e, "adresse").Length == 0) continue;
                info[Zeichen(e, "adresse")] = e;
                // jede Anmeldung im Konto steht auf der Seite, auch eine, die weder aus Rootwork noch von einem früheren Ort kommt
                GoogleAdresseMerken(l.Konten, Zeichen(e, "adresse"));
            }
            if (!gelesen)
            {
                // ohne lesbare Antwort: die Anmeldedateien im Konto selbst lesen (der Name trägt die Adresse, mit %-Kodierung), wie das Mac-Skript
                string ordner = Path.Combine(HarnessWurzel, KontenOrdnerName, KontoName, "google-workspace");
                try
                {
                    if (Directory.Exists(ordner))
                        foreach (string f in Directory.GetFiles(ordner, "*@*.json"))
                        {
                            string roh = Path.GetFileNameWithoutExtension(f);
                            try { roh = Uri.UnescapeDataString(roh); } catch (Exception) { }
                            GoogleAdresseMerken(l.Konten, roh);
                        }
                }
                catch (Exception ex) { Log("Google: Anmeldedateien nicht lesbar: " + ex.GetType().Name, false); }
            }
            if (l.Konten.Count == 0) return;
            if (!gelesen) Log("Google: keine lesbare Antwort zu den Google-Konten (Zeitablauf oder Fehler); je Adresse eine Zeile", false);
            Dictionary<string, GoogleKontoZeile> gruppen = new Dictionary<string, GoogleKontoZeile>();
            foreach (string a in l.Konten)
            {
                Dictionary<string, object> e;
                info.TryGetValue(a, out e);
                string gruppe = Zeichen(e, "gruppe");
                GoogleKontoZeile z;
                if (gruppe.Length == 0 || !gruppen.TryGetValue(gruppe, out z))
                {
                    z = new GoogleKontoZeile();
                    l.Zeilen.Add(z);
                    if (gruppe.Length > 0) gruppen[gruppe] = z;
                }
                // die Adresse, die Google heute nennt, steht vorn
                if (string.Equals(Zeichen(e, "heute"), a, StringComparison.OrdinalIgnoreCase)) z.Adressen.Insert(0, a); else z.Adressen.Add(a);
                Dictionary<string, object> h = e != null && e.ContainsKey("herkunft") ? e["herkunft"] as Dictionary<string, object> : null;
                // eine festgehaltene Herkunft geht einer abgeleiteten vor; unter festgehaltenen gilt die der Adresse, die Google heute nennt
                string art = Zeichen(h, "art");
                bool festgehalten = art.Length > 0 && art != "abgeleitet";
                if (h != null && art.Length > 0 && (z.HerkunftArt.Length == 0 || (z.HerkunftArt == "abgeleitet" && festgehalten) || (z.Adressen[0] == a && festgehalten)))
                { z.HerkunftArt = art; z.HerkunftOrt = Zeichen(h, "ort"); z.HerkunftZeit = Zeichen(h, "zeit"); }
                string fehler = Zeichen(e, "fehler");
                if (e != null && fehler.Length == 0) z.Gut++;
                else if (fehler == "abgelehnt") z.Abgelehnt++;
            }
            Log("Google: " + l.Konten.Count + " Adresse(n) in " + l.Zeilen.Count + " Google-Konto(en)", false);
        }

        public const string SatzMitarbeiterNichtBereit ="Rootwork gibt den Zugang für Mitarbeiter noch nicht heraus. Bitte wende dich an deinen Administrator.";

        /// <summary>Die Abfrage des Zugangs für Mitarbeiter (design/schnittstelle-rootwork.md, Abschnitt 1): `rootwork-ai-helper.mjs karte mitarbeiter_zugang_lesen` im Ordner der Verbindung, ROOTWORK_KI_HOME ist gesetzt. Antwort: genau eine JSON-Zeile; die Person liest nur `satz`, wörtlich.
        /// Wahr: die Datei liegt im Konto. Falsch: satz sagt, warum nicht (nie code, grund, ein Befehl oder ein Pfad). Ein Firmenrechner fragt nie.</summary>
        public bool MitarbeiterZugang(out string satz)
        {
            string weg;
            return MitarbeiterZugang(out satz, out weg);
        }

        /// <summary>Was die Seite nach dem Fehler anbietet, nach `code` und `grund` der Antwort (Tabelle in design/schnittstelle-rootwork.md, Abschnitt 1): nur „kein Zugang hinterlegt“ führt zum eigenen Projekt; Netz, zu viele Anfragen, Speichern und alles Unerwartete (außer „nicht lesbar“) erlauben „Noch einmal“; alles andere nur „Später“.</summary>
        public static string MitarbeiterWeg(string code, string grund)
        {
            if (code == "nicht_gefunden") return grund == "mitarbeiter_zugang_fehlt" ? "eigenes-projekt" : "spaeter";
            if (code == "netzwerk" || code == "grenze" || code == "schreiben" || code == "antwort" || code == "umleitung") return "noch-einmal";
            if (code == "unerwartet") return grund == "mitarbeiter_zugang_unlesbar" ? "spaeter" : "noch-einmal";
            return "spaeter";
        }

        public bool MitarbeiterZugang(out string satz, out string weg)
        {
            satz = "";
            weg = "spaeter";
            if (Plan == null || Plan.IstFirma || Plan.OhneVerbindung) return false;
            LaufErgebnis r = LaufDirekt("node", Programm + " karte mitarbeiter_zugang_lesen", 60000, VerbindungOrdner, null);
            string zeile = "";
            foreach (string z in (r.Ausgabe ?? "").Replace("\r", "").Split('\n')) if (z.TrimStart().StartsWith("{", StringComparison.Ordinal)) zeile = z.Trim();
            Dictionary<string, object> d = zeile.Length > 0 ? JsonAus(zeile) : null;
            string s = Zeichen(d, "satz");
            bool ok = d != null && d.ContainsKey("ok") && d["ok"] is bool && (bool)d["ok"] && r.Exitcode == 0;
            if (ok) { satz = s; Log("Zugang für Mitarbeiter: " + Zeichen(d, "ergebnis"), false); return true; }
            // ein älteres Hilfsprogramm kennt die Abfrage nicht (Exitcode 2, kein JSON): derselbe Satz wie bei „noch nicht bereit“
            satz = s.Length > 0 ? s : SatzMitarbeiterNichtBereit;
            weg = d != null ? MitarbeiterWeg(Zeichen(d, "code"), Zeichen(d, "grund")) : "spaeter";
            Log("Zugang für Mitarbeiter: nicht geliefert (" + (Zeichen(d, "code").Length > 0 ? Zeichen(d, "code") + "/" + Zeichen(d, "grund") : "Exitcode " + r.Exitcode) + ")", false);
            return false;
        }

        [DllImport("shell32.dll")]
        static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid rfid, uint flags, IntPtr token, out IntPtr pfad);

        /// <summary>Der Ordner Downloads dieser Person (so wie Windows ihn kennt, auch wenn er verlegt ist); nur für Prüfläufe nennt RW_INSTALLER_DOWNLOADS einen anderen.</summary>
        public static string DownloadsOrdner()
        {
            string s = Environment.GetEnvironmentVariable("RW_INSTALLER_DOWNLOADS");
            if (!string.IsNullOrEmpty(s)) return s;
            try
            {
                IntPtr p;
                if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p) == 0 && p != IntPtr.Zero)
                {
                    string r = Marshal.PtrToStringUni(p);
                    Marshal.FreeCoTaskMem(p);
                    if (!string.IsNullOrEmpty(r)) return r;
                }
            }
            catch (Exception) { }
            return Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "Downloads");
        }

        public const string SatzKeineDatei = "Der Installer hat in deinem Ordner Downloads keine Zugangsdatei gefunden. Lade sie in Google herunter und wähle dann „Noch einmal suchen“.";
        public const string SatzFalscheArt = "Die Datei in Downloads gehört nicht zu einer Desktop-App. Lege den Zugang in Google als Desktop-App an und lade ihn noch einmal herunter.";
        public const string SatzDateiGeholt = "Der Installer hat die Zugangsdatei aus Downloads in den Harness verschoben. In Downloads liegt keine Kopie mehr.";

        /// <summary>Holt die Zugangsdatei des eigenen Projekts aus dem Ordner Downloads und verschiebt sie in den Konten-Ordner des Harness (Owner 29.09.2026: ein Projekt je Inhaber; die Datei bleibt nicht in Downloads liegen). Der Installer sucht die jüngste Datei client_secret*.json und prüft nur die Form
        /// (Desktop-App mit client_id und client_secret); er liest keinen Wert aus, zeigt keinen und protokolliert keinen. Ein neues Projekt legt der Installer nie an.</summary>
        public bool ZugangAusDownloads(out string satz)
        {
            satz = SatzKeineDatei;
            string ziel = Path.Combine(HarnessWurzel, KontenOrdnerName, KontoName, "google-workspace", "client.json");
            string ordner = DownloadsOrdner();
            if (!Directory.Exists(ordner)) return false;
            List<FileInfo> dateien = new List<FileInfo>();
            try
            {
                foreach (string f in Directory.GetFiles(ordner, "client_secret*.json")) dateien.Add(new FileInfo(f));
            }
            catch (Exception) { return false; }
            dateien.Sort(delegate (FileInfo a, FileInfo b) { return b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc); });
            bool andereArt = false;
            foreach (FileInfo f in dateien)
            {
                if (f.Length > 64 * 1024) continue;
                string art = "";
                try
                {
                    Dictionary<string, object> d = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(f.FullName, Encoding.UTF8).TrimStart('﻿')) as Dictionary<string, object>;
                    foreach (string k in new string[] { "installed", "web" })
                    {
                        Dictionary<string, object> inner = d != null && d.ContainsKey(k) ? d[k] as Dictionary<string, object> : null;
                        if (inner != null && Zeichen(inner, "client_id").Length > 0 && Zeichen(inner, "client_secret").Length > 0) art = k;
                    }
                }
                catch (Exception) { continue; }
                if (art != "installed") { if (art == "web") andereArt = true; continue; }
                try
                {
                    if (File.Exists(ziel)) { satz = "Im Harness liegt schon eine Zugangsdatei. Sie bleibt, wie sie ist."; return true; }
                    Directory.CreateDirectory(Path.GetDirectoryName(ziel));
                    File.Move(f.FullName, ziel);
                    Log("Zugangsdatei aus Downloads in den Konten-Ordner verschoben", false);
                    satz = SatzDateiGeholt;
                    return true;
                }
                catch (Exception e) { Log("Die Zugangsdatei ließ sich nicht verschieben: " + e.GetType().Name, false); satz = "Die Zugangsdatei ließ sich nicht in den Harness verschieben. Wähle „Noch einmal suchen“."; return false; }
            }
            if (andereArt) satz = SatzFalscheArt;
            return false;
        }

        /// <summary>So lange wartet der Installer höchstens auf das Ergebnis der Google-Anmeldung. Der Harness beendet das Warten selbst nach 10 Minuten; diese Grenze gilt nur, falls er hängt.</summary>
        const int GoogleZeitlimitMinuten = 15;

        /// <summary>Meldet ein Google-Konto über den Harness an, ein Konto je Aufruf. „login“ öffnet nur den Browser und kehrt sofort zurück; verbunden ist das Konto erst, wenn „warten“ es bestätigt. Wahr nur dann. Falsch: satz nennt den Grund und den nächsten Schritt, nie einen Befehl.</summary>
        public bool GoogleAnmelden(string adresse, out string satz)
        {
            satz = "";
            if (!GoogleAdresseForm.IsMatch(adresse ?? "")) { satz = "Die Google-Adresse sieht nicht richtig aus. Prüfe sie und wähle „Bei Google anmelden“ noch einmal."; return false; }
            HarnessAntwort antwort = HarnessBefehl("Google-Anmeldung beginnen", "konto login google --konto " + KontoName + " --google-adresse " + adresse, 60000);
            // nur „fertig“ heißt angemeldet; alles andere („wartet“) entscheidet erst das Warten
            if (antwort.Ok && Zeichen(antwort.Daten, "stand") != "fertig") antwort = HarnessBefehl("Auf die Google-Anmeldung warten", "konto warten google --konto " + KontoName, ZeitlimitMs(GoogleZeitlimitMinuten, "RW_INSTALLER_GOOGLE_ZEITLIMIT_SEK"));
            // wartete im Harness noch die Anmeldung einer anderen Adresse (ein früherer Lauf), endet das Warten mit deren Ergebnis: das ist nicht das Konto, das die Person gerade verbindet
            string wer = Zeichen(antwort.Daten, "name");
            if (antwort.Ok && wer.IndexOf('@') > 0 && !string.Equals(wer, adresse, StringComparison.OrdinalIgnoreCase)) { satz = "Angemeldet hat sich " + wer + ", nicht " + adresse + ". Wähle „Bei Google anmelden“ noch einmal."; return false; }
            if (antwort.Ok) { GoogleEntferntSetzen(adresse, false); return true; }
            string grund = antwort.Zeitlimit ? "" : Schwaerze(OhneBefehlsteile(antwort.Satz));
            satz = (antwort.Zeitlimit ? "Die Anmeldung bei Google hat zu lange gedauert. " : "Die Anmeldung bei Google hat nicht geklappt. ") + (grund.Length > 0 ? grund + " " : "") + "Wähle „Bei Google anmelden“ noch einmal.";
            return false;
        }

        /// <summary>Trägt den Google-Connector in den Harness ein und gibt ihn frei (`konto bind --konto K --mcp`, ein Eintrag in .mcp.json des Harness, mit vollem Umfang).</summary>
        public bool GoogleBinden()
        {
            bool ok = HarnessBefehl("Google für Claude eintragen", "konto bind --konto " + KontoName + " --mcp", 120000).Ok;
            GoogleBindFehler = !ok;
            return ok;
        }

        /// <summary>Die Git-Identität (Plan I7): Name und Adresse kommen aus den Angaben von Rootwork, sonst fragt der Installer einmal. Eingetragen wird sie im Konto des Harness, danach bindet er das Konto (die Git-Einstellung gilt dann in den Sitzungen).</summary>
        public bool GitIdentitaetEintragen(string name, string adresse, out string satz)
        {
            satz = "";
            name = (name ?? "").Trim(); adresse = (adresse ?? "").Trim();
            if (name.Length == 0) { GitStand = "name-fehlt"; satz = "Trage deinen Namen ein, damit deine Änderungen im Harness mit deinem Namen gespeichert werden."; return false; }
            if (!GitNameForm.IsMatch(name)) { GitStand = "name-fehlt"; satz = "Der Name darf Buchstaben, Leerzeichen, Punkt, Bindestrich und Apostroph enthalten (höchstens 100 Zeichen)."; return false; }
            if (!GoogleAdresseForm.IsMatch(adresse)) { GitStand = "name-fehlt"; satz = "Die Adresse sieht nicht richtig aus. Prüfe sie."; return false; }
            bool ok = HarnessBefehl("Name und Adresse für Git eintragen", "konto anlegen " + KontoName + " --git-name " + Quote(name) + " --git-email " + Quote(adresse), 60000).Ok
                && HarnessBefehl("Konto im Harness binden", "konto bind --konto " + KontoName, 120000).Ok;
            GitStand = ok ? "ok" : "fehler";
            if (!ok) satz = "Name und Adresse ließen sich nicht eintragen. Wähle „Weiter“, um es später noch einmal zu versuchen.";
            return ok;
        }

        /// <summary>Name und Adresse, über die Git bisher lief (privater Weg, Owner 03.12.2026: „wo lief das denn bisher drüber?“): zuerst das Konto im Harness
        /// (`.accounts/accounts.json`, konten.&lt;Konto&gt;.git, ohne Geheimnis), sonst die Einstellung von Git auf diesem Rechner (`git config --get`, nur gelesen, im Harness-Ordner,
        /// wenn es ihn schon gibt). Leer, was es nirgends gibt.</summary>
        public static void GitBisher(string harnessOrdner, string konto, out string name, out string adresse)
        {
            name = ""; adresse = "";
            string wurzel = (harnessOrdner ?? "").TrimEnd('\\', '/');
            try
            {
                string datei = Path.Combine(Path.Combine(wurzel, KontenOrdnerName), "accounts.json");
                if (wurzel.Length > 0 && File.Exists(datei))
                {
                    Dictionary<string, object> d = JsonAus(File.ReadAllText(datei, Encoding.UTF8));
                    Dictionary<string, object> konten = d != null && d.ContainsKey("konten") ? d["konten"] as Dictionary<string, object> : null;
                    Dictionary<string, object> k = konten != null && konten.ContainsKey(konto) ? konten[konto] as Dictionary<string, object> : null;
                    Dictionary<string, object> g = k != null && k.ContainsKey("git") ? k["git"] as Dictionary<string, object> : null;
                    name = Zeichen(g, "name").Trim(); adresse = Zeichen(g, "email").Trim();
                }
            }
            catch (Exception) { }
            string ordner = wurzel.Length > 0 && Directory.Exists(wurzel) ? wurzel : null;
            if (name.Length == 0) name = GitEinstellung("user.name", ordner);
            if (adresse.Length == 0) adresse = GitEinstellung("user.email", ordner);
            if (!GitNameForm.IsMatch(name)) name = "";
            if (!GoogleAdresseForm.IsMatch(adresse)) adresse = "";
        }

        /// <summary>Ein Wert der Git-Einstellung (nur gelesen); leer, wenn Git fehlt oder der Wert nicht gesetzt ist.</summary>
        static string GitEinstellung(string schluessel, string ordner)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("git", "config --get " + schluessel) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true, StandardOutputEncoding = Encoding.UTF8 };
                if (ordner != null) psi.WorkingDirectory = ordner;
                using (Process p = Process.Start(psi))
                {
                    string aus = p.StandardOutput.ReadToEnd();
                    p.StandardError.ReadToEnd();
                    if (!p.WaitForExit(15000)) { try { p.Kill(); } catch (Exception) { } return ""; }
                    return p.ExitCode == 0 ? aus.Trim() : "";
                }
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Die Zeilen der Zusammenfassung zu Google und zur Git-Identität; leer, wenn die Seite nicht gezeigt wurde. Jede Zeile, die etwas Offenes nennt, nennt den nächsten Schritt (Prüfliste K6).</summary>
        public List<string> GoogleEndeZeilen()
        {
            List<string> r = new List<string>();
            if (!GoogleGefragt || Plan == null || Plan.IstFirma) return r;
            if (GoogleVerbunden && !GoogleBindFehler) r.Add("Google: " + (GoogleKontenZahl == 1 ? "ein Konto verbunden." : GoogleKontenZahl + " Konten verbunden."));
            else if (GoogleVerbunden) r.Add("Google: noch nicht ganz verbunden. Der Eintrag für Claude Code ließ sich nicht schreiben. Als Nächstes startest du den Installer noch einmal; die Seite „Google verbinden“ trägt ihn dann ein.");
            else r.Add("Google: noch nicht verbunden. Als Nächstes startest du den Installer noch einmal; die Seite „Google verbinden“ führt dich weiter.");
            if (GitStand == "ok") r.Add("Deine Git-Identität ist eingetragen.");
            else if (GitStand == "name-fehlt") r.Add("Git: Dein Name fehlt noch. Als Nächstes startest du den Installer noch einmal und trägst ihn auf der Seite „Google verbinden“ ein.");
            else if (GitStand == "fehler") r.Add("Git: Name und Adresse sind noch nicht eingetragen. Als Nächstes startest du den Installer noch einmal; die Seite „Google verbinden“ trägt sie ein.");
            return r;
        }
    }

    public partial class InstallerFenster
    {
        // der Stand der Seite „Google verbinden“ bleibt beim Hin und Her erhalten; die Prüfung läuft einmal je Lauf (und bei „Noch einmal prüfen“)
        GoogleLage googleLage;
        string googleSatz = "";
        bool gitFertig;
        string gitNameWert = "";
        // privater Weg: Name und Adresse, über die Git bisher lief (einmal je Lauf gelesen)
        string[] gitBisher;

        /// <summary>Die Adresse der Person für Google und Git: die Adresse aus Rootwork.</summary>
        List<string> GoogleEigene()
        {
            List<string> l = new List<string>();
            if (!plan.OhneVerbindung && plan.Adresse.Length > 0) l.Add(plan.Adresse);
            return l;
        }

        /// <summary>Die Seite „Google verbinden“ (Plan I3). Oben, was sie tut; darunter der Stand in Worten; dann entweder, was für den Zugang des Projekts fehlt (Zugangsdatei aus Downloads), oder die Google-Konten mit „Bei Google anmelden“;
        /// unten Name und Adresse für Git (nur, was Rootwork nicht kennt, ist leer). „Später“ geht immer; die Zusammenfassung nennt dann den offenen Schritt.</summary>
        void GoogleSeite()
        {
            ablauf.GoogleGefragt = true;
            int meineSeite = seitenZaehler;
            Ueberschrift("Google verbinden");
            // ein privater Harness (Nachtrag 03.12.2026) übernimmt Name und Adresse nicht aus Rootwork, sondern von dort, wo Git bisher lief: aus dem Harness, sonst aus der Einstellung von Git
            if (plan.OhneVerbindung && gitBisher == null) { string bisherName, bisherAdresse; Ablauf.GitBisher(ablauf.HarnessOrdner, ablauf.KontoName, out bisherName, out bisherAdresse); gitBisher = new string[] { bisherName, bisherAdresse }; }
            string vorName = plan.OhneVerbindung ? gitBisher[0] : plan.Name, vorAdresse = plan.OhneVerbindung ? gitBisher[1] : plan.Adresse;
            string einl = "Der Installer verbindet Google mit deinem Harness. Danach nutzt Claude Code deine Google-Dienste im vollen Umfang, ohne dass du etwas einzeln verbinden musst. Du bestätigst nur im Browser.";
            Statuszeile kopfSatz = Absatz(einl, 46, Stil.HoeheVon(einl, Font, 700) + 6);
            int y = kopfSatz.Bottom + 8;
            Statuszeile stand = new Statuszeile { Name = "google-stand", Left = 0, Top = y, Width = 700, Height = 46, ForeColor = Stil.Nebel };
            int bloeckeOben = y + 54;
            // Zugang des Projekts fehlt
            Label zugangSatz = new Label { Name = "google-zugang-satz", Left = 0, Top = bloeckeOben, Width = 700, Height = 100, ForeColor = Stil.Nebel, UseMnemonic = false, Visible = false };
            Button dateiKnopf = new Button { Name = "google-datei", Text = "Zugangsdatei holen", Left = 0, Top = bloeckeOben + 104, Width = 230, Height = 38, Visible = false };
            Button nochmalKnopf = new Button { Name = "google-nochmal", Text = "Noch einmal", Left = 0, Top = bloeckeOben + 104, Width = 230, Height = 38, Visible = false };
            // Google-Konten
            Label kontenKopf = new Label { Name = "google-konten-kopf", Text = "Google-Konten", Left = 0, Top = bloeckeOben, Width = 700, Height = 24, Font = Stil.TextFett, ForeColor = Stil.Tinte, UseMnemonic = false, Visible = false };
            TextBox adresseBox = new TextBox { Name = "google-adresse", Left = 0, Top = bloeckeOben + 28, Width = 450, Text = vorAdresse };
            Feldrahmen adresseRahmen = new Feldrahmen(adresseBox, 40) { Visible = false };
            Button anmeldeKnopf = new Button { Name = "google-anmelden", Text = "Bei Google anmelden", Left = 470, Top = bloeckeOben + 28, Width = 230, Height = 40, Visible = false };
            List<Control> kontenZeilen = new List<Control>();
            Action<GoogleKontoZeile> entfernenKlick = null;
            // Git-Identität
            int gitOben = 392;
            Label gitKopf = new Label { Name = "git-kopf", Text = "Dein Name und deine Adresse in Git", Left = 0, Top = gitOben, Width = 700, Height = 24, Font = Stil.TextFett, ForeColor = Stil.Tinte, UseMnemonic = false };
            TextBox nameBox = new TextBox { Name = "git-name", Left = 0, Top = gitOben + 28, Width = 340, Text = gitNameWert.Length > 0 ? gitNameWert : vorName };
            TextBox gitAdresseBox = new TextBox { Name = "git-adresse", Left = 360, Top = gitOben + 28, Width = 340, Text = vorAdresse };
            Feldrahmen nameRahmen = new Feldrahmen(nameBox, 40), gitAdresseRahmen = new Feldrahmen(gitAdresseBox, 40);
            Label gitSatz = new Label { Name = "git-satz", Left = 0, Top = gitOben + 72, Width = 700, Height = 40, ForeColor = Stil.Nebel, UseMnemonic = false };
            inhalt.Controls.AddRange(new Control[] { stand, zugangSatz, dateiKnopf, nochmalKnopf, kontenKopf, adresseRahmen, anmeldeKnopf, gitKopf, nameRahmen, gitAdresseRahmen, gitSatz });
            gitSatz.Text = plan.OhneVerbindung ? (vorName.Length > 0 && vorAdresse.Length > 0 ? "Name und Adresse stammen von dort, wo Git bei dir bisher lief." : "Trage deinen Namen und deine Adresse ein; der Installer fragt nur dieses eine Mal.") : plan.Name.Length > 0 ? "Name und Adresse stammen aus Rootwork." : "Rootwork kennt deinen Namen nicht. Trage ihn ein; der Installer fragt nur dieses eine Mal.";
            bool misst = false, dateiVersucht = false;

            Action zeige = null;
            zeige = delegate
            {
                if (seitenZaehler != meineSeite || IsDisposed) return;
                bool zugang = googleLage != null && googleLage.ZugangDa;
                bool geprueft = googleLage != null;
                // je Lage der Abfrage genau das, was die Tabelle in design/schnittstelle-rootwork.md (Abschnitt 1) sagt: das eigene Projekt nur bei „kein Zugang hinterlegt“, „Noch einmal“ nur, wo ein neuer Versuch helfen kann
                string weg = geprueft ? googleLage.Weg : "";
                zugangSatz.Visible = geprueft && !zugang; dateiKnopf.Visible = geprueft && !zugang && weg == "eigenes-projekt"; nochmalKnopf.Visible = geprueft && !zugang && weg == "noch-einmal";
                kontenKopf.Visible = zugang; adresseRahmen.Visible = zugang; anmeldeKnopf.Visible = zugang;
                if (geprueft && !zugang)
                {
                    string davor = googleSatz.Length > 0 ? googleSatz + " " : "";
                    if (weg == "eigenes-projekt") zugangSatz.Text = davor + "Hast du ein eigenes Google-Projekt, lade die Zugangsdatei in der Google Cloud Console herunter (Anwendungstyp Desktop-App): Der Installer holt sie aus deinem Ordner Downloads und legt sie in den Harness. Ein neues Projekt legst du hier nicht an; dabei führt dich eine Sitzung im Harness. Du kannst auch „Später“ wählen.";
                    else if (weg == "noch-einmal") zugangSatz.Text = davor + "Wähle „Noch einmal“, sobald es wieder geht. Du kannst auch „Später“ wählen.";
                    else zugangSatz.Text = davor + "Du kannst „Später“ wählen.";
                    dateiKnopf.Text = dateiVersucht ? "Noch einmal suchen" : "Zugangsdatei holen";
                }
                foreach (Control z in kontenZeilen) { inhalt.Controls.Remove(z); z.Dispose(); }
                kontenZeilen.Clear();
                if (zugang)
                {
                    int zy = bloeckeOben + 78;
                    // je Google-Konto eine Zeile mit allen Adressen dieses Kontos und seiner Herkunft (R18; Owner 03.12.2026: „Wieso sehe ich das nicht im Installer?“)
                    foreach (GoogleKontoZeile k in googleLage.Zeilen)
                    {
                        string text = k.Text();
                        int hoehe = Math.Max(26, Stil.HoeheVon(text, Stil.Text, 560) + 4);
                        Statuszeile z = new Statuszeile { Name = "google-konto", Text = text, Left = 0, Top = zy + 2, Width = 560, Height = hoehe, ForeColor = Stil.Tinte, Art = k.Gut == 0 && k.Abgelehnt > 0 ? Stil.Art.Hinweis : Stil.Art.Fertig };
                        // jeder Zugang lässt sich hier entfernen (Owner 03.12.2026: „dass ich Zugänge löschen kann und neu anlegen kann“); neu anlegen: Adresse eintragen und anmelden
                        GoogleKontoZeile konto = k;
                        Button entfernen = new Button { Name = "google-entfernen", Text = "Entfernen", Left = 580, Top = zy, Width = 120, Height = 30, Enabled = !misst };
                        entfernen.Click += delegate { entfernenKlick(konto); };
                        kontenZeilen.Add(z); kontenZeilen.Add(entfernen); inhalt.Controls.Add(z); inhalt.Controls.Add(entfernen); zy += Math.Max(32, hoehe + 6);
                    }
                    // der Block für Git steht unter der letzten Zeile, nie über einer (bei vielen Konten oder zweizeiligen Zeilen)
                    int gitTop = Math.Max(gitOben, zy + 16);
                    gitKopf.Top = gitTop; nameRahmen.Top = gitTop + 28; gitAdresseRahmen.Top = gitTop + 28; gitSatz.Top = gitTop + 72;
                    anmeldeKnopf.Text = googleLage.Konten.Count > 0 ? "Weiteres Konto anmelden" : "Bei Google anmelden";
                    // ein Konto steht auf der Seite einmal (K1): ist die vorbelegte Adresse schon verbunden, ist das Feld leer
                    string eingabe = adresseBox.Text.Trim();
                    if (googleLage.Konten.Exists(x => string.Equals(x, eingabe, StringComparison.OrdinalIgnoreCase))) adresseBox.Text = "";
                }
                anmeldeKnopf.Enabled = !misst; dateiKnopf.Enabled = !misst; nochmalKnopf.Enabled = !misst;
                WeiterText = googleLage != null && googleLage.Konten.Count > 0 ? "Weiter" : "Später";
                weiter.Enabled = !misst;
                beschaeftigt = misst;
            };
            seitenErgebnis = delegate { return ablauf.GoogleVerbunden && !ablauf.GoogleBindFehler ? Stil.Art.Fertig : Stil.Art.Hinweis; };

            // Bildmodus: nur der Stand zum Zeigen, es wird nichts aufgerufen
            if (Bildmodus)
            {
                string bild = Environment.GetEnvironmentVariable("RW_INSTALLER_BILDER_GOOGLE") ?? "konten";
                if (bild == "pruefen") { stand.Text = "Der Installer prüft, welche Google-Zugänge dieser Rechner schon hat …"; stand.Laeuft = true; return; }
                if (bild == "zugang-fehlt" || bild == "zugang-fehlt-spaeter" || bild == "zugang-fehlt-nochmal")
                {
                    // die drei Lagen der Tabelle: kein Zugang hinterlegt (eigenes Projekt oder Später), nicht erlaubt (nur Später), Rootwork nicht erreichbar (Noch einmal oder Später)
                    googleLage = plan.OhneVerbindung ? new GoogleLage { Weg = "eigenes-projekt" }
                        : bild == "zugang-fehlt-spaeter" ? new GoogleLage { Weg = "spaeter", Satz = "Du hast nicht die Berechtigung dafür. Bitte wende dich an deinen Administrator oder Teamleiter." }
                        : bild == "zugang-fehlt-nochmal" ? new GoogleLage { Weg = "noch-einmal", Satz = "Rootwork ist von diesem Rechner aus gerade nicht erreichbar. Prüfe das Internet und versuche es noch einmal." }
                        : new GoogleLage { Weg = "eigenes-projekt", Satz = "In Rootwork ist noch kein Zugang für Mitarbeiter hinterlegt. Bitte wende dich an deinen Administrator." };
                    googleSatz = googleLage.Satz; stand.Text = "Für Google fehlt noch die Zugangsdatei des Projekts."; stand.Art = Stil.Art.Hinweis; }
                else
                {
                    googleLage = new GoogleLage { ZugangDa = true };
                    if (bild != "konten-leer")
                    {
                        // ein Konto, unter zwei Adressen gespeichert und von diesem Rechner übernommen (so zeigt die Seite es nach Harness-Paket 80)
                        string erste = vorAdresse.Length > 0 ? vorAdresse : "anna.beispiel@beispiel.example";
                        GoogleKontoZeile zeile = new GoogleKontoZeile { HerkunftArt = "uebernommen", HerkunftOrt = Path.Combine("~", ".google_workspace_mcp", "credentials"), Gut = 1 };
                        zeile.Adressen.Add(erste);
                        googleLage.Konten.Add(erste);
                        if (bild == "konten-doppelt") { zeile.Adressen.Add("anna.alt@beispiel.example"); googleLage.Konten.Add("anna.alt@beispiel.example"); zeile.Gut = 2; }
                        googleLage.Zeilen.Add(zeile);
                    }
                    stand.Text = googleLage.Konten.Count > 0 ? "Der Zugang für Google ist da. Du kannst ein weiteres Konto anmelden." : "Der Zugang für Google ist da. Melde jetzt dein Google-Konto an.";
                    stand.Art = Stil.Art.Fertig;
                }
                zeige();
                return;
            }

            Action<string, Stil.Art, bool> sage = delegate (string text, Stil.Art art, bool laeuft)
            {
                if (seitenZaehler != meineSeite || IsDisposed) return;
                stand.Text = text; stand.Art = art; stand.Laeuft = laeuft;
            };

            // ohne den Harness gibt es nichts zu verbinden: die Seite sagt es und lässt „Später“ zu
            if (!ablauf.GoogleMoeglich)
            {
                foreach (Control c in new Control[] { zugangSatz, dateiKnopf, kontenKopf, adresseRahmen, anmeldeKnopf, gitKopf, nameRahmen, gitAdresseRahmen, gitSatz }) c.Visible = false;
                sage("Google lässt sich erst verbinden, wenn der Harness da ist. Wähle „Später“; die Zusammenfassung nennt den nächsten Schritt.", Stil.Art.Hinweis, false);
                WeiterText = "Später";
                return;
            }

            Action pruefen = null;
            pruefen = delegate
            {
                misst = true; zeige();
                sage("Der Installer prüft, welche Google-Zugänge dieser Rechner schon hat …", Stil.Art.Laeuft, true);
                Thread t = new Thread(delegate ()
                {
                    GoogleLage l = ablauf.GooglePruefen(GoogleEigene());
                    Ui((MethodInvoker)delegate
                    {
                        misst = false;
                        if (seitenZaehler != meineSeite) return;
                        googleLage = l; googleSatz = l.Satz;
                        if (l.ZugangDa) sage(l.Konten.Count > 0 ? "Google ist verbunden. Du kannst ein weiteres Konto anmelden." : "Der Zugang für Google ist da. Melde jetzt dein Google-Konto an.", Stil.Art.Fertig, false);
                        else sage("Für Google fehlt noch die Zugangsdatei des Projekts.", Stil.Art.Hinweis, false);
                        zeige();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            dateiKnopf.Click += delegate
            {
                if (misst) return;
                dateiVersucht = true;
                misst = true; zeige();
                sage("Der Installer sucht die Zugangsdatei in deinem Ordner Downloads …", Stil.Art.Laeuft, true);
                Thread t = new Thread(delegate ()
                {
                    string satz;
                    bool ok = ablauf.ZugangAusDownloads(out satz);
                    Ui((MethodInvoker)delegate
                    {
                        misst = false;
                        if (seitenZaehler != meineSeite) return;
                        if (ok) { googleLage.ZugangDa = true; googleLage.Herkunft = "downloads"; googleSatz = ""; sage(satz + " Melde jetzt dein Google-Konto an.", Stil.Art.Fertig, false); }
                        else { googleSatz = satz; sage("Für Google fehlt noch die Zugangsdatei des Projekts.", Stil.Art.Hinweis, false); }
                        zeige();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            // „Noch einmal“ (nur nach einem Fehler, bei dem ein neuer Versuch helfen kann): die Abfrage läuft erneut
            nochmalKnopf.Click += delegate
            {
                if (misst) return;
                googleLage = null; googleSatz = "";
                pruefen();
            };

            // „Entfernen“ an einem Konto: nach einer Rückfrage nimmt der Installer den Zugang aus dem Harness; neu anlegen geht wieder über Adresse und „Bei Google anmelden“
            entfernenKlick = delegate (GoogleKontoZeile zeile)
            {
                if (misst || googleLage == null || zeile.Adressen.Count == 0) return;
                string konto = zeile.Adressen[0];
                DialogResult antwort = MessageBox.Show(this, "Den Google-Zugang für " + konto + (zeile.Adressen.Count > 1 ? " (auch gespeichert als " + string.Join(", ", zeile.Adressen.GetRange(1, zeile.Adressen.Count - 1).ToArray()) + ")" : "") + " aus diesem Harness entfernen?\n\nClaude Code kann in diesem Harness danach nicht mehr mit diesem Konto auf Google zugreifen. Du kannst es jederzeit wieder anmelden.", "Google-Zugang entfernen", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
                if (antwort != DialogResult.Yes) return;
                // entfernt wird das Google-Konto mit allen Adressen, unter denen der Harness es gespeichert hat
                string satz = "";
                bool alle = true;
                List<string> andere = new List<string>();
                foreach (GoogleKontoZeile z in googleLage.Zeilen) if (z != zeile) andere.AddRange(z.Adressen);
                foreach (string a in zeile.Adressen.ToArray())
                {
                    string s;
                    if (ablauf.GoogleEntfernen(a, out s, andere)) googleLage.Konten.RemoveAll(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase));
                    else { alle = false; satz = s; }
                }
                if (alle) googleLage.Zeilen.Remove(zeile);
                ablauf.GoogleKontenZahl = googleLage.Zeilen.Count; ablauf.GoogleVerbunden = googleLage.Konten.Count > 0;
                if (alle) sage("Der Zugang für " + konto + " ist entfernt. Du kannst ihn jederzeit wieder anmelden.", Stil.Art.Fertig, false);
                else sage(satz, Stil.Art.Fehler, false);
                zeige();
            };

            anmeldeKnopf.Click += delegate
            {
                if (misst) return;
                string adresse = adresseBox.Text.Trim();
                if (adresse.Length == 0) { sage("Trage die Google-Adresse ein, die du verbinden möchtest.", Stil.Art.Hinweis, false); return; }
                misst = true; zeige();
                sage("Dein Browser öffnet sich. Bestätige dort die Zugriffe für Google; dafür hast du 10 Minuten. Erst danach ist das Konto verbunden.", Stil.Art.Laeuft, true);
                Thread t = new Thread(delegate ()
                {
                    string satz;
                    bool ok = ablauf.GoogleAnmelden(adresse, out satz);
                    bool binden = ok && ablauf.GoogleBinden();
                    // die Zeilen neu bilden: die angemeldete Adresse kann zu einem Konto gehören, das schon unter einer anderen Adresse dasteht
                    GoogleLage neu = null;
                    if (ok)
                    {
                        neu = new GoogleLage { ZugangDa = true, Herkunft = googleLage.Herkunft, Konten = new List<string>(googleLage.Konten) };
                        if (!neu.Konten.Exists(x => string.Equals(x, adresse, StringComparison.OrdinalIgnoreCase))) neu.Konten.Add(adresse);
                        ablauf.GoogleZeilenBilden(neu);
                    }
                    Ui((MethodInvoker)delegate
                    {
                        misst = false;
                        if (seitenZaehler != meineSeite) return;
                        if (ok)
                        {
                            googleLage.Konten = neu.Konten; googleLage.Zeilen = neu.Zeilen;
                            ablauf.GoogleKontenZahl = googleLage.Zeilen.Count; ablauf.GoogleVerbunden = true;
                            adresseBox.Text = "";
                            sage(binden ? "Google ist verbunden. Du kannst ein weiteres Konto anmelden." : "Das Konto ist angemeldet. Der Eintrag für Claude Code ließ sich nicht schreiben; die Zusammenfassung nennt den nächsten Schritt.", binden ? Stil.Art.Fertig : Stil.Art.Hinweis, false);
                        }
                        else sage(satz, Stil.Art.Fehler, false);
                        zeige();
                    });
                });
                t.IsBackground = true; t.Start();
            };

            // Name und Adresse für Git: kennt Rootwork beides, trägt der Installer sie von selbst ein, ohne zu fragen (Prüfliste K8)
            if (!gitFertig && vorName.Length > 0 && vorAdresse.Length > 0 && ablauf.GitStand != "ok")
            {
                Thread g = new Thread(delegate ()
                {
                    string satz;
                    bool ok = ablauf.GitIdentitaetEintragen(vorName, vorAdresse, out satz);
                    Ui((MethodInvoker)delegate { gitFertig = ok; });
                });
                g.IsBackground = true; g.Start();
            }
            if (googleLage == null) pruefen();
            else
            {
                // wer zurückkehrt, sieht den Stand von vorher; geprüft wird nicht noch einmal
                if (googleLage.ZugangDa) sage(googleLage.Konten.Count > 0 ? "Google ist verbunden. Du kannst ein weiteres Konto anmelden." : "Der Zugang für Google ist da. Melde jetzt dein Google-Konto an.", Stil.Art.Fertig, false);
                else sage("Für Google fehlt noch die Zugangsdatei des Projekts.", Stil.Art.Hinweis, false);
                zeige();
            }
        }

        /// <summary>„Weiter“ auf der Seite „Google verbinden“: fehlt noch die Git-Identität (Rootwork kannte den Namen nicht), trägt der Installer sie jetzt mit der Eingabe der Person ein; ein falscher Name hält die Person hier an. Danach die nächste Seite.</summary>
        void GoogleWeiter()
        {
            if (!ablauf.GoogleMoeglich && !Bildmodus) { Vor(Naechste(SGoogle)); return; }
            if (!gitFertig && ablauf.GitStand != "ok")
            {
                string name = "", adresse = "";
                foreach (Control c in inhalt.Controls)
                {
                    Feldrahmen f = c as Feldrahmen;
                    if (f == null) continue;
                    if (f.Feld.Name == "git-name") name = f.Feld.Text.Trim();
                    if (f.Feld.Name == "git-adresse") adresse = f.Feld.Text.Trim();
                }
                gitNameWert = name;
                if (name.Length > 0 || adresse.Length > 0)
                {
                    string satz;
                    if (ablauf.GitIdentitaetEintragen(name, adresse, out satz)) gitFertig = true;
                    else if (ablauf.GitStand == "name-fehlt" && name.Length > 0) { Rueckfrage.Meldung(this, "Dein Name in Git", satz); return; }
                    else ablauf.Log("Git-Identität nicht eingetragen: " + ablauf.GitStand, false);
                }
                else ablauf.GitStand = "name-fehlt";
            }
            Vor(Naechste(SGoogle));
        }
    }
}
