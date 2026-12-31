// Was der Harness auf diesem Rechner über eine Sitzung weiß: eine Datei je Sitzung unter runtime/harness/sessions/. Der Plan und der Stand stehen an der Karte;
// hier steht nur, welche Sitzung mit welchem Agententyp an welcher Karte arbeitet und welcher Statuskommentar ihr gehört.
import fs from "node:fs";
import path from "node:path";
import { lineIsGuess, lineType } from "../models/pre-tool.mjs";
import { typeLine } from "../models/types.mjs";
import { namedLeader } from "../models/types.mjs";
import { defaults, ROLE_NAMES, TYPES } from "../lib/defaults.mjs";
import { readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { PLUGIN_NAME, runtimeDir } from "../lib/root.mjs";
import { effective, readSettings } from "../lib/settings.mjs";
import { processGone, replaced, stillThere } from "./process.mjs";

const folder = (harness) => path.join(runtimeDir(harness), "sessions");
export const fileOf = (harness, id) => path.join(folder(harness), `${String(id).replace(/[^\w.-]/gu, "_")}.json`);

/** Die Datei einer Sitzung oder null; eine kaputte Datei ist nur ein verlorener Merker und gilt als leer. */
export function read(harness, id) {
  try { return readJson(fileOf(harness, id)); } catch { return null; }
}

export function update(harness, id, change, { selbst = true } = {}) {
  return withLock(path.join(runtimeDir(harness), "locks"), `sitzung:${id}`, () => {
    const record = read(harness, id) ?? { id };
    change(record);
    if (selbst) record.benutzt = Date.now();
    writeJson(fileOf(harness, id), record);
    return record;
  });
}

/** So lange nach der letzten Meldung wird nachgesehen, ob ihre Prozessnummer inzwischen ein anderes Programm hat; öfter nicht, die Abfrage dauert unter Windows eine halbe Sekunde. */
const LOOK_AGAIN_MS = 3 * 60000;
/** Merkt sich für den Reiter „Live“, für wann die App die Uhr gestellt hat: Sie hält den Abstand zwischen 60 und 3600 Sekunden; `stop` beendet den Loop. */
export function setWake(harness, id, { delaySeconds, stop }) {
  return update(harness, id, (record) => {
    if (stop) delete record.weckruf;
    else record.weckruf = Date.now() + Math.min(3600, Math.max(60, Number(delaySeconds) || 0)) * 1000;
  });
}

/** Nach wie vielen Millisekunden ohne Meldung die Sitzung als still gilt: „stillMinuten“, wie es für sie und ihr Projekt gilt. */
export const quietLimit = (settings, record) => effective(settings, { sitzung: record.id, projekt: record.projekt }, "stillMinuten").wert * 60000;

/** Alles, was sich der Harness über Sitzungen gemerkt hat, ohne nachzusehen, ob sie noch laufen. */
export function remembered(harness) {
  let names = [];
  try { names = fs.readdirSync(folder(harness)); } catch { return []; }
  return names.filter((name) => name.endsWith(".json")).map((name) => read(harness, name.slice(0, -5))).filter((record) => record?.id);
}

/** „Alles anhalten“ gilt für die Sitzung, der es gesagt wurde, und für ihre Rollensitzungen. */
export const halted = (harness, record) => Boolean(record?.angehalten || (record?.orchestrator && remembered(harness).some((other) => other.app === record.orchestrator && other.angehalten)));

/**
 * Alle Sitzungen dieses Harness, oder nur die, die `wanted` nennt. Eine abgestürzte meldet ihr Ende nie selbst: Gibt es ihren Prozess nicht mehr, steht hier als ihr Ende die letzte Meldung. Hat sie sich
 * länger als `stillMinuten` nicht gemeldet, zählt sie nur noch als laufend, wenn ihr Prozess nachweislich noch da ist. Meldet sie sich doch wieder, läuft sie weiter.
 */
export function all(harness, wanted = () => true) {
  const everyone = remembered(harness);
  const records = everyone.filter(wanted);
  let settings;
  try { settings = readSettings(harness); } catch { settings = defaults(); /* kaputte Einstellungen melden sich dort, wo sie gebraucht werden */ }
  const open = records.filter((record) => !record.ende && !processGone(record.prozess));
  const quiet = open.filter((record) => (record.benutzt ?? 0) < Date.now() - quietLimit(settings, record));
  const there = stillThere(quiet, everyone);
  const others = replaced(open.filter((record) => !quiet.includes(record) && (record.benutzt ?? 0) < Date.now() - LOOK_AGAIN_MS));
  return records.map((record) => (record.ende || (open.includes(record) && !others.includes(record) && (!quiet.includes(record) || there.includes(record))) ? record : { ...record, ende: record.benutzt || 1 }));
}

/** Aus welchem Prozess von Claude sich die Sitzung gerade meldet. Die Nummer nennt Claude selbst (gemessen am 24.12.2026: CLAUDE_PID). */
export function seeProcess(record, env) {
  record.prozess = Number(env.CLAUDE_PID) || null;
  record.prozessGesehen = record.prozess ? Date.now() : null;
}

/** Die Kennung, unter der die App diese Sitzung führt (local_…); mit ihr erreicht SendMessage sie. null im Terminal und im Lauf ohne Bedienung, der sie nur geerbt hätte. */
export const appOf = (env) => (env?.CLAUDE_CODE_SESSION_ATTENDED !== "0" && /^local_[\w-]+$/u.test(env?.CLAUDE_CODE_HOST_SESSION_ID ?? "") ? env.CLAUDE_CODE_HOST_SESSION_ID : null);

/** Was jeder Hook über seine Sitzung weiß; damit gilt sie als gemeldet. */
export function describe(record, input, ctx) {
  record.projekt = ctx.project;
  record.cwd = ctx.cwd;
  record.transcript = input.transcript_path ?? record.transcript;
  record.bedient = ctx.env.CLAUDE_CODE_SESSION_ATTENDED !== "0";
  record.app = appOf(ctx.env) ?? record.app;
  seeProcess(record, ctx.env);
  record.ende = null;
}

export const remove = (harness, id) => fs.rmSync(fileOf(harness, id), { force: true });

/** Der erste Auftrag der Sitzung aus ihrem Protokoll; "" wenn es keinen gibt. */
export function startPrompt(file) {
  if (!file) return "";
  let text = "";
  try {
    const handle = fs.openSync(file, "r");
    const buffer = Buffer.alloc(256 * 1024);
    const length = fs.readSync(handle, buffer, 0, buffer.length, 0);
    fs.closeSync(handle);
    text = buffer.toString("utf8", 0, length);
  } catch { return ""; }
  for (const line of text.split("\n")) {
    try {
      const entry = JSON.parse(line);
      if (entry.type !== "user" || entry.isMeta || !entry.message) continue;
      const content = entry.message.content;
      return typeof content === "string" ? content : content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
    } catch { /* eine abgeschnittene Zeile */ }
  }
  return "";
}

/** Das Protokoll eines Unteragenten; es liegt im Ordner neben dem der Sitzung (gemessen am 24.12.2026), bei einem Workflow noch einen tiefer. */
export function agentFile(transcript, agent) {
  if (!transcript || !agent) return null;
  const dir = path.join(transcript.replace(/\.jsonl$/u, ""), "subagents");
  try { return fs.readdirSync(dir, { recursive: true }).filter((name) => path.basename(name) === `agent-${agent}.jsonl`).map((name) => path.join(dir, name))[0] ?? null; } catch { return null; }
}

const LIMIT = 20;
const placeOf = (card) => `${card.projekt ?? ""}#${card.nummer}`;
const same = (a, b) => a.nummer === b.nummer && a.repo?.toLowerCase() === b.repo?.toLowerCase();

/** Die Karten, an denen diese Sitzung und ihre Agenten arbeiten, die jüngste zuerst: [{ projekt, repo, nummer, titel, agent, typ }]. `agent` null ist die Sitzung selbst. */
export const cardsOf = (record) => record?.karten ?? (record?.karte ? [{ agent: null, ...record.karte }] : []);
/** Die Karte, an der die Sitzung selbst arbeitet, nicht einer ihrer Agenten. */
export const ownCard = (record) => cardsOf(record).find((entry) => entry.agent === null) ?? null;
/** Die Karte eines Agenten; hat er keine eigene, die der Sitzung, sonst die jüngste. */
export const cardOf = (record, agent = null) => { const all = cardsOf(record); return all.find((entry) => entry.agent === (agent ?? null)) ?? all.find((entry) => entry.agent === null) ?? all[0] ?? null; };
export function openCard(record, card) {
  record.karten = [card, ...cardsOf(record).filter((entry) => !(same(entry, card) && entry.agent === card.agent))].slice(0, LIMIT);
  record.fertig = (record.fertig ?? []).filter((entry) => !same(entry, card));
  if (record.frueher) record.frueher = record.frueher.filter((entry) => !same(entry, card));
  if (card.seit && !record.anfang?.[placeOf(card)]) record.anfang = Object.fromEntries(Object.entries({ ...record.anfang, [placeOf(card)]: card.seit }).slice(-50));
  delete record.karte; delete record.stand; delete record.kartenSatz; delete record.ohneKarte;
}
/** Wann in dieser Sitzung zuerst jemand an der Karte begann: Ein zweites Beginnen oder ein späterer Agent verschiebt das nicht. */
export function begunAt(record, card) {
  const mine = cardsOf(record).filter((entry) => entry.projekt === card.projekt && entry.nummer === card.nummer);
  const known = [record?.anfang?.[placeOf(card)], ...mine.map((entry) => entry.seit)].filter(Boolean);
  return known.length ? Math.min(...known) : null;
}
/** Die Läufe von super-board, die diese Sitzung gestartet hat und von denen noch etwas läuft, der jüngste zuerst. */
export const runsOf = (record) => [record?.lauf, ...(record?.laeufe ?? [])].filter(Boolean);
/** Ob die Karte in einem Lauf von super-board steckt, den diese Sitzung gestartet hat (software/launch.mjs): Dort ist sie für das Agentenkonto beansprucht, nicht für die eigene Anmeldung. */
export const inRun = (record, { projekt, nummer }) => runsOf(record).some((lauf) => lauf.projekt === projekt && lauf.karten.includes(nummer));
/** Ein Agent ist fertig: Seine Karten gehören ihm nicht mehr. Dass die Sitzung an ihnen gearbeitet hat, bleibt gemerkt (`frueher`). */
export function leave(record, agent) {
  const his = cardsOf(record).filter((entry) => entry.agent === agent);
  if (!his.length) return;
  record.karten = cardsOf(record).filter((entry) => entry.agent !== agent);
  record.frueher = [...his, ...(record.frueher ?? []).filter((entry) => !his.some((card) => same(entry, card)))].slice(0, LIMIT);
}
/**
 * Alle Karten, an denen diese Sitzung und ihre Agenten gearbeitet haben, die laufenden zuerst: [{ projekt, repo, nummer, titel, laeuft }]. Wer nur steuert, hat selbst keine Karte, und seine
 * Agenten kommen und gehen; an welchen Karten sie waren, steht auch in den Statuskommentaren (`status`, ohne Projekt und Titel).
 */
export function workedOn(record) {
  const byStatus = Object.keys({ ...record?.status, ...record?.staende }).map((key) => ({ repo: key.slice(0, key.lastIndexOf("#")), nummer: Number(key.slice(key.lastIndexOf("#") + 1)) })).reverse();
  const all = [...cardsOf(record).map((entry) => ({ ...entry, laeuft: true })), ...(record?.frueher ?? []), ...(record?.fertig ?? []), ...byStatus];
  return all.filter((entry, index) => all.findIndex((other) => same(entry, other)) === index)
    .map(({ projekt = null, repo, nummer, titel = null, laeuft = false }) => ({ projekt, repo, nummer, titel, laeuft }));
}
/** Eine abgeschlossene Karte bleibt gemerkt: Hochgeladen wird oft erst danach, und dafür zählt sie noch. */
export function closeCard(record, card) {
  record.karten = cardsOf(record).filter((entry) => !same(entry, card));
  record.fertig = [{ ...card, zeit: Date.now() }, ...(record.fertig ?? []).filter((entry) => !same(entry, card))].slice(0, LIMIT);
  if (record.anfang) delete record.anfang[placeOf(card)];
  delete record.karte; delete record.stand;
}

export const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}` || name === type) ?? null;

const first = (record) => record?.auftrag ?? startPrompt(record?.transcript);
/** Merkt aus der ersten Nachricht, als was die Sitzung gestartet ist: Dann steht sie noch in keinem Protokoll. Gemerkt wird nur die Zeile mit dem Typ, nie der Auftrag. */
export function rememberStart(record, prompt) {
  // Den Orchestrator nennt nur die erste Nachricht, die dieser Merker sieht; bei einem Seitenchat stehen im Protokoll davor schon die seiner Vorlage.
  if (record.orchestrator === undefined) record.orchestrator = namedLeader(prompt);
  if (record.auftrag !== undefined || startPrompt(record.transcript)) return;
  const type = lineType(prompt);
  const schwere = typeLine(prompt)?.schwere;
  record.auftrag = type ? `Agententyp: ${ROLE_NAMES[type]}${lineIsGuess(prompt) ? " (vom Harness gesetzt)" : schwere ? ` (${schwere})` : ""}` : "";
}
/** Als was die Sitzung wirklich gestartet ist: als Agent des Harness oder mit der Zeile „Agententyp: …“ im Startauftrag; null: ein Mensch hat sie geöffnet, oder es steht nirgends. */
export function startedAs(record) {
  const text = first(record);
  return pluginType(record?.agentType) ?? (lineIsGuess(text) ? null : lineType(text));
}
/** Die Stufe, mit der ein Bauer gestartet ist; ohne Zusatz im Startauftrag ist sie mittel. */
export const startedLevel = (record) => typeLine(first(record))?.schwere ?? "mittel";
/** Der Typ, den der Harness selbst in den Startauftrag geschrieben hat, weil dort keiner stand. */
export const givenType = (record) => (lineIsGuess(first(record)) ? lineType(first(record)) : null);
// Ohne Eintrag sagt der geltende Weg, ob eine Sitzung des Menschen Orchestrator ist (roleOf): „orchestrator“ an der Karte ist auf dem Board auch bloß die Vorgabe.
// Was sie an einer Karte von sich gesagt hat, gilt, solange sie an ihr arbeitet: Eine Sitzung, in der der Mensch schreibt, blieb sonst nach einer Prüfung für immer „Prüfer“.
function saidType(record) {
  const typ = ownCard(record)?.typ ?? null;
  return typ === "sitzung" || (typ === "orchestrator" && givenType(record) === null) ? null : typ;
}
/**
 * Der Agententyp (Frage 21): der echte vom Start geht vor; sonst die eingetragene Rolle (`record.rolle`); sonst, was sie an ihrer Karte von sich gesagt hat; sonst die Vorgabe des Harness. null: eine Sitzung des Menschen.
 * Eingetragen wird nur der Orchestrator, mit „karte beginnen <Nummer> --typ orchestrator“, und er bleibt es: auf jedem Weg, nach jeder Karte und auch, wenn er an einer anderen einen anderen Typ nennt.
 */
export const typeOf = (record) => startedAs(record) ?? record?.rolle ?? saidType(record) ?? givenType(record);
/** Ob dieser Typ nur die Vorgabe des Harness ist. */
export const isGuess = (record) => givenType(record) !== null && !record?.rolle && saidType(record) === null;
/** Ob in dieser Sitzung der Mensch schreibt: kein Agent, kein eigener Lauf ohne Menschen davor und nicht als Bauer, Tester, Planer oder Helfer gestartet. Sich selbst so zu nennen zählt nicht. */
export const byHuman = (record, { agent, agentType }) => !agent && record?.bedient !== false && [null, "orchestrator"].includes(pluginType(agentType) ?? startedAs(record) ?? givenType(record));
/** Ob eine andere Sitzung diese hier nur zum Lesen oder Recherchieren gestartet hat: Dann ist sie Helfer für genau diesen Auftrag, nicht die Sitzung des Menschen. */
export const isHelper = (record) => isGuess(record) && givenType(record) === "sitzung";
