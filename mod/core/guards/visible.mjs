// Jede Arbeit ist sichtbar: Solange der Schalter „subagenten“ aus ist, startet kein Agent und kein Workflow, auch keiner, der nur liest (den Ablauf von super-board halten models/workflow.mjs und
// software/pre-tool.mjs mit demselben Satz an). Dazu „Alles anhalten“: Wem das gesagt wurde, gibt keine Aufträge, stellt keine Weckrufe und archiviert nichts, bis ein Mensch weiterlaufen lässt.
import { router } from "../models/router.mjs";
import { typeLine } from "../models/types.mjs";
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

/** Mit Model Router läuft jede Karte mit Modell und Aufwand ihrer Stufe, und die setzt der Harness nur beim Start ein: Eine weitere Karte geht darum nur an eine Bauer-Sitzung derselben Stufe. */
function nextCard(ctx, tool, given) {
  if (!/SendMessage$|send_message$/u.test(tool)) return null;
  const to = given.to ?? given.session_id;
  const message = String(given.message ?? "");
  const card = /^\s*Karte:\s*#?(\d+)/mu.exec(message)?.[1];
  const bauer = (entry) => (store.startedAs(entry) ?? store.givenType(entry)) === "bauer";
  const records = to && card ? store.remembered(ctx.harness) : [];
  const record = records.find((entry) => entry.app === to && entry.orchestrator);
  if (!record || !bauer(record)) return null;
  const cards = store.cardsOf(record);
  const stufe = typeLine(message)?.schwere ?? "mittel";
  if (!cards.length || cards.some((entry) => entry.nummer === Number(card)) || store.startedLevel(record) === stufe || !router(ctx, { projekt: cards[0].projekt }).an) return null;
  const fitting = records.filter((entry) => entry.orchestrator === record.orchestrator && entry.app && !entry.ende && bauer(entry) && store.startedLevel(entry) === stufe).map((entry) => entry.app);
  const line = stufe === "mittel" ? "„Agententyp: Bauer“" : `„Agententyp: Bauer (${stufe})“`;
  return `Der Model Router ist an: Karte ${card} hat die Stufe ${stufe}, diese Sitzung läuft mit der Stufe ${store.startedLevel(record)}. ${fitting.length ? `Schick sie an eine Bauer-Sitzung ihrer Stufe: ${fitting.join(", ")}.` : `Starte für sie eine Bauer-Sitzung (start_session mit ${line} und „Karte: #${card}“).`} Die Stufe steht in der Nachricht als „Agententyp: Bauer (leicht)“ oder „(schwer)“, bei mittlerer Schwere ohne Zusatz.`;
}

export async function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const tool = input.tool_name;
  const reader = AGENT.test(tool) && ctx.settings.regeln.leseagenten.includes(given.subagent_type);
  // Angehalten ist auch die Rollensitzung eines angehaltenen Orchestrators.
  if (ctx.session && !reader && !(tool === "ScheduleWakeup" && given.stop) && store.halted(ctx.harness, store.read(ctx.harness, ctx.session))) return { block: HALTED };
  const again = nextCard(ctx, tool, given);
  if (again) return { block: again };
  if (tool === "ScheduleWakeup" && ctx.session && !ctx.agent) await store.setWake(ctx.harness, ctx.session, given);
  if (!AGENT.test(tool) && tool !== "Workflow") return null;
  const stop = invisible(ctx, ctx.project);
  return stop ? { block: stop } : null;
}
