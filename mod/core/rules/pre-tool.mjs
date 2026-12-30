// Vor dem Start eines allgemeinen Agenten mit der Zeile „Agententyp: …“: Der Text dieser Rolle kommt in seinen Auftrag. Beim Start selbst (SubagentStart) nennt Claude nur die Art des Agenten,
// nicht seinen Auftrag (gemessen am 24.12.2026); starten mehrere zugleich, wäre dort nicht zu sagen, wer welche Rolle hat. Agenten des Harness haben ihren Text schon.
import { PLUGIN_NAME } from "../lib/root.mjs";
import { lineType } from "../models/pre-tool.mjs";
import { roleText } from "./text.mjs";

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const kind = String(given.subagent_type ?? "");
  const type = kind.startsWith(`${PLUGIN_NAME}:`) || ctx.settings.regeln.leseagenten.includes(kind) ? null : lineType(given.prompt);
  const text = type && roleText(type, ctx);
  return text && !given.prompt.includes(text) ? { updatedInput: { ...given, prompt: `${given.prompt.trimEnd()}\n\n${text}` } } : null;
}
