// Woran der Harness erkennt, als was ein Agent oder eine Untersitzung arbeitet: am Namen (rootwork-harness:bauer), an der Zeile „Agententyp: Bauer“ im Auftrag, sonst daran, was zuerst
// verlangt ist. Dieselben Wörter benutzt die Hülle um einen Ablauf (workflow.mjs).
import { ROLE_NAMES, TYPES } from "../lib/defaults.mjs";
import { PLUGIN_NAME } from "../lib/root.mjs";

const TYPE_LINE = /^[ \t>*-]*Agententyp:[ \t*]*(\p{L}+)[ \t*]*(?:\(([^)\n]*)\))?/imu;
const BY_NAME = { ...Object.fromEntries(Object.entries(ROLE_NAMES).map(([type, name]) => [name.toLowerCase(), type])), pruefer: "pruefer" };

/** Die Zeile „Agententyp: …“: { typ, geraten, schwere } oder null. `geraten`: Der Harness hat sie geschrieben, weil keine da war; `schwere`: leicht oder schwer beim Bauer. */
export function typeLine(text) {
  const found = TYPE_LINE.exec(String(text ?? ""));
  const typ = found ? BY_NAME[found[1].toLowerCase()] ?? null : null;
  const note = found?.[2]?.toLowerCase() ?? "";
  return typ ? { typ, geraten: note.includes("vom harness"), schwere: typ === "bauer" ? /leicht|schwer/u.exec(note)?.[0] ?? null : null } : null;
}
/** Das Projekt aus der Zeile „Projekt: <Name>“, wenn es im Harness eingetragen ist: So bekommt auch ein Agent aus dem Harness-Ordner die Werte seines Projekts. */
export function lineProject(text, settings) {
  const named = /^[ \t>*-]*Projekt:[ \t*]*([^\n*(]+)/imu.exec(String(text ?? ""))?.[1]?.trim().toLowerCase();
  return Object.keys(settings.projekte ?? {}).find((id) => id.toLowerCase() === named) ?? null;
}
export const lineType = (text) => typeLine(text)?.typ ?? null;
/** Der Orchestrator, den der Harness in einem Auftrag genannt hat (sessions/team.mjs), oder null. Eine selbst geschriebene Zeile zählt nicht: Sie könnte geraten sein. */
export const namedLeader = (text) => /^Orchestrator: (local_[\w-]+) \(vom Harness gesetzt\)/mu.exec(String(text ?? ""))?.[1] ?? null;
export const withoutLeader = (text) => String(text ?? "").replace(/^[ \t>*-]*Orchestrator:.*local_.*(?:\r?\n|$)/gimu, "");
/** Die Karte aus der Zeile „Karte: #12“ eines Auftrags, oder null. */
export const cardLine = (text) => Number(/^[ \t>*-]*Karte:[ \t*]*#?(\d{1,6})\b/imu.exec(String(text ?? ""))?.[1]) || null;
/** Die Karte eines Auftrags: aus dieser Zeile, sonst die eine, die er „Karte“ oder „Issue“ nennt; bei keiner oder mehreren null. */
export function orderCard(text) {
  const named = [...new Set([...String(text ?? "").matchAll(/\b(?:issue|karte)\s*#?(\d{1,6})\b/giu)].map((match) => Number(match[1])))];
  return cardLine(text) ?? (named.length === 1 ? named[0] : null);
}
/** Ob die Zeile vom Harness kommt, weil im Auftrag keine stand: dann ist sie nur eine Vorgabe. */
export const lineIsGuess = (text) => typeLine(text)?.geraten === true;
export const pluginType = (name) => TYPES.find((type) => name === `${PLUGIN_NAME}:${type}`) ?? null;

/** Agenten ohne eigene Aufgabe: Nur für sie gelten die Werte eines Agententyps. Explore, Plan und die Agenten anderer Plugins behalten ihre eigenen. */
export const GENERAL = ["general-purpose", "claude", "workflow-subagent"];

/** Wörter, an denen man die Arbeit erkennt; es zählt, was im Auftrag zuerst steht („Baue X und prüfe es“ ist Bauen). */
const STEMS = {
  pruefer: "prüf|pruef|überprüf|ueberpruef|review|verif|kontrollier|begutacht|gegenles|audit|refut|widerleg",
  tester: "test|ausprobier|probier|qa(?!\\p{L})",
  planer: "plane(?!\\p{L})|planen|planung|entwirf|entwerf|spezifi|spec(?!\\p{L})|karten? schneid|in karten",
  bauer: "bau|einbau|ausbau|umbau|build|implement|umsetz|setze|beheb|behebe|reparier|fix|schreib|änder|aender|erstell|ergänz|migrier|migrat|transform|leg|anleg",
  sitzung: "recherch|lies|lese|such|finde|untersuch|analysier|vergleich|miss|messe|sammel|sammle|erklär|fass|research|read|search|find|investigat|explor|compare|summar",
};
// Der Stamm mit einer Endung und dann Schluss: „Prüfungsformular“, „Testdaten“ und „Suchfeld“ sagen, worum es geht, nicht, was zu tun ist.
const END = "(?:e|en|n|es|est|et|t|te|s|er|ere|eren|iere|ieren|iert|ier|ung|ungen|ing|ed|ation|ate|ate?s|ion|y|ize|ise|h|w)?(?![\\p{L}]|-\\p{L})";
export const CLUES = Object.fromEntries(Object.entries(STEMS).map(([typ, words]) => [typ, `(?:${words})${END}`]));
/** Der Agententyp nach dem ersten erkennbaren Wort, oder null. */
export function guessType(text) {
  let best = null;
  for (const [typ, words] of Object.entries(CLUES)) {
    const at = new RegExp(`(?<!\\p{L})(?:${words})`, "iu").exec(String(text ?? ""))?.index;
    if (at !== undefined && (!best || at < best.at)) best = { typ, at };
  }
  return best?.typ ?? null;
}
