// Was der Harness auf diesem Rechner über eine Sitzung weiß: eine Datei je Sitzung unter runtime/harness/sessions/. Der Plan und der Stand stehen an der Karte;
// hier steht nur, welche Sitzung mit welchem Agententyp an welcher Karte arbeitet und welcher Statuskommentar ihr gehört.
import fs from "node:fs";
import path from "node:path";
import { lineIsGuess, lineType } from "../models/pre-tool.mjs";
import { AGENT_NAMES, defaults, TYPES } from "../lib/defaults.mjs";
import { readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { PLUGIN_NAME, runtimeDir } from "../lib/root.mjs";
import { readSettings } from "../lib/settings.mjs";

const folder = (harness) => path.join(runtimeDir(harness), "sessions");
export const fileOf = (harness, id) => path.join(folder(harness), `${String(id).replace(/[^\w.-]/gu, "_")}.json`);

/** Die Datei einer Sitzung oder null; eine kaputte Datei ist nur ein verlorener Merker und gilt als leer. */
export function read(harness, id) {
  try { return readJson(fileOf(harness, id)); } catch { return null; }
}

export function update(harness, id, change) {
  return withLock(path.join(runtimeDir(harness), "locks"), `sitzung:${id}`, () => {
    const record = read(harness, id) ?? { id };
    change(record);
    record.benutzt = Date.now();
    writeJson(fileOf(harness, id), record);
    return record;
  });
}

/** Ob es den Prozess nicht mehr gibt. Signal 0 fragt nur nach und beendet nichts; darf man ihn nicht ansehen, gibt es ihn. */
const processGone = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return false; } catch (error) { return error.code === "ESRCH"; } };
const quietAfter = (harness) => { let minutes = defaults().live.stillMinuten; try { minutes = readSettings(harness).live.stillMinuten; } catch { /* kaputte Einstellungen melden sich dort, wo sie gebraucht werden */ } return minutes * 60000; };

/**
 * Alle Sitzungen dieses Harness. Eine abgestürzte meldet ihr Ende nie selbst: Gibt es ihren Prozess nicht mehr oder hat sie sich länger als `live.stillMinuten` nicht gemeldet, steht hier
 * als ihr Ende die letzte Meldung. So zählt sie nirgends mehr als laufend; meldet sie sich doch wieder, läuft sie weiter.
 */
export function all(harness) {
  let names = [];
  try { names = fs.readdirSync(folder(harness)); } catch { return []; }
  const records = names.filter((name) => name.endsWith(".json")).map((name) => read(harness, name.slice(0, -5))).filter((record) => record?.id);
  const since = Date.now() - quietAfter(harness);
  return records.map((record) => (record.ende || ((record.benutzt ?? 0) >= since && !processGone(record.prozess)) ? record : { ...record, ende: record.benutzt || 1 }));
}

/** Was jeder Hook über seine Sitzung weiß; damit gilt sie als gemeldet. Die Nummer des Prozesses von Claude nennt Claude selbst (gemessen am 24.12.2026: CLAUDE_PID). */
export function describe(record, input, ctx) {
  record.projekt = ctx.project;
  record.cwd = ctx.cwd;
  record.transcript = input.transcript_path ?? record.transcript;
  record.bedient = ctx.env.CLAUDE_CODE_SESSION_ATTENDED !== "0";
  record.prozess = Number(ctx.env.CLAUDE_PID) || null;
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
  delete record.karte; delete record.stand; delete record.hinweis; delete record.ohneKarte;
}
/** Ob die Karte im Lauf von super-board steckt, den diese Sitzung gestartet hat (software/launch.mjs): Dort ist sie für das Agentenkonto beansprucht, nicht für die eigene Anmeldung. */
export const inRun = (record, { projekt, nummer }) => record?.lauf?.projekt === projekt && record.lauf.karten.includes(nummer);
/** Ein Agent ist fertig: Seine Karten gehören ihm nicht mehr. */
export const leave = (record, agent) => { if (record.karten) record.karten = record.karten.filter((entry) => entry.agent !== agent); };
/** Eine abgeschlossene Karte bleibt gemerkt: Hochgeladen wird oft erst danach, und dafür zählt sie noch. */
export function closeCard(record, card) {
  record.karten = cardsOf(record).filter((entry) => !same(entry, card));
  record.fertig = [{ ...card, zeit: Date.now() }, ...(record.fertig ?? []).filter((entry) => !same(entry, card))].slice(0, LIMIT);
  delete record.karte; delete record.stand;
}

export const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}` || name === type) ?? null;

const first = (record) => record?.auftrag ?? startPrompt(record?.transcript);
/** Merkt aus der ersten Nachricht, als was die Sitzung gestartet ist: Dann steht sie noch in keinem Protokoll. Gemerkt wird nur die Zeile mit dem Typ, nie der Auftrag. */
export function rememberStart(record, prompt) {
  if (record.auftrag !== undefined || startPrompt(record.transcript)) return;
  const type = lineType(prompt);
  record.auftrag = type ? `Agententyp: ${AGENT_NAMES[type]}${lineIsGuess(prompt) ? " (vom Harness gesetzt)" : ""}` : "";
}
/** Als was die Sitzung wirklich gestartet ist: als Agent des Harness oder mit der Zeile „Agententyp: …“ im Startauftrag; null: ein Mensch hat sie geöffnet, oder es steht nirgends. */
export function startedAs(record) {
  const text = first(record);
  return pluginType(record?.agentType) ?? (lineIsGuess(text) ? null : lineType(text));
}
/** Der Typ, den der Harness selbst in den Startauftrag geschrieben hat, weil dort keiner stand. */
export const givenType = (record) => (lineIsGuess(first(record)) ? lineType(first(record)) : null);
// Ob eine Sitzung des Menschen Orchestrator ist, sagt immer der geltende Weg (roleOf); an der Karte gemerkt bliebe es stehen, wenn der Weg wechselt.
const saidType = (record) => (record?.typ === "orchestrator" && givenType(record) === null ? null : record?.typ ?? null);
/** Der Agententyp (Frage 21): der echte vom Start geht vor; sonst, was sie an ihrer Karte von sich gesagt hat; sonst die Vorgabe des Harness. null: eine Sitzung des Menschen. */
export const typeOf = (record) => startedAs(record) ?? saidType(record) ?? givenType(record);
/** Ob dieser Typ nur die Vorgabe des Harness ist. */
export const isGuess = (record) => givenType(record) !== null && saidType(record) === null;
