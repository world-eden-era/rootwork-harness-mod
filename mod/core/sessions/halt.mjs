// „Alles anhalten“: Ob der Mensch es geschrieben hat, und was die Sitzung dann zu hören bekommt. Gemerkt wird es an der Sitzung (store.mjs), darum gilt es auch nach einem Neustart.
export const STOPPED = "Alles anhalten. Der Harness lässt ab jetzt keine neuen Aufträge und Weckrufe durch. Halte jede deiner Sitzungen mit stop_session an (list_sessions mit linked nennt sie), beende deinen Loop, sieh danach den Zustand jeder Sitzung nach und melde erst dann „angehalten“.";
export const RESUMED = "Der Mensch lässt weiterlaufen: Aufträge und Weckrufe gehen wieder. Sieh mit list_sessions (linked) und an den Karten nach, was steht, und starte deine Uhr neu.";

// Jede Form zählt nur, wenn sie allein als Satz steht.
const STOP = /^(?:bitte[,\s]+)?(?:(?:sofort|jetzt)\s+)?(?:alles(?:\s+(?:sofort|jetzt))?\s+anhalten|halte?t?\s+alles(?:\s+(?:sofort|jetzt))?\s+an|stopp?(?:e|t)?(?:\s+(?:sofort|jetzt))?(?:\s+alles)?(?:\s+(?:sofort|jetzt))?)(?:\s+bitte)?[.!]*$/iu;
// Weiterlaufen: die üblichen Sätze, auch mit „ja“, „ok“ oder „jetzt“ davor. „Mach nicht weiter“ und eine Frage passen nicht, weil nichts anderes dazwischen oder dahinter stehen darf.
const LEAD = "(?:(?:ja|ok(?:ay)?|gut|passt|alles klar|super|prima|schön|top|perfekt|danke|los|bitte|jetzt|dann|nun|also|so)(?:\\s*[,.!:–-]+\\s*|\\s+))*";
const FILL = "(?:\\s*,?\\s+(?:bitte|jetzt|wieder|nun|mal|einfach|gerne?|alle|alles|damit|ruhig))*";
const ON = "weiter\\s?(?:machen|arbeiten|laufen)";
const FORMS = [
  `(?:alles\\s+)?weiter(?:\\s+geht(?:['’]?s|\\s+es))?`,
  ON,
  `(?:mach[te]?|arbeite[t]?|lauf[te]?)${FILL}\\s+weiter`,
  `(?:du\\s+(?:kannst|darfst)|ihr\\s+(?:könnt|dürft)|es\\s+kann|kannst|könnt)${FILL}\\s+(?:${ON}|weitergehen)`,
  `lass[t]?(?:\\s+(?:es|das|sie|alles))?${FILL}\\s+${ON}`,
  `(?:fahr|setz)[et]?${FILL}\\s+fort`,
];
const GO = new RegExp(`^${LEAD}(?:${FORMS.join("|")})${FILL}[.!]*$`, "iu");

/** "an", "weiter" oder null. Was eine andere Sitzung oder die App schickt, steht in spitzen Klammern und zählt nicht; eine Frage nach dem Befehl auch nicht. */
export function said(prompt) {
  const text = String(prompt ?? "").trim();
  if (!text || text.length > 300 || text.includes("<")) return null;
  if (text.split(/(?<=[.!?])\s+|\r?\n/u).some((sentence) => STOP.test(sentence.trim()))) return "an";
  return GO.test(text) ? "weiter" : null;
}
