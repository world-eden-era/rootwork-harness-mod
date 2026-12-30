// Was in einer Sitzung gerade gilt: ihre Rolle, ihr Weg mit seiner Herkunft, ihr Projekt und ihre Art. Beim Start sagt der Harness es ganz (session-start.mjs), danach nur, was sich
// geändert hat (news.mjs). Was zuletzt gesagt wurde, steht im Merker der Sitzung (`angesagt`).
import path from "node:path";
import { onBoard } from "../cards/way.mjs";
import { KINDS, ROLE_NAMES } from "../lib/defaults.mjs";
import { isFile } from "../lib/files.mjs";
import { projectDir } from "../lib/root.mjs";
import { placeWords } from "../lib/settings.mjs";
import { inWords, levelRows } from "../settings/commands.mjs";
import { chosenDirect, sessionWay } from "../sessions/index.mjs";
import { kindOf, NEXT } from "../sessions/kind.mjs";
import * as store from "../sessions/store.mjs";
import { roleText, way } from "./text.mjs";

const WAYS = {
  direkt: ["der direkte Weg", "du erledigst die Arbeit an einer Karte, die es schon gibt: selbst planen, jeden Unterpunkt selbst ausarbeiten und auf dieser Karte abhaken, keine neue Karte"],
  einfach: ["der einfache Weg", "du klärst mit dem Menschen den Auftrag, hältst ihn auf einer Karte mit Checkliste fest, arbeitest sie ab, prüfst sie mit Belegen und schließt sie"],
  erweitert: ["der erweiterte Weg", "super-board arbeitet die Karten eines Boards ab, mit Planer, Bauer, Tester und Prüfer"],
  software: ["der Software-Weg", "super-board baut den Code, Karte für Karte mit Änderungsanfrage und Prüfgate"],
};
const from = (weg, ctx) => (weg.ebene === "karte" ? `Etikett an Karte ${weg.id}` : `eingestellt ${placeWords(weg, ctx.session)}`);
const wayName = (weg, ctx) => `${(WAYS[weg.wert] ?? WAYS.erweitert)[0]} (${from(weg, ctx)})`;
// Auf dem direkten und dem einfachen Weg heißt die Beschreibung „du erledigst …“; einem Orchestrator, der nicht selbst arbeitet, nennt der Harness dort nur den Weg.
const wayWords = (state, ctx, between) => {
  const name = wayName(state.weg, ctx);
  return state.rolle === "orchestrator" && !onBoard(state.weg.wert) ? name : `${name}${between}${(WAYS[state.weg.wert] ?? WAYS.erweitert)[1]}`;
};

/** Ein Gang zu GitHub, auf den eine Sitzung höchstens `fristen.karteSek` wartet; null, wenn er nicht rechtzeitig oder nicht klappt. Dann gilt, was schon bekannt ist. */
export async function soon(ctx, action) {
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, ctx.settings.fristen.karteSek * 1000, null); });
  try { return await Promise.race([action().catch(() => null), limit]); }
  finally { clearTimeout(timer); }
}

/** Ein Lauf ohne Bedienung hat keine Rolle, solange ihm keine genannt ist: Er tut, was sein Auftrag sagt. */
export function stateOf(ctx, record, labels = null) {
  const weg = sessionWay(ctx, record, { labels });
  const alone = record?.bedient === false || ctx.env?.CLAUDE_CODE_SESSION_ATTENDED === "0";
  const typ = store.typeOf(record);
  return { rolle: typ ?? (alone ? null : onBoard(weg.wert) ? "orchestrator" : "sitzung"), vorgabe: store.isGuess(record), helfer: store.isHelper(record), weg, gesetzt: way(ctx), projekt: ctx.project ?? null, art: kindOf(ctx).art };
}
export const brief = (state) => ({ rolle: state.rolle, weg: state.weg.wert, gesetzt: state.gesetzt.wert, wegVon: state.weg.ebene, karte: state.weg.ebene === "karte" ? state.weg.id : null, projekt: state.projekt, art: state.art });

const guess = (name) => `In deinem Auftrag stand keine Rolle; „${name}“ hat der Harness nur eingesetzt. Es zählt der Auftrag: Sollst du lesen, antworten oder prüfen, änderst du nichts und meldest nur das Ergebnis; an einer Karte sagst du mit \`--typ planer\`, \`--typ bauer\`, \`--typ tester\` oder \`--typ pruefer\`, was du bist. Passt „${name}“, gilt:`;
/** Für eine Untersitzung, die nur lesen oder recherchieren soll: Sie gehört nicht dem Menschen, verteilt nichts und fragt nicht, was sie ist. */
const HELPER = "Du bist Helfer für genau einen Auftrag, den dir eine andere Sitzung gegeben hat. Erledige ihn selbst und ganz und verteil keine Arbeit. Ändere nichts, was dort nicht ausdrücklich verlangt ist; sollst du eine Datei ändern, beginn zuerst die Karte, zu der das gehört (`harness karte beginnen <Nummer>`). Antworte mit dem Ergebnis, nenn zu jeder Aussage die Stelle, an der sie steht, und sag, was du nicht gefunden hast.";
const roleName = (state) => (state.helfer ? "Helfer für diesen Auftrag" : ROLE_NAMES[state.rolle]);
/** Der Text der Rolle; hat der Harness sie nur geraten, steht davor, dass der Auftrag zählt. */
export const roleOfState = (ctx, state) => (state.helfer ? HELPER : state.rolle ? [state.vorgabe ? guess(ROLE_NAMES[state.rolle]) : null, roleText(state.rolle, ctx)].filter(Boolean).join("\n\n") : null);

/** Wo das Konzept des Projekts steht (ohne Projekt: das des Harness), oder null. */
export function conceptLine(ctx, projekt = ctx.project) {
  const folder = projekt ? projectDir(ctx.harness, ctx.settings, projekt) : ctx.harness;
  const file = ctx.settings.regeln.konzept.find((name) => isFile(path.join(folder, name)));
  return file ? `Das Konzept ${projekt ? `des Projekts ${projekt}` : "dieses Harness"} steht in ${path.relative(ctx.harness, path.join(folder, file)).replaceAll("\\", "/")}; lies es, bevor du planst.` : null;
}

/** Was für das Projekt sonst noch eigens eingestellt ist, oder null; den Weg nennt schon der Satz davor. Die Konten setzt Claude nur beim Start (profiles/session-start.mjs). */
function ownSettings(ctx, started) {
  const rows = ctx.project ? levelRows(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }).filter((row) => row.ebene === "projekt" && row.feld !== "arbeitsweg") : [];
  if (!rows.length) return null;
  const later = started && rows.some((row) => row.feld === "profil") ? " Die Konten seines Zugangs-Profils gelten erst, wenn die Sitzung neu startet." : "";
  return `Für das Projekt ${ctx.project} ist außerdem eingestellt: ${rows.map((row) => `${row.feld} ${inWords(row.wert)}`).join(", ")}.${later}`;
}

const kindWords = ({ art, projekt }) => `„${KINDS[art]}“${projekt ? `, ${projekt}` : ""}`;

/** Was ein Etikett an einer Karte für diese Sitzung bedeutet. */
const labelWords = (weg) => (chosenDirect(weg) ? "Das gilt auch für eine Karte mit einem Etikett weg:…; das Etikett sagt dann nur, wie sie getestet und geprüft wird" : "Trägt eine Karte ein Etikett weg:…, gilt für sie das Etikett");

/** Alles, was gilt, für den Anfang einer Sitzung. */
export const introduction = (ctx, state) => [
  `Hier gilt ${wayWords(state, ctx, ": ")}. ${labelWords(state.weg)}; nennt der Mensch im Chat einen anderen Weg, gilt der.`,
  state.art ? `Für diese Sitzung ist gewählt: ${kindWords(state)}.` : null,
  ownSettings(ctx, false),
  roleOfState(ctx, state),
];

/** Dasselbe für einen Agenten, kurz: Seine Aufgabe steht in seinem Auftrag. */
export function placeLine(ctx, record, state) {
  const card = store.ownCard(record);
  return [`Hier gilt ${wayName(state.weg, ctx)}.`, state.projekt ? `Projekt: ${state.projekt}.` : null, card ? `Karte der Sitzung: ${card.nummer}, ${card.titel}.` : null].filter(Boolean).join(" ");
}

/** Was sich geändert hat, in einem Satz; dazu, was daraus folgt. Leer, wenn alles beim Alten ist. */
export function changes(ctx, told, state) {
  const kind = told.art !== state.art; const project = told.projekt !== state.projekt; const role = told.rolle !== state.rolle && state.rolle;
  // Mit „Direkt“ für diese Sitzung gilt für Karten mit Etikett etwas anderes, als ihr vorher gesagt wurde, und danach wieder das Alte.
  const labels = chosenDirect({ wert: told.weg, ebene: told.wegVon }) !== chosenDirect(state.weg);
  const parts = [
    kind && state.art ? `gewählt ist ${kindWords(state)}` : project ? (state.projekt ? `das Projekt ist ${state.projekt}` : "kein Projekt ist mehr gewählt") : null,
    told.weg !== state.weg.wert || labels ? `es gilt ${wayWords(state, ctx, ", ")}`
      // Wer im Fenster einen Weg wählt, während die Karte ein Etikett hat, soll nicht glauben, dass Claude es nicht gehört hat.
      : state.weg.ebene === "karte" && told.gesetzt !== state.gesetzt.wert ? `gewählt ist ${wayName(state.gesetzt, ctx)}, an Karte ${state.weg.id} gilt aber weiter ihr Etikett weg:${state.weg.wert}` : null,
    role ? `deine Rolle ist ${roleName(state)}${told.rolle ? ` statt ${ROLE_NAMES[told.rolle]}` : ""}` : null,
  ].filter(Boolean);
  if (!parts.length) return [];
  const card = store.ownCard(store.read(ctx.harness, ctx.session));
  // „Erledige Karte …“ gilt einem Orchestrator auch auf „Direkt“ nicht.
  const next = kind && state.art && !(state.art === "direkt" && state.rolle === "orchestrator" && card) ? NEXT[state.art](state.projekt, card) : null;
  return [`Ab jetzt in dieser Sitzung: ${parts.join("; ")}.${labels ? ` ${labelWords(state.weg)}.` : ""}`, next, project ? ownSettings(ctx, true) : null, project ? conceptLine(ctx) : null, role ? roleOfState(ctx, state) : null];
}
