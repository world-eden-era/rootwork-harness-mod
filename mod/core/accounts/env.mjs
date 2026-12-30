// Umgebung eines Kontos: welche Variablen, Schalter und Tokendateien ein Konto für welchen Prozess braucht.
//
// Ein Register (register.json), ein Aufruf: `kontoUmgebung(wurzel, konto, { fuer })` erzeugt daraus
//   fuer: "settings"   die Variablen für eine Sitzung (env-Block oder CLAUDE_ENV_FILE): nur Pfade, nie ein Geheimnis
//   fuer: "kind"       die Umgebung eines Kindprozesses (`harness konto run` und die eigenen Befehle des Harness):
//                      Kopie von `basis`, Fremdvariablen (GH_TOKEN, ...) entfernt, die Pfade des Kontos gesetzt
// Jeder Ort, der einen Prozess startet, ruft diese Funktion selbst; der env-Block erreicht nur Befehle, die die Sitzung startet.
// „Gebunden“ zählt im Modus `uebergang` nur mit einem Login-Beleg im Konten-Ordner (sonst läuft alles wie bisher), im Modus `strikt` immer.

import fs from "node:fs";
import path from "node:path";
import { readSettings } from "../lib/settings.mjs";
import { KontenFehler, istObjekt, istText, kontenEinstellungen, kontoSlug, liesKontenRegister } from "./einstellungen.mjs";
import { cliEintrag, liesRegister } from "./register.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "./paths.mjs";

const BELEG_GROESSE_MAX = 1 << 20;

// ---- Werte aus Vorlagen ---------------------------------------------------------------------------------------------------------------

/** Ein Wert aus register.json: beginnt er mit `{`, ist er ein Pfad (Platzhalter ersetzt, Schrägstriche zu Pfadtrennern), sonst ein fester Text. */
export function wertAufloesen(vorlage, kontext) {
  const text = String(vorlage);
  if (!text.startsWith("{")) return text;
  const ersetzt = text.replace(/\{(ordner|konto|slug|wurzel)\}/gu, (_alles, name) => String(kontext[name] ?? ""));
  return path.normalize(ersetzt.replaceAll("/", path.sep));
}

/** Text mit Platzhaltern ({slug}, {ordner}, {konto}) für Anleitungen; nichts wird zu einem Pfad umgebaut. */
export function textAufloesen(text, kontext) {
  return String(text).replace(/\{(ordner|konto|slug|wurzel)\}/gu, (_alles, name) => String(kontext[name] ?? ""));
}

// ---- gh: Ordner sichern, hosts.yml lesen ----------------------------------------------------------------------------------------------

export const GH_KONFIG_INHALT = "version: \"1\"\n";

/**
 * Sichert einen gh-Ordner vor dem Umzug in den Windows-Tresor: liegt `hosts.yml` ohne `config.yml` da, legt sie `config.yml` mit `version: "1"` an
 * (gh sähe sonst eine alte Fassung, zieht die Tokens in den Tresor um und überschreibt dort den aktiven Eintrag; gh-Quelltext, Messung 24.11.2026).
 * `immer: true` legt sie auch ohne `hosts.yml` an (und den Ordner). Rückgabe { angelegt, datei, grund }.
 */
export function ghOrdnerSichern(ordner, { immer = false } = {}) {
  const hosts = path.join(ordner, "hosts.yml");
  const konfig = path.join(ordner, "config.yml");
  if (fs.existsSync(konfig)) return { angelegt: false, datei: konfig, grund: "config.yml ist schon da" };
  if (!immer && !fs.existsSync(hosts)) return { angelegt: false, datei: konfig, grund: "kein hosts.yml: nichts zu sichern" };
  fs.mkdirSync(ordner, { recursive: true });
  try {
    fs.writeFileSync(konfig, GH_KONFIG_INHALT, { flag: "wx" });
  } catch (fehler) {
    if (fehler.code === "EEXIST") return { angelegt: false, datei: konfig, grund: "config.yml ist schon da" };
    throw fehler;
  }
  return { angelegt: true, datei: konfig, grund: "config.yml mit version: \"1\" angelegt" };
}

const wertOhneAnfuehrung = (roh) => {
  let wert = String(roh ?? "").trim();
  const kommentar = /\s#/u.exec(wert);
  if (kommentar && !/^["']/u.test(wert)) wert = wert.slice(0, kommentar.index).trim();
  if (/^(["']).*\1$/u.test(wert)) wert = wert.slice(1, -1);
  return wert;
};

/**
 * Liest aus dem Text einer hosts.yml nur, ob die Host-Zeile ein `oauth_token` trägt und welchen `user` sie nennt (nie den Wert des Tokens).
 * Rückgabe { hatHost, token, benutzer }.
 */
export function hostsYmlAuswerten(text, host = "github.com") {
  const ergebnis = { hatHost: false, token: false, benutzer: null };
  let imHost = false;
  let kindEinzug = null;
  for (const zeile of String(text ?? "").replace(/^﻿/u, "").split(/\r?\n/u)) {
    if (/^\s*(?:#.*)?$/u.test(zeile)) continue;
    const einzug = /^ */u.exec(zeile)[0].length;
    if (einzug === 0) {
      imHost = /^["']?([^"':\s]+(?::\d+)?)["']?\s*:\s*$/u.exec(zeile)?.[1] === host;
      if (imHost) ergebnis.hatHost = true;
      kindEinzug = null;
      continue;
    }
    if (!imHost) continue;
    if (kindEinzug === null) kindEinzug = einzug;
    if (einzug !== kindEinzug) continue;
    const treffer = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:(.*)$/u.exec(zeile);
    if (!treffer) continue;
    const wert = wertOhneAnfuehrung(treffer[2]);
    if (treffer[1] === "oauth_token" && wert !== "") ergebnis.token = true;
    if (treffer[1] === "user" && wert !== "") ergebnis.benutzer = wert;
  }
  return ergebnis;
}

// ---- Beleg „angemeldet“ ---------------------------------------------------------------------------------------------------------------

export const globZuAusdruck = (muster) => new RegExp(`^${muster.replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replaceAll("*", "[^\\\\/]*")}$`, "iu");

function dateiMitInhalt(pfad) {
  let info;
  try { info = fs.statSync(pfad); } catch { return false; }
  if (info.isDirectory()) { try { return fs.readdirSync(pfad).length > 0; } catch { return false; } }
  return info.isFile() && info.size > 0;
}

function liesBegrenzt(pfad) {
  try {
    const info = fs.statSync(pfad);
    if (!info.isFile() || info.size > BELEG_GROESSE_MAX) return null;
    return fs.readFileSync(pfad, "utf8");
  } catch { return null; }
}

/**
 * Hat das CLI im Ordner `ordner` (dem Ordner des CLI, zum Beispiel <Konto>/gh) eine Anmeldung? Geprüft wird nur der Beleg aus dem Register
 * (eine Datei mit Inhalt, ein Muster in einer Datei, die Host-Zeile mit `oauth_token` in hosts.yml), nie ein Zugang gelesen oder gezeigt.
 * Rückgabe { angemeldet: true | false | null, art, datei, grund }; null heißt: für dieses CLI gibt es keinen Beleg.
 * Unter macOS liegt manche Anmeldung im Schlüsselbund, gebunden an diesen Ordner; im Ordner steht dann nur, wer angemeldet ist (`belegMac`). Mitnehmen lässt sie sich nicht: `kopierbar` fragt nur nach dem Beleg, der als Datei da ist.
 */
export function belegPruefen(cliId, ordner, { register = liesRegister(), kopierbar = false } = {}) {
  const cli = cliEintrag(register, cliId);
  const gefunden = belegLesen(cli.beleg, ordner);
  if (gefunden.angemeldet !== false || !cli.belegMac || kopierbar || process.platform !== "darwin") return gefunden;
  const imSchluesselbund = belegLesen(cli.belegMac, ordner);
  return imSchluesselbund.angemeldet ? imSchluesselbund : gefunden;
}

function belegLesen(beleg, ordner) {
  if (beleg.art === "keine") return { angemeldet: null, art: beleg.art, datei: null, grund: "für dieses CLI gibt es keinen Beleg" };
  if (!fs.existsSync(ordner)) return { angemeldet: false, art: beleg.art, datei: null, grund: `der Ordner ${ordner} fehlt` };
  if (beleg.art === "datei") {
    let namen = null;
    for (const eintrag of beleg.dateien) {
      if (eintrag.includes("*")) {
        const ausdruck = globZuAusdruck(eintrag);
        try { namen ??= fs.readdirSync(ordner); } catch { namen = []; }
        const treffer = namen.find((name) => ausdruck.test(name) && dateiMitInhalt(path.join(ordner, name)));
        if (treffer) return { angemeldet: true, art: beleg.art, datei: treffer, grund: null };
      } else if (dateiMitInhalt(path.join(ordner, eintrag))) return { angemeldet: true, art: beleg.art, datei: eintrag, grund: null };
    }
    return { angemeldet: false, art: beleg.art, datei: null, grund: `keine der Dateien ${beleg.dateien.join(", ")} mit Inhalt in ${ordner}` };
  }
  const text = liesBegrenzt(path.join(ordner, beleg.datei));
  if (text === null) return { angemeldet: false, art: beleg.art, datei: beleg.datei, grund: `${beleg.datei} fehlt oder ist nicht lesbar in ${ordner}` };
  if (beleg.art === "gh-hosts") {
    const gelesen = hostsYmlAuswerten(text, beleg.host ?? "github.com");
    if (gelesen.token) return { angemeldet: true, art: beleg.art, datei: beleg.datei, grund: null };
    return { angemeldet: false, art: beleg.art, datei: beleg.datei, grund: gelesen.hatHost ? `${beleg.datei} hat in der Zeile von ${beleg.host ?? "github.com"} kein oauth_token` : `${beleg.datei} hat keinen Eintrag für ${beleg.host ?? "github.com"}` };
  }
  const fehlt = beleg.muster.find((muster) => !new RegExp(muster, "mu").test(text));
  if (fehlt === undefined) return { angemeldet: true, art: beleg.art, datei: beleg.datei, grund: null };
  return { angemeldet: false, art: beleg.art, datei: beleg.datei, grund: `${beleg.datei} enthält nicht, was als Beleg gilt (${fehlt})` };
}

/** Wann die Anmeldung zuletzt geschrieben wurde (Millisekunden) oder null, wenn es keine gibt. */
export function belegZeit(cliId, ordner, optionen = {}) {
  const beleg = belegPruefen(cliId, ordner, optionen);
  if (beleg.angemeldet !== true || !beleg.datei) return null;
  try { return fs.statSync(path.join(ordner, beleg.datei)).mtimeMs; } catch { return null; }
}

export const KONTO_NAME = /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u;

/** Das GitHub-Konto des Zugangs-Profils, das ohne eigene Wahl von Projekt oder Sitzung gilt, oder null. */
function kontoDesGewaehltenProfils(wurzel) {
  const settings = readSettings(wurzel);
  const konto = settings.profile.find((profil) => profil.id === settings.harness.profil)?.dienste?.github?.konto;
  return istText(konto) && KONTO_NAME.test(konto) ? konto : null;
}

/**
 * Das Standardkonto, das ein Start ohne Kontoname nimmt. Reihenfolge: 1. `standard` in accounts.json; 2. die Einstellung konten.standard; 3. abgeleitet aus dem Konten-Ordner:
 * das einzige Konto mit einer Anmeldung (gh oder claude), bei mehreren das GitHub-Konto des gewählten Profils, sonst „person“, sonst das erste nach Namen;
 * ohne Anmeldung das Konto des Profils, sonst „person“. Rückgabe { slug, grund, abgeleitet, vorgabe }; `vorgabe` heißt: Es gibt noch kein Konto, an dem etwas hängt.
 */
export function standardKonto(wurzel, optionen = {}) {
  const einstellungen = optionen.einstellungen ?? kontenEinstellungen(wurzel);
  const basis = kontenWurzel(wurzel, einstellungen);
  const kontenRegister = optionen.kontenRegister ?? liesKontenRegister(basis);
  if (istText(kontenRegister.standard)) return { slug: kontoSlug(kontenRegister.standard), grund: "accounts.json", abgeleitet: false };
  if (einstellungen.standardGesetzt === true) return { slug: einstellungen.standard, grund: "Einstellung konten.standard", abgeleitet: false };
  const register = optionen.register ?? liesRegister({ wurzel });
  const namen = new Set();
  try { for (const eintrag of fs.readdirSync(basis, { withFileTypes: true })) if (eintrag.isDirectory() && KONTO_NAME.test(eintrag.name)) namen.add(eintrag.name); } catch { /* kein Ordner */ }
  const mitLogin = [...namen].sort().filter((name) => {
    const dir = kontenOrdner(wurzel, name, { einstellungen, register: kontenRegister });
    return ["gh", "claude"].some((id) => { try { return belegPruefen(id, cliOrdner(dir, cliEintrag(register, id)), { register }).angemeldet === true; } catch { return false; } });
  });
  const profil = kontoDesGewaehltenProfils(wurzel);
  if (mitLogin.length === 1) return { slug: mitLogin[0], grund: "das einzige Konto mit einer Anmeldung", abgeleitet: true };
  if (mitLogin.length > 1) {
    const slug = profil && mitLogin.includes(profil) ? profil : mitLogin.includes("person") ? "person" : mitLogin[0];
    return { slug, grund: `mehrere Konten mit Anmeldung (${mitLogin.join(", ")}); festlegen: harness konto anlegen <Name> --standard`, abgeleitet: true };
  }
  if (profil) return { slug: profil, grund: "das Zugangs-Profil auf der Ebene Profil nennt dieses Konto", abgeleitet: true };
  return { slug: einstellungen.standard, grund: "keine Anmeldung im Konten-Ordner: Vorgabe", abgeleitet: true, vorgabe: true };
}

/** Welches Konto als Standard festgehalten wird, wenn `slug` dazukommt: das, das schon gilt; nur das allererste Konto wird es selbst. Sonst stellte ein zweites, leeres Konto alle Sitzungen um. */
export function standardBeimAnlegen(wurzel, slug, optionen = {}) {
  const wahl = standardKonto(wurzel, optionen);
  return wahl.vorgabe ? slug : wahl.slug;
}

/** Ist das CLI im Ordner angemeldet? Nur mit Beleg: true. `ordner` ist der Ordner des CLI (zum Beispiel <Konto>/gh). */
export function istAngemeldet(cliId, ordner, optionen = {}) {
  return belegPruefen(cliId, ordner, optionen).angemeldet === true;
}

/** Der Anmeldename in hosts.yml (nur das Feld `user`) oder null. */
export function ghBenutzerLesen(ghOrdner, host = "github.com") {
  const text = liesBegrenzt(path.join(ghOrdner, "hosts.yml"));
  return text === null ? null : hostsYmlAuswerten(text, host).benutzer;
}

/** Der Wert einer Variablen aus einer Datei `NAME=Wert` (eine Zeile je Variable, `#` für Kommentare) oder null. Nur für `harness konto run`; nie in eine Meldung. */
export function tokenAusDatei(datei, variable) {
  const text = liesBegrenzt(datei);
  if (text === null) return null;
  for (const zeile of text.replace(/^﻿/u, "").split(/\r?\n/u)) {
    const treffer = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(zeile);
    if (!treffer || treffer[1] !== variable) continue;
    const wert = /^(["'])(.*)\1$/u.exec(treffer[2])?.[2] ?? treffer[2];
    return wert === "" ? null : wert;
  }
  return null;
}

// ---- Bindung ----------------------------------------------------------------------------------------------------------------------------

const gross = (name) => String(name).toUpperCase();

/** Entfernt eine Variable aus `umgebung` (unter Windows ohne Beachtung der Groß- und Kleinschreibung). */
export function variableEntfernen(umgebung, name, plattform = process.platform) {
  for (const schluessel of Object.keys(umgebung)) {
    if (schluessel === name || (plattform === "win32" && gross(schluessel) === gross(name))) delete umgebung[schluessel];
  }
}

/** Welche CLIs eines Kontos sind benutzt (für die Beleg-Prüfung im Modus strikt)? Vorgabe: gh und git. */
export function benutzteClis(kontoEintrag) {
  return Array.isArray(kontoEintrag?.benutzt) && kontoEintrag.benutzt.length ? kontoEintrag.benutzt : ["gh", "git"];
}

function istAn(id, cli, einstellungen, kontoEintrag) {
  if (typeof einstellungen.bind?.[id] === "boolean") return einstellungen.bind[id];
  return cli.standardAn || (Array.isArray(kontoEintrag?.benutzt) && kontoEintrag.benutzt.includes(id));
}

/**
 * Die ganze Bindung eines Kontos, aus der `kontoUmgebung`, `bind`, `check` und `run` ihre Antworten bilden.
 * `optionen`: { fuer: "settings" | "kind" (Vorgabe kind), modus (Vorgabe: accounts.json, dann Einstellung konten.modus), register, einstellungen, kontenRegister }.
 * Rückgabe {
 *   konto, modus, ordner,                  Name und Ordner des Kontos
 *   gesetzt: { NAME: Pfad oder Text },     Variablen, die gesetzt werden (settings: nur Pfade und feste Texte; nie ein Geheimnis)
 *   entfernt: [NAME],                      Variablen, die ein Kindprozess nicht haben darf (nur fuer: kind)
 *   schalter: { cli: [Argumente] },        Schalter für Programme ohne Ordnervariable (vercel)
 *   tokendateien: { cli: { datei, variable } },   Tokens, die nur ein Aufruf liest (supabase)
 *   gebunden: [cli], ungebunden: [{ cli, grund }], fehlendeBelege: [cli]
 * }
 */
export function kontoBindung(wurzel, konto, optionen = {}) {
  const register = optionen.register ?? liesRegister({ wurzel });
  const einstellungen = optionen.einstellungen ?? kontenEinstellungen(wurzel);
  const basis = kontenWurzel(wurzel, einstellungen);
  const kontenRegister = optionen.kontenRegister ?? liesKontenRegister(basis);
  const slug = kontoSlug(konto ?? standardKonto(wurzel, { einstellungen, kontenRegister, register }).slug);
  const modus = optionen.modus ?? kontenRegister.modus ?? einstellungen.modus;
  const fuer = optionen.fuer ?? "kind";
  if (!["settings", "kind"].includes(fuer)) throw new KontenFehler([`fuer muss settings oder kind sein, nicht ${JSON.stringify(fuer)}`], "AUFRUF");
  const kontoEintrag = kontenRegister.konten?.[slug] ?? {};
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister });
  const kontext = { konto: kontoDir, slug, wurzel: path.resolve(wurzel) };
  const ergebnis = { konto: slug, modus, ordner: kontoDir, gesetzt: {}, entfernt: [], schalter: {}, tokendateien: {}, gebunden: [], ungebunden: [], fehlendeBelege: [] };
  const benutzt = benutzteClis(kontoEintrag);
  for (const [id, cli] of Object.entries(register.clis)) {
    if (cli.bindung === "keine") continue;
    if ((cli.ziel ?? "settings") !== "settings") continue;
    if (!istAn(id, cli, einstellungen, kontoEintrag)) { ergebnis.ungebunden.push({ cli: id, grund: "ausgeschaltet" }); continue; }
    if (!cli.fuer.includes(fuer)) continue;
    const eigener = cliOrdner(kontoDir, cli);
    const beleg = belegPruefen(cli.belegVon ?? id, cli.belegVon ? cliOrdner(kontoDir, cliEintrag(register, cli.belegVon)) : eigener, { register });
    if (modus === "uebergang" && beleg.angemeldet !== true) { ergebnis.ungebunden.push({ cli: id, grund: "kein Login-Beleg" }); continue; }
    if (beleg.angemeldet === false && benutzt.includes(id)) ergebnis.fehlendeBelege.push(id);
    const ctx = { ...kontext, ordner: eigener };
    for (const [name, vorlage] of Object.entries(cli.env ?? {})) ergebnis.gesetzt[name] = wertAufloesen(vorlage, ctx);
    if (cli.bindung === "schalter") ergebnis.schalter[id] = [cli.schalter.name, wertAufloesen(cli.schalter.wert, ctx)];
    // Tokens liest nur ein Aufruf (tokenFuer). Der Claude-Jahres-Zugang (nurOhneBedienung) lässt sich mit konten.jahreszugang = false abschalten.
    if (cli.tokendatei && !(cli.tokendatei.nurOhneBedienung && einstellungen.jahreszugang === "aus")) ergebnis.tokendateien[id] = { datei: path.join(eigener, cli.tokendatei.datei), variable: cli.tokendatei.variable };
    if (fuer === "kind") for (const name of cli.entfernen ?? []) if (!einstellungen.behalte.includes(name) && !ergebnis.entfernt.includes(name)) ergebnis.entfernt.push(name);
    ergebnis.gebunden.push(id);
  }
  return ergebnis;
}

/**
 * Die Umgebung eines Kontos für einen Prozess.
 *   fuer: "settings"  gibt den env-Block für .claude/settings.local.json zurück: { NAME: Pfad }, nie ein Geheimnis, nie CLAUDE_CONFIG_DIR
 *                     (Claude verwirft es im Projekt-env; es gilt nur für Kindprozesse)
 *   fuer: "kind"      (Vorgabe) gibt die ganze Umgebung für einen Kindprozess zurück: eine Kopie von `basis` (Vorgabe process.env), ohne die Fremdvariablen
 *                     des Registers (GH_TOKEN, GITHUB_TOKEN, GH_ENTERPRISE_TOKEN, GITHUB_ENTERPRISE_TOKEN, ANTHROPIC_API_KEY, ...) und mit den Pfaden des Kontos
 *                     (GH_CONFIG_DIR, GIT_CONFIG_GLOBAL, CLAUDE_CONFIG_DIR, ...). `basis` selbst bleibt unverändert.
 * `optionen`: { fuer, basis, plattform, sichern (kind: gh-Ordner sichern, Vorgabe true), tokenFuer: [cli] (Tokens aus Tokendateien für genau diese CLIs), modus, ... } wie kontoBindung.
 */
export function kontoUmgebung(wurzel, konto, optionen = {}) {
  const { fuer = "kind", basis = process.env, plattform = process.platform, sichern = fuer === "kind", tokenFuer = [], ...rest } = optionen;
  const bindung = kontoBindung(wurzel, konto, { ...rest, fuer });
  if (fuer === "settings") return { ...bindung.gesetzt };
  const kind = { ...basis };
  for (const name of bindung.entfernt) variableEntfernen(kind, name, plattform);
  for (const [name, wert] of Object.entries(bindung.gesetzt)) { variableEntfernen(kind, name, plattform); kind[name] = wert; }
  if (sichern && bindung.gebunden.includes("gh")) ghOrdnerSichern(path.join(bindung.ordner, "gh"));
  for (const id of tokenFuer) {
    const eintrag = bindung.tokendateien[id];
    if (!eintrag) continue;
    const token = tokenAusDatei(eintrag.datei, eintrag.variable);
    if (token) { variableEntfernen(kind, eintrag.variable, plattform); kind[eintrag.variable] = token; }
  }
  return kind;
}

/** Die Schalter für den Aufruf eines Programms (zum Beispiel ["--global-config", "<Ordner>"] für vercel); leer, wenn es keine gibt. */
export function schalterFuerProgramm(bindung, cliId) {
  return bindung.schalter?.[cliId] ?? [];
}

// ---- MCP --------------------------------------------------------------------------------------------------------------------------------

/**
 * Die Einträge für `.mcp.json` eines Kontos: je CLI mit Ziel `mcp` (workspace-mcp) einer, mit absoluten Pfaden im `env` des Eintrags und dem
 * Client-Secret als Datei (GOOGLE_CLIENT_SECRET_PATH). Rückgabe [{ cli, name, eintrag: { type, command, args, env }, port }]. Nur für Konten, die das CLI benutzen
 * (`benutzt`) oder deren Ordner schon einen Beleg trägt. `port`: konten.<Konto>.mcp.<cli>.port, sonst der Grundport aus konten.mcp.port.
 */
export function mcpEintraege(wurzel, konto, optionen = {}) {
  const register = optionen.register ?? liesRegister({ wurzel });
  const einstellungen = optionen.einstellungen ?? kontenEinstellungen(wurzel);
  const kontenRegister = optionen.kontenRegister ?? liesKontenRegister(kontenWurzel(wurzel, einstellungen));
  const slug = kontoSlug(konto);
  const kontoEintrag = kontenRegister.konten?.[slug] ?? {};
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister });
  const standard = standardKonto(wurzel, { einstellungen, kontenRegister, register }).slug;
  const kontext = { konto: kontoDir, slug, wurzel: path.resolve(wurzel) };
  const ergebnis = [];
  for (const [id, cli] of Object.entries(register.clis)) {
    if (cli.ziel !== "mcp") continue;
    if (!istAn(id, cli, einstellungen, kontoEintrag)) continue;
    const eigener = cliOrdner(kontoDir, cli);
    const benutzt = Array.isArray(kontoEintrag.benutzt) && kontoEintrag.benutzt.includes(id);
    if (!benutzt && !istAngemeldet(id, eigener, { register })) continue;
    const eigen = istObjekt(kontoEintrag.mcp?.[id]) ? kontoEintrag.mcp[id] : {};
    const name = istText(eigen.name) ? eigen.name.trim() : slug === standard ? cli.mcp.name : `${cli.mcp.name}-${slug}`;
    const port = Number.isInteger(eigen.port) ? eigen.port : einstellungen.mcp.port;
    const env = {};
    for (const [variable, vorlage] of Object.entries(cli.env ?? {})) env[variable] = wertAufloesen(vorlage, { ...kontext, ordner: eigener });
    if (cli.mcp.portVariable) env[cli.mcp.portVariable] = String(port);
    if (istObjekt(eigen.env)) for (const [variable, wert] of Object.entries(eigen.env)) if (typeof wert === "string") env[variable] = wert;
    // Die feste Version: je Konto (konten.<K>.mcp.<cli>.paket), sonst je Harness (konten.mcp.pakete.<cli>), sonst die im Register geprüfte.
    const paket = istText(eigen.paket) ? eigen.paket.trim() : einstellungen.mcp.pakete?.[id] ?? cli.mcp.paket;
    const args = cli.mcp.argumente.map((wert) => (wert === "{paket}" ? paket : wert));
    ergebnis.push({ cli: id, name, konto: slug, port, portAusdruecklich: Number.isInteger(eigen.port), eintrag: { type: "stdio", command: cli.mcp.befehl, args, env } });
  }
  return ergebnis;
}
