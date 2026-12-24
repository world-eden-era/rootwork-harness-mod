// Das Register der Dienste und ihrer CLIs laden, prüfen und auswerten: register.json neben diesem Modul, dazu die eigenen Einträge des Harness
// in .rootwork-harness/register.json (nicht im Plugin, denn das wird bei jeder Aktualisierung ersetzt).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KontenFehler, istObjekt, istText } from "./einstellungen.mjs";

export const REGISTER_DATEI = path.join(path.dirname(fileURLToPath(import.meta.url)), "register.json");
export const eigeneDatei = (wurzel) => path.join(wurzel, ".rootwork-harness", "register.json");
/** Wie ein Dienst angemeldet wird: der Harness selbst, nach Anleitung am Terminal, Claude verwaltet die Verbindung, oder es zählt nur die Adresse. */
export const DIENST_ANMELDUNG = Object.freeze(["harness", "anleitung", "claude", "adresse"]);
export const BINDUNGSARTEN = Object.freeze(["env", "schalter", "tokendatei", "keine"]);
export const BELEG_ARTEN = Object.freeze(["gh-hosts", "datei", "muster", "keine"]);
export const ZIELE = Object.freeze(["settings", "mcp", "keines"]);
export const FUER = Object.freeze(["settings", "kind"]);
export const ANMELDE_ARTEN = Object.freeze(["geraetecode", "google", "anleitung", "datei", "keine"]);
export const KATEGORIEN = Object.freeze(["anmeldung", "altbestand", "werkzeug", "grenze", "ohne-harness-bezug", "benutzer", "vorhaben"]);

/** Die Probleme eines Registers (leer = gültig). Prüft Form, nicht Inhalt der Anmeldungen. */
export function registerProbleme(register) {
  const p = [];
  if (!istObjekt(register)) return ["das Register muss ein Objekt sein"];
  if (register.schemaVersion !== 1) p.push("schemaVersion muss 1 sein");
  if (!istObjekt(register.clis) || Object.keys(register.clis).length === 0) { p.push("clis muss ein Objekt mit mindestens einem CLI sein"); return p; }
  const ordnerNamen = new Map();
  for (const [id, cli] of Object.entries(register.clis)) {
    const wo = `clis.${id}`;
    if (!/^[a-z][a-z0-9-]{0,30}$/u.test(id)) p.push(`${wo}: der Name muss aus Kleinbuchstaben, Ziffern und - bestehen`);
    if (!istObjekt(cli)) { p.push(`${wo} muss ein Objekt sein`); continue; }
    if (!istText(cli.titel)) p.push(`${wo}.titel fehlt`);
    if (!istText(cli.unterordner) || /[\\/]|^\.\.?$/u.test(cli.unterordner)) p.push(`${wo}.unterordner muss ein einfacher Ordnername sein`);
    else {
      const schluessel = cli.unterordner.toLowerCase();
      if (ordnerNamen.has(schluessel)) p.push(`${wo}.unterordner ${cli.unterordner} gehört schon ${ordnerNamen.get(schluessel)}`);
      ordnerNamen.set(schluessel, id);
    }
    if (!Array.isArray(cli.programme) || cli.programme.some((name) => !istText(name))) p.push(`${wo}.programme muss eine Liste von Programmnamen sein`);
    if (cli.braucht !== undefined && (!Array.isArray(cli.braucht) || cli.braucht.some((name) => !register.clis[name]))) p.push(`${wo}.braucht nennt ein unbekanntes CLI`);
    if (!BINDUNGSARTEN.includes(cli.bindung)) p.push(`${wo}.bindung muss ${BINDUNGSARTEN.join(", ")} sein`);
    if (cli.ziel !== undefined && !ZIELE.includes(cli.ziel)) p.push(`${wo}.ziel muss ${ZIELE.join(", ")} sein`);
    if (!Array.isArray(cli.fuer) || cli.fuer.some((wert) => !FUER.includes(wert))) p.push(`${wo}.fuer muss eine Liste aus ${FUER.join(", ")} sein`);
    if (typeof cli.standardAn !== "boolean") p.push(`${wo}.standardAn muss true oder false sein`);
    if (cli.bindung === "env" && (!istObjekt(cli.env) || Object.keys(cli.env).length === 0)) p.push(`${wo}.env fehlt (Bindungsart env)`);
    if (cli.env !== undefined) {
      if (!istObjekt(cli.env) || Object.values(cli.env).some((wert) => typeof wert !== "string")) p.push(`${wo}.env muss Namen mit Textwerten enthalten`);
      else for (const name of Object.keys(cli.env)) if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name)) p.push(`${wo}.env: ${name} ist kein Variablenname`);
    }
    if (cli.bindung === "schalter" && !(istObjekt(cli.schalter) && istText(cli.schalter.name) && istText(cli.schalter.wert))) p.push(`${wo}.schalter braucht name und wert (Bindungsart schalter)`);
    // Eine Tokendatei hat jedes CLI der Bindungsart tokendatei; ein anderes darf eine zusätzliche nennen (claude: Jahres-Zugang).
    if ((cli.bindung === "tokendatei" || cli.tokendatei !== undefined) && !(istObjekt(cli.tokendatei) && istText(cli.tokendatei.datei) && /^[A-Za-z_][A-Za-z0-9_]*$/u.test(cli.tokendatei.variable ?? ""))) p.push(`${wo}.tokendatei braucht datei und variable`);
    if (!istObjekt(cli.beleg) || !BELEG_ARTEN.includes(cli.beleg.art)) p.push(`${wo}.beleg.art muss ${BELEG_ARTEN.join(", ")} sein`);
    else {
      if (["datei", "muster", "gh-hosts"].includes(cli.beleg.art) && cli.beleg.art !== "datei" && !istText(cli.beleg.datei)) p.push(`${wo}.beleg.datei fehlt`);
      if (cli.beleg.art === "datei" && (!Array.isArray(cli.beleg.dateien) || cli.beleg.dateien.length === 0)) p.push(`${wo}.beleg.dateien fehlt`);
      if (cli.beleg.art === "muster") {
        const muster = Array.isArray(cli.beleg.muster) ? cli.beleg.muster : [];
        if (muster.length === 0) p.push(`${wo}.beleg.muster fehlt`);
        for (const text of muster) { try { new RegExp(text, "mu"); } catch { p.push(`${wo}.beleg.muster ${JSON.stringify(text)} ist kein gültiger Ausdruck`); } }
      }
    }
    if (!istObjekt(cli.anmelden) || !ANMELDE_ARTEN.includes(cli.anmelden.art) || !Array.isArray(cli.anmelden.zeilen)) p.push(`${wo}.anmelden braucht art (${ANMELDE_ARTEN.join(", ")}) und zeilen`);
    if (cli.ablauf !== undefined && (!Array.isArray(cli.ablauf) || cli.ablauf.some((regel) => !istText(regel?.datei) || !istText(regel.feld)))) p.push(`${wo}.ablauf muss eine Liste mit datei und feld sein`);
    if (cli.belegVon !== undefined && !register.clis[cli.belegVon]) p.push(`${wo}.belegVon nennt ein unbekanntes CLI`);
    if (cli.entfernen !== undefined && (!Array.isArray(cli.entfernen) || cli.entfernen.some((name) => !/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name)))) p.push(`${wo}.entfernen muss eine Liste von Variablennamen sein`);
    if (cli.sichern !== undefined && !(istObjekt(cli.sichern) && istText(cli.sichern.wenn) && istText(cli.sichern.fehlt) && typeof cli.sichern.inhalt === "string")) p.push(`${wo}.sichern braucht wenn, fehlt und inhalt`);
    if (cli.ziel === "mcp" && !(istObjekt(cli.mcp) && istText(cli.mcp.name) && istText(cli.mcp.befehl) && Array.isArray(cli.mcp.argumente))) p.push(`${wo}.mcp braucht name, befehl und argumente (Ziel mcp)`);
    if (cli.mcp?.argumente?.includes("{paket}") && !istText(cli.mcp.paket)) p.push(`${wo}.mcp.paket fehlt (die Argumente nennen {paket})`);
    if (cli.anmelden?.art === "google" && !(istObjekt(cli.google) && istText(cli.google.projektdatei) && Array.isArray(cli.google.rechte) && cli.google.rechte.length && cli.google.rechte.every(istText))) p.push(`${wo}.google braucht projektdatei und rechte (Anmeldeart google)`);
    const listeVonRechten = (liste) => Array.isArray(liste) && liste.every((recht) => istText(recht) && cli.google.rechte?.includes(recht));
    if (cli.google?.zusatz !== undefined && !listeVonRechten(cli.google.zusatz)) p.push(`${wo}.google.zusatz muss Rechte aus google.rechte nennen`);
    if (cli.google?.abgedeckt !== undefined && !(istObjekt(cli.google.abgedeckt) && Object.entries(cli.google.abgedeckt).every(([weit, enger]) => listeVonRechten([weit]) && listeVonRechten(enger)))) p.push(`${wo}.google.abgedeckt muss je weitem Recht die engeren aus google.rechte nennen`);
  }
  const dienste = new Set();
  for (const [i, dienst] of (Array.isArray(register.dienste) ? register.dienste : []).entries()) {
    const wo = `dienste[${i}]`;
    if (!istObjekt(dienst) || !istText(dienst.id) || !istText(dienst.name) || !Array.isArray(dienst.clis)) { p.push(`${wo} braucht id, name und clis`); continue; }
    if (dienste.has(dienst.id)) p.push(`${wo}: den Dienst ${dienst.id} gibt es schon`);
    dienste.add(dienst.id);
    if (dienst.clis.some((cli) => !register.clis[cli])) p.push(`${wo} (${dienst.id}) nennt ein unbekanntes CLI`);
    if (!istText(dienst.grund) && !DIENST_ANMELDUNG.includes(dienst.anmelden)) p.push(`${wo} (${dienst.id}) braucht anmelden (${DIENST_ANMELDUNG.join(", ")}) oder grund`);
  }
  if (!Array.isArray(register.dienste)) p.push("dienste muss eine Liste sein");
  for (const [i, ort] of (Array.isArray(register.global) ? register.global : []).entries()) {
    if (!istObjekt(ort) || !istText(ort.id) || !istText(ort.pfad) || !KATEGORIEN.includes(ort.kategorie)) p.push(`global[${i}] braucht id, pfad und kategorie (${KATEGORIEN.join(", ")})`);
    else if (ort.cli && !register.clis[ort.cli]) p.push(`global[${i}] (${ort.id}) nennt ein unbekanntes CLI ${ort.cli}`);
  }
  if (!Array.isArray(register.global)) p.push("global muss eine Liste sein");
  // Einträge des Windows-Tresors: Der Bericht nennt sie nur. Zur Übernahme freigegeben (`uebernahme: true`) werden kann nur ein genauer Name eines CLI mit Tokendatei.
  if (register.tresor !== undefined && !Array.isArray(register.tresor)) p.push("tresor muss eine Liste sein");
  for (const [i, eintrag] of (Array.isArray(register.tresor) ? register.tresor : []).entries()) {
    if (!istObjekt(eintrag) || !istText(eintrag.ziel)) { p.push(`tresor[${i}] braucht ziel`); continue; }
    const wo = `tresor[${i}] (${eintrag.ziel})`;
    if (eintrag.cli && !register.clis[eintrag.cli]) p.push(`${wo} nennt ein unbekanntes CLI ${eintrag.cli}`);
    if (eintrag.uebernahme === undefined) continue;
    if (typeof eintrag.uebernahme !== "boolean") { p.push(`${wo}: uebernahme muss true oder false sein`); continue; }
    if (!eintrag.uebernahme) continue;
    if (eintrag.ziel.includes("*")) p.push(`${wo}: ein Muster kann nicht zur Übernahme freigegeben werden, nur ein genauer Name`);
    if (!eintrag.cli || register.clis[eintrag.cli]?.bindung !== "tokendatei") p.push(`${wo}: zur Übernahme freigegeben werden kann nur der Eintrag eines CLI mit Tokendatei`);
  }
  return p;
}

let zwischenspeicher = null;

function lies(datei) {
  let text;
  try { text = fs.readFileSync(datei, "utf8"); } catch (fehler) { throw new KontenFehler([`${datei} lässt sich nicht lesen (${fehler.code ?? fehler.message})`], "REGISTER_DATEI"); }
  try { return JSON.parse(text.replace(/^\uFEFF/u, "")); } catch (fehler) { throw new KontenFehler([`${datei} ist kein JSON (${fehler.message})`], "REGISTER_DATEI"); }
}

function gepruefte(wert, datei) {
  const probleme = registerProbleme(wert);
  if (probleme.length) throw new KontenFehler(probleme.map((problem) => `${datei}: ${problem}`), "REGISTER_DATEI");
  return wert;
}

/** Legt die eigenen Einträge eines Harness über das mitgelieferte Register; ein mitgelieferter Eintrag lässt sich so nicht ändern. */
export function mischen(basis, eigen, datei) {
  const doppelt = Object.keys(eigen.clis ?? {}).filter((id) => Object.hasOwn(basis.clis, id));
  if (doppelt.length) throw new KontenFehler([`${datei}: ${doppelt.join(", ")} liefert der Harness schon mit`], "REGISTER_DATEI");
  return gepruefte({ ...basis, clis: { ...basis.clis, ...eigen.clis }, dienste: [...basis.dienste, ...(eigen.dienste ?? [])] }, datei);
}

/** Lädt das Register. Mit `wurzel` zählen die eigenen Einträge dieses Harness dazu. Wirft KontenFehler bei kaputter oder ungültiger Datei. */
export function liesRegister({ datei = REGISTER_DATEI, wurzel = null } = {}) {
  if (datei !== REGISTER_DATEI) return gepruefte(lies(datei), datei);
  zwischenspeicher ??= gepruefte(lies(datei), datei);
  const eigene = wurzel ? eigeneDatei(wurzel) : null;
  return eigene && fs.existsSync(eigene) ? mischen(zwischenspeicher, lies(eigene), eigene) : zwischenspeicher;
}

/** Der Eintrag eines CLI oder ein KontenFehler mit der Liste der bekannten CLIs. */
export function cliEintrag(register, id) {
  const eintrag = register.clis[id];
  if (!eintrag) throw new KontenFehler([`unbekanntes CLI ${JSON.stringify(String(id))}; bekannt sind ${Object.keys(register.clis).join(", ")}`], "CLI_UNBEKANNT");
  return eintrag;
}

/** Welches CLI meint ein Programmname (`gh`, `gh.exe`, `C:\\...\\vercel.cmd`)? Id oder null. */
export function cliZuProgramm(register, programm) {
  const name = path.basename(String(programm ?? "")).replace(/\.(?:exe|cmd|bat|ps1|com)$/iu, "").toLowerCase();
  for (const [id, cli] of Object.entries(register.clis)) if (cli.programme.some((eintrag) => eintrag.toLowerCase() === name)) return id;
  return null;
}

/** Die CLIs mit ihren Abhängigkeiten (`braucht`) für ein Programm: [id, ...braucht]. */
export function clisFuerProgramm(register, programm) {
  const id = cliZuProgramm(register, programm);
  if (!id) return [];
  return [id, ...(register.clis[id].braucht ?? [])];
}
