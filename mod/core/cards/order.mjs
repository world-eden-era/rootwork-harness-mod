// Ob ein Wortlaut des Menschen ein Auftrag ist: Nur ein Auftrag gibt eine Karte frei. Abgelehnt wird allein, was eindeutig keiner ist: ein Gruß, ein Dank oder eine reine Wissensfrage
// („wie ist der Stand?“). Eine Bitte als Frage, eine Aufzählung von Fehlern, ein Wunsch und alles Unklare zählen; eine unnötige Rückfrage stört mehr als ein Grenzfall, der durchgeht.

const whole = (...parts) => new RegExp(`^(?:${parts.join("|")})$`, "iu");
const TO = "(?: (?:claude|zusammen|alle|allerseits|leute|team|dir|euch|auch|noch|erst ?mal))*";

const GREETING = whole(`(?:hallo|hallöchen|hi|hey|huhu|servus|moin(?: moin)?|grüß (?:dich|gott)|gute[ns]? (?:morgen|tag|abend|nacht)|schöne[ns]? (?:tag|abend|feierabend|wochenende)|tschüss?|ciao|bis (?:dann|gleich|später|morgen|bald)|wie geht(?: ?e?s)?)${TO}`);
const THANKS = whole(`(?:(?:vielen|besten|herzlichen|lieben|schönen|tausend) dank|(?:ich )?danke(?: ?schön)?)(?: (?:sehr|vielmals))?${TO}(?: für(?: [\\p{L}\\p{N}]+){1,3})?`);
// Lob und Zustimmung allein sind unklar und zählen; neben einem Dank machen sie daraus keinen Auftrag.
const FILLER = whole("(?:(?:sehr|echt|richtig|ganz) )?(?:gut|super|toll|klasse|prima|perfekt|spitze|top)(?: gemacht)?", "ok(?:ay)?", "alles klar", "claude");
const KNOWLEDGE = whole(
  "(?:aktueller? )?(?:stand|status)", "(?:wie|was) (?:ist|war|lautet|steht|sieht) (?:.* )?(?:stand|status|zwischenstand)(?: .*)?", "wie weit (?:bist|seid|ist|sind) .+", "wie (?:viele?|lange|spät) .+", "was ist eine? .+",
  "was (?:bedeutet|bedeuten|heißt) .+", "was ist der unterschied .+", "wer (?:ist|war|sind) .+", "wo (?:liegt|liegen|finde ich|finden wir) .+", "wann (?:ist|war|kommt|läuft|startet) .+", "(?:bist du|seid ihr) (?:schon |bald )?(?:fertig|bereit|da)",
);
// Steckt in Dank oder Frage selbst schon eine Bitte oder ein Mangel, ist es mehr als das.
const WANTS = /(?<!\p{L})(?:bitte|mach|kann|könn|soll|muss|müss|will|woll|möcht|brauch|bau|änder|beheb|reparier|lösch|prüf|schreib|zeig|weiter|kaputt|falsch|fehl|nicht|kein)\p{L}*/iu;

const parts = (text) => String(text ?? "").split(/[.!?;,:\n–—]+/u).map((part) => part.replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter(Boolean);
const idle = (part) => GREETING.test(part) || ([THANKS, KNOWLEDGE].some((kind) => kind.test(part)) && !WANTS.test(part));

export function isOrder(text) {
  const all = parts(text);
  const rest = all.filter((part) => !idle(part));
  return rest.some((part) => !FILLER.test(part)) || (rest.length > 0 && rest.length === all.length);
}
