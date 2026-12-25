// Ob ein Wortlaut des Menschen ein Auftrag ist: Nur ein Auftrag gibt eine Karte frei. Abgelehnt wird allein, was eindeutig keiner ist: ein Gruß, ein Dank, eine reine Wissensfrage
// („wie ist der Stand?“) oder eine Absage („Bau das bitte nicht.“); ein Mangel („Die Suche geht nicht“) ist keine. Eine Bitte als Frage, eine Aufzählung von Fehlern, ein Wunsch und alles Unklare zählen; eine unnötige Rückfrage stört mehr als ein Grenzfall, der durchgeht.
import { spelled } from "../lib/spelling.mjs";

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
// Eine Absage sagt Claude, was es lassen soll: „bau das nicht“, „das machen wir nicht“, „hör auf damit“. Wer beschreibt, was etwas nicht tut oder was er nicht kann („startet nicht“, „ich kann
// den Namen nicht ändern“), meldet einen Mangel, und das ist ein Auftrag.
const SOON = "(?:(?:bitte|jetzt|heute|noch|erst ?(?:ein ?)?mal|mal|vorerst|lieber|besser|doch|auch|mehr|damit|dafür|davon|daran|da|hier|wieder|einfach|bloß|ja|so|wirklich) )*";
const LATER = "(?: (?:bitte|jetzt|heute|mehr|machen|tun|haben|erst ?(?:ein ?)?mal|vorerst|dafür|damit|davon|daran|dran))*";
const BUILD = "(?:bau|mach|änder|beginn|start|fang|leg|tu|arbeit|setz|nimm|fass|rühr|lösch|schreib|sortier|programmier|entwickel|implementier|füg|erstell|führ|zieh|gib|fix|reparier)e?";
const DOING = "(?:bauen|machen|ändern|beginnen|starten|umsetzen|einbauen|umbauen|anfangen|anfassen|brauchen|wollen|möchten|nehmen|löschen)";
const DONE = "(?:gebaut|gemacht|begonnen|angefangen|gestartet|umgesetzt|geändert)";
const IT = "(?:das|es|die|den|sie|ihn|dies|diese[nrs]?|so ?was|davon nichts)";
const THING = `(?:${IT}|(?:den|die|das|diese[nrs]?) [\\p{L}\\p{N}]+|(?:das|die (?:sache|idee)) mit (?:dem|der|den) [\\p{L}\\p{N}]+|karte \\d+|punkt \\d+)`; // „die Quersumme“, „das mit dem Export“
const REFUSAL = whole(
  "(?:nein|nee|ne|nö|no|stopp?|halt|auf (?:gar )?keinen fall|keinesfalls|niemals|unnötig|abbruch|aufhören|finger weg)(?: (?:nein|stopp?|halt|bitte|jetzt|sofort|mal|danke|davon|damit))*",
  "(?:wart|warte|wartet|moment)(?: (?:mal|noch|kurz|bitte|damit))*", "(?:bitte )?(?:abbrechen|vergiss (?:es|das|(?:die|den) \\p{L}+)(?: (?:wieder|mit .+))?)",
  "(?:bitte )?(?:hör|hört) (?:(?:bitte|jetzt|endlich|sofort|mal) )*auf(?: (?:damit|jetzt|bitte|sofort))*", "(?:bitte )?(?:brich|brecht) (?:(?:das|es|den lauf|bitte|jetzt) )*ab",
  "(?:bitte )?(?:lass|lasst|lassen wir) (?:es|das|die|den|sie|ihn|mal|gut|stecken)(?: (?:mal|bitte|gut|sein|stecken))*", `(?:bitte )?(?:lass|lasst|lassen wir) (?:[\\p{L}\\p{N}]+ ){1,6}?${SOON}(?:sein|bleiben|liegen|in ruhe|so(?: wie (?:es|sie|er) ist)?|bitte|erst ?(?:ein ?)?mal|vorerst)`,
  `${THING} lassen wir(?: (?:sein|bleiben|liegen|lieber|mal|erst ?(?:ein ?)?mal|vorerst|so))*`, `${IT} kannst du (?:dir )?(?:lassen|sparen)`,
  `${SOON}${BUILD} (?!.*(?<!\\p{L})(?:geht|gehen|funktionier\\p{L}*|klappt|läuft|passt|stimmt)(?!\\p{L}))(?:[\\p{L}\\p{N}]+ ){0,6}?nicht(?: (?:an|ein|um|weiter))?${LATER}`, `${SOON}(?:baut|fangt|fasst) (?:${IT} )?${SOON}nicht(?: (?:an|ein|um))?${LATER}`, `${SOON}(?:mach|tu|bau|änder)e? ${SOON}nichts${LATER}`,
  // „das machen wir nicht“, „wir brauchen die Quersumme doch nicht“, „brauch ich nicht“
  `(?:${THING} )?(?:${DOING}|brauche?|will|möchte|mache?|baue?) (?:wir|ich) ${SOON}nicht${LATER}`, `(?:wir|ich) (?:${DOING}|brauche?|will|möchte|mache?|baue?) ${IT} ${SOON}nicht${LATER}`,
  `wir brauchen ${THING} ${SOON}nicht${LATER}`, `(?:${THING} )?(?:brauchst|musst|sollst|darfst) du (?:${IT} )?${SOON}nicht${LATER}(?: (?:um|ein|an)?${DOING})?`, `du (?:sollst|darfst|musst|brauchst) (?:${IT} )?${SOON}nicht(?: (?:um|ein|an)?${DOING})?${LATER}`,
  // „bitte nicht bauen“, „den Import nicht umbauen“, „das soll nicht gebaut werden“
  `(?:${THING} )?${SOON}nicht ${DOING}`, `(?:${IT} )?(?:(?:soll|darf|wird) )?${SOON}nicht ${DONE}(?: werden)?`, `${SOON}nicht${LATER}`,
  "keine? neue[ns]? (?:karten?|projekte?)(?: (?:dafür|dazu|bitte|nicht|anlegen|mehr))*", "wie (?:es|sie|er|das) (?:jetzt )?(?:ist|war)", "(?:(?:das|es|die|der) )?(?:\\p{L}+ )?ist (?:doch |jetzt )?(?:nicht (?:mehr )?(?:nötig|notwendig|gewünscht|gewollt)|unnötig)",
  `(?:${THING} )?(?:hat|haben) sich (?:schon |damit |inzwischen |wohl )?erledigt`, `(?:${THING} )?(?:ist|wäre) (?:doch |jetzt |inzwischen |damit |eigentlich )?(?:überflüssig|hinfällig|gestrichen|vom tisch|abgelehnt)`,
  `(?:${THING} )?machen wir (?:später|irgendwann|morgen|nächste woche|ein ander ?mal|vielleicht später)(?: mal)?`, `(?:${THING} )?kommt (?:gar |überhaupt )?nicht (?:in frage|infrage)`, "(?:nicht (?:mehr )?(?:nötig|notwendig|erforderlich)|kein(?:en)? bedarf(?: mehr)?|abgelehnt|verworfen|gestrichen)",
  "(?:bitte )?(?:streiche?|verwirf|verwerfen wir|streichen wir) (?:das|es|karte \\d+)(?: (?:wieder|bitte|einfach))*", `(?:bitte )?(?:lass|lasst|lassen wir) ${THING}(?: (?:mal|bitte|sein|bleiben))*`, `(?:wir|ich) brauchen? ${SOON}keine?n? [\\p{L}\\p{N}]+(?: mehr)?`,
);
const LEAD = /^(?:ja )?(?:(?:nein|nee|ne|nö|stopp?|halt|danke) )+/iu;
// Anrede und Fluchen ändern nichts am Sinn.
const TALK = /(?<!\p{L})(?:digg(?:er|a|ah)|bruder|bro|junge|alter|mann|ey|wtf|lol|man|hä+e*)(?!\p{L})/giu;
// Steckt in Dank oder Frage selbst schon eine Bitte oder ein Mangel, ist es mehr als das.
const WANTS = /(?<!\p{L})(?:bitte|mach|kann|könn|soll|muss|müss|will|woll|möcht|brauch|bau|änder|beheb|reparier|lösch|prüf|schreib|zeig|weiter|kaputt|falsch|fehl|nicht|kein)\p{L}*/iu;

const parts = (text) => spelled(text).split(/[.!?;,:\n–—]+/u).map((part) => part.replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter(Boolean);
const refused = (part) => { const plain = part.replace(TALK, " ").replace(/ +/gu, " ").trim(); return plain !== "" && [plain, plain.replace(LEAD, "")].some((one) => REFUSAL.test(one)); };
const idle = (part) => GREETING.test(part) || refused(part) || ([THANKS, KNOWLEDGE].some((kind) => kind.test(part)) && !WANTS.test(part));

export function isOrder(text) {
  const all = parts(text);
  const rest = all.filter((part) => !idle(part));
  return rest.some((part) => !FILLER.test(part)) || (rest.length > 0 && rest.length === all.length);
}

// Ein Aufschub allein und ein eigener Blick davor halten auch an: „erst morgen“, „ich schau erst selber drüber“, „ich muss erst Stefan fragen“.
const DELAY = whole(
  "lass", "(?:(?:erst|vielleicht|lieber|besser|mach (?:es|das|wir)) )*(?:morgen|übermorgen|später|nachher|(?:heute|heut|morgen) (?:abend|mittag|früh|nachmittag)|nächste woche|am \\p{L}+tag|irgendwann)(?: (?:erst|früh|dann|mal))*", "(?:noch|erst|jetzt|heute) nicht(?: (?:jetzt|heute|mehr))*",
  "(?:ich|wir) (?:muss|müssen|will|wollen|möchte|schaue?|schauen|gucke?|gucken|lese?|teste?|prüfe?|frage?|überlege?|kläre?|rede?|spreche?|brauche?)(?: [\\p{L}\\p{N}]+){0,5}? (?:erst|erstmal|vorher|zuerst|noch|selbst|selber)(?: [\\p{L}\\p{N}]+){0,6}",
);
// Diese Wörter halten immer an, auch wenn dahinter noch steht, was zuerst kommt; „stopp den Server“ meint dagegen den Server.
const HARD = /^(?:stopp?|halt|abbruch|aufhören|abbrechen|finger weg|warte?|moment|(?:hör|hört) .*auf|(?:brich|brecht) .*ab)(?!\p{L})(?! (?:den|die|das|dem|der|alle|mit|auf|bis|dich|dir) )/iu;
const BEFORE = /^(?:(?:ja|ok|okay|gut|ach|oh|och|na|naja|hm+|äh+|aber|und|doch|dann|bitte|so|nein|nee|ne|nö|sorry) )+/iu;

const NO = /^(?:nein|nee|ne|nö|doch nicht)(?: (?:nein|nee|doch|nicht|danke))*$/iu;

/** Ob eine Äußerung nur Halt sagt oder damit beginnt: „hard“ (Stopp, abbrechen, warte), „soft“ (nein, lass es, erst morgen) oder null. */
export function halt(text) {
  const said = parts(text).map((part) => part.replace(TALK, " ").replace(/ +/gu, " ").trim()).filter((part) => part && !GREETING.test(part) && !FILLER.test(part));
  const forms = said.map((part) => [part, part.replace(BEFORE, "")]);
  if (!forms.length) return null;
  if (forms[0].some((part) => HARD.test(part))) return "hard";
  if (!forms.every((both) => both.some((part) => refused(part) || DELAY.test(part) || HARD.test(part)))) return NO.test(said[0]) ? "soft" : null;
  return forms.some((both) => both.some((part) => HARD.test(part))) ? "hard" : "soft";
}
