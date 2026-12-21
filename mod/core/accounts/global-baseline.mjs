// Die Baseline der globalen Anmeldeorte: `harness konto check` meldet jede Änderung an einer globalen Anmeldung, seit der Harness sie zuletzt gesehen hat
// (ein Programm ohne Konten-Bindung meldet sich dort an, zum Beispiel die Vercel-CLI ohne --global-config). Gemessen werden nur Name, Größe und Zeit.
// `harness konto bind` legt sie an, `harness konto check --baseline` setzt sie neu; sonst ändert check nichts.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ortAufloesen, ortMessen } from "./audit.mjs";
import { runtimeOrdner } from "./paths.mjs";
import { liesRegister } from "./register.mjs";

export const BASELINE_SCHEMA = 1;

/** Die Datei der Baseline: <Laufzeit-Ordner>/accounts/global-baseline.json. */
export function baselineDatei(wurzel, einstellungen) {
  return path.join(runtimeOrdner(wurzel, einstellungen), "accounts", "global-baseline.json");
}

/** Misst die globalen Orte der Kategorie `anmeldung` aus dem Register: { <id>: { pfad, art, groesse, dateien, geaendert } } (nur die vorhandenen). */
export function globaleAnmeldungenMessen({ register = liesRegister(), env = process.env, heimat = os.homedir(), plattform = process.platform } = {}) {
  const messung = {};
  for (const eintrag of register.global) {
    if (eintrag.kategorie !== "anmeldung") continue;
    const pfad = ortAufloesen(eintrag.pfad, { env, heimat, plattform });
    if (!pfad) continue;
    const gemessen = ortMessen(pfad);
    if (gemessen) messung[eintrag.id] = { pfad, art: gemessen.art, groesse: gemessen.groesse, dateien: gemessen.dateien, geaendert: gemessen.geaendert };
  }
  return messung;
}

/** Liest die Baseline: { schemaVersion, gesetztAm, orte } oder null (es gibt keine oder sie ist nicht lesbar). */
export function baselineLesen(datei) {
  try {
    const wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, ""));
    return wert && typeof wert === "object" && wert.schemaVersion === BASELINE_SCHEMA && wert.orte && typeof wert.orte === "object" ? wert : null;
  } catch { return null; }
}

/** Schreibt die Baseline (ohne Geheimnisse; nur Pfade, Größen und Zeiten). Rückgabe die Datei. */
export function baselineSchreiben(datei, orte, jetzt = new Date()) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  const temp = `${datei}.neu-${process.pid}`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify({ schemaVersion: BASELINE_SCHEMA, gesetztAm: jetzt.toISOString(), orte }, null, 2)}\n`);
    fs.renameSync(temp, datei);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return datei;
}

/**
 * Vergleicht die Baseline mit der Messung von jetzt. Rückgabe [{ id, pfad, art: "geaendert" | "neu" | "weg", vorher, jetzt }]: `geaendert` (Zeit oder Größe weicht ab), `neu` (ein globaler
 * Anmeldeort, den es bei der Baseline nicht gab) und `weg` (er ist verschwunden).
 */
export function globaleAenderungen(baseline, jetzt) {
  const ergebnis = [];
  for (const [id, alt] of Object.entries(baseline.orte)) {
    const neu = jetzt[id];
    if (!neu) ergebnis.push({ id, pfad: alt.pfad, art: "weg", vorher: alt, jetzt: null });
    else if (neu.geaendert !== alt.geaendert || neu.groesse !== alt.groesse || neu.dateien !== alt.dateien) ergebnis.push({ id, pfad: neu.pfad, art: "geaendert", vorher: alt, jetzt: neu });
  }
  for (const [id, neu] of Object.entries(jetzt)) if (!baseline.orte[id]) ergebnis.push({ id, pfad: neu.pfad, art: "neu", vorher: null, jetzt: neu });
  return ergebnis;
}
