// Vor dem Start eines allgemeinen Agenten mit der Zeile „Agententyp: …“: Der Text dieser Rolle kommt in seinen Auftrag. Beim Start selbst (SubagentStart) nennt Claude nur die Art des Agenten,
// nicht seinen Auftrag (gemessen am 24.12.2026); starten mehrere zugleich, wäre dort nicht zu sagen, wer welche Rolle hat. Agenten des Harness haben ihren Text schon.
// Vor dem Start einer eigenen Sitzung: Die ganze Antwortform kommt in ihren Auftrag, so wie sie an ihrem Ziel eingestellt ist. Agenten bekommen sie beim Start (form.mjs).
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { lineProject, lineType } from "../models/types.mjs";
import { answerForm, roleText } from "./text.mjs";

function order(given, ctx) {
  const prompt = String(given.prompt ?? "").trimEnd();
  if (!prompt) return null;
  const projekt = (given.cwd ? projectOf(ctx.harness, given.cwd) : null) ?? lineProject(prompt, ctx.settings) ?? ctx.project;
  const form = answerForm(ctx, { projekt });
  return form && !prompt.includes(form.split(/\r?\n/u)[0]) ? { updatedInput: { ...given, prompt: `${prompt}\n\n${form}` } } : null;
}

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  if (input.tool_name === "mcp__ccd_session__start_session") return order(given, ctx);
  const kind = String(given.subagent_type ?? "");
  const type = kind.startsWith(`${PLUGIN_NAME}:`) || ctx.settings.regeln.leseagenten.includes(kind) ? null : lineType(given.prompt);
  const text = type && roleText(type, ctx);
  return text && !given.prompt.includes(text) ? { updatedInput: { ...given, prompt: `${given.prompt.trimEnd()}\n\n${text}` } } : null;
}
