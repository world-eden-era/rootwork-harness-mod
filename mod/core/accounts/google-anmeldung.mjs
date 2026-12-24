// `harness konto login google`: der Harness meldet ein Google-Konto selbst an und schreibt die Anmeldung im Format des Google-Connectors (workspace-mcp)
// in den Konten-Ordner. Ablauf (OAuth für Programme auf dem Rechner): Zustimmung im Browser, Rückgabe an 127.0.0.1, PKCE, `state` gegen fremde Antworten.
// Der Browser bekommt eine kurze Adresse auf 127.0.0.1, die weiterleitet, damit keine Schnittstelle des Systems die lange Adresse kürzt.
// Nie wird ein Token, ein Code oder das Geheimnis des Google-Projekts gezeigt; der Windows-Tresor bleibt unberührt.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { finished } from "node:stream";
import { istObjekt, istText } from "./einstellungen.mjs";
import { AnmeldeFehler } from "./github-geraetecode.mjs";

export const GOOGLE_ENDPUNKTE = Object.freeze({
  auth: "https://accounts.google.com/o/oauth2/auth",
  token: "https://oauth2.googleapis.com/token",
  userinfo: "https://openidconnect.googleapis.com/v1/userinfo",
});
// Die Adressen, die Google für Zustimmung und Token-Tausch nennt. Eine andere Adresse aus einer Projekt- oder Anmeldedatei wird nie benutzt: an die Token-Stelle geht das Geheimnis
// des Google-Projekts, an die Zustimmung die Person mit ihrem Google-Konto.
export const GOOGLE_TOKEN_STELLEN = Object.freeze(["https://oauth2.googleapis.com/token", "https://accounts.google.com/o/oauth2/token", "https://www.googleapis.com/oauth2/v4/token"]);
export const GOOGLE_ZUSTIMMUNG_STELLEN = Object.freeze(["https://accounts.google.com/o/oauth2/auth", "https://accounts.google.com/o/oauth2/v2/auth"]);
/** Die Token-Stelle aus einer Datei, wenn sie eine von Google ist; sonst die Standardstelle. */
export const googleTokenStelle = (wert) => (GOOGLE_TOKEN_STELLEN.includes(String(wert ?? "")) ? String(wert) : GOOGLE_ENDPUNKTE.token);
/** Die Zustimmungsstelle aus einer Datei, wenn sie eine von Google ist; sonst die Standardstelle. */
export const googleZustimmungStelle = (wert) => (GOOGLE_ZUSTIMMUNG_STELLEN.includes(String(wert ?? "")) ? String(wert) : GOOGLE_ENDPUNKTE.auth);
export const RUECKGABE_PFAD = "/oauth2callback";
export const START_PFAD = "/start/";
const SEITE_WARTEZEIT_MS = 3_000; // so lange wartet die Anmeldung höchstens auf das Absenden der Seite an den Browser

/** Der Dateiname einer Anmeldung, wie der Connector ihn bildet (workspace-mcp, credential_store.py: `quote(email, safe="@._-")`). */
export function googleDateiname(adresse) {
  const kodiert = [...Buffer.from(String(adresse), "utf8")].map((byte) => {
    const zeichen = String.fromCharCode(byte);
    return /[A-Za-z0-9_.~@-]/u.test(zeichen) ? zeichen : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }).join("");
  return `${kodiert}.json`;
}

/** Die Adresse zu einem Dateinamen einer Anmeldung (`<Adresse>.json`, auch mit %-Kodierung). */
export function googleAdresseAus(dateiname) {
  const stamm = String(dateiname).replace(/\.json$/iu, "");
  if (!stamm.includes("%")) return stamm;
  try { return decodeURIComponent(stamm); } catch { return stamm; }
}

/** Gehört die Datei zu dieser Adresse? Kodierte Form des Connectors, seine ältere Form (andere Zeichen als „_“) oder die Adresse selbst; Groß und klein gleich. */
export function gehoertZurAdresse(dateiname, adresse) {
  const name = String(dateiname).toLowerCase();
  const aelter = `${String(adresse).replace(/[^a-zA-Z0-9@._-]/gu, "_")}.json`.toLowerCase();
  return name === googleDateiname(adresse).toLowerCase() || name === aelter || googleAdresseAus(dateiname).toLowerCase() === String(adresse).toLowerCase();
}

/**
 * Reicht eine vorhandene Anmeldung für den Connector? Liest die Datei nur zur Prüfung und gibt nie einen Wert zurück: { lesbar, ohneErneuerung, fehlend: [kurzer Name des Rechts] }.
 * `google`: der Eintrag aus dem Register (rechte, zusatz = nur beim Anmelden erbeten, abgedeckt = Rangordnung des Connectors: ein weiteres Recht deckt engere mit ab).
 */
export function anmeldungPruefen(datei, google) {
  let wert;
  try { wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, "")); } catch { return { lesbar: false, ohneErneuerung: false, fehlend: [] }; }
  if (!istObjekt(wert)) return { lesbar: false, ohneErneuerung: false, fehlend: [] };
  const vorhanden = new Set(Array.isArray(wert.scopes) ? wert.scopes : []);
  for (const [weit, enger] of Object.entries(google.abgedeckt ?? {})) if (vorhanden.has(weit)) for (const recht of enger) vorhanden.add(recht);
  const fehlend = google.rechte.filter((recht) => !(google.zusatz ?? []).includes(recht) && !vorhanden.has(recht)).map((recht) => recht.replace("https://www.googleapis.com/auth/", ""));
  // eine Token-Stelle, die nicht zu Google gehört: der Connector schickte das Erneuerungstoken dorthin (der Harness selbst benutzt sie nie)
  const fremdeTokenStelle = istText(wert.token_uri) && !GOOGLE_TOKEN_STELLEN.includes(wert.token_uri);
  return { lesbar: true, ohneErneuerung: !istText(wert.refresh_token), fehlend, fremdeTokenStelle };
}

/** Der Satz zu einer Anmeldung, die dem Connector nicht reicht; null, wenn sie reicht. Nur Adresse und Namen von Rechten. */
export function anmeldungMangel(datei, google) {
  const stand = anmeldungPruefen(datei, google);
  const adresse = googleAdresseAus(path.basename(datei));
  if (!stand.lesbar) return `${adresse}: die Datei der Anmeldung lässt sich nicht lesen`;
  const teile = [];
  if (stand.ohneErneuerung) teile.push("ihr fehlt der Schlüssel zum Erneuern");
  if (stand.fehlend.length) teile.push(`${stand.fehlend.length} Rechte fehlen (${stand.fehlend.slice(0, 6).join(", ")}${stand.fehlend.length > 6 ? " und weitere" : ""})`);
  if (stand.fremdeTokenStelle) teile.push("sie nennt eine Token-Stelle, die nicht zu Google gehört");
  const folge = [];
  if (stand.ohneErneuerung || stand.fehlend.length) folge.push("der Connector verlangt dann selbst eine Anmeldung im Browser");
  if (stand.fremdeTokenStelle) folge.push("das Konto neu anmelden (harness konto login google)");
  return teile.length ? `${adresse}: ${teile.join(", ")}; ${folge.join("; ")}` : null;
}

/** Liest die Projektdatei (Desktop-App, `installed`). Wirft AnmeldeFehler mit dem Weg, wenn sie fehlt oder eine Web-App ist. */
export function projektDateiLesen(datei) {
  let wert;
  try { wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, "")); } catch (fehler) {
    throw new AnmeldeFehler(fehler.code === "ENOENT"
      ? `die Projektdatei ${datei} fehlt: die heruntergeladene Datei des Google-Projekts (Desktop-App) dort ablegen oder eine vorhandene Anmeldung mit harness konto uebernehmen --clis workspace-mcp holen`
      : `die Projektdatei ${datei} lässt sich nicht lesen (${fehler.code ?? "kein JSON"})`, "projekt_fehlt");
  }
  if (!istObjekt(wert?.installed)) throw new AnmeldeFehler(`die Projektdatei ${datei} gehört nicht zu einer Desktop-App${istObjekt(wert?.web) ? " (sie ist für eine Web-App)" : ""}: in der Google-Konsole einen Client vom Typ Desktop-App anlegen und dessen Datei ablegen`, "projekt_art");
  const client = wert.installed;
  if (!istText(client.client_id) || !istText(client.client_secret)) throw new AnmeldeFehler(`die Projektdatei ${datei} nennt client_id und client_secret nicht`, "projekt_art");
  return {
    clientId: client.client_id, clientSecret: client.client_secret,
    authUri: googleZustimmungStelle(client.auth_uri),
    tokenUri: googleTokenStelle(client.token_uri),
  };
}

const base64url = (puffer) => puffer.toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");

/** Die Adresse der Zustimmung: voller Rechtesatz, PKCE, `state`, ein Erneuerungstoken (`access_type=offline`, `prompt=consent`). */
export function zustimmungsAdresse({ projekt, rechte, rueckgabe, state, challenge, adresse = null }) {
  const url = new URL(projekt.authUri);
  const werte = {
    response_type: "code", client_id: projekt.clientId, redirect_uri: rueckgabe, scope: rechte.join(" "), state,
    code_challenge: challenge, code_challenge_method: "S256", access_type: "offline", prompt: "consent",
    ...(adresse ? { login_hint: adresse } : {}),
  };
  for (const [name, wert] of Object.entries(werte)) url.searchParams.set(name, wert);
  return url.toString();
}

const htmlSicher = (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");

/** Die Seite nach der Zustimmung: deutsch, ohne fremde Dateien. */
export function seite({ titel, text }) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${htmlSicher(titel)}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,"Segoe UI",sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:Canvas;color:CanvasText}
main{max-width:28rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .75rem}p{margin:0}small{display:block;margin-top:1.5rem;opacity:.65}</style></head>
<body><main><h1>${htmlSicher(titel)}</h1><p>${htmlSicher(text)}</p><small>Rootwork-Harness</small></main></body></html>`;
}

function browserOeffnen(url, plattform = process.platform) {
  const [befehl, argumente] = plattform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : plattform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const kind = spawn(befehl, argumente, { detached: true, stdio: "ignore", windowsHide: true });
    kind.on("error", () => {});
    kind.unref();
  } catch { /* die Adresse steht in der Meldung */ }
}

async function jsonAbfrage(fetcher, adresse, optionen, was) {
  let antwort;
  try { antwort = await fetcher(adresse, optionen); } catch (fehler) { throw new AnmeldeFehler(`${was} nicht erreichbar (${fehler.cause?.code ?? fehler.code ?? fehler.name})`, "netz"); }
  let daten = null;
  try { daten = await antwort.json(); } catch { daten = null; }
  // Von der Antwort wird nur die Fehlerkennung genannt, nie ein Wert.
  if (!antwort.ok || !istObjekt(daten)) throw new AnmeldeFehler(`${was} hat abgelehnt (${antwort.status}${istText(daten?.error) ? ` ${daten.error}` : ""})`, "abgelehnt");
  return daten;
}

function anmeldungSchreiben(datei, inhalt, plattform) {
  fs.mkdirSync(path.dirname(datei), { recursive: true, ...(plattform === "win32" ? {} : { mode: 0o700 }) });
  const temp = `${datei}.neu-${process.pid}`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify(inhalt, null, 2)}\n`, { encoding: "utf8", ...(plattform === "win32" ? {} : { mode: 0o600 }) });
    fs.renameSync(temp, datei);
  } finally { fs.rmSync(temp, { force: true }); }
}

/**
 * Meldet ein Google-Konto an. `optionen`: { ordner (Konten-Ordner des Connectors), projektdatei, rechte, adresse (erwartet, sonst jede), erlaubt (ohne `adresse`: nur eine dieser
 * Adressen), teilrechte (true: fehlende Rechte zulassen), fetch, oeffnen(url), melde({ adresse: kurze Adresse zum Öffnen }), zeitlimitMs, jetzt(), plattform }.
 * Rückgabe { adresse, datei, fehlend: [Recht], laeuftAbIn (Sekunden, null: Google nennt keinen Ablauf) }. Wirft AnmeldeFehler.
 */
export async function googleAnmelden(optionen) {
  const { ordner, projektdatei = "client.json", rechte, adresse = null, erlaubt = [], teilrechte = false, fetch: fetcher = globalThis.fetch, oeffnen, melde = () => {}, zeitlimitMs = 10 * 60_000, jetzt = () => Date.now(), plattform = process.platform } = optionen;
  const projekt = projektDateiLesen(path.join(ordner, projektdatei));
  const state = base64url(crypto.randomBytes(24));
  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());

  const server = http.createServer();
  await new Promise((fertig, fehler) => { server.once("error", fehler); server.listen(0, "127.0.0.1", fertig); });
  const rueckgabe = `http://127.0.0.1:${server.address().port}${RUECKGABE_PFAD}`;

  const abschliessen = async (code) => {
    const antwort = await jsonAbfrage(fetcher, projekt.tokenUri, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: projekt.clientId, client_secret: projekt.clientSecret, redirect_uri: rueckgabe, grant_type: "authorization_code", code_verifier: verifier }).toString(),
    }, "Google (Anmeldung)");
    if (!istText(antwort.access_token) || !istText(antwort.refresh_token)) throw new AnmeldeFehler("Google hat kein dauerhaftes Token geliefert; in den Kontoeinstellungen den Zugriff der App entfernen und noch einmal anmelden", "kein_refresh");
    const erteilt = String(antwort.scope ?? "").split(/\s+/u).filter(Boolean);
    const fehlend = rechte.filter((recht) => !erteilt.includes(recht));
    if (fehlend.length && !teilrechte) throw new AnmeldeFehler(`nicht alle Rechte wurden erteilt. Noch einmal anmelden und im Google-Fenster „Alle auswählen“ anhaken. Es fehlen: ${fehlend.join(", ")}`, "rechte_fehlen");
    const wer = await jsonAbfrage(fetcher, GOOGLE_ENDPUNKTE.userinfo, { headers: { authorization: `Bearer ${antwort.access_token}` } }, "Google (Kontoangaben)");
    const mail = istText(wer.email) ? wer.email.trim() : "";
    if (!/^[^@\\/\s]+@[^@\\/\s]+$/u.test(mail)) throw new AnmeldeFehler("Google hat keine Adresse zu diesem Konto geliefert", "ohne_adresse");
    const erwartet = adresse ? [adresse] : erlaubt;
    if (erwartet.length && !erwartet.some((eine) => eine.toLowerCase() === mail.toLowerCase())) throw new AnmeldeFehler(`du hast dich als ${mail} angemeldet, erwartet wird ${erwartet.join(" oder ")}. Nichts wurde gespeichert`, "konto_abweichend");
    const datei = path.join(ordner, googleDateiname(mail));
    const ablauf = new Date(jetzt() + (Number(antwort.expires_in) || 3600) * 1000).toISOString().replace("Z", "");
    anmeldungSchreiben(datei, {
      token: antwort.access_token, refresh_token: antwort.refresh_token, token_uri: projekt.tokenUri, client_id: projekt.clientId, client_secret: projekt.clientSecret,
      scopes: erteilt.length ? erteilt : rechte, expiry: ablauf,
    }, plattform);
    return { adresse: mail, datei, fehlend, laeuftAbIn: Number(antwort.refresh_token_expires_in) || null };
  };

  const zustimmung = zustimmungsAdresse({ projekt, rechte, rueckgabe, state, challenge, adresse });
  const startPfad = `${START_PFAD}${base64url(crypto.randomBytes(24))}`;
  const start = new URL(startPfad, rueckgabe).toString();
  let uhr = null;
  try {
    const ergebnis = new Promise((fertig, scheitern) => {
      let belegt = false;
      uhr = setTimeout(() => scheitern(new AnmeldeFehler(`keine Zustimmung im Browser innerhalb von ${Math.round(zeitlimitMs / 60_000)} Minuten; nichts wurde gespeichert`, "zeit")), zeitlimitMs);
      // Aufgelöst wird erst, wenn die Seite abgeschickt ist: danach schließt der Server auch offene Verbindungen. Hat der Browser die Verbindung schon geschlossen (zum Beispiel
      // mitten im Tausch des Codes), oder kommt das Ende nicht, wartet der Server höchstens SEITE_WARTEZEIT_MS: die Anmeldung endet immer.
      const zeigen = (antwort, status, titel, text) => new Promise((gesendet) => {
        if (antwort.destroyed || antwort.socket?.destroyed) { gesendet(); return; }
        const wartezeit = setTimeout(gesendet, SEITE_WARTEZEIT_MS);
        finished(antwort, () => { clearTimeout(wartezeit); gesendet(); });
        antwort.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", connection: "close" });
        antwort.end(seite({ titel, text }));
      });
      const bearbeite = async (anfrage, antwort) => {
        let url = null;
        try { url = new URL(anfrage.url ?? "/", rueckgabe); } catch { url = null; } // zum Beispiel „//“: eine fremde Anfrage beendet nie die Anmeldung
        if (!url) { await zeigen(antwort, 400, "Antwort abgewiesen", "Diese Anfrage gehört nicht zu dieser Anmeldung."); return; }
        if (url.pathname === startPfad && !belegt) { antwort.writeHead(302, { location: zustimmung, "cache-control": "no-store", connection: "close" }); antwort.end(); return; }
        if (url.pathname !== RUECKGABE_PFAD) { await zeigen(antwort, 404, "Seite nicht gefunden", "Hier ist nur die Rückgabe der Google-Anmeldung."); return; }
        if (url.searchParams.get("state") !== state || belegt) { await zeigen(antwort, 400, "Antwort abgewiesen", "Diese Antwort gehört nicht zu dieser Anmeldung. Die Anmeldung im Terminal läuft weiter."); return; }
        belegt = true;
        clearTimeout(uhr);
        const abbruch = url.searchParams.get("error");
        const code = url.searchParams.get("code");
        if (abbruch || !code) {
          await zeigen(antwort, 200, "Anmeldung nicht abgeschlossen", "Google hat die Zustimmung nicht bestätigt. Du kannst dieses Fenster schließen.");
          scheitern(new AnmeldeFehler(`die Zustimmung wurde nicht erteilt${abbruch ? ` (${abbruch.replace(/[^a-z_]/giu, "")})` : ""}; nichts wurde gespeichert`, "abgebrochen"));
          return;
        }
        try {
          const erfolg = await abschliessen(code);
          await zeigen(antwort, 200, "Google ist verbunden.", "Du kannst dieses Fenster schließen.");
          fertig(erfolg);
        } catch (fehler) {
          await zeigen(antwort, 200, "Die Anmeldung hat nicht geklappt", fehler instanceof AnmeldeFehler ? fehler.message : "Ein Fehler im Harness; Einzelheiten stehen im Terminal.");
          scheitern(fehler);
        }
      };
      server.on("request", (anfrage, antwort) => { bearbeite(anfrage, antwort).catch(() => { antwort.destroy(); }); });
    });
    melde({ adresse: start });
    (oeffnen ?? ((ziel) => browserOeffnen(ziel, plattform)))(start);
    return await ergebnis;
  } finally {
    clearTimeout(uhr);
    server.close();
    server.closeAllConnections(); // eine offene Verbindung ohne Anfrage hält sonst den Prozess am Leben
  }
}
