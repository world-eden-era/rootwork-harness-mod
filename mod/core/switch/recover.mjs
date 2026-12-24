// Die Aufzeichnung der Umstellung fehlt, die Sicherung ist aber noch da: Hier wird sie aus dem neu gebaut, was dort liegt. Das geht nur, wenn jede Datei in genau einer Sicherung liegt; sonst müsste der
// Harness raten, welche gilt. Welche Einstellungen das Umstellen übernommen hatte, lässt sich nicht mehr sagen: Sie bleiben. Dieses Modul liest nur.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, isFile, isInside, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { hooksDir, reposOf } from "../update/repos.mjs";
import { strip } from "./old.mjs";
import { startsOld, worktreesOf } from "./parts.mjs";
import { backupsOf, baseDir, partsIn, SETTINGS_FILES, sha } from "./record.mjs";

/** Die Dateien unter einem Teil der Sicherung; ein Git-Repo zählt als eine. */
function filesUnder(backup, name) {
  const at = path.join(backup, ...name.split("/"));
  return isDirectory(at) && !name.endsWith(".git") ? fs.readdirSync(at).flatMap((inner) => filesUnder(backup, `${name}/${inner}`)) : [name];
}

function refuseDouble(harness, backups) {
  const seen = new Map();
  for (const backup of backups) for (const file of partsIn(backup).flatMap((name) => filesUnder(backup, name))) seen.set(file, [...(seen.get(file) ?? []), backup]);
  const double = [...seen].filter(([, dirs]) => dirs.length > 1);
  if (!double.length) return;
  const [[file, dirs]] = double;
  throw new HarnessError(`Die Aufzeichnung der Umstellung fehlt. Die Sicherung des alten Harness ist noch da, aber ${double.length === 1 ? "eine Datei liegt" : `${double.length} Dateien liegen`} dort mehrfach, zum Beispiel ${file} in ${dirs.join(" und ")}. Welche gilt, kannst nur du sagen; geändert wurde nichts. Verschieb die, die du nicht brauchst, an einen Ort außerhalb von ${baseDir(harness)} und ruf dann auf: ${terminalCommand(["umstellung", "zurueck"])}`, "SICHERUNG_MEHRFACH");
}

/** Die neu gebaute Aufzeichnung oder null, wenn keine Sicherung da ist. Wirft mit dem, was von Hand zu tun ist, wenn sich der Inhalt nicht eindeutig zuordnen lässt. */
export async function rebuilt(harness, settings) {
  const backups = backupsOf(harness, null);
  if (!backups.length) return null;
  refuseDouble(harness, backups);
  const record = { aktiv: true, zeit: new Date().toISOString(), dateien: [], aufrufe: [], statusZeilen: {}, einstellungen: [], gitHooks: [], umzuege: [], geblieben: [], arbeitskopien: [], sicherung: path.basename(backups.at(-1)), neuGebaut: true };
  const starts = startsOld(harness, (name) => backups.some((dir) => name && fs.existsSync(path.join(dir, name))));
  for (const backup of backups) {
    const sicherung = path.basename(backup);
    record.umzuege.push(...partsIn(backup).map((pfad) => ({ pfad, sicherung })));
    for (const datei of SETTINGS_FILES) {
      const copy = path.join(backup, datei);
      const change = strip(copy, settings, starts);
      if (!change) continue;
      record.aufrufe.push(...change.removed.map((call) => ({ datei, ...call })));
      if (change.statusLine) record.statusZeilen[datei] = change.statusLine;
      // Steht in der Datei noch genau das, was das Umstellen übrig ließ, kommt beim Zurück die Kopie selbst wieder, sonst nur die Aufrufe.
      const untouched = readText(path.join(harness, datei)) === `${JSON.stringify(change.next, null, 2)}\n`;
      const known = record.dateien.find((entry) => entry.datei === datei);
      if (known) known.nachher = null;
      else record.dateien.push({ datei, sicherung: path.join(sicherung, datei), vorher: sha(copy), nachher: untouched ? sha(path.join(harness, datei)) : null });
    }
    if (isFile(path.join(backup, ".git", "hooks", "pre-push.alter-harness"))) record.gitHooks.push(path.join(harness, ".git", "hooks", "pre-push"));
    if (isDirectory(path.join(backup, ".git"))) record.arbeitskopien.push(...(await worktreesOf(backup)).map((dir) => (isInside(dir, backup) ? path.join(harness, path.relative(backup, dir)) : dir)));
  }
  for (const repo of reposOf(harness, settings)) {
    const file = path.join(await hooksDir(repo) ?? repo, "pre-push");
    if (isFile(`${file}.alter-harness`) && !record.gitHooks.includes(file)) record.gitHooks.push(file);
  }
  return record;
}
