// GitHub-Anmeldung per Gerätecode, ohne den Anmeldebefehl von gh: der fasst den Windows-Tresor an (er löscht dort den aktiven Eintrag und schreibt ihn neu).
// gh liest das Token zuerst aus der Umgebung oder der Zeile `oauth_token` in hosts.yml und fragt dann den Tresor nicht. Darum schreibt der Harness das Token
// nur nach <Konten-Ordner>/gh/hosts.yml, mit config.yml (version "1") daneben. Die Kennung ist die öffentliche OAuth-App der GitHub-CLI
// (internal/authflow/flow.go von cli/cli); der Gerätecode-Fluss braucht kein Geheimnis.

import fs from "node:fs";
import path from "node:path";
import { HarnessError } from "../lib/result.mjs";
import { GH_KONFIG_INHALT } from "./env.mjs";

export const GH_CLI_CLIENT_ID = "178c6fc778ccc68e1d6a";
export const STANDARD_BEREICHE = Object.freeze(["repo", "read:org", "workflow", "project", "gist"]);
export const STANDARD_GITHUB_URL = "https://github.com";
export const STANDARD_API_URL = "https://api.github.com";
export const STANDARD_HOST = "github.com";
const GERAETE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const USER_AGENT = "rootwork-harness-accounts";
const MINDEST_ABSTAND_S = 1;
/** Störungen (Netz, Serverfehler, eine Antwort ohne JSON) in Folge, nach denen das Warten auf die Bestätigung aufgibt; wie die C#-Fassung des Installers (MaxStoerungen). */
export const MAX_STOERUNGEN = 6;
/** Versuche, den Kontonamen zu lesen, nachdem das Token da ist (es gilt nur einmal und geht bei einem Netzfehler sonst verloren); wie die C#-Fassung des Installers. */
export const MAX_NAMENSVERSUCHE = 3;

/** Fehler mit Klartext und Kennung (`code`): geraetecode_abgelaufen, anmeldung_abgelehnt, geraetefluss_aus, netz, antwort, token_ungueltig, konto_abweichend. */
export class AnmeldeFehler extends HarnessError {
  constructor(message, code = "anmeldung") {
    super(message, code);
    this.name = "AnmeldeFehler";
  }
}

const ohneSchraegstrichAmEnde = (url) => String(url).replace(/\/+$/u, "");

async function anfragen(fetchFunktion, url, optionen, signal) {
  let antwort;
  try {
    antwort = await fetchFunktion(url, { ...optionen, signal, headers: { "User-Agent": USER_AGENT, ...optionen.headers } });
  } catch (fehler) {
    throw new AnmeldeFehler(`GitHub ist nicht erreichbar (${url}): ${fehler?.cause?.code ?? fehler?.code ?? fehler?.message ?? "unbekannter Fehler"}`, "netz");
  }
  let json = null;
  try { json = await antwort.json(); } catch { json = null; }
  return { status: antwort.status, ok: antwort.ok, json };
}

const formular = (werte) => new URLSearchParams(werte).toString();
const formularKopf = { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" };

/**
 * Schritt 1: den Gerätecode anfordern. Rückgabe { geraetecode, benutzercode, adresse, abstand (Sekunden), laeuftAbIn (Sekunden) }.
 * `optionen`: { githubUrl, clientId, bereiche, fetch, signal }.
 */
export async function geraetecodeAnfordern({ githubUrl = STANDARD_GITHUB_URL, clientId = GH_CLI_CLIENT_ID, bereiche = STANDARD_BEREICHE, fetch: fetchFunktion = globalThis.fetch, signal } = {}) {
  const antwort = await anfragen(fetchFunktion, `${ohneSchraegstrichAmEnde(githubUrl)}/login/device/code`,
    { method: "POST", headers: formularKopf, body: formular({ client_id: clientId, scope: bereiche.join(" ") }) }, signal);
  const json = antwort.json;
  if (json?.error === "device_flow_disabled") throw new AnmeldeFehler("GitHub hat den Gerätecode-Fluss für diese App ausgeschaltet; die Anmeldung ist so nicht möglich", "geraetefluss_aus");
  if (!antwort.ok || !json || json.error || typeof json.device_code !== "string" || typeof json.user_code !== "string" || typeof json.verification_uri !== "string") {
    throw new AnmeldeFehler(`GitHub hat keinen Gerätecode geliefert (Status ${antwort.status}${json?.error ? `, ${json.error}` : ""})`, "antwort");
  }
  return {
    geraetecode: json.device_code,
    benutzercode: json.user_code,
    adresse: json.verification_uri,
    abstand: Math.max(MINDEST_ABSTAND_S, Number.isFinite(json.interval) ? json.interval : 5),
    laeuftAbIn: Number.isFinite(json.expires_in) ? json.expires_in : 900,
  };
}

const standardSchlafen = (ms) => new Promise((fertig) => setTimeout(fertig, ms));

/**
 * Schritt 2: auf die Bestätigung im Browser warten. Fragt im Abstand von GitHub nach (bei `slow_down` länger) und endet mit dem Token,
 * mit AnmeldeFehler `geraetecode_abgelaufen` (Zeit um oder expired_token) oder `anmeldung_abgelehnt` (die Person hat abgelehnt).
 * Rückgabe { token, bereiche: [Text], tokenArt, laeuftAbIn (Sekunden, null: GitHub nennt keinen Ablauf) }. `schlafen(ms)` und `jetzt()` sind für Tests ersetzbar.
 */
export async function aufBestaetigungWarten(start, { githubUrl = STANDARD_GITHUB_URL, clientId = GH_CLI_CLIENT_ID, fetch: fetchFunktion = globalThis.fetch, schlafen = standardSchlafen, jetzt = Date.now, signal } = {}) {
  const ende = jetzt() + start.laeuftAbIn * 1000;
  let abstand = start.abstand;
  let stoerungen = 0;
  const adresse = `${ohneSchraegstrichAmEnde(githubUrl)}/login/oauth/access_token`;
  for (;;) {
    await schlafen(abstand * 1000);
    if (jetzt() > ende) throw new AnmeldeFehler("Der Gerätecode ist abgelaufen, bevor er bestätigt wurde; die Anmeldung noch einmal starten", "geraetecode_abgelaufen");
    let antwort;
    try {
      antwort = await anfragen(fetchFunktion, adresse, { method: "POST", headers: formularKopf, body: formular({ client_id: clientId, device_code: start.geraetecode, grant_type: GERAETE_GRANT }) }, signal);
    } catch (fehler) {
      // Ein Netzfehler des Augenblicks beendet nicht den Code, der 15 Minuten gilt (früher musste die Person mit einem neuen Code von vorn beginnen): weiterfragen, erst nach MAX_STOERUNGEN in Folge aufgeben.
      if (!(fehler instanceof AnmeldeFehler) || fehler.code !== "netz") throw fehler;
      stoerungen += 1;
      if (stoerungen >= MAX_STOERUNGEN) throw new AnmeldeFehler("GitHub ist von diesem Rechner aus nicht erreichbar. Prüfe das Internet und starte die Anmeldung noch einmal (neuer Code)", "netz");
      continue;
    }
    const json = antwort.json;
    // Serverfehler (5xx) und eine Antwort ohne lesbares JSON (Proxy-Seite, Ausfall) sind ebenfalls Störungen des Augenblicks, keine Ablehnung.
    if (antwort.status >= 500 || json === null) {
      stoerungen += 1;
      if (stoerungen >= MAX_STOERUNGEN) throw new AnmeldeFehler(`GitHub antwortet nicht brauchbar (Status ${antwort.status}); die Anmeldung noch einmal starten (neuer Code)`, "antwort");
      continue;
    }
    stoerungen = 0;
    if (json && typeof json.access_token === "string" && json.access_token !== "") {
      return { token: json.access_token, bereiche: String(json.scope ?? "").split(/[\s,]+/u).filter(Boolean), tokenArt: json.token_type ?? "bearer", laeuftAbIn: Number(json.refresh_token_expires_in ?? json.expires_in) || null };
    }
    const fehler = json?.error;
    if (fehler === "authorization_pending") continue;
    if (fehler === "slow_down") { abstand = Number.isFinite(json.interval) ? json.interval : abstand + 5; continue; }
    if (fehler === "expired_token") throw new AnmeldeFehler("Der Gerätecode ist abgelaufen, bevor er bestätigt wurde; die Anmeldung noch einmal starten", "geraetecode_abgelaufen");
    if (fehler === "access_denied") throw new AnmeldeFehler("Die Anmeldung wurde im Browser abgelehnt; nichts wurde geschrieben", "anmeldung_abgelehnt");
    if (fehler === "device_flow_disabled") throw new AnmeldeFehler("GitHub hat den Gerätecode-Fluss für diese App ausgeschaltet; die Anmeldung ist so nicht möglich", "geraetefluss_aus");
    throw new AnmeldeFehler(`GitHub hat die Anmeldung nicht angenommen (Status ${antwort.status}${fehler ? `, ${fehler}` : ""})`, "antwort");
  }
}

/** Schritt 3: den Kontonamen zum Token lesen (GET <api>/user). Rückgabe { login, id }. */
export async function kontoNameLesen({ token, apiUrl = STANDARD_API_URL, fetch: fetchFunktion = globalThis.fetch, signal, schlafen = standardSchlafen, versuche = MAX_NAMENSVERSUCHE } = {}) {
  // Das Token ist zu diesem Zeitpunkt schon da und gilt nur einmal: ein Netzfehler oder Serverfehler beim Lesen des Namens wird wiederholt (bis `versuche` Versuche), bevor die Anmeldung scheitert.
  let antwort;
  for (let versuch = 1; ; versuch += 1) {
    try {
      antwort = await anfragen(fetchFunktion, `${ohneSchraegstrichAmEnde(apiUrl)}/user`,
        { method: "GET", headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` } }, signal);
    } catch (fehler) {
      if (!(fehler instanceof AnmeldeFehler) || fehler.code !== "netz" || versuch >= versuche) throw fehler;
      await schlafen(versuch * 500);
      continue;
    }
    if (antwort.status >= 500 && versuch < versuche) { await schlafen(versuch * 500); continue; }
    break;
  }
  if (antwort.status === 401 || antwort.status === 403) throw new AnmeldeFehler(`GitHub lehnt das neue Token ab (Status ${antwort.status}); nichts wurde geschrieben`, "token_ungueltig");
  if (!antwort.ok || typeof antwort.json?.login !== "string" || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u.test(antwort.json.login)) {
    throw new AnmeldeFehler(`GitHub hat keinen Kontonamen geliefert (Status ${antwort.status})`, "antwort");
  }
  return { login: antwort.json.login, id: Number.isSafeInteger(antwort.json.id) ? antwort.json.id : null };
}

const TOKEN_FORM = /^[A-Za-z0-9_.~+/=-]{8,512}$/u;
const HOST_FORM = /^[A-Za-z0-9.-]+(?::\d{1,5})?$/u;

/** Der Text von hosts.yml, wie gh ihn schreibt (Host-Zeile mit oauth_token, git_protocol, user und users.<Konto>.oauth_token; vier Leerzeichen Einzug). */
export function hostsYmlText({ host, login, token, protokoll = "https" }) {
  if (!HOST_FORM.test(host)) throw new AnmeldeFehler(`der Host ${JSON.stringify(host)} ist kein Rechnername`, "antwort");
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u.test(login)) throw new AnmeldeFehler("der Kontoname hat keine gültige Form", "antwort");
  if (!TOKEN_FORM.test(token)) throw new AnmeldeFehler("das Token hat keine gültige Form; nichts wurde geschrieben", "token_ungueltig");
  if (!["https", "ssh"].includes(protokoll)) throw new AnmeldeFehler("git_protocol muss https oder ssh sein", "antwort");
  return [
    `${host}:`,
    "    users:",
    `        ${login}:`,
    `            oauth_token: ${token}`,
    `    git_protocol: ${protokoll}`,
    `    oauth_token: ${token}`,
    `    user: ${login}`,
    "",
  ].join("\n");
}

function schreibeDatei(datei, text) {
  const temp = `${datei}.neu-${process.pid}`;
  try {
    fs.writeFileSync(temp, text, process.platform === "win32" ? {} : { mode: 0o600 }); // POSIX-Modus nur hinter der Plattformweiche
    fs.renameSync(temp, datei);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/**
 * Schreibt die Anmeldung in den gh-Ordner: erst config.yml (version: "1", wenn es sie nicht gibt), dann hosts.yml. Nie der Windows-Tresor.
 * Rückgabe { hosts, konfig, konfigAngelegt }.
 */
export function anmeldungSchreiben(ghOrdner, { host = STANDARD_HOST, login, token, protokoll = "https" }) {
  const text = hostsYmlText({ host, login, token, protokoll });
  fs.mkdirSync(ghOrdner, { recursive: true, ...(process.platform === "win32" ? {} : { mode: 0o700 }) });
  const konfig = path.join(ghOrdner, "config.yml");
  let konfigAngelegt = false;
  if (!fs.existsSync(konfig)) { schreibeDatei(konfig, GH_KONFIG_INHALT); konfigAngelegt = true; }
  const hosts = path.join(ghOrdner, "hosts.yml");
  schreibeDatei(hosts, text);
  return { hosts, konfig, konfigAngelegt };
}

/**
 * Die ganze Anmeldung eines GitHub-Kontos: Gerätecode holen, `melde({ art: "code", benutzercode, adresse, laeuftAbIn })` SOFORT aufrufen (die Person
 * öffnet die Adresse und gibt den Code ein), auf die Bestätigung warten, den Kontonamen lesen, `vorSchreiben(login)` fragen (wirft, um abzubrechen, zum Beispiel
 * bei einem anderen als dem erwarteten Konto) und erst dann hosts.yml und config.yml schreiben. Das Token verlässt diese Funktion nie.
 * Rückgabe { login, id, host, ordner, hosts, konfig, bereiche, fehlendeBereiche, laeuftAbIn }.
 */
export async function githubAnmelden({
  ordner, host = STANDARD_HOST, githubUrl = STANDARD_GITHUB_URL, apiUrl = STANDARD_API_URL, clientId = GH_CLI_CLIENT_ID, bereiche = STANDARD_BEREICHE,
  fetch: fetchFunktion = globalThis.fetch, schlafen = standardSchlafen, jetzt = Date.now, melde = null, vorSchreiben = null, signal,
} = {}) {
  if (!ordner) throw new AnmeldeFehler("der gh-Ordner des Kontos fehlt", "antwort");
  const start = await geraetecodeAnfordern({ githubUrl, clientId, bereiche, fetch: fetchFunktion, signal });
  if (melde) melde({ art: "code", benutzercode: start.benutzercode, adresse: start.adresse, laeuftAbIn: start.laeuftAbIn });
  const erhalten = await aufBestaetigungWarten(start, { githubUrl, clientId, fetch: fetchFunktion, schlafen, jetzt, signal });
  const konto = await kontoNameLesen({ token: erhalten.token, apiUrl, fetch: fetchFunktion, signal, schlafen });
  if (vorSchreiben) await vorSchreiben(konto.login);
  const dateien = anmeldungSchreiben(ordner, { host, login: konto.login, token: erhalten.token });
  const gewaehrt = new Set(erhalten.bereiche);
  return { login: konto.login, id: konto.id, host, ordner, hosts: dateien.hosts, konfig: dateien.konfig, bereiche: erhalten.bereiche, fehlendeBereiche: bereiche.filter((bereich) => !gewaehrt.has(bereich)), laeuftAbIn: erhalten.laeuftAbIn };
}
