#!/usr/bin/env node
// Der eine Einstieg für alle klassischen Hooks: `node hook.mjs`. Liest das Ereignis von Claude, sucht den Harness und schweigt außerhalb. Je Ereignis eine Liste von Modulen;
// jedes exportiert `handle(input, ctx)` und liefert null oder { block?, hint?, context?, updatedInput?, output? }. Die erste Sperre gewinnt, Hinweise und Kontext werden gesammelt.
// `tools`: nur bei diesen Werkzeugen laden. `outward`: schützt, was nach außen geht; wirft so ein Modul, wird angehalten statt durchgelassen. `beside`: läuft auch neben dem alten Harness.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isFile } from "./lib/files.mjs";
import { findHarness, oldHarnessActive, pluginRoot, projectOf, runtimeDir, version } from "./lib/root.mjs";
import { readSettings } from "./lib/settings.mjs";

const SHELL = /^(Bash|PowerShell|Monitor)$/u;
const FILES = /^(Read|Grep|Edit|MultiEdit|Write|NotebookEdit)$/u;
const START = /^(Agent|Task|mcp__ccd_session__start_session)$/u;
export const HANDLERS = {
  SessionStart: [
    { file: "profiles/session-start.mjs", beside: true },
    { file: "sessions/session-start.mjs", beside: true },
    { file: "rules/session-start.mjs" },
    { file: "repo/session-start.mjs" },
    { file: "update/session-start.mjs", beside: true },
  ],
  UserPromptSubmit: [{ file: "rules/prompt.mjs" }],
  SubagentStart: [{ file: "rules/subagent-start.mjs" }],
  PreToolUse: [
    { file: "guards/github-delete.mjs", tools: SHELL, outward: true },
    { file: "guards/release.mjs", tools: SHELL, outward: true },
    { file: "guards/credentials.mjs", tools: new RegExp(`${SHELL.source}|${FILES.source}`, "u"), outward: true },
    { file: "guards/privacy.mjs", tools: /^(Bash|PowerShell|Monitor|Read|Grep|Edit|MultiEdit|Write|NotebookEdit|WebFetch|mcp__.*)$/u, outward: true },
    { file: "guards/settings.mjs", tools: /^(Bash|PowerShell|Monitor|Edit|MultiEdit|Write)$/u, beside: true },
    { file: "guards/way.mjs", tools: /^(Bash|PowerShell|Edit|MultiEdit|Write|NotebookEdit)$/u },
    { file: "guards/memory.mjs", tools: /^(Bash|PowerShell|Monitor|mcp__ccd_session__start_session|mcp__Claude_Browser__preview_start)$/u },
    { file: "models/pre-tool.mjs", tools: START, beside: true },
    { file: "profiles/pre-tool.mjs", tools: /^PowerShell$/u, beside: true },
  ],
  Stop: [{ file: "repo/stop.mjs" }],
  SessionEnd: [{ file: "sessions/session-end.mjs", beside: true }],
};

export function logError(harness, where, error) {
  try {
    const file = path.join(runtimeDir(harness), "log", "hooks.log");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, `${file}.alt`);
    fs.appendFileSync(file, `${new Date().toISOString()} ${where}: ${String(error?.stack ?? error).split("\n").slice(0, 3).join(" | ")}\n`);
  } catch { /* das Protokoll darf nie stören */ }
}

/** Führt die Module eines Ereignisses aus und fügt ihre Antworten zusammen. `load` ist für Tests ersetzbar. */
export async function handle(input, { env = process.env, handlers = HANDLERS, load = (file) => import(pathToFileURL(file).href), root = pluginRoot } = {}) {
  const event = input.hook_event_name;
  const cwd = input.cwd || process.cwd();
  const harness = findHarness({ cwd, env, root });
  if (!harness || !handlers[event]) return null;
  let settings;
  try { settings = readSettings(harness); }
  catch (error) { logError(harness, "Einstellungen", error); const { withDefaults } = await import("./lib/settings.mjs"); settings = withDefaults({}); }
  const old = oldHarnessActive(harness);
  const ctx = { harness, cwd, env, settings, pluginRoot: root, version: version(), session: input.session_id ?? null, project: projectOf(harness, cwd), oldHarness: old };
  const hints = []; const contexts = [];
  let updatedInput = null; let toolInput = input.tool_input;
  for (const entry of handlers[event]) {
    if (entry.tools && !entry.tools.test(input.tool_name ?? "")) continue;
    if (old && !entry.beside) continue;
    const file = path.join(root, "core", ...entry.file.split("/"));
    let answer = null;
    try {
      if (!isFile(file)) { if (entry.outward && env.ROOTWORK_HARNESS_DEV !== "1") throw new Error("Datei fehlt"); continue; }
      answer = await (await load(file)).handle({ ...input, tool_input: toolInput }, ctx);
    } catch (error) {
      logError(harness, entry.file, error);
      if (entry.outward) return deny(event, "Eine Schutzprüfung des Harness ist abgebrochen, darum wird dieser Schritt nicht ausgeführt. Der Grund steht in runtime/harness/log/hooks.log.");
      continue;
    }
    if (!answer) continue;
    if (answer.block) return deny(event, answer.block);
    if (answer.hint) hints.push(answer.hint);
    if (answer.context) contexts.push(answer.context);
    if (answer.updatedInput) { updatedInput = answer.updatedInput; toolInput = answer.updatedInput; }
  }
  // Eine geänderte Eingabe gilt auch ohne „allow“ (gemessen am 21.12.2026 mit claude -p); mit „allow“ entfiele die Rückfrage der App.
  const text = [...contexts, ...hints].join("\n\n");
  if (!text && !updatedInput) return null;
  if (event === "Stop" || event === "SessionEnd") return text ? { systemMessage: text } : null;
  return { hookSpecificOutput: { hookEventName: event, ...(text ? { additionalContext: text } : {}), ...(updatedInput ? { updatedInput } : {}) } };
}

function deny(event, reason) {
  if (event === "PreToolUse") return { hookSpecificOutput: { hookEventName: event, permissionDecision: "deny", permissionDecisionReason: reason } };
  return { decision: "block", reason };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const answer = await handle(JSON.parse(fs.readFileSync(0, "utf8")));
    if (answer) process.stdout.write(JSON.stringify(answer));
  } catch { /* Eine unlesbare Eingabe stört die Sitzung nie. */ }
}
