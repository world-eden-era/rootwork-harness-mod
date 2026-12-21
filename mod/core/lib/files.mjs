// Dateien lesen und ersetzen: JSON lesen ohne zu werfen, wenn die Datei fehlt; schreiben über eine Nebendatei, dann umbenennen, damit nie eine halbe Datei stehen bleibt.
// Das Umbenennen mit Wiederholung ist übernommen aus dem alten Harness (harness-core/execution/atomic-file.mjs): Unter Windows halten Virenscanner und Suchdienst eine Datei kurz fest.
import fs from "node:fs";
import path from "node:path";

const TRANSIENT_RENAME = new Set(["EACCES", "EBUSY", "EPERM"]);
const sleepCell = new Int32Array(new SharedArrayBuffer(4));

export function replaceFileSync(source, target, { platform = process.platform, renameSync = fs.renameSync } = {}) {
  const maxAttempts = platform === "win32" ? 12 : 1;
  let delay = 10;
  for (let attempt = 1; ; attempt += 1) {
    try { return renameSync(source, target); }
    catch (error) {
      if (attempt >= maxAttempts || !TRANSIENT_RENAME.has(error?.code)) throw error;
      Atomics.wait(sleepCell, 0, 0, delay);
      delay = Math.min(delay * 2, 250);
    }
  }
}

/** Text einer Datei oder null, wenn es sie nicht gibt; jeder andere Fehler wird geworfen. */
export function readText(file) {
  try { return fs.readFileSync(file, "utf8").replace(/^\uFEFF/u, ""); }
  catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

/** JSON einer Datei oder null, wenn es sie nicht gibt. Eine kaputte Datei wirft (nie als leer behandeln). */
export function readJson(file) {
  const text = readText(file);
  return text === null ? null : JSON.parse(text);
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const beside = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    fs.writeFileSync(beside, text);
    replaceFileSync(beside, file);
  } catch (error) {
    try { fs.rmSync(beside, { force: true }); } catch { /* die Nebendatei bleibt dann liegen, die Zieldatei ist heil */ }
    throw error;
  }
}

export const writeJson = (file, value) => writeText(file, `${JSON.stringify(value, null, 2)}\n`);

export function isFile(file) { try { return fs.statSync(file).isFile(); } catch { return false; } }
export function isDirectory(dir) { try { return fs.statSync(dir).isDirectory(); } catch { return false; } }

/** Der Pfad in einer Form, die sich vergleichen lässt (Windows: Groß- und Kleinschreibung und kurze Namen zählen nicht). */
export function comparable(target) {
  let full = path.resolve(target);
  try { full = fs.realpathSync.native(full); } catch { /* es gibt ihn noch nicht: der Pfad selbst zählt */ }
  return process.platform === "win32" ? full.toLowerCase() : full;
}

export function isInside(child, parent) {
  const relative = path.relative(comparable(parent), comparable(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
