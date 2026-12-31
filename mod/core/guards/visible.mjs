// Jede Arbeit ist sichtbar: Solange der Schalter „subagenten“ aus ist, startet kein Agent und kein Workflow, auch keiner, der nur liest (den Ablauf von super-board halten models/workflow.mjs und
// software/pre-tool.mjs mit demselben Satz an). Dazu „Alles anhalten“: Wem das gesagt wurde, gibt keine Aufträge, stellt keine Weckrufe und archiviert nichts, bis ein Mensch weiterlaufen lässt.
import { effective } from "../lib/settings.mjs";
import * as store from "../sessions/store.mjs";

const AGENT = /^(Agent|Task)$/u;
const HALTED = "Angehalten: Der Mensch hat „Alles anhalten“ gesagt. Keine neuen Aufträge, keine Weckrufe und nichts archivieren. Halte deine Sitzungen mit stop_session an und sieh nach, ob jede steht. Weiter geht es erst, wenn der Mensch das sagt.";
const INVISIBLE = "Angehalten: Hier startet kein Agent und kein Workflow, auch keiner, der nur liest (die Einstellung „subagenten“ ist aus). Lies und such selbst. Rollen laufen hier als sichtbare Sitzungen: Starte Planer, Bauer, Tester und Prüfer mit start_session, eine Sitzung je Rolle, und gib ihnen weitere Karten mit SendMessage; wie der Auftrag aussieht, steht im Skill board-abarbeiten. Gibt es start_session hier nicht, kann nur der Mensch „Subagenten und Hintergrund-Abläufe erlauben“ einschalten.";

/** Der Satz, warum hier weder ein Agent noch ein Workflow startet, oder null. In einem Lauf ohne Bedienung gibt es keine sichtbaren Sitzungen. */
export function invisible(ctx, projekt) {
  if (ctx.env?.CLAUDE_CODE_SESSION_ATTENDED === "0") return null;
  return effective(ctx.settings, { projekt, sitzung: ctx.session }, "subagenten").wert === true ? null : INVISIBLE;
}

export async function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const tool = input.tool_name;
  const reader = AGENT.test(tool) && ctx.settings.regeln.leseagenten.includes(given.subagent_type);
  if (ctx.session && !reader && !(tool === "ScheduleWakeup" && given.stop) && store.read(ctx.harness, ctx.session)?.angehalten) return { block: HALTED };
  if (tool === "ScheduleWakeup" && ctx.session && !ctx.agent) await store.setWake(ctx.harness, ctx.session, given);
  if (!AGENT.test(tool) && tool !== "Workflow") return null;
  const stop = invisible(ctx, ctx.project);
  return stop ? { block: stop } : null;
}
