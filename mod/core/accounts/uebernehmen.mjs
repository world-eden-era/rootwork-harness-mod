// `harness konto uebernehmen`: vorhandene Anmeldungen früherer Orte DIESES Rechners in den Konten-Ordner kopieren, damit sich niemand neu anmelden muss.
// Kopiert werden nur die Dateien, die eine Anmeldung tragen (gh: hosts.yml und config.yml; claude: .credentials.json und .claude.json; vercel: auth.json und
// config.json; supabase: die Tokendatei). Bei vercel und supabase ist nicht ablesbar, wessen Anmeldung es ist: die Quelle wird nur mit --von genannt.
// Nie wird eine Quelle geändert, eine Zieldatei überschrieben oder ein Inhalt gezeigt. Der Windows-Tresor wird nie geschrieben und nur mit --aus-tresor
// gelesen, und dann nur der eine Eintrag, den das Register freigibt. Liegt das Token einer gh-Anmeldung nur im Tresor, gibt es nichts zu kopieren.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ortAufloesen } from "./audit.mjs";
import { KontenFehler, istText, kontenEinstellungen, kontoEintragSichern, kontoSlug, liesKontenRegister } from "./einstellungen.mjs";
import { belegPruefen, ghBenutzerLesen, ghOrdnerSichern, hostsYmlAuswerten, standardKonto, tokenAusDatei } from "./env.mjs";
import { anmeldungMangel, gehoertZurAdresse, googleAdresseAus, googleTokenStelle } from "./google-anmeldung.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel, liegtInnerhalb } from "./paths.mjs";
import { cliEintrag, liesRegister } from "./register.mjs";
import { tresorLesen, tresorZiele } from "./tresor.mjs";

export { tresorZiele };

/**
 * Die CLIs, deren Anmeldung übernommen werden kann, mit den Orten, an denen frühere Fassungen sie abgelegt haben, und den Dateien, die eine Anmeldung tragen. `*` steht für
 * beliebige Zeichen innerhalb genau eines Ordnernamens (`vercel-*` trifft `vercel-firma`).
 * `nurAusdruecklich`: An der Anmeldung ist nicht ablesbar, wessen sie ist (kein Anmeldename wie bei gh). Die Quelle wird darum nie gewählt, auch nicht als einzige; sie wird
 * mit `--von` genannt (oder kommt mit `--aus-tresor` aus dem freigegebenen Eintrag), und der Bericht nennt die Orte, die in Frage kommen.
 * `belegPflicht`: Die Quelle muss den Beleg des Registers erfüllen, sonst wird nichts kopiert.
 * `token` (nur bei einem CLI mit Tokendatei im Register): `nackt` ist eine Datei, in der das Token allein steht, `form` das Muster eines gültigen Tokens; das Ziel ist dann immer die
 * Tokendatei des Registers (eine Zeile `NAME=Wert`), und geschrieben wird nur ein Wert in dieser Form.
 */
export const UEBERNAHME = Object.freeze({
  gh: Object.freeze({
    orte: Object.freeze([
      "%LOCALAPPDATA%/RootworkHarness/firms/*/gh", "%LOCALAPPDATA%/RootworkHarness/agentenkonto/gh", "%LOCALAPPDATA%/RootworkHarness/probe/*/gh",
      "~/.gh-firma", "%USERPROFILE%/RootworkKI/agent/gh", "%LOCALAPPDATA%/Rootwork/agent/gh", "%LOCALAPPDATA%/Rootwork/agent-firma/gh", "%APPDATA%/GitHub CLI", "~/.config/gh",
    ]),
    dateien: Object.freeze(["hosts.yml", "config.yml"]),
  }),
  claude: Object.freeze({
    orte: Object.freeze([
      "%LOCALAPPDATA%/RootworkHarness/firms/*/claude", "%LOCALAPPDATA%/RootworkHarness/agentenkonto/claude", "%LOCALAPPDATA%/RootworkHarness/probe/*/claude",
      "~/.claude-runner", "%USERPROFILE%/RootworkKI/agent/claude", "%LOCALAPPDATA%/Rootwork/agent/claude", "%LOCALAPPDATA%/Rootwork/agent-firma/claude",
    ]),
    dateien: Object.freeze([".credentials.json", ".claude.json"]),
  }),
  // Der Google-Connector: je Google-Konto eine Datei <Adresse>.json. Welche Adresse in welches Konto des Harness gehört, steht nicht an der Datei: kopiert wird nur, was
  // genannt ist (--google-adresse, mehrfach, oder konten.<K>.erwartet.workspace-mcp). Die Projektdatei client.json entsteht aus client_id und client_secret der übernommenen
  // Anmeldung; ein zweites Google-Projekt wird nie dazugemischt.
  "workspace-mcp": Object.freeze({
    orte: Object.freeze(["~/.google_workspace_mcp/credentials", "~/.google_workspace_mcp", "~/.google_workspace_mcp_wee/credentials", "~/.google_workspace_mcp_wee"]),
    dateien: Object.freeze(["*@*.json"]),
    adressen: true,
  }),
  vercel: Object.freeze({
    orte: Object.freeze(["~/.vercel-*", "%LOCALAPPDATA%/RootworkHarness/vercel-*", "%APPDATA%/xdg.data/com.vercel.cli"]),
    dateien: Object.freeze(["auth.json", "config.json"]),
    nurAusdruecklich: true,
    belegPflicht: true,
    // Die Anmeldung der Vercel-CLI ist eine Sitzung mit Zugriffs- und Erneuerungstoken; schlägt das Erneuern fehl, leert die CLI die gespeicherte Anmeldung . Die Quelle bleibt unberührt, darf danach aber nicht mehr benutzt werden.
    hinweis: "eine Anmeldung der Vercel-CLI erneuert sich laufend und gehört an genau einen Ort: ab jetzt nur noch dieses Konto benutzen. Wird die Quelle weiter benutzt, verliert beim nächsten Erneuern einer der beiden Orte die Anmeldung",
  }),
  supabase: Object.freeze({
    orte: Object.freeze(["~/.supabase"]),
    dateien: Object.freeze(["token.env", "access-token"]),
    nurAusdruecklich: true,
    token: Object.freeze({ nackt: "access-token", form: "^sbp_(?:oauth_|v0_)?[a-f0-9]{40}$" }),
  }),
});

/** Ohne `clis` wird jedes CLI mit einer Übernahme betrachtet: es gibt keine neue Anmeldung, wo es eine alte schon gibt. Ein CLI mit `nurAusdruecklich` wird dabei nur gemeldet. */
export const STANDARD_CLIS = Object.freeze(Object.keys(UEBERNAHME));

const istOrdner = (pfad) => { try { return fs.statSync(pfad).isDirectory(); } catch { return false; } };
const istDatei = (pfad) => { try { return fs.statSync(pfad).isFile(); } catch { return false; } };

// Ein Ortsmuster mit `*` (genau ein Ordnername) zu allen vorhandenen Ordnern.
function ortAusbreiten(muster) {
  const teile = muster.split(path.sep);
  let stand = [teile[0] === "" ? path.sep : teile[0]];
  for (const teil of teile.slice(1)) {
    const naechste = [];
    for (const basis of stand) {
      if (teil.includes("*")) {
        const ausdruck = new RegExp(`^${teil.replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replaceAll("*", ".*")}$`, "iu");
        let namen = [];
        try { namen = fs.readdirSync(basis, { withFileTypes: true }).filter((eintrag) => eintrag.isDirectory() && ausdruck.test(eintrag.name)).map((eintrag) => eintrag.name); } catch { namen = []; }
        for (const name of namen) naechste.push(path.join(basis, name));
      } else naechste.push(path.join(basis, teil));
    }
    stand = naechste;
  }
  return stand.filter(istOrdner);
}

const ADRESSDATEI = /^[^@\\/]+@[^@\\/]+\.json$/u;

function dateienMessen(ordner, dateien) {
  const gefunden = [];
  for (const eintrag of dateien) {
    if (eintrag === "*@*.json") {
      let namen = [];
      try { namen = fs.readdirSync(ordner, { withFileTypes: true }).filter((datei) => datei.isFile() && ADRESSDATEI.test(datei.name)).map((datei) => datei.name); } catch { namen = []; }
      gefunden.push(...namen.sort());
    } else if (eintrag.endsWith("/")) {
      const unter = path.join(ordner, eintrag.slice(0, -1));
      if (!istOrdner(unter)) continue;
      let namen = [];
      try { namen = fs.readdirSync(unter, { withFileTypes: true }).filter((datei) => datei.isFile()).map((datei) => datei.name); } catch { namen = []; }
      for (const name of namen) gefunden.push(`${eintrag}${name}`);
    } else if (istDatei(path.join(ordner, eintrag))) gefunden.push(eintrag);
  }
  return gefunden;
}

// Das Token aus einer Datei, in der es allein steht: nur in der Form eines gültigen Tokens, sonst null. Der Wert geht nie in einen Bericht.
function nacktesToken(ordner, token) {
  const datei = path.join(ordner, token.nackt);
  let text;
  try {
    if (!istDatei(datei) || fs.statSync(datei).size > 4096) return null;
    text = fs.readFileSync(datei, "utf8");
  } catch { return null; }
  const wert = text.replace(/^﻿/u, "").trim();
  return new RegExp(token.form, "u").test(wert) ? wert : null;
}

// Das Token einer Quelle: zuerst aus der Tokendatei des Registers (Zeile `NAME=Wert`), sonst aus der Datei, in der es allein steht. Nur in der Form eines gültigen Tokens, sonst null.
function tokenDerQuelle(ordner, cli, token) {
  const ausZeile = tokenAusDatei(path.join(ordner, cli.tokendatei.datei), cli.tokendatei.variable);
  if (typeof ausZeile === "string" && new RegExp(token.form, "u").test(ausZeile)) return ausZeile;
  return nacktesToken(ordner, token);
}

/**
 * Die Kandidaten für ein CLI: { cli, ordner, dateien: [Namen], benutzer (gh: Anmeldename), angemeldet (gh: Token in der Host-Zeile; sonst Beleg des Registers), geaendert }.
 * Nur Ordner mit mindestens einer Anmeldedatei. Nie ein Inhalt.
 */
export function kandidaten(cliId, { env = process.env, heimat = os.homedir(), plattform = process.platform, register = liesRegister() } = {}) {
  const art = UEBERNAHME[cliId];
  if (!art) throw new KontenFehler([`für ${cliId} gibt es keine Übernahme (möglich: ${Object.keys(UEBERNAHME).join(", ")})`], "AUFRUF");
  const liste = [];
  const gesehen = new Set();
  for (const roh of art.orte) {
    const ort = ortAufloesen(roh, { env, heimat, plattform });
    if (ort === null) continue;
    for (const ordner of ortAusbreiten(ort)) {
      const schluessel = plattform === "win32" ? ordner.toLowerCase() : ordner;
      if (gesehen.has(schluessel)) continue;
      gesehen.add(schluessel);
      const dateien = dateienMessen(ordner, art.dateien);
      if (!dateien.length) continue;
      const eintrag = { cli: cliId, ordner, dateien, benutzer: null, angemeldet: null, geaendert: null };
      try { eintrag.geaendert = Math.max(...dateien.map((name) => fs.statSync(path.join(ordner, name)).mtimeMs)); } catch { /* verschwunden */ }
      if (cliId === "gh") {
        const hosts = istDatei(path.join(ordner, "hosts.yml")) ? hostsYmlAuswerten(fs.readFileSync(path.join(ordner, "hosts.yml"), "utf8")) : { token: false };
        eintrag.benutzer = ghBenutzerLesen(ordner);
        eintrag.angemeldet = hosts.token === true;
      } else {
        try { eintrag.angemeldet = art.token ? tokenDerQuelle(ordner, cliEintrag(register, cliId), art.token) !== null : belegPruefen(cliId, ordner, { register }).angemeldet === true; } catch { eintrag.angemeldet = null; }
      }
      liste.push(eintrag);
    }
  }
  return liste;
}

const neuester = (liste) => [...liste].sort((a, b) => (b.geaendert ?? 0) - (a.geaendert ?? 0))[0];
const gleich = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

// Wählt für ein CLI die Quelle: { quelle, grund } oder { quelle: null, grund, kandidaten }.
function quelleWaehlen(cliId, konto, kontenEintrag, liste, { von, gewaehltGh }) {
  if (von?.[cliId]) {
    const ordner = path.resolve(von[cliId]);
    if (!istOrdner(ordner)) return { quelle: null, grund: `${ordner} ist kein Ordner` };
    const dateien = dateienMessen(ordner, UEBERNAHME[cliId].dateien);
    if (!dateien.length) return { quelle: null, grund: `in ${ordner} liegt keine Anmeldedatei (${UEBERNAHME[cliId].dateien.join(", ")})` };
    return { quelle: { cli: cliId, ordner, dateien, benutzer: cliId === "gh" ? ghBenutzerLesen(ordner) : null, angemeldet: null }, grund: "ausdrücklich genannt (--von)" };
  }
  if (cliId === "gh") {
    const erwartet = kontenEintrag?.erwartet?.gh;
    if (istText(erwartet)) {
      const treffer = liste.filter((eintrag) => gleich(eintrag.benutzer, erwartet));
      if (treffer.length === 1) return { quelle: treffer[0], grund: `Anmeldename ${erwartet} (erwartet.gh des Kontos)` };
      if (treffer.length > 1) return { quelle: neuester(treffer), grund: `Anmeldename ${erwartet} (erwartet.gh des Kontos); ${treffer.length} Ordner tragen ihn, der zuletzt geänderte gilt (Die anderen bleiben unberührt)` };
      return { quelle: null, grund: `kein früherer Ordner mit dem Anmeldenamen ${erwartet} (erwartet.gh von Konto ${konto})`, kandidaten: liste };
    }
  }
  if (cliId === "claude" && gewaehltGh) {
    const nachbar = path.join(path.dirname(gewaehltGh.ordner), "claude");
    const treffer = liste.find((eintrag) => (process.platform === "win32" ? eintrag.ordner.toLowerCase() === nachbar.toLowerCase() : eintrag.ordner === nachbar));
    if (treffer) return { quelle: treffer, grund: "liegt neben dem übernommenen gh-Ordner" };
  }
  const mitAnmeldung = liste.filter((eintrag) => eintrag.angemeldet === true);
  if (UEBERNAHME[cliId].nurAusdruecklich) {
    if (!mitAnmeldung.length) return { quelle: null, grund: "kein früherer Ort mit einer Anmeldung gefunden", kandidaten: [] };
    return {
      quelle: null, kandidaten: mitAnmeldung,
      grund: `${mitAnmeldung.length === 1 ? "ein früherer Ort trägt" : `${mitAnmeldung.length} frühere Orte tragen`} eine Anmeldung; wessen sie ist, lässt sich an der Datei nicht ablesen, darum wird nie gewählt: den richtigen mit --von ${cliId}=<Ordner> nennen`,
    };
  }
  if (mitAnmeldung.length === 1) return { quelle: mitAnmeldung[0], grund: "der einzige frühere Ordner mit Anmeldung" };
  if (cliId === "gh" && mitAnmeldung.length > 1 && mitAnmeldung.every((eintrag) => istText(eintrag.benutzer) && gleich(eintrag.benutzer, mitAnmeldung[0].benutzer))) {
    return { quelle: neuester(mitAnmeldung), grund: `${mitAnmeldung.length} Ordner mit demselben Anmeldenamen ${mitAnmeldung[0].benutzer}; der zuletzt geänderte gilt (die anderen bleiben unberührt)` };
  }
  if (!liste.length) return { quelle: null, grund: "kein früherer Ort mit einer Anmeldung gefunden", kandidaten: [] };
  return { quelle: null, grund: `${mitAnmeldung.length || liste.length} frühere Orte kommen in Frage; einen mit --von ${cliId}=<Ordner> nennen${cliId === "gh" ? " oder den erwarteten Anmeldenamen festlegen (harness konto anlegen <Konto> --erwartet gh=<Name>)" : ""}`, kandidaten: mitAnmeldung.length ? mitAnmeldung : liste };
}

// Außerhalb von Windows bekommen neue Ordner und neue Dateien Rechte nur für den eigenen Benutzer; unter Windows gilt die Zugriffsliste des Ordners.
const ordnerRechte = (plattform) => (plattform === "win32" ? {} : { mode: 0o700 });

function kopieren(quelleOrdner, zielOrdner, dateien, { dryRun, plattform = process.platform }) {
  const ergebnis = { kopiert: [], vorhanden: [], fehler: [] };
  for (const name of dateien) {
    const von = path.join(quelleOrdner, name);
    const nach = path.join(zielOrdner, name);
    if (fs.existsSync(nach)) { ergebnis.vorhanden.push(name); continue; }
    if (dryRun) { ergebnis.kopiert.push(name); continue; }
    try {
      fs.mkdirSync(path.dirname(nach), { recursive: true, ...ordnerRechte(plattform) });
      fs.copyFileSync(von, nach, fs.constants.COPYFILE_EXCL);
      if (plattform !== "win32") fs.chmodSync(nach, 0o600); // nur die Kopie, nie die Quelle
      ergebnis.kopiert.push(name);
    } catch (fehler) { ergebnis.fehler.push(`${name}: ${fehler.code ?? fehler.message}`); }
  }
  return ergebnis;
}

export { kopieren as dateienKopieren };

// Legt das Token als Zeile der Tokendatei des Registers ab (`NAME=Wert`). Eine vorhandene Datei bleibt, wie sie ist.
function tokenSchreiben(ziel, cli, wert, { dryRun, plattform }) {
  const name = cli.tokendatei.datei;
  const nach = path.join(ziel, name);
  if (fs.existsSync(nach)) return { kopiert: [], vorhanden: [name], fehler: [] };
  if (dryRun) return { kopiert: [name], vorhanden: [], fehler: [] };
  try {
    fs.mkdirSync(ziel, { recursive: true, ...ordnerRechte(plattform) });
    fs.writeFileSync(nach, `${cli.tokendatei.variable}=${wert}\n`, { encoding: "utf8", flag: "wx", ...(plattform === "win32" ? {} : { mode: 0o600 }) });
    return { kopiert: [name], vorhanden: [], fehler: [] };
  } catch (fehler) { return { kopiert: [], vorhanden: [], fehler: [`${name}: ${fehler.code ?? fehler.message}`] }; }
}

// Nach dem Schritt: Trägt der Zielordner die Anmeldung wirklich? Sonst bleibt das CLI offen, mit Klartext. Eine vorhandene Datei wird dabei nie ersetzt.
function belegNachher(eintrag, cliId, ziel, { register, dryRun }) {
  if (dryRun || (eintrag.status !== "uebernommen" && eintrag.status !== "vorhanden")) return;
  const beleg = belegPruefen(cliId, ziel, { register, kopierbar: true });
  if (beleg.angemeldet === true) return;
  eintrag.status = "offen";
  eintrag.grund = `im Konten-Ordner liegt danach keine Anmeldung (${beleg.grund ?? "der Beleg fehlt"}). Vorhandene Dateien wurden nicht überschrieben; ob sie ersetzt werden, entscheidet der Owner`;
}

// Trägt das Ergebnis eines Kopier- oder Schreibschritts in den Berichtseintrag ein. Rückgabe false bei einem Fehler.
function ergebnisEintragen(eintrag, erg, dryRun) {
  eintrag.kopiert = erg.kopiert;
  eintrag.vorhanden = erg.vorhanden;
  if (erg.fehler.length) { eintrag.status = "fehler"; eintrag.grund = `nicht kopiert: ${erg.fehler.join("; ")}`; return false; }
  if (erg.kopiert.length) eintrag.status = dryRun ? "geplant" : "uebernommen";
  else { eintrag.status = "vorhanden"; eintrag.grund = "alle Dateien liegen im Konten-Ordner schon da (nichts überschrieben)"; }
  return true;
}

// Das Token eines CLI mit Tokendatei, das an keinem früheren Ort als Datei liegt: aus dem Windows-Tresor, nur mit `ausTresor` und nur aus einem Eintrag, den das Register freigibt.
// Der Wert geht vom Leser unmittelbar in die Tokendatei; im Berichtseintrag steht er nie. Geschrieben wird nur in einen Konten-Ordner innerhalb des Harness-Ordners.
function ausDemTresor(eintrag, cliId, cli, token, ziel, { wurzel, register, dryRun, ausTresor, tresorLeser, plattform, env }) {
  const ziele = tresorZiele(register, cliId);
  if (!ziele.length) return;
  if (plattform !== "win32") { eintrag.grund = "kein früherer Ort mit einer Anmeldung gefunden (ein Schlüsselbund wird nur unter Windows gelesen)"; return; }
  const datei = cli.tokendatei.datei;
  if (fs.existsSync(path.join(ziel, datei))) {
    // Die Datei erfüllt den Beleg nicht (sonst wäre dieser Weg nie erreicht): Sie bleibt, wie sie ist, und das Konto ist ohne Token.
    eintrag.vorhanden = [datei];
    eintrag.grund = `${datei} liegt im Konten-Ordner schon da, trägt aber kein Token (keine Zeile ${cli.tokendatei.variable}=Wert). Sie wird nie überschrieben, und der Windows-Tresor wurde nicht gelesen; ob sie ersetzt wird, entscheidet der Owner`;
    return;
  }
  if (!ausTresor) {
    eintrag.grund = `an keinem früheren Ort liegt das Token als Datei; die ${cli.titel} führt es im Windows-Tresor unter „${ziele[0]}“. Mit --aus-tresor liest dieser Befehl genau diesen Eintrag (nur lesen, der Wert wird nie gezeigt) und legt ihn als ${datei} im Konten-Ordner ab`;
    return;
  }
  if (!liegtInnerhalb(ziel, wurzel, plattform)) {
    eintrag.grund = `der Konten-Ordner ${ziel} liegt außerhalb des Harness-Ordners; ein Token aus dem Windows-Tresor wird nur in den Harness-Ordner geschrieben. Der Tresor wurde nicht gelesen`;
    return;
  }
  if (dryRun) {
    eintrag.status = "geplant";
    eintrag.quelle = { ordner: null, tresor: ziele[0], benutzer: null, dateien: [] };
    eintrag.kopiert = [datei];
    eintrag.grund = "der Eintrag wird erst beim echten Lauf gelesen; ob es ihn gibt, zeigt erst dieser Lauf";
    return;
  }
  const form = new RegExp(token.form, "u");
  const versucht = [];
  let grund = null;
  for (const name of ziele) {
    versucht.push(name);
    eintrag.tresor = { versucht: [...versucht] };
    const gelesen = tresorLeser(name, { plattform, env, register });
    if (!gelesen || gelesen.ok !== true) { grund = gelesen?.grund ?? `der Eintrag „${name}“ ließ sich nicht lesen`; continue; }
    if (!form.test(String(gelesen.wert ?? ""))) { grund = `der Eintrag „${name}“ trägt kein Token in der erwarteten Form`; continue; }
    eintrag.quelle = { ordner: null, tresor: name, benutzer: null, dateien: [] };
    if (ergebnisEintragen(eintrag, tokenSchreiben(ziel, cli, gelesen.wert, { dryRun, plattform }), dryRun) && eintrag.status === "uebernommen") {
      eintrag.grund = `nur dieser Eintrag wurde gelesen (lesend) und als ${datei} abgelegt`;
    }
    belegNachher(eintrag, cliId, ziel, { register, dryRun });
    return;
  }
  eintrag.grund = `${grund}; nichts geschrieben`;
}

// ---- Google-Connector: nur die genannten Adressen, ein Projekt je Konto-Ordner ------------------------------------------------------

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/auth";

// Die Projektangaben einer Anmeldedatei (client_id, client_secret, token_uri); null, wenn sie fehlen. Die Werte gehen nie in einen Bericht.
function projektAusAnmeldung(datei) {
  try {
    const wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, ""));
    if (!istText(wert?.client_id) || !istText(wert?.client_secret)) return null;
    return { clientId: wert.client_id, clientSecret: wert.client_secret, tokenUri: googleTokenStelle(wert.token_uri) };
  } catch { return null; }
}

// Die Projektkennung einer vorhandenen client.json (Desktop- oder Web-Form); null, wenn keine Datei da ist, undefined, wenn sie sich nicht lesen lässt.
function projektDerDatei(datei) {
  if (!fs.existsSync(datei)) return null;
  try {
    const wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, ""));
    const client = wert?.installed ?? wert?.web;
    return istText(client?.client_id) ? client.client_id : undefined;
  } catch { return undefined; }
}

function googleUebernehmen(eintrag, ziel, { liste, von, adressen, google, dryRun, plattform, register }) {
  const projektdatei = google.projektdatei;
  const quellen = von ? [{ ordner: path.resolve(von), dateien: istOrdner(path.resolve(von)) ? dateienMessen(path.resolve(von), UEBERNAHME["workspace-mcp"].dateien) : [], geaendert: 0 }] : liste;
  if (von && !quellen[0].dateien.length) { eintrag.grund = `in ${quellen[0].ordner} liegt keine Anmeldung eines Google-Kontos (<Adresse>.json)`; return; }
  eintrag.kandidaten = quellen.map((q) => ({ ordner: q.ordner, benutzer: q.dateien.map(googleAdresseAus).join(", "), angemeldet: true, dateien: q.dateien }));
  if (!adressen.length) {
    if (belegPruefen("workspace-mcp", ziel, { register }).angemeldet === true) { eintrag.status = "vorhanden"; eintrag.grund = "im Konten-Ordner liegt schon eine Anmeldung"; return; }
    eintrag.grund = quellen.length
      ? `Welche Google-Adresse in dieses Konto gehört, steht an keiner Datei: Adressen mit --google-adresse nennen (mehrfach möglich) oder harness konto anlegen <Konto> --erwartet workspace-mcp=<Adresse>`
      : "kein früherer Ort mit einer Anmeldung gefunden";
    return;
  }
  const gewaehlt = [];
  const fehlend = [];
  for (const adresse of adressen) {
    const treffer = quellen.flatMap((q) => q.dateien.filter((name) => gehoertZurAdresse(name, adresse)).map((name) => ({ ordner: q.ordner, name })));
    if (!treffer.length) { fehlend.push(adresse); continue; }
    treffer.sort((a, b) => fs.statSync(path.join(b.ordner, b.name)).mtimeMs - fs.statSync(path.join(a.ordner, a.name)).mtimeMs);
    gewaehlt.push(treffer[0]);
  }
  eintrag.kandidaten = [];
  if (!gewaehlt.length) { eintrag.grund = `an keinem früheren Ort liegt eine Anmeldung für ${fehlend.join(", ")}`; return; }
  const projekte = gewaehlt.map((q) => ({ ...q, projekt: projektAusAnmeldung(path.join(q.ordner, q.name)) }));
  const ohne = projekte.filter((q) => !q.projekt).map((q) => q.name);
  if (ohne.length) { eintrag.grund = `in ${ohne.join(", ")} stehen client_id und client_secret nicht; nichts kopiert (neu anmelden: harness konto login google)`; return; }
  const kennungen = new Set(projekte.map((q) => q.projekt.clientId));
  const vorhandeneDatei = projektDerDatei(path.join(ziel, projektdatei));
  const vorhandeneAnmeldungen = fs.existsSync(ziel) ? dateienMessen(ziel, ["*@*.json"]).map((name) => projektAusAnmeldung(path.join(ziel, name))?.clientId).filter(Boolean) : [];
  if (vorhandeneDatei === undefined) { eintrag.grund = `${path.join(ziel, projektdatei)} lässt sich nicht lesen; nichts kopiert`; return; }
  for (const kennung of [vorhandeneDatei, ...vorhandeneAnmeldungen].filter(Boolean)) kennungen.add(kennung);
  if (kennungen.size > 1) {
    eintrag.grund = "die Anmeldungen gehören zu verschiedenen Google-Projekten (auch die schon vorhandenen zählen); je Google-Projekt ein eigenes Konto (harness konto uebernehmen --konto <anderes Konto>). Nichts kopiert, nichts geändert";
    return;
  }
  eintrag.quelle = { ordner: [...new Set(gewaehlt.map((q) => q.ordner))].join("; "), benutzer: gewaehlt.map((q) => googleAdresseAus(q.name)).join(", "), dateien: gewaehlt.map((q) => q.name) };
  const erg = { kopiert: [], vorhanden: [], fehler: [] };
  for (const q of gewaehlt) {
    const teil = kopieren(q.ordner, ziel, [q.name], { dryRun, plattform });
    erg.kopiert.push(...teil.kopiert); erg.vorhanden.push(...teil.vorhanden); erg.fehler.push(...teil.fehler);
  }
  if (vorhandeneDatei === null) {
    const projekt = projekte[0].projekt;
    const text = `${JSON.stringify({ installed: { client_id: projekt.clientId, client_secret: projekt.clientSecret, auth_uri: GOOGLE_AUTH, token_uri: projekt.tokenUri, redirect_uris: ["http://localhost"] } }, null, 2)}\n`;
    if (dryRun) erg.kopiert.push(projektdatei);
    else {
      try {
        fs.mkdirSync(ziel, { recursive: true, ...ordnerRechte(plattform) });
        fs.writeFileSync(path.join(ziel, projektdatei), text, { encoding: "utf8", flag: "wx", ...(plattform === "win32" ? {} : { mode: 0o600 }) });
        erg.kopiert.push(projektdatei);
      } catch (fehler) { erg.fehler.push(`${projektdatei}: ${fehler.code ?? fehler.message}`); }
    }
  } else erg.vorhanden.push(projektdatei);
  if (!ergebnisEintragen(eintrag, erg, dryRun)) return;
  // woher jede kopierte Anmeldung kommt (Ort, nie ein Wert); festgehalten wird sie mit herkunftEintragen im Konten-Register.
  eintrag.herkunft = gewaehlt.filter((q) => erg.kopiert.includes(q.name)).map((q) => ({ adresse: googleAdresseAus(q.name), ort: q.ordner }));
  // Reicht eine übernommene Anmeldung dem Connector nicht, fragt er selbst nach einer neuen; das steht hier, mit dem Weg über den Harness.
  const maengel = gewaehlt.map((q) => anmeldungMangel(path.join(fs.existsSync(path.join(ziel, q.name)) ? ziel : q.ordner, q.name), google)).filter(Boolean);
  if (maengel.length) maengel.push("neu anmelden mit harness konto login google --konto <Konto> --google-adresse <Adresse>");
  eintrag.grund = [eintrag.status === "vorhanden" ? eintrag.grund : null, fehlend.length ? `keine Anmeldung gefunden für ${fehlend.join(", ")}` : null, ...maengel].filter(Boolean).join("; ") || null;
  belegNachher(eintrag, "workspace-mcp", ziel, { register, dryRun });
}

/**
 * Übernimmt die vorhandenen Anmeldungen in den Konten-Ordner eines Kontos.
 * `optionen`: { konto (Vorgabe: das Standardkonto), clis (Vorgabe: jedes CLI mit einer Übernahme), von: { cli: Ordner }, googleAdressen: [Adresse] (nur Google-Connector), dryRun, ausTresor (Vorgabe aus: der Windows-Tresor wird nicht
 * gelesen), tresorLeser (für Tests), env, heimat, plattform }.
 * Rückgabe { konto, ordner, dryRun, ergebnisse: [{ cli, status, quelle, ziel, kopiert, vorhanden, grund, kandidaten, tresor? }], ok }. Status: uebernommen | geplant | vorhanden | offen | fehler.
 */
export function uebernehmen(wurzel, optionen = {}) {
  const { dryRun = false, env = process.env, heimat = os.homedir(), plattform = process.platform, von = {}, ausTresor = false, tresorLeser = tresorLesen } = optionen;
  const register = liesRegister();
  const einstellungen = kontenEinstellungen(wurzel);
  const kontenRegister = liesKontenRegister(kontenWurzel(wurzel, einstellungen));
  const slug = kontoSlug(optionen.konto ?? standardKonto(wurzel, { einstellungen, kontenRegister, register }).slug);
  const kontoDir = kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister });
  const kontenEintrag = kontenRegister.konten?.[slug] ?? {};
  const clis = (optionen.clis?.length ? optionen.clis : STANDARD_CLIS).map((id) => {
    if (!UEBERNAHME[id]) throw new KontenFehler([`für ${id} gibt es keine Übernahme (möglich: ${Object.keys(UEBERNAHME).join(", ")})`], "AUFRUF");
    return id;
  });
  for (const id of Object.keys(von)) if (!UEBERNAHME[id]) throw new KontenFehler([`--von ${id}=…: für ${id} gibt es keine Übernahme (möglich: ${Object.keys(UEBERNAHME).join(", ")})`], "AUFRUF");
  const ergebnisse = [];
  let gewaehltGh = null;
  for (const id of clis) {
    const ziel = cliOrdner(kontoDir, cliEintrag(register, id));
    const eintrag = { cli: id, status: "offen", quelle: null, ziel, kopiert: [], vorhanden: [], grund: null, kandidaten: [] };
    ergebnisse.push(eintrag);
    const liste = kandidaten(id, { env, heimat, plattform, register }).filter((kandidat) => !liegtInnerhalb(kandidat.ordner, ziel, plattform) && !liegtInnerhalb(ziel, kandidat.ordner, plattform));
    if (UEBERNAHME[id].adressen) {
      const erwartet = String(kontenEintrag?.erwartet?.[id] ?? "").split(/[,;\s]+/u);
      const adressen = [...new Set([...(optionen.googleAdressen ?? []), ...erwartet].map((a) => a.trim()).filter((a) => a.includes("@")))];
      googleUebernehmen(eintrag, ziel, { liste, von: von?.[id], adressen, google: cliEintrag(register, id).google, dryRun, plattform, register });
      continue;
    }
    const wahl = quelleWaehlen(id, slug, kontenEintrag, liste, { von, gewaehltGh });
    eintrag.kandidaten = (wahl.kandidaten ?? []).map((k) => ({ ordner: k.ordner, benutzer: k.benutzer, angemeldet: k.angemeldet, dateien: k.dateien }));
    eintrag.grund = wahl.grund;
    const art = UEBERNAHME[id];
    const cli = cliEintrag(register, id);
    if (!wahl.quelle) {
      if (belegPruefen(id, ziel, { register }).angemeldet === true) { eintrag.status = "vorhanden"; eintrag.grund = "im Konten-Ordner liegt schon eine Anmeldung"; }
      // Der Tresor kommt nur in Frage, wenn kein früherer Ort eine gültige Anmeldung als Datei trägt und keine Quelle ausdrücklich genannt ist.
      else if (art.token && !von[id] && !liste.some((kandidat) => kandidat.angemeldet === true)) ausDemTresor(eintrag, id, cli, art.token, ziel, { wurzel, register, dryRun, ausTresor, tresorLeser, plattform, env });
      continue;
    }
    const quelle = wahl.quelle;
    eintrag.quelle = { ordner: quelle.ordner, benutzer: quelle.benutzer, dateien: quelle.dateien };
    if (id === "gh") {
      const hosts = istDatei(path.join(quelle.ordner, "hosts.yml")) ? hostsYmlAuswerten(fs.readFileSync(path.join(quelle.ordner, "hosts.yml"), "utf8")) : { token: false };
      if (!hosts.token) {
        eintrag.grund = `in ${path.join(quelle.ordner, "hosts.yml")} steht kein Token (er liegt nur im Windows-Tresor, der nie gelesen wird); nichts kopiert. Dieses Konto meldet sich einmal an: harness konto login gh --konto ${slug}`;
        continue;
      }
      gewaehltGh = quelle;
    }
    if (art.token) {
      // Aus der Quelle zählt nur der Wert: die Zeile der Tokendatei oder die Datei mit dem Token allein. Geschrieben wird immer die Zeile der Tokendatei, nie eine Kopie.
      const wert = tokenDerQuelle(quelle.ordner, cli, art.token);
      if (wert === null) { eintrag.grund = `in ${quelle.ordner} steht kein Token in der erwarteten Form (weder in ${cli.tokendatei.datei} noch in ${art.token.nackt}); nichts geschrieben`; continue; }
      if (ergebnisEintragen(eintrag, tokenSchreiben(ziel, cli, wert, { dryRun, plattform }), dryRun)) belegNachher(eintrag, id, ziel, { register, dryRun });
      continue;
    }
    if (art.belegPflicht) {
      const beleg = belegPruefen(id, quelle.ordner, { register });
      if (beleg.angemeldet !== true) { eintrag.grund = `in ${quelle.ordner} liegt keine Anmeldung (${beleg.grund ?? "der Beleg fehlt"}); nichts kopiert`; continue; }
    }
    const gewuenscht = id === "gh" ? quelle.dateien.filter((name) => name === "hosts.yml" || name === "config.yml") : quelle.dateien;
    const erg = kopieren(quelle.ordner, ziel, gewuenscht, { dryRun, plattform });
    if (!ergebnisEintragen(eintrag, erg, dryRun)) continue;
    if (art.belegPflicht) belegNachher(eintrag, id, ziel, { register, dryRun });
    if (art.hinweis && (eintrag.status === "uebernommen" || eintrag.status === "geplant")) eintrag.grund = `${eintrag.grund ? `${eintrag.grund}; ` : ""}${art.hinweis}`;
    if (id === "gh" && !dryRun && (erg.kopiert.length || fs.existsSync(path.join(ziel, "hosts.yml")))) ghOrdnerSichern(ziel, { immer: true });
    if (!dryRun && id === "gh" && eintrag.status === "uebernommen" && !istText(kontenEintrag?.erwartet?.gh) && quelle.benutzer) eintrag.erwartetGh = quelle.benutzer;
  }
  return { konto: slug, ordner: kontoDir, dryRun, ergebnisse, ok: ergebnisse.every((eintrag) => eintrag.status !== "fehler") };
}

/**
 * Der Registerschritt nach einer Übernahme: Der Anmeldename einer übernommenen GitHub-Anmeldung wird der erwartete Name des Kontos (sonst schreibt ein späteres login gh ein anderes Konto
 * hinein, und `harness konto check` meldet eine fremde Anmeldung dort nicht). Das Konto kommt dazu ins Register; ein schon erwarteter Name bleibt, nichts wird überschrieben.
 * `erg` ist das Ergebnis von `uebernehmen`; `standard` ist das Standardkonto von vor der Übernahme (standardBeimAnlegen), damit ein weiteres Konto nicht selbst dazu wird. Rückgabe: das neue Register (der Aufrufer schreibt es) oder null, wenn es nichts einzutragen gibt (Trockenlauf, keine GitHub-Anmeldung übernommen,
 * der erwartete Name stand schon da).
 */
export function erwartetGhEintragen(kontenRegister, erg, standard) {
  if (erg.dryRun) return null;
  const gh = erg.ergebnisse.find((eintrag) => eintrag.erwartetGh);
  if (!gh) return null;
  const neu = kontoEintragSichern(kontenRegister, erg.konto, standard);
  neu.konten[erg.konto].erwartet = { ...(neu.konten[erg.konto].erwartet ?? {}), gh: neu.konten[erg.konto].erwartet?.gh ?? gh.erwartetGh };
  return neu;
}

/**
 * Setzt im Konten-Register, woher Google-Anmeldungen eines Kontos kommen.
 * `eintraege`: [{ adresse, art: "uebernommen" | "angemeldet", ort (Ordner oder null), zeit }]. Eine Angabe zur selben Adresse wird ersetzt. Die Herkunft steht als Liste unter
 * konten.<K>.herkunft["workspace-mcp"], nicht als Schlüssel je Adresse: accounts.json lehnt Schlüssel mit „token“, „secret“ … ab, und eine Adresse kann so heißen.
 * Standardkonto und Modus bleiben, wie sie im übergebenen Register stehen. Rückgabe: das neue Register.
 */
export function googleHerkunftSetzen(kontenRegister, konto, eintraege) {
  const neu = kontoEintragSichern(kontenRegister, konto);
  neu.standard = kontenRegister.standard ?? null;
  neu.modus = kontenRegister.modus ?? null;
  const vorher = neu.konten[konto];
  const herkunft = { ...(vorher.herkunft && typeof vorher.herkunft === "object" && !Array.isArray(vorher.herkunft) ? vorher.herkunft : {}) };
  const gleich = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  const bisher = Array.isArray(herkunft["workspace-mcp"]) ? herkunft["workspace-mcp"].filter((alt) => !eintraege.some((e) => gleich(e.adresse, alt?.adresse))) : [];
  herkunft["workspace-mcp"] = [...bisher, ...eintraege.map((e) => ({ adresse: e.adresse, art: e.art, ort: e.ort ?? null, zeit: e.zeit }))];
  neu.konten[konto] = { ...vorher, herkunft };
  return neu;
}

/** Hält nach `uebernehmen` fest, woher jede kopierte Google-Anmeldung kommt (früherer Ort und Zeit). Rückgabe: das neue Register oder null (nichts kopiert oder nur geplant). */
export function herkunftEintragen(kontenRegister, erg, { jetzt = new Date() } = {}) {
  if (erg.dryRun) return null;
  const kopiert = erg.ergebnisse.filter((eintrag) => eintrag.cli === "workspace-mcp" && eintrag.status === "uebernommen").flatMap((eintrag) => eintrag.herkunft ?? []);
  if (!kopiert.length) return null;
  return googleHerkunftSetzen(kontenRegister, erg.konto, kopiert.map((h) => ({ adresse: h.adresse, art: "uebernommen", ort: h.ort, zeit: jetzt.toISOString() })));
}

/** Der Bericht für Menschen: Namen, Größen und Anmeldenamen, nie ein Inhalt. `weitere` sind Berichte über andere Konten. */
export function uebernahmeText(erg, weitere = []) {
  const zeilen = [erg, ...weitere].flatMap(kontoZeilen);
  const gefragt = erg.ergebnisse.flatMap((eintrag) => eintrag.tresor?.versucht ?? []).map((name) => `„${name}“`);
  const tresor = gefragt.length ? `Im Windows-Tresor wurde nur ${gefragt.join(", ")} abgefragt (lesend); geschrieben wurde dort nichts.` : "Der Windows-Tresor wurde nicht gelesen.";
  zeilen.push(`Die Quellen bleiben unberührt (kein Löschen ohne das Wort des Owners). ${tresor}`);
  // Der Google-Connector braucht zusätzlich seinen Eintrag in .mcp.json; alles andere schließt der Befehl selbst an.
  for (const bericht of [erg, ...weitere]) if (bericht.ergebnisse.some((eintrag) => eintrag.cli === "workspace-mcp" && ["uebernommen", "vorhanden"].includes(eintrag.status))) zeilen.push(`Damit Sitzungen Google benutzen können: harness konto bind --konto ${bericht.konto} --mcp`);
  return zeilen.join("\n");
}

function kontoZeilen(erg) {
  const zeilen = [`Übernahme in Konto ${erg.konto} (${erg.ordner})${erg.dryRun ? ", nur geplant" : ""}:`];
  for (const eintrag of erg.ergebnisse) {
    zeilen.push(`  ${eintrag.cli.padEnd(17)} ${eintrag.status.padEnd(11)} ${eintrag.quelle ? `von ${eintrag.quelle.tresor ? `Windows-Tresor, Eintrag „${eintrag.quelle.tresor}“` : eintrag.quelle.ordner}${eintrag.quelle.benutzer ? ` (${eintrag.quelle.benutzer})` : ""}` : ""}`.trimEnd());
    if (eintrag.kopiert.length) zeilen.push(`      ${erg.dryRun ? "würde kopieren" : "kopiert"}: ${eintrag.kopiert.join(", ")}`);
    if (eintrag.vorhanden.length) zeilen.push(`      schon da, nicht überschrieben: ${eintrag.vorhanden.join(", ")}`);
    if (eintrag.grund) zeilen.push(`      ${eintrag.grund}`);
    for (const kandidat of eintrag.kandidaten) zeilen.push(`      Kandidat: ${kandidat.ordner}${kandidat.benutzer ? ` (${kandidat.benutzer})` : ""}${kandidat.angemeldet === false ? " ohne Token in der Datei" : ""}`);
  }
  return zeilen;
}
