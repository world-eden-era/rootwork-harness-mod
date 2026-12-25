// Wie ein Satz den geschützten Zweig nennt: als Ziel („bring das auf main“, „committen und auf main“), mit seiner Art („auf den Zweig main“) und in einer Auswahl („main oder dev?“).
import { literal, WORKED } from "./consent-words.mjs";

const NAME = "[\\p{L}\\p{N}_./-]+";
const TO = "(?:(?:auf|nach|in)\\s+)?(?:(?:den|dem)\\s+)?";
const WHERE = /(?<!\p{L})(?:(?:auf|in|nach)\s+welche\p{L}*\s+(?:zweig|branch)|wohin)(?!\p{L})/giu;

/** Die Muster zu den geschützten Zweigen: { guarded, into, simple, chosen }. */
export function targets(branches) {
  const list = branches.map(literal).join("|");
  const main = `(?<![\\p{L}\\p{N}_/-])(?:hauptzweig|${list})(?![\\p{L}\\p{N}_/-])`;
  const guarded = new RegExp(main, "iu");
  const to = `auf\\s(?:${list})(?![\\p{L}\\p{N}_/-])`;
  const verb = "(?:bring|schieb|spiel|hau|stell|pack|zieh|tu|leg)";
  const kind = new RegExp(`(?<!\\p{L})(?:zweig|branch)\\s+["„'(]?(${list})(?![\\p{L}\\p{N}_/-])["“')]?|(?<![\\p{L}\\p{N}_/-])(${list})[\\s-](?:zweig|branch)(?!\\p{L})`, "giu");
  const either = new RegExp(`(?<![\\p{L}\\p{N}_./-])(?!\\p{L}+en\\s)${NAME}\\s+oder\\s+${TO}${main}|${main}\\s+oder\\s+${TO}${NAME}`, "giu");
  const simple = (text) => text.replace(kind, "$1$2");
  return {
    guarded,
    // „Bring das auf main“ und „ab auf main“ meinen Hochladen; „der Stand auf main ist alt“ nicht, darum zählt der Zweig nur mit einem Tun.
    into: [`${verb}e?\\s(?:es|das|den|die|sie|ihn|alles)\\s(?:[^.!?\\n]{0,40}\\s)?${to}`, `${to}\\s(?:damit|haben|${verb}en)`, `(?:ab|rauf|hoch|raus)\\s(?:damit\\s)?${to}`, `ich\\s(?:brauche?|hätte|will|möchte)\\s(?:gerne?\\s)?(?:das|es|alles)\\s(?:[^.!?\\n]{0,30}\\s)?${to}(?=\\W*$)`,
      `dass\\s(?:das|es|alles)\\s(?:[^.!?\\n]{0,30}\\s)?${to}\\s(?:ist|landet|kommt)(?=\\W*$)`,
      `(?:kann|soll|darf|muss)\\s(?:[^.!?\\n]{0,40}\\s)?${to}(?=\\s*[.!?;]*$)`, `${WORKED}${to}(?=\\W*$)`],
    /** „auf den Zweig main“ und „auf den main-Branch“ heißen „auf den main“. */
    simple,
    /** Die Frage, wenn die Antwort aus „Auf welchen Zweig soll ich hochladen, main oder dev?“ den geschützten Zweig wählt: „Auf main soll ich hochladen, main?“. */
    chosen(sentence) {
      const sides = simple(sentence.replace(either, branches[0])).replace(WHERE, `auf ${branches[0]}`).split(/\s+oder\s+/iu).filter((side) => guarded.test(side));
      return sides.length === 1 ? `${sides[0].replace(/[?\s]+$/u, "")}?` : sentence;
    },
  };
}
