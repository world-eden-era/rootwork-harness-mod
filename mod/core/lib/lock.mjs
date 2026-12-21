// Eine Sperre je Schlüssel auf diesem Rechner, damit zwei Aufrufe nicht gleichzeitig dieselbe Karte oder Datei ändern. Übernommen und gekürzt aus dem alten Harness
// (harness-core/karten/direkt-sperre.mjs): ein Ordner, den genau ein Aufrufer anlegen kann (`mkdir` ist atomar); das Warten ist begrenzt; die Sperre eines abgebrochenen Aufrufs wird
// nach `staleMs` übernommen.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { HarnessError } from "./result.mjs";

const TAKEN = new Set(["EEXIST", "EPERM", "EBUSY"]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const lockPath = (dir, key) => path.join(dir, `${crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 32)}.lock`);

export async function withLock(dir, key, action, { waitMs = 20000, staleMs = 120000, pauseMs = 40 } = {}) {
  const lock = lockPath(dir, key);
  fs.mkdirSync(dir, { recursive: true });
  const end = Date.now() + waitMs;
  for (;;) {
    try { fs.mkdirSync(lock); break; }
    catch (error) {
      if (!TAKEN.has(error?.code)) throw new HarnessError(`Die Sperre ${lock} lässt sich nicht anlegen (${error.message}).`, "SPERRE");
    }
    let age = null;
    try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { /* inzwischen frei */ }
    if (age !== null && age > staleMs) {
      try { fs.rmSync(lock, { recursive: true, force: true }); } catch { /* der nächste Durchlauf versucht es wieder, bis die Zeit um ist */ }
    }
    if (Date.now() >= end) throw new HarnessError("Ein anderer Vorgang ändert gerade dasselbe. Es wurde nichts geschrieben; versuch es gleich noch einmal.", "BELEGT");
    await wait(pauseMs);
  }
  try { return await action(); }
  finally { try { fs.rmSync(lock, { recursive: true, force: true }); } catch { /* wird nach staleMs übernommen */ } }
}
