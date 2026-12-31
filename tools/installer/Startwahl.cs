// issue-166, Plan I1 (docs/packages/issue-166/design/plan.md): die Startfrage. Owner 27.11.2026: „einmal im Installer zum Anfang gefragt wird, auch wenn der Hahn ist sich ja normalerweise automatisch aktualisiert, möchte ich trotzdem, dass gefragt wird, hey, möchtest du den Harness installieren, aktualisieren oder deinstallieren?“
// Die erste Seite fragt immer. Findet der Installer auf diesem Rechner einen Harness, ist „Aktualisieren“ vorgewählt, sonst „Installieren“; „Deinstallieren“ geht nur mit gefundenem Harness. Der Weg „Installieren“ (und „Aktualisieren“) läuft danach wie bisher.
// Wo der Installer sucht, steht in Startwahl.Kandidaten: der Ordner dieser Datei (die Vorgabe aus Rootwork oder der Ordner, den die Nutzlast nennt) samt den freien Plätzen daneben („Harness“, „Harness-2“ …), an die der Installer selbst ausweicht.
// Platz im Ablauf für später (ein anderer Bauender, Plan I2 und I3): der früher gewählte Ordner aus Rootwork (bekannteOrdner) kommt als weiterer Kandidat in Startwahl.Kandidaten; die Seite „Google verbinden“ steht in der Folge der Seiten (Oberflaeche.cs, Folge) nach „Verbinden“.
// Sprachstand C# 5.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace RootworkInstaller
{
    public enum Startweg { Installieren, Aktualisieren, Reparieren, Deinstallieren }

    public static class Startwahl
    {
        /// <summary>Die Ordner, in denen der Installer nach einem Harness sucht, in der Reihenfolge der Suche. Der Ordner der Nutzlast (mit aufgelösten Umgebungsvariablen); hier kommt später der gemerkte Ordner aus Rootwork dazu.</summary>
        public static List<string> Kandidaten(Nutzlast p)
        {
            List<string> r = new List<string>();
            if (p == null) return r;
            // privater Harness (Nachtrag 03.12.2026): die Ordner rootwork-harness-… neben dem Ordner aus Rootwork, nie der Firmen-Harness
            if (p.Privat && !p.IstFirma) return Ablauf.PrivatGefunden(p);
            string o =Environment.ExpandEnvironmentVariables(p.Ordner ?? "").TrimEnd('\\', '/');
            if (o.Length > 0) r.Add(o);
            // issue-166, I2: der früher gewählte Ordner dieses Rechners aus Rootwork ist ein weiterer Ort, an dem der Installer nach einem Harness sucht
            string frueher = FruehererOrdner(p).TrimEnd('\\', '/');
            if (frueher.Length > 0 && !r.Exists(x => string.Equals(x, frueher, StringComparison.OrdinalIgnoreCase))) r.Add(frueher);
            return r;
        }

        /// <summary>Der Name dieses Rechners, wie ihn Windows kennt (NetBIOS, höchstens 15 Zeichen). Nur für Prüfläufe nimmt RW_INSTALLER_RECHNERNAME einen anderen.</summary>
        public static string RechnerName()
        {
            string s = Environment.GetEnvironmentVariable("RW_INSTALLER_RECHNERNAME");
            return string.IsNullOrEmpty(s) ? Environment.MachineName : s;
        }

        /// <summary>issue-166, I2: gibt es in bekannteOrdner der Nutzlast einen Eintrag für diesen Rechner, ist es der früher gewählte Ordner des Harness, sonst leer. Der Vergleich beachtet Groß und Klein nicht; ist der Name im Feld rechner länger als 15 Zeichen
        /// (der NetBIOS-Name unter Windows hat höchstens 15), gilt der Vergleich nach Kürzung auf 15. Mehr als ein Eintrag für denselben Rechner: der erste gilt (Rootwork liefert je Rechner einen).</summary>
        public static string FruehererOrdner(Nutzlast p) { return FruehererOrdner(p, RechnerName()); }

        public static string FruehererOrdner(Nutzlast p, string rechnername)
        {
            if (p == null || string.IsNullOrEmpty(rechnername)) return "";
            foreach (BekannterOrdner b in p.BekannteOrdner)
            {
                string feld = b.Rechner.Length > 15 ? b.Rechner.Substring(0, 15) : b.Rechner;
                if (string.Equals(feld, rechnername, StringComparison.OrdinalIgnoreCase)) return Environment.ExpandEnvironmentVariables(b.Ordner);
            }
            return "";
        }

        /// <summary>Der Ordner des Harness auf diesem Rechner, sonst leer: im Kandidaten selbst oder an dem freien Platz, an den der Installer ausweicht (Ablauf.HarnessPlatz). Auch der alte Harness und ein nur angefangener zählen (Ablauf.HatEinenHarness).</summary>
        public static string HarnessFinden(Nutzlast p)
        {
            foreach (string k in Kandidaten(p))
            {
                try
                {
                    string platz = Ablauf.HarnessPlatz(k);
                    if (!string.IsNullOrEmpty(platz) && Ablauf.HatEinenHarness(platz)) return platz.TrimEnd('\\', '/');
                }
                catch (Exception) { }
            }
            // kein Harness mehr, aber der Rest eines Harness, dessen Entfernen der Installer begonnen hat (sein `uninstall` hat seine Dateien schon genommen): dort geht das Deinstallieren weiter
            foreach (string k in Kandidaten(p))
            {
                try
                {
                    string rest = Ablauf.DeinstallationsRestFinden(k);
                    if (rest.Length > 0) return rest.TrimEnd('\\', '/');
                }
                catch (Exception) { }
            }
            return "";
        }

        /// <summary>Ein Harness im Ordner (auch der alte, den der Installer dabei ablöst): „Aktualisieren“ vorgewählt; nur der Rest eines halb entfernten: „Deinstallieren“; sonst „Installieren“.</summary>
        /// <summary>Die Namen, mit denen ein Aufruf eine Aktion vorwählt (--weg).</summary>
        public static readonly string[] Wegnamen = new string[] { "aktualisieren", "reparieren", "neu", "installieren", "deinstallieren" };

        /// <summary>Die genannte Aktion, wenn sie hier geht, sonst die übliche Vorwahl.</summary>
        public static Startweg Vorwahl(string gefunden, string wunsch)
        {
            if (wunsch == "neu" || wunsch == "installieren") return Startweg.Installieren;
            if (wunsch == "aktualisieren" && gefunden.Length > 0) return Startweg.Aktualisieren;
            if (wunsch == "reparieren" && Reparierbar(gefunden)) return Startweg.Reparieren;
            if (wunsch == "deinstallieren" && gefunden.Length > 0) return Startweg.Deinstallieren;
            return Vorwahl(gefunden);
        }

        public static Startweg Vorwahl(string gefunden)
        {
            if (gefunden.Length == 0) return Startweg.Installieren;
            if (Ablauf.HatDeinstallationsRest(gefunden)) return Startweg.Deinstallieren;
            return Ablauf.HarnessEingerichtet(gefunden) || Ablauf.HatAltenHarness(gefunden) ? Startweg.Aktualisieren : Startweg.Installieren;
        }

        /// <summary>Reparieren geht mit einem Harness dieser Art im Ordner, nicht mit dem alten und nicht mit dem Rest eines entfernten.</summary>
        public static bool Reparierbar(string gefunden)
        {
            return gefunden.Length > 0 && !Ablauf.HatDeinstallationsRest(gefunden) && !Ablauf.HatAltenHarness(gefunden) && Ablauf.HatEinenHarness(gefunden);
        }

        /// <summary>Die Zeile des Selbsttests: was die Startseite vorwählt und was möglich ist.</summary>
        public static string Zeile(Nutzlast p)
        {
            string g = HarnessFinden(p);
            return "Start: Vorwahl " + Vorwahl(g, p.Wunschweg).ToString().ToLowerInvariant() + ", Harness gefunden " + (g.Length > 0 ? "ja (" + g + ")" : "nein") + ", Reparieren " + (Reparierbar(g) ? "möglich" : "nicht möglich") + ", Deinstallieren " + (g.Length > 0 ? "möglich" : "nicht möglich");
        }
    }

    /// <summary>Eine Karte zur Wahl auf der Startseite (eine von mehreren): runder Wahlpunkt, Titel, darunter ein Satz. Gewählt: grün gerahmt und hinterlegt. Nicht wählbar: grau, mit dem Satz, warum.</summary>
    public class Wahlkarte : Gezeichnet
    {
        public string Titel = "", Satz = "";
        bool gewaehlt, waehlbar = true;
        bool ueber;
        /// <summary>Die Person hat die Karte angeklickt (oder mit Leertaste oder Eingabe gewählt); die Seite entscheidet, welche Karte danach gewählt ist.</summary>
        public event EventHandler Angeklickt;

        public Wahlkarte()
        {
            SetStyle(ControlStyles.Selectable, true);
            TabStop = true;
            Cursor = Cursors.Hand;
        }

        public bool Gewaehlt { get { return gewaehlt; } set { if (gewaehlt == value) return; gewaehlt = value; Invalidate(); } }

        public bool Waehlbar
        {
            get { return waehlbar; }
            set { if (waehlbar == value) return; waehlbar = value; TabStop = value; Cursor = value ? Cursors.Hand : Cursors.Default; Invalidate(); }
        }

        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); ueber = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); ueber = false; Invalidate(); }
        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }

        protected override void OnClick(EventArgs e)
        {
            base.OnClick(e);
            if (waehlbar) { Focus(); if (Angeklickt != null) Angeklickt(this, EventArgs.Empty); }
        }

        protected override bool IsInputKey(Keys k) { return k == Keys.Space || k == Keys.Return || base.IsInputKey(k); }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (waehlbar && (e.KeyCode == Keys.Space || e.KeyCode == Keys.Return)) { if (Angeklickt != null) Angeklickt(this, EventArgs.Empty); e.Handled = true; }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Hinten);
            Stil.Glatt(g);
            RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            if (!waehlbar) { Stil.FuelleRund(g, r, 14f, Stil.Leiste); Stil.RandRund(g, r, 14f, Stil.Linie, 1f); }
            else if (gewaehlt) { Stil.FuelleRund(g, r, 14f, Stil.AkzentHell); Stil.RandRund(g, r, 14f, Stil.Akzent, 1.8f); }
            else { Stil.FuelleRund(g, r, 14f, ueber ? Stil.Schwebe : Color.White); Stil.RandRund(g, r, 14f, Stil.Rand, 1f); }
            if (Focused && ShowFocusCues) Stil.RandRund(g, RectangleF.Inflate(r, -3f, -3f), 11f, Stil.AkzentMatt, 2f);
            // der Wahlpunkt
            RectangleF k = new RectangleF(22, Height / 2f - 10f, 20, 20);
            if (!waehlbar) Stil.RandRund(g, k, 10f, Stil.Linie, 1.4f);
            else if (gewaehlt) { Stil.FuelleRund(g, k, 10f, Stil.Akzent); Stil.FuelleRund(g, RectangleF.Inflate(k, -6f, -6f), 4f, Color.White); }
            else Stil.RandRund(g, k, 10f, Stil.Rand, 1.4f);
            Stil.Schreibe(g, Titel, Stil.Gross, new Rectangle(60, 12, Width - 84, 26), waehlbar ? Stil.Tinte : Stil.Nebel, false);
            // auch der Satz einer Karte, die nicht geht, bleibt gut lesbar: er sagt, warum
            Stil.Schreibe(g, Satz, Stil.Text, new Rectangle(60, 40, Width - 84, Height - 44), Stil.Nebel, true);
        }
    }
}
