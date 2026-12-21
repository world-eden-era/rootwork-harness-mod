// `harness konto audit`: die globalen Orte, an denen Anmeldungen liegen können, nur mit Namen, Größe und Zeit; nie ein Inhalt.
// Die Orte stehen im Register (register.json, Liste `global`). Der Windows-Tresor wird nie gelesen, seine Zielnamen stehen nur als bekannte Ziele im Bericht.
// Prozesse unter der Claude-App sehen für %LOCALAPPDATA% und %APPDATA% eine eigene Kopie; wer globale Orte misst, tut es außerhalb der App.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { kontenEinstellungen } from "./einstellungen.mjs";
import { kontenWurzel, runtimeOrdner } from "./paths.mjs";
import { liesRegister } from "./register.mjs";

const ERLAUBT = new Set(["werkzeug", "grenze", "benutzer"]);
const OBERGRENZE_EINTRAEGE = 5000;

/** Löst %APPDATA%, %LOCALAPPDATA%, %USERPROFILE% und ~ in einem Ortspfad des Registers auf; null, wenn der Ort auf dieser Plattform nicht gilt. */
export function ortAufloesen(roh, { env = process.env, heimat = os.homedir(), plattform = process.platform } = {}) {
  if (/%(?:LOCAL)?APPDATA%/iu.test(roh) && plattform !== "win32") return null;
  const appdata = env.APPDATA || path.join(heimat, "AppData", "Roaming");
  const lokal = env.LOCALAPPDATA || path.join(heimat, "AppData", "Local");
  const text = roh
    .replace(/%LOCALAPPDATA%/giu, lokal)
    .replace(/%APPDATA%/giu, appdata)
    .replace(/%USERPROFILE%/giu, heimat)
    .replace(/^~(?=[\\/]|$)/u, heimat);
  return path.normalize(text.replaceAll("/", path.sep));
}

function messen(pfad) {
  let info;
  try { info = fs.lstatSync(pfad); } catch { return null; }
  if (!info.isDirectory()) return { art: "datei", groesse: info.size, dateien: 1, abgeschnitten: false, geaendert: info.mtime.toISOString() };
  let dateien = 0;
  let groesse = 0;
  let neuest = info.mtimeMs;
  let abgeschnitten = false;
  const stapel = [pfad];
  while (stapel.length) {
    const ordner = stapel.pop();
    let eintraege;
    try { eintraege = fs.readdirSync(ordner, { withFileTypes: true }); } catch { continue; }
    for (const eintrag of eintraege) {
      if (dateien >= OBERGRENZE_EINTRAEGE) { abgeschnitten = true; break; }
      const voll = path.join(ordner, eintrag.name);
      if (eintrag.isSymbolicLink()) continue;
      if (eintrag.isDirectory()) { stapel.push(voll); continue; }
      try { const dateiInfo = fs.lstatSync(voll); dateien += 1; groesse += dateiInfo.size; if (dateiInfo.mtimeMs > neuest) neuest = dateiInfo.mtimeMs; } catch { /* verschwunden */ }
    }
    if (abgeschnitten) break;
  }
  return { art: "ordner", groesse, dateien, abgeschnitten, geaendert: new Date(neuest).toISOString() };
}

export { messen as ortMessen };

/**
 * Misst die globalen Orte aus dem Register. `optionen`: { env, heimat, plattform, wurzel }.
 * Rückgabe { orte: [{ id, pfad, kategorie, cli, hinweis, vorhanden, art, groesse, dateien, abgeschnitten, geaendert }], uebrig: [id], erlaubt: [id],
 * tresor: [{ ziel, cli, hinweis, geprueft: false }], grenzen, umgebung: [Name], harness: {...} }.
 */
export function audit(optionen = {}) {
  const { env = process.env, heimat = os.homedir(), plattform = process.platform, wurzel = null } = optionen;
  const register = liesRegister();
  const orte = [];
  for (const eintrag of register.global) {
    const pfad = ortAufloesen(eintrag.pfad, { env, heimat, plattform });
    if (!pfad) { orte.push({ ...eintrag, pfad: eintrag.pfad, vorhanden: false, gilt: false }); continue; }
    const gemessen = messen(pfad);
    orte.push({ ...eintrag, pfad, gilt: true, vorhanden: gemessen !== null, ...(gemessen ?? {}) });
  }
  const gefunden = orte.filter((ort) => ort.vorhanden);
  const verdaechtigeVariablen = new Set(["GOOGLE_APPLICATION_CREDENTIALS"]);
  for (const cli of Object.values(register.clis)) for (const name of cli.entfernen ?? []) verdaechtigeVariablen.add(name);
  const umgebung = [...verdaechtigeVariablen].sort().filter((name) => Object.keys(env).some((schluessel) => (plattform === "win32" ? schluessel.toUpperCase() === name.toUpperCase() : schluessel === name)));
  let harness = null;
  if (wurzel) {
    const einstellungen = kontenEinstellungen(wurzel);
    harness = { wurzel: path.resolve(wurzel), konten: messen(kontenWurzel(wurzel, einstellungen)), runtime: messen(runtimeOrdner(wurzel, einstellungen)) };
  }
  return {
    orte,
    uebrig: gefunden.filter((ort) => !ERLAUBT.has(ort.kategorie)).map((ort) => ort.id),
    erlaubt: gefunden.filter((ort) => ERLAUBT.has(ort.kategorie)).map((ort) => ort.id),
    tresor: register.tresor.map((eintrag) => ({ ...eintrag, geprueft: false })),
    grenzen: register.grenzen,
    umgebung,
    harness,
  };
}

const groesseText = (byte) => (byte >= 1 << 20 ? `${(byte / (1 << 20)).toFixed(1)} MB` : byte >= 1024 ? `${(byte / 1024).toFixed(1)} KB` : `${byte} B`);

/** Der Bericht für das Terminal: je Ort eine Zeile mit Name, Größe, Zeit; dazu Tresor-Ziele (nicht gelesen), Variablennamen und die Grenzen. */
export function auditText(ergebnis) {
  const zeilen = [];
  const kategorien = ["anmeldung", "altbestand", "ohne-harness-bezug", "vorhaben", "grenze", "benutzer", "werkzeug"];
  for (const kategorie of kategorien) {
    const vorhanden = ergebnis.orte.filter((ort) => ort.kategorie === kategorie && ort.vorhanden);
    if (!vorhanden.length) continue;
    zeilen.push(`[${kategorie}${ERLAUBT.has(kategorie) ? ", erlaubt" : ", global, nicht im Harness"}]`);
    for (const ort of vorhanden) {
      const mass = ort.art === "datei" ? groesseText(ort.groesse) : `${ort.abgeschnitten ? "mehr als " : ""}${ort.dateien} Dateien, ${groesseText(ort.groesse)}`;
      zeilen.push(`  ${ort.pfad}  (${ort.art}, ${mass}, geändert ${ort.geaendert.slice(0, 16).replace("T", " ")})  ${ort.hinweis}`);
    }
  }
  if (!ergebnis.orte.some((ort) => ort.vorhanden)) zeilen.push("Keine der bekannten globalen Orte ist vorhanden.");
  zeilen.push(`Davon nicht erlaubt (Anmeldung, Altbestand, ohne Harness-Bezug): ${ergebnis.uebrig.length}`);
  if (ergebnis.umgebung.length) zeilen.push(`Variablen, die eine Anmeldung überdecken können (nur Namen): ${ergebnis.umgebung.join(", ")}`);
  zeilen.push("[Windows-Tresor] liest dieser Bericht nie; bekannte Ziele (Befehl für den Owner zum Ansehen: cmdkey /list):");
  for (const eintrag of ergebnis.tresor) zeilen.push(`  ${eintrag.ziel}  ${eintrag.hinweis}${eintrag.uebernahme === true && eintrag.cli ? ` (übernehmbar: harness konto uebernehmen --clis ${eintrag.cli} --aus-tresor)` : ""}`);
  zeilen.push("[Grenzen]");
  for (const grenze of ergebnis.grenzen) zeilen.push(`  ${grenze.id} ${grenze.titel}: ${grenze.text}`);
  if (ergebnis.harness) zeilen.push(`[Harness-Ordner] ${ergebnis.harness.wurzel}: Konten ${ergebnis.harness.konten ? `${ergebnis.harness.konten.dateien} Dateien` : "fehlt"}, Laufzeit ${ergebnis.harness.runtime ? `${ergebnis.harness.runtime.dateien} Dateien` : "fehlt"}`);
  zeilen.push("Hinweis: Messungen globaler Orte in einem Prozess außerhalb der Claude-App machen (Überlagerung von %LOCALAPPDATA% und %APPDATA%).");
  return zeilen.join("\n");
}
