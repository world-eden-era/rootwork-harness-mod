// Was ein Satz der Person erlaubt. Ein Ja entsteht auf genau zwei Wegen: Sie gibt die Handlung selbst in Auftrag, oder sie stimmt zu, nachdem Claude nach genau dieser Handlung gefragt hat.
// Der Text wird in Satzteile zerlegt; über jeden Teil, der die Handlung nennt, entscheiden die Wortlisten hier. Im Zweifel ist es kein Ja.
// Aufschub ist, was auf eine spätere Zeit, auf die Person oder auf einen anderen Menschen wartet („sobald Stefan zugestimmt hat“); eine Bedingung, die Claude selbst erfüllt („wenn die Tests
// grün sind“), ist keiner. Tut es jemand anderes („den Push macht Stefan“), ist es auch kein Ja.
import path from "node:path";
import { value } from "../lib/settings.mjs";

const GAP = "\\s(?:(?:[^.!?\\n]|[.!?](?=\\S)){0,80}?\\s)?"; // was zwischen den Teilen eines getrennten Verbs steht
const MIGRATION = "(?:(?:(?:db|datenbank)[\\s-])?\\p{L}*migration(?:en)?|sql)(?!\\p{L})";
const DATABASE = "(?:\\p{L}*datenbank(?:en)?|db|supabase)(?!\\p{L})";
const FILLER = "(?:(?:die|das|den|unsere|meine|diese|jetzt|bitte|mal|doch|endlich|einfach|sofort)\\s)*";

const LATER = ["morgen", "übermorgen", "nachher", "später", "heute abend", "demnächst", "irgendwann", "(?:am|ab|bis) (?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende)", "nächste\\p{L}* (?:woche|monat)"];

/** Wortanfänge (auch als Muster), an denen die Sperre erkennt, worum es geht; einstellbar unter freigabe.woerter. */
export const WORDS = {
  hochladen: ["push", "pusch", "gepusht", "hoch\\s?lad", "hoch\\s?läd", "hochzulad", "hoch\\s?geladen", `(?:lad|läd)\\p{L}*${GAP}hoch(?!\\p{L})`, "upload"],
  zusammenfuehren: ["merg", "gemergt", "zusammenführ", "zusammenzuführ", "zusammengeführ", `führ\\p{L}*${GAP}zusammen(?!\\p{L})`],
  veroeffentlichen: ["release", "veröffentlich", "ausliefer", "ausgeliefert", "auszuliefern", `liefer\\p{L}*${GAP}aus(?!\\p{L})`],
  live: ["deploy", "publish", "freischalt", `(?:stell|schalt|setz|nimm|nehm|bring|mach|schieb)\\p{L}*${GAP}(?:live|online)(?!\\p{L})`, `geh\\p{L}*${GAP}live(?!\\p{L})`,
    "(?:live|online)\\s(?:gestellt|geschaltet|stell|schalt|setz|nehm|bring|geh|mach|schieb)", `(?:kann|soll|darf)${GAP}live(?!\\p{L})`, "live(?=(?:\\s(?:damit|jetzt|bitte))?\\W*$)"],
  datenbank: ["einspiel", "einzuspiel", "eingespielt", "migrier", `spiel\\p{L}*${GAP}ein(?!\\p{L})`, `(?:spiel|wend|führ|start|lass|push)\\p{L}*${GAP}${MIGRATION}`, `mach\\p{L}*\\s${FILLER}${MIGRATION}`,
    `${MIGRATION}${GAP}(?:einspiel|einzuspiel|anwend|anzuwend|ausführ|auszuführ|durchführ|laufen|starten)`, `(?:änder|aktualisier|leer|bereinig|lösch|setz)\\p{L}*\\s${FILLER}${DATABASE}`,
    `(?:änder|leg|trag|schreib|füg|lösch|setz)\\p{L}*${GAP}(?:in|aus)\\s(?:die|der)\\s${DATABASE}`, `${DATABASE}${GAP}(?:änder|geändert|aktualisier|leeren|bereinig|lösch|anpass|schreib)`],
  loeschen: ["lösch", "loesch", "gelösch", "geloesch", "entfern", "delete", "weg\\sdamit", "weg\\smit", "(?:kann|muss|soll)\\sweg(?!\\p{L})", `(?:mach|hau|nimm|schmeiß)\\p{L}*${GAP}weg(?!\\p{L})`],
  ueberschreiben: ["force", "erzwing", "erzwung", "überschreib", "ueberschreib"],
  kaufen: ["kauf", "gekauft", "bestell", "buch(?:e|en|ung)?(?!\\p{L})", "gebucht", "bezahl"],
  ja: ["ja+", "jo", "jup", "jupp", "jep", "jap", "jawohl", "yes", "ok", "okay", "genau", "klar", "gerne", "natürlich", "passt", "einverstanden", "go", "(?:weiter|los|bitte)(?=\\W*$)", "los geht\\W?s", "mach(?=\\W*$|\\s(?:das|es|mal|einfach|so|weiter|jetzt)(?!\\p{L}))", "weg damit"],
  nein: ["nicht", "nichts", "nie", "niemals", "niemand", "vergiss", "vergessen", "weglassen", "überspring\\p{L}*", "lass\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:weg|sein|bleiben|aus(?=\\W*$))", ...LATER,
    "kein\\p{L}*", "nein", "nee", "nö", "stopp", "stop", "warte", "abbrechen", "erst (?:auf|nach) (?:mein|dein)\\p{L}*", "erst wenn ich", "bevor (?:du|ich)"],
};
// Welche Wörter eine Handlung nennen. Wer veröffentlichen sagt, meint das Hochladen mit; umgekehrt nicht. Eine Datenbank ändert nur, wer sie oder die Migration nennt.
const KINDS = {
  push: ["hochladen", "veroeffentlichen"], branch: ["hochladen", "veroeffentlichen"], merge: ["zusammenfuehren", "hochladen", "veroeffentlichen"], release: ["veroeffentlichen"],
  live: ["live", "veroeffentlichen"], database: ["datenbank"], delete: ["loeschen"], overwrite: ["ueberschreiben"], buy: ["kaufen"],
};
// Diese Handlungen ändern einen geschützten Zweig: Ein Ja nur zum eigenen Zweig einer Karte deckt sie nicht.
const ON_GUARDED = new Set(["push", "merge"]);

const words = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "iu");
const starts = (list) => new RegExp(`^\\W*(?:(?:und|aber|ja|ok|also|dann)\\W+)*(?:${list})(?!\\p{L})`, "iu");

// ---------- Wortlisten ----------

// Redensarten mit „nicht“ oder „kein“, die nichts verbieten.
const HARMLESS = /(?<!\p{L})(?:(?:jetzt\s+)?kein\p{L}*\s+(?:rück)?(?:frage|ausrede|diskussion|problem|sorge)\p{L}*(?:\s+mehr)?|frag\s+nicht(?:\s+(?:so\s+viel|lange?|mehr))?|(?:warum|wieso|was)\s+fragst\s+du(?:\s+(?:mich|noch|immer|das|denn|dauernd|so\s+viel))*|ohne\s+(?:zu\s+fragen|(?:weitere\s+)?(?:rück)?fragen?)|guten\s+morgen|vergiss\s+nicht)(?!\p{L})|(?<=^|[.!,?]\s*)bis\s+(?:morgen|später|nachher|dann|gleich|bald)(?=\W*$)/gimu;
// Was vor einem Auftrag stehen kann, ohne ihn zu ändern: „Ok, dann jetzt bitte …“.
const LEADING = /^(?:[\s"„“'*`,:–—-]|(?:und|oder|dann|danach|jetzt|nun|also|gut|so|anschließend|einfach|einmal|noch|auch|ja+|jo|ok|okay|genau|klar|gerne|passt|los|nein|bitte|das|den|die|es|alles|danke|super|perfekt|top|prima|erst(?:mal)?|sofort|endlich|nur|direkt|gleich|git|force|ich\s+hab\p{L}*\s+(?:doch\s+|dir\s+)*gesagt)(?!\p{L}))+/iu;
// Verben, die eine Handlung starten, und was dazwischen stehen darf: „Mach jetzt endlich den Push“.
const DOES = /^(?:(?!(?:ich|wir|du|er|sie)\s)\p{L}+\s+(?=\p{L}+[^t]\s))?(?:mach|führ|start|zieh|erledig|erstell|leg|schick|gib|versuch|wiederhol|leg\s+los\s+mit|fang\s+an\s+mit|weiter\s+mit)\p{L}*(?:\s+(?:neu\p{L}*|nächste\p{L}*|nochmal|bitte|jetzt|mal|doch|einfach|nun|also|endlich|sofort|schnell|den|(?<=mit\s)dem|die|das|ein|eine|einen|noch|auch|gleich|direkt|ruhig|mir|uns|alles))*\s*$/iu;
// „Mach den Upload schneller“ will etwas am Hochladen ändern und nicht hochladen.
const CHANGED = words("\\p{L}*(?:ig|lich|isch|sam|los|iv|ell|il|al|ent|ant|fach|bar|hübsch|schön|klein|größ|sicher|leicht|kürz|läng|robust|klar|leis|schlank|hell|dunkl|breit|schmal|ruh|knapp|"
  + "modern|sauber)er|besser|weniger|\\p{L}+bar|automatisch|optional|stabil|robust|hübsch|blau|grün|rot|gelb|grau|schwarz|weiß|bunt");
// Steht das gleich hinter dem Wort, ist es das Verb und nicht das Hauptwort: „push das“.
const OBJECT = /^\s*(?:$|[.!]|(?:es|das|den|die|alles|diese\p{L}*|mal|bitte|jetzt|endlich|einfach|sofort|doch|ruhig)(?!\p{L}))/iu;
const MODAL = words("bitte|darfst|darf|dürfen|kannst|kann|können|sollst|soll|sollen|musst|muss|müssen|lass(?:t)? uns|wollen|möchtest|willst|magst");
const ALLOWED = words("freigegeben|freigeb\\p{L}*|freigabe|frei|erlaub\\p{L}*|genehmig\\p{L}*|grünes licht|okay|in ordnung|einverstanden|recht|(?:kann|darf|soll) (?:jetzt )?(?:raus|los|kommen|laufen)");
const WANTS = /(?<!\p{L})(?:ich\s+(?:will|möchte|erwarte|brauche)|(?:will|möchte)\s+ich|sorg\p{L}*\s+dafür)(?!\p{L})/iu;
const REPORTS = words("(?:ge)?scheiter\\p{L}*|fehlgeschlagen|abgebrochen|schiefgegangen|misslungen|kaputt|geklappt|klappt\\p{L}*|fehl(?:t|en)|funktioniert\\p{L}*|gestern|vorhin|bisher|ist|"
  + "sind|war|waren|hat|hast|habt|habe|hab|haben|hatte\\p{L}*|wurde\\p{L}*|wird|wirst|werde|konnt\\p{L}*|sollte\\p{L}*|gab|gibt|ging|geht|kam|kommt|wollte\\p{L}*|musste\\p{L}*|durfte\\p{L}*|"
  + "wäre\\p{L}*|hätte\\p{L}*|würde\\p{L}*|lief|läuft|steht|dauert\\p{L}*|sitzt|scheint|macht|braucht|nervt|spinnt|hängt|klemmt|bricht|sieht|zeigt|tut");
const HAPPENED = /(?<!\p{L})(?:ist|war|hat|hast|habt|wurde\p{L}*)(?!\p{L}).*(?<!\p{L})(?:ge\p{L}+t|\p{L}+ge\p{L}+(?:en|t)|durch|angekommen|da|sichtbar)(?!\p{L})/iu;
const ASKS = starts("warum|wieso|weshalb|wozu|wann|wie(?! besprochen| gesagt| immer)|was|wer|wo|welche\\p{L}*|hast|habt|hat|ist|sind|war|wurde\\p{L}*|bist|kriegst|(?:kannst|könntest|würdest|willst|magst) du");
const SUBORDINATE = starts("bevor|ehe|nachdem|sobald|solange|wenn|falls|sofern|während|weil|denn|bis|damit|ob|obwohl");
const CONDITION = starts("(?:erst )?(?:wenn|sobald|falls|sofern|nachdem|bis|solange|vorausgesetzt)|unter der (?:bedingung|voraussetzung)");
const FULFILLED = /(?<!\p{L})(?:ist|sind|bist|läuft|passt|fertig|grün|durch)\s*$/iu; // „wenn alles grün ist push das“: hier endet der Nebensatz
const PREPOSITION = /(?<!\p{L})(?:vor|nach|beim|bei|zum|zur|zu|vom|von|mit|für|fürs|seit|ab|ohne|statt|am|im|in|wegen|über|trotz|auf)\s+(?:(?:dem|den|der|des|die|das|einem|einer|jedem|nächsten|letzten|dein\p{L}*|mein\p{L}*)\s+)*$/iu;
const WITHOUT = /(?<!\p{L})(?:ohne|(?:an)?statt|außer|ausser|ausgenommen|bis\s+auf|abgesehen\s+vo[nm]|mit\s+ausnahme\s+(?:von|vom|des))\s+(?:(?:zu|den|dem|die|das|es|alles|einen|dabei|beim?)\s+)*$/iu; // „ohne zu pushen“, „alles außer Push“
// „Alles außer Push und Release“, „weder Merge noch Push“: Zählt der Satz danach nur noch auf, ist alles davon ausgenommen.
// Bei „ohne“, „kein“ und „nicht“ nur, wenn vorn schon eine Handlung steht: „ohne Tests und push“ ist ein Auftrag.
const EXCEPT = "(?:außer|ausser|ausgenommen|bis\\s+auf|abgesehen\\s+vo[nm]|mit\\s+ausnahme\\s+vo[nm]|weder)\\s+";
const ITEM = "(?:(?:den|dem|die|das|der|kein\\p{L}*)\\s+)?[\\p{L}-]+";
const MORE = `(?:(?:\\s*,\\s*(?:und\\s+|oder\\s+)?|\\s+(?:und|oder|sowie|noch)\\s+)${ITEM})+(?=\\W*$|\\s+(?:alles|kannst|sollst|darfst|machen|erledigen|bitte)(?!\\p{L}))`;
// Hier ist die Handlung nur der Gegenstand: „Prüf den Push“, „den Push rückgängig machen“, „ohne Push-Rechte“.
const ABOUT_IT = words("(?:(?:über)?prüf|test|check|schau|guck|seh|zeig|erklär|beschreib|plan|besprech|such|abbrech|verschieb|wart|schreib)(?:e|en|t|st)?|sieh|vorbereit\\p{L}*|bereite|rückgängig|zurück\\p{L}*");
const ASIDE = /(?<!\p{L})(?:(?:ohne|statt)(?:\s+\p{L}+){0,2}?|zum|beim|nach\s+dem)\s+\p{L}+en(?!\p{L})/giu; // „Push das zum Testen auf main“
const PARTICIPLE = /^(?:hoch|zusammen|aus|ein|weg|frei)?ge(?!hen$)\p{L}+(?:t|en)$|^(?:veröffentlicht|releas(?:e)?d|merged|pushed|deployed|published)$/iu;
// Nach einem bloßen Hauptwort oder Verb am Satzende: „Alles auf main pushen sofort“.
const ENDS = /^(?:\W|(?:bitte|jetzt|sofort|endlich|gleich|direkt|einfach|mal|danke)(?!\p{L}))*$/iu;
const COMPOUND = /^\p{L}*(?:-?(?:datei|fehler|test|sperre|schutz|bereit|prüfung|ansicht|maske|formular|anzeige|text|titel|dialog|feld|balken|funktion|modus|leiste)|[-\s]?(?:recht|prozess|notes|notification|benachrichtigung|nachricht|konflikt|log(?!\p{L})|knopf|button|befehl))/iu;
const SELF = /(?<!\p{L})ich(?!\p{L}).*(?<!\p{L})selb(?:st|er)(?!\p{L})|(?<!\p{L})selb(?:st|er)(?!\p{L}).*(?<!\p{L})ich(?!\p{L})|(?<!\p{L})(?:mach|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck)e?\s+ich(?!\p{L})|(?<!\p{L})ich\s+(?:mach|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck)e?(?!\p{L})/iu;
const DOES_IT_HERSELF = words("(?:kannst|könntest|würdest|hast) du|selb(?:st|er)"); // in einer Frage von Claude
const FIRST_ME = /(?<!\p{L})(?:ich|mir|mich)(?!\p{L}).*(?<!\p{L})(?:vorher|davor|zuerst|erst|noch)(?!\p{L})|(?<!\p{L})(?:vorher|davor|zuerst|erst)(?!\p{L}).*(?<!\p{L})(?:ich|mir|mich)(?!\p{L})/iu;
const LIMITS = starts("aber|jedoch|nur|allerdings|doch|erst");
const LIMITED = starts("(?:aber|jedoch|nur|allerdings|doch|bitte|noch|erst|mal|lieber)\\s+(?:\\p{L}+\\s+)?nicht|warte|stopp?|halt|nein|nee|nö|noch nicht|lieber nicht");
const NOW = words("noch|jetzt|heute|sofort|gleich|schon");
const TAKES_BACK = /^(?:\W*(?:ach|oh|ne|nee|nein|nö|halt|stopp?|moment|warte|mal|doch|lieber|aber|noch|erst|bitte|jetzt|sofort|vergiss|es|das|nicht|sorry)(?!\p{L}))+\W*$/iu;
const SOMEONE = words("er|man|jemand|ihm|ihn"); // „er soll seinen Stand hochladen“ gilt nicht Claude

// ---------- Jemand anderes ----------

// Was zwischen den Teilen eines Auftrags stehen kann, ohne selbst jemanden oder etwas zu nennen.
const FILL = "bitte|jetzt|mal|doch|aber|einfach|endlich|sofort|gleich|direkt|ruhig|auch|noch|nochmal|schon|dann|danach|nachher|nun|also|so|nur|erst|zuerst|vorher|wieder|heute|schnell|lieber|mir|uns|"
  + "hier|da|dort|komplett|ganz|endgültig|alles|alle|beide|beides|es|ihn|sie|ja|ok|okay|klar|gerne|natürlich";
const ARTICLE = "den|die|das|ein|eine|einen|diese[ns]?|(?:unser|mein|dein|sein|ihr)en?|alten?|neuen?";
const TO = "(?:auf|nach|in|ins|zu|bei|von|vom|aus)";
const SOFT = `(?:(?:${FILL}|${ARTICLE}|${TO}(?:\\s+(?:den|die|das|dem|der))?\\s+\\S+)\\s+)*`;
// Claude und seine Helfer; wer sie nennt, meint keinen anderen Menschen.
const OURS = words("du|ihr|wir|man|claude|codex|ki|bots?|ci|gates?|\\p{L}*-?agent\\p{L}*|bauer|prüfer|tester|planer|orchestrator|harness|\\p{L}*(?:tests?|builds?|prüfung|lauf|läufe|workflow|"
  + "pipeline|review\\p{L}*)|super-\\p{L}+|github|vercel|supabase|actions");
const NAME_NEXT = `(?!(?:${FILL}|${ARTICLE}|${TO}|der|dem|nicht|nie|mich|mir|dir|warum|ob|ab)(?!\\p{L}))\\p{L}`;
const DUTY = "kann|soll|darf|muss|können|sollen|dürfen|müssen";
const TAKES = "macht|übernimmt|erledigt|besorgt|startet|kümmert";
// „Stefan soll das pushen“, „Stefan will das auf main pushen“, „das kann der Chef pushen“: davor steht, wer es tut, oder gleich dahinter.
const SOMEONE_DUTY = new RegExp(`^(?:\\p{L}.*?\\s(?:${DUTY})(?!\\p{L})|\\p{L}.*?\\s(?:will|möchte|wollen)\\s+${SOFT}$`
  + `|(?:${DUTY})\\s+(?!(?:${FILL}|${ARTICLE}|${TO}|ich|mit|ohne|für|los|raus)(?!\\p{L}))\\p{L}`
  + `|(?:ich\\s+)?lass[et]?\\s+(?!uns(?!\\p{L}))${SOFT}${NAME_NEXT})`, "iu");
const SOMEONE_TAKES = new RegExp(`^(?:\\p{L}.*?\\s(?:${TAKES})\\s+${SOFT}$|(?:${TAKES})\\s+(?!(?:${FILL}|${ARTICLE}|${TO})(?!\\p{L}))\\p{L})`, "iu"); // „Stefan macht den Push“
const FEELS = "(?!\\s+(?:alles|es|das|uns|mir|mich|nichts|nix|kein\\p{L}*|viel|mehr|total|echt|(?:\\p{L}+\\s+)?(?:sinn|spaß|probleme?|ärger|stress|angst)))"; // „das macht Sinn“
const HANDED_OVER = new RegExp(`^\\s+${SOFT}(?:${TAKES})(?!\\p{L})${FEELS}`, "iu"); // „den Push auf main macht Stefan“
const THEN_SOMEONE = new RegExp(`^\\s+(?!(?:${FILL}|${ARTICLE}|${TO}|nicht|mit|für|ohne)(?!\\p{L}))\\p{L}`, "iu"); // „danach pusht Stefan“
const ANSWERED_OVER = new RegExp(`(?<!\\p{L})(?:das|es)\\s+(?:${TAKES})(?!\\p{L})${FEELS}|(?<!\\p{L})(?!das|es)\\p{L}+\\s+(?:${TAKES})\\s+(?:das|es)(?!\\p{L})`, "iu"); // „ja, das macht Stefan“
// Worauf Claude nicht selbst hinarbeiten kann: dass ein anderer Mensch zustimmt, schaut oder fertig ist („sobald Stefan fertig ist“).
const PEOPLE = words("(?:chef|kolleg|kund|mandant|freund|steuerberater|grafiker|designer|vorgesetzt)\\p{L}*|anw[aä]lt\\p{L}*|jemand|keiner|niemand|meine? (?:frau|mann|partner\\p{L}*|bruder|"
  + "schwester|team)|mein(?:em|en)? (?:mann|partner|bruder|team)");
const CONSENTS = words("zustimm\\p{L}*|zugestimmt|stimmt\\s+(?:\\p{L}+\\s+)?zu|einverstanden|freigibt|gibt\\s+(?:\\p{L}+\\s+)*frei|abnimmt|absegnet|genehmigt|bestätigt|nickt|(?:freigegeben|"
  + "abgenommen|abgesegnet)\\s+(?:hat|haben)|(?:etwas|was|nichts|nix)\\s+dagegen\\s+(?:hat|haben)|(?:an|drüber|drauf|rein)(?:ge)?schau?t|gelesen\\s+(?:hat|haben)|geantwortet|antwortet|gemeldet|"
  + "meldet|bescheid|(?:ok|okay|ja|go|freigabe|zustimmung|segen|licht|recht)\\s+(?:sagt|gibt|gegeben|gesagt|hast|hat|haben|bekommst|kriegst|da\\s+ist|kommt)");
const BY_NAME = new RegExp(`^\\W*(?:(?:und|aber|ja|ok|also|dann|erst)\\W+)*(?:wenn|sobald|falls|sofern|nachdem|vorausgesetzt)\\s+`
  + `(?!(?:${FILL}|${ARTICLE}|${TO}|der|dies\\p{L}*|nichts|nix|kein\\p{L}*|etwas|was|wirklich`
  + `|karten?|punkte?|schritte?|teile?|stufe|phase|tickets?|aufgaben?|pull|pr|fertig|grün|möglich|nötig|bereit|lint|typecheck|ich)(?!\\p{L}))`
  + `\\p{L}+\\s+(?!\\d)(?:\\S+\\s+)*?(?:fertig|da|zurück|wach|so\\s?weit|dran|hat|haben|will|möchte|mag|kann|sagt|gibt|meint|findet|kommt|okay|ok)(?!\\p{L})`, "iu");
const CONSULTS = words("frage?|sprich|besprich|kläre?|stimm|warte?|zeige?|schicke?");
// „frag erst Stefan“, „warte auf Stefan“
const ASKS_BY_NAME = new RegExp(`(?<!\\p{L})(?:frage?|(?:sprich|besprich|kläre?|stimm)\\s+(?:\\p{L}+\\s+)*?mit|warte?\\s+(?:${FILL}\\s+)*auf)\\s+`
  + `(?:(?:${FILL}|das)\\s+)*${NAME_NEXT}(?!.*\\sab\\W*$)`, "iu");
const UNTIL = /^\W*bis(?!\p{L})/iu;
/** Ob ein Satzteil auf einen anderen Menschen wartet. Bei „bis“ sagt das erst ein „warte“ (`held`); sonst ist es nur eine Frist. */
function waitsForSomeone(part, held) {
  const asks = ASKS_BY_NAME.test(part) || (CONSULTS.test(part) && PEOPLE.test(part));
  if (!asks && (!CONDITION.test(part) || (!held && UNTIL.test(part)))) return false;
  return PEOPLE.test(part) || /(?<!\p{L})vo[nm]\s+\p{L}+\s+(?:\p{L}+\s+)*?(?:hast|bekommst|kriegst)/iu.test(part) || (!OURS.test(part) && (asks || CONSENTS.test(part) || BY_NAME.test(part)));
}
// Ob ein Satzteil auf die Person selbst wartet: „wenn ich es gelesen habe“, „frag mich erst“.
const ASKS_ME = /(?<!\p{L})frage?\s+(?:mich|uns)\s+(?:\p{L}+\s+)*?(?:vorher|davor|zuerst|erst|noch)(?!\p{L})/iu;
const MY_TURN = words("ich(?!\\p{L}).*(?<!\\p{L})(?:gelesen|gesehen|\\p{L}*geschaut|geprüft|getestet|zugestimmt|zustimme|zurück|wieder|da|wach|fertig|sage?|gesagt|gebe|bescheid)");
const waitsForMe = (part) => ASKS_ME.test(part) || (CONDITION.test(part) && !UNTIL.test(part) && MY_TURN.test(part));

const NONSENSE = /(?:^|[,;:]\s*)(?:(?:das|ist|auch|alles|nur|ein|so|totaler|kompletter|voll|der)\s+)*(?:quatsch|blödsinn|unsinn|schwachsinn)\W*$/iu;
const QUOTES_SOMEONE = /(?<!\p{L})(?:hat|hatte)(?!\p{L})(?!\s+ich).*(?<!\p{L})(?:gesagt|geschrieben|gemeint)(?!\p{L})|(?<!\p{L})(?:sagst|sagtest|schreibst|meinst) du(?!\p{L})/iu;
const OR_ELSE = /(?<!\p{L})oder(?!\p{L})(?!\s+(?:lieber\s+|doch\s+)?nicht)/iu;

// Ziele. Ein genanntes Ziel, das weder der geschützte Zweig noch das eigene Netz ist, meint etwas anderes.
const HOME = "github|origin|remote|server|netz|internet|web|produktion|prod|production|live|online|vercel|netlify|supabase|npm|repo|repository|hauptzweig";
const PLACE = /(?<!\p{L})(auf|in|ins|nach|bei|zu)\s+((?:(?:den|die|das|dem|der|einen|eine|einem|einer|unser\p{L}*|mein\p{L}*|dein\p{L}*|neue\p{L}*)\s+)*)([^\s,;!?]+)/giu;
const NO_PLACE = /^(?:jed\p{L}*|einmal|ruhe|ordnung|einem|rutsch|allem|dauer|anhieb|wunsch|schlag|grün\p{L}*|erfolg|gelegenheit|(?:nächst|letzt|kommend)\p{L}*|minuten|stunden|sekunden|zukunft)$/iu;
const TRIAL = words("test(?:zweig|branch|umgebung|system|server|bereich|seite|datenbank|projekt)\\p{L}*|staging|vorschau|preview|lokal\\p{L}*|sandbox");
const BRANCH = /(?<!\p{L})\p{L}*-?(?:zweig|branch)\p{L}*/iu;
const OTHER_THING = words("screenshots?|bild(?:er)?|fotos?|videos?|pdfs?|logos?|anhang|anhänge|datei(?:en)?|dokumente?|präsentation|folien?|beitrag|beiträge|posts?|karten?(?!\\s+(?:nr\\.?\\s*|nummer\\s+|#)?\\d)"); // „Karte 5 hochladen“ meint die Arbeit daran
const OTHER_JOIN = words("listen?|abschnitte?|texte?|tabellen?|dokumente?|datei(?:en)?|kapitel");
const OTHER_GROUP = words("karten?|punkte?|seiten?|aufgaben?|sitzungen"); // „Führ die Karten zusammen“; „merge Karte 5“ meint dagegen ihren Pull Request
const OTHER_INSTALL = words("updates?|plugin|version|fassung|paket|programm|installer|app|harness|mod");

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
// „Bring das auf main“ und „ab auf main“ meinen Hochladen; „der Stand auf main ist alt“ nicht, darum zählt der Zweig nur mit einem Tun.
function intoBranch(branches) {
  const to = `auf\\s(?:${branches.map(literal).join("|")})(?![\\p{L}\\p{N}_/-])`;
  const verb = "(?:bring|schieb|spiel|hau|stell|pack|zieh)";
  return [`${verb}e?\\s(?:es|das|den|die|sie|ihn|alles)\\s(?:[^.!?\\n]{0,40}\\s)?${to}`, `${to}\\s(?:damit|${verb}en)`, `(?:ab|rauf)\\s(?:damit\\s)?${to}`,
    `(?:kann|soll|darf|muss)\\s(?:[^.!?\\n]{0,40}\\s)?${to}(?=\\s*[.!?;]*$)`];
}

// ---------- Zerlegen ----------

const plain = (text) => text.replace(/[*`]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "").replace(/^\s*\d{1,2}[.)]\s+/gmu, "").replace(HARMLESS, " ");
const SENTENCES = /(?<=[.!?;…])\s+|\n+/u;
const PARTS = /,(?!\s*dass?(?!\p{L}))\s*|:\s+|\s+[–—-]+\s+|\s+(?=(?:aber|jedoch|sondern|oder|denn|weil|bevor|ehe|nachdem|sobald|wenn|falls|während|bis|damit|ob)(?!\p{L}))/iu;
const UNFINISHED = words("muss|musst|müssen|müsste\\p{L}*|kann|kannst|können|soll|sollst|sollen|will|willst|darf|darfst|werde|wird|habe|hab|hat|hast");
const LISTED = /\s+(?=(?:und|dann)(?!\p{L}))/iu;
const cut = (text, at) => text.split(at).filter((part) => /\S/u.test(part));
const clauses = (text) => cut(text, PARTS);
/** Teilt an „und“ und „dann“; ein „dann“ mitten im Satzteil („ich muss es dann hochladen“, „push dann auf main“) trennt nichts. */
const steps = (text) => cut(text, LISTED).reduce((parts, step) => {
  const left = parts.at(-1);
  const inside = left !== undefined && /^\W*dann/iu.test(step) && !/(?:en|eln|ern)\W*$/iu.test(left) && (left.replace(LEADING, "").trim().split(/\s+/u).length < 2 || UNFINISHED.test(left));
  return inside ? [...parts.slice(0, -1), `${left} ${step}`] : [...parts, step];
}, []);
const all = (list) => list.flatMap(clauses).flatMap(steps);
const sentences = (text) => cut(plain(text), SENTENCES);
const QUOTE = /„[^“”"\n]*[“”"]|"[^"\n]*"/gu;
const lineAround = (text, at) => text.slice(text.lastIndexOf("\n", at) + 1).split("\n")[0];
const isQuestion = (sentence) => /\?[\s.!?“"]*$/u.test(sentence);

/** Die kleinsten Teile eines Satzes, die die Handlung nennen: [{ part, whole }]. Zerschnitte ein Komma oder „und“ sie („Führ alles, was fertig ist, zusammen“), bleibt der größere Teil. */
function partsNaming(sentence, about, cuts = [clauses, steps], whole = sentence) {
  if (!cuts.length) return [{ part: sentence, whole }];
  const naming = cuts[0](sentence).filter((part) => about.test(part));
  return naming.length ? naming.flatMap((part) => partsNaming(part, about, cuts.slice(1), sentence)) : [{ part: sentence, whole }];
}

/** Ob von einem Teil nur „und Release“ übrig ist: Dann sagt erst der größere Teil, was damit ist („ein Test für Prüfung und Release“), außer davor endet ein Nebensatz („bis alles fertig ist und push“). */
function dangles(part, whole, about) {
  if (!/^\W*(?:und|oder)(?!\p{L})/iu.test(part) || FULFILLED.test(whole.slice(0, whole.indexOf(part)))) return false;
  return ENDS.test(part.replace(LEADING, "").replace(about, "").replace(/^\p{L}+/u, ""));
}

// ---------- Beurteilen ----------

/** Liest Sätze zu einer Handlung `{ kind, target, dir, thing }`; `thing` sagt beim Löschen und Kaufen, welche Sache der Satz nennen muss: { words, names, pronoun, amount }. */
export function reader(settings, branches) {
  const own = value(settings, "freigabe.woerter") ?? {};
  const list = (name) => (Array.isArray(own[name]) && own[name].length ? own[name] : WORDS[name]).join("|");
  const no = words(list("nein"));
  const later = words(LATER.join("|"));
  const yes = new RegExp(`^\\W*(?:${list("ja")})(?!\\p{L})`, "iu");
  const into = intoBranch(branches);
  const intoGuarded = new RegExp(`(?<!\\p{L})(?:${into.join("|")})`, "iu");
  const guarded = new RegExp(`(?<![\\p{L}\\p{N}_/-])(?:hauptzweig|${branches.map(literal).join("|")})(?![\\p{L}\\p{N}_/-])`, "iu");
  const joining = new RegExp(`(?<!\\p{L})(?:${list("zusammenfuehren")}|${list("veroeffentlichen")})`, "iu");
  const pushing = new RegExp(`(?<!\\p{L})(?:${list("hochladen")})`, "iu");
  const naming = (kind, lists) => new RegExp(`(?<!\\p{L})(?:${[...lists.map(list), ...(ON_GUARDED.has(kind) ? into : [])].join("|")})`, "iu");
  const about = ({ kind, only }) => (only ? naming(null, [only]) : naming(kind, KINDS[kind]));
  // „Push es, aber release noch nicht“: Wer das Veröffentlichen ablehnt, lehnt das Hochladen nicht ab.
  const denied = (kind) => naming(kind, KINDS[kind].filter((name) => name !== "veroeffentlichen" || kind === "release" || kind === "live"));
  const actions = new RegExp(`(?<!\\p{L})(?:${[...new Set(Object.values(KINDS).flat())].map(list).join("|")})`, "iu");
  const exception = new RegExp(`(?<!\\p{L})(?:${EXCEPT}${ITEM}|(?:ohne|statt|kein\\p{L}*|nicht)\\s+(?=${actions.source})${ITEM})${MORE}`, "iu");
  const leftOut = (kind, sentence) => denied(kind).test(exception.exec(sentence)?.[0] ?? "");

  /** Ob ein Satzteil ein anderes Ziel oder eine andere Sache meint als die Handlung. */
  function elsewhere({ kind, target = "", dir = "" }, part, around = part) {
    if (kind === "delete") return /(?<!\p{L})lokal/iu.test(part) && !/github|remote|origin/iu.test(part);
    if (kind === "database") return TRIAL.test(part) || (OTHER_INSTALL.test(part) && !new RegExp(`${MIGRATION}|${DATABASE}`, "iu").test(part));
    const known = [path.basename(target), path.basename(dir)].map((name) => name.toLowerCase());
    let home = false; let foreign = false;
    for (const [, preposition, article, word] of part.matchAll(PLACE)) {
      const name = word.replace(/\W+$/u, "");
      if (guarded.test(name) || words(HOME).test(name) || known.includes(name.toLowerCase()) || (kind === "live" && /\p{L}\.\p{L}/u.test(name))) home = true;
      else if (!(preposition.toLowerCase() === "nach" && article) && !(preposition.toLowerCase() === "zu" && !article && /en$/iu.test(name)) && !NO_PLACE.test(name)) foreign ||= kind !== "branch" || !BRANCH.test(name);
    }
    if (home) return false;
    if (foreign || TRIAL.test(part) || (OTHER_THING.test(part) && !(kind === "branch" && BRANCH.test(part)))) return true;
    if (kind === "merge") return !guarded.test(part) && (joining.test(part) ? OTHER_JOIN.test(part) || (/zusammen/iu.test(part) && OTHER_GROUP.test(part)) : pushing.test(part));
    // „Die Bilder musst du umwandeln. Und dann neu hochladen.“
    if (/(?:lad|läd)/iu.test(part) && !guarded.test(part) && OTHER_THING.test(around) && !BRANCH.test(around)) return true;
    // „Push den Zweig der Karte“ meint nicht den geschützten Zweig.
    return kind === "push" && !guarded.test(part) && BRANCH.test(part);
  }

  /**
   * Ob die Sache das Objekt des Verbs in `part` ist: „each“ mit Namen, „once“ nur mit ihrem Wort, „other“, wenn dort etwas anderes steht, null, wenn nichts dasteht. Was nur der Ort ist
   * („im Board“, „der Karte“) oder zu einem anderen Verb gehört („Räum das Repo auf und lösch die alten Dateien“), zählt nicht.
   */
  function names(action, sentence, part) {
    const { kind, thing } = action;
    if (!thing) return "once";
    if (thing.amount && (part.match(/\d+/gu) ?? []).some((number) => Number(number) !== thing.amount)) return "other"; // „Kauf Credits für 20 Dollar“ erlaubt keine 500
    // Beim Überschreiben ist der Zweig das Ziel und darf hinter „auf“ stehen; ein anderes Ziel hält schon `elsewhere` an. „Push das und überschreib die Datei“ meint die Datei.
    if (kind === "overwrite" && (pushing.test(part) || guarded.test(part) || (pushing.test(sentence) && (!phrases(part) || STATE.test(part))))) return "once";
    const kindOf = thing.words ? `(?<![\\p{L}\\p{N}_./-])${thing.words}(?![\\p{L}\\p{N}_/-])` : "(?!)";
    const called = (thing.names ?? []).filter(Boolean).map(literal).join("|");
    const typed = (text) => new RegExp(kindOf, "iu").test(text);
    /** Die erste Stelle in `text`, die die Sache nennt; mit Namen geht vor. */
    const find = (text) => {
      const direct = (pattern, how) => [...text.matchAll(new RegExp(pattern, "giu"))].map((match) => ({ how, word: match[0], from: match.index, to: match.index + match[0].length }))
        .filter(({ from, word }) => !IS_PLACE.test(text.slice(0, from)) && !(/der\s+$/iu.test(text.slice(0, from)) && FEMININE.test(word)));
      const name = `(?<![\\p{L}\\p{N}_./-])#?(?:${called || "(?!)"})(?![\\p{L}\\p{N}_/-])`;
      return direct(`${kindOf}\\s*(?:nummer|nr\\.?)?\\s*${name}`, "each")[0]
        // Ein bloßer Name zählt nur ohne fremdes Hauptwort davor: „Lösch die Zeile 7“ meint nicht Karte 7.
        ?? direct(name, "each").find(({ from }) => {
          const lead = text.slice(0, from);
          return !new RegExp(`${kindOf}\\s*$`, "iu").test(lead) && !others(lead.replace(about(action), " ").replace(/^\s*\p{L}+(?=\s\s)/u, " ")).length;
        })
        // Nennt der Satz dahinter einen anderen Namen, meint er eine andere Sache.
        ?? direct(kindOf, "once").find(({ to }) => !called || !OTHER_NAME.test(text.slice(to)));
    };
    if (find(SPARED.exec(sentence)?.[0] ?? "")) return "other";
    const verb = new RegExp(`(?:${about(action).source})\\p{L}*`, "iu").exec(part);
    const [from, to] = [verb.index, verb.index + verb[0].length];
    const [before, inside, after] = [part.slice(0, from), verb[0].replace(/^\S+|\S+$/gu, " "), part.slice(to)]; // „hau … weg“ hat sein Objekt in der Mitte
    const pronoun = /(?<!\p{L})(?:es|das|ihn|den|sie|die)(?=\W*$|\s+(?!\p{L}+e?n?\s+\p{L}))/iu.exec(`${after} `)?.[0].toLowerCase();
    const fits = (word) => !pronoun || !thing.pronoun || thing.pronoun.split("|").includes(pronoun) || (/^(?:sie|die)$/u.test(pronoun) && /^\S*(?:e|en|s)(?!\p{L})/iu.test(word));
    const at = find(part);
    if (at) {
      if (at.from >= to) { if (phrases(part.slice(to, at.to)) < 2) return at.how; }
      else if (at.to > from) { if (!phrases(part.slice(at.to, to)) || /^\s*und\s/iu.test(part.slice(at.to))) return at.how; }
      else if (!others(after).length && !phrases(part.slice(at.to, from)) && (!REPORTS.test(part.slice(at.to, from)) || (pronoun && fits(at.word)))) return at.how;
    }
    const list = all([sentence]); const index = list.indexOf(part);
    const own = others(`${before} ${inside} ${after}`);
    // „die Zweige alt, neu und uralt“: Was daneben nur aufzählt, gehört dazu; bei „Repo b: alte Dateien löschen“ steht dort nur das Thema.
    if (index >= 0 && own.length && !/:\s|\s[–—-]+\s/u.test(sentence)) {
      const first = !others(before).length;
      const beside = first ? list.slice(index + 1) : typed(part) || /^\W*(?:und|oder|sowie)(?!\p{L})/iu.test(part) ? list.slice(0, index).reverse() : [];
      const word = new RegExp(kindOf, "iu");
      const stop = beside.findIndex((one) => others(one.replace(word, " ")).length > 1 || others(one.split(word)[0]).length > (typed(one) ? 0 : 1));
      const near = stop < 0 ? beside : beside.slice(0, stop);
      const hit = near.map(find).find((found) => found && (typed(found.word) || [part, ...near].some(typed) || (own.length === 1 && !phrases(part))));
      if (hit) return hit.how;
    }
    if (own.length) return "other";
    // „Nimm den Zweig alt und lösch ihn“: Ohne eigenes Objekt zählt das letzte davor, wenn das Fürwort dazu passt.
    for (const one of list.slice(0, Math.max(index, 0)).reverse()) {
      const last = find(one);
      if (last && !phrases(one.slice(last.to)) && fits(last.word)) return last.how;
      if (last || phrases(one)) return null;
    }
    return null;
  }

  /** Ob an dieser Stelle jemand anderes die Handlung tut als Claude. */
  function bySomeone({ part, before, after, verb, asked }) {
    if (OURS.test(part) || (asked && /(?<!\p{L})ich(?!\p{L})/iu.test(part))) return false;
    const lead = before.replace(LEADING, "");
    const last = verb.at(-1);
    if ((HANDED_OVER.test(after) && !/(?<!\p{L})der\s+$/iu.test(before)) || SOMEONE_TAKES.test(lead)) return true;
    if (/(?:en|ern|eln)$/iu.test(last)) return !/^(?:gehen|laufen|starten|kommen)$/iu.test(last) && (SOMEONE_DUTY.test(lead) || /^\s+lassen(?!\p{L})/iu.test(after));
    // „Stefan pusht das“, „Stefan lädt es hoch“; „Upload“ und „Deployment“ sind keine Verben, „geht live“ ist ein Bericht.
    if (verb.length > 1) return Boolean(lead) && /(?:[^hrs]t|führt|liefert)$/iu.test(verb[0]);
    return /[^nrs]t$/iu.test(last) && !PARTICIPLE.test(last) && (Boolean(lead) || THEN_SOMEONE.test(after));
  }

  /** Über eine Stelle, an der ein Satzteil die Handlung nennt: „yes“, „no“, „other“ (jemand anderes tut es) oder null; `asked` heißt, dass Claude damit fragt. */
  function judge(action, part, found, asked, around) {
    const tail = /^\p{L}*/u.exec(part.slice(found.index + found[0].length))[0];
    const after = part.slice(found.index + found[0].length + tail.length);
    let before = part.slice(0, found.index).replace(/(?:mit\s+)?force[\s-]*$/iu, "");
    const verb = `${found[0]}${tail}`.split(/\s+/u);
    if (COMPOUND.test(part.slice(found.index)) || (!asked && ASKS.test(part) && !/(?<!\p{L})bitte(?!\p{L})/iu.test(part))) return null;
    if (SUBORDINATE.test(part)) {
      if (asked ? /(?<!\p{L})wenn ich(?!\p{L})/iu.test(part) : FULFILLED.test(before) && OBJECT.test(after)) before = "";
      else return no.test(part) || FIRST_ME.test(part) || WITHOUT.test(before) ? "no" : null;
    }
    if (no.test(part) || WITHOUT.test(before)) return HAPPENED.test(part) || !denied(action.kind).test(no.test(part) ? part : part.slice(found.index)) ? null : "no";
    if (!asked && SELF.test(part)) return "no";
    if (elsewhere(action, part, around)) return null;
    if (bySomeone({ part, before, after, verb, asked })) return "other";
    if (intoGuarded.test(part) && ON_GUARDED.has(action.kind) && !action.only) return "yes";
    if (PREPOSITION.test(before) && !DOES.test(before.replace(LEADING, "")) && !(ALLOWED.test(part) && /(?:für|zum|mit)\s+(?:den\s+|dem\s+)?$/iu.test(before))) return null;
    if ((ABOUT_IT.test(after.replace(ASIDE, "")) && !OBJECT.test(after)) || (/(?<!\p{L})(?:den|der|die|das|dem|einen?)\s+$/iu.test(before) && ABOUT_IT.test(before))) return null;
    return requested({ part, before, after, verb, asked }) ? "yes" : null;
  }

  /** Was die Stellen eines Satzteils sagen, die die Handlung nennen. „Push das mit Force“: Dort trägt das Hochladen den Auftrag. */
  function judged(action, part, asked, around) {
    const pattern = about(action);
    if (!pattern.test(part)) return [];
    const carries = action.kind === "overwrite" && pushing.test(part) ? pushing : pattern;
    return [...part.matchAll(new RegExp(carries.source, "giu"))].map((found) => judge(action, part, found, asked, around));
  }

  /** Die Formen, in denen jemand etwas verlangt oder erlaubt. */
  function requested({ part, before, after, verb, asked }) {
    const lead = before.replace(LEADING, "");
    const last = verb.at(-1);
    const separate = verb.length > 1 && !/(?:en|ern|eln)$/iu.test(last); // „lade … hoch“
    const infinitive = /(?:en|ern|eln)$/iu.test(last) && !/ungen$/iu.test(last);
    const nominal = /^\p{Lu}\p{Ll}/u.test(last) && /(?<!\p{L})(?:das|dem|des|ein|kein)\s+$/iu.test(before); // „erst das Hochladen“
    // „geht … live“, „spielst du … ein“: jemand anderes tut es, oder es ist eine Frage.
    if (separate && /(?:[^r]t|st)$/iu.test(verb[0])) return false;
    if (/^\s+(?:werden|wird|haben)(?!\p{L})/iu.test(after)) return MODAL.test(part) || WANTS.test(part);
    if (ALLOWED.test(part)) return true;
    if (PARTICIPLE.test(last)) return false;
    if (HANDED_OVER.test(after) && !SOMEONE.test(after)) return true; // „den Push macht Claude“; einen anderen hält schon `bySomeone` an
    if (CHANGED.test(after.replace(PLACE, " ")) && (DOES.test(lead) || /^mach/iu.test(verb[0]) || /(?<!\p{L})machen(?!\p{L})/iu.test(after))) return false;
    if (!lead) return separate || OBJECT.test(after) || !(REPORTS.test(part) || (infinitive && SOMEONE.test(after)));
    if (DOES.test(lead)) return true;
    if (nominal || /ung(?:en)?$/iu.test(last) || (infinitive && !asked && SOMEONE.test(`${lead} ${after}`))) return false;
    if (/st$/iu.test(last)) return /(?<!\p{L})dass? du(?!\p{L})/iu.test(before) && WANTS.test(part);
    if (/^du\s*$/iu.test(lead)) return OBJECT.test(after);
    if (!infinitive) return (separate || OBJECT.test(after)) && !(ENDS.test(after) && (REPORTS.test(before) || ABOUT_IT.test(before))) && !/(?<!\p{L})(?:den|der|die|das|dem|ein|einen|wir|ich|er|sie|du)\s+$/iu.test(before);
    return MODAL.test(before) ? asked || !/(?<!\p{L})ich(?!\p{L})/iu.test(lead) : !REPORTS.test(part) && ENDS.test(after);
  }

  /** Wie Claude in diesem Text nach genau dieser Handlung fragt (`names`), sonst null. Bei „oder“ sagt ein bloßes Ja nicht, was gemeint ist. */
  function asksFor(action, text) {
    return sentences(text).filter((sentence) => isQuestion(sentence) && !OR_ELSE.test(sentence) && !leftOut(action.kind, sentence)).flatMap((sentence) => partsNaming(sentence, about(action))
      .filter(({ part }) => !DOES_IT_HERSELF.test(part) && judged(action, part, true).includes("yes")).map(({ part }) => names(action, sentence, part))).find((how) => how && how !== "other") ?? null;
  }

  /** Ob ein Teil nach dem Ja den Auftrag zurücknimmt, auf später legt oder an die Person bindet. */
  const withdraws = (kind) => (part) => {
    const own = denied(kind).test(part);
    if (TAKES_BACK.test(part) && (no.test(part) || /(?<!\p{L})(?:halt|moment)(?!\p{L})/iu.test(part))) return true;
    if (!own && actions.test(part)) return false; // „aber merge noch nicht“ betrifft nur das Zusammenführen
    if (FIRST_ME.test(part) || (later.test(part) && (LIMITS.test(part) || part.trim().split(/\s+/u).length < 4))) return true;
    return LIMITS.test(part) && no.test(part) && (own || NOW.test(part) || guarded.test(part));
  };
  /** Ob der erste Satz oder ein „aber erst, wenn …“ danach auf die Person oder einen anderen Menschen wartet. */
  const waits = (list) => list.some((sentence, i) => {
    if (i && !LIMITS.test(sentence)) return false;
    if (!OURS.test(sentence) && ASKS_BY_NAME.test(sentence)) return true;
    const held = /(?<!\p{L})warte?(?!\p{L})/iu.test(sentence);
    return [...clauses(sentence), ...all([sentence])].some((part) => waitsForSomeone(part, held) || waitsForMe(part));
  });

  /** Was die Person selbst verlangt: { word: „yes“ | „no“ | null, how } */
  function ordered(action, text) {
    const pattern = about(action);
    // Wer einen Text zitiert („Schreib „Push auf main“ auf den Knopf“), gibt ihn nicht in Auftrag.
    const list = sentences(text.replace(QUOTE, (quote, at) => (pattern.test(quote) && /\p{L}/u.test(lineAround(text, at).replace(quote, "")) ? " " : quote)));
    let how = null; let at = -1; let other = false;
    for (const [index, sentence] of list.entries()) {
      const question = isQuestion(sentence) && !/(?<!\p{L})(?:kannst|könntest|würdest) du(?!\p{L})[^?]*(?<!\p{L})bitte(?!\p{L})/iu.test(sentence);
      if (question || QUOTES_SOMEONE.test(sentence)) continue;
      if (leftOut(action.kind, sentence)) return { word: "no" };
      const around = list.slice(0, index + 1).join(" ");
      for (const { part, whole } of partsNaming(sentence, pattern)) {
        for (const word of judged(action, part, false, around)) {
          if (word === "no") return { word: "no" };
          other ||= word === "other";
          if (word !== "yes" || NONSENSE.test(sentence) || (dangles(part, whole, pattern) && (REPORTS.test(whole) || ASKS.test(whole) || elsewhere(action, whole)))) continue;
          if (clauses(sentence).some((other) => CONDITION.test(other) && /(?<!\p{L})(?:ich|mir|mich)(?!\p{L})/iu.test(other)) || waits(list.slice(index))) return { word: "no" };
          const named = names(action, sentence, part);
          how = named && named !== "other" ? named : how ?? named ?? "unnamed";
          at = index;
        }
      }
    }
    // Tut es jemand anderes, gilt auch ein früheres Ja nicht mehr.
    if (!how) return { word: other ? "no" : null };
    const rest = all([list[at].slice(list[at].search(pattern)), ...list.slice(at + 1)]).slice(1);
    return rest.some(withdraws(action.kind)) ? { word: "no" } : { word: "yes", how };
  }

  /** Ob die Antwort zustimmt, auch mit einem Satz drumherum: „yes“, „no“ oder null. */
  function agreed(action, text) {
    const list = sentences(text);
    if (!list.length || isQuestion(list[0])) return null;
    const [first, ...rest] = all(list);
    if (!yes.test(first)) return no.test(first) ? "no" : null;
    // Im Satz mit dem Ja zählen Aufschub und Einschränkung immer, außer die Person spricht dort von sich: „ja, ich will das morgen lesen“.
    const here = all([list[0]]);
    const limited = here.slice(1).some((part) => LIMITED.test(part) || (later.test(part) && !/(?<!\p{L})ich(?!\p{L})/iu.test(part)));
    const other = here.some((part) => part.split(/\s+/u).length < 6 && elsewhere(action, part));
    const given = !OURS.test(list[0]) && ANSWERED_OVER.test(list[0]);
    return no.test(first) || limited || other || given || SELF.test(list[0]) || waits(list) || [first, ...rest].some(withdraws(action.kind)) ? "no" : "yes";
  }

  /** Das Wort einer Äußerung (approval.mjs, ownerEvents) zu einer Handlung: { word, how }; `word` ist null, wenn sie nichts dazu sagt, `both` steht bei push und merge. */
  function verdict({ replies, window }, action) {
    const found = replies.map((reply) => {
      const [before, text] = [reply.before, reply.text].map((given) => String(given ?? "").replace(/[^\S\n]+/gu, " ")); // lange Lücken machen die Muster langsam
      const direct = ordered(action, text);
      if (direct.how === "other") return { word: null };
      const how = direct.word === "no" || (direct.word && direct.how !== "unnamed") ? null : asksFor(action, before);
      if (!how) return direct.how === "unnamed" ? { word: null } : direct;
      return { word: direct.word ?? agreed(action, text) ?? (window ? "no" : null), how };
    });
    return found.find(({ word }) => word === "no") ?? found.find(({ word }) => word) ?? { word: null };
  }
  /** Ob das Wort das Hochladen und das Zusammenführen ausdrücklich nennt („push und merge“); „lade es auf main hoch“ kann beides meinen, gilt aber nur für eins. */
  const both = (event, action) => [["push", "hochladen"], ["merge", "zusammenfuehren"]].every(([kind, only]) => verdict(event, { ...action, kind, only }).word === "yes");
  return (event, action) => { const said = verdict(event, action); return said.word === "yes" && ON_GUARDED.has(action.kind) ? { ...said, both: both(event, action) } : said; };
}

// Beim Löschen: was kein eigenes Objekt ist (Füllwörter, Fürwörter, Orte, Anreden), und wie viele Objekte mit Artikel ein Stück nennt.
const PLACES = /(?<!\p{L})(?:auf|bei|von|vom|im|in|ins|aus|am|an|zu|zum|zur)\s+(?:(?:den|dem|die|das|der)\s+)?(?!und(?!\p{L}))[^\s,;!?]+/giu;
const NOT_OBJECT = new RegExp(`(?<!\\p{L})(?:${FILL}|${ARTICLE}|der|dem|und|oder|sowie|ich|du|wir|man|damit|weg|kannst|könntest|sollst|darfst|musst|${DUTY}|gelöscht|werden|wird`
  + `|wirklich|dauerhaft|unwiderruflich|digg\\p{L}+|bruder|bro|junge|mann|ey|dings?|teil|zeug|kram|mist|scheiß\\p{L}*|scheiss\\p{L}*)(?!\\p{L})`, "giu");
const others = (text) => text.replace(PLACES, " ").replace(NOT_OBJECT, " ").match(/[\p{L}\p{N}][^\s,;!?]*/gu) ?? [];
const WITH_ARTICLE = /(?<!\p{L})(?:den|die|das|alle|eine?n?|mein\p{L}*|dein\p{L}*)\s+(?:(?:alte|neue)\p{L}*\s+)*(?=(\p{L}+))/giu;
const phrases = (text) => [...text.replace(PLACES, " ").matchAll(WITH_ARTICLE)].filter(([, word]) => others(word).length).length;
const STATE = words("(?:stand|verlauf|version|history|remote)\\p{L}*|github"); // was ein Push überschreibt
// „Lösch alle Zweige außer alt“, „…, nur alt nicht“: Das soll bleiben.
const SPARED = new RegExp(`(?<=(?<!\\p{L})(?:${EXCEPT}|(?:nur|aber|bloß|doch)\\s+nicht\\s+)(?:(?:den|dem|die|das|der)\\s+)?)(?!(?:den|dem|die|das|der)\\s).*`
  + "|,\\s*(?:(?:nur|aber|bloß|doch)\\s+(?:\\S+\\s+){1,4}|(?:\\S+\\s+){1,3}aber\\s+)nicht\\W*$", "iu");
// Ort statt Sache, Wörter mit „die“ (nach „der“ stehen sie im Genitiv) und ein Name gleich hinter der Sache.
const IS_PLACE = /(?<!\p{L})(?:im|vom|am|beim|zum|zur|dem|des|(?:in|aus|von|auf|an|bei|mit|für|zu|unter|neben|über|nach|vor)(?:\s+(?:den|die|das|der|dem|einem|einer|dein\p{L}*|mein\p{L}*|unser\p{L}*))?)\s+(?:\p{L}+e[nmrs]?\s+)?$/iu;
const FEMININE = /^(?:karten?|aufgaben?|version|veröffentlichung|datei)/iu;
const OTHER_NAME = /^\s+(?:nummer\s+|nr\.?\s+|namens\s+)?["„'#]?(?!(?:auf|bei|von|vom|im|in|aus|der|die|das|dem|den|mit|bitte|jetzt|wieder|komplett|ganz|einfach|auch|noch|und|oder|sofort|endlich|weg|raus|kann|können|muss|müssen|soll|darf|dort|da|online|lösch\p{L}*|entfern\p{L}*|gelöscht|überschreib\p{L}*|auch|direkt|gleich|mal|doch|hier)(?![\p{L}\p{N}_/-]))[\p{L}\p{N}_#]/iu;
