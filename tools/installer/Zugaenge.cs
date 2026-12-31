// issue-166, Nachtrag 03.12.2026 (C23, docs/packages/issue-166/OWNER.md): die Seite „Was schon im Harness liegt“ des Windows-Installers. Sprachstand C# 5.
// Owner 03.12.2026: „wenn da zusätzlich der firmen git und supabase und vercel und alles drinne lag auch und claude dann wurde das nicht angezeigt“; „das ist doch bei allen wegen so???“;
// auf die Varianten A (nur zeigen), B (so lassen) und C (zeigen und je Zugang behalten oder entfernen): „c inkludiert a richtig? dann c.“
// In jedem Weg zeigt der Installer jeden Zugang im Harness-Ordner; jeden, den dieser Lauf nicht selbst einrichtet, kann die Person entfernen (nichts ist vorgewählt, was sie nicht anhakt, bleibt).
// Welche Anmeldungen ein Konto hat, meldet der Harness selbst (`konto status`, dieselbe Messung wie der Hinweis zu Beginn einer Sitzung); der Installer baut das nicht nach (Regeln A2 und A8).
// Er liest dazu nur Namen: das GitHub-Konto aus der Zeile `user:` von hosts.yml, die Google-Adressen aus den Dateinamen, die Zugänge einzelner Projekte aus den Namen in .secrets. Nie einen Wert.
// Entfernen löscht nur die Kopie im Harness-Ordner (.accounts\<Konto>\<Ordner des Programms> oder .secrets\<Name>): nichts außerhalb, kein Widerruf bei Google oder GitHub (das Google-Projekt der Firma
// teilt sich Rootwork mit dem Harness, ein Widerruf könnte die Anmeldung desselben Kontos in Rootwork treffen), nichts in Rootwork. Ins Protokoll kommen nur Kennungen (Konto/Programm, Projektname), nie eine Adresse.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace RootworkInstaller
{
    /// <summary>Ein Zugang im Harness-Ordner: eine Anmeldung eines Programms in einem Konto oder der Zugang eines einzelnen Projekts (.secrets).</summary>
    public class Zugang
    {
        /// <summary>Die Kennung: &lt;Konto&gt;/&lt;Programm&gt; oder projekt/&lt;Name&gt;.</summary>
        public string Id = "";
        /// <summary>Das Konto im Harness (person, agent, …); leer beim Zugang eines Projekts.</summary>
        public string Konto = "";
        /// <summary>Die Kennung des Programms im Register des Harness (gh, vercel, workspace-mcp, …); „projekt“ beim Zugang eines Projekts.</summary>
        public string Programm = "";
        public string Name = "";
        /// <summary>Wer angemeldet ist, soweit der Installer es aus Namen liest: das GitHub-Konto, die Google-Adressen; sonst leer.</summary>
        public string Kennung = "";
        public string Pfad = "";
        /// <summary>Der Ordner des Kontos, den der Harness meldet (nur innerhalb davon wird gelöscht); leer beim Zugang eines Projekts.</summary>
        public string KontoOrdner = "";
        /// <summary>Richtet dieser Lauf den Zugang selbst ein? Dann bietet die Seite kein Entfernen an.</summary>
        public bool Fest;
        /// <summary>Liegt der Ordner nicht im Harness-Ordner (oder führt eine Verknüpfung hinaus)? Dann entfernt der Installer ihn nie und bietet es auch nicht an.</summary>
        public bool Draussen;
        public bool Waehlbar { get { return !Fest && !Draussen; } }
        public string Satz = "";
        public string Bereich { get { return Konto.Length > 0 ? "Konto " + Konto : "Projekte"; } }
    }

    public partial class Ablauf
    {
        /// <summary>Die Seite „Was schon im Harness liegt“ wurde gezeigt: nur dann nennt die Zusammenfassung, was bleibt und was entfernt ist.</summary>
        public bool ZugaengeGefragt;
        /// <summary>Was die Seite zuletzt gelesen hat.</summary>
        public List<Zugang> Zugaenge = new List<Zugang>();
        /// <summary>Ein Satz, wenn sich nicht lesen ließ, was im Harness liegt; sonst leer.</summary>
        public string ZugaengeFehler = "";
        /// <summary>Was die Person entfernen ließ (Kennungen), und was sich nicht ganz entfernen ließ.</summary>
        public readonly List<string> ZugaengeEntfernt = new List<string>();
        public readonly List<string> ZugaengeNichtEntfernt = new List<string>();
        readonly Dictionary<string, string> zugangNamen = new Dictionary<string, string>();
        /// <summary>Die Namen entfernter Zugänge, gemerkt beim Entfernen: liest die Seite nach „Zurück“ neu, stehen sie nicht mehr in der Liste, die Zusammenfassung nennt sie trotzdem beim Namen.</summary>
        readonly Dictionary<string, string> entfernteNamen = new Dictionary<string, string>();

        public const string SatzZugaengeUnlesbar = "Welche Zugänge schon im Harness liegen, ließ sich nicht lesen. Starte den Installer noch einmal; die Seite „Was schon im Harness liegt“ zeigt sie dann.";

        /// <summary>Die Namen der Programme in der Sprache der Oberfläche; ein Programm, das hier fehlt, heißt wie im Register des Harness.</summary>
        static readonly Dictionary<string, string> ProgrammNamen = new Dictionary<string, string>
        {
            { "gh", "GitHub" }, { "git", "Name und Adresse für Git" }, { "claude", "Claude" }, { "vercel", "Vercel" }, { "supabase", "Supabase" },
            { "gcloud", "Google Cloud (gcloud)" }, { "gam", "Google-Verwaltung (GAM)" }, { "workspace-mcp", "Google für Claude" }, { "dashboard-google", "Google im Dashboard" },
            { "rootwork", "Zugang zu Rootwork" }, { "rootwork-ki", "Verbindung zu Rootwork" }, { "codex", "Codex" }, { "npm", "npm" }, { "docker", "Docker" }, { "gemini", "Gemini" },
            { "huggingface", "Hugging Face" }, { "rclone", "rclone" }, { "netlify", "Netlify" }, { "stripe", "Stripe" }
        };

        public static string ProgrammName(string programm)
        {
            string n;
            return ProgrammNamen.TryGetValue(programm ?? "", out n) ? n : (programm ?? "");
        }

        /// <summary>Richtet dieser Lauf den Zugang selbst ein? GitHub, Git und Claude im Konto dieses Laufs immer; Google für Claude bei einer Person (die Seite „Google verbinden“ verwaltet es);
        /// die Verbindung zu Rootwork und ihr Zugang außer im privaten Weg (dort gibt es keine Verbindung); das Agentenkonto einer Person (die Seite „Agentenkonto“).</summary>
        public bool ZugangFest(string konto, string programm)
        {
            if (konto == KontoName)
            {
                if (programm == "gh" || programm == "git" || programm == "claude") return true;
                if (programm == "workspace-mcp" && Plan != null && !Plan.IstFirma) return true;
                if ((programm == "rootwork-ki" || programm == "rootwork") && !Privat) return true;
            }
            return AgentkontoGefragt && konto == AgentkontoSlug && programm == "gh";
        }

        /// <summary>Programme ohne eigene Anmeldung (im Register mit belegVon oder Beleg „keine“, zum Beispiel anthropic, das die Anmeldung von claude teilt): sie stehen nicht einzeln da.</summary>
        HashSet<string> ProgrammeOhneEigeneAnmeldung()
        {
            HashSet<string> r = new HashSet<string>(StringComparer.Ordinal);
            try
            {
                string datei = HarnessKern(HarnessWurzel, "accounts", "register.json");
                Dictionary<string, object> d = File.Exists(datei) ? JsonAus(File.ReadAllText(datei, Encoding.UTF8)) : null;
                Dictionary<string, object> clis = d != null && d.ContainsKey("clis") ? d["clis"] as Dictionary<string, object> : null;
                if (clis != null)
                    foreach (KeyValuePair<string, object> e in clis)
                    {
                        Dictionary<string, object> c = e.Value as Dictionary<string, object>;
                        Dictionary<string, object> beleg = c != null && c.ContainsKey("beleg") ? c["beleg"] as Dictionary<string, object> : null;
                        if (c == null || Zeichen(c, "belegVon").Length > 0 || Zeichen(beleg, "art") == "keine") r.Add(e.Key);
                        if (c != null && !ProgrammNamen.ContainsKey(e.Key) && Zeichen(c, "titel").Length > 0) zugangNamen[e.Key] = Zeichen(c, "titel");
                    }
            }
            catch (Exception) { }
            if (r.Count == 0) { r.Add("anthropic"); r.Add("shopify"); }
            return r;
        }

        /// <summary>Liest, was im Harness-Ordner liegt: je Konto die Anmeldungen, die der Harness meldet (das Konto dieses Laufs zuerst), danach die Zugänge einzelner Projekte. Ändert nichts.</summary>
        public List<Zugang> ZugaengeLesen()
        {
            ZugaengeFehler = "";
            List<Zugang> r = new List<Zugang>();
            HarnessAntwort antwort = HarnessBefehl("Zugänge im Harness lesen", "konto status", 60000);
            Dictionary<string, object> konten = antwort.Ok && antwort.Daten.ContainsKey("konten") ? antwort.Daten["konten"] as Dictionary<string, object> : null;
            if (konten == null) ZugaengeFehler = SatzZugaengeUnlesbar;
            else
            {
                HashSet<string> ohne = ProgrammeOhneEigeneAnmeldung();
                List<string> namen = new List<string>(konten.Keys);
                string lauf0 = KontoName;
                namen.Sort(delegate (string a, string b) { return a == lauf0 ? (b == lauf0 ? 0 : -1) : (b == lauf0 ? 1 : string.CompareOrdinal(a, b)); });
                foreach (string konto in namen)
                {
                    Dictionary<string, object> k = konten[konto] as Dictionary<string, object>;
                    if (k == null || !Regex.IsMatch(konto, "^[a-z0-9][a-z0-9-]{0,39}$")) continue;
                    string kontoOrdner = Zeichen(k, "ordner");
                    foreach (object o in Liste(k.ContainsKey("clis") ? k["clis"] : null))
                    {
                        Dictionary<string, object> c = o as Dictionary<string, object>;
                        if (c == null || !(c.ContainsKey("angemeldet") && c["angemeldet"] is bool && (bool)c["angemeldet"])) continue;
                        string programm = Zeichen(c, "cli"), ordner = Zeichen(c, "ordner");
                        if (programm.Length == 0 || ordner.Length == 0 || ohne.Contains(programm)) continue;
                        Zugang z = new Zugang { Id = konto + "/" + programm, Konto = konto, Programm = programm, Pfad = ordner, KontoOrdner = kontoOrdner, Fest = ZugangFest(konto, programm) };
                        z.Draussen = !ZugangImHarness(z);
                        string titel;
                        z.Name = ProgrammNamen.ContainsKey(programm) ? ProgrammNamen[programm] : (zugangNamen.TryGetValue(programm, out titel) ? titel : programm);
                        if (programm == "gh") z.Kennung = GhHostsKonto(ordner);
                        if (programm == "workspace-mcp") z.Kennung = GoogleAdressenImOrdner(ordner);
                        string wer = z.Kennung.Length == 0 ? "Angemeldet." : programm == "workspace-mcp" ? z.Kennung + "." : "Angemeldet als " + z.Kennung + ".";
                        z.Satz = wer + (z.Fest ? (programm == "workspace-mcp" ? " Verwaltest du auf der Seite „Google verbinden“; hier bleibt es." : " Richtet der Installer in diesem Lauf ein; bleibt.") : z.Draussen ? SatzDraussen : "");
                        r.Add(z);
                    }
                }
            }
            // die Zugänge einzelner Projekte: nur die Namen in .secrets (wie der Hinweis zu Beginn einer Sitzung)
            try
            {
                string geheim = Path.Combine(HarnessWurzel, ".secrets");
                if (HarnessWurzel.Length > 0 && Directory.Exists(geheim))
                {
                    List<string> eintraege = new List<string>(Directory.GetFileSystemEntries(geheim));
                    eintraege.Sort(StringComparer.OrdinalIgnoreCase);
                    foreach (string p in eintraege)
                    {
                        string name = Path.GetFileName(p);
                        if (name.Length == 0 || name.StartsWith(".", StringComparison.Ordinal)) continue;
                        Zugang z = new Zugang { Id = "projekt/" + name, Programm = "projekt", Name = name, Pfad = p };
                        z.Draussen = !ZugangImHarness(z);
                        z.Satz = "Zugang eines einzelnen Projekts." + (z.Draussen ? SatzDraussen : "");
                        r.Add(z);
                    }
                }
            }
            catch (Exception) { }
            return r;
        }

        /// <summary>Die Google-Adressen aus den Dateinamen im Ordner des Google-Connectors (&lt;Adresse&gt;.json, wie der Harness sie anlegt); nie ein Inhalt.</summary>
        static string GoogleAdressenImOrdner(string ordner)
        {
            List<string> r = new List<string>();
            try
            {
                foreach (string p in Directory.GetFiles(ordner, "*.json"))
                {
                    string n = Path.GetFileName(p);
                    if (Regex.IsMatch(n, "^[^@\\\\/]+@[^@\\\\/]+\\.json$")) r.Add(n.Substring(0, n.Length - 5));
                }
            }
            catch (Exception) { }
            r.Sort(StringComparer.OrdinalIgnoreCase);
            return string.Join(", ", r.ToArray());
        }

        public const string SatzDraussen = " Liegt nicht im Harness-Ordner; der Installer lässt es, wie es ist.";

        /// <summary>Liegt der Zugang im Ordner dieses Harness, und zwar genau eine Ebene unter &lt;Harness&gt;\.accounts\&lt;Konto&gt; (der Ordner, den der Harness für das Konto meldet, muss genau dieser sein)
        /// oder direkt in &lt;Harness&gt;\.secrets? Ist einer der Ordner auf dem Weg dorthin eine Verknüpfung (Junction, Link), gilt der Zugang als draußen: der Pfad sähe dann innen aus, das Löschen träfe aber etwas außerhalb.
        /// Nur was hier wahr ist, löscht der Installer.</summary>
        bool ZugangImHarness(Zugang z)
        {
            try
            {
                string w = Path.GetFullPath(HarnessWurzel).TrimEnd('\\', '/');
                if (w.Length < 4 || z.Pfad.Length == 0) return false;
                string p = Path.GetFullPath(z.Pfad).TrimEnd('\\', '/');
                List<string> kette = new List<string>();
                if (z.Konto.Length > 0)
                {
                    if (!Regex.IsMatch(z.Konto, "^[a-z0-9][a-z0-9-]{0,39}$") || z.KontoOrdner.Length == 0) return false;
                    string konten = Path.Combine(w, KontenOrdnerName);
                    string konto = Path.Combine(konten, z.Konto);
                    if (!string.Equals(Path.GetFullPath(z.KontoOrdner).TrimEnd('\\', '/'), konto, StringComparison.OrdinalIgnoreCase)) return false;
                    kette.Add(konten); kette.Add(konto);
                }
                else kette.Add(Path.Combine(w, ".secrets"));
                string basis = kette[kette.Count - 1];
                if (!p.StartsWith(basis + "\\", StringComparison.OrdinalIgnoreCase)) return false;
                // genau eine Ebene unter dem Konto oder unter .secrets: nie das Konto selbst und nie etwas tiefer Liegendes
                if (p.Substring(basis.Length + 1).IndexOfAny(new char[] { '\\', '/' }) >= 0) return false;
                // keine Verknüpfung auf dem Weg: .accounts, der Ordner des Kontos, .secrets (die Wurzel selbst ist der Harness, wohin sie auch zeigt; der Zugang selbst darf eine sein, LoescheBaum entfernt dann nur die Verknüpfung)
                foreach (string d in kette)
                {
                    if (!Directory.Exists(d)) return false;
                    if ((File.GetAttributes(d) & FileAttributes.ReparsePoint) != 0) return false;
                }
                return true;
            }
            catch (Exception) { return false; }
        }

        /// <summary>Entfernt die gewählten Zugänge aus dem Harness-Ordner (Kennungen aus ZugaengeLesen); ein Zugang, den dieser Lauf einrichtet, oder einer außerhalb des Harness-Ordners bleibt immer.</summary>
        public void ZugaengeEntfernen(List<string> ids)
        {
            foreach (string id in ids)
            {
                Zugang z = Zugaenge.Find(x => x.Id == id);
                if (z == null || ZugaengeEntfernt.Contains(id)) continue;
                // die Prüfung läuft hier noch einmal (zwischen Lesen und Entfernen kann sich der Ordner geändert haben)
                bool drin = ZugangImHarness(z);
                if (z.Fest || !drin) { Log("Zugang aus dem Harness entfernen (" + id + ") -> " + (z.Fest ? "bleibt, dieser Lauf richtet ihn ein" : "bleibt, liegt nicht im Harness-Ordner"), false); continue; }
                entfernteNamen[id] = ZugangKurz(id);
                bool ok = Deinstallation.LoescheBaum(z.Pfad);
                Log("Zugang aus dem Harness entfernen (" + id + ") -> " + (ok ? "entfernt" : "nicht ganz entfernt"), false);
                if (ok) { ZugaengeEntfernt.Add(id); ZugaengeNichtEntfernt.Remove(id); }
                else if (!ZugaengeNichtEntfernt.Contains(id)) ZugaengeNichtEntfernt.Add(id);
            }
        }

        string ZugangKurz(string id)
        {
            string gemerkt;
            if (entfernteNamen.TryGetValue(id, out gemerkt)) return gemerkt;
            Zugang z = Zugaenge.Find(x => x.Id == id);
            if (z == null) return id;
            return z.Konto.Length > 0 ? z.Name + " (" + z.Bereich + ")" : "Projekt " + z.Name;
        }

        /// <summary>Die Zeilen der Zusammenfassung: was entfernt ist, was außer den Zugängen dieses Laufs im Harness bleibt, was sich nicht entfernen ließ (mit dem nächsten Schritt). Nur Namen, keine Adresse.</summary>
        public List<string> ZugaengeEndeZeilen()
        {
            List<string> r = new List<string>();
            if (!ZugaengeGefragt) return r;
            // ließ sich der Stand der Konten nicht lesen, steht der Satz zuerst; was die Person trotzdem entfernen ließ (Zugänge einzelner Projekte), steht danach
            if (ZugaengeFehler.Length > 0) r.Add(ZugaengeFehler);
            List<string> entfernt = new List<string>(), bleiben = new List<string>(), nicht = new List<string>(), draussen = new List<string>();
            foreach (string id in ZugaengeEntfernt) entfernt.Add(ZugangKurz(id));
            foreach (string id in ZugaengeNichtEntfernt) nicht.Add(ZugangKurz(id));
            foreach (Zugang z in Zugaenge)
            {
                if (z.Fest || ZugaengeEntfernt.Contains(z.Id) || ZugaengeNichtEntfernt.Contains(z.Id)) continue;
                if (z.Draussen) draussen.Add(ZugangKurz(z.Id)); else bleiben.Add(ZugangKurz(z.Id));
            }
            if (entfernt.Count > 0) r.Add("Aus dem Harness entfernt: " + string.Join(", ", entfernt.ToArray()) + ".");
            if (nicht.Count > 0) r.Add("Nicht ganz entfernt: " + string.Join(", ", nicht.ToArray()) + ". Schließe die Programme, die sie benutzen, und starte den Installer noch einmal.");
            if (bleiben.Count > 0) r.Add("Außerdem liegen im Harness: " + string.Join(", ", bleiben.ToArray()) + ".");
            if (draussen.Count > 0) r.Add("Nicht im Harness-Ordner, darum unberührt: " + string.Join(", ", draussen.ToArray()) + ".");
            return r;
        }
    }
}
