// Vor dem Start eines Agenten oder einer Untersitzung: Modell und Aufwand des Agententyps einsetzen, auch wenn die Sitzung etwas anderes angibt (Frage 34).
// Der Typ steht in `subagent_type` (rootwork-harness:bauer) oder in der Zeile „Agententyp: Bauer“, mit Model Router bei schweren und leichten Karten „Bauer (schwer)“; sonst zeigt ihn der Auftrag selbst
// (types.mjs). Explore, Plan und die Agenten anderer Plugins behalten ihre Werte. Die App wendet bei Untersitzungen nur an, was nicht über der rufenden Sitzung liegt.
import { ROLE_NAMES } from "../lib/defaults.mjs";
import { PLUGIN_NAME, projectOf } from "../lib/root.mjs";
import { choiceFor } from "./catalog.mjs";
import { startLocalRun } from "./local.mjs";
import { router } from "./router.mjs";
import { GENERAL, guessType, lineIsGuess, lineProject, lineType, pluginType, typeLine } from "./types.mjs";

export { lineIsGuess, lineType };

const startedText = (type, run) => [
  run.already
    ? `Dieser Auftrag läuft schon als eigener Lauf mit dem lokalen Modell ${run.model} im Hintergrund (${ROLE_NAMES[type]}, Lauf ${run.id}).`
    : `Der Harness hat diesen Auftrag als eigenen Lauf mit dem lokalen Modell ${run.model} im Hintergrund gestartet (${ROLE_NAMES[type]}, Lauf ${run.id}).`,
  "Ein Agent in der Sitzung kann kein lokales Modell benutzen, darum ist dieser Aufruf damit erledigt: Starte den Agenten nicht noch einmal.",
  `Das Ergebnis holst du mit „harness modell warten --lauf ${run.id}“, als Befehl im Hintergrund.`,
].join(" ");

/** Wie die Sitzung ein Modell nur für sich umstellt, wenn der Mensch im Chat ein anderes verlangt. */
export const switchHint = (ctx, type, model) => `harness einstellung setzen --feld agenten.${type}.modell --wert claude-${model} --sitzung ${ctx.session}`;

export function handle(input, ctx) {
  const given = input.tool_input ?? {};
  const session = input.tool_name === "mcp__ccd_session__start_session";
  // Ein lokaler Lauf hat nur sein eine Modell; dort setzt der Harness nichts ein und startet keinen zweiten.
  if (ctx.env?.ROOTWORK_HARNESS_LOKAL) return null;
  if (session && !String(given.prompt ?? "").trim()) return null;
  const own = session ? null : pluginType(given.subagent_type);
  if (!session && !own && given.subagent_type && !GENERAL.includes(given.subagent_type)) return null;
  const line = typeLine(given.prompt);
  const next = { ...given };
  let type = own ?? line?.typ;
  if (!type) {
    type = guessType(given.title ?? given.description) ?? guessType(String(given.prompt ?? "").slice(0, 300)) ?? "bauer";
    // Damit jede Untersitzung weiß, als was sie arbeitet. Wer nur liest oder sucht, ist kein Bauer; einem Agenten fehlt dafür ein eigener Typ, er läuft mit den Werten des Bauers.
    if (session) next.prompt = `${given.prompt.trimEnd()}\n\nAgententyp: ${ROLE_NAMES[type]} (vom Harness gesetzt)`;
    else if (type === "sitzung") type = "bauer";
  } else if (!session && !own && type !== "sitzung") next.subagent_type = `${PLUGIN_NAME}:${type}`;
  const answer = (hints) => {
    const changed = ["model", "effort", "prompt", "subagent_type"].some((field) => next[field] !== given[field]);
    if (!changed && !hints.length) return null;
    return { ...(changed ? { updatedInput: next } : {}), ...(hints.length ? { hint: hints.join("\n") } : {}) };
  };
  if (type === "sitzung" || ctx.settings.modellEinsetzen === "aus" || (session && (given.context === "fork" || given.target === "cloud"))) return answer([]);

  const projekt = (session && given.cwd ? projectOf(ctx.harness, given.cwd) : null) ?? lineProject(given.prompt, ctx.settings) ?? ctx.project;
  // „(schwer)“ im Auftrag zählt nur, wenn hier der Model Router an ist.
  const choice = choiceFor(ctx, type, { projekt, schwere: line?.schwere && router(ctx, { projekt }).an ? line.schwere : null });
  next.model = choice.model;
  next.effort = choice.effort;
  const hints = [];
  if (session) hints.push(`Der Harness hat für diese Untersitzung (${ROLE_NAMES[type]}) das Modell ${next.model} mit Aufwand ${next.effort} eingesetzt. Übernimmt die App eines davon nicht, stell es nach dem Start um.`);
  else if (given.model && given.model !== next.model) hints.push(`Für diesen Agenten (${ROLE_NAMES[type]}) gilt das eingestellte Modell ${next.model} statt ${given.model}. Hat der Mensch im Chat ein anderes verlangt, stell es für diese Sitzung um und starte den Agenten neu: ${switchHint(ctx, type, given.model)}`);
  if (!choice.local) return answer(hints);

  const local = `Für den Agententyp ${ROLE_NAMES[type]} ist das lokale Modell ${choice.local} eingestellt`;
  if (session) return answer([`${local}. Eine eigene Sitzung in der App kann kein lokales Modell benutzen.`, ...hints]);
  return startLocalRun(ctx, { type, model: choice.local, prompt: given.prompt ?? "", permissionMode: input.permission_mode, isolation: given.isolation })
    .then((run) => (run.id ? { block: startedText(type, run) } : answer([`${local}, aber es läuft jetzt nicht: ${run.reason} Darum läuft der Agent mit ${choice.model}.`])));
}
