// Setzt statt der festen Modell-Leiter von super-board die Modelle aus den Einstellungen in die Welle (.claude/workflows/super-board-wave.js):
// jede Karte läuft auf dem Modell des Bauers, das Testen und das Prüfen auf den Modellen des Testers und des Prüfers. Wortlaut wie setze-leitern.mjs.
const TIERS = ["low", "medium", "high"];
const VALUE = "(?:'(?:haiku|sonnet|opus)'|undefined|model)";
const row = (tier) => `  ${tier}: \\{ low: ${VALUE}, medium: ${VALUE}, high: ${VALUE} \\},`;

const PARTS = [
  {
    name: "Block LADDERS",
    pattern: new RegExp(`const LADDERS = \\{(\\r?\\n)${TIERS.map(row).join("\\1")}\\1\\}`, "gu"),
    text: ({ bauer }, match) => ["const LADDERS = {", ...TIERS.map((tier) => `  ${tier}: { low: '${bauer}', medium: '${bauer}', high: '${bauer}' },`), "}"].join(match[1]),
  },
  {
    name: "Aufruf zum Testen",
    pattern: /runLane\('qa', card, (?:model|'(?:haiku|sonnet|opus)'), history\)/gu,
    text: ({ tester }) => `runLane('qa', card, '${tester}', history)`,
  },
  {
    name: "Aufruf zum Prüfen",
    pattern: /runLane\('review', card, (?:undefined|model|'(?:haiku|sonnet|opus)'), history\)/gu,
    text: ({ pruefer }) => `runLane('review', card, '${pruefer}', history)`,
  },
];

/** Reine Funktion. `models`: { bauer, tester, pruefer } als Kurznamen. Ergebnis { art: 'geaendert' | 'schon' | 'abweichend', text, grund }. */
export function wendeAn(text, models) {
  let result = text;
  for (const part of PARTS) {
    const found = [...result.matchAll(part.pattern)];
    if (found.length !== 1) return { art: "abweichend", text, grund: `${part.name}: ${found.length}-mal gefunden, erwartet genau einmal` };
    const [match] = found;
    result = result.slice(0, match.index) + part.text(models, match) + result.slice(match.index + match[0].length);
  }
  return { art: result === text ? "schon" : "geaendert", text: result, grund: null };
}
