// Der Stand der Ersatzwelt liegt in GH_STANDIN/state.json. Gelesen wird ohne Sperre (geschrieben wird immer über eine Nebendatei), geändert nur hinter der Sperre:
// Mehrere Aufrufe laufen gleichzeitig, und ohne sie überschriebe einer den anderen.
import fs from "node:fs";
import path from "node:path";
import { writeJson } from "../../../mod/core/lib/files.mjs";

/** Ein Fehler, dessen Text so auf stderr gehört, wie er ist; `output` steht vorher auf stdout (wie bei gh api). */
export class GhError extends Error {
  constructor(message, { exit = 1, output = "" } = {}) {
    super(message);
    this.exit = exit;
    this.output = output;
  }
}

const STALE_MS = 120000;
const WAIT_MS = 300000;
const sleepCell = new Int32Array(new SharedArrayBuffer(4));
export const sleep = (ms) => Atomics.wait(sleepCell, 0, 0, ms);

export function standinDir(env = process.env) {
  if (!env.GH_STANDIN) throw new GhError("This is the local stand-in for gh, and GH_STANDIN is not set. Build a world with tests/stand-in/world.mjs and use its environment. Nothing was sent to GitHub.");
  return path.resolve(env.GH_STANDIN);
}

/** Liest den Stand; unter Windows ist die Datei während des Umbenennens kurz nicht zu öffnen. */
export function readState(dir) {
  const file = path.join(dir, "state.json");
  for (let attempt = 1; ; attempt += 1) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (error) {
      if (attempt >= 50 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) {
        if (error.code === "ENOENT") throw new GhError(`There is no state.json in ${dir}. Build a world with tests/stand-in/world.mjs first.`);
        throw error;
      }
      sleep(10);
    }
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === "EPERM"; }
}

/** Die Sperre ist ein Ordner. Liegen geblieben ist sie, wenn ihr Prozess nicht mehr läuft oder sie zu alt ist. */
function takeOver(lock) {
  let age;
  try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { return; }
  let pid = null;
  try { pid = Number(fs.readFileSync(path.join(lock, "pid"), "utf8")) || null; } catch { /* der Besitzer schreibt sie gerade */ }
  if (age <= STALE_MS && (pid === null || alive(pid))) return;
  // Erst umbenennen, dann löschen: So übernimmt nur einer.
  const gone = `${lock}.alt-${process.pid}-${Date.now()}`;
  try { fs.renameSync(lock, gone); } catch { return; }
  fs.rmSync(gone, { recursive: true, force: true });
}

export function locked(dir, fn) {
  const lock = path.join(dir, "state.lock");
  const deadline = Date.now() + WAIT_MS;
  let delay = 5;
  for (;;) {
    try { fs.mkdirSync(lock); break; }
    catch (error) {
      if (!["EEXIST", "EPERM", "EACCES"].includes(error.code)) throw error;
      if (Date.now() > deadline) throw new GhError(`The stand-in state is locked (${lock}). Another call hangs.`);
      takeOver(lock);
      sleep(delay + Math.floor(Math.random() * delay));
      delay = Math.min(delay * 2, 100);
    }
  }
  try {
    fs.writeFileSync(path.join(lock, "pid"), String(process.pid));
    return fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
}

/** Lesen, ändern, schreiben. Wirft `fn`, bleibt der alte Stand; was `fn.keep` vorher sichern will, ruft es selbst mit `save`. */
export function update(dir, fn) {
  return locked(dir, () => {
    const state = readState(dir);
    const save = () => writeJson(path.join(dir, "state.json"), state);
    const result = fn(state, save);
    save();
    return result;
  });
}

/** Eine Zeile je Aufruf. Zugangswerte werden nie geschrieben, lange Texte nur angeschnitten. */
export function logCall(dir, { account, cwd, args, exit, tokens = [] }) {
  const clean = args.map((arg) => {
    let value = String(arg);
    for (const token of tokens) if (token) value = value.split(token).join("***");
    value = value.replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)/gu, "***")
      .replace(/\b(authorization\s*[:=]\s*(?:token|bearer)?\s*)\S+/giu, "$1***").replace(/\b((?:token|password)=)\S+/giu, "$1***");
    return value.length > 300 ? `${value.slice(0, 300)}… (${value.length} Zeichen)` : value;
  });
  try { fs.appendFileSync(path.join(dir, "calls.jsonl"), `${JSON.stringify({ time: new Date().toISOString(), account, cwd, args: clean, exit })}\n`); }
  catch { /* das Protokoll darf einen Aufruf nie scheitern lassen */ }
}
