// `harness konto bind`: ein Konto an den Harness-Ordner binden.
//
//   1. Gerüst: .accounts/ und runtime/ anlegen, geschützte Orte in .git/info/exclude eintragen (nur wenn Git sie nicht schon ausnimmt)
//   2. accounts.json: Konto eintragen, Standardkonto und Modus (strikt nur mit --strikt)
//   3. Dateien des Kontos: gh/config.yml (version "1"), git/gitconfig (aus der Git-Identität in accounts.json)
//   4. env-Block in .claude/settings.local.json: nur Pfade; gebunden wird ein CLI im Modus uebergang erst, wenn sein Login-Beleg im Konten-Ordner liegt
//   5. --alle: derselbe env-Block in den Unterrepos und Worktrees (jeweils nur, wenn Git die Datei ignoriert, sonst .git/info/exclude des Repos)
//   6. --mcp: .mcp.json mit den Einträgen der Konten (Google-Connector), Pfade absolut, Client-Secret als Datei
// Nichts wird gelöscht und nichts bewegt; Tresor-Einträge und globale Anmeldungen fasst bind nie an. Mit --dry-run wird nichts geschrieben.

import fs from "node:fs";
import path from "node:path";
import {
  GESCHUETZTE_ORTE, KontenFehler, istObjekt, kontenEinstellungen, kontenRegisterText, kontoSlug, leeresKontenRegister, liesKontenRegister, schreibeKontenRegister,
} from "./einstellungen.mjs";
import { belegPruefen, benutzteClis, ghOrdnerSichern, kontoBindung, kontoUmgebung, mcpEintraege, standardKonto } from "./env.mjs";
import { ausnahmenEintragen, gitconfigSchreiben, istIgnoriert } from "./git.mjs";
import { baselineDatei, baselineLesen, baselineSchreiben, globaleAnmeldungenMessen } from "./global-baseline.mjs";
import { cliOrdner, imHarnessAufloesen, kontenOrdner, kontenWurzel, liegtInnerhalb, runtimeOrdner } from "./paths.mjs";
import { liesRegister } from "./register.mjs";

export const VERZEICHNISSE_OHNE_SUCHE = new Set(["node_modules", ".git", ".next", "dist", "build", ".unlazy"]);

/** Die geschützten Orte relativ zur Wurzel (Ordner mit `/`): Konten-Ordner, .secrets, .mcp.json, Laufzeit-Ordner; nur, was in der Wurzel liegt. */
export function schutzOrte(wurzel, einstellungen) {
  const orte = new Set(GESCHUETZTE_ORTE);
  const hinzu = (absolut, alsOrdner) => {
    if (!liegtInnerhalb(absolut, wurzel) || path.resolve(absolut) === path.resolve(wurzel)) return;
    orte.add(`${path.relative(wurzel, absolut).split(path.sep).join("/")}${alsOrdner ? "/" : ""}`);
  };
  hinzu(kontenWurzel(wurzel, einstellungen), true);
  hinzu(runtimeOrdner(wurzel, einstellungen), true);
  return [...orte];
}

function leseJson(datei) {
  let text;
  try { text = fs.readFileSync(datei, "utf8"); } catch { return { text: null, wert: null }; }
  try { return { text, wert: JSON.parse(text.replace(/^﻿/u, "")) }; } catch (fehler) { throw new KontenFehler([`${datei} ist kein JSON (${fehler.message}); die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON"); }
}

function schreibeText(datei, text) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  const temp = `${datei}.neu-${process.pid}`;
  try { fs.writeFileSync(temp, text); fs.renameSync(temp, datei); } finally { fs.rmSync(temp, { force: true }); }
}

/**
 * Setzt den env-Block in einer Einstellungsdatei: neue Namen kommen dazu, geänderte Werte werden ersetzt, Namen, die dieses Werkzeug früher gesetzt hat
 * (`verwaltet`) und nicht mehr gelten, werden entfernt; alles andere in der Datei (und im env) bleibt. Rückgabe { geaendert, text }.
 */
export function einstellungenEnvSetzen(datei, neuerEnv, verwaltet = [], { dryRun = false } = {}) {
  const gelesen = leseJson(datei);
  const wert = gelesen.wert === null ? {} : gelesen.wert;
  if (!istObjekt(wert)) throw new KontenFehler([`${datei} ist kein JSON-Objekt; die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON");
  if (wert.env !== undefined && !istObjekt(wert.env)) throw new KontenFehler([`${datei}: env ist kein Objekt; die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON");
  const env = { ...(wert.env ?? {}) };
  for (const name of verwaltet) if (!Object.hasOwn(neuerEnv, name)) delete env[name];
  Object.assign(env, neuerEnv);
  if (Object.keys(env).length) wert.env = env; else delete wert.env;
  if (gelesen.text === null && Object.keys(wert).length === 0) return { geaendert: false, text: null };
  const text = `${JSON.stringify(wert, null, 2)}\n`;
  if (text === gelesen.text) return { geaendert: false, text };
  if (!dryRun) schreibeText(datei, text);
  return { geaendert: true, text };
}

/** Die Unterrepos und Worktrees unter der Wurzel (Einstellung konten.alle: Ordner und Tiefe), ohne die Wurzel selbst. */
export function findeUnterrepos(wurzel, einstellungen) {
  const funde = new Set();
  const worktreesVon = (repo) => {
    const ordner = path.join(repo, ".claude", "worktrees");
    let eintraege = [];
    try { eintraege = fs.readdirSync(ordner, { withFileTypes: true }); } catch { return; }
    for (const eintrag of eintraege) if (eintrag.isDirectory() && fs.existsSync(path.join(ordner, eintrag.name, ".git"))) funde.add(path.join(ordner, eintrag.name));
  };
  const suche = (ordner, tiefe) => {
    if (tiefe > einstellungen.alle.tiefe) return;
    let eintraege;
    try { eintraege = fs.readdirSync(ordner, { withFileTypes: true }); } catch { return; }
    for (const eintrag of eintraege) {
      if (!eintrag.isDirectory() || eintrag.isSymbolicLink() || VERZEICHNISSE_OHNE_SUCHE.has(eintrag.name)) continue;
      const voll = path.join(ordner, eintrag.name);
      if (fs.existsSync(path.join(voll, ".git"))) { funde.add(voll); worktreesVon(voll); continue; }
      suche(voll, tiefe + 1);
    }
  };
  for (const eintrag of einstellungen.alle.wurzeln) {
    const absolut = imHarnessAufloesen(wurzel, eintrag);
    if (liegtInnerhalb(absolut, wurzel) && path.resolve(absolut) !== path.resolve(wurzel)) suche(absolut, 1);
  }
  worktreesVon(path.resolve(wurzel));
  return [...funde].sort();
}

/** Welche CLIs eines Kontos haben (nach dem Anlegen der Dateien) keinen Beleg, obwohl sie benutzt werden? Für --strikt: Namen mit dem Grund. */
export function fehlendeBelege(wurzel, slug, { register, einstellungen, kontenRegister }) {
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister });
  const eintrag = kontenRegister.konten?.[slug] ?? {};
  const fehlend = [];
  for (const id of benutzteClis(eintrag)) {
    const cli = register.clis[id];
    if (!cli) { fehlend.push({ cli: id, grund: "das CLI steht nicht im Register" }); continue; }
    if (id === "git") {
      const ok = istText(eintrag.git?.name) && istText(eintrag.git?.email);
      if (!ok) fehlend.push({ cli: id, grund: "keine Git-Identität in accounts.json (konten.<Konto>.git.name und .email)" });
      continue;
    }
    const beleg = belegPruefen(cli.belegVon ?? id, cliOrdner(kontoDir, cli.belegVon ? register.clis[cli.belegVon] : cli), { register });
    if (beleg.angemeldet !== true) fehlend.push({ cli: id, grund: beleg.grund ?? "kein Beleg" });
  }
  return fehlend;
}
const istText = (wert) => typeof wert === "string" && wert.trim() !== "";

/**
 * Das Konto, mit dem die Sitzungen arbeiten, wenn bind sie nicht umstellt: das zuletzt gebundene, solange es das Konto noch gibt (Eintrag oder Ordner), sonst das Standardkonto,
 * abgeleitet vom Stand vor diesem Lauf. So gilt nie ein Konto, das es nicht mehr gibt, und der erste `bind --mcp` macht nicht das neu eingetragene Konto zum Standard. Ist das
 * Standardkonto nur die Vorgabe und gibt es das Konto gar nicht (ein Harness nur mit dem genannten Konto), gilt das genannte.
 */
export function kontoDerSitzungen(wurzel, { kontenRegister, einstellungen, register, genannt }) {
  const gibtEs = (konto) => Object.hasOwn(kontenRegister.konten ?? {}, konto) || fs.existsSync(kontenOrdner(wurzel, konto, { einstellungen, register: kontenRegister }));
  const gebunden = kontenRegister.bindung?.konto;
  if (gebunden && gibtEs(gebunden)) return kontoSlug(gebunden);
  const standard = kontoSlug(standardKonto(wurzel, { kontenRegister, einstellungen, register }).slug);
  const ausdruecklich = Boolean(kontenRegister.standard) || einstellungen.standardGesetzt === true;
  return ausdruecklich || gibtEs(standard) ? standard : genannt;
}

/**
 * Der Ablauf von `harness konto bind`. `optionen`: { konto, alle, mcp, strikt, dryRun, env, umstellen (Vorgabe true: der env-Block kommt auf `konto`; `harness konto bind --mcp` ruft mit false:
 * dann wird `konto` nur eingetragen, und die Sitzungen bleiben bei ihrem Konto) }.
 * Rückgabe { ok, konto, gebunden, modus, aktionen: [{ art, ziel, text }], probleme: [Text], env: { NAME: Pfad } }. Eine kaputte Datei des Benutzers (KontenFehler) und `--strikt` ohne Beleg
 * brechen ab, bevor etwas geschrieben wird; bei ok false aus anderem Grund (ein Unterrepo, die Git-Ausnahme) nennt `probleme`, was fehlt, und `aktionen`, was geschrieben ist.
 */
export function bind(wurzel, optionen = {}) {
  const { alle = false, mcp = false, strikt = false, dryRun = false, env = process.env, umstellen = true } = optionen;
  const aktionen = [];
  const probleme = [];
  const melde = (art, ziel, text) => aktionen.push({ art, ziel, text });
  const register = liesRegister({ wurzel });
  const einstellungen = kontenEinstellungen(wurzel);
  const kontenDir = kontenWurzel(wurzel, einstellungen);
  let kontenRegister = liesKontenRegister(kontenDir);
  const slug = kontoSlug(optionen.konto ?? standardKonto(wurzel, { kontenRegister, einstellungen, register }).slug);
  const vorherigerModus = kontenRegister.modus ?? einstellungen.modus;

  // 0a. kaputte Dateien des Benutzers zuerst: ein Fehler hier lässt alles unangetastet
  for (const datei of [path.join(path.resolve(wurzel), ".claude", "settings.local.json"), ...(mcp ? [path.join(path.resolve(wurzel), ".mcp.json")] : [])]) {
    const gelesen = leseJson(datei);
    if (gelesen.wert !== null && !istObjekt(gelesen.wert)) throw new KontenFehler([`${datei} ist kein JSON-Objekt; die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON");
  }

  // Mit welchem Konto die Sitzungen danach arbeiten: bestimmt am Stand vor jeder Änderung.
  const gebunden = umstellen ? slug : kontoDerSitzungen(wurzel, { kontenRegister, einstellungen, register, genannt: slug });

  // 0b. --strikt: nichts schreiben, solange ein benutztes CLI des Kontos der Sitzungen keinen Beleg hat
  if (strikt) {
    const fehlend = fehlendeBelege(wurzel, gebunden, { register, einstellungen, kontenRegister });
    if (fehlend.length) {
      return {
        ok: false, konto: slug, gebunden, modus: vorherigerModus, aktionen, env: {},
        probleme: [`--strikt verweigert: Konto ${gebunden} hat für ${fehlend.map((f) => f.cli).join(", ")} keine Anmeldung (${fehlend.map((f) => `${f.cli}: ${f.grund}`).join("; ")}); erst anmelden (harness konto login ...), dann wiederholen. Nichts wurde geschrieben`],
      };
    }
  }
  const modus = strikt ? "strikt" : vorherigerModus;

  // 1. Gerüst und Ausnahmen
  for (const ordner of [kontenDir, runtimeOrdner(wurzel, einstellungen)]) {
    if (fs.existsSync(ordner)) melde("unveraendert", ordner, "Ordner ist da");
    else { if (!dryRun) fs.mkdirSync(ordner, { recursive: true, ...(process.platform === "win32" ? {} : { mode: 0o700 }) }); melde(dryRun ? "geplant" : "geschrieben", ordner, "Ordner angelegt"); }
  }
  const ausnahmen = ausnahmenEintragen(wurzel, schutzOrte(wurzel, einstellungen), { dryRun });
  if (!ausnahmen.ok) return { ok: false, konto: slug, modus, aktionen, env: {}, probleme: [ausnahmen.grund] };
  for (const zeile of ausnahmen.hinzugefuegt) melde(dryRun ? "geplant" : "geschrieben", ".git/info/exclude", `Zeile ${zeile}`);
  if (!ausnahmen.hinzugefuegt.length) melde("unveraendert", ".git/info/exclude", ausnahmen.grund ?? "alle geschützten Orte sind für Git ausgenommen");

  // 2. accounts.json
  const register2 = kontenRegister.schemaVersion ? { ...kontenRegister } : leeresKontenRegister();
  register2.konten = { ...register2.konten };
  register2.konten[slug] = { ...(register2.konten[slug] ?? {}) };
  register2.standard ??= gebunden;
  if (strikt) register2.modus = "strikt";
  register2.modus ??= null;

  // 3. Dateien des Kontos: gh/config.yml, git/gitconfig
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: register2 });
  const ghOrdner = cliOrdner(kontoDir, register.clis.gh);
  if (fs.existsSync(path.join(ghOrdner, "hosts.yml")) || fs.existsSync(ghOrdner)) {
    if (!dryRun) {
      const gesichert = ghOrdnerSichern(ghOrdner, { immer: true });
      melde(gesichert.angelegt ? "geschrieben" : "unveraendert", gesichert.datei, gesichert.grund);
    } else melde("geplant", path.join(ghOrdner, "config.yml"), "config.yml mit version: \"1\" sichern");
  }
  const gitOrdner = cliOrdner(kontoDir, register.clis.git);
  try {
    const geschrieben = gitconfigSchreiben(gitOrdner, register2.konten[slug].git, { dryRun });
    melde(geschrieben.geaendert ? (dryRun ? "geplant" : "geschrieben") : "unveraendert", geschrieben.datei, "gitconfig aus der Git-Identität in accounts.json");
  } catch (fehler) {
    if (!(fehler instanceof KontenFehler)) throw fehler;
    // Im Modus strikt zeigt GIT_CONFIG_GLOBAL trotzdem auf diese Datei (fail-closed: ein Commit scheitert laut an der fehlenden Identität, statt die globale ~/.gitconfig und den Anmelde-Helfer
    // des Windows-Kontos still zu nehmen); ein Start, der Git mit Anmeldung braucht (Push), bricht ab (kindUmgebung, benoetigt: ["git"]). Im Modus uebergang bleibt Git ungebunden.
    melde("uebersprungen", path.join(gitOrdner, "gitconfig"), modus === "strikt"
      ? `Git ohne gitconfig im Konto (Modus strikt: GIT_CONFIG_GLOBAL zeigt trotzdem dorthin, Commit und Push scheitern, bis die Identität steht): ${fehler.probleme[0]}`
      : `Git bleibt ungebunden: ${fehler.probleme[0]}`);
  }

  // 4. env-Block. `harness konto bind --mcp` trägt die Server ein und stellt die Sitzungen nie um: sonst verlöre ein `bind --konto <zweites> --mcp` den Sitzungen die Anmeldungen
  // ihres Kontos. Umgestellt wird mit `bind --konto <Konto>` ohne `--mcp`.
  if (gebunden !== slug) melde("unveraendert", "env-Block", `die Sitzungen bleiben bei Konto ${gebunden}; --mcp stellt sie nicht um (dafür: harness konto bind --konto ${slug} ohne --mcp)`);
  const bindungsOptionen = { fuer: "settings", modus, register, einstellungen, kontenRegister: register2, env };
  const neuerEnv = kontoUmgebung(wurzel, gebunden, bindungsOptionen);
  const verwaltet = Array.isArray(register2.bindung?.variablen) ? register2.bindung.variablen : [];
  const ziel = path.join(path.resolve(wurzel), ".claude", "settings.local.json");
  const ergebnis = einstellungenEnvSetzen(ziel, neuerEnv, verwaltet, { dryRun });
  melde(ergebnis.geaendert ? (dryRun ? "geplant" : "geschrieben") : "unveraendert", ziel, `env-Block: ${Object.keys(neuerEnv).length} Variablen (nur Pfade)`);
  const ungebunden = kontoBindung(wurzel, gebunden, bindungsOptionen).ungebunden.filter((eintrag) => eintrag.grund !== "ausgeschaltet");
  if (ungebunden.length) melde("uebersprungen", "env-Block", `nicht gebunden, weil im Konten-Ordner noch keine Anmeldung liegt (Modus ${modus === "uebergang" ? "Übergang" : modus}): ${ungebunden.map((eintrag) => eintrag.cli).join(", ")}`);
  register2.bindung = { konto: gebunden, variablen: Object.keys(neuerEnv).sort(), mcp: register2.bindung?.mcp ?? [] };

  // 4b. die Baseline der globalen Anmeldeorte: gibt es sie noch nicht, gilt der jetzige Zustand als erwartet (check meldet danach jede Änderung)
  const baselineOrt = baselineDatei(wurzel, einstellungen);
  if (!baselineLesen(baselineOrt)) {
    if (!dryRun) {
      const gemessen = globaleAnmeldungenMessen({ register, env, ...(optionen.heimat ? { heimat: optionen.heimat } : {}) });
      baselineSchreiben(baselineOrt, gemessen);
      melde("geschrieben", baselineOrt, `Baseline der globalen Anmeldeorte (${Object.keys(gemessen).length} vorhanden; nur Pfade, Größen und Zeiten)`);
    } else melde("geplant", baselineOrt, "Baseline der globalen Anmeldeorte");
  } else melde("unveraendert", baselineOrt, "Baseline der globalen Anmeldeorte ist da");

  // 5. --alle
  if (alle) {
    for (const repo of findeUnterrepos(wurzel, einstellungen)) {
      const datei = path.join(repo, ".claude", "settings.local.json");
      const aus = ausnahmenEintragen(repo, [".claude/settings.local.json"], { dryRun });
      if (!aus.ok) { probleme.push(`${repo}: ${aus.grund}; die Datei wurde nicht geschrieben`); melde("fehler", datei, aus.grund); continue; }
      if (!dryRun && !istIgnoriert(repo, datei)) { probleme.push(`${repo}: Git ignoriert .claude/settings.local.json nicht; nichts wurde geschrieben`); continue; }
      try {
        const schreib = einstellungenEnvSetzen(datei, neuerEnv, verwaltet, { dryRun });
        melde(schreib.geaendert ? (dryRun ? "geplant" : "geschrieben") : "unveraendert", datei, "env-Block im Unterrepo");
      } catch (fehler) {
        if (!(fehler instanceof KontenFehler)) throw fehler;
        probleme.push(`${repo}: ${fehler.probleme[0]}`);
        melde("fehler", datei, fehler.probleme[0]);
      }
    }
  }

  // 6. --mcp
  if (mcp) {
    const frueher = register2.bindung.mcp;
    const namen = mcpSchreiben(wurzel, register2, { register, einstellungen, env, dryRun, melde });
    register2.bindung.mcp = namen;
    const frei = mcpFreigeben(ziel, namen, frueher, { dryRun });
    melde(frei.geaendert ? (dryRun ? "geplant" : "geschrieben") : "unveraendert", ziel, `Freigabe der Server aus .mcp.json: ${namen.join(", ") || "keine"}`);
    if (frei.uebergangen.length) melde("uebersprungen", ziel, `nicht freigegeben, weil ausdrücklich abgeschaltet (disabledMcpjsonServers): ${frei.uebergangen.join(", ")}`);
  }

  if (!dryRun) {
    let bisher = null;
    try { bisher = fs.readFileSync(path.join(kontenDir, "accounts.json"), "utf8"); } catch { bisher = null; }
    const datei = schreibeKontenRegister(kontenDir, register2);
    melde(bisher === kontenRegisterText(register2) ? "unveraendert" : "geschrieben", datei, "Konten-Register (ohne Geheimnisse)");
    kontenRegister = register2;
  }
  return { ok: probleme.length === 0, konto: slug, gebunden, modus, aktionen, probleme, env: neuerEnv };
}


/** Schreibt `.mcp.json` für alle Konten des Registers; vergibt freie Ports und merkt sie in `register` (Rückgabe: die Namen der Einträge). */
function mcpSchreiben(wurzel, register, { register: cliRegister, einstellungen, env, dryRun, melde }) {
  const datei = path.join(path.resolve(wurzel), ".mcp.json");
  const standard = register.standard;
  const reihenfolge = Object.keys(register.konten).sort((a, b) => (a === standard ? -1 : b === standard ? 1 : a.localeCompare(b, "en")));
  const optionen = { register: cliRegister, einstellungen, kontenRegister: register, env };
  const benutzt = new Set();
  for (const slug of reihenfolge) for (const e of mcpEintraege(wurzel, slug, optionen)) if (e.portAusdruecklich) benutzt.add(e.port);
  for (const slug of reihenfolge) {
    for (const e of mcpEintraege(wurzel, slug, optionen)) {
      if (e.portAusdruecklich) continue;
      let port = einstellungen.mcp.port;
      while (benutzt.has(port)) port += 1;
      benutzt.add(port);
      register.konten[slug].mcp = { ...(register.konten[slug].mcp ?? {}), [e.cli]: { ...(register.konten[slug].mcp?.[e.cli] ?? {}), port } };
    }
  }
  const eintraege = reihenfolge.flatMap((slug) => mcpEintraege(wurzel, slug, optionen));
  const gelesen = leseJson(datei);
  const wert = gelesen.wert === null ? {} : gelesen.wert;
  if (!istObjekt(wert)) throw new KontenFehler([`${datei} ist kein JSON-Objekt; die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON");
  const server = istObjekt(wert.mcpServers) ? { ...wert.mcpServers } : {};
  for (const alt of register.bindung?.mcp ?? []) if (!eintraege.some((e) => e.name === alt)) delete server[alt];
  for (const e of eintraege) server[e.name] = e.eintrag;
  if (!eintraege.length && gelesen.text === null) { melde("uebersprungen", datei, "kein Konto benutzt den Google-Connector (workspace-mcp): keine .mcp.json geschrieben"); return []; }
  wert.mcpServers = server;
  const text = `${JSON.stringify(wert, null, 2)}\n`;
  if (text === gelesen.text) melde("unveraendert", datei, `${eintraege.length} MCP-Einträge`);
  else {
    if (!dryRun) schreibeText(datei, text);
    melde(dryRun ? "geplant" : "geschrieben", datei, `${eintraege.length} MCP-Einträge (${eintraege.map((e) => e.name).join(", ")})`);
  }
  return eintraege.map((e) => e.name);
}

/**
 * Gibt die eigenen Server aus `.mcp.json` in `.claude/settings.local.json` frei (`enabledMcpjsonServers`), damit eine Sitzung nicht erst nachfragt. Namen, die bind früher
 * freigegeben hat und die es nicht mehr gibt, kommen wieder heraus; alles andere bleibt. Ein Name, den jemand ausdrücklich abgeschaltet hat (`disabledMcpjsonServers`),
 * wird nicht freigegeben, nur gemeldet. Ob Claude dem Ordner vertraut, entscheidet weiter die Person beim ersten Start.
 */
export function mcpFreigeben(datei, namen, frueher = [], { dryRun = false } = {}) {
  const gelesen = leseJson(datei);
  const wert = gelesen.wert === null ? {} : gelesen.wert;
  if (!istObjekt(wert)) throw new KontenFehler([`${datei} ist kein JSON-Objekt; die Datei wird nicht überschrieben, nichts wurde geschrieben`], "DATEI_JSON");
  const abgeschaltet = Array.isArray(wert.disabledMcpjsonServers) ? wert.disabledMcpjsonServers : [];
  const vorhanden = Array.isArray(wert.enabledMcpjsonServers) ? wert.enabledMcpjsonServers : [];
  const behalten = vorhanden.filter((name) => namen.includes(name) || !frueher.includes(name));
  for (const name of namen) if (!behalten.includes(name) && !abgeschaltet.includes(name)) behalten.push(name);
  const uebergangen = namen.filter((name) => abgeschaltet.includes(name));
  if (behalten.length) wert.enabledMcpjsonServers = behalten; else delete wert.enabledMcpjsonServers;
  if (gelesen.text === null && Object.keys(wert).length === 0) return { geaendert: false, uebergangen };
  const text = `${JSON.stringify(wert, null, 2)}\n`;
  if (text === gelesen.text) return { geaendert: false, uebergangen };
  if (!dryRun) schreibeText(datei, text);
  return { geaendert: true, uebergangen };
}
