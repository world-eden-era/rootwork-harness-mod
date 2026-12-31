// issue-166, Plan I4 und I5 (docs/packages/issue-166/design/plan.md): die Liste dessen, was der Installer installiert hat, und das Deinstallieren ohne Oberfläche (die Seiten dazu stehen in Oberflaeche.cs; der Prüfmodus --auto ruft dieselben Schritte).
// Owner 27.11.2026: „…möchtest du den Harness installieren, aktualisieren oder deinstallieren? … Und beim Deinstallieren dann auch schön Checkliste, ob er die Tools vom PC auch gleich mit deinstallieren soll. … dass alles in einem Ordner liegt. Das macht das Deinstallieren natürlich wesentlich einfacher.“
// Was der Installer tut (Reihenfolge fest): die Verbindung dieses Harness beenden (nur beenden, nichts löschen), die geplanten Aufgaben seines Agenten entfernen und den Harness über das uninstall abmelden, das in ihm selbst liegt (ohne Netz und ohne GitHub-Anmeldung;
// vorher legt der Installer eine Marke in den Ordner, an der ein späterer Lauf den Rest erkennt, falls das Entfernen abbricht),
// erst danach die Verbindung dieses Rechners auf diesem Rechner trennen (`unpair` des Hilfsprogramms, es nimmt auch den Autostart weg; in Rootwork trennt die Person den Rechner selbst, einen anderen Weg gibt es nicht), die gewählten Werkzeuge entfernen, zuletzt die Dateien des Harness löschen.
// Unter Windows und auf dem Mac bleibt dasselbe liegen (Owner 24.12.2026: „ALLES AUSSER USER PROJECTS UND ZUGÄNGE LÖSCHEN“): die Anmeldungen (.accounts), die Schlüssel eigener Vorhaben (.secrets), die Projekte (user-projects) und die Sicherung des alten Harness aus dem Umstellen; das Ende sagt, wo.
// In user-projects fällt nur weg, was die Person ausdrücklich als Projekt (Ordner mit Namen) gewählt hat; lose Dateien und Ordner mit Punkt bleiben immer.
// Nichts wird vorgewählt; ein Werkzeug, von dem der Installer nicht weiß, ob er es installiert hat, bleibt stehen, solange die Person es nicht wählt. Gelöscht wird nur, was der Installer selbst kennt (Orte aus der Liste, nur unter den Orten, die er selbst anlegt). Sprachstand C# 5.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace RootworkInstaller
{
    /// <summary>Ein Eintrag der Liste dessen, was der Installer installiert hat (Form: design/schnittstelle-installerliste.md).</summary>
    public class ListenEintrag
    {
        public string Art = "werkzeug", Id = "", Name = "", Zustand = "", Version = "", System = "windows", Zeit = "";
        public List<string> Orte = new List<string>();
    }

    /// <summary>Die Liste &lt;Harness&gt;\runtime\installer\installiert.json: lesen, zusammenführen, schreiben. Ein Eintrag bleibt, wie er zuerst geschrieben wurde; nur „vorhanden“ darf durch „installiert“ ersetzt werden (ein zweiter Lauf findet, was der erste installiert hat, als „vorhanden“ vor und darf es nie zurückstufen).</summary>
    public static class Installierliste
    {
        public const string Datei = "installiert.json";
        static readonly Regex IdForm = new Regex("^[a-z0-9][a-z0-9-]{0,39}\\z");

        public static string Pfad(string harness) { return Path.Combine(harness, "runtime", "installer", Datei); }

        /// <summary>Wohin der offizielle Weg von Anthropic Claude Code legt (`claude.exe install`): der Befehl und der Ordner mit den Fassungen. Beides liegt im Benutzerordner, nie im Harness.</summary>
        public static string[] ClaudeOrte()
        {
            string profil = Environment.GetEnvironmentVariable("USERPROFILE") ?? "";
            return new string[] { Path.Combine(profil, ".local", "bin", "claude.exe"), Path.Combine(profil, ".local", "share", "claude") };
        }

        static string Text(Dictionary<string, object> d, string schluessel)
        {
            object v;
            return d.TryGetValue(schluessel, out v) && v != null ? Convert.ToString(v) : "";
        }

        /// <summary>Liest die Liste. Fehlt die Datei, ist sie leer (jedes Werkzeug heißt dann „unbekannt“). Ist sie nicht lesbar, ist unlesbar gesetzt und die Liste leer; ein einzelner Eintrag in falscher Form wird übersprungen.</summary>
        public static List<ListenEintrag> Lese(string harness, out bool unlesbar)
        {
            unlesbar = false;
            List<ListenEintrag> liste = new List<ListenEintrag>();
            string datei = Pfad(harness);
            if (!File.Exists(datei)) return liste;
            try
            {
                Dictionary<string, object> d = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 }.DeserializeObject(File.ReadAllText(datei, Encoding.UTF8).TrimStart('\uFEFF')) as Dictionary<string, object>;
                object eintraege;
                if (d == null || !d.TryGetValue("eintraege", out eintraege) || eintraege is string || !(eintraege is System.Collections.IEnumerable)) { unlesbar = true; return liste; }
                foreach (object o in (System.Collections.IEnumerable)eintraege)
                {
                    Dictionary<string, object> e = o as Dictionary<string, object>;
                    if (e == null) continue;
                    ListenEintrag l = new ListenEintrag();
                    l.Art = Text(e, "art"); l.Id = Text(e, "id"); l.Name = Text(e, "name"); l.Zustand = Text(e, "zustand"); l.Version = Text(e, "version"); l.Zeit = Text(e, "zeit");
                    l.System = Text(e, "system").Length > 0 ? Text(e, "system") : "windows";
                    object orte;
                    if (e.TryGetValue("orte", out orte) && !(orte is string) && orte is System.Collections.IEnumerable)
                        foreach (object ort in (System.Collections.IEnumerable)orte) { string s = Convert.ToString(ort); if (!string.IsNullOrEmpty(s)) l.Orte.Add(s); }
                    if (l.Art != "werkzeug" && l.Art != "autostart" && l.Art != "aufgabe") continue;
                    if (l.Zustand != "installiert" && l.Zustand != "vorhanden") continue;
                    if (!IdForm.IsMatch(l.Id)) continue;
                    if (l.Name.Length == 0) l.Name = l.Id;
                    liste.Add(l);
                }
            }
            catch (Exception) { unlesbar = true; liste.Clear(); }
            return liste;
        }

        static string Json(string s) { return new JavaScriptSerializer().Serialize(s ?? ""); }

        /// <summary>Ein Eintrag als eine Zeile JSON (die Form der Datei: ein Eintrag je Zeile, damit sie sich auch ohne JSON-Werkzeug anhängen und lesen lässt).</summary>
        public static string Zeile(ListenEintrag e)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"art\":").Append(Json(e.Art)).Append(",\"id\":").Append(Json(e.Id)).Append(",\"name\":").Append(Json(e.Name)).Append(",\"zustand\":").Append(Json(e.Zustand)).Append(",\"version\":").Append(Json(e.Version)).Append(",\"orte\":[");
            for (int i = 0; i < e.Orte.Count; i++) { if (i > 0) sb.Append(','); sb.Append(Json(e.Orte[i])); }
            sb.Append("],\"system\":").Append(Json(e.System)).Append(",\"zeit\":").Append(Json(e.Zeit)).Append('}');
            return sb.ToString();
        }

        /// <summary>Führt die neuen Einträge mit der Datei zusammen und schreibt sie (zuerst in eine Datei .neu, dann umbenannt). Eine unlesbare Datei ersetzt der Installer nie still: sie bleibt als installiert.json.alt-&lt;Zeit&gt; daneben liegen.</summary>
        public static void FuehreZusammen(string harness, List<ListenEintrag> neu)
        {
            bool unlesbar;
            List<ListenEintrag> liste = Lese(harness, out unlesbar);
            string datei = Pfad(harness);
            Directory.CreateDirectory(Path.GetDirectoryName(datei));
            if (unlesbar && File.Exists(datei)) File.Move(datei, datei + ".alt-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss"));
            foreach (ListenEintrag n in neu)
            {
                int i = liste.FindIndex(x => x.Art == n.Art && x.Id == n.Id);
                if (i < 0) liste.Add(n);
                else if (liste[i].Zustand == "vorhanden" && n.Zustand == "installiert") liste[i] = n;
            }
            StringBuilder sb = new StringBuilder();
            sb.Append("{\n  \"schema\": 1,\n  \"eintraege\": [\n");
            for (int i = 0; i < liste.Count; i++) sb.Append("    ").Append(Zeile(liste[i])).Append(i + 1 < liste.Count ? ",\n" : "\n");
            sb.Append("  ]\n}\n");
            string zwischen = datei + ".neu";
            File.WriteAllText(zwischen, sb.ToString(), new UTF8Encoding(false));
            if (File.Exists(datei)) File.Delete(datei);
            File.Move(zwischen, datei);
        }
    }

    /// <summary>Eine Zeile der Checkliste der Werkzeuge beim Deinstallieren.</summary>
    public class WerkzeugZeile
    {
        public string Id = "", Name = "", Herkunft = "unbekannt", Version = "", Satz = "", Winget = "";
        public bool Waehlbar;
        public List<string> Orte = new List<string>();

        /// <summary>Das Wort an der Zeile (die kleine Marke rechts): wie die Person es liest.</summary>
        public string HerkunftWort { get { return Herkunft == "installiert" ? "vom Installer installiert" : (Herkunft == "vorhanden" ? "war schon da" : "unbekannt"); } }
    }

    /// <summary>Ein eigenes Projekt der Person (ein Ordner unter user-projects) mit dem Stand seiner Sicherung.</summary>
    public class ProjektZeile
    {
        public string Name = "", Ordner = "", Satz = "";
        /// <summary>Es gibt Arbeit, die nirgends sonst liegt (Änderungen ohne Sicherung, Stände nur auf diesem Rechner, kein Git) oder der Installer konnte es nicht prüfen.</summary>
        public bool Ungesichert;
    }

    /// <summary>Das Ende des Deinstallierens: ein Kopfsatz, was nicht geklappt hat, was entfernt ist und was geblieben ist. Nie ein Befehl für die Person.</summary>
    public class DeinErgebnis
    {
        public bool Alles;
        public string Kopf = "";
        public List<string> Zeilen = new List<string>();
        public List<string> Info = new List<string>();
        public string Protokoll = "";
    }

    /// <summary>Das Deinstallieren eines Harness (ohne Oberfläche). Der Ablauf bringt die Hilfen mit (Befehle starten, Protokoll, Zustandsordner); er ist auf den gefundenen Harness-Ordner eingestellt.</summary>
    public class Deinstallation
    {
        readonly Ablauf a;
        readonly bool probe;
        public readonly string Ordner;
        List<ListenEintrag> liste;
        bool listeUnlesbar;
        Dictionary<string, Rezept> rezepte;
        // was die Person gewählt hat (gemerkt in Schritte, gebraucht für das Ende)
        List<WerkzeugZeile> gewaehlteWerkzeuge = new List<WerkzeugZeile>();
        List<string> geloeschteProjekte = new List<string>();
        List<string> gebliebeneProjekte = new List<string>();
        /// <summary>Wie viele Dateien und Ordner in user-projects keine gewählten Projekte waren und darum geblieben sind (lose Dateien, Ordner mit Punkt).</summary>
        int uebrigeEintraege;
        string protokollDatei = "";

        class Rezept { public string Name = "", Art = "", Winget = ""; }

        static readonly Regex WingetForm = new Regex("^[A-Za-z0-9][A-Za-z0-9._+-]{0,99}\\z");
        public const string SatzRootwork = "In Rootwork steht dieser Rechner noch in der Liste. Trenne ihn dort unter Einstellungen › Meine Verbindungen › Lokale KI und Harness (in der Zeile dieses Rechners auf „Trennen“).";

        public Deinstallation(Ablauf ablauf, string harnessOrdner, bool imPruefmodus)
        {
            a = ablauf;
            probe = imPruefmodus;
            Ordner = harnessOrdner.TrimEnd('\\', '/');
            // eine Laufwerkswurzel („C:\“) behält ihren Schrägstrich: „C:“ allein hieße der aktuelle Ordner dieses Laufwerks
            if (Ordner.Length == 2 && Ordner[1] == ':') Ordner += "\\";
            // git und die mitgebrachten Werkzeuge stehen im Suchpfad dieses Prozesses (nur was es gibt)
            a.WerkzeugPfadAnreichern();
            liste = Installierliste.Lese(Ordner, out listeUnlesbar);
        }

        // ---- was verschwindet

        string Konten { get { return Path.Combine(Ordner, Ablauf.KontenOrdnerName); } }

        /// <summary>Wo der Harness Anmeldungen führt: je Konto die Ordner, die es gibt (GitHub, Claude, Google). Nur die Namen der Dienste, nie ein Konto oder ein Wert.</summary>
        public List<string> Anmeldungen()
        {
            List<string> r = new List<string>();
            bool gh = false, claude = false, google = false;
            try
            {
                if (Directory.Exists(Konten))
                    foreach (string k in Directory.GetDirectories(Konten))
                    {
                        if (Ablauf.GhBelegt(Path.Combine(k, "gh"))) gh = true;
                        if (File.Exists(Path.Combine(k, "claude", ".credentials.json"))) claude = true;
                        string g = Path.Combine(k, "google-workspace");
                        if (Directory.Exists(g) && Directory.GetFileSystemEntries(g).Length > 0) google = true;
                    }
            }
            catch (Exception) { }
            if (gh) r.Add("GitHub"); if (claude) r.Add("Claude"); if (google) r.Add("Google");
            return r;
        }

        /// <summary>Die Zustandsordner der Verbindung dieses Harness (.accounts\&lt;Konto&gt;\rootwork-ki).</summary>
        public List<string> ZustandsOrdner()
        {
            List<string> r = new List<string>();
            try
            {
                if (Directory.Exists(Konten))
                    foreach (string k in Directory.GetDirectories(Konten)) { string ki = Path.Combine(k, "rootwork-ki"); if (Directory.Exists(ki)) r.Add(ki); }
            }
            catch (Exception) { }
            return r;
        }

        static bool HatInhalt(string ordner)
        {
            try { return Directory.Exists(ordner) && Directory.GetFileSystemEntries(ordner).Length > 0; }
            catch (Exception) { return false; }
        }

        /// <summary>Die Sätze der Seite „Das wird entfernt“, jedes Ding einzeln: der Harness im Ordner, die Laufzeitdaten, die Verbindung, Autostart und geplante Aufgaben, zuletzt alles andere im Harness-Ordner. Was liegen bleibt, nennt WasBleibt.</summary>
        public List<string> WasVerschwindet()
        {
            List<string> z = new List<string>();
            z.Add("Der Harness mit seinen Programmen und Einstellungen im Ordner " + Ordner + ".");
            if (HatInhalt(Path.Combine(Ordner, "runtime"))) z.Add("Die Laufzeitdaten des Harness: Protokolle und die Liste dessen, was der Installer installiert hat.");
            z.Add("Die Verbindung dieses Rechners mit Rootwork, falls es eine gibt: Der Installer beendet sie und trennt sie auf diesem Rechner.");
            z.Add("Der Autostart und die geplanten Aufgaben dieses Harness, falls es sie gibt.");
            z.Add("Alles andere in diesem Ordner, außer dem, was unten bleibt.");
            return z;
        }

        string Schluessel { get { return Path.Combine(Ordner, Ablauf.SchluesselOrdnerName); } }

        /// <summary>Was in jedem Fall liegen bleibt und wo: die Anmeldungen, die Schlüssel eigener Vorhaben und die Sicherung des alten Harness, soweit es sie gibt. Dieselben Zeilen stehen nach dem Entfernen im Ende. Die Projekte stehen einzeln auf der Seite.</summary>
        public List<string> WasBleibt()
        {
            List<string> z = new List<string>(), anm = Anmeldungen();
            if (HatInhalt(Konten)) z.Add("Deine Anmeldungen und Zugänge" + (anm.Count > 0 ? " (" + string.Join(", ", anm.ToArray()) + ")" : "") + " in " + Konten + ".");
            if (HatInhalt(Schluessel)) z.Add("Die Schlüssel und Zugangsdaten deiner eigenen Vorhaben in " + Schluessel + ".");
            if (Ablauf.HatSicherung(Ordner)) z.Add("Die Sicherung deines alten Harness in " + Ablauf.SicherungsPlatz(Ordner) + ".");
            return z;
        }

        // ---- eigene Projekte

        public string ProjekteOrdner { get { return Path.Combine(Ordner, Ablauf.ProjekteOrdnerName); } }

        /// <summary>Die eigenen Projekte unter user-projects mit dem Stand ihrer Sicherung (nur lesend: git status und Stände ohne Gegenstelle).</summary>
        public List<ProjektZeile> Projekte()
        {
            List<ProjektZeile> r = new List<ProjektZeile>();
            string[] kinder;
            try { if (!Directory.Exists(ProjekteOrdner)) return r; kinder = Directory.GetDirectories(ProjekteOrdner); }
            catch (Exception) { return r; }
            Array.Sort(kinder, StringComparer.OrdinalIgnoreCase);
            foreach (string k in kinder)
            {
                string name = Path.GetFileName(k);
                if (name.StartsWith(".", StringComparison.Ordinal)) continue;
                r.Add(ProjektPruefen(k));
            }
            return r;
        }

        ProjektZeile ProjektPruefen(string pfad)
        {
            ProjektZeile p = new ProjektZeile { Name = Path.GetFileName(pfad), Ordner = pfad };
            if (!Directory.Exists(Path.Combine(pfad, ".git")) && !File.Exists(Path.Combine(pfad, ".git")))
            {
                p.Satz = "Kein Git-Projekt: die Dateien liegen nur auf diesem Rechner.";
                p.Ungesichert = true;
                return p;
            }
            LaufErgebnis st = a.LaufDirektStill("git", "-C " + Ablauf.Quote(pfad) + " status --porcelain", 60000, null);
            LaufErgebnis rev = a.LaufDirektStill("git", "-C " + Ablauf.Quote(pfad) + " rev-list --branches --not --remotes --count", 60000, null);
            int dateien = 0, staende = 0;
            if (st.Fehlt || rev.Fehlt || !st.Ok || !rev.Ok || !int.TryParse((rev.Ausgabe ?? "").Trim(), out staende))
            {
                p.Satz = "Der Installer konnte nicht prüfen, ob alles gesichert ist. Behandle es, als läge Arbeit nur auf diesem Rechner.";
                p.Ungesichert = true;
                return p;
            }
            foreach (string z in (st.Ausgabe ?? "").Split('\n')) if (z.Trim().Length > 0) dateien++;
            List<string> teile = new List<string>();
            if (dateien > 0) teile.Add(dateien == 1 ? "1 Datei mit Änderungen, die noch nirgends gesichert ist" : dateien + " Dateien mit Änderungen, die noch nirgends gesichert sind");
            if (staende > 0) teile.Add(staende == 1 ? "1 Stand liegt nur auf diesem Rechner" : staende + " Stände liegen nur auf diesem Rechner");
            p.Ungesichert = teile.Count > 0;
            p.Satz = teile.Count > 0 ? string.Join(". ", teile.ToArray()) + "." : "Alles gesichert.";
            return p;
        }

        // ---- Werkzeuge

        ListenEintrag Eintrag(string art, string id) { return liste.Find(x => x.Art == art && x.Id == id); }

        /// <summary>Die Rezepte der Werkzeug-Maschine, die der Installer im Harness-Ordner abgelegt hat (die Zeile EINGEBAUT): Name, Art und Kennung bei winget. Fehlt die Datei oder ist sie nicht lesbar, ist die Tabelle leer.</summary>
        Dictionary<string, Rezept> Rezepte()
        {
            if (rezepte != null) return rezepte;
            rezepte = new Dictionary<string, Rezept>();
            try
            {
                string datei = a.MaschineDatei;
                if (!File.Exists(datei)) return rezepte;
                Match m = Regex.Match(File.ReadAllText(datei, Encoding.UTF8), "^const EINGEBAUT = (\\[.*\\]);", RegexOptions.Multiline);
                if (!m.Success) return rezepte;
                object wurzel = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 }.DeserializeObject(m.Groups[1].Value);
                if (!(wurzel is System.Collections.IEnumerable)) return rezepte;
                foreach (object o in (System.Collections.IEnumerable)wurzel)
                {
                    Dictionary<string, object> eintrag = o as Dictionary<string, object>;
                    Dictionary<string, object> rz = eintrag != null && eintrag.ContainsKey("rezept") ? eintrag["rezept"] as Dictionary<string, object> : null;
                    if (rz == null) continue;
                    string id = Text(rz, "id");
                    if (id.Length == 0) continue;
                    Rezept r = new Rezept { Name = Text(rz, "name"), Art = Text(rz, "art") };
                    Dictionary<string, object> win = rz.ContainsKey("windows") ? rz["windows"] as Dictionary<string, object> : null;
                    Dictionary<string, object> inst = win != null && win.ContainsKey("installieren") ? win["installieren"] as Dictionary<string, object> : null;
                    string winget = inst != null ? Text(inst, "winget") : "";
                    if (WingetForm.IsMatch(winget)) r.Winget = winget;
                    rezepte[id] = r;
                }
            }
            catch (Exception) { rezepte.Clear(); }
            return rezepte;
        }

        static string Text(Dictionary<string, object> d, string schluessel)
        {
            object v;
            return d.TryGetValue(schluessel, out v) && v != null ? Convert.ToString(v) : "";
        }

        /// <summary>Darf der Installer diesen Ort löschen? Nur was er selbst anlegt: der Ordner der Werkzeuge (Node.js, Git, GitHub CLI) und die zwei Orte von Claude Code. Ein anderer Ort in der Liste (die Datei liegt im Harness-Ordner und ließe sich ändern) gilt nie.</summary>
        bool ErlaubterOrt(string pfad)
        {
            try
            {
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/');
                string werkzeuge = Path.GetFullPath(a.Kasten.Wurzel).TrimEnd('\\', '/') + "\\";
                if (p.Length > werkzeuge.Length && (p + "\\").StartsWith(werkzeuge, StringComparison.OrdinalIgnoreCase)) return true;
                foreach (string o in Installierliste.ClaudeOrte()) if (string.Equals(Path.GetFullPath(o).TrimEnd('\\', '/'), p, StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch (Exception) { }
            return false;
        }

        static bool Gibt(string pfad) { return File.Exists(pfad) || Directory.Exists(pfad); }

        WerkzeugZeile GrundZeile(string id)
        {
            ListenEintrag e = Eintrag("werkzeug", id);
            string ordner = a.Kasten.Ordner(id);
            bool da = Directory.Exists(ordner);
            if (e == null && !da) return null;
            WerkzeugZeile z = new WerkzeugZeile { Id = id, Name = Ablauf.WerkzeugName(id), Herkunft = e == null ? "unbekannt" : e.Zustand, Version = e != null ? e.Version : "" };
            if (z.Herkunft == "vorhanden") { z.Satz = "Es war schon da, bevor der Installer lief. Er lässt es stehen."; return z; }
            if (da && ErlaubterOrt(ordner)) z.Orte.Add(ordner);
            z.Waehlbar = z.Orte.Count > 0;
            z.Satz = !z.Waehlbar ? "Es ist nicht mehr da." : (z.Herkunft == "installiert" ? "Liegt in " + ordner + "." : "Der Installer weiß nicht, ob er es installiert hat. Es liegt in " + ordner + ".");
            return z;
        }

        WerkzeugZeile ClaudeZeile()
        {
            ListenEintrag e = Eintrag("werkzeug", "claude");
            string[] orte = Installierliste.ClaudeOrte();
            bool da = File.Exists(orte[0]);
            if (e == null && !da) return null;
            WerkzeugZeile z = new WerkzeugZeile { Id = "claude", Name = Ablauf.WerkzeugName("claude"), Herkunft = e == null ? "unbekannt" : e.Zustand, Version = e != null ? e.Version : "" };
            if (z.Herkunft == "vorhanden") { z.Satz = "Es war schon da, bevor der Installer lief. Er lässt es stehen."; return z; }
            foreach (string o in orte) if (Gibt(o)) z.Orte.Add(o);
            z.Waehlbar = da;
            z.Satz = !da ? "Es ist nicht mehr da." : (z.Herkunft == "installiert" ? "Liegt in " + orte[0] + "." : "Der Installer weiß nicht, ob er es installiert hat. Es liegt in " + orte[0] + ".");
            return z;
        }

        WerkzeugZeile ZusatzZeile(string id, Rezept rz)
        {
            ListenEintrag e = Eintrag("werkzeug", id);
            WerkzeugZeile z = new WerkzeugZeile { Id = id, Name = e != null && e.Name.Length > 0 ? e.Name : (rz != null && rz.Name.Length > 0 ? rz.Name : id), Herkunft = e == null ? "unbekannt" : e.Zustand, Version = e != null ? e.Version : "", Winget = rz != null ? rz.Winget : "" };
            z.Waehlbar = z.Winget.Length > 0;
            if (!z.Waehlbar) z.Satz = "Der Installer kann es nicht selbst entfernen. Entferne es in Windows unter Einstellungen › Apps.";
            else if (z.Herkunft == "installiert") z.Satz = "Der Installer entfernt es über Windows.";
            else if (z.Herkunft == "vorhanden") z.Satz = "Es war schon da, bevor der Installer lief. Wenn du es wählst, entfernt der Installer es über Windows.";
            else z.Satz = "Der Installer weiß nicht, ob es auf diesem Rechner ist. Ist es nicht da, passiert nichts.";
            return z;
        }

        /// <summary>Die Checkliste: Node.js, Git, GitHub CLI und Claude Code, soweit der Installer sie kennt oder findet, dann die Zusatzwerkzeuge aus der Liste und aus der Auswahl in Rootwork (soweit die Werkzeug-Maschine sie kennt). Keine Zeile ist gewählt; eine Voraussetzung, die andere Programme brauchen (Visual C++ Laufzeit), steht nie darin.</summary>
        public List<WerkzeugZeile> Werkzeuge()
        {
            List<WerkzeugZeile> r = new List<WerkzeugZeile>();
            foreach (string id in new string[] { "node", "git", "gh" }) { WerkzeugZeile z = GrundZeile(id); if (z != null) r.Add(z); }
            WerkzeugZeile c = ClaudeZeile(); if (c != null) r.Add(c);
            Dictionary<string, Rezept> rez = Rezepte();
            List<string> ids = new List<string>();
            foreach (ListenEintrag e in liste) if (e.Art == "werkzeug" && Array.IndexOf(new string[] { "node", "git", "gh", "claude" }, e.Id) < 0 && !ids.Contains(e.Id)) ids.Add(e.Id);
            if (a.Plan != null) foreach (AuswahlEintrag w in a.Plan.Auswahl) if (rez.ContainsKey(w.Id) && !ids.Contains(w.Id)) ids.Add(w.Id);
            foreach (string id in ids)
            {
                Rezept rz;
                rez.TryGetValue(id, out rz);
                if (rz != null && rz.Art == "voraussetzung") continue;
                r.Add(ZusatzZeile(id, rz));
            }
            return r;
        }

        // ---- Schritte

        /// <summary>Wohin die Schritte schreiben: im Prüfmodus (--auto) nur in den Temp-Ordner; nie ein Ordner, in dem etwas anderes als ein Wegwerf-Ordner liegt.</summary>
        void PruefmodusSicher(string pfad)
        {
            if (!probe) return;
            string temp = Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\', '/') + "\\";
            string p = Path.GetFullPath(pfad).TrimEnd('\\', '/') + "\\";
            if (!p.StartsWith(temp, StringComparison.OrdinalIgnoreCase)) throw new Exception("Im Prüfmodus entfernt der Installer nur, was im Temp-Ordner liegt.");
        }

        /// <summary>Ist das ein Ordner, den der Installer löschen darf? Ein Harness (Ablauf.HatEinenHarness), nicht das Laufwerk, nicht der Benutzerordner und keiner seiner Elternordner.</summary>
        bool SicherZumLoeschen(string pfad, out string grund)
        {
            // erst die Grenzen, die für jeden Ordner gelten (SicherOrdner), dann die Marke eines Harness (oder der Rest eines halb entfernten)
            if (!SicherOrdner(pfad, out grund)) return false;
            try
            {
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/');
                if (!Ablauf.HatEinenHarness(p) && !Ablauf.HatDeinstallationsRest(p)) { grund = "dort liegt kein Harness"; return false; }
                return true;
            }
            catch (Exception e) { grund = e.Message; return false; }
        }

        /// <summary>Löscht eine Datei oder einen Ordner samt Inhalt; ein Link (Verknüpfung auf einen anderen Ordner) wird nur selbst entfernt, nie sein Ziel. Wahr, wenn danach nichts mehr da ist.</summary>
        internal static bool LoescheBaum(string pfad)
        {
            for (int versuch = 0; versuch < 3; versuch++)
            {
                try
                {
                    if (!Gibt(pfad)) return true;
                    FileAttributes at = File.GetAttributes(pfad);
                    bool ordner = (at & FileAttributes.Directory) != 0;
                    if ((at & FileAttributes.ReparsePoint) != 0)
                    {
                        if (ordner) Directory.Delete(pfad, false); else { File.SetAttributes(pfad, FileAttributes.Normal); File.Delete(pfad); }
                    }
                    else if (!ordner) { File.SetAttributes(pfad, FileAttributes.Normal); File.Delete(pfad); }
                    else
                    {
                        foreach (string k in Directory.GetFileSystemEntries(pfad)) LoescheBaum(k);
                        File.SetAttributes(pfad, FileAttributes.Directory);
                        Directory.Delete(pfad, false);
                    }
                }
                catch (Exception) { }
                if (!Gibt(pfad)) return true;
                System.Threading.Thread.Sleep(300);
            }
            return !Gibt(pfad);
        }

        static void LeerLoeschen(string ordner)
        {
            try { if (Directory.Exists(ordner) && Directory.GetFileSystemEntries(ordner).Length == 0) Directory.Delete(ordner); } catch (Exception) { }
        }

        /// <summary>Die Schritte in ihrer Reihenfolge. werkzeugIds: die gewählten Zeilen der Checkliste; loeschProjekte: die Namen der Projekte, die die Person ausdrücklich zum Löschen gewählt hat (alle anderen bleiben).</summary>
        public List<Schritt> Schritte(List<string> werkzeugIds, List<string> loeschProjekte)
        {
            List<WerkzeugZeile> alle = Werkzeuge();
            gewaehlteWerkzeuge = new List<WerkzeugZeile>();
            foreach (WerkzeugZeile z in alle) if (werkzeugIds.Contains(z.Id) && z.Waehlbar) gewaehlteWerkzeuge.Add(z);
            geloeschteProjekte = new List<string>();
            gebliebeneProjekte = new List<string>();
            foreach (ProjektZeile p in Projekte()) { if (loeschProjekte.Contains(p.Name)) geloeschteProjekte.Add(p.Name); else gebliebeneProjekte.Add(p.Name); }
            List<Schritt> plan = new List<Schritt>();
            // Reihenfolge: zuerst nur beenden (das Programm hält sonst Dateien im Ordner fest), dann den Harness entfernen, erst danach die Verbindung trennen: scheitert das Laden oder das Entfernen des Harness, ist bis dahin nichts gelöscht und nichts getrennt
            plan.Add(new Schritt { Id = "verbindung-beenden", Titel = "Verbindung dieses Harness beenden", Aktion = VerbindungBeenden });
            plan.Add(new Schritt { Id = "harness-entfernen", Titel = "Harness entfernen, auch Autostart und geplante Aufgaben", Aktion = HarnessEntfernen });
            plan.Add(new Schritt { Id = "verbindung-trennen", Titel = "Verbindung dieses Rechners trennen", Aktion = VerbindungTrennen, Weich = true });
            foreach (WerkzeugZeile z in gewaehlteWerkzeuge)
            {
                WerkzeugZeile dieses = z;
                plan.Add(new Schritt { Id = "werkzeug-" + z.Id, Titel = z.Name + " entfernen", Weich = true, Aktion = delegate { return WerkzeugEntfernen(dieses); } });
            }
            plan.Add(new Schritt { Id = "ordner-entfernen", Titel = "Dateien des Harness löschen", Aktion = OrdnerEntfernen });
            return plan;
        }

        /// <summary>Führt einen Schritt aus (wie Ablauf.Fuehre, aber ohne etwas im Harness-Ordner anzulegen: das Protokoll steht bis zum Ende im Speicher). Ein Fehler eines nicht weichen Schritts hält das Deinstallieren an, bevor etwas Unwiderrufliches geschieht.</summary>
        public bool Fuehre(Schritt s, Action<Schritt> geaendert)
        {
            if (Ablauf.Abgebrochen) { s.Zustand = SchrittZustand.Fehler; s.Meldung = "Abgebrochen."; geaendert(s); return false; }
            s.Zustand = SchrittZustand.Laeuft; s.Meldung = ""; s.Prozent = 0; geaendert(s);
            try
            {
                string text = s.Aktion();
                s.Meldung = text ?? "";
                s.Prozent = 100;
                s.Zustand = SchrittZustand.Fertig;
            }
            catch (Ablauf.HinweisException h) { s.Zustand = SchrittZustand.Hinweis; s.Meldung = h.Message; }
            catch (Exception e) { s.Zustand = SchrittZustand.Fehler; s.Meldung = e.Message; }
            geaendert(s);
            a.Log("[" + s.Id + "] " + s.Zustand + (s.Meldung.Length > 0 ? ": " + s.Meldung : ""), true);
            return s.Zustand != SchrittZustand.Fehler || s.Weich;
        }

        string VerbindungBeenden()
        {
            int n = a.VerbindungBeenden(ZustandsOrdner(), a.VerbindungOrdner);
            return n > 0 ? "beendet" : "lief nicht";
        }

        string VerbindungTrennen()
        {
            List<string> ki = ZustandsOrdner();
            if (ki.Count == 0) return "diese Verbindung gibt es hier nicht (mehr)";
            string datei = Path.Combine(a.VerbindungOrdner, Ablauf.Programm);
            if (!File.Exists(datei)) throw new Ablauf.HinweisException("Das Programm der Verbindung fehlt im Ordner, darum läuft sie nicht mehr. In Rootwork trennst du den Rechner selbst.");
            bool fehler = false;
            foreach (string k in ki)
            {
                LaufErgebnis r = a.LaufNurExitcode("node " + Ablauf.Programm + " unpair --home " + Ablauf.Quote(k), 60000, a.VerbindungOrdner);
                if (!r.Ok) fehler = true;
            }
            if (fehler) throw new Ablauf.HinweisException("Die Verbindung ließ sich auf diesem Rechner nicht trennen. Ihr Programm verschwindet mit dem Harness, darum läuft sie danach nicht mehr. In Rootwork trennst du den Rechner selbst.");
            return "getrennt";
        }

        /// <summary>Das Programm für einen Aufruf: im Prüfmodus nur das, was der Test nennt (RW_INSTALLER_WINGET), nie das echte Programm dieses Rechners.</summary>
        string Programm(string name, string variable)
        {
            if (!probe) return name;
            string p = Environment.GetEnvironmentVariable(variable);
            if (string.IsNullOrEmpty(p) || !File.Exists(p)) throw new Exception("Im Prüfmodus braucht " + name + " einen Ersatz (" + variable + ").");
            return p;
        }

        /// <summary>Meldet den Harness ab, bevor sein Ordner verschwindet: zuerst die geplanten Aufgaben seines Agenten (sie liefen sonst ins Leere), dann sein eigenes uninstall (Einträge bei Claude, Git-Hooks, Zeilen in den Projekten). Beides liegt im Harness selbst; der Installer lädt dafür nichts.
        /// Vom alten Harness bleibt danach nur der Ordner. Scheitert etwas, ist nichts gelöscht, und der Satz sagt es.</summary>
        string HarnessEntfernen()
        {
            string grund;
            if (!SicherZumLoeschen(Ordner, out grund)) throw new Exception("Der Installer entfernt diesen Ordner nicht (" + grund + ").");
            PruefmodusSicher(Ordner);
            Ablauf.SicherungFreigeben(Ordner);
            // ein früherer Lauf hat den Harness schon abgemeldet (die Datei seiner Einrichtung fehlt, die Marke des Installers liegt da): nicht noch einmal
            if (Ablauf.HatDeinstallationsRest(Ordner)) return "war schon entfernt";
            const string weiter = " Schließe Programme, die im Harness-Ordner arbeiten (zum Beispiel Claude Code), und wähle „Noch einmal“; hilft das nicht, öffne das Protokoll.";
            if (!a.AlteAufgabenEntfernen(Ordner) || !a.AgentAufgabenEntfernen())
                throw new Exception("Der Autostart oder eine geplante Aufgabe dieses Harness ließ sich nicht entfernen. Bis dahin ist nichts gelöscht." + weiter);
            string install = Ablauf.HarnessKern(Ordner, "update", "install.mjs");
            if (!File.Exists(install)) return "entfernt";
            // die Marke vor dem uninstall: nimmt es seine Dateien und bricht der Lauf danach ab, findet der nächste den Rest an dieser Marke
            try
            {
                string marke = Ablauf.DeinstallationsMarkePfad(Ordner);
                Directory.CreateDirectory(Path.GetDirectoryName(marke));
                File.WriteAllText(marke, DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ") + "\n", new UTF8Encoding(false));
            }
            catch (Exception) { }
            if (!Ablauf.SicherungFesthalten(Ordner)) throw new Exception("Die Sicherung des alten Harness ist gerade geöffnet, und der Installer will sie nicht verlieren. Bis dahin ist nichts gelöscht." + weiter);
            HarnessAntwort u;
            try { u = a.HarnessAufruf("Harness abmelden", Ablauf.Quote(install) + " uninstall --target " + Ablauf.Quote(Ordner), 10 * 60 * 1000, Ordner); }
            finally { Ablauf.SicherungFreigeben(Ordner); }
            if (!u.Ok)
            {
                string warum = Ablauf.OhneBefehlsteile(u.Satz);
                throw new Exception("Das Entfernen des Harness hat nicht geklappt." + (warum.Length > 0 ? " " + warum : "") + weiter + " Startest du den Installer später noch einmal, macht er hier weiter.");
            }
            return "entfernt";
        }

        string WerkzeugEntfernen(WerkzeugZeile z)
        {
            if (z.Winget.Length > 0)
            {
                LaufErgebnis r = a.LaufDirekt(Programm("winget", "RW_INSTALLER_WINGET"), "uninstall --id " + z.Winget + " -e --silent --disable-interactivity --accept-source-agreements", 15 * 60 * 1000, null, null);
                // 0x8A150014: winget findet kein installiertes Paket mit dieser Kennung
                if (!r.Ok && r.Exitcode == -1978335212) return "war nicht installiert";
                if (!r.Ok) throw new Exception(z.Name + " ließ sich nicht entfernen. Entferne es in Windows unter Einstellungen › Apps.");
                return "entfernt";
            }
            int weg = 0, geblieben = 0;
            foreach (string ort in z.Orte)
            {
                if (!ErlaubterOrt(ort)) { geblieben++; continue; }
                PruefmodusSicher(ort);
                if (LoescheBaum(ort)) weg++; else geblieben++;
            }
            // der Suchpfad: nur die Einträge dieses Werkzeugs (und bei Git die Variable für die Git-Bash); der Ordner von Claude Code nur, wenn dort nichts anderes mehr liegt
            try
            {
                List<string> pfade = new List<string>();
                string bash = null;
                if (z.Id == "claude") { string bin = Path.GetDirectoryName(Installierliste.ClaudeOrte()[0]); if (!Directory.Exists(bin) || Directory.GetFileSystemEntries(bin).Length == 0) pfade.Add(bin); }
                else { pfade.AddRange(a.Kasten.PfadOrdner(z.Id)); if (z.Id == "git") bash = a.Kasten.GitBash(); }
                if (pfade.Count > 0 || bash != null) a.Kasten.PfadAustragen(pfade, bash);
            }
            catch (Exception e) { a.Log("Der Suchpfad dieses Windows-Kontos ließ sich nicht ändern: " + e.Message, false); }
            if (geblieben > 0) throw new Exception(z.Name + " ließ sich nicht ganz entfernen. Schließe Programme, die es benutzen, und wähle „Noch einmal“.");
            return weg > 0 ? "entfernt" : "war nicht mehr da";
        }

        /// <summary>Löscht die Dateien des Harness. Es bleiben die Anmeldungen, die Schlüssel, die Sicherung des alten Harness und die Projekte, die die Person nicht zum Löschen gewählt hat. Ein Eintrag, den ein Programm festhält, steht danach im Satz.</summary>
        string OrdnerEntfernen()
        {
            string grund;
            // nach dem uninstall des Harness fehlt die Datei seiner Einrichtung: der Ordner gilt weiter als dieser Harness, solange .accounts, runtime oder .rootwork-harness oder user-projects darin liegen
            bool kenntnis = Ablauf.HatEinenHarness(Ordner) || Ablauf.HatDeinstallationsRest(Ordner) || Directory.Exists(Path.Combine(Ordner, Ablauf.KontenOrdnerName)) || Directory.Exists(Path.Combine(Ordner, "runtime")) || Directory.Exists(ProjekteOrdner);
            if (Directory.Exists(Ordner) && !kenntnis) throw new Exception("Der Installer löscht diesen Ordner nicht: dort liegt kein Harness.");
            if (!SicherOrdner(Ordner, out grund)) throw new Exception("Der Installer löscht diesen Ordner nicht (" + grund + ").");
            PruefmodusSicher(Ordner);
            if (!Directory.Exists(Ordner)) return "war schon weg";
            Ablauf.SicherungFreigeben(Ordner);
            int offen = 0, uebrig = 0;
            string laufzeit = Path.Combine(Ordner, "runtime");
            foreach (string eintrag in Directory.GetFileSystemEntries(Ordner))
            {
                string name = Path.GetFileName(eintrag);
                bool ordner = Directory.Exists(eintrag) && (File.GetAttributes(eintrag) & FileAttributes.ReparsePoint) == 0;
                if (ordner && (Gleich(name, Ablauf.KontenOrdnerName) || Gleich(name, Ablauf.SchluesselOrdnerName))) { LeerLoeschen(eintrag); continue; }
                // runtime kommt zuletzt: dort liegt die Marke, an der ein neuer Lauf den Rest findet
                if (ordner && Gleich(name, "runtime")) continue;
                if (ordner && Gleich(name, Ablauf.HarnessEigenerOrdner) && Ablauf.HatSicherung(Ordner))
                {
                    foreach (string e in Directory.GetFileSystemEntries(eintrag)) if (!Ablauf.IstSicherung(e) && !LoescheBaum(e)) offen++;
                    continue;
                }
                if (ordner && Gleich(name, Ablauf.ProjekteOrdnerName))
                {
                    // in user-projects fällt nur weg, was die Person ausdrücklich gewählt hat: ein Projekt (ein Ordner mit Namen, wie ihn Projekte() nennt); lose Dateien und Ordner mit Punkt stehen nie zur Wahl und bleiben immer
                    foreach (string p in Directory.GetFileSystemEntries(eintrag))
                    {
                        if (!geloeschteProjekte.Contains(Path.GetFileName(p)) || !Directory.Exists(p)) { uebrig++; continue; }
                        if (!LoescheBaum(p)) offen++;
                    }
                    LeerLoeschen(eintrag);
                    continue;
                }
                if (!LoescheBaum(eintrag)) offen++;
            }
            if (offen == 0 && Gibt(laufzeit) && !LoescheBaum(laufzeit)) offen++;
            uebrigeEintraege = uebrig;
            LeerLoeschen(Ordner);
            // ein Zwischenordner („Harness“, „Harness-2“ …), den der Installer neben dem gewählten Ordner angelegt hat, geht mit, wenn er jetzt leer ist
            try
            {
                string eltern = Path.GetDirectoryName(Ordner.TrimEnd('\\', '/'));
                if (!string.IsNullOrEmpty(eltern) && !Directory.Exists(Ordner) && Regex.IsMatch(Path.GetFileName(eltern), "^Harness(-[0-9]{1,2})?\\z", RegexOptions.IgnoreCase)) LeerLoeschen(eltern);
            }
            catch (Exception) { }
            // die Elternordner, die der Installer nie angelegt hat, bleiben; nur Leeres, das er selbst benutzt: der Ordner der Werkzeuge und sein Elternordner
            LeerLoeschen(Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "RootworkKI", "werkzeuge"));
            LeerLoeschen(Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "RootworkKI"));
            if (offen > 0) throw new Exception((offen == 1 ? "Ein Eintrag im Ordner ließ" : offen + " Einträge im Ordner ließen") + " sich nicht löschen, weil ein Programm sie benutzt. Schließe Programme, die in diesem Ordner arbeiten (zum Beispiel Claude Code), und wähle „Noch einmal“.");
            List<string> bleibt = new List<string>();
            if (HatInhalt(Konten)) bleibt.Add("deine Anmeldungen");
            if (HatInhalt(Schluessel)) bleibt.Add("deine Schlüssel");
            if (gebliebeneProjekte.Count > 0) bleibt.Add(gebliebeneProjekte.Count + (gebliebeneProjekte.Count == 1 ? " Projekt" : " Projekte"));
            if (Ablauf.HatSicherung(Ordner)) bleibt.Add("die Sicherung des alten Harness");
            return bleibt.Count > 0 ? "gelöscht; es bleiben: " + string.Join(", ", bleibt.ToArray()) : "gelöscht";
        }

        static bool Gleich(string x, string y) { return string.Equals(x, y, StringComparison.OrdinalIgnoreCase); }

        /// <summary>Wie SicherZumLoeschen, aber ohne die Marke eines Harness (nach dem `uninstall` des Harness fehlt sie): nicht das Laufwerk, nicht der Benutzerordner und keiner seiner Elternordner.</summary>
        static bool SicherOrdner(string pfad, out string grund)
        {
            grund = "";
            try
            {
                string p = Path.GetFullPath(pfad).TrimEnd('\\', '/');
                string wurzel = Path.GetPathRoot(p) ?? "";
                if (p.Length <= wurzel.TrimEnd('\\', '/').Length) { grund = "das Laufwerk"; return false; }
                string profil = Path.GetFullPath(Environment.GetEnvironmentVariable("USERPROFILE") ?? "C:\\Users\\x").TrimEnd('\\', '/');
                if ((profil + "\\").StartsWith(p + "\\", StringComparison.OrdinalIgnoreCase)) { grund = "der Benutzerordner oder einer seiner Elternordner"; return false; }
                return true;
            }
            catch (Exception e) { grund = e.Message; return false; }
        }

        // ---- das Ende

        /// <summary>Das Ende aus dem, was die Schritte gemeldet haben. Nie ein Befehl; was nicht klappte, steht mit dem nächsten Schritt da.</summary>
        public DeinErgebnis Ergebnis(List<Schritt> schritte)
        {
            DeinErgebnis e = new DeinErgebnis();
            bool fehler = false;
            foreach (Schritt s in schritte)
            {
                if (s.Zustand == SchrittZustand.Fehler) { fehler = true; e.Zeilen.Add(s.Titel + ": " + s.Meldung); }
                else if (s.Zustand == SchrittZustand.Hinweis) e.Zeilen.Add(s.Titel + ": " + s.Meldung);
                else if (s.Zustand == SchrittZustand.Wartet || s.Zustand == SchrittZustand.Laeuft) { fehler = true; e.Zeilen.Add(s.Titel + ": wurde nicht ausgeführt."); }
            }
            Schritt ordner = schritte.Find(x => x.Id == "ordner-entfernen");
            bool ordnerWeg = ordner != null && ordner.Zustand == SchrittZustand.Fertig;
            e.Alles = !fehler && ordnerWeg;
            e.Kopf = e.Alles ? "Fertig. Der Harness ist von diesem Rechner entfernt." : (ordnerWeg ? "Der Harness ist entfernt, aber nicht alles." : "Der Harness ist noch da. Nicht alles ist entfernt.");
            List<string> bleibt = WasBleibt();
            if (ordnerWeg) e.Info.Add("Entfernt: der Harness im Ordner " + Ordner + ".");
            List<string> weg = new List<string>();
            foreach (WerkzeugZeile z in gewaehlteWerkzeuge)
            {
                Schritt s = schritte.Find(x => x.Id == "werkzeug-" + z.Id);
                if (s != null && s.Zustand == SchrittZustand.Fertig) weg.Add(z.Name);
            }
            if (weg.Count > 0) e.Info.Add("Entfernte Werkzeuge: " + string.Join(", ", weg.ToArray()) + ".");
            if (geloeschteProjekte.Count > 0 && ordnerWeg) e.Info.Add("Gelöschte Projekte: " + string.Join(", ", geloeschteProjekte.ToArray()) + ".");
            if (gebliebeneProjekte.Count > 0) e.Info.Add("Geblieben sind deine Projekte " + string.Join(", ", gebliebeneProjekte.ToArray()) + " in " + ProjekteOrdner + ".");
            if (ordnerWeg && uebrigeEintraege > gebliebeneProjekte.Count) e.Info.Add("Außerdem sind in " + ProjekteOrdner + " weitere Dateien und Ordner geblieben, die keine Projekte sind.");
            foreach (string z in bleibt) e.Info.Add("Geblieben: " + z);
            if (ordnerWeg && bleibt.Count > 0) e.Info.Add("Ein neuer Harness in diesem Ordner benutzt deine Anmeldungen und Schlüssel wieder. Brauchst du das alles nicht mehr, lösche den Ordner im Explorer und sichere vorher deine Projekte darin.");
            e.Info.Add("Andere Harnesse und alle Werkzeuge, die du nicht gewählt hast, blieben unberührt.");
            e.Info.Add(SatzRootwork);
            return e;
        }

        /// <summary>Schreibt das Protokoll dieses Laufs in eine Datei im Temp-Ordner (der Harness-Ordner, in dem es sonst läge, ist weg). Liefert den Pfad.</summary>
        public string ProtokollSichern()
        {
            if (protokollDatei.Length == 0) protokollDatei = Path.Combine(Path.GetTempPath(), "rootwork-installer-deinstallation-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".log");
            return a.ProtokollSichern(protokollDatei);
        }
    }
}
