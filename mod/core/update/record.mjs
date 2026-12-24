// Was beim Einrichten festgehalten wurde (<Harness>/.rootwork-harness/install.json), auch für das, was später dazukommt: Projekte, Git-Hooks und Claude-Konten.
import path from "node:path";
import { isFile, readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { installFile } from "./place.mjs";

export const union = (...lists) => [...new Set(lists.flatMap((list) => list ?? []))];

/** Das Festgehaltene oder null, wenn hier nichts eingerichtet ist. Eine kaputte Datei wirft und wird nie überschrieben. */
export function readRecord(harness) {
  try { return readJson(installFile(harness)); }
  catch (error) { throw new HarnessError(`${installFile(harness)} lässt sich nicht lesen: ${error.message}. Es wurde nichts geändert.`, "INSTALL_KAPUTT"); }
}

/** Ändert das Festgehaltene unter einer Sperre. Ohne Einrichtung gibt es nichts festzuhalten; nur das Einrichten selbst legt die Datei an (`create`). */
export async function remember(harness, change, { create = false } = {}) {
  if (!create && !isFile(installFile(harness))) return;
  await withLock(path.join(runtimeDir(harness), "locks"), "install", () => {
    const before = readRecord(harness);
    const next = structuredClone(before) ?? { schema: 1 };
    change(next);
    if (JSON.stringify(next) !== JSON.stringify(before)) writeJson(installFile(harness), next);
  });
}
