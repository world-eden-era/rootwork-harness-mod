// Die Aufzeichnung der Umstellung: <Harness>/.rootwork-harness/umstellung/umstellung.json. Sie trägt den Weg zurück, darum gilt eine beschädigte Datei nie als „nicht umgestellt“.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isFile, readJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";

export const baseDir = (harness) => path.join(harness, ".rootwork-harness", "umstellung");
export const recordFile = (harness) => path.join(baseDir(harness), "umstellung.json");
/** Die Einstellungen von Claude: Sie ziehen nie um; in der Sicherung liegt nur eine Kopie. */
export const SETTINGS_FILES = [path.join(".claude", "settings.json"), path.join(".claude", "settings.local.json")];
export const sha = (file) => (isFile(file) ? crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") : null);
const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

/** Die Aufzeichnung oder null, wenn sie fehlt oder hier nie umgestellt wurde. Wirft mit dem Dateinamen, wenn sie sich nicht lesen lässt. */
export function readRecord(harness) {
  const file = recordFile(harness);
  let own;
  try { own = readJson(file); }
  catch (error) {
    throw new HarnessError(`Die Aufzeichnung der Umstellung (${file}) lässt sich nicht lesen: ${error.message}. Ob hier umgestellt ist, weiß der Harness darum nicht, und er ändert nichts. ${REPAIR(harness)}`, "UMSTELLUNG_KAPUTT");
  }
  if (own !== null && (typeof own !== "object" || !Array.isArray(own.dateien) || !Array.isArray(own.aufrufe))) {
    throw new HarnessError(`Die Aufzeichnung der Umstellung (${file}) ist unvollständig. Der Harness ändert darum nichts. ${REPAIR(harness)}`, "UMSTELLUNG_KAPUTT");
  }
  // Aufzeichnungen aus der ersten Fassung kennen nur die Aufrufe, keine verschobenen Teile.
  return own && { umzuege: [], geblieben: [], arbeitskopien: [], statusZeilen: {}, einstellungen: [], gitHooks: [], ...own };
}
const REPAIR = (harness) => `Die gesicherten Dateien des alten Harness liegen daneben in ${baseDir(harness)}. Repariere die Aufzeichnung oder benenn sie um; ohne sie ordnet der Harness die Sicherung neu zu.`;

/** Was in einer Sicherung vom alten Harness liegt, ohne die Kopien der Einstellungen: Pfade mit Schrägstrichen, die je für sich zurückziehen. */
export function partsIn(backup) {
  const copies = SETTINGS_FILES.map((name) => name.split(path.sep).join("/"));
  return names(backup).flatMap((name) => (name === ".claude" ? names(path.join(backup, name)).map((inner) => `.claude/${inner}`) : [name])).filter((name) => !copies.includes(name));
}

/**
 * Die Ordner, in denen der alte Harness seit dem Umstellen liegt, der älteste zuerst; nach einem zweiten Umstellen sind es mehrere. Fehlt die Aufzeichnung, zählt jede Sicherung, in der noch etwas von ihm liegt:
 * Das Zurückstellen räumt sie leer.
 */
export function backupsOf(harness, record = readRecord(harness)) {
  if (record && !record.aktiv) return [];
  const known = record ? record.umzuege.map((entry) => entry.sicherung) : names(baseDir(harness)).filter((name) => name.startsWith("alt-")).sort();
  return [...new Set(known)].map((name) => path.join(baseDir(harness), name)).filter((dir) => partsIn(dir).length);
}
