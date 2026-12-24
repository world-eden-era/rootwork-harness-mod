// Ob eine Karte gut genug ist, um danach zu arbeiten und zu prüfen. Nur, was sich ohne Modell sicher sagen lässt, nach den Kriterien von super-board (references/lint.md) und seinem
// Leser für Abhängigkeiten (super-board-deps.sh); den Sinn prüft auf den Wegen von super-board vor dem Lauf „/super-board lint“.
import { checklist, missing, points, section } from "./text.mjs";

const PLACEHOLDER = /(?<![\p{L}\d])(?:TODO|TBD|FIXME|etc|usw|und so weiter|and so on)(?![\p{L}\d])|(?:\.\.\.|…)\s*$/iu;
const VAGUE = /(?<!\p{L})(?:besser|schöner|schneller|moderner|modern|sauberer|hübscher|professioneller|übersichtlicher|ansprechend(?:er)?|ordentlich|schick|optimal(?:er)?|better|nicer|faster|cleaner|snappier|polished)(?!\p{L})/iu;
// Eine Zahl, ein Zitat oder ein Name aus dem Code machen auch ein weiches Wort prüfbar.
const MEASURED = /\d|`[^`]+`|„[^“]+“|"[^"]+"/u;
/** So viele Kriterien sieht das Ticketformat von super-board je Karte vor (ticket-format.md: 2 bis 5). */
const MANY = 5;

const words = (text) => text.split(/\s+/u).filter((word) => /[\p{L}\d]/u.test(word)).length;
const title = (name) => name[0].toUpperCase() + name.slice(1);
const indent = (line) => /^\s*/u.exec(line)[0].length;

/** Die Schritte, die für sich stehen: Wer Unterpunkte hat, wird über sie geprüft. */
function leaves(body) {
  const lines = String(body ?? "").split("\n");
  const steps = checklist(body).map((step, index) => ({ ...step, nummer: index + 1, tiefe: indent(lines[step.zeile]) }));
  return steps.map((step, index) => ({ ...step, oben: step.tiefe === steps[0].tiefe, blatt: !(steps[index + 1]?.tiefe > step.tiefe) }));
}

/** Worauf die Karte wartet, wie super-board es liest: `- #12 — warum` je Zeile oder genau `- None.`. */
function waitsReadable(body) {
  const rows = (section(body, "blocked by") ?? "").split("\n").map((line) => line.trim()).filter((line) => line.startsWith("- "));
  if (!rows.length) return false;
  if (rows.some((row) => /\bnone\b/iu.test(row))) return rows.length === 1 && !/#\d/u.test(rows[0]);
  return rows.every((row) => /#\d+/u.test(row));
}

/** `fehler`: danach kann niemand arbeiten. `hinweise`: geht, wird aber leicht verschieden verstanden. `board`: Die Karte läuft über super-board. */
export function quality(body, { board = false } = {}) {
  const fehler = [];
  const hinweise = [];
  const gaps = missing(body);
  if (gaps.punkte.length === 4) fehler.push("Der Auftrag fehlt (Problem, Intent, Goal, Scope).");
  else if (gaps.punkte.length) fehler.push(`Im Auftrag fehlt: ${gaps.punkte.map(title).join(", ")}.`);
  for (const [name, text] of Object.entries(gaps.inSpec ? {} : points(body))) {
    if (text && (words(text) < 2 || PLACEHOLDER.test(text))) fehler.push(`${title(name)} „${text}“ sagt zu wenig.`);
  }
  const steps = leaves(body);
  if (!steps.length) fehler.push("An der Karte steht kein Plan mit Schritten zum Abhaken.");
  for (const step of steps.filter((entry) => entry.blatt && !entry.done)) {
    const named = `Schritt ${step.nummer} „${step.text}“`;
    if (words(step.text) < 2 && !MEASURED.test(step.text)) fehler.push(`${named} sagt nicht, woran man sieht, dass er fertig ist.`);
    else if (PLACEHOLDER.test(step.text)) fehler.push(`${named} lässt offen, was dazugehört.`);
    else if (VAGUE.test(step.text) && !MEASURED.test(step.text)) hinweise.push(`${named} lässt sich nicht messen.`);
  }
  if (board) {
    const top = steps.filter((step) => step.oben).length;
    if (top > MANY) hinweise.push(`Die Karte hat ${top} Schritte; super-board rechnet mit höchstens ${MANY} je Karte. Teil sie in Unterkarten.`);
    if (!waitsReadable(body)) fehler.push("Der Abschnitt „## Blocked by“ fehlt oder ist nicht zu lesen: Es gehört „- None.“ hinein oder je Zeile „- #12 — warum“. Sonst beginnt super-board die Karte nie.");
  }
  return { fehler, hinweise };
}

/** Wie man es behebt, für die Meldungen, die eine Karte anhalten. */
export const REPAIR = "Der Planer trägt nach: „harness karte ergaenzen <Nummer> …“, für einen knappen Schritt prüfbare Unterpunkte mit „harness karte unterpunkte <Nummer> --unter <Schritt> -- …“.";
