// Paket 243, Prüfung 23.11.2026 (Lücke 9): das Netz an einer Stelle. Ein Netztest vor der Installation (jede Adresse, von der der Installer lädt, antwortet?), der Proxy mit der Windows-Anmeldung der Person (ein Firmennetz verlangt sie oft)
// und Anfragen mit Zeitlimit statt eines WebClient ohne Limit. Der Test lädt nichts: er fragt nur, ob eine Antwort kommt (jede Antwort zählt, auch 404 oder 403; nur keine Antwort heißt „nicht erreichbar“).
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;

namespace RootworkInstaller
{
    /// <summary>Das Ergebnis des Netztests für eine Adresse.</summary>
    public class NetzErgebnis
    {
        public string Adresse = "", Host = "", Satz = "";
        public bool Erreichbar;
        /// <summary>Der Proxy verlangt eine Anmeldung, die der Installer nicht hat (Status 407).</summary>
        public bool ProxyAnmeldung;
    }

    public static class Netz
    {
        /// <summary>Der Proxy kommt aus den Einstellungen des Systems und bekommt die Windows-Anmeldung der Person (Firmennetze mit Proxy-Anmeldung); TLS 1.2 steht schon in Rechner.NetzEinrichten.</summary>
        public static void ProxyEinrichten()
        {
            try
            {
                IWebProxy proxy = WebRequest.GetSystemWebProxy();
                if (proxy != null) { proxy.Credentials = CredentialCache.DefaultCredentials; WebRequest.DefaultWebProxy = proxy; }
            }
            catch (Exception) { }
        }

        static HttpWebRequest Anfrage(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "Rootwork-Installer";
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            return req;
        }

        /// <summary>Lädt einen kleinen Text (UTF-8) mit Zeitlimit; ein Fehler des Netzes wird zu einer WebException (der Aufrufer macht den Satz daraus).</summary>
        public static string Text(string url, int timeoutMs)
        {
            return Encoding.UTF8.GetString(Bytes(url, timeoutMs));
        }

        /// <summary>Wie oft eine kleine Datei höchstens geladen wird (der erste Versuch und zwei weitere), wenn das Netz mittendrin abbricht.</summary>
        public const int Versuche = 3;
        /// <summary>Die Pause zwischen zwei Versuchen in Millisekunden; im Prüfmodus kürzer (Ablauf.ProbeEinschalten).</summary>
        public static int PauseMs = 2000;

        /// <summary>Lädt eine kleine Datei in den Speicher, mit Zeitlimit für die Antwort und für jedes Lesen. Bricht die Verbindung mitten im Laden ab (Verbindung gerissen, Zeitlimit beim Lesen, ein Serverfehler 5xx), lädt der Installer bis zu dreimal
        /// (Prüfung 24.11.2026: früher scheiterte der Schritt beim ersten Abbruch mit dem Systemtext einer IOException); eine Antwort, die sich nicht ändert (404, 403, 407), wird sofort gemeldet. Nach dem letzten Versuch wirft die Methode den Fehler (WebException oder IOException).</summary>
        public static byte[] Bytes(string url, int timeoutMs)
        {
            for (int versuch = 1; ; versuch++)
            {
                try { return BytesEinmal(url, timeoutMs); }
                catch (WebException e)
                {
                    HttpWebResponse p = e.Response as HttpWebResponse;
                    bool serverFehler = p != null && (int)p.StatusCode >= 500;
                    if ((p != null && !serverFehler) || versuch >= Versuche) throw;
                    if (p != null) p.Close();
                }
                catch (IOException)
                {
                    if (versuch >= Versuche) throw;
                }
                Thread.Sleep(PauseMs);
            }
        }

        static byte[] BytesEinmal(string url, int timeoutMs)
        {
            HttpWebRequest req = Anfrage(url, timeoutMs);
            using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
            using (Stream s = res.GetResponseStream())
            using (MemoryStream m = new MemoryStream())
            {
                s.CopyTo(m);
                // reißt die Verbindung ab, bevor die angekündigte Länge da ist, endet das Lesen ohne Fehler (gemessen 24.11.2026): die Datei wäre abgeschnitten, und erst die Prüfsumme meldete es mit einem Satz, der nach einem Fehler der Leitung klingt
                if (res.ContentLength >= 0 && m.Length != res.ContentLength) throw new IOException("Die Antwort kam nicht vollständig an.");
                return m.ToArray();
            }
        }

        /// <summary>Fragt eine Adresse an (HEAD, sonst GET) und sagt, ob irgendeine Antwort kommt. Der Satz nennt den Grund in Nutzersprache.</summary>
        public static NetzErgebnis Pruefe(string adresse, int timeoutMs)
        {
            NetzErgebnis r = new NetzErgebnis { Adresse = adresse };
            Uri u;
            if (!Uri.TryCreate(adresse, UriKind.Absolute, out u)) { r.Satz = "Die Adresse " + adresse + " ist ungültig."; return r; }
            r.Host = u.Host;
            foreach (string methode in new string[] { "HEAD", "GET" })
            {
                try
                {
                    HttpWebRequest req = Anfrage(adresse, timeoutMs);
                    req.Method = methode;
                    req.AllowAutoRedirect = true;
                    using (HttpWebResponse res = (HttpWebResponse)req.GetResponse()) { r.Erreichbar = true; r.Satz = ""; return r; }
                }
                catch (WebException e)
                {
                    HttpWebResponse p = e.Response as HttpWebResponse;
                    if (p != null)
                    {
                        using (p)
                        {
                            if ((int)p.StatusCode == 407) { r.ProxyAnmeldung = true; r.Satz = "Dieses Netz verlangt eine eigene Anmeldung, die dieser Rechner nicht mitbringt."; return r; }
                            // jede andere Antwort zeigt, dass der Rechner den Server erreicht (ein Server, der HEAD nicht kennt, antwortet mit einem Fehlerstatus)
                            r.Erreichbar = true; r.Satz = ""; return r;
                        }
                    }
                    r.Satz = Grund(e, u.Host);
                    // bei einem Zeitlimit oder fehlender Namensauflösung hilft ein zweiter Versuch mit GET nicht
                    if (e.Status == WebExceptionStatus.Timeout || e.Status == WebExceptionStatus.NameResolutionFailure || e.Status == WebExceptionStatus.ConnectFailure) return r;
                }
                catch (Exception) { r.Satz = u.Host + " ließ sich nicht erreichen."; return r; }
            }
            return r;
        }

        static string Grund(WebException e, string host)
        {
            switch (e.Status)
            {
                case WebExceptionStatus.NameResolutionFailure: return host + " ist nicht auffindbar (kein Internet, oder das Netz findet die Adresse nicht).";
                case WebExceptionStatus.ConnectFailure: return host + " nimmt keine Verbindung an (kein Internet oder eine Firewall sperrt den Zugriff).";
                case WebExceptionStatus.Timeout: return host + " antwortet nicht (zu langsam oder gesperrt).";
                case WebExceptionStatus.TrustFailure:
                case WebExceptionStatus.SecureChannelFailure: return "Das Zertifikat von " + host + " wird nicht angenommen (dieses Netz oder eine Firewall greift in die Verbindung ein, oder die Uhr dieses Rechners geht falsch).";
                case WebExceptionStatus.ProxyNameResolutionFailure: return "Der Zugang ins Internet über dieses Netz antwortet nicht.";
                default: return host + " ließ sich nicht erreichen.";
            }
        }

        /// <summary>Prüft mehrere Adressen gleichzeitig (jeder Host einmal); die Reihenfolge der Ergebnisse folgt der der Adressen.</summary>
        public static List<NetzErgebnis> PruefeAlle(IEnumerable<string> adressen, int timeoutMs)
        {
            List<string> liste = new List<string>();
            List<string> hosts = new List<string>();
            foreach (string a in adressen)
            {
                Uri u;
                if (string.IsNullOrEmpty(a) || !Uri.TryCreate(a, UriKind.Absolute, out u)) continue;
                string schluessel = u.Scheme + "://" + u.Host + ":" + u.Port;
                if (hosts.Contains(schluessel)) continue;
                hosts.Add(schluessel);
                liste.Add(a);
            }
            NetzErgebnis[] ergebnisse = new NetzErgebnis[liste.Count];
            List<Thread> threads = new List<Thread>();
            for (int i = 0; i < liste.Count; i++)
            {
                int k = i;
                Thread t = new Thread(delegate () { ergebnisse[k] = Pruefe(liste[k], timeoutMs); });
                t.IsBackground = true; t.Start(); threads.Add(t);
            }
            foreach (Thread t in threads) t.Join();
            return new List<NetzErgebnis>(ergebnisse);
        }
    }
}
