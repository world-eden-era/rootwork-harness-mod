// Welche Seite auf claude.ai eine Angabe meint. Dieselbe Seite trägt zwei Namen: die Kennung mit Bindestrichen und, in ihrer Adresse, eine kurze aus höchstens 22 Zeichen; beide sind dieselbe Zahl.
const DIGITS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const LONG = /([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})(?![0-9a-f])/iu;
const SHORT = /(?:^|\/)([1-9A-HJ-NP-Za-km-z]{16,22})(?=$|[/?#])/u;

/** Die Zahl der Seite als Text, aus einer Adresse oder einer Kennung; null, wenn keine darin steht. */
export function pageId(text) {
  const long = LONG.exec(String(text ?? ""));
  if (long) return long.slice(1).join("").toLowerCase();
  const short = SHORT.exec(String(text ?? ""))?.[1];
  if (!short) return null;
  let number = 0n;
  for (const char of short) number = number * 58n + BigInt(DIGITS.indexOf(char));
  return number.toString(16).padStart(32, "0");
}
