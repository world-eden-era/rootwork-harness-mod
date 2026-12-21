// Ein Programm ohne Shell starten und auf sein Ergebnis warten. Wirft nie wegen des Ausgangs: `code` ist die Zahl, null bei Abbruch; `missing` heißt, es gibt das Programm nicht.
// Claude wird unter Windows als claude.exe gestartet, nie über die Hülle .cmd (übernommen aus harness-core/execution/claude-executable.mjs).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const regularFile = (file) => { try { return fs.statSync(file).isFile() ? fs.realpathSync(file) : null; } catch { return null; } };

export function claudeProgram(env = process.env, platform = process.platform) {
  if (env.ROOTWORK_CLAUDE) return env.ROOTWORK_CLAUDE;
  if (platform !== "win32") return "claude";
  const native = (dir) => regularFile(path.join(dir, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"));
  for (const raw of String(env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    const dir = raw.trim().replace(/^"|"$/gu, "");
    if (!dir) continue;
    const found = regularFile(path.join(dir, "claude.exe")) ?? (regularFile(path.join(dir, "claude.cmd")) ? native(dir) : null);
    if (found) return found;
  }
  return "claude";
}

export function run(file, args, { cwd, env, input, timeoutMs = 60000, maxBytes = 32 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    const out = []; const err = [];
    let size = 0; let timedOut = false; let settled = false;
    const finish = (result) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), timedOut, missing: false, ...result }); } };
    const child = spawn(file, args, { cwd, env: env ?? process.env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    const collect = (list) => (chunk) => { size += chunk.length; if (size > maxBytes) child.kill(); else list.push(chunk); };
    child.stdout.on("data", collect(out));
    child.stderr.on("data", collect(err));
    child.on("error", (error) => finish({ code: null, missing: error.code === "ENOENT", error: error.message }));
    child.on("close", (code) => finish({ code }));
    child.stdin.on("error", () => { /* das Programm liest nichts */ });
    child.stdin.end(input ?? "");
  });
}
