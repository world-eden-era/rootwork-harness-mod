// Freier und gesamter Arbeitsspeicher in GB, gemessen wie in harness-core/tools/measure.mjs des alten Harness; die Regel „nach dem Start bleibt die Untergrenze frei“
// aus harness-core/system/ram-floor.mjs. Für den Mac aus vm_stat (freie, inaktive und spekulative Seiten),
// weil os.freemem() dort die sofort wieder verwendbaren nicht mitzählt. Auf einem Mac noch nicht gemessen.
import { execFileSync } from "node:child_process";
import os from "node:os";

const gib = (bytes) => Math.round((bytes / 1024 ** 3) * 100) / 100;

export function macFreeBytes(vmStat) {
  const page = Number(/page size of (\d+) bytes/u.exec(vmStat)?.[1]);
  const pages = ["free", "inactive", "speculative"].reduce((sum, kind) => sum + Number(new RegExp(`Pages ${kind}:\\s+(\\d+)`, "u").exec(vmStat)?.[1] ?? 0), 0);
  return page * pages;
}

export function freeGb({ platform = process.platform, exec = execFileSync } = {}) {
  return gib(platform === "darwin" ? macFreeBytes(exec("vm_stat", { encoding: "utf8" })) : os.freemem());
}
export const totalGb = () => gib(os.totalmem());

/** Bleibt nach `needGb` mindestens die Untergrenze frei? `free` setzen nur Tests. */
export const hasRoomFor = ({ needGb = 0, floorGb, free = freeGb() }) => free - needGb >= floorGb;
