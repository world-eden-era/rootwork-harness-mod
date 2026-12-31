// Die Gestaltung des Installers (Owner 26.11.2026: „Könnten wir den Installer vielleicht nochmal wirklich visuell … richtig geil überarbeiten lassen, diese Ladezustände einfügen lassen“; „Ich will bitte nicht, dass das so nach diesem
// klassischen 2000er Windows aussieht“; „eher apple like“, „oder claude code/ apple like“). Hell und ruhig: eine warme, helle Seitenleiste mit dem Weg durch die Schritte, eine weiße Fläche, runde Knöpfe, eine Akzentfarbe (Grün von Rootwork).
// Alle Bedienelemente sind selbst gezeichnet (keine Listen, Fortschrittsbalken und Knöpfe im Stil von Windows): Schrittliste, Werkzeugliste, Fortschritt, Filterknopf, Haken, Statuszeile mit laufendem Kreis, Codefeld, Feldrahmen, Gleitfeld.
// Ladezustände: ein Kreis dreht sich, solange der Installer arbeitet oder wartet (Statuszeile, laufende Zeile der Schrittliste, Punkt der Seitenleiste), und wird zum Haken, wenn es fertig ist. Ein Takt (30 Bilder je Sekunde) zeichnet
// nur, was gerade läuft. Schriften: Segoe UI Variable (Windows 11), sonst Segoe UI. Sprachstand C# 5.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace RootworkInstaller
{
    public static class Stil
    {
        // Farben: warmes Weiß und Grau wie Papier, dunkle Schrift, ein Grün als Akzent; die Kontraste der Schrift liegen über 4,5:1 auf Weiß
        public static readonly Color Leiste = Farbe(0xF4, 0xF3, 0xEE), Flaeche = Color.White, Linie = Farbe(0xEC, 0xEA, 0xE2), Rand = Farbe(0xD6, 0xD3, 0xC9), Schwebe = Farbe(0xF7, 0xF6, 0xF2),
            Tinte = Farbe(0x1F, 0x1E, 0x1D), Nebel = Farbe(0x6B, 0x69, 0x63), Blass = Farbe(0xB3, 0xB0, 0xA6),
            Akzent = Farbe(0x16, 0x79, 0x4F), AkzentDunkel = Farbe(0x10, 0x5E, 0x3D), AkzentHell = Farbe(0xE8, 0xF3, 0xEC), AkzentMatt = Farbe(0xB7, 0xD4, 0xC4),
            Warnung = Farbe(0x96, 0x58, 0x0A), WarnungHell = Farbe(0xFB, 0xF1, 0xE2), Fehler = Farbe(0xB4, 0x23, 0x18), FehlerHell = Farbe(0xFD, 0xEC, 0xEA);

        static Color Farbe(int r, int g, int b) { return Color.FromArgb(r, g, b); }

        public static readonly Font Text = Schrift(10f, false, false), TextFett = Schrift(10f, true, false), Klein = Schrift(9f, false, false), KleinFett = Schrift(9f, true, false),
            Titel = Schrift(18f, true, true), Gross = Schrift(13f, true, true), Einleitung = Schrift(11.5f, false, false), Marke = Schrift(12f, true, true), Code = new Font("Consolas", 22f, FontStyle.Bold);

        /// <summary>Segoe UI Variable, wenn Windows sie hat (ab Windows 11), sonst Segoe UI.</summary>
        static Font Schrift(float pt, bool fett, bool anzeige)
        {
            string[] namen = anzeige ? (fett ? new string[] { "Segoe UI Variable Display Semib", "Segoe UI Semibold" } : new string[] { "Segoe UI Variable Display", "Segoe UI" })
                : (fett ? new string[] { "Segoe UI Variable Text Semibold", "Segoe UI Semibold" } : new string[] { "Segoe UI Variable Text", "Segoe UI" });
            foreach (string n in namen)
            {
                try
                {
                    Font f = new Font(n, pt);
                    if (string.Equals(f.Name, n, StringComparison.OrdinalIgnoreCase)) return f;
                    f.Dispose();
                }
                catch (Exception) { }
            }
            return new Font("Segoe UI", pt, fett ? FontStyle.Bold : FontStyle.Regular);
        }

        public static GraphicsPath Rund(RectangleF r, float radius)
        {
            GraphicsPath p = new GraphicsPath();
            float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height));
            if (d <= 1f) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        public static void Glatt(Graphics g) { g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality; }

        public static void FuelleRund(Graphics g, RectangleF r, float radius, Color farbe)
        {
            using (GraphicsPath p = Rund(r, radius)) using (SolidBrush b = new SolidBrush(farbe)) g.FillPath(b, p);
        }

        public static void RandRund(Graphics g, RectangleF r, float radius, Color farbe, float breite)
        {
            using (GraphicsPath p = Rund(r, radius)) using (Pen pen = new Pen(farbe, breite)) g.DrawPath(pen, p);
        }

        public static void Schreibe(Graphics g, string text, Font f, Rectangle r, Color farbe, bool umbrechen)
        {
            TextRenderer.DrawText(g, text ?? "", f, r, farbe, TextFormatFlags.NoPrefix | TextFormatFlags.Left | TextFormatFlags.Top | (umbrechen ? TextFormatFlags.WordBreak : TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis));
        }

        public static int HoeheVon(string text, Font f, int breite)
        {
            return TextRenderer.MeasureText(string.IsNullOrEmpty(text) ? " " : text, f, new Size(Math.Max(10, breite), 0), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix).Height;
        }

        // ---- der Takt für alles, was sich dreht oder schimmert (nur auf dem Thread der Oberfläche)

        static Timer takt;
        static readonly List<Control> animiert = new List<Control>();

        public static void Animieren(Control c, bool an)
        {
            if (an)
            {
                if (!animiert.Contains(c)) animiert.Add(c);
                if (takt == null)
                {
                    takt = new Timer { Interval = 33 };
                    takt.Tick += delegate
                    {
                        foreach (Control x in animiert.ToArray())
                        {
                            if (x.IsDisposed) animiert.Remove(x);
                            else if (x.Visible) x.Invalidate();
                        }
                        if (animiert.Count == 0) takt.Stop();
                    };
                }
                takt.Start();
            }
            else animiert.Remove(c);
        }

        /// <summary>Der Winkel des laufenden Kreises (eine Umdrehung in 0,9 Sekunden).</summary>
        public static float Winkel { get { return (Environment.TickCount & 0x7fffffff) % 900 * 360f / 900f; } }

        /// <summary>Ein Wert von 0 bis 1, der in periode Millisekunden einmal durchläuft (für das Schimmern).</summary>
        public static float Lauf(int periode) { return (Environment.TickCount & 0x7fffffff) % periode / (float)periode; }

        // ---- Zeichen: Haken, Kreuz, Hinweis, laufender Kreis, offener Kreis, Strich (übersprungen)

        public enum Art { Keine, Wartet, Offen, Laeuft, Fertig, Hinweis, Fehler, Uebersprungen }

        public static void Zeichen(Graphics g, RectangleF r, Art art)
        {
            Glatt(g);
            switch (art)
            {
                case Art.Laeuft: Kreisel(g, r, Akzent); break;
                case Art.Fertig:
                    using (SolidBrush b = new SolidBrush(Akzent)) g.FillEllipse(b, r);
                    Haekchen(g, r, Color.White, Math.Max(1.6f, r.Width / 9f));
                    break;
                case Art.Fehler:
                    using (SolidBrush b = new SolidBrush(Fehler)) g.FillEllipse(b, r);
                    using (Pen p = new Pen(Color.White, Math.Max(1.6f, r.Width / 9f)) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                    {
                        g.DrawLine(p, r.X + r.Width * 0.35f, r.Y + r.Height * 0.35f, r.X + r.Width * 0.65f, r.Y + r.Height * 0.65f);
                        g.DrawLine(p, r.X + r.Width * 0.65f, r.Y + r.Height * 0.35f, r.X + r.Width * 0.35f, r.Y + r.Height * 0.65f);
                    }
                    break;
                case Art.Hinweis:
                    using (SolidBrush b = new SolidBrush(Warnung)) g.FillEllipse(b, r);
                    using (SolidBrush w = new SolidBrush(Color.White))
                    {
                        float s = r.Width / 9f;
                        g.FillEllipse(w, r.X + r.Width / 2f - s * 0.8f, r.Y + r.Height * 0.22f, s * 1.6f, s * 1.6f);
                        g.FillRectangle(w, r.X + r.Width / 2f - s * 0.7f, r.Y + r.Height * 0.44f, s * 1.4f, r.Height * 0.34f);
                    }
                    break;
                case Art.Offen:
                    using (Pen p = new Pen(Warnung, 1.6f)) g.DrawEllipse(p, RectangleF.Inflate(r, -1f, -1f));
                    using (SolidBrush b = new SolidBrush(Warnung)) g.FillEllipse(b, r.X + r.Width * 0.38f, r.Y + r.Height * 0.38f, r.Width * 0.24f, r.Height * 0.24f);
                    break;
                case Art.Wartet:
                    using (Pen p = new Pen(Rand, 1.6f)) g.DrawEllipse(p, RectangleF.Inflate(r, -1f, -1f));
                    break;
                case Art.Uebersprungen:
                    using (SolidBrush b = new SolidBrush(Blass)) g.FillEllipse(b, r);
                    using (Pen p = new Pen(Color.White, Math.Max(1.8f, r.Width / 8f)) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        g.DrawLine(p, r.X + r.Width * 0.3f, r.Y + r.Height / 2f, r.X + r.Width * 0.7f, r.Y + r.Height / 2f);
                    break;
            }
        }

        public static void Haekchen(Graphics g, RectangleF r, Color farbe, float breite)
        {
            using (Pen p = new Pen(farbe, breite) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                g.DrawLines(p, new PointF[] { new PointF(r.X + r.Width * 0.29f, r.Y + r.Height * 0.53f), new PointF(r.X + r.Width * 0.44f, r.Y + r.Height * 0.67f), new PointF(r.X + r.Width * 0.72f, r.Y + r.Height * 0.37f) });
        }

        public static void Kreisel(Graphics g, RectangleF r, Color farbe)
        {
            Glatt(g);
            RectangleF k = RectangleF.Inflate(r, -1.5f, -1.5f);
            float breite = Math.Max(2f, r.Width / 8f);
            using (Pen bahn = new Pen(Color.FromArgb(45, farbe), breite)) g.DrawEllipse(bahn, k);
            using (Pen p = new Pen(farbe, breite) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawArc(p, k, Winkel, 110);
        }

        // ---- Knöpfe: runde Pillen; „Weiter“ ist der eine Hauptknopf, Anmelden und Öffnen sind getönt, der Rest hell mit Rand, Abbrechen und Protokoll leise

        enum KnopfArt { Haupt, Akzent, Zweit, Leise }

        static KnopfArt ArtVon(Button b)
        {
            string n = b.Name ?? "";
            // „zweit“: „Weiter“ tritt zurück, wo ein anderer Knopf der Hauptknopf ist („Ohne Agentenkonto weiter“, solange der Code wartet)
            if ("zweit".Equals(b.Tag as string)) return KnopfArt.Zweit;
            if (n == "weiter" || "haupt".Equals(b.Tag as string)) return KnopfArt.Haupt;
            if (n == "abbrechen" || n == "protokoll") return KnopfArt.Leise;
            if (n.EndsWith("-oeffnen", StringComparison.Ordinal) || n.EndsWith("-knopf", StringComparison.Ordinal) || n.EndsWith("-anmelden", StringComparison.Ordinal)) return KnopfArt.Akzent;
            return KnopfArt.Zweit;
        }

        /// <summary>Gibt einem Knopf das Aussehen (er zeichnet sich danach selbst); ein zweiter Aufruf tut nichts.</summary>
        public static void Knopf(Button b)
        {
            if ("gestaltet".Equals(b.AccessibleDescription)) return;
            b.AccessibleDescription = "gestaltet";
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = 0;
            b.UseVisualStyleBackColor = false;
            b.Cursor = Cursors.Hand;
            b.Font = TextFett;
            EventHandler neu = delegate { b.Invalidate(); };
            MouseEventHandler maus = delegate { b.Invalidate(); };
            b.MouseEnter += neu; b.MouseLeave += neu; b.MouseDown += maus; b.MouseUp += maus; b.EnabledChanged += neu; b.GotFocus += neu; b.LostFocus += neu; b.TextChanged += neu;
            b.Paint += delegate (object s, PaintEventArgs e) { KnopfZeichnen((Button)s, e.Graphics); };
        }

        static void KnopfZeichnen(Button b, Graphics g)
        {
            Color hinten = b.Parent != null ? b.Parent.BackColor : Flaeche;
            g.Clear(hinten);
            Glatt(g);
            bool ueber = b.Enabled && b.ClientRectangle.Contains(b.PointToClient(Cursor.Position));
            bool druck = ueber && (Control.MouseButtons & MouseButtons.Left) != 0;
            KnopfArt art = ArtVon(b);
            Color fuell = Color.Empty, rand = Color.Empty, schrift = Tinte;
            switch (art)
            {
                case KnopfArt.Haupt:
                    fuell = !b.Enabled ? AkzentMatt : (druck ? AkzentDunkel : (ueber ? Farbe(0x13, 0x6B, 0x46) : Akzent)); schrift = Color.White; break;
                case KnopfArt.Akzent:
                    fuell = !b.Enabled ? Leiste : (druck ? Farbe(0xCF, 0xE6, 0xD9) : (ueber ? Farbe(0xDC, 0xED, 0xE3) : AkzentHell)); schrift = b.Enabled ? AkzentDunkel : Blass; break;
                case KnopfArt.Zweit:
                    fuell = druck ? Leiste : (ueber ? Schwebe : Color.White); rand = b.Enabled ? Rand : Linie; schrift = b.Enabled ? Tinte : Blass; break;
                default:
                    fuell = druck ? Linie : (ueber ? Leiste : Color.Empty); schrift = b.Enabled ? Nebel : Blass; break;
            }
            RectangleF r = new RectangleF(0.5f, 0.5f, b.Width - 1.5f, b.Height - 1.5f);
            float radius = b.Height / 2f;
            if (fuell != Color.Empty) FuelleRund(g, r, radius, fuell);
            if (rand != Color.Empty) RandRund(g, r, radius, rand, 1f);
            if (b.Focused && !ueber) RandRund(g, RectangleF.Inflate(r, -2f, -2f), radius - 2f, Color.FromArgb(150, Akzent), 2f);
            TextRenderer.DrawText(g, b.Text, b.Font, b.ClientRectangle, schrift, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis);
        }

        /// <summary>Gestaltet alle Knöpfe unter c (auch später hinzugefügte).</summary>
        public static void KnoepfeGestalten(Control c)
        {
            foreach (Control k in c.Controls) { Button b = k as Button; if (b != null) Knopf(b); else KnoepfeGestalten(k); }
            c.ControlAdded += delegate (object s, ControlEventArgs e) { Button b = e.Control as Button; if (b != null) Knopf(b); };
        }
    }

    /// <summary>Das Bild des Fensters in der Titelleiste und in der Taskleiste: dasselbe Zeichen wie oben in der Seitenleiste (statt des Standardbildes von Windows).</summary>
    public static class Fensterbild
    {
        public static Icon Erzeugen()
        {
            try
            {
                using (Bitmap b = new Bitmap(32, 32))
                {
                    using (Graphics g = Graphics.FromImage(b))
                    {
                        g.Clear(Color.Transparent);
                        Stil.Glatt(g);
                        Stil.FuelleRund(g, new RectangleF(1, 1, 30, 30), 8f, Stil.Akzent);
                        using (Pen p = new Pen(Color.White, 2.4f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        {
                            g.DrawLine(p, 16, 7, 16, 25);
                            g.DrawBezier(p, 16, 17, 16, 22, 11, 22, 9, 26);
                            g.DrawBezier(p, 16, 17, 16, 22, 21, 22, 23, 26);
                        }
                    }
                    return Icon.FromHandle(b.GetHicon());
                }
            }
            catch (Exception) { return null; }
        }
    }

    /// <summary>Rückfragen und Hinweise im Stil des Installers statt der Meldungsfenster von Windows (Owner 26.11.2026: „nicht … klassischen 2000er Windows“): ein weißes Feld mit Schatten über dem Fenster, Titel, Satz und runde Knöpfe.
    /// Esc wählt den zweiten Knopf (bei „Abbrechen?“ also weiterarbeiten), Enter den hervorgehobenen.</summary>
    public class Rueckfrage : Form
    {
        const int Breite = 460;

        Rueckfrage(string titel, string text, string ja, string nein)
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterParent;
            ShowInTaskbar = false;
            BackColor = Color.White;
            Font = Stil.Text;
            Text = titel;
            KeyPreview = true;
            int textHoehe = Stil.HoeheVon(text, Stil.Text, Breite - 56) + 4;
            Label kopf = new Label { Text = titel, Font = Stil.Gross, ForeColor = Stil.Tinte, Left = 28, Top = 24, Width = Breite - 56, Height = 28, UseMnemonic = false, BackColor = Color.White };
            Label satz = new Label { Text = text, Font = Stil.Text, ForeColor = Stil.Nebel, Left = 28, Top = 60, Width = Breite - 56, Height = textHoehe, UseMnemonic = false, BackColor = Color.White };
            int unten = 60 + textHoehe + 24;
            Controls.Add(kopf); Controls.Add(satz);
            Button hauptKnopf = new Button { Name = "rueckfrage-ja", Text = ja, Tag = "haupt", Height = 38, Top = unten, DialogResult = DialogResult.Yes };
            hauptKnopf.Width = Math.Max(120, TextRenderer.MeasureText(ja, Stil.TextFett).Width + 40);
            hauptKnopf.Left = Breite - 28 - hauptKnopf.Width;
            Controls.Add(hauptKnopf);
            AcceptButton = hauptKnopf;
            CancelButton = hauptKnopf;
            if (!string.IsNullOrEmpty(nein))
            {
                // bei einer Rückfrage ist der sichere Knopf (nein, zum Beispiel „Weiter installieren“) der hervorgehobene rechts und vorgewählt; der andere steht hell links daneben (früher: zweiter Knopf als Vorgabe)
                Button sicher = new Button { Name = "rueckfrage-nein", Text = nein, Tag = "haupt", Height = 38, Top = unten, DialogResult = DialogResult.No };
                sicher.Width = Math.Max(120, TextRenderer.MeasureText(nein, Stil.TextFett).Width + 40);
                sicher.Left = Breite - 28 - sicher.Width;
                hauptKnopf.Tag = null;
                hauptKnopf.Left = sicher.Left - 10 - hauptKnopf.Width;
                Controls.Add(sicher);
                CancelButton = sicher;
                AcceptButton = sicher;
                Shown += delegate { sicher.Focus(); };
            }
            Stil.KnoepfeGestalten(this);
            ClientSize = new Size(Breite, unten + 38 + 24);
        }

        // ein Schatten wie bei Menüs von Windows (CS_DROPSHADOW)
        protected override CreateParams CreateParams { get { CreateParams cp = base.CreateParams; cp.ClassStyle |= 0x00020000; return cp; } }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (Pen p = new Pen(Stil.Rand)) e.Graphics.DrawRectangle(p, 0, 0, Width - 1, Height - 1);
        }

        /// <summary>Eine Rückfrage mit zwei Knöpfen; wahr, wenn die Person den ersten (ja) gewählt hat.</summary>
        public static bool Frage(IWin32Window fenster, string titel, string text, string ja, string nein)
        {
            using (Rueckfrage f = new Rueckfrage(titel, text, ja, nein)) return f.ShowDialog(fenster) == DialogResult.Yes;
        }

        /// <summary>Ein Hinweis mit einem Knopf „OK“.</summary>
        public static void Meldung(IWin32Window fenster, string titel, string text)
        {
            using (Rueckfrage f = new Rueckfrage(titel, text, "OK", null)) f.ShowDialog(fenster);
        }
    }

    /// <summary>Gemeinsame Grundlage der selbst gezeichneten Felder: doppelt gepuffert, Hintergrund wie das Elternfeld.</summary>
    public class Gezeichnet : Control
    {
        public Gezeichnet()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Font = Stil.Text;
        }

        protected Color Hinten { get { return Parent != null ? Parent.BackColor : Stil.Flaeche; } }

        protected override void Dispose(bool disposing) { Stil.Animieren(this, false); base.Dispose(disposing); }
    }

    /// <summary>Eine Zeile Text mit Zeichen davor: ein laufender Kreis, solange etwas läuft (Art Laeuft), sonst Haken, Kreuz oder Hinweis. Beginnt der Text mit „✓ “ oder „✗ “, steht das Zeichen als Bild davor (der Text bleibt, wie er ist).
    /// Bei Haken und Kreuz zeichnet die Zeile die Zeichen ✓ und ✗ im Text nicht noch einmal.</summary>
    public class Statuszeile : Label
    {
        Stil.Art art;

        public Statuszeile()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            UseMnemonic = false;
            AutoSize = false;
        }

        public Stil.Art Art
        {
            get { return art; }
            set { if (art == value) return; art = value; Stil.Animieren(this, value == Stil.Art.Laeuft); Invalidate(); }
        }

        public bool Laeuft { get { return art == Stil.Art.Laeuft; } set { Art = value ? Stil.Art.Laeuft : Stil.Art.Keine; } }

        protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(BackColor == Color.Transparent ? (Parent != null ? Parent.BackColor : Stil.Flaeche) : BackColor);
            string t = Text ?? "";
            Stil.Art zeigen = art;
            // trägt der Text beides (zum Beispiel „✓ Verbunden. ✗ Der Harness fehlt noch“), ist es ein Hinweis, und die Zeichen bleiben im Text; sonst steht das Zeichen als Bild davor und nicht noch einmal im Text
            bool gemischt = t.IndexOf("✓", StringComparison.Ordinal) >= 0 && t.IndexOf("✗", StringComparison.Ordinal) >= 0;
            if (zeigen == Stil.Art.Keine)
            {
                if (gemischt && (t.StartsWith("✓ ", StringComparison.Ordinal) || t.StartsWith("✗ ", StringComparison.Ordinal))) zeigen = Stil.Art.Hinweis;
                else if (t.StartsWith("✓ ", StringComparison.Ordinal)) zeigen = Stil.Art.Fertig;
                else if (t.StartsWith("✗ ", StringComparison.Ordinal)) zeigen = Stil.Art.Fehler;
            }
            if (zeigen != Stil.Art.Keine && !gemischt) t = t.Replace("✓ ", "").Replace("✗ ", "");
            int x = 0;
            if (zeigen != Stil.Art.Keine)
            {
                float s = Math.Min(18f, Font.Height);
                float oben = Math.Max(0f, (Font.Height - s) / 2f + 1f);
                Stil.Zeichen(g, new RectangleF(1f, oben, s, s), zeigen);
                x = (int)s + 9;
            }
            Stil.Schreibe(g, t, Font, new Rectangle(x, 0, Math.Max(10, Width - x), Height), Enabled ? ForeColor : Stil.Blass, true);
        }

        protected override void Dispose(bool disposing) { Stil.Animieren(this, false); base.Dispose(disposing); }
    }

    /// <summary>Der Code von GitHub groß in einem hellen Feld: oben klein „Code“, darunter die Zeichen. Text bleibt „Code: XXXX-XXXX“ (so steht er auch im Text der Seite).</summary>
    public class Codefeld : Label
    {
        public Codefeld()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            UseMnemonic = false;
            AutoSize = false;
        }

        protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Stil.Flaeche);
            Stil.Glatt(g);
            Stil.FuelleRund(g, new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 12f, Stil.Leiste);
            string code = (Text ?? "").StartsWith("Code: ", StringComparison.Ordinal) ? Text.Substring(6) : Text;
            Stil.Schreibe(g, "Code", Stil.Klein, new Rectangle(18, 8, Width - 36, 18), Stil.Nebel, false);
            TextRenderer.DrawText(g, code, Stil.Code, new Rectangle(16, 22, Width - 32, Height - 26), Stil.Tinte, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        }
    }

    /// <summary>Der Fortschritt einer Seite: ein schmaler runder Balken; solange etwas läuft, wandert ein heller Schimmer über den gefüllten Teil (bei 0 ein laufendes Stück).</summary>
    public class Fortschritt : Gezeichnet
    {
        int wert;
        bool laeuft;

        public int Value { get { return wert; } set { int v = Math.Max(0, Math.Min(100, value)); if (v != wert) { wert = v; Invalidate(); } } }

        public bool Laeuft { get { return laeuft; } set { if (laeuft == value) return; laeuft = value; Stil.Animieren(this, value); Invalidate(); } }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Hinten);
            Stil.Glatt(g);
            RectangleF bahn = new RectangleF(0, 0, Width - 1, Height - 1);
            float r = Height / 2f;
            Stil.FuelleRund(g, bahn, r, Stil.Linie);
            float voll = (Width - 1) * wert / 100f;
            if (voll > 0.5f)
            {
                RectangleF teil = new RectangleF(0, 0, Math.Max(Height, voll), Height - 1);
                Stil.FuelleRund(g, teil, r, Stil.Akzent);
                if (laeuft && voll > 30)
                {
                    float x = -80 + Stil.Lauf(1600) * (teil.Width + 160);
                    using (GraphicsPath p = Stil.Rund(teil, r))
                    using (LinearGradientBrush b = new LinearGradientBrush(new RectangleF(x, 0, 80, Height), Color.FromArgb(0, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), 0f))
                    {
                        ColorBlend cb = new ColorBlend { Colors = new Color[] { Color.FromArgb(0, 255, 255, 255), Color.FromArgb(110, 255, 255, 255), Color.FromArgb(0, 255, 255, 255) }, Positions = new float[] { 0f, 0.5f, 1f } };
                        b.InterpolationColors = cb;
                        Region alt = g.Clip;
                        g.SetClip(p, CombineMode.Intersect);
                        g.FillRectangle(b, x, 0, 80, Height);
                        g.Clip = alt; alt.Dispose();
                    }
                }
            }
            else if (laeuft)
            {
                float breite = Width * 0.22f;
                float x = -breite + Stil.Lauf(1400) * (Width + breite);
                Region alt = g.Clip;
                using (GraphicsPath p = Stil.Rund(bahn, r)) { g.SetClip(p, CombineMode.Intersect); Stil.FuelleRund(g, new RectangleF(x, 0, breite, Height - 1), r, Stil.Akzent); }
                g.Clip = alt; alt.Dispose();
            }
        }
    }

    /// <summary>Eine Zeile der Schrittliste: Zeichen (für den Text der Seite: ✓, …, i, ✗, •), Titel, Stand und Art des Zeichens; Farbe des Stands, wenn nicht nach der Art.</summary>
    public class Schrittzeile
    {
        public string Zeichen = "", Titel = "", Stand = "";
        public Stil.Art Art = Stil.Art.Wartet;
        public Color Farbe = Color.Empty;
    }

    /// <summary>Gemeinsam für die zwei Listen (Schritte, Werkzeuge): eine weiße Fläche mit runden Ecken, Mausrad, rechts eine schmale Leiste zum Ziehen, wenn der Inhalt länger ist.</summary>
    public abstract class Blattliste : Gezeichnet
    {
        protected int versatz, gesamt;
        const int LeistenBreite = 14;
        /// <summary>Wo die Maus die Leiste gegriffen hat (Abstand zum oberen Ende des Griffs); -1: sie zieht nicht.</summary>
        float griff = -1f;

        protected Blattliste()
        {
            SetStyle(ControlStyles.Selectable, true);
            TabStop = true;
        }

        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); if (gesamt > Height) Focus(); }

        /// <summary>Liegt x über der Leiste? Dort setzt ein Klick nie einen Haken.</summary>
        protected bool AufLeiste(int x) { return gesamt > Height && x >= Width - LeistenBreite; }

        /// <summary>Zieht die Maus gerade die Leiste? WinForms meldet MouseClick vor MouseUp, auch nach einem Zug: dann ist es kein Klick auf eine Zeile, auch wenn die Maus seitlich der Leiste losgelassen wird.</summary>
        protected bool Zieht { get { return griff >= 0; } }

        float GriffHoehe { get { return Math.Max(30f, (Height - 16f) * Height / gesamt); } }
        float GriffOben { get { return 8f + (Height - 16f - GriffHoehe) * versatz / Math.Max(1f, gesamt - Height + 2f); } }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left || !AufLeiste(e.X)) return;
            // auf dem Griff bleibt er unter der Maus, daneben springt seine Mitte dorthin
            griff = e.Y >= GriffOben && e.Y <= GriffOben + GriffHoehe ? e.Y - GriffOben : GriffHoehe / 2f;
            Ziehe(e.Y);
        }

        protected override void OnMouseMove(MouseEventArgs e) { base.OnMouseMove(e); if (griff >= 0) Ziehe(e.Y); }

        protected override void OnMouseUp(MouseEventArgs e) { base.OnMouseUp(e); griff = -1f; }

        void Ziehe(int y)
        {
            float anteil = (y - griff - 8f) / Math.Max(1f, Height - 16f - GriffHoehe);
            Rolle((int)Math.Round(anteil * Math.Max(0, gesamt - Height + 2)) - versatz);
        }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            base.OnMouseWheel(e);
            Rolle(-e.Delta * 48 / 120);
        }

        protected void Rolle(int um)
        {
            int neu = Math.Max(0, Math.Min(Math.Max(0, gesamt - Height + 2), versatz + um));
            if (neu != versatz) { versatz = neu; Invalidate(); }
        }

        /// <summary>Holt den Bereich von oben bis unten (in Inhaltskoordinaten) ins Bild.</summary>
        protected void InsBild(int oben, int unten)
        {
            if (oben < versatz) versatz = oben;
            else if (unten > versatz + Height - 2) versatz = Math.Max(0, unten - Height + 2);
        }

        protected void Rahmen(Graphics g, bool fuellen)
        {
            g.Clear(Hinten);
            Stil.Glatt(g);
            RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            if (fuellen) Stil.FuelleRund(g, r, 12f, Color.White);
        }

        protected void Abschluss(Graphics g)
        {
            Stil.Glatt(g);
            RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            Stil.RandRund(g, r, 12f, Focused && ShowFocusCues ? Stil.AkzentMatt : Stil.Linie, 1f);
            if (gesamt > Height) Stil.FuelleRund(g, new RectangleF(Width - 10f, GriffOben, 6f, GriffHoehe), 3f, Color.FromArgb(70, 0, 0, 0));
        }

        protected Region RundClip(Graphics g)
        {
            Region alt = g.Clip;
            using (GraphicsPath p = Stil.Rund(new RectangleF(1, 1, Width - 2, Height - 2), 11f)) g.SetClip(p, CombineMode.Intersect);
            return alt;
        }
    }

    /// <summary>Die Liste der Schritte einer Seite (Prüfliste, Grundinstallation, Verbinden, Installation der Werkzeuge): je Zeile Zeichen, Titel und Stand; die laufende Zeile ist hell grün hinterlegt, ihr Zeichen dreht sich,
    /// und die Liste rollt sie ins Bild. Laedt: Platzhalter-Zeilen, die schimmern, solange noch nichts gemessen ist.</summary>
    public class Schrittliste : Blattliste
    {
        public readonly List<Schrittzeile> Zeilen = new List<Schrittzeile>();
        readonly List<int> hoehen = new List<int>();
        bool laedt;
        const int ZeichenX = 18, TitelX = 50;

        /// <summary>Die Liste zeigt nur an: kein Halt beim Weiterspringen mit der Tabulatortaste (rollen lässt sie sich mit dem Mausrad, wenn die Maus darüber steht).</summary>
        public Schrittliste() { TabStop = false; }

        /// <summary>Enge Zeilen (Prüfliste): alle Zeilen sollen ohne Rollen auf die Seite passen.</summary>
        public bool Kompakt;

        /// <summary>Die Höhe, bei der alle Zeilen ohne Rollen zu sehen sind.</summary>
        public int InhaltHoehe { get { return gesamt + 2; } }

        int Rand0 { get { return Kompakt ? 8 : 12; } }

        public bool Laedt { get { return laedt; } set { laedt = value; Animiere(); Invalidate(); } }

        int TitelBreite { get { return Math.Max(140, (int)((Width - TitelX) * 0.36)); } }
        int StandX { get { return TitelX + TitelBreite + 16; } }
        int StandBreite { get { return Math.Max(60, Width - StandX - 20); } }

        public void Setze(IEnumerable<Schrittzeile> zeilen)
        {
            Zeilen.Clear();
            Zeilen.AddRange(zeilen);
            laedt = false;
            Messen();
            int i = Zeilen.FindIndex(x => x.Art == Stil.Art.Laeuft);
            if (i >= 0) { int oben = 0; for (int k = 0; k < i; k++) oben += hoehen[k]; InsBild(oben, oben + hoehen[i]); }
            Animiere();
            Invalidate();
        }

        void Animiere() { Stil.Animieren(this, laedt || Zeilen.Exists(x => x.Art == Stil.Art.Laeuft)); }

        void Messen()
        {
            hoehen.Clear();
            gesamt = 0;
            foreach (Schrittzeile z in Zeilen)
            {
                int h = Math.Max(Stil.HoeheVon(z.Titel, Stil.TextFett, TitelBreite), Stil.HoeheVon(z.Stand, Stil.Text, StandBreite));
                h = Math.Max(Kompakt ? 36 : 44, h + 2 * Rand0);
                hoehen.Add(h);
                gesamt += h;
            }
            if (versatz > Math.Max(0, gesamt - Height + 2)) versatz = Math.Max(0, gesamt - Height + 2);
        }

        protected override void OnResize(EventArgs e) { base.OnResize(e); Messen(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            Rahmen(g, true);
            Region alt = RundClip(g);
            if (laedt || Zeilen.Count == 0)
            {
                // Platzhalter: vier Zeilen, deren Balken schimmern
                float glanz = Stil.Lauf(1500);
                for (int i = 0; i < 4; i++)
                {
                    int y = i * 44;
                    if (i > 0) using (Pen p = new Pen(Stil.Linie)) g.DrawLine(p, 16, y, Width - 16, y);
                    int a = (int)(150 + 80 * Math.Sin((glanz + i * 0.15) * Math.PI * 2));
                    Color c = Color.FromArgb(Math.Max(0, Math.Min(255, a)), Stil.Linie);
                    if (!laedt) c = Stil.Linie;
                    Stil.FuelleRund(g, new RectangleF(ZeichenX, y + 13, 18, 18), 9f, c);
                    Stil.FuelleRund(g, new RectangleF(TitelX, y + 16, TitelBreite * 0.7f, 12), 6f, c);
                    Stil.FuelleRund(g, new RectangleF(StandX, y + 16, StandBreite * (0.35f + 0.12f * (i % 3)), 12), 6f, c);
                }
            }
            else
            {
                int y = -versatz;
                for (int i = 0; i < Zeilen.Count; i++)
                {
                    Schrittzeile z = Zeilen[i];
                    int h = hoehen[i];
                    if (y + h >= 0 && y <= Height)
                    {
                        if (z.Art == Stil.Art.Laeuft) using (SolidBrush b = new SolidBrush(Stil.AkzentHell)) g.FillRectangle(b, 0, y, Width, h);
                        else if (z.Art == Stil.Art.Fehler) using (SolidBrush b = new SolidBrush(Stil.FehlerHell)) g.FillRectangle(b, 0, y, Width, h);
                        if (i > 0) using (Pen p = new Pen(Stil.Linie)) g.DrawLine(p, 16, y, Width - 16, y);
                        Stil.Zeichen(g, new RectangleF(ZeichenX, y + Rand0 + 1, 18, 18), z.Art);
                        Stil.Schreibe(g, z.Titel, Stil.TextFett, new Rectangle(TitelX, y + Rand0, TitelBreite, h - Rand0 - 4), z.Art == Stil.Art.Wartet ? Stil.Nebel : Stil.Tinte, true);
                        Color fs = z.Farbe != Color.Empty ? z.Farbe : (z.Art == Stil.Art.Fertig ? Stil.Akzent : (z.Art == Stil.Art.Fehler ? Stil.Fehler : (z.Art == Stil.Art.Offen || z.Art == Stil.Art.Hinweis ? Stil.Warnung : Stil.Nebel)));
                        Stil.Schreibe(g, z.Stand, Stil.Text, new Rectangle(StandX, y + Rand0, StandBreite, h - Rand0 - 4), fs, true);
                    }
                    y += h;
                }
            }
            g.Clip = alt; alt.Dispose();
            Abschluss(g);
        }
    }

    /// <summary>Ein Eintrag der Werkzeugliste: eine Rubrik (Überschrift) oder ein Werkzeug mit Haken (wenn es anwählbar ist) oder Zeichen (installiert, geht nicht).</summary>
    public class Werkzeugeintrag
    {
        public bool IstRubrik, Waehlbar, Angehakt;
        public string Id = "", Name = "", Satz = "", Bereich = "";
        public Stil.Art Zeichen = Stil.Art.Keine;
        public Color SatzFarbe = Stil.Nebel;
    }

    /// <summary>Die Werkzeuge in Rubriken: je Werkzeug ein runder Haken, der Name, rechts der Bereich als kleines Schild, darunter der Satz der Prüfung. Ein Klick auf die Zeile setzt oder nimmt den Haken; Pfeiltasten und Leertaste gehen auch.
    /// Leer: ein Satz (Leer) statt der Zeilen.</summary>
    public class Werkzeugliste : Blattliste
    {
        public readonly List<Werkzeugeintrag> Eintraege = new List<Werkzeugeintrag>();
        public string Leer = "";
        public event EventHandler Geaendert;
        readonly List<int> hoehen = new List<int>();
        int ueber = -1, fokus = -1;
        const int HakenX = 18, NameX = 52;

        public void Setze(IEnumerable<Werkzeugeintrag> e)
        {
            Eintraege.Clear();
            Eintraege.AddRange(e);
            versatz = 0; fokus = -1;
            Messen();
            Invalidate();
        }

        int SatzBreite { get { return Math.Max(60, Width - NameX - 24); } }

        void Messen()
        {
            hoehen.Clear();
            gesamt = 0;
            foreach (Werkzeugeintrag w in Eintraege)
            {
                int h = w.IstRubrik ? 34 : 10 + 22 + (w.Satz.Length > 0 ? Stil.HoeheVon(w.Satz, Stil.Klein, SatzBreite) + 2 : 0) + 10;
                hoehen.Add(h);
                gesamt += h;
            }
            gesamt += 6;
        }

        protected override void OnResize(EventArgs e) { base.OnResize(e); Messen(); }

        int ZeileBei(int y)
        {
            int oben = -versatz;
            for (int i = 0; i < Eintraege.Count; i++) { if (y >= oben && y < oben + hoehen[i]) return i; oben += hoehen[i]; }
            return -1;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            int i = AufLeiste(e.X) ? -1 : ZeileBei(e.Y);
            if (i >= 0 && !Eintraege[i].Waehlbar) i = -1;
            Cursor = i >= 0 ? Cursors.Hand : Cursors.Default;
            if (i != ueber) { ueber = i; Invalidate(); }
        }

        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); ueber = -1; Invalidate(); }

        protected override void OnMouseClick(MouseEventArgs e)
        {
            base.OnMouseClick(e);
            // die Leiste rechts rollt nur: ein Klick dort oder das Ende eines Zugs setzt oder nimmt nie einen Haken
            if (Zieht || AufLeiste(e.X)) return;
            int i = ZeileBei(e.Y);
            if (i >= 0) { fokus = i; Umschalten(i); }
        }

        void Umschalten(int i)
        {
            if (i < 0 || i >= Eintraege.Count || !Eintraege[i].Waehlbar) return;
            Eintraege[i].Angehakt = !Eintraege[i].Angehakt;
            Invalidate();
            if (Geaendert != null) Geaendert(this, EventArgs.Empty);
        }

        protected override bool IsInputKey(Keys k) { return k == Keys.Up || k == Keys.Down || k == Keys.Space || base.IsInputKey(k); }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Space) { Umschalten(fokus); e.Handled = true; return; }
            int schritt = e.KeyCode == Keys.Down ? 1 : (e.KeyCode == Keys.Up ? -1 : 0);
            if (schritt == 0) return;
            int i = fokus;
            do { i += schritt; } while (i >= 0 && i < Eintraege.Count && !Eintraege[i].Waehlbar);
            if (i < 0 || i >= Eintraege.Count) return;
            fokus = i;
            int oben = 0; for (int k = 0; k < i; k++) oben += hoehen[k];
            InsBild(oben, oben + hoehen[i]);
            Invalidate();
            e.Handled = true;
        }

        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); if (fokus < 0) fokus = Eintraege.FindIndex(x => x.Waehlbar); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            Rahmen(g, true);
            Region alt = RundClip(g);
            if (Eintraege.Count == 0)
            {
                Stil.Schreibe(g, Leer, Stil.Text, new Rectangle(24, 22, Width - 48, Height - 30), Stil.Nebel, true);
            }
            int y = -versatz;
            for (int i = 0; i < Eintraege.Count; i++)
            {
                Werkzeugeintrag w = Eintraege[i];
                int h = hoehen[i];
                if (y + h >= 0 && y <= Height)
                {
                    if (w.IstRubrik)
                    {
                        if (i > 0) using (Pen p = new Pen(Stil.Linie)) g.DrawLine(p, 0, y + 3, Width, y + 3);
                        Stil.Schreibe(g, w.Name, Stil.KleinFett, new Rectangle(HakenX, y + 12, Width - 40, 20), Stil.Nebel, false);
                    }
                    else
                    {
                        if (i == ueber) Stil.FuelleRund(g, new RectangleF(6, y + 2, Width - 18, h - 4), 10f, Stil.Schwebe);
                        RectangleF k = new RectangleF(HakenX, y + 10, 20, 20);
                        if (w.Waehlbar)
                        {
                            Stil.Glatt(g);
                            if (w.Angehakt) { Stil.FuelleRund(g, k, 6f, Stil.Akzent); Stil.Haekchen(g, k, Color.White, 2.2f); }
                            else { Stil.FuelleRund(g, k, 6f, Color.White); Stil.RandRund(g, k, 6f, Stil.Rand, 1.4f); }
                            if (i == fokus && Focused && ShowFocusCues) Stil.RandRund(g, RectangleF.Inflate(k, 3, 3), 8f, Stil.AkzentMatt, 2f);
                        }
                        else Stil.Zeichen(g, RectangleF.Inflate(k, -1, -1), w.Zeichen == Stil.Art.Keine ? Stil.Art.Wartet : w.Zeichen);
                        int schildBreite = 0;
                        if (w.Bereich.Length > 0)
                        {
                            Size s = TextRenderer.MeasureText(w.Bereich, Stil.Klein);
                            schildBreite = s.Width + 16;
                            RectangleF schild = new RectangleF(Width - 20 - schildBreite, y + 10, schildBreite, 22);
                            Stil.FuelleRund(g, schild, 11f, Stil.Leiste);
                            TextRenderer.DrawText(g, w.Bereich, Stil.Klein, Rectangle.Round(schild), Stil.Nebel, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
                        }
                        Stil.Schreibe(g, w.Name, Stil.TextFett, new Rectangle(NameX, y + 10, Width - NameX - 32 - schildBreite, 22), w.Waehlbar || w.Zeichen == Stil.Art.Fertig ? Stil.Tinte : Stil.Nebel, false);
                        if (w.Satz.Length > 0) Stil.Schreibe(g, w.Satz, Stil.Klein, new Rectangle(NameX, y + 34, SatzBreite, h - 36), w.SatzFarbe, true);
                    }
                }
                y += h;
            }
            g.Clip = alt; alt.Dispose();
            Abschluss(g);
        }
    }

    /// <summary>Ein Knopf der Filterleiste: eine Pille, gewählt dunkel gefüllt mit Haken, sonst hell mit Rand. Er schaltet nicht selbst um (AutoCheck aus): die Seite entscheidet.</summary>
    public class Filterknopf : CheckBox
    {
        public Filterknopf()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            AutoSize = false; AutoCheck = false; Height = 28; Cursor = Cursors.Hand; Font = Stil.Klein;
        }

        // so schmal, dass die fünf Abteilungen mit „Alle Abteilungen“ in eine Reihe passen (gemessen bei 96 dpi: 688 von 700)
        public static int BreiteFuer(string text) { return TextRenderer.MeasureText(text, Stil.Klein).Width + 24; }

        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); Invalidate(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Stil.Flaeche);
            Stil.Glatt(g);
            bool ueber = ClientRectangle.Contains(PointToClient(Cursor.Position));
            RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            float radius = Height / 2f;
            Color schrift;
            if (Checked) { Stil.FuelleRund(g, r, radius, Stil.Tinte); schrift = Color.White; }
            else { Stil.FuelleRund(g, r, radius, ueber ? Stil.Schwebe : Color.White); Stil.RandRund(g, r, radius, Stil.Rand, 1f); schrift = Stil.Tinte; }
            if (Focused && ShowFocusCues) Stil.RandRund(g, RectangleF.Inflate(r, 2f, 2f), radius + 2f, Stil.AkzentMatt, 2f);
            Rectangle text = new Rectangle(0, 0, Width, Height);
            if (Checked)
            {
                Stil.Haekchen(g, new RectangleF(6, (Height - 13) / 2f, 13, 13), Color.White, 1.6f);
                text = new Rectangle(15, 0, Width - 15, Height);
            }
            TextRenderer.DrawText(g, Text, Font, text, schrift, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        }
    }

    /// <summary>Ein Haken mit Beschriftung (zum Beispiel „Agent hier arbeiten lassen“): runder Haken links, der Text bricht um.</summary>
    public class Haken : CheckBox
    {
        public Haken()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            AutoSize = false; Cursor = Cursors.Hand; Font = Stil.Text;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Stil.Flaeche);
            Stil.Glatt(g);
            RectangleF k = new RectangleF(1, 1, 20, 20);
            if (Checked) { Stil.FuelleRund(g, k, 6f, Stil.Akzent); Stil.Haekchen(g, k, Color.White, 2.2f); }
            else { Stil.FuelleRund(g, k, 6f, Color.White); Stil.RandRund(g, k, 6f, Stil.Rand, 1.4f); }
            if (Focused && ShowFocusCues) Stil.RandRund(g, RectangleF.Inflate(k, 3, 3), 8f, Stil.AkzentMatt, 2f);
            Stil.Schreibe(g, Text, Font, new Rectangle(32, 1, Width - 32, Height - 1), Enabled ? Stil.Tinte : Stil.Blass, true);
        }
    }

    /// <summary>Ein runder Rahmen um ein Eingabefeld (das Feld selbst ohne Rand, innen eingerückt); mit Fokus grün.</summary>
    public class Feldrahmen : Panel
    {
        public readonly TextBox Feld;

        public Feldrahmen(TextBox feld, int hoehe)
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Feld = feld;
            SetBounds(feld.Left, feld.Top, feld.Width, hoehe);
            feld.BorderStyle = BorderStyle.None;
            feld.Font = Stil.Text;
            feld.BackColor = Color.White;
            feld.SetBounds(14, (hoehe - feld.PreferredHeight) / 2 + 1, feld.Width - 28, feld.PreferredHeight);
            feld.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
            Controls.Add(feld);
            feld.GotFocus += delegate { Invalidate(); };
            feld.LostFocus += delegate { Invalidate(); };
            feld.EnabledChanged += delegate { Invalidate(); };
            BackColor = Color.White;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Stil.Flaeche);
            Stil.Glatt(g);
            RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            Stil.FuelleRund(g, r, 10f, Feld.Enabled && !Feld.ReadOnly ? Color.White : Stil.Schwebe);
            Stil.RandRund(g, r, 10f, Feld.Focused ? Stil.Akzent : Stil.Rand, Feld.Focused ? 1.6f : 1f);
            if (Feld.BackColor != (Feld.Enabled && !Feld.ReadOnly ? Color.White : Stil.Schwebe)) Feld.BackColor = Feld.Enabled && !Feld.ReadOnly ? Color.White : Stil.Schwebe;
        }
    }

    /// <summary>Ein Feld mit Bildlauf ohne die Leisten von Windows: der Inhalt liegt in Innen, das Mausrad schiebt ihn, rechts zeigt eine dünne Leiste, wo man ist. Die Maus über dem Feld gibt ihm den Fokus.</summary>
    public class Gleitfeld : Panel
    {
        public readonly Panel Innen = new Panel();
        int versatz;

        public Gleitfeld()
        {
            SetStyle(ControlStyles.Selectable | ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            TabStop = true;
            Controls.Add(Innen);
            Innen.Location = new Point(0, 0);
            MouseEnter += delegate { Focus(); };
            Innen.MouseEnter += delegate { Focus(); };
            Innen.ControlAdded += delegate (object s, ControlEventArgs e) { e.Control.MouseEnter += delegate { Focus(); }; };
        }

        /// <summary>Setzt die Höhe des Inhalts (nach dem Füllen).</summary>
        public void Inhalt(int hoehe)
        {
            Innen.SetBounds(0, -versatz, Width - 14, Math.Max(Height, hoehe));
            Invalidate();
        }

        protected override void OnBackColorChanged(EventArgs e) { base.OnBackColorChanged(e); Innen.BackColor = BackColor; }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            base.OnMouseWheel(e);
            int neu = Math.Max(0, Math.Min(Math.Max(0, Innen.Height - Height), versatz - e.Delta * 48 / 120));
            if (neu == versatz) return;
            versatz = neu;
            Innen.Top = -versatz;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(BackColor);
            if (Innen.Height <= Height) return;
            Stil.Glatt(g);
            float h = Math.Max(30f, (Height - 8f) * Height / Innen.Height);
            float y = 4f + (Height - 8f - h) * versatz / Math.Max(1f, Innen.Height - Height);
            Stil.FuelleRund(g, new RectangleF(Width - 7f, y, 4f, h), 2f, Color.FromArgb(70, 0, 0, 0));
        }
    }

    /// <summary>Das Zeichen von Rootwork oben in der Seitenleiste: ein grünes Quadrat mit runden Ecken und einer Wurzel, daneben der Name. Text bleibt „Rootwork“.</summary>
    public class Markenzeichen : Label
    {
        public Markenzeichen()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            AutoSize = false; Text = "Rootwork"; Height = 32;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Stil.Leiste);
            Stil.Glatt(g);
            RectangleF q = new RectangleF(0, 2, 28, 28);
            Stil.FuelleRund(g, q, 8f, Stil.Akzent);
            // eine Wurzel: ein Stamm von oben, unten drei Äste
            using (Pen p = new Pen(Color.White, 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawLine(p, 14, 8, 14, 18);
                g.DrawBezier(p, 14, 17, 14, 21, 10, 21, 8.5f, 24.5f);
                g.DrawBezier(p, 14, 17, 14, 21, 18, 21, 19.5f, 24.5f);
                g.DrawLine(p, 14, 18, 14, 25);
            }
            TextRenderer.DrawText(g, Text, Stil.Marke, new Rectangle(38, 0, Width - 38, Height), Stil.Tinte, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        }
    }

    /// <summary>Der Weg durch die Schritte in der Seitenleiste: je Schritt ein Punkt auf einer feinen Linie und der Name. Davor zeigt jeder Punkt, wie der Schritt ausging: erledigt (grüner Haken, die Linie von dort grün), gescheitert (rotes Kreuz),
    /// nicht alles erledigt (Hinweis), übersprungen (grauer Strich) oder nicht ausgeführt (offener Kreis); jetzt: weiß hinterlegt, ein Ring (dreht sich, solange der Installer arbeitet); danach: offener Kreis.</summary>
    public class Schrittweg : Gezeichnet
    {
        string[] schritte = new string[0];
        Stil.Art[] staende = new Stil.Art[0];
        int aktuell;
        bool arbeitet;
        const int ZeilenHoehe = 38;

        public string[] Schritte { get { return schritte; } }

        /// <summary>namen: alle Schritte; staende: das Ergebnis jedes Schritts vor dem jetzigen (Wartet = nicht ausgeführt).</summary>
        public void Setze(string[] namen, Stil.Art[] ergebnisse, int jetzt)
        {
            schritte = namen ?? new string[0];
            staende = ergebnisse ?? new Stil.Art[0];
            aktuell = jetzt;
            Invalidate();
        }

        Stil.Art StandVon(int i) { return i < staende.Length ? staende[i] : Stil.Art.Wartet; }

        static string InWorten(Stil.Art a)
        {
            return a == Stil.Art.Fertig ? "erledigt" : a == Stil.Art.Fehler ? "gescheitert" : a == Stil.Art.Hinweis ? "nicht alles erledigt" : a == Stil.Art.Uebersprungen ? "übersprungen" : "nicht ausgeführt";
        }

        /// <summary>Das Wort, das unter dem Namen eines nicht erledigten Schritts vor dem jetzigen steht (K6: nie nur Zeichen oder Farbe); leer bei einem erledigten, beim jetzigen und bei späteren.</summary>
        public string Wort(int i) { return i < aktuell && StandVon(i) != Stil.Art.Fertig ? InWorten(StandVon(i)) : ""; }

        /// <summary>Das Ergebnis der Schritte vor dem jetzigen in Worten (für den Text der Seite).</summary>
        public string StaendeText
        {
            get
            {
                List<string> t = new List<string>();
                for (int i = 0; i < Math.Min(aktuell, schritte.Length); i++) t.Add(schritte[i] + "=" + InWorten(StandVon(i)));
                return string.Join("; ", t.ToArray());
            }
        }

        public bool Arbeitet { get { return arbeitet; } set { if (arbeitet == value) return; arbeitet = value; Stil.Animieren(this, value); Invalidate(); } }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Hinten);
            Stil.Glatt(g);
            const float mitteX = 26f;
            for (int i = 0; i < schritte.Length; i++)
            {
                float y = i * ZeilenHoehe;
                // die Linie zum nächsten Punkt
                if (i + 1 < schritte.Length)
                    using (Pen p = new Pen(i < aktuell && StandVon(i) == Stil.Art.Fertig ? Stil.AkzentMatt : Stil.Linie, 2f)) g.DrawLine(p, mitteX, y + ZeilenHoehe / 2f + 9f, mitteX, y + ZeilenHoehe * 1.5f - 9f);
                if (i == aktuell)
                {
                    RectangleF zeile = new RectangleF(8, y + 2, Width - 16, ZeilenHoehe - 4);
                    Stil.FuelleRund(g, zeile, 10f, Color.White);
                    Stil.RandRund(g, zeile, 10f, Stil.Linie, 1f);
                }
                RectangleF punkt = new RectangleF(mitteX - 8f, y + ZeilenHoehe / 2f - 8f, 16f, 16f);
                if (i < aktuell) Stil.Zeichen(g, punkt, StandVon(i));
                else if (i == aktuell)
                {
                    if (arbeitet) Stil.Kreisel(g, punkt, Stil.Akzent);
                    else
                    {
                        using (Pen p = new Pen(Stil.Akzent, 2f)) g.DrawEllipse(p, RectangleF.Inflate(punkt, -1f, -1f));
                        using (SolidBrush b = new SolidBrush(Stil.Akzent)) g.FillEllipse(b, RectangleF.Inflate(punkt, -5f, -5f));
                    }
                }
                else
                {
                    using (SolidBrush b = new SolidBrush(Hinten)) g.FillEllipse(b, punkt);
                    using (Pen p = new Pen(Stil.Rand, 1.6f)) g.DrawEllipse(p, RectangleF.Inflate(punkt, -1f, -1f));
                }
                string wort = Wort(i);
                // mit einem Wort darunter rückt der Name nach oben; beide passen in die Zeile
                int nameOben = wort.Length > 0 ? 2 : 10;
                Stil.Schreibe(g, schritte[i], i == aktuell ? Stil.TextFett : Stil.Text, new Rectangle((int)mitteX + 18, (int)y + nameOben, Width - (int)mitteX - 30, 20), i > aktuell ? Stil.Nebel : Stil.Tinte, false);
                if (wort.Length > 0) Stil.Schreibe(g, wort, Stil.Klein, new Rectangle((int)mitteX + 18, (int)y + 20, Width - (int)mitteX - 30, 17), Stil.Nebel, false);
            }
        }
    }
}
