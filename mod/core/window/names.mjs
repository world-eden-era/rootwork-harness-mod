// Wie eine Sitzung in der Auswahl des Fensters heißt. Zuerst zählt der Titel, den der Mensch in der App sieht; ohne ihn die erste Zeile seines ersten Auftrags. Gelesen wird nur das Protokoll
// der Sitzung auf diesem Rechner; gemerkt oder weitergegeben wird davon nichts.
import fs from "node:fs";
import { startPrompt } from "../sessions/store.mjs";

const TAIL = 256 * 1024;
const LENGTH = 60;
const cut = (text) => { const line = text.replace(/\s+/gu, " ").trim(); return line.length > LENGTH ? `${line.slice(0, LENGTH - 1).trimEnd()}…` : line; };

/** Das Ende einer Datei als Text; "" wenn es sie nicht gibt. Claude schreibt den Titel im Lauf der Sitzung immer wieder, der letzte steht nahe am Ende. */
function tail(file) {
  let handle = null;
  try {
    handle = fs.openSync(file, "r");
    const size = fs.fstatSync(handle).size;
    const buffer = Buffer.alloc(Math.min(size, TAIL));
    fs.readSync(handle, buffer, 0, buffer.length, size - buffer.length);
    return buffer.toString("utf8");
  } catch { return ""; }
  finally { if (handle !== null) fs.closeSync(handle); }
}

function titleOf(file) {
  for (const line of tail(file).split("\n").reverse()) {
    if (!/"type":"(?:custom|ai)-title"/u.test(line)) continue;
    try { const entry = JSON.parse(line); const title = entry.customTitle ?? entry.aiTitle; if (title) return cut(String(title)); } catch { /* eine abgeschnittene Zeile */ }
  }
  const first = startPrompt(file).split("\n").map((line) => line.trim()).find((line) => line && !line.startsWith("<"));
  return first ? cut(first) : null;
}

/** Titel und Beginn einer Sitzung aus ihrem Protokoll: { titel, seit }, je null, wenn es dort nicht steht. */
export function describe(record) {
  if (!record?.transcript) return { titel: null, seit: null };
  let seit = null;
  try { seit = Math.round(fs.statSync(record.transcript).birthtimeMs) || null; } catch { /* das Protokoll ist weg */ }
  return { titel: titleOf(record.transcript), seit };
}
