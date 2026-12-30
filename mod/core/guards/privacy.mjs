// Datenschutz: Geschützte Quellen liest nur die Anmeldung der Firma. Die Prüfung selbst steht in core/privacy/guard.mjs; ohne Quellenliste schweigt sie.
import { knownTool } from "../lib/tools.mjs";
import { simpleForms } from "./mentions.mjs";

// Eine Nachricht an eine andere Sitzung liest keine Quelle.
const MESSAGE = /^(?:SendMessage|mcp__(?:ccd_session_mgmt|ccd_session|claude-code-remote)__send_message)$/u;

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.datenschutz;
  if (level === "aus" || MESSAGE.test(input.tool_name ?? "")) return null;
  // Eine Quelle, die ein Befehl nur in einem Text nennt, erreicht er nicht.
  const command = input.tool_input?.command;
  const named = typeof command === "string" ? simpleForms(command, knownTool(input.tool_name, input.tool_input).name)?.named : null;
  const result = await (await import("../privacy/guard.mjs")).handle(named ? { ...input, tool_input: { ...input.tool_input, command: named } } : input, ctx);
  return level === "hinweis" && result?.block ? { hint: result.block } : result ?? null;
}
