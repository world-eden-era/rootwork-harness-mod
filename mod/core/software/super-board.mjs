// super-board in der festen Fassung: laden, Prüfsumme prüfen, sein eigenes get.sh in ein Projekt schreiben lassen. Übernommen aus dem alten
// Setup-Programm (Fassung und Prüfsumme aus der Liste der Fremdpakete, der Aufruf von get.sh aus legeSuperBoardAn).
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { run } from "../lib/exec.mjs";
import { isFile, replaceFileSync } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

export const SUPER_BOARD = Object.freeze({
  version: "3.3.0",
  commit: "d0b7d5a6850614ca809477c1af43d5d7da408726",
  url: "https://codeload.github.com/EricTechPro/super-board/tar.gz/d0b7d5a6850614ca809477c1af43d5d7da408726",
  sha256: "8159c021c6c51ab32e710cd15c09562311fa3daae887a7a9b8cf1702c6dcce3e",
});
export const VERSION_FILE = ".claude/skills/super-board/VERSION";

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

// Wie lange Laden und get.sh je dauern dürfen.
const deadline = (ctx) => (value(ctx.settings, "fristen.softwareSek") ?? 600) * 1000;

async function download(url, ms) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

/** Die geprüfte Datei der Fassung im Harness-Ordner; geladen wird nur, wenn sie fehlt oder nicht stimmt. */
export async function archive(ctx) {
  const pin = ctx.superBoard?.pin ?? SUPER_BOARD;
  const file = path.join(runtimeDir(ctx.harness), "super-board", `${pin.commit}.tar.gz`);
  if (isFile(file) && sha256(fs.readFileSync(file)) === pin.sha256) return file;
  let data;
  try { data = await (ctx.superBoard?.download ?? download)(pin.url, deadline(ctx)); }
  catch (error) { throw new HarnessError(`super-board lässt sich gerade nicht laden (${error.message}). Prüf die Verbindung und versuch es noch einmal.`, "LADEN"); }
  if (sha256(data) !== pin.sha256) throw new HarnessError("Die geladene Datei von super-board hat nicht die erwartete Prüfsumme. Es wurde nichts eingerichtet.", "PRUEFSUMME");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, data);
  replaceFileSync(`${file}.tmp`, file);
  return file;
}

/** Eine Datei aus der obersten Ebene eines .tar.gz (GitHub packt alles in einen Ordner). */
function member(file, name) {
  const tar = gunzipSync(fs.readFileSync(file));
  const field = (at, from, length) => tar.toString("utf8", at + from, at + from + length).replace(/\0[\s\S]*$/u, "");
  for (let at = 0; at + 512 <= tar.length && field(at, 0, 100);) {
    const size = parseInt(field(at, 124, 12).trim() || "0", 8);
    const parts = field(at, 0, 100).split("/");
    if (parts.length === 2 && parts[1] === name) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** Unter Windows die Git-Bash, nie die Bash von Windows selbst. */
export function bashProgram(env) {
  if (process.platform !== "win32") return "bash";
  const set = env.CLAUDE_CODE_GIT_BASH_PATH;
  return [env.GIT_BASH, set && path.win32.basename(set).toLowerCase() === "bash.exe" ? set : null, "C:\\Program Files\\Git\\bin\\bash.exe"]
    .find((file) => file && isFile(file)) ?? null;
}

const bashPath = (file) => process.platform === "win32" ? file.replace(/^([A-Za-z]):/u, (_, drive) => `/${drive.toLowerCase()}`).replaceAll("\\", "/") : file;

/** Was get.sh braucht und hier fehlt. */
export async function missingTools(env) {
  const bash = bashProgram(env);
  if (!bash) return ["Git für Windows (Git Bash)"];
  const check = 'for t in curl tar; do command -v "$t" >/dev/null 2>&1 || echo "$t"; done; python3 -c "" >/dev/null 2>&1 || echo python3';
  const result = await run(bash, [process.platform === "win32" ? "-lc" : "-c", check], { env });
  if (result.missing) return ["bash"];
  return result.stdout.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** Lässt get.sh der festen Fassung in den Projektordner schreiben. */
export async function install(ctx, dir, env) {
  const file = await archive(ctx);
  const script = member(file, "get.sh");
  if (!script) throw new HarnessError("In der Datei von super-board fehlt das Einrichtungsprogramm get.sh.", "ARCHIV");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rootwork-super-board-"));
  try {
    const target = path.join(scratch, "get.sh");
    fs.writeFileSync(target, script);
    const pin = ctx.superBoard?.pin ?? SUPER_BOARD;
    // Ist SUPER_BOARD_TARBALL gesetzt, nimmt get.sh genau diese geprüfte Datei statt etwas aus dem Netz.
    const result = await run(bashProgram(env), [bashPath(target), "--ref", pin.commit, "--target", bashPath(dir)],
      { cwd: dir, env: { ...env, SUPER_BOARD_TARBALL: pathToFileURL(file).href }, timeoutMs: deadline(ctx) });
    if (result.code !== 0 || result.timedOut) {
      const tail = `${result.stdout}\n${result.stderr}`.trim().split(/\r?\n/u).slice(-4).join(" | ");
      throw new HarnessError(`super-board ließ sich nicht einrichten: ${result.timedOut ? "es hat zu lange gedauert" : tail}`, "GET_SH");
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
