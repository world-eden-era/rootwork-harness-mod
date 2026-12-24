// super-board in der festen Fassung: laden, Prüfsumme prüfen, sein eigenes get.sh in ein Projekt schreiben lassen. Übernommen aus dem alten
// Setup-Programm (Fassung und Prüfsumme aus der Liste der Fremdpakete, der Aufruf von get.sh aus legeSuperBoardAn).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../lib/exec.mjs";
import { isFile } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { archive, deadline, member } from "./packs.mjs";

export const SUPER_BOARD = Object.freeze({
  name: "super-board",
  version: "3.3.0",
  commit: "d0b7d5a6850614ca809477c1af43d5d7da408726",
  url: "https://codeload.github.com/EricTechPro/super-board/tar.gz/d0b7d5a6850614ca809477c1af43d5d7da408726",
  sha256: "8159c021c6c51ab32e710cd15c09562311fa3daae887a7a9b8cf1702c6dcce3e",
});
export const VERSION_FILE = ".claude/skills/super-board/VERSION";

export const pinOf = (ctx) => ctx.superBoard?.pin ?? SUPER_BOARD;

/** Unter Windows die Git-Bash, nie die Bash von Windows selbst. */
export function bashProgram(env) {
  if (process.platform !== "win32") return "bash";
  const set = env.CLAUDE_CODE_GIT_BASH_PATH;
  return [env.GIT_BASH, set && path.win32.basename(set).toLowerCase() === "bash.exe" ? set : null, "C:\\Program Files\\Git\\bin\\bash.exe", env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "Git", "bin", "bash.exe")]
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

/** Lässt get.sh der festen Fassung in den Projektordner schreiben. Die Zusatz-Skills holt es dabei nicht: Das täte es über npx in einer beliebigen Fassung (siehe helpers.mjs). */
export async function install(ctx, dir, env) {
  const pin = pinOf(ctx);
  const file = await archive(ctx, pin);
  const script = member(file, "get.sh");
  if (!script) throw new HarnessError("In der Datei von super-board fehlt das Einrichtungsprogramm get.sh.", "ARCHIV");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rootwork-super-board-"));
  try {
    const target = path.join(scratch, "get.sh");
    fs.writeFileSync(target, script);
    // Ist SUPER_BOARD_TARBALL gesetzt, nimmt get.sh genau diese geprüfte Datei statt etwas aus dem Netz.
    const result = await run(bashProgram(env), [bashPath(target), "--ref", pin.commit, "--no-helper-skills", "--target", bashPath(dir)],
      { cwd: dir, env: { ...env, SUPER_BOARD_TARBALL: pathToFileURL(file).href }, timeoutMs: deadline(ctx) });
    if (result.code !== 0 || result.timedOut) {
      const tail = `${result.stdout}\n${result.stderr}`.trim().split(/\r?\n/u).slice(-4).join(" | ");
      throw new HarnessError(`super-board ließ sich nicht einrichten: ${result.timedOut ? "es hat zu lange gedauert" : tail}`, "GET_SH");
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
