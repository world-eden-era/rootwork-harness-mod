// Ein Workflow startet seine Agenten ohne das Agent-Werkzeug; pre-tool.mjs sieht deren Auftrag nie. Steht darin die Zeile „Agententyp: …“, bekommt so ein Agent den Text seiner Rolle vor seinem
// ersten Werkzeug: Erst dann gibt es sein Protokoll (gemessen am 24.12.2026). Nachgesehen wird je Agent einmal.
import { lineType } from "../models/pre-tool.mjs";
import * as store from "../sessions/store.mjs";
import { roleText } from "./text.mjs";

const LIMIT = 100;

export async function handle(input, ctx) {
  if (!ctx.agent || !ctx.session || store.pluginType(ctx.agentType) || ctx.settings.regeln.leseagenten.includes(ctx.agentType)) return null;
  if (store.read(ctx.harness, ctx.session)?.gesehen?.includes(ctx.agent)) return null;
  const prompt = store.startPrompt(store.agentFile(input.transcript_path, ctx.agent));
  if (!prompt) return null;
  await store.update(ctx.harness, ctx.session, (entry) => { entry.gesehen = [ctx.agent, ...(entry.gesehen ?? [])].slice(0, LIMIT); });
  const type = lineType(prompt);
  const text = type && roleText(type, ctx);
  // Protokoll und Datei können verschiedene Zeilenenden haben; die erste Zeile genügt.
  return text && !prompt.includes(text.split(/\r?\n/u)[0]) ? { context: text } : null;
}
