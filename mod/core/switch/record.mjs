// Die Aufzeichnung der Umstellung: <Harness>/.rootwork-harness/umstellung/umstellung.json. Sie trägt den Weg zurück, darum gilt eine beschädigte Datei nie als „nicht umgestellt“.
import path from "node:path";
import { isDirectory, readJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";

export const baseDir = (harness) => path.join(harness, ".rootwork-harness", "umstellung");
export const recordFile = (harness) => path.join(baseDir(harness), "umstellung.json");

/** Die Aufzeichnung oder null, wenn hier nie umgestellt wurde. Wirft mit dem Dateinamen, wenn sie sich nicht lesen lässt. */
export function readRecord(harness) {
  const file = recordFile(harness);
  let own;
  try { own = readJson(file); }
  catch (error) {
    throw new HarnessError(`Die Aufzeichnung der Umstellung (${file}) lässt sich nicht lesen: ${error.message}. Ob hier umgestellt ist, weiß der Harness darum nicht, und er ändert nichts. Die gesicherten Dateien des alten Harness liegen daneben in ${baseDir(harness)}.`, "UMSTELLUNG_KAPUTT");
  }
  if (own !== null && (typeof own !== "object" || !Array.isArray(own.dateien) || !Array.isArray(own.aufrufe))) {
    throw new HarnessError(`Die Aufzeichnung der Umstellung (${file}) ist unvollständig. Der Harness ändert darum nichts. Die gesicherten Dateien des alten Harness liegen daneben in ${baseDir(harness)}.`, "UMSTELLUNG_KAPUTT");
  }
  // Aufzeichnungen aus der ersten Fassung kennen nur die Aufrufe, keine verschobenen Teile.
  return own && { umzuege: [], geblieben: [], arbeitskopien: [], statusZeilen: {}, einstellungen: [], gitHooks: [], uebernommen: [], ...own };
}

/** Der Ordner, in dem der alte Harness seit dem Umstellen liegt, oder null. */
export function backupOf(harness, record = readRecord(harness)) {
  const dir = record?.aktiv && record.sicherung ? path.join(baseDir(harness), record.sicherung) : null;
  return dir && isDirectory(dir) ? dir : null;
}
