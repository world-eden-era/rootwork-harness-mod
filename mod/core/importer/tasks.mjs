// Eine Aufgabenliste lesen: Jeder Haken der obersten Ebene ist eine Aufgabe, eingerückte Haken darunter sind ihr Plan, und was sonst unter ihr steht, ist ihre Notiz.
// Zeilen, die zu keiner Aufgabe gehören, kommen eigens zurück, damit die Vorschau sie nennen kann. Es wird nur gelesen.
import { zeilenMitZaun } from "../roadmap/markdown.mjs";

const HAKEN = /^(\s*)(?:[-*+]|\d+[a-z]?[.)])\s+\[([ xX])\]\s+(\S.*)$/u;
const PUNKT = /^\s*(?:[-*+]|\d+[a-z]?[.)])\s+\S/u;
// Trennlinien und Kommentare sagen einem Leser nichts; sie fehlen niemandem.
const ZIERDE = /^\s*(?:([-*_])(?:\s*\1){2,}\s*|<!--.*-->\s*)$/u;
const einzug = (line) => /^\s*/u.exec(line)[0].replaceAll("\t", "    ").length;

/** Notizzeilen ohne die gemeinsame Einrückung und ohne Leerzeilen am Rand; null, wenn nichts bleibt. */
function notiz(lines) {
  const rand = Math.min(...lines.filter((line) => line.trim()).map(einzug));
  return lines.map((line) => line.replaceAll("\t", "    ").slice(Math.min(rand, einzug(line)))).join("\n").replace(/^(?:[ ]*\n)+/u, "").trimEnd() || null;
}

/** { aufgaben: [{ titel, done, ort, plan: [{ text, done }], notizen }], rest: [Zeile] } — `ort` sind die Überschriften über der Aufgabe. */
export function listeLesen(text) {
  const aufgaben = [];
  const rest = [];
  const ueberschriften = [];
  let current = null;
  let luecke = false;
  let imZaun = false;
  const dazu = (line) => { if (current) current.zeilen.push(line); else rest.push(line); };
  for (const { line, inFence } of zeilenMitZaun(text)) {
    if (inFence) {
      if (!imZaun && current && luecke && einzug(line) <= current.einzug) current = null;
      imZaun = true;
      dazu(line);
      continue;
    }
    imZaun = false;
    if (!line.trim()) { luecke = true; current?.zeilen.push(""); continue; }
    const head = /^(#{1,6})\s+(\S.*?)(?:\s+#+)?\s*$/u.exec(line);
    if (head) {
      ueberschriften.length = Math.min(ueberschriften.length, head[1].length - 1);
      ueberschriften[head[1].length - 1] = head[2];
      current = null;
    } else {
      const hit = HAKEN.exec(line);
      const innen = current !== null && einzug(line) > current.einzug;
      if (hit && innen) current.plan.push({ text: hit[3].trim(), done: hit[2] !== " " });
      else if (hit) aufgaben.push(current = { titel: hit[3].trim(), done: hit[2] !== " ", ort: ueberschriften.filter(Boolean).join(" › ") || null, plan: [], zeilen: [], einzug: einzug(line) });
      else if (!ZIERDE.test(line)) {
        // Eine Zeile ohne Einrückung gehört nur direkt unter der Aufgabe noch zu ihr; ein eigener Punkt nie.
        if (current && !innen && (luecke || PUNKT.test(line))) current = null;
        dazu(line);
      }
    }
    luecke = false;
  }
  return { aufgaben: aufgaben.map(({ zeilen, einzug: _, ...rest }) => ({ ...rest, notizen: zeilen.some((line) => line.trim()) ? notiz(zeilen) : null })), rest: rest.filter((line) => line.trim()) };
}
