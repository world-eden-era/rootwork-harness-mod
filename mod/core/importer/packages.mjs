// Ein Arbeitspaket lesen: ein Ordner mit PACKAGE.md, OWNER.md, GATES.md und gates/ oder eine einzelne Paketdatei. Übernommen und gekürzt aus dem alten Harness
// (harness-core/importer/quelle.mjs); Dateipfade sammeln entfällt, weil der neue Import den Code nicht misst. Es wird nur gelesen.
import fs from "node:fs";
import path from "node:path";
import { readText } from "../lib/files.mjs";
import { abschnitteVon, normal, zeilenMitZaun } from "../roadmap/markdown.mjs";

const einzeilig = (text) => String(text ?? "").replace(/!\[[^\]]*\]\([^)]*\)/gu, "").replace(/\s+/gu, " ").trim();
/** Leerzeilen am Anfang und Leerraum am Ende weg. */
const randLeer = (text) => String(text ?? "").replace(/^(?:[ \t]*\n)+/u, "").replace(/\s+$/u, "");
const abschnittMit = (sections, pattern) => [...sections].find(([name]) => pattern.test(name))?.[1] ?? null;

/** Ein Feld des Kopfblocks (`**Problem:** …`) bis zum nächsten Feld oder zur nächsten Überschrift. */
export function feldLesen(text, name) {
  const lines = normal(text).split("\n");
  const head = new RegExp(`^\\*\\*${name}:?\\*\\*:?\\s*(.*)$`, "iu");
  const start = lines.findIndex((line) => head.test(line));
  if (start < 0) return null;
  const rest = [head.exec(lines[start])[1]];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\*\*[^*\n]+:?\*\*:?/u.test(lines[i]) || /^#{1,6}\s/u.test(lines[i])) break;
    rest.push(lines[i]);
  }
  return randLeer(rest.join("\n")) || null;
}

/** Der Auftrag aus OWNER.md: von `## Original request` bis `<!-- owner-end -->` (sonst bis zur nächsten Überschrift), wörtlich. */
export function ownerAuftrag(text) {
  const lines = normal(text).split("\n");
  const start = lines.findIndex((line) => /^##\s+Original request\s*$/iu.test(line));
  if (start < 0) return null;
  let end = lines.findIndex((line, i) => i > start && /^\s*<!--\s*owner-end\s*-->\s*$/u.test(line));
  if (end < 0) end = lines.findIndex((line, i) => i > start && /^##\s/u.test(line));
  return randLeer(lines.slice(start + 1, end < 0 ? lines.length : end).join("\n")) || null;
}

/** Die Haken `- [ ] <Kennung>: <Text>` einer Gate-Datei. */
export function gatesLesen(text) {
  return zeilenMitZaun(text).filter((l) => !l.inFence).map(({ line }) => /^\s*[-*] \[([ xX])\]\s+(\S.*)$/u.exec(line)).filter(Boolean)
    .map((hit) => { const id = /^([A-Za-z][A-Za-z0-9_.-]*):\s+(\S.*)$/u.exec(hit[2].trim()); return { text: einzeilig(id ? id[2] : hit[2]), done: hit[1] !== " " }; })
    .filter((entry) => entry.text);
}

/** Die Aufzählung eines Abschnitts „Abnahme“ oder „Acceptance“: je Punkt auf oberster Ebene ein Kriterium. */
export function abnahmeLesen(text) {
  const found = [];
  let current = null;
  for (const { line, inFence } of zeilenMitZaun(text)) {
    if (inFence) continue;
    const point = /^ {0,1}[-*]\s+(?:\[([ xX])\]\s+)?(\S.*)$/u.exec(line);
    if (point) {
      const contract = /^(C\d+)\s*->\s*\S+?:\s+(\S.*)$/u.exec(point[2].trim());
      current = { text: contract ? contract[2] : point[2].trim(), done: Boolean(point[1]?.trim()) };
      found.push(current);
    } else if (current && /^\s{2,}\S/u.test(line)) current.text += ` ${line.trim()}`;
    else if (line.trim() && !/^\s/u.test(line)) current = null;
  }
  return found.map((entry) => ({ ...entry, text: einzeilig(entry.text) })).filter((entry) => entry.text);
}

const menschlich = (kennung) => {
  const name = String(kennung).replace(/\.md$/iu, "").replace(/^\d+-/u, "").replace(/[-_]+/gu, " ").trim() || String(kennung);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

function kopfLesen(text, kennung) {
  const sections = abschnitteVon(text);
  const fulfillment = /^\s*Fulfillment:\s*(.*)$/imu.exec(abschnittMit(sections, /^Abschluss\b/iu) ?? text)?.[1].trim() ?? "";
  const erledigt = /^(?:erfuellt|erfüllt)(?![\p{L}])/iu.test(fulfillment) || /^\**Status\**:?\**\s*(?:geschlossen|closed)\b/imu.test(text);
  const original = /^Original title:\s*(\S.*?)\s*$/imu.exec(text);
  return {
    sections, erledigt, titel: original ? original[1].replace(/\.$/u, "") : menschlich(kennung),
    problem: feldLesen(text, "Problem"), intent: feldLesen(text, "Intent"), goal: feldLesen(text, "Goal") ?? feldLesen(text, "Ziel"), scope: feldLesen(text, "Scope"),
  };
}

function planAus(kriterien, kopf) {
  if (kriterien.length) return kriterien;
  const abnahme = abschnittMit(kopf.sections, /^(?:Abnahme|Acceptance)\b/iu);
  const points = abnahme ? abnahmeLesen(abnahme) : [];
  if (points.length) return points;
  return kopf.goal ? [{ text: einzeilig(kopf.goal), done: false }] : [];
}

/** Ein Paket als Karte: { kennung, titel, problem, intent, goal, scope, auftrag, plan, erledigt, hinweis }. Fehlende Teile ergänzt später der Planer. */
function alsKarte(kennung, kopf, auftrag, plan) {
  const hinweis = kopf.erledigt ? null : !auftrag ? "Die Quelle nennt keinen Auftrag." : !plan.length ? "Die Quelle nennt keinen Plan." : null;
  return { kennung, titel: kopf.titel, problem: kopf.problem, intent: kopf.intent, goal: kopf.goal, scope: kopf.scope, auftrag, plan, erledigt: kopf.erledigt, hinweis };
}

const ersatzAuftrag = (kopf) => [["Problem", kopf.problem], ["Intent", kopf.intent], ["Goal", kopf.goal]].filter(([, v]) => v).map(([n, v]) => `**${n}:** ${v}`).join("\n\n") || null;

/** Ein Ordner mit PACKAGE.md, sonst null. */
export function ordnerLesen(dir) {
  const text = readText(path.join(dir, "PACKAGE.md"));
  if (text === null) return null;
  const kennung = path.basename(dir);
  const kopf = kopfLesen(text, kennung);
  const owner = readText(path.join(dir, "OWNER.md"));
  const gates = readText(path.join(dir, "GATES.md"));
  const leafs = fs.existsSync(path.join(dir, "gates")) ? fs.readdirSync(path.join(dir, "gates")).filter((name) => /^leaf-.*\.md$/iu.test(name)).sort() : [];
  const kriterien = [gates, ...leafs.map((name) => readText(path.join(dir, "gates", name)))].filter((t) => t !== null).flatMap(gatesLesen);
  return alsKarte(kennung, kopf, (owner && ownerAuftrag(owner)) || ersatzAuftrag(kopf), planAus(kriterien, kopf));
}

/** Ob eine Markdown-Datei wie ein Paket aufgebaut ist (Kopffelder oder Auftrag); sonst ist sie eine Aufgabenliste. */
export const istPaketDatei = (text) => /^\*\*(Problem|Intent|Goal|Ziel):?\*\*/imu.test(text) || /^##\s+(Original request|Auftrag)\b/imu.test(text);

/** Eine einzelne Paketdatei. */
export function dateiLesen(file) {
  const text = readText(file);
  const kennung = path.basename(file).replace(/\.md$/iu, "");
  const kopf = kopfLesen(text, kennung);
  const eigener = abschnittMit(kopf.sections, /^(?:Original request|Auftrag)\b/iu);
  // Einleitung: der Text zwischen der ersten Überschrift und dem ersten Feld oder Abschnitt, ohne Zitatzeilen.
  const lines = normal(text).split("\n");
  const head = lines.findIndex((line) => /^#\s/u.test(line));
  const end = lines.findIndex((line, i) => i > head && (/^\*\*[^*\n]+:?\*\*/u.test(line) || /^##\s/u.test(line)));
  const intro = randLeer(lines.slice(head + 1, end < 0 ? lines.length : end).filter((line) => !/^\s*>/u.test(line)).join("\n"));
  const abnahme = abschnittMit(kopf.sections, /^(?:Abnahme|Acceptance)\b/iu);
  // Ohne Abschnitt „Abnahme“ zählen die Haken außerhalb des Plans.
  const haken = abnahme ? [] : gatesLesen([...kopf.sections].filter(([name]) => !/^Plan\b/iu.test(name)).map(([, body]) => body).join("\n"));
  return alsKarte(kennung, kopf, randLeer(eigener ?? "") || intro || ersatzAuftrag(kopf), planAus(haken, kopf));
}
