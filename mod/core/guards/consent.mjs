// Was ein Satz der Person erlaubt. Ein Ja entsteht auf genau zwei Wegen: Sie gibt die Handlung selbst in Auftrag, oder sie stimmt zu, nachdem Claude nach genau dieser Handlung gefragt hat.
// Der Text wird in Satzteile zerlegt; über jeden Teil, der die Handlung nennt, entscheiden die Wortlisten hier. Im Zweifel ist es kein Ja.
// Aufschub ist, was auf eine spätere Zeit oder auf die Person wartet; eine Bedingung, die Claude selbst erfüllt („wenn die Tests grün sind“), ist keiner.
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
  ja: ["ja+", "jo", "jup", "jupp", "jep", "jap", "jawohl", "yes", "ok", "okay", "genau", "klar", "gerne", "natürlich", "passt", "einverstanden", "go", "(?:weiter|los|bitte)(?=\\W*$)", "los geht\\W?s", "mach(?=\\W*$|\\s(?:das|es|mal|einfach|so|weiter|jetzt)(?!\\p{L}))", "weg damit"],
  nein: ["nicht", "nichts", "nie", "niemals", "niemand", "vergiss", "vergessen", "weglassen", "überspring\\p{L}*", "lass\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:weg|sein|bleiben)", ...LATER,
    "kein\\p{L}*", "nein", "nee", "nö", "stopp", "stop", "warte", "abbrechen", "erst (?:auf|nach) (?:mein|dein)\\p{L}*", "erst wenn ich", "bevor (?:du|ich)"],
};
// Welche Wörter eine Handlung nennen. Wer veröffentlichen sagt, meint das Hochladen mit; umgekehrt nicht. Eine Datenbank ändert nur, wer sie oder die Migration nennt.
const KINDS = {
  push: ["hochladen", "veroeffentlichen"], branch: ["hochladen", "veroeffentlichen"], merge: ["zusammenfuehren", "hochladen", "veroeffentlichen"], release: ["veroeffentlichen"],
  live: ["live", "veroeffentlichen"], database: ["datenbank"], delete: ["loeschen"], overwrite: ["ueberschreiben"],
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
const DOES = /^(?:(?!(?:ich|wir|du|er|sie)\s)\p{L}+\s+(?=\p{L}+[^t]\s))?(?:mach|führ|start|zieh|erledig|erstell|leg|schick|gib|versuch|wiederhol|leg\s+los\s+mit|fang\s+an\s+mit|weiter\s+mit)\p{L}*(?:\s+(?:neu\p{L}*|nächste\p{L}*|nochmal|bitte|jetzt|mal|doch|einfach|nun|also|endlich|sofort|den|dem|die|das|ein|eine|einen|noch|auch|gleich|direkt|ruhig|mir|uns|alles))*\s*$/iu;
// Steht das gleich hinter dem Wort, ist es das Verb und nicht das Hauptwort: „push das“.
const OBJECT = /^\s*(?:$|[.!]|(?:es|das|den|die|alles|diese\p{L}*|mal|bitte|jetzt|endlich|einfach|sofort|doch|ruhig)(?!\p{L}))/iu;
const MODAL = words("bitte|darfst|darf|dürfen|kannst|kann|können|sollst|soll|sollen|musst|muss|müssen|lass(?:t)? uns|wollen|möchtest|willst|magst");
const ALLOWED = words("freigegeben|freigeb\\p{L}*|freigabe|frei|erlaub\\p{L}*|genehmig\\p{L}*|grünes licht|okay|in ordnung|einverstanden|recht|(?:kann|darf|soll) (?:jetzt )?(?:raus|los|kommen|laufen)");
const WANTS = /(?<!\p{L})(?:ich\s+(?:will|möchte|erwarte|brauche)|(?:will|möchte)\s+ich|sorg\p{L}*\s+dafür)(?!\p{L})/iu;
const REPORTS = words("(?:ge)?scheiter\\p{L}*|fehlgeschlagen|abgebrochen|schiefgegangen|misslungen|kaputt|geklappt|klappt\\p{L}*|fehl(?:t|en)|funktioniert\\p{L}*|gestern|vorhin|bisher|ist|sind|war|waren|hat|hast|habt|habe|hab|haben|hatte\\p{L}*|wurde\\p{L}*|wird|wirst|werde|konnt\\p{L}*|sollte\\p{L}*|gab|gibt|ging|geht|kam|kommt|wollte\\p{L}*|musste\\p{L}*|durfte\\p{L}*|wäre\\p{L}*|hätte\\p{L}*|würde\\p{L}*|lief|läuft|steht|dauert\\p{L}*|sitzt|scheint");
const HAPPENED = /(?<!\p{L})(?:ist|war|hat|hast|habt|wurde\p{L}*)(?!\p{L}).*(?<!\p{L})(?:ge\p{L}+t|\p{L}+ge\p{L}+(?:en|t)|durch|angekommen|da|sichtbar)(?!\p{L})/iu;
const ASKS = starts("warum|wieso|weshalb|wozu|wann|wie(?! besprochen| gesagt| immer)|was|wer|wo|welche\\p{L}*|hast|habt|hat|ist|sind|war|wurde\\p{L}*|bist|kriegst|(?:kannst|könntest|würdest|willst|magst) du");
const SUBORDINATE = starts("bevor|ehe|nachdem|sobald|solange|wenn|falls|während|weil|denn|bis|damit|ob|obwohl");
const CONDITION = starts("wenn|sobald|falls|nachdem|bis|solange");
const FULFILLED = /(?<!\p{L})(?:ist|sind|bist|läuft|passt|fertig|grün|durch)\s*$/iu; // „wenn alles grün ist push das“: hier endet der Nebensatz
const PREPOSITION = /(?<!\p{L})(?:vor|nach|beim|bei|zum|zur|zu|vom|von|mit|für|fürs|seit|ab|ohne|statt|am|im|in|wegen|über|trotz|auf)\s+(?:(?:dem|den|der|des|die|das|einem|einer|jedem|nächsten|letzten|dein\p{L}*|mein\p{L}*)\s+)*$/iu;
const WITHOUT = /(?<!\p{L})(?:ohne|(?:an)?statt)\s+(?:(?:zu|den|die|das|es|alles|einen|dabei)\s+)*$/iu;
// Hier ist die Handlung nur der Gegenstand: „Prüf den Push“, „den Push rückgängig machen“, „ohne Push-Rechte“.
const ABOUT_IT = words("(?:(?:über)?prüf|test|check|schau|guck|seh|zeig|erklär|beschreib|plan|besprech|such|abbrech|verschieb|wart|schreib)(?:e|en|t|st)?|sieh|vorbereit\\p{L}*|bereite|rückgängig|zurück\\p{L}*");
const ASIDE = /(?<!\p{L})(?:(?:ohne|statt)(?:\s+\p{L}+){0,2}?|zum|beim|nach\s+dem)\s+\p{L}+en(?!\p{L})/giu; // „Push das zum Testen auf main“
const PARTICIPLE = /^(?:hoch|zusammen|aus|ein|weg|frei)?ge(?!hen$)\p{L}+(?:t|en)$|^(?:veröffentlicht|releas(?:e)?d|merged|pushed|deployed|published)$/iu;
// Nach einem bloßen Hauptwort oder Verb am Satzende: „Alles auf main pushen sofort“.
const ENDS = /^(?:\W|(?:bitte|jetzt|sofort|endlich|gleich|direkt|einfach|mal|danke)(?!\p{L}))*$/iu;
const COMPOUND = /^\p{L}*(?:-?(?:datei|fehler|test|sperre|schutz|bereit|prüfung)|[-\s]?(?:recht|prozess|notes|notification|benachrichtigung|nachricht|konflikt|log(?!\p{L})|knopf|button|befehl))/iu;
const SELF = /(?<!\p{L})ich(?!\p{L}).*(?<!\p{L})selb(?:st|er)(?!\p{L})|(?<!\p{L})selb(?:st|er)(?!\p{L}).*(?<!\p{L})ich(?!\p{L})|(?<!\p{L})(?:mach|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck)e?\s+ich(?!\p{L})|(?<!\p{L})ich\s+(?:mach|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck)e?(?!\p{L})/iu;
const DOES_IT_HERSELF = words("(?:kannst|könntest|würdest|hast) du|selb(?:st|er)"); // in einer Frage von Claude
const FIRST_ME = /(?<!\p{L})(?:ich|mir|mich)(?!\p{L}).*(?<!\p{L})(?:vorher|davor|zuerst|erst|noch)(?!\p{L})|(?<!\p{L})(?:vorher|davor|zuerst|erst)(?!\p{L}).*(?<!\p{L})(?:ich|mir|mich)(?!\p{L})/iu;
const LIMITS = starts("aber|jedoch|nur|allerdings|doch|erst");
const LIMITED = starts("(?:aber|jedoch|nur|allerdings|doch|bitte|noch|erst|mal|lieber)\\s+(?:\\p{L}+\\s+)?nicht|warte|stopp?|halt|nein|nee|nö|noch nicht|lieber nicht");
const NOW = words("noch|jetzt|heute|sofort|gleich|schon");
const TAKES_BACK = /^(?:\W*(?:ach|oh|ne|nee|nein|nö|halt|stopp?|moment|warte|mal|doch|lieber|aber|noch|erst|bitte|jetzt|sofort|vergiss|es|das|nicht|sorry)(?!\p{L}))+\W*$/iu;
const SOMEONE = words("er|man|jemand|ihm|ihn"); // „er soll seinen Stand hochladen“ gilt nicht Claude
const NONSENSE = /(?:^|[,;:]\s*)(?:(?:das|ist|auch|alles|nur|ein|so|totaler|kompletter|voll|der)\s+)*(?:quatsch|blödsinn|unsinn|schwachsinn)\W*$/iu;
const QUOTES_SOMEONE = /(?<!\p{L})(?:hat|hatte)(?!\p{L})(?!\s+ich).*(?<!\p{L})(?:gesagt|geschrieben|gemeint)(?!\p{L})|(?<!\p{L})(?:sagst|sagtest|schreibst|meinst) du(?!\p{L})/iu;
const OR_ELSE = /(?<!\p{L})oder(?!\p{L})(?!\s+(?:lieber\s+|doch\s+)?nicht)/iu;

// Ziele. Ein genanntes Ziel, das weder der geschützte Zweig noch das eigene Netz ist, meint etwas anderes.
const HOME = "github|origin|remote|server|netz|internet|web|produktion|prod|production|live|online|vercel|netlify|supabase|npm|repo|repository|hauptzweig";
const PLACE = /(?<!\p{L})(auf|in|ins|nach|bei|zu)\s+((?:(?:den|die|das|dem|der|einen|eine|einem|einer|unser\p{L}*|mein\p{L}*|dein\p{L}*|neue\p{L}*)\s+)*)([^\s,;!?]+)/giu;
const NO_PLACE = /^(?:jed\p{L}*|einmal|ruhe|ordnung|einem|rutsch|allem|dauer|anhieb|wunsch|schlag|grün\p{L}*|erfolg|gelegenheit|(?:nächst|letzt|kommend)\p{L}*|minuten|stunden|sekunden|zukunft)$/iu;
const TRIAL = words("test(?:zweig|branch|umgebung|system|server|bereich|seite|datenbank|projekt)\\p{L}*|staging|vorschau|preview|lokal\\p{L}*|sandbox");
const BRANCH = /(?<!\p{L})\p{L}*-?(?:zweig|branch)\p{L}*/iu;
const OTHER_THING = words("screenshots?|bild(?:er)?|fotos?|videos?|pdfs?|logos?|anhang|anhänge|dateien?|dokumente?|präsentation|folien?|beitrag|beiträge|posts?|karten?(?!\\s+(?:nr\\.?\\s*|nummer\\s+|#)?\\d)"); // „Karte 5 hochladen“ meint die Arbeit daran
const OTHER_JOIN = words("listen?|abschnitte?|texte?|tabellen?|dokumente?|dateien?|kapitel");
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

/** Liest Sätze zu einer Handlung `{ kind, target, dir, thing }`; `thing` sagt beim Löschen, welche Sache der Satz nennen muss: { words, names }. */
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
  const about = (kind) => naming(kind, KINDS[kind]);
  // „Push es, aber release noch nicht“: Wer das Veröffentlichen ablehnt, lehnt das Hochladen nicht ab.
  const denied = (kind) => naming(kind, KINDS[kind].filter((name) => name !== "veroeffentlichen" || kind === "release" || kind === "live"));
  const actions = new RegExp(`(?<!\\p{L})(?:${[...new Set(Object.values(KINDS).flat())].map(list).join("|")})`, "iu");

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

  /** Ob ein Satz die Sache nennt, die gelöscht wird: „each“ mit Namen, „once“ nur mit ihrem Wort, sonst null. Was nur der Ort ist („im Board“, „der Karte“), zählt nicht. */
  function names({ kind, thing }, sentence) {
    if (!thing) return "once";
    // Beim Überschreiben ist der Zweig das Ziel und darf hinter „auf“ stehen; ein anderes Ziel hält schon `elsewhere` an.
    if (kind === "overwrite" && (pushing.test(sentence) || guarded.test(sentence))) return "once";
    const kindOf = thing.words ? `(?<![\\p{L}\\p{N}_./-])${thing.words}(?![\\p{L}\\p{N}_/-])` : null;
    const called = (thing.names ?? []).filter(Boolean).map(literal).join("|");
    const direct = (pattern) => [...sentence.matchAll(new RegExp(pattern, "giu"))].filter((match) => !IS_PLACE.test(sentence.slice(0, match.index)) && !(/der\s+$/iu.test(sentence.slice(0, match.index)) && FEMININE.test(match[0])));
    if (called && direct(`(?:${kindOf ? `${kindOf}\\s*(?:nummer|nr\\.?)?\\s*` : ""})?(?<![\\p{L}\\p{N}_./-])#?(?:${called})(?![\\p{L}\\p{N}_/-])`).length) return "each";
    // Nennt der Satz dahinter einen anderen Namen, meint er eine andere Sache.
    return kindOf && direct(kindOf).some((match) => !called || !OTHER_NAME.test(sentence.slice(match.index + match[0].length))) ? "once" : null;
  }

  /** Über eine Stelle, an der ein Satzteil die Handlung nennt: „yes“, „no“ oder null; `asked` heißt, dass Claude damit fragt. */
  function judge(action, part, found, asked, around) {
    const tail = /^\p{L}*/u.exec(part.slice(found.index + found[0].length))[0];
    const after = part.slice(found.index + found[0].length + tail.length);
    let before = part.slice(0, found.index).replace(/(?:mit\s+)?force[\s-]*$/iu, "");
    const verb = `${found[0]}${tail}`.split(/\s+/u);
    if (COMPOUND.test(part.slice(found.index)) || (!asked && ASKS.test(part) && !/(?<!\p{L})bitte(?!\p{L})/iu.test(part))) return null;
    if (SUBORDINATE.test(part)) {
      if (asked ? /(?<!\p{L})wenn ich(?!\p{L})/iu.test(part) : FULFILLED.test(before) && OBJECT.test(after)) before = "";
      else return no.test(part) || FIRST_ME.test(part) ? "no" : null;
    }
    if (no.test(part) || WITHOUT.test(before)) return HAPPENED.test(part) || !denied(action.kind).test(part) ? null : "no";
    if (!asked && SELF.test(part)) return "no";
    if (elsewhere(action, part, around)) return null;
    if (intoGuarded.test(part) && ON_GUARDED.has(action.kind)) return "yes";
    if (PREPOSITION.test(before) && !DOES.test(before.replace(LEADING, "")) && !(ALLOWED.test(part) && /(?:für|zum|mit)\s+(?:den\s+|dem\s+)?$/iu.test(before))) return null;
    if ((ABOUT_IT.test(after.replace(ASIDE, "")) && !OBJECT.test(after)) || (/(?<!\p{L})(?:den|der|die|das|dem|einen?)\s+$/iu.test(before) && ABOUT_IT.test(before))) return null;
    return requested({ part, before, after, verb, asked }) ? "yes" : null;
  }

  /** Was die Stellen eines Satzteils sagen, die die Handlung nennen. „Push das mit Force“: Dort trägt das Hochladen den Auftrag. */
  function judged(action, part, asked, around) {
    const pattern = about(action.kind);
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
    if (!lead) return separate || OBJECT.test(after) || !(REPORTS.test(part) || (infinitive && SOMEONE.test(after)));
    if (DOES.test(lead)) return true;
    if (nominal || /ung(?:en)?$/iu.test(last) || (infinitive && !asked && SOMEONE.test(`${lead} ${after}`))) return false;
    if (/st$/iu.test(last)) return /(?<!\p{L})dass? du(?!\p{L})/iu.test(before) && WANTS.test(part);
    if (/^du\s*$/iu.test(lead)) return OBJECT.test(after);
    if (!infinitive) return (separate || OBJECT.test(after)) && !(ENDS.test(after) && (REPORTS.test(before) || ABOUT_IT.test(before))) && !/(?<!\p{L})(?:den|der|die|das|dem|ein|einen|wir|ich|er|sie|du)\s+$/iu.test(before);
    return MODAL.test(before) ? asked || !/(?<!\p{L})ich(?!\p{L})/iu.test(lead) : !REPORTS.test(part) && ENDS.test(after);
  }

  /** Ob Claude in diesem Text nach genau dieser Handlung fragt. Bei „oder“ sagt ein bloßes Ja nicht, was gemeint ist. */
  function asksFor(action, text) {
    const pattern = about(action.kind);
    return sentences(text).some((sentence) => isQuestion(sentence) && !OR_ELSE.test(sentence) && names(action, sentence)
      && partsNaming(sentence, pattern).some(({ part }) => !DOES_IT_HERSELF.test(part) && judged(action, part, true).includes("yes")));
  }

  /** Ob ein Teil nach dem Ja den Auftrag zurücknimmt, auf später legt oder an die Person bindet. */
  const withdraws = (kind) => (part) => {
    const own = denied(kind).test(part);
    if (TAKES_BACK.test(part) && (no.test(part) || /(?<!\p{L})(?:halt|moment)(?!\p{L})/iu.test(part))) return true;
    if (!own && actions.test(part)) return false; // „aber merge noch nicht“ betrifft nur das Zusammenführen
    if (FIRST_ME.test(part) || (later.test(part) && (LIMITS.test(part) || part.trim().split(/\s+/u).length < 4))) return true;
    return LIMITS.test(part) && no.test(part) && (own || NOW.test(part) || guarded.test(part));
  };
  const all = (list) => list.flatMap(clauses).flatMap(steps);

  /** Was die Person selbst verlangt: { word: „yes“ | „no“ | null, how } */
  function ordered(action, text) {
    const pattern = about(action.kind);
    // Wer einen Text zitiert („Schreib „Push auf main“ auf den Knopf“), gibt ihn nicht in Auftrag.
    const list = sentences(text.replace(QUOTE, (quote, at) => (pattern.test(quote) && /\p{L}/u.test(lineAround(text, at).replace(quote, "")) ? " " : quote)));
    let how = null; let at = -1;
    for (const [index, sentence] of list.entries()) {
      const question = isQuestion(sentence) && !/(?<!\p{L})(?:kannst|könntest|würdest) du(?!\p{L})[^?]*(?<!\p{L})bitte(?!\p{L})/iu.test(sentence);
      if (question || QUOTES_SOMEONE.test(sentence)) continue;
      const around = list.slice(0, index + 1).join(" ");
      for (const { part, whole } of partsNaming(sentence, pattern)) {
        for (const word of judged(action, part, false, around)) {
          if (word === "no") return { word: "no" };
          if (word !== "yes" || NONSENSE.test(sentence) || (dangles(part, whole, pattern) && (REPORTS.test(whole) || ASKS.test(whole) || elsewhere(action, whole)))) continue;
          if (clauses(sentence).some((other) => CONDITION.test(other) && /(?<!\p{L})(?:ich|mir|mich)(?!\p{L})/iu.test(other))) return { word: "no" };
          how = names(action, sentence) ?? how ?? "unnamed";
          at = index;
        }
      }
    }
    if (!how) return { word: null };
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
    return no.test(first) || limited || other || SELF.test(list[0]) || [first, ...rest].some(withdraws(action.kind)) ? "no" : "yes";
  }

  /** Das Wort einer Äußerung (approval.mjs, ownerEvents) zu einer Handlung: { word, how }; `word` ist null, wenn sie nichts dazu sagt. */
  return function verdict({ replies, window }, action) {
    const found = replies.map((reply) => {
      const [before, text] = [reply.before, reply.text].map((given) => String(given ?? "").replace(/[^\S\n]+/gu, " ")); // lange Lücken machen die Muster langsam
      const direct = ordered(action, text);
      if (direct.word === "no" || (direct.word && direct.how !== "unnamed") || !asksFor(action, before)) return direct.how === "unnamed" ? { word: null } : direct;
      return { word: direct.word ?? agreed(action, text) ?? (window ? "no" : null), how: names(action, before) };
    });
    return found.find(({ word }) => word === "no") ?? found.find(({ word }) => word) ?? { word: null };
  };
}

// Beim Löschen: Ort statt Sache, Wörter mit „die“ (nach „der“ stehen sie im Genitiv) und ein Name gleich hinter der Sache.
const IS_PLACE = /(?<!\p{L})(?:im|vom|am|beim|zum|zur|dem|des|(?:in|aus|von|auf|an|bei|mit|für|zu|unter|neben|über|nach|vor)(?:\s+(?:den|die|das|der|dem|einem|einer|dein\p{L}*|mein\p{L}*|unser\p{L}*))?)\s+(?:\p{L}+e[nmrs]?\s+)?$/iu;
const FEMININE = /^(?:karten?|aufgaben?|version|veröffentlichung|datei)/iu;
const OTHER_NAME = /^\s+(?:nummer\s+|nr\.?\s+|namens\s+)?["„'#]?(?!(?:auf|bei|von|vom|im|in|aus|der|die|das|dem|den|mit|bitte|jetzt|wieder|komplett|ganz|einfach|auch|noch|und|oder|sofort|endlich|weg|raus|kann|können|muss|müssen|soll|darf|dort|da|online|lösch\p{L}*|entfern\p{L}*|gelöscht|überschreib\p{L}*|auch|direkt|gleich|mal|doch|hier)(?![\p{L}\p{N}_/-]))[\p{L}\p{N}_#]/iu;
