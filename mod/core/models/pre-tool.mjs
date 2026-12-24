// Vor dem Start eines Agenten oder einer Untersitzung: Modell und Aufwand des Agententyps einsetzen, auch wenn die Sitzung etwas anderes angibt (Frage 34).
// Der Typ steht in `subagent_type` (rootwork-harness:bauer) oder in der Zeile „Agententyp: Bauer“. Eine Untersitzung ohne Zeile bekommt sie (Vorgabe Bauer),
// damit jede einen Typ hat. Andere Agenten bleiben unberührt. Die App wendet bei Untersitzungen nur an, was nicht über der rufenden Sitzung liegt.
import { AGENT_NAMES, defaults, TYPES } from "../lib/defaults.mjs";
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { effectiveAgent } from "../lib/settings.mjs";
import { shortName } from "./catalog.mjs";
import { startLocalRun } from "./local.mjs";

const TYPE_LINE = /^[ \t>*-]*Agententyp:[ \t*]*(\p{L}+)[ \t*]*(\(vom Harness)?/imu;
const BY_NAME = { ...Object.fromEntries(TYPES.map((type) => [AGENT_NAMES[type].toLowerCase(), type])), pruefer: "pruefer" };

export const lineType = (text) => BY_NAME[TYPE_LINE.exec(String(text ?? ""))?.[1].toLowerCase()] ?? null;
/** Ob die Zeile vom Harness kommt, weil im Auftrag keine stand: dann ist sie nur eine Vorgabe. */
export const lineIsGuess = (text) => Boolean(TYPE_LINE.exec(String(text ?? ""))?.[2]);
const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}`) ?? null;

// Ein lokales Modell hat keinen Kurznamen; dann steht daneben das Claude-Modell, das ohne lokalen Lauf gilt.
function wanted(ctx, type, project) {
  const own = effectiveAgent(ctx.settings, { sitzung: ctx.session, projekt: project }, type);
  const claude = shortName(own.modell);
  if (claude) return { model: claude, effort: own.aufwand };
  return { model: shortName(defaults().harness.agenten[type].modell), effort: own.aufwand, local: own.modell.replace(/^ollama:/u, "") };
}

const startedText = (type, run) => [
  run.already
    ? `Dieser Auftrag läuft schon als eigener Lauf mit dem lokalen Modell ${run.model} im Hintergrund (${AGENT_NAMES[type]}, Lauf ${run.id}).`
    : `Der Harness hat diesen Auftrag als eigenen Lauf mit dem lokalen Modell ${run.model} im Hintergrund gestartet (${AGENT_NAMES[type]}, Lauf ${run.id}).`,
  "Ein Agent in der Sitzung kann kein lokales Modell benutzen, darum ist dieser Aufruf damit erledigt: Starte den Agenten nicht noch einmal.",
  `Das Ergebnis holst du mit „harness modell warten --lauf ${run.id}“, als Befehl im Hintergrund.`,
].join(" ");

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const session = input.tool_name === "mcp__ccd_session__start_session";
  // Ein lokaler Lauf hat nur sein eine Modell; dort setzt der Harness nichts ein und startet keinen zweiten.
  if (ctx.env?.ROOTWORK_HARNESS_LOKAL) return null;
  if (session && !String(given.prompt ?? "").trim()) return null;
  if (!session && given.subagent_type === "fork") return null;
  let type = (session ? null : pluginType(given.subagent_type)) ?? lineType(given.prompt);
  const next = { ...given };
  if (!type) {
    if (!session) return null;
    type = "bauer";
    next.prompt = `${given.prompt.trimEnd()}\n\nAgententyp: ${AGENT_NAMES[type]} (vom Harness gesetzt)`;
  }
  const answer = (hints) => {
    const changed = ["model", "effort", "prompt"].some((field) => next[field] !== given[field]);
    if (!changed && !hints.length) return null;
    return { ...(changed ? { updatedInput: next } : {}), ...(hints.length ? { hint: hints.join("\n") } : {}) };
  };
  if (ctx.settings.modellEinsetzen === "aus" || (session && (given.context === "fork" || given.target === "cloud"))) return answer([]);

  const project = session && given.cwd ? projectOf(ctx.harness, given.cwd) : ctx.project;
  const choice = wanted(ctx, type, project);
  next.model = choice.model;
  next.effort = choice.effort;
  const set = session ? [`Der Harness hat für diese Untersitzung (${AGENT_NAMES[type]}) das Modell ${next.model} mit Aufwand ${next.effort} eingesetzt. Übernimmt die App eines davon nicht, stell es nach dem Start um.`] : [];
  if (!choice.local) return answer(set);

  const local = `Für den Agententyp ${AGENT_NAMES[type]} ist das lokale Modell ${choice.local} eingestellt`;
  if (session) return answer([`${local}. Eine eigene Sitzung in der App kann kein lokales Modell benutzen.`, ...set]);
  return startLocalRun(ctx, { type, model: choice.local, prompt: given.prompt ?? "", permissionMode: input.permission_mode, isolation: given.isolation })
    .then((run) => (run.id ? { block: startedText(type, run) } : answer([`${local}, aber es läuft jetzt nicht: ${run.reason} Darum läuft der Agent mit ${choice.model}.`])));
}
