// Tippfehler, die den Sinn ändern: Ein vertipptes „nicht“, „kein“, „nein“ oder „stopp“ gilt wie das richtige Wort, ebenso ein vertipptes „push“, „hochladen“ oder „release“. Gesucht werden
// nur ganze Wörter und nur Schreibweisen, die es sonst nicht gibt: Licht, dicht, Sicht, Knie und neun bleiben, was sie sind.
const RIGHT = [
  ["n(?:ich|ciht|icth|ihct|ihtc|cith|iht|ict|cht|hict|iicht|icht+|ixht|ivht|icjt|icgt|ichr)|inch?ht|incht|inhct|nnicht|ned+|net|nit", "nicht"],
  ["nix+|nichs|nichst|nihcts|nicths|ncihts|nciths|nischt|nüscht|nichtz", "nichts"],
  ["k(?:ien|eni|iein)(e[nmrs]?)?", "kein$1"],
  ["n+e+i+n+|nien|nain", "nein"],
  ["s+t+o+p+|stpo|sotpp?|sttop", "stopp"],
  ["(?:psuh|puhs|pshu|puhsh|phus)(\\p{L}*)", "push$1"],
  ["(?:hcohlad|hohclad|hochald|hochlda|hcolhad|hocjlad|hoclhad|hochlaod)(\\p{L}*)", "hochlad$1"],
  ["(?:relase|relaese|relese|relesae|realese|realease|rleease|erlease|releaes)(\\p{L}*)", "release$1"],
  ["(?:mereg|megre|mrege|emrge)(\\p{L}*)", "merge$1"],
  ["(?:deploi|delpoy|depoly|deplyo|dpeloy)(\\p{L}*)", "deploy$1"],
  ["(?:veröffentlcih|veröffentlihc|veröffnetlich|veröfentlich|veröffentich|veröffetnlich)(\\p{L}*)", "veröffentlich$1"],
  // „lade alles auf mein hoch“: gemeint ist main
  ["auf\\s+(?:mein|mian|mani|amin|maim)(?=\\s*(?:$|[.!,;]|(?:hoch|jetzt|bitte|damit|push\\p{L}*)(?!\\p{L})))", "auf main"],
].map(([wrong, right]) => [new RegExp(`(?<![\\p{L}\\p{N}._/-])(?:${wrong})(?![\\p{L}\\p{N}_/-])`, "giu"), right]);

const STRETCHED = /([^\P{L}w])\1{2,}/giu; // „biiiitte“, „puuush“
const SPACED = /(?<!\p{L})(\p{L}+)\s(\p{L})(?=(?:jetzt|bitte|endlich|einfach|sofort|direkt)(?!\p{L}))/giu; // „al sjetzt“

/** Ein Satz des Menschen mit den Wörtern, die er gemeint hat. */
export const spelled = (text) => RIGHT.reduce((now, [wrong, right]) => now.replace(wrong, right), String(text ?? "").replace(STRETCHED, "$1").replace(SPACED, "$1$2 "));

const USUAL = /^(?:alles|jetzt|bitte|einfach|endlich|sofort|gleich|direkt|komplett|danach|nochmal|erstmal|natürlich|wirklich|schnell|grün|fertig|sicher|sauber|bestanden|geprüft|getestet|erledigt)$/iu;
const LETTERS = [..."abcdefghijklmnopqrstuvwxyzäöüß"];
/** Das gewöhnliche Wort, das hier mit einem Buchstaben zu viel, zu wenig oder zwei vertauschten steht („lles“, „gründ“, „dirket“), sonst "". Ein ausgewechselter zählt nicht: Leute ist nicht heute. */
export function mistyped(word) {
  if (word.length < 4) return "";
  return [...word, ""].flatMap((letter, i) => {
    const [before, after] = [word.slice(0, i), word.slice(i + 1)];
    return [before + after, before + after.charAt(0) + letter + after.slice(1), ...LETTERS.map((one) => before + one + letter + after)];
  }).find((near) => USUAL.test(near)) ?? "";
}
/** Ob ein Wort in einer Liste steht, auch vertippt. */
export const listed = (list, word) => list.test(word) || list.test(mistyped(word));
