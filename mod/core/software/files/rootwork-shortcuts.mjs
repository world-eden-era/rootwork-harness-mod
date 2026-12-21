#!/usr/bin/env node
// Lesebefehl der super-collect-Quelle "ponytail-debt": die `shortcut:`-Kommentare im Code, als JSON-Liste auf der Standardausgabe.
//
//   node .claude/bin/rootwork-shortcuts.mjs
//
// Nur lesend: liest die von Git verfolgten Textdateien des Projekts und schreibt nichts. Endet immer mit Exit 0, auch ohne Treffer
// (dann `[]`) und außerhalb eines Git-Arbeitsbaums; super-collect (`collect_custom.py`) meldet eine Quelle sonst als nicht
// erreichbar. Gefunden werden Kommentare der Form `// shortcut: Grund (Auslöser)`, `# shortcut: …`, `/* shortcut: … */` und die
// älteren `ponytail:`-Kommentare derselben Form. Jeder Treffer ist ein Datensatz
// { id, title, body, url }: id = Pfad und Text (ohne Zeilennummer, damit ein verschobener Kommentar dieselbe Karte bleibt).
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

const MAX_DATEI = 512 * 1024;
const MAX_TREFFER = 200;
const MUSTER = /(?:\/\/|#|\/\*|<!--|--|;)\s*(?:shortcut|ponytail):\s*(.+?)\s*(?:\*\/|-->)?\s*$/iu;

function dateien() {
  const lauf = spawnSync("git", ["ls-files", "-z"], { cwd: process.cwd(), encoding: "utf8", windowsHide: true, maxBuffer: 1 << 28 });
  if (lauf.status !== 0 || lauf.error) return [];
  return lauf.stdout.split("\0").filter(Boolean).sort();
}

const treffer = [];
for (const rel of dateien()) {
  if (treffer.length >= MAX_TREFFER) break;
  if (rel.endsWith("rootwork-shortcuts.mjs")) continue; // dieses Programm nennt das Muster in seinen Kommentaren
  let inhalt;
  try {
    const datei = path.resolve(process.cwd(), rel);
    if (!statSync(datei).isFile() || statSync(datei).size > MAX_DATEI) continue;
    inhalt = readFileSync(datei);
  } catch { continue; }
  if (inhalt.includes(0)) continue; // binär
  const zeilen = inhalt.toString("utf8").split(/\r?\n/u);
  for (const [i, zeile] of zeilen.entries()) {
    const gefunden = MUSTER.exec(zeile);
    if (!gefunden) continue;
    const text = gefunden[1].trim();
    treffer.push({ id: `${rel}#${text}`, title: text.slice(0, 120), body: `${rel}:${i + 1}\n${zeile.trim()}`, url: null });
    if (treffer.length >= MAX_TREFFER) break;
  }
}
process.stdout.write(JSON.stringify(treffer, null, 2) + "\n");
