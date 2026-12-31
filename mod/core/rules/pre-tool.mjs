// Vor dem Start eines allgemeinen Agenten mit der Zeile „Agententyp: …“: Der Text dieser Rolle kommt in seinen Auftrag. Beim Start selbst (SubagentStart) nennt Claude nur die Art des Agenten,
// nicht seinen Auftrag (gemessen am 24.12.2026); starten mehrere zugleich, wäre dort nicht zu sagen, wer welche Rolle hat. Agenten des Harness haben ihren Text schon.
// Vor dem Start einer eigenen Sitzung: Die ganze Antwortform kommt in ihren Auftrag, so wie sie an ihrem Ziel eingestellt ist. Agenten bekommen sie beim Start (form.mjs). Der Auftrag an eine Rollensitzung
// bekommt dazu die Kennung ihres Orchestrators.
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { effective } from "../lib/settings.mjs";
import { lineProject, lineType, withoutLeader } from "../models/types.mjs";
import * as store from "../sessions/store.mjs";
import { answerForm, roleText } from "./text.mjs";

const ROLES = ["planer", "bauer", "tester", "pruefer"];

/** Die Kennung ist die, die SendMessage annimmt; eine Rollensitzung, die selbst startet, gibt die ihres Orchestrators weiter. Ohne Kennung kommt keine Zeile, und eine selbst geschriebene fällt weg. */
function withLeader(prompt, ctx, projekt) {
  const bare = withoutLeader(prompt).trimEnd();
  const leader = ROLES.includes(lineType(prompt)) ? store.read(ctx.harness, ctx.session)?.orchestrator ?? store.appOf(ctx.env) : null;
  if (!leader) return bare;
  const todo = effective(ctx.settings, { sitzung: ctx.session, projekt }, "rueckmeldung").wert
    ? "Schick ihm am Ende mit SendMessage denselben vollen Bericht, den du an die Karte schreibst; für die Arbeit zählt der an der Karte."
    : "Rückmeldung: aus. Dein Bericht steht nur an der Karte.";
  return `${bare}\n\nOrchestrator: ${leader} (vom Harness gesetzt). ${todo}`;
}

function order(given, ctx) {
  const prompt = String(given.prompt ?? "").trimEnd();
  if (!prompt) return null;
  const projekt = (given.cwd ? projectOf(ctx.harness, given.cwd) : null) ?? lineProject(prompt, ctx.settings) ?? ctx.project;
  const own = withLeader(prompt, ctx, projekt);
  const form = answerForm(ctx, { projekt });
  const text = form && !own.includes(form.split(/\r?\n/u)[0]) ? `${own}\n\n${form}` : own;
  return text === prompt ? null : { updatedInput: { ...given, prompt: text } };
}

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  if (input.tool_name === "mcp__ccd_session__start_session") return order(given, ctx);
  const kind = String(given.subagent_type ?? "");
  const type = kind.startsWith(`${PLUGIN_NAME}:`) || ctx.settings.regeln.leseagenten.includes(kind) ? null : lineType(given.prompt);
  const text = type && roleText(type, ctx);
  return text && !given.prompt.includes(text) ? { updatedInput: { ...given, prompt: `${given.prompt.trimEnd()}\n\n${text}` } } : null;
}
