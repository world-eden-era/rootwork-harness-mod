// Welche Rollensitzung zu welchem Orchestrator gehört. Startet jemand eine Rollensitzung, schreibt der Harness die Kennung in ihren Auftrag (rules/pre-tool.mjs); die neue Sitzung merkt sie sich mit ihrer
// ersten Nachricht (store.rememberStart). Gemerkt wird die Kennung der App (local_…): Mit ihr erreicht SendMessage eine Sitzung, und sie bleibt nach Neustart und Zusammenfassung dieselbe.
import { ROLE_NAMES } from "../lib/defaults.mjs";
import { effective } from "../lib/settings.mjs";
import * as store from "./store.mjs";

export const ROLES = ["planer", "bauer", "tester", "pruefer"];

/** Wem eine Rollensitzung gehört, die von hier startet. Eine Rollensitzung gibt ihren eigenen Orchestrator weiter; wer als Orchestrator oder als Sitzung des Menschen startet, ist es selbst. null: keine Kennung. */
export function leaderFor(ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  return ROLES.includes(store.startedAs(record) ?? store.givenType(record)) ? record?.orchestrator ?? null : store.appOf(ctx.env);
}

/** Ob sich die Rolle bei ihrem Orchestrator meldet. Was an ihrer Sitzung eingestellt ist, geht vor, sonst was an der Sitzung des Orchestrators gilt, sonst Projekt und Profil. */
export function reportsBack(ctx, { projekt, sitzung, leader }) {
  const own = effective(ctx.settings, { sitzung, projekt }, "rueckmeldung");
  if (own.ebene === "sitzung") return own.wert;
  const theirs = store.remembered(ctx.harness).find((entry) => entry.app === leader);
  return theirs ? effective(ctx.settings, { sitzung: theirs.id, projekt }, "rueckmeldung").wert : own.wert;
}

const todo = (an) => (an ? "Schick ihm am Ende mit SendMessage denselben vollen Bericht, den du an die Karte schreibst; für die Arbeit zählt der an der Karte." : "Rückmeldung: aus. Dein Bericht steht nur an der Karte.");

/** Die Zeile im Auftrag; an „(vom Harness gesetzt)“ erkennt die neue Sitzung, dass niemand die Kennung geraten hat. */
export const orderLine = (leader, an) => `Orchestrator: ${leader} (vom Harness gesetzt). ${todo(an)}`;

/** Was eine Rollensitzung nach Neustart oder Zusammenfassung wieder über ihren Orchestrator hört, oder null. */
export function leaderWords(ctx, record) {
  const leader = record?.orchestrator;
  if (!leader) return null;
  const an = reportsBack(ctx, { projekt: record.projekt ?? ctx.project, sitzung: ctx.session, leader });
  return `Dein Orchestrator ist die Sitzung ${leader}${record.auftragKarte ? `, dein Auftrag gehört zu Karte ${record.auftragKarte}` : ""}. ${todo(an)}`;
}

function cardWords(record) {
  const cards = new Map(store.workedOn(record).map((card) => [card.nummer, card.projekt]));
  if (record.auftragKarte && !cards.has(record.auftragKarte)) cards.set(record.auftragKarte, null);
  const named = [...cards].map(([nummer, projekt]) => `${nummer}${projekt ?? record.projekt ? ` (${projekt ?? record.projekt})` : ""}`);
  return named.length ? `Karte ${named.join(", ")}` : "ohne Karte";
}

/** Die Rollensitzungen, die zu dieser gehören, die zuletzt benutzte zuerst, als Liste; null, wenn sie keine hat. */
export function teamWords(ctx, zeigen = 20) {
  const app = store.appOf(ctx.env);
  if (!app) return null;
  // Je Sitzung der App ein Eintrag: Nach /clear hat sie bei Claude eine neue Kennung.
  const team = new Map();
  for (const record of store.remembered(ctx.harness).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0))) {
    if (record.orchestrator === app && record.app && !team.has(record.app)) team.set(record.app, record);
  }
  if (!team.size) return null;
  const rows = [...team.values()].slice(0, zeigen).map((record) => `- ${ROLE_NAMES[store.typeOf(record)] ?? "Sitzung"}, ${cardWords(record)}: ${record.app}`);
  return ["Deine Rollensitzungen, wie der Harness sie sich gemerkt hat (am Ende steht die Kennung für SendMessage):", ...rows, ...(team.size > zeigen ? [`- und ${team.size - zeigen} ältere`] : [])].join("\n");
}
