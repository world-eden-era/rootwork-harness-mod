// Was der Harness auf diesem Rechner über eine Sitzung weiß: eine Datei je Sitzung unter runtime/harness/sessions/. Der Plan und der Stand stehen an der Karte;
// hier steht nur, welche Sitzung mit welchem Agententyp an welcher Karte arbeitet und welcher Statuskommentar ihr gehört.
import fs from "node:fs";
import path from "node:path";
import { lineIsGuess, lineType } from "../models/pre-tool.mjs";
import { TYPES } from "../lib/defaults.mjs";
import { readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { PLUGIN_NAME, runtimeDir } from "../lib/root.mjs";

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

export function all(harness) {
  let names = [];
  try { names = fs.readdirSync(folder(harness)); } catch { return []; }
  return names.filter((name) => name.endsWith(".json")).map((name) => read(harness, name.slice(0, -5))).filter((record) => record?.id);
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

const LIMIT = 20;
const same = (a, b) => a.nummer === b.nummer && a.repo?.toLowerCase() === b.repo?.toLowerCase();

/** Die Karten, an denen diese Sitzung und ihre Agenten arbeiten, die jüngste zuerst: [{ projekt, repo, nummer, titel, agent, typ }]. `agent` null ist die Sitzung selbst. */
export const cardsOf = (record) => record?.karten ?? (record?.karte ? [{ agent: null, ...record.karte }] : []);
/** Die Karte eines Agenten; hat er keine eigene, die der Sitzung, sonst die jüngste. */
export const cardOf = (record, agent = null) => { const all = cardsOf(record); return all.find((entry) => entry.agent === (agent ?? null)) ?? all.find((entry) => entry.agent === null) ?? all[0] ?? null; };
export function openCard(record, card) {
  record.karten = [card, ...cardsOf(record).filter((entry) => !(same(entry, card) && entry.agent === card.agent))].slice(0, LIMIT);
  record.fertig = (record.fertig ?? []).filter((entry) => !same(entry, card));
  delete record.karte; delete record.stand; delete record.hinweis; delete record.ohneKarte;
}
/** Eine abgeschlossene Karte bleibt gemerkt: Hochgeladen wird oft erst danach, und dafür zählt sie noch. */
export function closeCard(record, card) {
  record.karten = cardsOf(record).filter((entry) => !same(entry, card));
  record.fertig = [{ ...card, zeit: Date.now() }, ...(record.fertig ?? []).filter((entry) => !same(entry, card))].slice(0, LIMIT);
  delete record.karte; delete record.stand;
}

export const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}` || name === type) ?? null;

const first = (record) => record?.auftrag ?? startPrompt(record?.transcript);
/** Als was die Sitzung wirklich gestartet ist: als Agent des Harness oder mit der Zeile „Agententyp: …“ im Startauftrag; null: ein Mensch hat sie geöffnet, oder es steht nirgends. */
export function startedAs(record) {
  const text = first(record);
  return pluginType(record?.agentType) ?? (lineIsGuess(text) ? null : lineType(text));
}
/** Der Typ, den der Harness selbst in den Startauftrag geschrieben hat, weil dort keiner stand. */
export const givenType = (record) => (lineIsGuess(first(record)) ? lineType(first(record)) : null);
/** Der Agententyp (Frage 21): der echte vom Start geht vor; sonst, was sie an ihrer Karte von sich gesagt hat; sonst die Vorgabe des Harness. null: eine Sitzung des Menschen. */
export const typeOf = (record) => startedAs(record) ?? record?.typ ?? givenType(record);
