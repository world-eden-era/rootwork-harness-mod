// Die Seite „Zusätzliche Werkzeuge“ (Owner 26.11.2026: „Ich will, dass das in Rubriken unterteilt ist, also Abteilungen als so mit schöner Filterleiste, dass man das anklicken kann und dann meinetwegen auch nach den Toolbereichen
// so filtern kann in der Abteilung dann noch oder halt aller Abteilungen“): die reine Rechnung hinter der Filterleiste, ohne Fenster, damit der Selbsttest sie ausgeben kann.
// Abteilungen: die Liste der Nutzlast (abteilungen) und je Werkzeug seine Abteilungen (auswahl[].abteilungen). Vorausgewählt sind die Abteilungen der Person (person.abteilungen), die in der Liste stehen; ohne sie gilt „Alle Abteilungen“.
// Werkzeugbereich: ein Feld bereich je Eintrag der Auswahl, wenn Rootwork es mitgibt; sonst der Standard unten (die geprüften Rezepte tragen keinen Bereich, und sie bleiben unverändert, weil ihre Prüfsumme die Werkzeuge freigibt).
// Ein Werkzeug steht in genau einer Rubrik: unter der ersten gewählten Abteilung, zu der es gehört (bei „Alle Abteilungen“ unter seiner ersten Abteilung in der Reihenfolge der Nutzlast), ohne Abteilung unter „Ohne Abteilung“.
// Der Filter gilt streng und ändert nur, was die Seite zeigt: jeder Haken bleibt gesetzt, auch wenn das Werkzeug gerade nicht zu sehen ist; die Seite nennt alle angehakten und wie viele davon ausgeblendet sind. Sprachstand C# 5.
using System;
using System.Collections.Generic;

namespace RootworkInstaller
{
    /// <summary>Der Werkzeugbereich je Werkzeug: das Feld bereich aus Rootwork, sonst der Standard dieses Installers.</summary>
    public static class Werkzeugbereiche
    {
        public const string Weitere = "Weitere";

        /// <summary>Der Standard für die geprüften Rezepte, wenn Rootwork keinen Bereich mitgibt (eine ältere Einstellung oder ein Rootwork vor der Migration 202611261400). Dieselben Werte setzt die Instanz in Rootwork
        /// (202611261410_wee_installer_auswahl_bereich_seed.sql, abgeleitet aus dem Satz der Rezepte); die Leitung ändert sie in der Einstellung „Werkzeuge im Installer“. Ein Werkzeug ohne Eintrag und ohne Feld bereich steht unter „Weitere“.</summary>
        static readonly Dictionary<string, string> Standard = new Dictionary<string, string>
        {
            { "comfyui", "Bilder erzeugen" },
            { "lightcraft", "Fotos entwickeln" },
            { "photocraft", "Bilder bearbeiten" },
        };

        public static string Von(Nutzlast p, string id)
        {
            AuswahlEintrag a = p.Auswahl.Find(x => x.Id == id);
            if (a != null && a.Bereich.Length > 0) return a.Bereich;
            string s;
            return Standard.TryGetValue(id, out s) ? s : Weitere;
        }

        /// <summary>Die Bereiche der Werkzeuge in der Reihenfolge ihres ersten Auftretens.</summary>
        public static List<string> Alle(Nutzlast p, IEnumerable<string> ids)
        {
            List<string> r = new List<string>();
            foreach (string id in ids) { string b = Von(p, id); if (!r.Contains(b)) r.Add(b); }
            return r;
        }
    }

    /// <summary>Eine Rubrik der Werkzeugliste: eine Abteilung (oder „Ohne Abteilung“) und die Werkzeuge darunter.</summary>
    public class WerkzeugRubrik
    {
        public string Key = "", Name = "";
        public List<string> Ids = new List<string>();
    }

    public static class Werkzeugfilter
    {
        public const string OhneAbteilung = "Ohne Abteilung";
        public const string AlleAbteilungen = "Alle Abteilungen";
        public const string AlleBereiche = "Alle Bereiche";

        /// <summary>Die Abteilungen, die beim ersten Besuch gewählt sind: die der Person, soweit sie in der Liste der Nutzlast stehen (leer heißt „Alle Abteilungen“).</summary>
        public static List<string> StartAbteilungen(Nutzlast p)
        {
            List<string> r = new List<string>();
            foreach (AbteilungEintrag a in p.Abteilungen) if (p.PersonAbteilungen.Contains(a.Key)) r.Add(a.Key);
            return r;
        }

        static List<string> AbteilungenVon(Nutzlast p, string id)
        {
            AuswahlEintrag a = p.Auswahl.Find(x => x.Id == id);
            List<string> r = new List<string>();
            if (a == null) return r;
            foreach (AbteilungEintrag ab in p.Abteilungen) if (a.Abteilungen.Contains(ab.Key)) r.Add(ab.Key);
            return r;
        }

        /// <summary>Zeigt die Seite das Werkzeug bei dieser Wahl? Keine Abteilung gewählt heißt alle; ein leerer Bereich heißt alle Bereiche. Ein Werkzeug ohne Abteilung gehört keiner bestimmten und steht darum bei jeder Wahl
        /// der Abteilungen da (unter „Ohne Abteilung“).</summary>
        public static bool Passt(Nutzlast p, string id, ICollection<string> abteilungen, string bereich)
        {
            if (!string.IsNullOrEmpty(bereich) && Werkzeugbereiche.Von(p, id) != bereich) return false;
            if (abteilungen == null || abteilungen.Count == 0) return true;
            List<string> eigene = AbteilungenVon(p, id);
            if (eigene.Count == 0) return true;
            foreach (string k in eigene) if (abteilungen.Contains(k)) return true;
            return false;
        }

        /// <summary>Die Rubriken in der Reihenfolge der Nutzlast; ids in der Reihenfolge der Prüfung. Nur was zum Filter passt; leere Rubriken fallen weg.</summary>
        public static List<WerkzeugRubrik> Rubriken(Nutzlast p, IList<string> ids, ICollection<string> abteilungen, string bereich)
        {
            bool alle = abteilungen == null || abteilungen.Count == 0;
            List<WerkzeugRubrik> r = new List<WerkzeugRubrik>();
            foreach (AbteilungEintrag a in p.Abteilungen) r.Add(new WerkzeugRubrik { Key = a.Key, Name = a.Name });
            WerkzeugRubrik ohne = new WerkzeugRubrik { Key = "", Name = OhneAbteilung };
            foreach (string id in ids)
            {
                if (!Passt(p, id, abteilungen, bereich)) continue;
                List<string> eigene = AbteilungenVon(p, id);
                string key = null;
                foreach (string k in eigene) if (alle || abteilungen.Contains(k)) { key = k; break; }
                WerkzeugRubrik ziel = key == null ? null : r.Find(x => x.Key == key);
                (ziel ?? ohne).Ids.Add(id);
            }
            r.Add(ohne);
            r.RemoveAll(x => x.Ids.Count == 0);
            return r;
        }

        /// <summary>Die Namen der anderen Abteilungen eines Werkzeugs (für die Zeile: „Auch: Marketing“).</summary>
        public static List<string> WeitereAbteilungen(Nutzlast p, string id, string rubrikKey)
        {
            List<string> r = new List<string>();
            foreach (string k in AbteilungenVon(p, id)) if (k != rubrikKey) r.Add(Vorauswahl.AbteilungName(p, k));
            return r;
        }
    }
}
