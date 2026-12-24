// Die Modelle, die zur Wahl stehen: die drei Claude-Familien, immer als neuestes Modell, und die installierten Ollama-Modelle (Frage 31). Dazu, was für einen Agententyp gilt.
import { AGENT_NAMES, defaults, TYPES } from "../lib/defaults.mjs";
import { effectiveAgent, value } from "../lib/settings.mjs";
import { installedModels } from "./ollama.mjs";

export const CLAUDE = ["opus", "sonnet", "haiku"].map((family) => ({ wert: `claude-${family}`, name: `Claude · ${family[0].toUpperCase()}${family.slice(1)} (Neueste)`, mitAufwand: true, typen: TYPES }));

/** Der Kurzname, den `Agent` und `start_session` annehmen („claude-haiku“ → „haiku“; gemessen am 21.12.2026), sonst null. */
export const shortName = (model) => /^claude-(opus|sonnet|haiku)$/u.exec(model ?? "")?.[1] ?? null;

/**
 * Modell und Aufwand eines Agententyps in dieser Sitzung und diesem Projekt: { model, effort, local? }. `schwere` (leicht, schwer) gibt es beim Bauer.
 * Ein lokales Modell (`local`) läuft nur als eigener Lauf; springt Claude ein, gelten Modell und Aufwand der Vorgabe: Der eingestellte Aufwand ist beim lokalen Modell nicht zu sehen.
 */
export function choiceFor(ctx, type, { projekt = ctx.project, schwere = null } = {}) {
  const own = effectiveAgent(ctx.settings, { sitzung: ctx.session, projekt }, type, schwere);
  const claude = shortName(own.modell);
  if (claude) return { model: claude, effort: own.aufwand };
  const preset = defaults().harness.agenten[type];
  return { model: shortName(preset.modell), effort: preset.aufwand, local: own.modell.replace(/^ollama:/u, "") };
}

const REASONS = {
  orchestrator: "Der Orchestrator ist deine eigene Sitzung in der App; dort wählst du das Modell.",
  pruefer: "Prüfungen laufen nur mit einem Claude-Modell.",
};

/** `typen`: für welche Agententypen ein Eintrag wählbar ist; `gesperrt`: warum die anderen kein lokales Modell bekommen. */
export async function models(settings, env) {
  const local = await installedModels(env);
  const allowed = value(settings, "lokal.typen");
  const entries = local.length
    ? local.map((model) => ({ wert: `ollama:${model.name}`, name: `Lokal (Ollama): ${model.name}`, mitAufwand: false, typen: allowed }))
    : [{ wert: "ollama", name: "Lokal (Ollama): kein Modell installiert", mitAufwand: false, typen: [], grund: "Lade in Ollama (ollama.com) ein Modell herunter, dann steht es hier zur Wahl." }];
  const blocked = TYPES.filter((type) => !allowed.includes(type))
    .map((type) => [type, REASONS[type] ?? `Für den ${AGENT_NAMES[type]} sind lokale Modelle in den Einstellungen abgeschaltet (lokal.typen).`]);
  return { modelle: [...CLAUDE, ...entries], gesperrt: Object.fromEntries(blocked) };
}
