// Was ein Agent beim Start bekommt (und wieder, wenn Claude seinen Verlauf zusammenfasst). Wer arbeitet: den Regelblock, den geltenden Weg mit Projekt und Karte und auf den Wegen von super-board die
// Regeln für Tester und Prüfer (Frage 43; das gilt auch für „workflow-subagent“: so startet super-board seine Tester und Prüfer im Normalfall). Wer nur liest: die Regeln fürs Lesen.
// Seine Rolle hat ein Agent des Harness schon als Anweisung. Ein allgemeiner Agent mit der Zeile „Agententyp: …“ bekommt sie in seinem Auftrag (pre-tool.mjs), denn dieser Aufruf hier kennt den
// Auftrag nicht (gemessen am 24.12.2026); nach dem Zusammenfassen steht er in seinem Protokoll.
import { lineType } from "../models/pre-tool.mjs";
import * as store from "../sessions/store.mjs";
import { placeLine, stateOf } from "./state.mjs";
import { checkerRules, roleText, rules, workRules } from "./text.mjs";

const again = (input, ctx) => (input.source === "compact" && !store.pluginType(input.agent_type) ? lineType(store.startPrompt(store.agentFile(input.transcript_path, ctx.agent))) : null);

export function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  const state = stateOf(ctx, record);
  const place = placeLine(ctx, record, state);
  if (ctx.settings.regeln.leseagenten.includes(input.agent_type)) return { context: [rules("readers.md"), place].filter(Boolean).join("\n\n") };
  const type = again(input, ctx);
  return { context: [workRules(ctx), place, type && roleText(type, ctx), checkerRules(state.weg.wert)].filter(Boolean).join("\n\n") };
}
