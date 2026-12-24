// Ein Ereignis auf dem echten Weg: durch hook.mjs mit allen Modulen, die dort stehen. Ersetzt ist nur gh (cards-helpers.mjs); dazu kommen die Abfragen, die nur die Kartensperre stellt.
import { handle } from "../mod/core/hook.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { source } from "./helpers.mjs";

const REPO = "acme/alpha";

/** Was die Sperre über Kennungen und zusammengeführte Pull Requests fragt; `github.merged` nennt diese. */
function withLookups(github) {
  const { gh } = github;
  const issue = (nummer) => ({ number: nummer, repository: { nameWithOwner: REPO } });
  github.gh = async (args, options = {}) => {
    if (args[0] === "pr" && args[1] === "list") { github.calls.push(args.join(" ")); return JSON.stringify(github.merged ?? []); }
    if (args[1] !== "graphql" || !options.input.includes("... on ProjectV2Item{")) return gh(args, options);
    github.calls.push("node");
    if (github.offline) throw new HarnessError("GitHub ist gerade nicht erreichbar.", "KEIN_NETZ");
    const [, kind, nummer] = /^(I|IT)_(\d+)$/u.exec(JSON.parse(options.input).variables.id) ?? [];
    if (!github.issues.has(Number(nummer))) throw new HarnessError("Das gibt es auf GitHub nicht, oder dein Konto darf es nicht sehen.", "NICHT_DA");
    const node = kind === "I" ? issue(Number(nummer)) : { project: { field: structuredClone(github.boards[0].field) }, content: issue(Number(nummer)) };
    return JSON.stringify({ data: { node } });
  };
  github.lookups = true;
}

/** `ask` schickt einen Werkzeugaufruf durch den Hook und gibt den Grund zurück, aus dem er angehalten wird, sonst null; `event` gibt die ganze Antwort eines beliebigen Ereignisses zurück. */
export function hooked(s, { env = {} } = {}) {
  if (!s.github.lookups) withLookups(s.github);
  const load = async (file) => { const found = await import(new URL(`file:///${file.replaceAll("\\", "/")}`)); return { handle: (input, ctx) => found.handle(input, Object.assign(ctx, { gh: s.github.gh })) }; };
  const event = (name, input = {}, { cwd = s.dir, sitzung = "s-1", agent, typ } = {}) => handle(
    { hook_event_name: name, session_id: sitzung, cwd, ...(agent ? { agent_id: agent } : {}), ...(typ ? { agent_type: typ } : {}), ...input },
    { env: { ...s.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: s.harness, ...env }, root: source, load },
  );
  const tool = async (tool_name, tool_input, who) => (await event("PreToolUse", { tool_name, tool_input }, who))?.hookSpecificOutput ?? null;
  const ask = async (tool_name, tool_input, who) => (await tool(tool_name, tool_input, who))?.permissionDecisionReason ?? null;
  return {
    event, tool, ask,
    bash: (command, who) => ask("Bash", { command }, who),
    power: (command, who) => ask("PowerShell", { command }, who),
    write: (file_path, who) => ask("Write", { file_path, content: "x" }, who),
    stop: async (text = "Hier ist die Antwort.", who) => event("Stop", { last_assistant_message: text }, who),
    prompt: (text = "Mach weiter.", who) => event("UserPromptSubmit", { prompt: text }, who),
  };
}
