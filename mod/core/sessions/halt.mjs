// „Alles anhalten“: Ob der Mensch es geschrieben hat, und was die Sitzung dann zu hören bekommt. Gemerkt wird es an der Sitzung (store.mjs), darum gilt es auch nach einem Neustart.
export const STOPPED = "Alles anhalten. Der Harness lässt ab jetzt keine neuen Aufträge und Weckrufe durch. Halte jede deiner Sitzungen mit stop_session an (list_sessions mit linked nennt sie), beende deinen Loop, sieh danach den Zustand jeder Sitzung nach und melde erst dann „angehalten“.";
export const RESUMED = "Der Mensch lässt weiterlaufen: Aufträge und Weckrufe gehen wieder. Sieh mit list_sessions (linked) und an den Karten nach, was steht, und starte deine Uhr neu.";

// Jede Form zählt nur, wenn sie allein als Satz steht.
const STOP = /^(?:bitte[,\s]+)?(?:(?:sofort|jetzt)\s+)?(?:alles(?:\s+(?:sofort|jetzt))?\s+anhalten|halte?t?\s+alles(?:\s+(?:sofort|jetzt))?\s+an|stopp?(?:e|t)?(?:\s+(?:sofort|jetzt))?(?:\s+alles)?(?:\s+(?:sofort|jetzt))?)(?:\s+bitte)?[.!]*$/iu;
const GO = /^(?:bitte\s+)?(?:(?:alles\s+)?weiter|mach(?:t)?\s+weiter|weiter\s?machen|weiterlaufen)(?:\s+bitte)?[.!]*$/iu;

/** "an", "weiter" oder null. Was eine andere Sitzung oder die App schickt, steht in spitzen Klammern und zählt nicht; eine Frage nach dem Befehl auch nicht. */
export function said(prompt) {
  const text = String(prompt ?? "").trim();
  if (!text || text.length > 300 || text.includes("<")) return null;
  if (text.split(/(?<=[.!?])\s+|\r?\n/u).some((sentence) => STOP.test(sentence.trim()))) return "an";
  return GO.test(text) ? "weiter" : null;
}
