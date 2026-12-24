// Was ein Import nicht mitnimmt oder nicht sicher erkennt, als Sätze für die Vorschau. Die Quellen merken jeden Fall einzeln; gleiche Sätze werden hier einer mit Anzahl und Beispiel.

/** Merkt einen Fall: `satz` sagt, was geschieht, `beispiel` nennt einen Eintrag (null: der Satz steht für sich), `anzahl` zählt mehrere auf einmal. */
export const merken = (liste, satz, beispiel = null, anzahl = 1) => { if (anzahl > 0) liste.push({ satz, beispiel, anzahl }); };

const kurz = (text) => { const line = String(text).replace(/\s+/gu, " ").trim(); return [...line].length > 80 ? `${[...line].slice(0, 79).join("")}…` : line; };

export function saetze(liste) {
  const arten = new Map();
  for (const { satz, beispiel, anzahl } of liste) {
    const art = arten.get(satz) ?? { anzahl: 0, beispiel };
    arten.set(satz, { ...art, anzahl: art.anzahl + anzahl });
  }
  return [...arten].map(([satz, { anzahl, beispiel }]) => {
    if (beispiel === null) return satz;
    return `${satz} ${anzahl === 1 ? `Das betrifft „${kurz(beispiel)}“.` : `Das betrifft ${anzahl} Einträge, zum Beispiel „${kurz(beispiel)}“.`}`;
  });
}
