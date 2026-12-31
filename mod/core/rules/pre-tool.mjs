// Vor dem Start eines allgemeinen Agenten mit der Zeile „Agententyp: …“: Der Text dieser Rolle kommt in seinen Auftrag. Beim Start selbst (SubagentStart) nennt Claude nur die Art des Agenten,
// nicht seinen Auftrag (gemessen am 24.12.2026); starten mehrere zugleich, wäre dort nicht zu sagen, wer welche Rolle hat. Agenten des Harness haben ihren Text schon.
// Vor dem Start einer eigenen Sitzung: Die ganze Antwortform kommt in ihren Auftrag, so wie sie an ihrem Ziel eingestellt ist. Agenten bekommen sie beim Start (form.mjs). Ist es eine Rollensitzung, kommen
// ihre Karte und die Kennung ihres Orchestrators dazu (sessions/team.mjs).
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { cardLine, lineIsGuess, lineProject, lineType, orderCard, pluginType, withoutLeader } from "../models/types.mjs";
import { leaderFor, orderLine, reportsBack, ROLES } from "../sessions/team.mjs";
import { answerForm, roleText } from "./text.mjs";

/** Der Auftrag einer eigenen Sitzung mit ihrer Karte und ihrem Orchestrator: { text }, oder { block }, wenn einer Rolle die Karte fehlt. Selbst geschriebene Zeilen zum Orchestrator fallen weg. */
function assigned(prompt, typ, ctx, projekt) {
  const bare = withoutLeader(prompt).trimEnd();
  if (!ROLES.includes(typ)) return { text: bare };
  const card = orderCard(bare);
  // Der Planer legt seine Karte oft erst an, und eine nur geratene Rolle ist womöglich keine.
  if (!card && typ !== "planer" && !lineIsGuess(prompt)) return { block: "Dieser Auftrag nennt keine Karte, und jede Rollensitzung gehört fest zu einer: Schreib die Zeile „Karte: #<Nummer>“ hinein und starte die Sitzung noch einmal." };
  const leader = leaderFor(ctx);
  const lines = [card && !cardLine(bare) ? `Karte: #${card}` : null, leader ? orderLine(leader, reportsBack(ctx, { projekt, sitzung: ctx.session, leader })) : null].filter(Boolean);
  return { text: lines.length ? `${bare}\n\n${lines.join("\n")}` : bare };
}

function order(given, ctx) {
  const prompt = String(given.prompt ?? "").trimEnd();
  if (!prompt) return null;
  const projekt = (given.cwd ? projectOf(ctx.harness, given.cwd) : null) ?? lineProject(prompt, ctx.settings) ?? ctx.project;
  const own = assigned(prompt, lineType(prompt), ctx, projekt);
  if (own.block) return own;
  const form = answerForm(ctx, { projekt });
  const text = form && !own.text.includes(form.split(/\r?\n/u)[0]) ? `${own.text}\n\n${form}` : own.text;
  return text === prompt ? null : { updatedInput: { ...given, prompt: text } };
}

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  if (input.tool_name === "mcp__ccd_session__start_session") return order(given, ctx);
  const kind = String(given.subagent_type ?? "");
  const type = kind.startsWith(`${PLUGIN_NAME}:`) || ctx.settings.regeln.leseagenten.includes(kind) ? null : lineType(given.prompt);
  let prompt = given.prompt;
  // Nur ein Agent mit „remote“ bekommt eine eigene Sitzung; die anderen geben ihr Ergebnis direkt zurück.
  if (given.isolation === "remote" && prompt) {
    const own = assigned(prompt.trimEnd(), pluginType(kind) ?? lineType(prompt), ctx, lineProject(prompt, ctx.settings) ?? ctx.project);
    if (own.block) return own;
    prompt = own.text;
  }
  const text = type && roleText(type, ctx);
  if (text && !prompt.includes(text)) prompt = `${prompt.trimEnd()}\n\n${text}`;
  return prompt === given.prompt ? null : { updatedInput: { ...given, prompt } };
}
