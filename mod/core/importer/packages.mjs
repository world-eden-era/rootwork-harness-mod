// Ein Arbeitspaket lesen: ein Ordner mit PACKAGE.md, OWNER.md, GATES.md und gates/ oder eine einzelne Paketdatei. Übernommen und gekürzt aus dem alten Harness
// (harness-core/importer/quelle.mjs); Dateipfade sammeln entfällt, weil der neue Import den Code nicht misst. Es wird nur gelesen.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, readText } from "../lib/files.mjs";
import { abschnitteVon, normal, zeilenMitZaun } from "../roadmap/markdown.mjs";
import { merken } from "./hints.mjs";

const einzeilig = (text) => String(text ?? "").replace(/!\[[^\]]*\]\([^)]*\)/gu, "").replace(/\s+/gu, " ").trim();
/** Leerzeilen am Anfang und Leerraum am Ende weg. */
const randLeer = (text) => String(text ?? "").replace(/^(?:[ \t]*\n)+/u, "").replace(/\s+$/u, "");
const abschnittMit = (sections, pattern) => [...sections].find(([name]) => pattern.test(name))?.[1] ?? null;
const ABNAHME = /^(?:Abnahme|Acceptance)\b/iu;
const AUFTRAG = /^(?:Original request|Originalauftrag|Auftrag)\b/iu;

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
  const start = lines.findIndex((line) => /^##\s+(?:Original request\s*$|Originalauftrag\b)/iu.test(line));
  if (start < 0) return null;
  let end = lines.findIndex((line, i) => i > start && /^\s*<!--\s*owner-end\s*-->\s*$/u.test(line));
  if (end < 0) end = lines.findIndex((line, i) => i > start && /^##\s/u.test(line));
  return randLeer(lines.slice(start + 1, end < 0 ? lines.length : end).join("\n")) || null;
}

/** Die Haken `- [ ] <Kennung>: <Text>` einer Gate-Datei oder eines Plans (dort auch `1. [ ] <Text>`). */
export function gatesLesen(text) {
  return zeilenMitZaun(text).filter((l) => !l.inFence).map(({ line }) => /^\s*(?:[-*+]|\d+[a-z]?[.)])\s+\[([ xX])\]\s+(\S.*)$/u.exec(line)).filter(Boolean)
    .map((hit) => { const id = /^((?=\S*\d)[A-Za-z][A-Za-z0-9_.-]*):\s+(\S.*)$/u.exec(hit[2].trim()); return { text: einzeilig(id ? id[2] : hit[2]), done: hit[1] !== " " }; })
    .filter((entry) => entry.text);
}

/** Die Aufzählung eines Abschnitts „Abnahme“ oder „Acceptance“: je Punkt auf oberster Ebene ein Kriterium. `fertig`: ob ein Punkt ohne Kästchen als erfüllt gilt. */
export function abnahmeLesen(text, fertig = false) {
  const found = [];
  let current = null;
  for (const { line, inFence } of zeilenMitZaun(text)) {
    if (inFence) continue;
    const point = /^ {0,1}[-*]\s+(?:\[([ xX])\]\s+)?(\S.*)$/u.exec(line);
    if (point) {
      const contract = /^(C\d+)\s*->\s*\S+?:\s+(\S.*)$/u.exec(point[2].trim());
      current = { text: contract ? contract[2] : point[2].trim(), done: point[1] === undefined ? fertig : point[1] !== " " };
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

// --- Abgeschlossen oder offen ---------------------------------------------------

// „fertig“ und „erledigt“ zählen nur für sich: „fertig gebaut, Abnahme offen“ ist nicht abgeschlossen.
const JA = /^(?:(?:goal\s+)?erf(?:ue|ü)llt|(?:ab)?geschlossen|closed)(?![\p{L}])|^(?:erledigt|fertig|done)(?=\s*(?:$|[.,;:()–—-]))/iu;
const WEG = /^(?:stillgelegt|verworfen|gestrichen|eingestellt|aufgegangen|zusammengef(?:ue|ü)hrt|abgel(?:oe|ö)st|abgebrochen)(?![\p{L}])/iu;
const NEIN = /^(?:$|[-–—]+$|offen|nicht|noch|teilweise|in arbeit|geplant|laufend|l(?:ae|ä)uft|wartet|pausiert|bereit|entwurf|vorschlag|aktiv|open|todo|building|ready|backlog|review|blocked|blockiert|keine|unbekannt)(?![\p{L}])/iu;
const RESTE = /(?<![\p{L}])(?:offen|ausstehend|steht aus|fehlt|nicht erf(?:ue|ü)llt|außer|ausser|bis auf)(?![\p{L}])/iu;
const deutbar = (wert) => wert !== "" && [JA, WEG, NEIN].some((muster) => muster.test(wert));
const ohneBetonung = (text) => text.trim().replace(/^[*_`]+|[*_`]+$/gu, "").trim();

/**
 * Was die Zeilen zu `name` sagen: „Status: …“, auch fett, als Listenpunkt oder in einer Tabelle. Dort zählt die Zeile, die mit dem Namen beginnt, oder die Spalte, die so heißt, wenn genau
 * eine Zeile darunter steht; mehrere führen etwas anderes auf als dieses Paket. Wo der Name auch eine Überschrift sein kann, zählt nur ein Wert, der wirklich ein Stand ist.
 */
function werte(lines, name) {
  const zeile = new RegExp(`^(?:\\s*| ?(?:[-*+]|\\d+[.)])\\s+)\\**${name}\\**:\\**\\s*(.*)$`, "iu");
  const heisst = (zelle) => zelle?.replace(/[*_`:]+$/u, "").toLowerCase() === name.toLowerCase();
  const gefunden = [];
  let tabelle = [];
  for (const line of [...lines, ""]) {
    if (/^\s*\|/u.test(line)) { tabelle.push(line.trim().replace(/^\||\|$/gu, "").split("|").map(ohneBetonung)); continue; }
    const mitKopf = tabelle[1]?.every((zelle) => /^:?-+:?$/u.test(zelle));
    const reihen = mitKopf ? tabelle.slice(2) : tabelle;
    const spalte = mitKopf ? tabelle[0].findIndex(heisst) : -1;
    if (spalte === 0 && deutbar(tabelle[0][1] ?? "")) gefunden.push(tabelle[0][1]);
    else if (spalte >= 0 && reihen.length === 1) gefunden.push(reihen[0][spalte] ?? "");
    gefunden.push(...reihen.filter((zellen) => heisst(zellen[0]) && ((mitKopf && zellen.length === 2) || deutbar(zellen[1] ?? ""))).map((zellen) => zellen[1]));
    tabelle = [];
    const wert = zeile.exec(line)?.[1];
    if (wert !== undefined) gefunden.push(ohneBetonung(wert));
  }
  return gefunden;
}

/** Was ein Paket selbst über seinen Abschluss sagt: { erledigt, verworfen, zweifel }. `zweifel` ist die Zeile, die nicht dazu passt oder nicht zu deuten ist. */
function abschlussLesen(text, sections) {
  const frei = (part) => zeilenMitZaun(part).filter((l) => !l.inFence).map((l) => l.line);
  const zeilen = frei(text);
  const status = werte(zeilen, "Status");
  const erfuellt = werte(frei(abschnittMit(sections, /^Abschluss\b/iu) ?? text), "Fulfillment").slice(0, 1);
  const alle = [...erfuellt, ...status];
  const verworfen = alle.find((wert) => WEG.test(wert));
  const ja = alle.find((wert) => JA.test(wert));
  const nein = alle.find((wert) => NEIN.test(wert));
  const erledigt = Boolean(verworfen ?? ja);
  const zweifel = verworfen ? null
    : ja !== undefined ? (RESTE.test(ja) ? ja : nein ?? null)
      : alle.find((wert) => wert && !NEIN.test(wert)) ?? null;
  return { erledigt, verworfen: Boolean(verworfen), zweifel };
}

function kopfLesen(text, kennung) {
  const sections = abschnitteVon(text);
  const original = /^Original title:\s*(\S.*?)\s*$/imu.exec(text) ?? /^#\s+Karte:\s*(\S.*?)\s*$/mu.exec(text);
  return {
    text, sections, ...abschlussLesen(text, sections), titel: original ? original[1].replace(/\.$/u, "") : menschlich(kennung),
    problem: feldLesen(text, "Problem"), intent: feldLesen(text, "Intent"), goal: feldLesen(text, "Goal") ?? feldLesen(text, "Ziel"), scope: feldLesen(text, "Scope"), kontext: feldLesen(text, "Context"),
    karte: einzeilig(feldLesen(text, "Karte")?.split("\n")[0]),
  };
}

/** Der Plan: die Kriterien der Gate-Dateien, sonst die Haken des Plans und die Punkte der Abnahme (oder die Haken außerhalb des Plans), sonst das Ziel. */
function planAus(kriterien, kopf) {
  if (kriterien.length) return kriterien;
  const fertig = kopf.erledigt && !kopf.verworfen;
  const abnahme = abschnittMit(kopf.sections, ABNAHME);
  const punkte = abnahme ? abnahmeLesen(abnahme, fertig) : gatesLesen([...kopf.sections].filter(([name]) => !/^Plan\b/iu.test(name)).map(([, body]) => body).join("\n"));
  const alle = [...gatesLesen(abschnittMit(kopf.sections, /^Plan\b/iu) ?? ""), ...punkte];
  return alle.length ? alle : kopf.goal ? [{ text: einzeilig(kopf.goal), done: fertig }] : [];
}

/** Ein Paket als Karte: { kennung, titel, problem, intent, goal, scope, auftrag, plan, erledigt, grund, bezug, angaben, hinweis }. Fehlende Teile ergänzt später der Planer. */
function alsKarte(kennung, kopf, auftrag, plan, hinweise) {
  const offen = plan.filter((punkt) => !punkt.done).length;
  // Was an einer offenen Karte unklar ist, steht an der Karte selbst: So zeigt die Vorschau jede und nicht nur ein Beispiel.
  const hinweis = kopf.erledigt ? null
    : kopf.zweifel !== null ? "Ob ein Arbeitspaket abgeschlossen ist, steht nicht eindeutig darin; die Karte kommt offen."
      : plan.length && !offen ? "Ein Arbeitspaket hat alle Punkte abgehakt, nennt sich aber nicht abgeschlossen; die Karte kommt offen."
        : !auftrag ? "Die Quelle nennt keinen Auftrag." : !plan.length ? "Die Quelle nennt keinen Plan." : null;
  if (kopf.erledigt && kopf.zweifel !== null) merken(hinweise, "Ein Arbeitspaket nennt sich abgeschlossen, sagt aber auch etwas anderes; die Karte kommt abgeschlossen.", `${kopf.titel}: ${kopf.zweifel}`);
  if (kopf.erledigt && !kopf.verworfen && offen) merken(hinweise, "Ein abgeschlossenes Arbeitspaket hat noch offene Punkte; die Karte kommt abgeschlossen, die Haken bleiben offen.", kopf.titel);
  const neu = !kopf.karte || /^neu\b/iu.test(kopf.karte);
  return {
    kennung, titel: kopf.titel, problem: kopf.problem, intent: kopf.intent, goal: kopf.goal, scope: kopf.scope, auftrag, plan, erledigt: kopf.erledigt, verworfen: kopf.verworfen, bezug: neu ? null : kopf.karte, hinweis,
    angaben: [...(kopf.kontext ? [{ name: "Kontext", text: kopf.kontext }] : []), ...(neu ? [] : [{ name: "Karte in der Quelle", text: kopf.karte }])],
  };
}

const ersatzAuftrag = (kopf) => [["Problem", kopf.problem], ["Intent", kopf.intent], ["Goal", kopf.goal]].filter(([, v]) => v).map(([n, v]) => `**${n}:** ${v}`).join("\n\n") || null;

const GELESEN = /^(?:PACKAGE\.md|KARTE\.md|OWNER\.md|GATES\.md|gates)$/iu;
const GENUTZT = /^(?:Plan|Abnahme|Acceptance|Abschluss|Auftrag|Original ?(?:request|auftrag)|Gates?)\b/iu;

/** Was in der Datei steht und nicht in der Karte: Die Karte nennt die Datei, der Rest bleibt dort. */
function restMerken(kopf, titel, hinweise) {
  const rest = [...kopf.sections].filter(([name, body]) => body && !GENUTZT.test(name)).map(([name]) => name);
  if (rest.length) merken(hinweise, "Weitere Abschnitte eines Arbeitspakets kommen nicht mit; sie stehen weiter in seiner Datei.", `${titel}: ${rest.join(", ")}`);
}

/** Ein Ordner mit PACKAGE.md; ohne sie genügt KARTE.md oder ein Auftrag in OWNER.md. Sonst null. */
export function ordnerLesen(dir, hinweise = []) {
  const datei = ["PACKAGE.md", "KARTE.md", "OWNER.md"].find((name) => readText(path.join(dir, name)) !== null);
  if (!datei) return null;
  const kennung = path.basename(dir);
  const kopf = kopfLesen(readText(path.join(dir, datei)), kennung);
  const owner = readText(path.join(dir, "OWNER.md"));
  const auftrag = (owner && ownerAuftrag(owner)) || feldLesen(kopf.text, "Auftrag") || randLeer(abschnittMit(kopf.sections, /^Auftrag\b/iu)) || ersatzAuftrag(kopf);
  if (datei === "OWNER.md" && !auftrag) return null;
  const gates = readText(path.join(dir, "GATES.md"));
  const leafs = fs.existsSync(path.join(dir, "gates")) ? fs.readdirSync(path.join(dir, "gates")).filter((name) => /^leaf-.*\.md$/iu.test(name)).sort() : [];
  const kriterien = [gates, ...leafs.map((name) => readText(path.join(dir, "gates", name)))].filter((t) => t !== null).flatMap(gatesLesen);
  if (datei !== "PACKAGE.md") merken(hinweise, "In einem Paketordner fehlt die PACKAGE.md; die Karte entsteht aus KARTE.md oder OWNER.md.", kennung);
  restMerken(kopf, kopf.titel, hinweise);
  const weitere = fs.readdirSync(dir).filter((name) => !GELESEN.test(name) && !name.startsWith("."));
  if (weitere.length) merken(hinweise, "Weitere Dateien im Ordner eines Arbeitspakets kommen nicht mit; sie bleiben im Projekt liegen.", `${kennung}/${weitere[0]}`);
  return alsKarte(kennung, kopf, auftrag, planAus(kriterien, kopf), hinweise);
}

/** Ob ein Ordner aussieht wie ein Paket: Er enthält eine der Dateien, aus denen eine Karte werden kann. */
export const istPaketOrdner = (dir) => isDirectory(dir) && ["PACKAGE.md", "KARTE.md", "OWNER.md"].some((name) => fs.existsSync(path.join(dir, name)));

/** Ob eine Markdown-Datei wie ein Paket aufgebaut ist (Kopffelder oder Auftrag); sonst ist sie eine Aufgabenliste. */
export const istPaketDatei = (text) => /^\*\*(Problem|Intent|Goal|Ziel):?\*\*/imu.test(text) || /^##\s+(Original request|Originalauftrag|Auftrag)\b/imu.test(text);

/** Eine einzelne Paketdatei. */
export function dateiLesen(file, hinweise = []) {
  const text = readText(file);
  const kennung = path.basename(file).replace(/\.md$/iu, "");
  const kopf = kopfLesen(text, kennung);
  const eigener = abschnittMit(kopf.sections, AUFTRAG);
  // Einleitung: der Text zwischen der ersten Überschrift und dem ersten Feld oder Abschnitt, ohne Zitatzeilen.
  const lines = normal(text).split("\n");
  const head = lines.findIndex((line) => /^#\s/u.test(line));
  const end = lines.findIndex((line, i) => i > head && (/^\*\*[^*\n]+:?\*\*/u.test(line) || /^##\s/u.test(line)));
  const intro = randLeer(lines.slice(head + 1, end < 0 ? lines.length : end).filter((line) => !/^\s*>/u.test(line)).join("\n"));
  restMerken(kopf, kopf.titel, hinweise);
  return alsKarte(kennung, kopf, randLeer(eigener ?? "") || feldLesen(text, "Auftrag") || intro || ersatzAuftrag(kopf), planAus([], kopf), hinweise);
}
