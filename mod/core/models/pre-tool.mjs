// Vor dem Start eines Agenten oder einer Untersitzung: Modell und Aufwand des Agententyps einsetzen, auch wenn die Sitzung etwas anderes angibt (Frage 34).
// Der Typ steht in `subagent_type` (rootwork-harness:bauer) oder in der Zeile „Agententyp: Bauer“. Eine Untersitzung ohne Zeile bekommt sie (Vorgabe Bauer),
// damit jede einen Typ hat. Andere Agenten bleiben unberührt. Die App wendet bei Untersitzungen nur an, was nicht über der rufenden Sitzung liegt.
import { AGENT_NAMES, defaults, TYPES } from "../lib/defaults.mjs";
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { effectiveAgent } from "../lib/settings.mjs";
import { shortName } from "./catalog.mjs";

const TYPE_LINE = /^[ \t>*-]*Agententyp:[ \t*]*(\p{L}+)/imu;
const BY_NAME = { ...Object.fromEntries(TYPES.map((type) => [AGENT_NAMES[type].toLowerCase(), type])), pruefer: "pruefer" };

export const lineType = (text) => BY_NAME[TYPE_LINE.exec(String(text ?? ""))?.[1].toLowerCase()] ?? null;
const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}`) ?? null;

function wanted(ctx, type, project) {
  const own = effectiveAgent(ctx.settings, { sitzung: ctx.session, projekt: project }, type);
  if (shortName(own.modell)) return { model: shortName(own.modell), effort: own.aufwand, note: null };
  const fallback = shortName(defaults().harness.agenten[type].modell);
  const note = `Für den Agententyp ${AGENT_NAMES[type]} ist das lokale Modell ${own.modell} eingestellt. Ein Agent in einer Sitzung kann kein lokales Modell benutzen, und einen eigenen Hintergrundlauf dafür gibt es noch nicht; darum läuft er mit ${fallback}.`;
  return { model: fallback, effort: own.aufwand, note };
}

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const session = input.tool_name === "mcp__ccd_session__start_session";
  if (session && !String(given.prompt ?? "").trim()) return null; // die Rückfrage „Neue Sitzung?“ oder der Start eines Vorschlags
  if (!session && given.subagent_type === "fork") return null; // ein Fork läuft immer wie seine Sitzung
  let type = (session ? null : pluginType(given.subagent_type)) ?? lineType(given.prompt);
  const next = { ...given };
  if (!type) {
    if (!session) return null;
    type = "bauer";
    next.prompt = `${given.prompt.trimEnd()}\n\nAgententyp: ${AGENT_NAMES[type]}`;
  }
  const hints = [];
  // Ein Fork und eine Sitzung in der Cloud nehmen weder Modell noch Aufwand an.
  if (ctx.settings.modellEinsetzen !== "aus" && !(session && (given.context === "fork" || given.target === "cloud"))) {
    const project = session && given.cwd ? projectOf(ctx.harness, given.cwd) : ctx.project;
    const choice = wanted(ctx, type, project);
    next.model = choice.model;
    next.effort = choice.effort;
    if (choice.note) hints.push(choice.note);
    if (session) hints.push(`Der Harness hat für diese Untersitzung (${AGENT_NAMES[type]}) das Modell ${next.model} mit Aufwand ${next.effort} eingesetzt. Übernimmt die App eines davon nicht, stell es nach dem Start um.`);
  }
  const changed = ["model", "effort", "prompt"].some((field) => next[field] !== given[field]);
  if (!changed && !hints.length) return null;
  return { ...(changed ? { updatedInput: next } : {}), ...(hints.length ? { hint: hints.join("\n") } : {}) };
}
