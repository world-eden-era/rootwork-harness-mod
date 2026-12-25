// Ein Ja gilt für genau die genannte Sache: welche Nummer eines Pull Requests und welche Version ein Satz nennt und ob es die des Befehls ist.
import { EXCEPT } from "./consent-words.mjs";

const PULL = "(?:pull[\\s-]?requests?|prs?|mrs?)";
const AND_MORE = `(?:\\s*(?:,|und|&|\\+|sowie|bis)\\s*(?:(?:${PULL}|den|nr\\.?|nummer|karte)\\s*)?#?\\d+(?:er)?(?![\\d.]))*`;
export const NUMBERS = {
  merge: new RegExp(`(?<![\\p{L}\\p{N}])(?:${PULL}\\s*(?:nr\\.?\\s*|nummer\\s*)?#?|#|merg\\p{L}*\\s+(?:nr\\.?\\s*|nummer\\s*)?|(?:den|dem)\\s+(?=\\d+er)|(?<=(?:außer|ausser|ohne|nicht|bis\\s+auf)\\s+(?:(?:den|dem|die)\\s+)?)#?)\\d+(?:er)?${AND_MORE}(?!\\s*(?:minuten|stunden|mal|uhr|tage))`, "giu"),
  release: /(?<![\p{L}\p{N}._/-])(?:(?:version|fassung|tag|releas\p{L}*|veröffentlich\p{L}*)\s+(?:nr\.?\s*|nummer\s*)?v?\d+(?:\.\d+)*|v?\d+(?:\.\d+)+|v\d+)(?![\p{L}\p{N}]|\.\d)/giu,
  card: new RegExp(`(?<!\\p{L})karten?\\s*(?:nr\\.?\\s*|nummer\\s*)?#?\\d+${AND_MORE}`, "giu"),
};
const ALL_PULLS = new RegExp(`(?<!\\p{L})(?:alle\\p{L}*|sämtliche)\\s+(?:(?:offenen?|fertigen?|anderen?|drei|zwei|außer|bis\\s+auf|den|dem)\\s+)*${PULL}(?!\\p{L})`, "iu");
const SPARES = new RegExp(`${EXCEPT}(?:(?:den|dem|die|das)\\s+)?$|(?:ohne|nicht)\\s+(?:(?:den|dem|die|das)\\s+)?$`, "iu");
/** Eine Version ohne „v“ und ohne Nullen am Ende: v2.0.0 und 2 sind dieselbe. */
const versionOf = (text) => String(text).toLowerCase().replace(/^\D*(?=\d)/u, "").replace(/(?:\.0+)+$/u, "");
function numbersIn(text, pattern) {
  return [...text.matchAll(pattern)].flatMap((found) => {
    const list = found[0].match(/\d+/gu).map(Number);
    const range = /\d\s*bis\s*#?(\d+)/iu.exec(found[0]);
    if (range) for (let n = Math.min(...list); n < Number(range[1]) && list.length < 100; n += 1) list.push(n);
    return list.map((number) => ({ number, spared: SPARES.test(text.slice(0, found.index)) }));
  });
}

/**
 * Wie ein Text zur Nummer der Handlung steht: „each“, wenn er sie nennt, „other“ bei einer anderen, „no“, wenn er sie ausnimmt, null, wenn er keine nennt. Der Pull Request steht in `pull`
 * ({ nummer, karten }), die Version in `version`; null heißt dort: Der Befehl sagt sie nicht, und dann passt er zu keiner genannten.
 */
export function numbered({ kind, pull, version }, text) {
  if (kind === "release" && version !== undefined) {
    const named = (text.match(NUMBERS.release) ?? []).map(versionOf);
    return !named.length ? null : version !== null && named.includes(versionOf(version)) ? "each" : "other";
  }
  if (kind !== "merge" || !pull) return null;
  const ours = ({ number }) => number === pull.nummer || (pull.karten ?? []).includes(number);
  const named = numbersIn(text, NUMBERS.merge);
  if (named.length && !pull.nummer) return "other";
  if (named.some((one) => one.spared && ours(one))) return "no";
  const wanted = named.filter((one) => !one.spared);
  if (wanted.length) return wanted.some(ours) ? "each" : "other";
  if (ALL_PULLS.test(text)) return "each";
  const cards = numbersIn(text, NUMBERS.card);
  return cards.length && pull.karten?.length ? (cards.some(({ number }) => pull.karten.includes(number)) ? "each" : "other") : null;
}
