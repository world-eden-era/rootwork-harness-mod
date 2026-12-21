// Was der Harness auf diesem Rechner über eine Sitzung weiß: eine Datei je Sitzung unter runtime/harness/sessions/. Der Plan und der Stand stehen an der Karte;
// hier steht nur, welche Sitzung mit welchem Agententyp an welcher Karte arbeitet und welcher Statuskommentar ihr gehört.
import fs from "node:fs";
import path from "node:path";
import { lineType } from "../models/pre-tool.mjs";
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

const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}` || name === type) ?? null;

/** Der Agententyp (Frage 21): was die Sitzung selbst gesagt hat, sonst als Agent gestartet, sonst die Zeile „Agententyp: …“ im Startauftrag, sonst Orchestrator. */
export const typeOf = (record) => record?.typ ?? pluginType(record?.agentType) ?? lineType(startPrompt(record?.transcript)) ?? "orchestrator";
