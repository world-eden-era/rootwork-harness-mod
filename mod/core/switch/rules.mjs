// „umstellung regeln“: die eigenen Regeldateien des alten Harness und seine Rollentabelle als Kopie holen, auf das Wort des Menschen. Der alte bleibt, wie er ist, und überschrieben wird nichts.
import fs from "node:fs";
import path from "node:path";
import { writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { compareOld } from "./compare.mjs";
import { readRecord, recordFile } from "./record.mjs";

/** Kopiert, was es hier noch nicht gibt, und gibt die Pfade von der Wurzel aus zurück. `old` ist der alte Harness (findOld). */
export function takeRules(ctx, old) {
  const { harness } = ctx;
  if (old.ort === "hier") throw new HarnessError(`Der alte Harness liegt noch in diesem Ordner, und seine Regeln gelten hier weiter. Stell zuerst um, danach holt dieser Befehl sie: ${terminalCommand(["umstellung", "einschalten"])}`, "ERST_UMSTELLEN");
  const files = compareOld(old.ordner, ctx).weg.filter((entry) => entry.art === "regeln").map((entry) => entry.datei);
  // Zuerst festhalten: Was auch in der Sicherung liegt, hielte die Selbstprüfung sonst für einen Teil des alten Harness, der zurückgekommen ist.
  const record = files.length && old.ort === "sicherung" ? readRecord(harness) : null;
  if (record) writeJson(recordFile(harness), { ...record, uebernommen: [...new Set([...record.uebernommen, ...files])] });
  for (const file of files) {
    const to = path.join(harness, ...file.split("/"));
    try {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(old.ordner, ...file.split("/")), to, fs.constants.COPYFILE_EXCL);
    } catch (error) { throw new HarnessError(`${file} ließ sich nicht aus ${old.ordner} kopieren (${error.code ?? error.message}). Behebe das und ruf den Befehl noch einmal auf; was schon da ist, bleibt.`, "REGELN_KOPIE"); }
  }
  return files;
}
