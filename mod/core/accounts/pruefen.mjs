// `harness konto check`: meldet, was nicht stimmt, und ändert nichts. Es sperrt auch nichts (Konzept 1.3: gesperrt wird nur das Löschen auf GitHub).
// Befunde mit Stufe `fehler` (Exit 1), `warnung` und `hinweis`; jeder Befund hat eine Kennung für Tests und Auswertung.
//   AUSSERHALB      Konten- oder Laufzeit-Ordner liegt außerhalb des Harness-Ordners
//   NICHT_IGNORIERT ein geschützter Ort wird von Git nicht ausgenommen
//   GH_KONFIG       hosts.yml ohne config.yml (gh zöge die Tokens in den Windows-Tresor um)
//   BELEG_FEHLT     ein benutztes CLI hat keine Anmeldung im Konten-Ordner (fehler im Modus strikt, sonst hinweis)
//   PROFIL_ANMELDUNG das Zugangs-Profil des Harness nennt ein Konto, in dem niemand angemeldet ist (immer fehler)
//   KONTO_ABWEICHUNG der angemeldete Name weicht vom erwarteten Namen in accounts.json ab
//   NICHT_GEBUNDEN  eine Anmeldung ist da, aber nicht angeschlossen (fehler); oder der env-Block nennt etwas, das nicht mehr zur Bindung gehört (warnung)
//   GIT_ANGABEN     ein Konto ist bei GitHub angemeldet, aber Git hat dafür keinen Namen oder keine E-Mail (Windows öffnet dann ein Anmeldefenster)
//   ABWEICHUNG      der env-Block nennt einen anderen Pfad als die Bindung
//   UEBERDECKT      die Umgebung dieses Prozesses setzt eine Variable anders als der env-Block (Grenze G3: Benutzervariablen schlagen ihn)
//   FREMDVARIABLE   eine Variable (GH_TOKEN, ...) überdeckt die Anmeldung im Konten-Ordner
//   MCP_FEHLT / MCP_ABWEICHUNG   .mcp.json fehlt der Eintrag oder nennt andere Werte, Version oder Argumente
//   MCP_UEBERDECKT / MCP_AUSSERHALB   ein lokaler Server in .claude.json überdeckt einen Eintrag oder ist ein Google-Server außerhalb des Harness
//   GOOGLE_ANMELDUNG   eine Google-Anmeldung reicht dem Connector nicht (Rechte oder Schlüssel zum Erneuern fehlen, Datei unlesbar)
//   ONEDRIVE        der Harness-Ordner liegt unter OneDrive (Klartext-Token würden synchronisiert)
//   GLOBAL_GEAENDERT  eine globale Anmeldung (zum Beispiel die auth.json der globalen Vercel-CLI) ist seit der Baseline neu, geändert oder weg (nur Namen, Größe, Zeit; global-baseline.mjs)
//   GLOBAL_BASELINE   es gibt noch keine Baseline der globalen Anmeldeorte (`harness konto bind` oder `check --baseline` legt sie an)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { forTerminal } from "../lib/root.mjs";
import { readSettings } from "../lib/settings.mjs";
import { ablaufSatz, baldigerAblauf } from "./ablauf.mjs";
import { KontenFehler, istObjekt, kontenEinstellungen, kontoSlug, liesKontenRegister } from "./einstellungen.mjs";
import { belegPruefen, benutzteClis, ghBenutzerLesen, kontoUmgebung, mcpEintraege, standardKonto } from "./env.mjs";
import { istIgnoriert } from "./git.mjs";
import { anmeldungMangel, googleAdresseAus } from "./google-anmeldung.mjs";
import { baselineDatei, baselineLesen, baselineSchreiben, globaleAenderungen, globaleAnmeldungenMessen } from "./global-baseline.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel, liegtInnerhalb, runtimeOrdner } from "./paths.mjs";
import { liesRegister } from "./register.mjs";
import { schutzOrte } from "./bind.mjs";
import { accountsOf, missingLogins } from "../system/accounts.mjs";
import { gitPoint, loginPoint, missingIdentity } from "../system/connect.mjs";
import { ownCommand } from "../system/words.mjs";

const gleichePfade = (a, b, plattform) => {
  const norm = (wert) => { const text = path.normalize(String(wert)); return plattform === "win32" ? text.toLowerCase() : text; };
  return norm(a) === norm(b);
};

const wertVon = (umgebung, name, plattform) => {
  const schluessel = Object.keys(umgebung ?? {}).find((eintrag) => eintrag === name || (plattform === "win32" && eintrag.toUpperCase() === name.toUpperCase()));
  return schluessel === undefined ? undefined : umgebung[schluessel];
};

function leseJsonLose(datei) {
  try { return JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, "")); } catch { return null; }
}

/** Die Namen der lokalen MCP-Server, die die Claude-CLI für genau diesen Ordner führt (~/.claude.json, bei gesetztem CLAUDE_CONFIG_DIR auch dort). Nur Namen. */
export function lokaleServer(wurzel, { env = process.env, plattform = process.platform, heimat } = {}) {
  const gleichOrdner = (a, b) => (plattform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
  // accounts-erlaubt: lesen: liest aus ~/.claude.json die Namen der lokalen MCP-Server dieses Ordners (und ob ihr Aufruf den Google-Connector nennt), damit `harness konto check` einen Eintrag meldet, der am Zugang im Harness vorbeigeht; nennt nie Befehl, Argumente oder Werte und schreibt dort nie
  const dateien = [path.join(heimat ?? os.homedir(), ".claude.json")];
  if (typeof env.CLAUDE_CONFIG_DIR === "string" && env.CLAUDE_CONFIG_DIR.trim() !== "") dateien.push(path.join(env.CLAUDE_CONFIG_DIR, ".claude.json"));
  const nenntConnector = (eintrag) => [eintrag?.command, ...(Array.isArray(eintrag?.args) ? eintrag.args : [])].flatMap((teil) => (typeof teil === "string" ? teil.split(/\s+/u) : [])).some((wort) => /(^|[\\/])workspace-mcp($|==|@|\.exe$)/u.test(wort));
  const server = new Map(); // Bereich und Name → { name, connector, bereich: "local" | "user" }
  const merke = (bereich, mcpServers) => {
    if (!istObjekt(mcpServers)) return;
    for (const [name, wert] of Object.entries(mcpServers)) server.set(`${bereich}\n${name}`, { name, bereich, connector: server.get(`${bereich}\n${name}`)?.connector === true || nenntConnector(wert) });
  };
  for (const datei of dateien) {
    const inhalt = leseJsonLose(datei);
    merke("user", inhalt?.mcpServers);
    if (!istObjekt(inhalt?.projects)) continue;
    for (const [ordner, eintrag] of Object.entries(inhalt.projects)) if (gleichOrdner(ordner, wurzel)) merke("local", eintrag?.mcpServers);
  }
  return [...server.values()];
}

/**
 * Prüft die Installation. `optionen`: { konto, strikt, env (Umgebung dieses Prozesses, Vorgabe process.env), plattform, heimat (Benutzerordner für die globalen Orte, Vorgabe os.homedir()),
 * baseline (true: die Baseline der globalen Anmeldeorte neu setzen; sonst ändert die Prüfung nichts) }.
 * Rückgabe { ok (kein Fehler), konto, modus, befunde: [{ stufe, code, text }] }.
 */
export function pruefen(wurzel, optionen = {}) {
  const { env = process.env, plattform = process.platform, heimat } = optionen;
  const befunde = [];
  const melde = (stufe, code, text) => befunde.push({ stufe, code, text });
  let register;
  let einstellungen;
  let kontenRegister;
  let slug; let konten;
  try {
    register = liesRegister({ wurzel });
    einstellungen = kontenEinstellungen(wurzel);
    kontenRegister = liesKontenRegister(kontenWurzel(wurzel, einstellungen));
    konten = accountsOf(wurzel);
    // Ohne Angabe das Konto, das `bind` zuletzt gebunden hat; ist noch keins gebunden, das, mit dem Sitzungen arbeiten sollen.
    slug = kontoSlug(optionen.konto ?? kontenRegister.bindung?.konto ?? konten.haupt ?? standardKonto(wurzel, { kontenRegister, einstellungen, register }).slug);
  } catch (fehler) {
    if (!(fehler instanceof KontenFehler)) throw fehler;
    for (const problem of fehler.probleme) melde("fehler", fehler.code, problem);
    return { ok: false, konto: null, modus: null, befunde };
  }
  const modus = optionen.strikt ? "strikt" : (kontenRegister.modus ?? einstellungen.modus);
  const wurzelAbs = path.resolve(wurzel);
  const kontenDir = kontenWurzel(wurzel, einstellungen);
  const runtimeDir = runtimeOrdner(wurzel, einstellungen);

  // Orte und Git
  for (const [name, ordner] of [["Konten-Ordner", kontenDir], ["Laufzeit-Ordner", runtimeDir]]) {
    if (!liegtInnerhalb(ordner, wurzelAbs, plattform)) melde("fehler", "AUSSERHALB", `${name} ${ordner} liegt außerhalb des Harness-Ordners ${wurzelAbs}; Anmeldungen und Laufzeitdaten gehören hinein (Einstellung konten.ordner)`);
  }
  for (const ort of schutzOrte(wurzel, einstellungen)) {
    const pfad = path.join(wurzelAbs, ...ort.replace(/\/$/u, "").split("/"));
    const pflicht = [kontenDir, runtimeDir].some((ordner) => gleichePfade(ordner, pfad, plattform));
    if (!pflicht && !fs.existsSync(pfad)) continue;
    const fuehler = ort.endsWith("/") ? path.join(pfad, ".rootwork-ausnahme") : pfad;
    if (!istIgnoriert(wurzel, fuehler)) melde("fehler", "NICHT_IGNORIERT", `${ort} wird von Git nicht ausgenommen: dort liegen Konten, Schlüssel oder Laufzeitdaten, die nie in ein Commit gehören; harness konto bind trägt die Zeile in .git/info/exclude ein`);
  }
  let echt = wurzelAbs;
  try { echt = fs.realpathSync.native(wurzelAbs); } catch { /* bleibt */ }
  if (/(?:^|[\\/])OneDrive(?:[ -][^\\/]*)?(?:[\\/]|$)/iu.test(echt)) melde("warnung", "ONEDRIVE", `der Harness-Ordner liegt unter OneDrive (${echt}); Tokens im Klartext würden synchronisiert`);

  // Konto: gh-Ordner, Belege, erwartete Namen
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister });
  const kontoEintrag = kontenRegister.konten?.[slug] ?? {};
  const ghDir = cliOrdner(kontoDir, register.clis.gh);
  if (fs.existsSync(path.join(ghDir, "hosts.yml")) && !fs.existsSync(path.join(ghDir, "config.yml"))) {
    melde("fehler", "GH_KONFIG", `${ghDir} hat hosts.yml, aber keine config.yml: gh zöge die Tokens in den Windows-Tresor um und überschriebe dort einen Eintrag; harness konto bind oder harness konto run legt config.yml mit version: "1" an`);
  }
  // Git gehört zum GitHub-Konto: Ohne Name und E-Mail nähme es die Einstellung des Rechners. Ohne genanntes Konto zählt jedes, das bei GitHub angemeldet ist.
  const mitGithub = konten.konten.filter((konto) => konto.github && (!optionen.konto || konto.slug === slug));
  for (const konto of mitGithub) {
    if (belegPruefen("git", cliOrdner(konten.folder(konto.slug), register.clis.git), { register }).angemeldet === true) continue;
    const punkt = gitPoint(wurzelAbs, konto, missingIdentity(konto.git) || "Name und E-Mail", konto.slug === konten.haupt);
    melde("fehler", "GIT_ANGABEN", `${punkt.satz} ${missingIdentity(konto.git) ? punkt.tun : ownCommand(wurzelAbs, ["rechner", "anschliessen"])}`);
  }
  for (const id of benutzteClis(kontoEintrag)) {
    if (id === "git" && mitGithub.some((konto) => konto.slug === slug)) continue;
    const cli = register.clis[id];
    if (!cli) { melde("fehler", "CLI_UNBEKANNT", `konten.${slug}.benutzt nennt ${id}, das steht nicht im Register`); continue; }
    const beleg = id === "git" && istObjekt(kontoEintrag.git) && kontoEintrag.git.name && kontoEintrag.git.email
      ? { angemeldet: true }
      : belegPruefen(cli.belegVon ?? id, cliOrdner(kontoDir, cli.belegVon ? register.clis[cli.belegVon] : cli), { register });
    if (beleg.angemeldet === false) melde(modus === "strikt" ? "fehler" : "hinweis", "BELEG_FEHLT", `Konto ${slug}: ${cli.titel} hat keine Anmeldung im Konten-Ordner (${beleg.grund}); harness konto login ${id} --konto ${slug} zeigt den Weg`);
  }
  if (!konten.haupt && !optionen.konto) { const punkt = loginPoint(wurzelAbs, konten.konten); melde("fehler", "NIEMAND_ANGEMELDET", `${punkt.satz} ${punkt.tun}`); }
  const settings = readSettings(wurzel);
  const profil = settings.profile.find((eintrag) => eintrag.id === settings.harness.profil);
  const offen = missingLogins(wurzelAbs, konten, profil, optionen.konto ? slug : null);
  for (const punkt of offen) melde("fehler", "PROFIL_ANMELDUNG", `${punkt.satz} ${punkt.tun}`);
  // Rechtzeitig vor dem Ablauf warnen (Einstellung anmeldungWarnTage), mit denselben Regeln wie Fenster und Sitzungsstart.
  for (const [id, cli] of Object.entries(register.clis)) {
    const ablauf = baldigerAblauf(id, cliOrdner(kontoDir, cli), { register, einstellungen, kontoEintrag, jetzt: optionen.jetzt });
    if (!ablauf) continue;
    const dienst = register.dienste.find((eintrag) => eintrag.clis.includes(id));
    // Steht schon als Fehler da.
    if (ablauf.tage < 0 && profil?.dienste?.[dienst?.id]?.konto === slug && offen.some((punkt) => punkt.id === `profil-${dienst.id}`)) continue;
    const name = dienst?.name ?? cli.titel;
    if (ablauf.jahr) melde("warnung", "CLAUDE_JAHRESZUGANG", `Konto ${slug}: der Jahres-Zugang von ${name} ${ablaufSatz(ablauf.tage)}; neu anlegen am eigenen Terminal: ${forTerminal(`harness konto login claude --konto ${slug} --jahr`)}`);
    else melde("warnung", "ABLAUF", `Konto ${slug}: die Anmeldung bei ${name} ${ablaufSatz(ablauf.tage)}; neu anmelden: harness konto login ${id} --konto ${slug}`);
  }
  for (const [id, erwartet] of Object.entries(kontoEintrag.erwartet ?? {})) {
    if (id !== "gh") continue;
    const ist = ghBenutzerLesen(ghDir);
    if (ist && ist.toLowerCase() !== String(erwartet).toLowerCase()) melde("fehler", "KONTO_ABWEICHUNG", `Konto ${slug}: in ${ghDir} ist ${ist} angemeldet, accounts.json erwartet ${erwartet}`);
  }

  // env-Block und Prozessumgebung
  const bindungsOptionen = { modus, register, einstellungen, kontenRegister, env };
  const erwartet = kontoUmgebung(wurzel, slug, { ...bindungsOptionen, fuer: "settings" });
  const datei = path.join(wurzelAbs, ".claude", "settings.local.json");
  const lokal = leseJsonLose(datei);
  const block = istObjekt(lokal?.env) ? lokal.env : {};
  // Ein anderes als das gebundene Konto steht mit Absicht nicht im env-Block.
  const fehlend = Object.keys(erwartet).filter((name) => wertVon(block, name, plattform) === undefined);
  if (fehlend.length) melde([undefined, null, slug].includes(kontenRegister.bindung?.konto) ? "fehler" : "warnung", "NICHT_GEBUNDEN", `Die Anmeldungen im Konto ${slug} sind da, aber nicht angeschlossen (in .claude/settings.local.json fehlt ${fehlend.join(", ")}): ${ownCommand(wurzelAbs, ["konto", "bind", "--konto", slug])}`);
  for (const [name, soll] of Object.entries(erwartet)) {
    const ist = wertVon(block, name, plattform);
    if (ist !== undefined && !gleichePfade(ist, soll, plattform)) melde("fehler", "ABWEICHUNG", `${name} im env-Block nennt ${ist}, die Bindung von Konto ${slug} erwartet ${soll}`);
    const prozess = wertVon(env, name, plattform);
    // Ein anderes Konto desselben Harness in der Umgebung ist gewollt (ein Zugangs-Profil), keine Überdeckung.
    if (prozess !== undefined && !gleichePfade(prozess, soll, plattform) && !liegtInnerhalb(prozess, kontenDir, plattform)) melde("warnung", "UEBERDECKT", `${name} ist in der Umgebung dieses Prozesses anders gesetzt als der env-Block (${prozess}); Benutzervariablen und die Startumgebung der App schlagen den env-Block (Grenze G3)`);
  }
  const verdaechtig = new Set();
  for (const [id, cli] of Object.entries(register.clis)) {
    if (einstellungen.bind[id] === false) continue;
    if (!cli.standardAn && einstellungen.bind[id] !== true && !(kontoEintrag.benutzt ?? []).includes(id)) continue;
    for (const name of cli.entfernen ?? []) if (!einstellungen.behalte.includes(name)) verdaechtig.add(name);
  }
  for (const name of [...verdaechtig].sort()) {
    if (wertVon(env, name, plattform) !== undefined) melde("warnung", "FREMDVARIABLE", `${name} ist gesetzt und überdeckt die Anmeldung im Konten-Ordner (nur der Name wird gezeigt); in Kindprozessen des Harness wird sie entfernt, in Terminals nicht`);
  }
  for (const name of kontenRegister.bindung?.variablen ?? []) {
    if (!Object.hasOwn(erwartet, name) && wertVon(block, name, plattform) !== undefined) melde("warnung", "NICHT_GEBUNDEN", `${name} steht im env-Block, gehört aber nicht mehr zur Bindung von Konto ${slug} (harness konto bind entfernt es)`);
  }

  // .mcp.json
  const mcp = leseJsonLose(path.join(wurzelAbs, ".mcp.json"));
  const server = istObjekt(mcp?.mcpServers) ? mcp.mcpServers : {};
  const erwarteteServer = new Set();
  for (const name of Object.keys(kontenRegister.konten ?? {})) {
    for (const eintrag of mcpEintraege(wurzel, name, { register, einstellungen, kontenRegister, env })) {
      erwarteteServer.add(eintrag.name);
      const ist = server[eintrag.name];
      if (!ist) { melde("warnung", "MCP_FEHLT", `.mcp.json hat keinen Eintrag ${eintrag.name} (harness konto bind --konto ${name} --mcp)`); continue; }
      const abweichend = Object.entries(eintrag.eintrag.env).filter(([variable, soll]) => !(Object.hasOwn(ist.env ?? {}, variable) && (ist.env[variable] === soll || gleichePfade(ist.env[variable], soll, plattform)))).map(([variable]) => variable);
      if (JSON.stringify(ist.args ?? []) !== JSON.stringify(eintrag.eintrag.args)) abweichend.push("Version und Argumente");
      if (abweichend.length) melde("warnung", "MCP_ABWEICHUNG", `.mcp.json: Eintrag ${eintrag.name} nennt andere Werte für ${abweichend.join(", ")} (harness konto bind --konto ${name} --mcp)`);
    }
  }
  // Ein lokaler Eintrag der Claude-CLI für diesen Ordner gewinnt vor .mcp.json (Rangfolge nach der Claude-Dokumentation: lokal, Projekt, Benutzer; gleich heißt gleicher Name).
  // Ein lokaler Google-Server unter anderem Namen oder ein benutzerweiter Google-Server überdeckt nichts, läuft aber am Zugang im Harness vorbei. Erkannt wird er am Namen oder
  // daran, dass sein Aufruf den Connector nennt (nicht erkannt: ein Start aus einem geklonten Repo unter fremdem Namen). Ausgegeben werden nur Namen; geändert wird die Datei nie
  // (die Einstellungen des Owners bleiben ihm).
  const googleNamen = Object.values(register.clis).filter((cli) => cli.ziel === "mcp" && cli.google).map((cli) => cli.mcp.name);
  for (const { name, connector, bereich } of lokaleServer(wurzelAbs, { env, plattform, heimat })) {
    const weg = `Entfernen entscheidet der Owner (im Harness-Ordner: claude mcp remove ${name} --scope ${bereich}); der Harness ändert die Datei nicht`;
    if (bereich === "local" && erwarteteServer.has(name)) melde("warnung", "MCP_UEBERDECKT", `für diesen Ordner führt die Claude-CLI (.claude.json) einen lokalen Server ${name}: er gewinnt vor .mcp.json, die Sitzung nimmt dann nicht den Zugang im Harness. ${weg}`);
    else if (connector || googleNamen.some((basis) => name === basis || name.startsWith(`${basis}-`))) melde("warnung", "MCP_AUSSERHALB", `die Claude-CLI führt (.claude.json) ${bereich === "user" ? "für jeden Ordner" : "für diesen Ordner"} einen Google-Server ${name} außerhalb des Harness: er benutzt nicht die Zugänge im Harness-Ordner. ${weg}`);
  }

  // Reicht eine Google-Anmeldung im Konten-Ordner dem Connector nicht (Rechte, Schlüssel zum Erneuern), fragt er selbst nach einer neuen. Gemeldet werden nur Adresse und Namen der Rechte.
  // Abstellbar mit konten.anmeldepruefung "aus", zum Beispiel wenn eine Anmeldung bewusst weniger Rechte hat.
  for (const name of einstellungen.anmeldepruefung === "aus" ? [] : Object.keys(kontenRegister.konten ?? {})) {
    for (const cli of Object.values(register.clis)) {
      if (!cli.google) continue;
      const ordner = cliOrdner(kontenOrdner(wurzel, name, { einstellungen, register: kontenRegister }), cli);
      let dateien = [];
      try { dateien = fs.readdirSync(ordner).filter((datei) => /^[^@\\/]+@[^@\\/]+\.json$/u.test(datei)).sort(); } catch { dateien = []; }
      for (const datei of dateien) {
        const mangel = anmeldungMangel(path.join(ordner, datei), cli.google);
        // Ein Name mit „_“ kann die ältere Form des Connectors sein, die ein anderes Zeichen ersetzt: dann ist die Adresse aus dem Namen nicht sicher.
        const adresse = googleAdresseAus(datei);
        if (mangel) melde("warnung", "GOOGLE_ANMELDUNG", `Konto ${name}, ${mangel}. Neu anmelden: harness konto login google --konto ${name} --google-adresse ${adresse.includes("_") ? "<Adresse dieses Kontos> (im Dateinamen kann „_“ für ein anderes Zeichen stehen)" : adresse}`);
      }
    }
  }

  // Globale Anmeldungen: jede Änderung seit der Baseline (nur Name, Größe, Zeit; nie ein Inhalt)
  const globalGemessen = globaleAnmeldungenMessen({ register, env, plattform, ...(heimat ? { heimat } : {}) });
  const baselineOrt = baselineDatei(wurzel, einstellungen);
  if (optionen.baseline) {
    baselineSchreiben(baselineOrt, globalGemessen);
    melde("hinweis", "GLOBAL_BASELINE", `die Baseline der globalen Anmeldeorte ist neu gesetzt (${Object.keys(globalGemessen).length} vorhanden: ${Object.keys(globalGemessen).join(", ") || "keiner"}); Änderungen daran meldet check ab jetzt`);
  } else {
    const baseline = baselineLesen(baselineOrt);
    if (!baseline) melde("hinweis", "GLOBAL_BASELINE", "es gibt noch keine Baseline der globalen Anmeldeorte (zum Beispiel der auth.json der globalen Vercel-CLI); harness konto bind legt sie an, harness konto check --baseline setzt sie neu");
    else {
      const text = { geaendert: "hat sich geändert", neu: "ist neu hinzugekommen", weg: "ist verschwunden" };
      for (const aenderung of globaleAenderungen(baseline, globalGemessen)) {
        const zeit = aenderung.jetzt ? `, jetzt geändert ${aenderung.jetzt.geaendert.slice(0, 16).replace("T", " ")}` : "";
        melde("warnung", "GLOBAL_GEAENDERT", `die globale Anmeldung ${aenderung.id} (${aenderung.pfad}) ${text[aenderung.art]} seit der Baseline vom ${String(baseline.gesetztAm).slice(0, 16).replace("T", " ")}${zeit}: ein Werkzeug hat sich außerhalb des Harness-Ordners angemeldet (vercel ohne --global-config, gh ohne GH_CONFIG_DIR); mit harness konto run im Konto anmelden (nur Namen, Größe und Zeit gemessen, nie ein Inhalt)`);
      }
    }
  }
  return { ok: !befunde.some((befund) => befund.stufe === "fehler"), konto: slug, modus, befunde };
}
