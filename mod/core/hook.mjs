#!/usr/bin/env node
// Der eine Einstieg für alle klassischen Hooks: `node hook.mjs`. Liest das Ereignis von Claude, sucht den Harness und schweigt außerhalb. Je Ereignis eine Liste von Modulen;
// jedes exportiert `handle(input, ctx)` und liefert null oder { block?, hint?, context?, updatedInput?, output? }. Die erste Sperre gewinnt, Hinweise und Kontext werden gesammelt.
// `tools`: nur bei diesen Werkzeugen laden. `outward`: schützt, was nach außen geht; wirft so ein Modul, wird angehalten statt durchgelassen. `name`: fällt es aus, erfährt die Sitzung das; sonst steht der Grund nur im Protokoll. `beside`: läuft auch neben dem alten Harness.
// `instead`: ruht nur, solange dieser eine Hook des alten Harness in der Sitzung wirklich läuft, der dasselbe tut.
// `raw`: bekommt das Werkzeug, wie es heißt; alle anderen sehen das Terminal der App und den Desktop Commander als das, was sie tun (lib/tools.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { comparable, isFile } from "./lib/files.mjs";
import { knownTool } from "./lib/tools.mjs";
import { findHarness, OLD_CARD_LOCK, oldHarnessActive, pluginRoot, projectOf, runtimeDir, version } from "./lib/root.mjs";
import { readSettings } from "./lib/settings.mjs";

const SHELL = /^(Bash|PowerShell|Monitor)$/u;
const FILES = /^(Read|Grep|Edit|MultiEdit|Write|NotebookEdit)$/u;
// Auch die Verbindungen zu Diensten (Vercel, Supabase, die Zusammenführ-Automatik der App) tragen etwas hinaus; welche, weiß release.mjs.
const OUTWARD = /^(Bash|PowerShell|Monitor|mcp__.*)$/u;
const START = /^(Agent|Task|mcp__ccd_session__start_session)$/u;
export const HANDLERS = {
  SessionStart: [
    // Zuerst: Ein Seitenchat erbt hier sein Projekt, und dessen Zugangs-Profil gilt dann schon beim Start.
    { file: "sessions/session-start.mjs", beside: true },
    { file: "profiles/session-start.mjs", beside: true },
    { file: "rules/session-start.mjs" },
    { file: "repo/session-start.mjs" },
    { file: "update/session-start.mjs", beside: true },
    { file: "system/session-start.mjs", beside: true },
  ],
  UserPromptSubmit: [{ file: "sessions/prompt.mjs", beside: true }, { file: "guards/unseen.mjs", instead: OLD_CARD_LOCK }, { file: "rules/prompt.mjs" }, { file: "rules/news.mjs" }],
  SubagentStart: [{ file: "rules/subagent-start.mjs" }],
  SubagentStop: [{ file: "sessions/subagent-stop.mjs", beside: true }],
  PreToolUse: [
    { file: "sessions/alive.mjs", beside: true },
    { file: "guards/github-delete.mjs", tools: OUTWARD, outward: true, beside: true },
    { file: "guards/release.mjs", tools: OUTWARD, outward: true, beside: true },
    { file: "guards/credentials.mjs", tools: new RegExp(`${SHELL.source}|${FILES.source}`, "u"), outward: true, beside: true },
    { file: "guards/privacy.mjs", tools: /^(Bash|PowerShell|Monitor|Read|Grep|Edit|MultiEdit|Write|NotebookEdit|WebFetch|mcp__.*)$/u, outward: true, beside: true, raw: true },
    { file: "guards/settings.mjs", tools: /^(Bash|PowerShell|Monitor|Edit|MultiEdit|Write)$/u, beside: true },
    // Vor der Arbeitsweg-Sperre: Wem der Inhalt seiner Karte nicht ankam, liest ihn, bevor alles Weitere geprüft wird.
    { file: "guards/card-read.mjs", tools: /^(Bash|PowerShell|Monitor|Edit|MultiEdit|Write|NotebookEdit|mcp__.*)$/u, name: "Die Sperre „Karte lesen“" },
    { file: "guards/way.mjs", tools: /^(Bash|PowerShell|Monitor|Edit|MultiEdit|Write|NotebookEdit|mcp__.*)$/u, name: "Die Arbeitsweg-Sperre", instead: OLD_CARD_LOCK },
    { file: "guards/visible.mjs", tools: /^(Agent|Task|Workflow|SendMessage|ScheduleWakeup|CronCreate|mcp__ccd_session__(start_session|hand_off_to_session)|mcp__ccd_session_mgmt__(send_message|archive_session))$/u, beside: true, raw: true },
    { file: "guards/memory.mjs", tools: /^(Bash|PowerShell|Monitor|mcp__ccd_session__start_session|mcp__Claude_Browser__preview_start)$/u, beside: true },
    // Was die Eingabe ändert, bekommt den Aufruf, wie er ist.
    { file: "models/pre-tool.mjs", tools: START, beside: true, raw: true },
    { file: "models/workflow.mjs", tools: /^Workflow$/u, beside: true, raw: true },
    { file: "profiles/pre-tool.mjs", tools: /^PowerShell$/u, beside: true, raw: true },
    { file: "sessions/pre-tool.mjs", tools: /^(Bash|PowerShell)$/u, beside: true, raw: true },
    { file: "software/pre-tool.mjs", tools: /^(Bash|PowerShell)$/u, beside: true, raw: true },
    { file: "rules/pre-tool.mjs", tools: START, raw: true },
    { file: "rules/agent-role.mjs" },
  ],
  PostToolUse: [{ file: "guards/outgoing.mjs", tools: /^(Bash|PowerShell)$/u, beside: true }, { file: "projects/post-tool.mjs", tools: /^(Bash|PowerShell)$/u, beside: true }],
  Stop: [{ file: "guards/way-stop.mjs", instead: OLD_CARD_LOCK }, { file: "repo/stop.mjs" }],
  SessionEnd: [{ file: "sessions/session-end.mjs", beside: true }],
};

/** Die Antwortform kommt mit einem eigenen Aufruf („hook.mjs antwortform“), damit sie nicht mit den übrigen Texten zusammen über die Grenze von Claude gerät (rules/form.mjs). */
export const FORM_HANDLERS = { SessionStart: [{ file: "rules/form.mjs" }], SubagentStart: [{ file: "rules/form.mjs" }] };
/** Aus demselben Grund hat der Inhalt der Karte seinen eigenen Aufruf („hook.mjs karte“, rules/card.mjs). */
export const CARD_HANDLERS = { SessionStart: [{ file: "rules/card.mjs" }] };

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
  // Fasst Claude den Verlauf eines Unteragenten zusammen, kommt dafür ein Sitzungsstart mit dessen Kennung (gemessen am 24.12.2026): Er bekommt das eines Agenten, und die Sitzung bleibt unberührt.
  const list = handlers[event === "SessionStart" && input.agent_id ? "SubagentStart" : event];
  const cwd = input.cwd || process.cwd();
  // Wechselt eine Sitzung des Harness in einen Ordner außerhalb, gelten ihre Sperren weiter; eine Sitzung, die außerhalb begonnen hat, geht ihn nichts an.
  const harness = findHarness({ cwd, env, root }) ?? (env.CLAUDE_PROJECT_DIR ? findHarness({ cwd: env.CLAUDE_PROJECT_DIR, env, root }) : null);
  if (!harness || !list) return null;
  let settings;
  try { settings = readSettings(harness); }
  catch (error) { logError(harness, "Einstellungen", error); const { withDefaults } = await import("./lib/settings.mjs"); settings = withDefaults({}); }
  const old = oldHarnessActive(harness);
  // Die alten Hooks stehen in den Einstellungen des Harness-Ordners; in einer Sitzung, die in einem Projekt begonnen hat, laufen sie nicht.
  const replaced = (script) => old && (!env.CLAUDE_PROJECT_DIR || comparable(env.CLAUDE_PROJECT_DIR) === comparable(harness)) && oldHarnessActive(harness, script);
  // Läuft die Sitzung im Ordner des Harness, gilt das Projekt, das für sie gewählt ist (sessions/kind.mjs).
  const projectAt = (dir) => projectOf(harness, dir) ?? settings.sitzungen[input.session_id]?.projekt ?? null;
  const ctx = { harness, cwd, env, settings, pluginRoot: root, version: version(), session: input.session_id ?? null, agent: input.agent_id ?? null, agentType: input.agent_type ?? null, project: projectAt(cwd), oldHarness: old, booking: {} };
  const hints = []; const contexts = [];
  let updatedInput = null; let toolInput = input.tool_input;
  for (const entry of list) {
    const seen = entry.raw ? { name: input.tool_name, input: toolInput, cwd: null } : knownTool(input.tool_name, toolInput);
    if (entry.tools && !entry.tools.test(seen.name ?? "")) continue;
    if (entry.instead ? replaced(entry.instead) : old && !entry.beside) continue;
    const file = path.join(root, "core", ...entry.file.split("/"));
    let answer = null;
    try {
      if (!isFile(file)) { if (entry.outward && env.ROOTWORK_HARNESS_DEV !== "1") throw new Error("Datei fehlt"); continue; }
      answer = await (await load(file)).handle({ ...input, tool_name: seen.name, tool_input: seen.input }, seen.cwd ? { ...ctx, cwd: seen.cwd, project: projectAt(seen.cwd) } : ctx);
    } catch (error) {
      logError(harness, entry.file, error);
      if (entry.outward) return deny(event, BROKEN);
      if (entry.name) hints.push(`${entry.name} ist abgebrochen und prüft diesen Schritt nicht. Sag das dem Menschen; der Grund steht in runtime/harness/log/hooks.log.`);
      continue;
    }
    if (!answer) continue;
    if (answer.block) return deny(event, answer.block);
    if (answer.hint) hints.push(answer.hint);
    if (answer.context) contexts.push(answer.context);
    if (answer.updatedInput) { updatedInput = answer.updatedInput; toolInput = answer.updatedInput; }
  }
  // Erst wenn keine Sperre angehalten hat, ist das Ja der Person verbraucht (guards/approval.mjs, ask).
  try {
    const spent = await ctx.booking.run?.();
    if (spent) return deny(event, spent);
  } catch (error) { logError(harness, "Freigabe buchen", error); return deny(event, BROKEN); }
  // Eine geänderte Eingabe gilt auch ohne „allow“ (gemessen am 21.12.2026 mit claude -p); mit „allow“ entfiele die Rückfrage der App.
  const text = [...contexts, ...hints].join("\n\n");
  if (!text && !updatedInput) return null;
  if (event === "Stop" || event === "SessionEnd") return text ? { systemMessage: text } : null;
  return { hookSpecificOutput: { hookEventName: event, ...(text ? { additionalContext: text } : {}), ...(updatedInput ? { updatedInput } : {}) } };
}

const BROKEN = "Eine Schutzprüfung des Harness ist abgebrochen, darum wird dieser Schritt nicht ausgeführt. Der Grund steht in runtime/harness/log/hooks.log.";
function deny(event, reason) {
  if (event === "PreToolUse") return { hookSpecificOutput: { hookEventName: event, permissionDecision: "deny", permissionDecisionReason: reason } };
  return { decision: "block", reason };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const answer = await handle(JSON.parse(fs.readFileSync(0, "utf8")), { handlers: { antwortform: FORM_HANDLERS, karte: CARD_HANDLERS }[process.argv[2]] ?? HANDLERS });
    // Ein Gang zu GitHub, auf den ein Modul nicht länger gewartet hat, hielte sonst den ganzen Hook auf.
    process.stdout.write(answer ? JSON.stringify(answer) : "", () => process.exit(0));
  } catch { /* Eine unlesbare Eingabe stört die Sitzung nie. */ }
}
