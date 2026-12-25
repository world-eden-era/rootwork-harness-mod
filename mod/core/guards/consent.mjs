// Was ein Satz der Person erlaubt. Ein Ja entsteht auf genau zwei Wegen: Sie gibt die Handlung selbst in Auftrag, oder sie stimmt zu, nachdem Claude nach genau dieser Handlung gefragt hat.
// Der Text wird in Satzteile zerlegt. Ein Teil, der die Handlung nennt, ist nur ein Ja, wenn er ganz aus bekannten Wörtern besteht (consent-words.mjs); bei einer Antwort gilt das für den
// ganzen Satz mit dem Ja. Was niemand kennt, ist kein Ja, und Claude fragt noch einmal.
// Aufschub ist, was auf eine spätere Zeit, auf die Person oder auf einen anderen Menschen wartet („sobald Stefan zugestimmt hat“); eine Bedingung, die Claude selbst erfüllt („wenn die Tests
// grün sind“), ist keiner. Tut es jemand anderes („den Push macht Stefan“), ist es auch kein Ja. Sagt eine Äußerung nur Halt, gilt auch ein früheres Ja nicht mehr.
import path from "node:path";
import { halt } from "../cards/order.mjs";
import { value } from "../lib/settings.mjs";
import { listed, spelled } from "../lib/spelling.mjs";
import { targets } from "./consent-branch.mjs";
import { numbered, NUMBERS } from "./consent-numbers.mjs";
import {
  ABOUT_WORK, AGREES, ALLOWED, ASKING, ASKS_SOMEONE, BESIDE_YES, DATABASE, EXCEPT, FULFILLABLE, HARMLESS, KINDS, KNOWN, LATER, literal, MEANS, MIGRATION, MODAL, NO_PLACE, NOT_ASKED, NOT_NEEDED, NUMBERED, only,
  OTHER_GROUP, OTHER_THING, OTHER_WAY, OURS, OWN_NET, PHRASES, REPORTS, SHOWS, STARTS_ORDER, STATES, TAKES, TRIAL, WORKED, words, WORDS,
} from "./consent-words.mjs";

export { WORDS };

// Diese Handlungen ändern einen geschützten Zweig: Ein Ja nur zum eigenen Zweig einer Karte deckt sie nicht.
const ON_GUARDED = new Set(["push", "merge"]);

const starts = (list) => new RegExp(`^\\W*(?:(?:und|aber|ja|ok|also|dann)\\W+)*(?:${list})(?!\\p{L})`, "iu");
const tokens = (text) => (text.match(/[\p{L}\p{N}#$€👍][^\s,;:!?"„“”()]*/gu) ?? []).map((word) => word.replace(/[^\p{L}\p{N}$€👍]+$/u, "")).filter(Boolean);

// ---------- Satzmuster ----------

// Was vor einem Auftrag stehen kann, ohne ihn zu ändern: „Ok, dann jetzt bitte …“.
const LEADING = /^(?:[\s"„“'*`,:–—-]|(?:und|oder|aber|dann|danach|jetzt|nun|also|gut|so|anschließend|einfach|einmal|noch|auch|ja+|jo|ok|okay|genau|klar|gerne|passt|los|nein|bitte|das|den|die|es|alles|danke|super|perfekt|top|prima|erst(?:mal)?|sofort|endlich|nur|direkt|gleich|git|force|ich\s+hab\p{L}*\s+(?:doch\s+|dir\s+)*gesagt)(?!\p{L}))+/iu;
// Verben, die eine Handlung starten, und was dazwischen stehen darf: „Mach jetzt endlich den Push“.
const DOES = /^(?:(?!(?:ich|wir|du|er|sie)\s)\p{L}+\s+(?=\p{L}+[^t]\s))?(?:mach|führ|start|zieh|erledig|erstell|leg|schick|gib|versuch|wiederhol|bring|hau|leg\s+los\s+mit|fang\s+an\s+mit|(?:weiter|raus|rein|hoch|rauf|her)\s+mit)\p{L}*(?:\s+(?:neu\p{L}*|nächste\p{L}*|nochmal|bitte|jetzt|mal|doch|einfach|nun|also|endlich|sofort|schnell|den|(?<=mit\s)dem|die|das|ein|eine|einen|noch|auch|gleich|direkt|ruhig|mir|uns|alles|raus))*\s*$/iu;
// Steht das gleich hinter dem Wort, ist es das Verb und nicht das Hauptwort: „push das“.
const OBJECT = /^\s*(?:$|[.!]|(?:es|das|den|die|alles|diese\p{L}*|mal|bitte|jetzt|endlich|einfach|sofort|doch|ruhig)(?!\p{L}))/iu;
const WANTS = /(?<!\p{L})(?:ich\s+(?:will|möchte|erwarte|brauche)|(?:will|möchte)\s+ich|sorg\p{L}*\s+dafür)(?!\p{L})/iu;
const HAPPENED = /(?<!\p{L})(?:ist|war|hat|hast|habt|wurde\p{L}*)(?!\p{L}).*(?<!\p{L})(?:ge\p{L}+t|\p{L}+ge\p{L}+(?:en|t)|durch|angekommen|da|sichtbar)(?!\p{L})|(?<!\p{L})(?:ging|lief|klappte|kam)(?!\p{L})/iu;
const ASKS = starts("warum|wieso|weshalb|wozu|wann|wie(?! besprochen| gesagt| immer)|was|wer|wo|welche\\p{L}*|hast|habt|hat|ist|sind|war|wurde\\p{L}*|bist|kriegst|(?:würdest|willst|magst) du"
  + "|(?:soll|sollen|sollten|muss|müssen|dürfen|wollen|können|könnten|brauch\\p{L}*|wird|werden|darf|kann) (?:wir|ich|man|das|die|der|es|den)");
const SUBORDINATE = starts("bevor|ehe|nachdem|sobald|solange|wenn|falls|sofern|während|weil|denn|bis|damit|ob|obwohl");
const CONDITION = starts("(?:erst )?(?:wenn|sobald|falls|sofern|nachdem|bis|solange|vorausgesetzt)|unter der (?:bedingung|voraussetzung)");
// „wenn alles grün ist push das“: hier endet der Nebensatz
const FIRST_IF = /^\W*(?:(?:und|dann|ok|ja)\s+)*((?:wenn|sobald|falls|sofern|nachdem)\s.+?\s(?:ist|sind|bist|hast|läuft|laufen|passt|klappt))(?=\s|$)/iu;
const REASON = /^(?!.*(?<!\p{L})(?:erst|noch|vorher)(?!\p{L})).*(?<!\p{L})(?:will|möchte|braucht|muss|wartet)(?!\p{L}).*\s(?=bitte\s)/iu; // „der kunde will das heute sehen bitte pushen“
const PREPOSITION = /(?<!\p{L})(?:vor|nach|beim|bei|zum|zur|zu|vom|von|mit|für|fürs|seit|ab|ohne|statt|am|im|in|wegen|über|trotz|auf)\s+(?:(?:dem|den|der|des|die|das|einem|einer|jedem|nächsten|letzten|dein\p{L}*|mein\p{L}*)\s+)*$/iu;
const WITHOUT = /(?<!\p{L})(?:ohne|(?:an)?statt|außer|ausser|ausgenommen|bis\s+aufs?|abgesehen\s+vo[nm]|mit\s+ausnahme\s+(?:von|vom|des))\s+(?:(?:zu|den|dem|die|das|es|alles|einen|dabei|beim?)\s+)*$/iu; // „ohne zu pushen“, „alles außer Push“
// „Alles außer Push und Release“, „weder Merge noch Push“: Zählt der Satz danach nur noch auf, ist alles davon ausgenommen.
// Bei „ohne“, „kein“ und „nicht“ nur, wenn vorn schon eine Handlung steht: „ohne Tests und push“ ist ein Auftrag.
const ITEM = "(?:(?:den|dem|die|das|der|kein\\p{L}*)\\s+)?[\\p{L}-]+";
const MORE = `(?:(?:\\s*,\\s*(?:und\\s+|oder\\s+)?|\\s+(?:und|oder|sowie|noch)\\s+)${ITEM})+(?=\\W*$|\\s+(?:alles|kannst|sollst|darfst|machen|erledigen|bitte)(?!\\p{L}))`;
const PARTICIPLE = /^(?:hoch|zusammen|aus|ein|weg|frei)?ge(?!hen$)\p{L}+(?:t|en)$|^(?:veröffentlicht|releas(?:e)?d|merged|pushed|deployed|published)$/iu;
// Nach einem bloßen Hauptwort oder Verb am Satzende: „Alles auf main pushen sofort“.
const ENDS = /^(?:\W|(?:bitte|jetzt|sofort|endlich|gleich|direkt|einfach|mal|danke|raus)(?!\p{L}))*$/iu;
const SELF = /(?<!\p{L})ich(?!\p{L}).*(?<!\p{L})selb(?:st|er)(?!\p{L})|(?<!\p{L})selb(?:st|er)(?!\p{L}).*(?<!\p{L})ich(?!\p{L})|(?<!\p{L})(?:mach|tu|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck)e?\s+ich(?!\p{L})|(?<!\p{L})ich\s+(?:mach|push|merg|lad|spiel|stell|lösch|führ|übernehm|erledig|deploy|veröffentlich|schau|guck|kümmer)e?(?!\p{L})|(?<!\p{L})lass(?:t)?\s+mich(?!\p{L})/iu;
const DOES_IT_HERSELF = words("(?:kannst|könntest|würdest|hast|willst|möchtest|magst) du(?!,?\\s+dass\\s+ich)|selb(?:st|er)"); // in einer Frage von Claude
const FIRST = words("vorher|davor|zuerst|erst|erstmal|noch");
const HE_DOES = /(?<!\p{L})(?:er|sie|jemand)\s+(?:es|das)\s+(?:macht|tut|übernimmt|erledigt)/iu; // „sag Stefan, dass er es macht“
const ME = words("ich|mir|mich|uns");
const FIRST_ME = { test: (part) => FIRST.test(part) && ME.test(part) };
const AFTER_WORK = new RegExp(`(?<!\\p{L})(?:${WORKED}|(?:stell|spiel|leg)e?\\s(?=(?:es|das|die|den|alles)\\s(?:[^.!?\\n]{0,40}\\s)?auf\\s))`, "giu"); // „alles committen und“, „stell das … auf main“
const LIMITS = starts("aber|jedoch|nur|allerdings|doch|erst");
const INSTEAD = words("nur|erst|erstmal|zuerst|vorher|davor|lieber|stattdessen");
const NOW = words("noch|jetzt|heute|sofort|gleich|schon");
const TAKES_BACK = /^(?:\W*(?:ach|oh|ne|nee|nein|nö|halt|stopp?|moment|warte|mal|doch|lieber|aber|noch|erst|bitte|jetzt|sofort|vergiss|es|das|nicht|sorry|kurz|eben)(?!\p{L}))+\W*$/iu;
const SOMEONE = words("er|man|jemand|ihm|ihn"); // „er soll seinen Stand hochladen“ gilt nicht Claude

const AFTERWARDS = words("dann|danach|hinterher|nachher|anschließend|später|bescheid|wenns?|sobald");
// „ich brauch das heute“, „ich hab alles gelesen“: Wer so von sich spricht, hält nichts auf.
const MY_REASON = /^\W*(?:(?:und|also|ok|ja)\s+)*ich\s+(?:brauch|bin|geh|hab|hatte|vertrau|find|glaub|denk|warte|hass|mag)\p{L}*(?!\p{L})|(?<!\p{L})(?:brauch|find|hab)e?\s+ich(?!\p{L})/iu;
const MUST_FIRST = /(?<!\p{L})(?:muss|müssen|soll|sollen|sollte|will|wollen|möchte|darf)(?!\p{L}).*(?<!\p{L})(?:noch|erst|vorher|zuerst|davor|(?:drüber|drauf|rein|an|nach)?(?:schau|guck|seh)\p{L}*|\p{L}*(?:prüfen|testen|lesen)|abnehmen|freigeben|zustimmen|absegnen|genehmigen)(?!\p{L})|(?<!\p{L})(?:guckt|schaut|prüft|testet|liest|sieht)(?!\p{L})/iu;
const NEXT = /^\W*(?:und|dann|danach|anschließend)(?!\p{L})/iu;
const SAME_THING = /^\W*\p{L}+\s+(?:es|das|sie|ihn)(?:\s+(?:mal|bitte|nochmal|doch|jetzt|dir|dann|an|nach|durch))*\W*$/iu;
const UNTIL = /^\W*bis(?!\p{L})/iu;
/** Ob eine Bedingung ganz aus dem besteht, was Claude selbst erfüllt. */
const fulfillable = (part) => tokens(part.replace(CONDITION, " ").replace(NUMBERED, " ").replace(/(?<!\p{L})(?:wenn|sobald|falls|sofern|nachdem|vorausgesetzt|erst|dass)(?!\p{L})/giu, " ")).every((word) => listed(FULFILLABLE, word));
const beside = (part) => tokens(part).every((word) => listed(BESIDE_YES, word));

const NONSENSE = /(?:^|[,;:]\s*)(?:(?:das|ist|auch|alles|nur|ein|so|totaler|kompletter|voll|der)\s+)*(?:quatsch|blödsinn|unsinn|schwachsinn|spaß|scherz|witz)\W*$/iu;
const OR_ELSE = /(?<!\p{L})oder(?!\p{L})(?!\s+(?:lieber\s+|doch\s+)?nicht)/iu;

const PLACE = /(?<!\p{L})(auf|in|ins|nach|bei|zu)\s+((?:(?:den|die|das|dem|der|einen|eine|einem|einer|unser\p{L}*|mein\p{L}*|dein\p{L}*|neue\p{L}*)\s+)*)([^\s,;!?]+)/giu;
const BRANCH = /(?<!\p{L})\p{L}*-?(?:zweig|branch)\p{L}*/iu;

// ---------- Zerlegen ----------

const plain = (text) => text.replace(/[*`]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "").replace(/^\s*\d{1,2}[.)]\s+/gmu, "").replace(HARMLESS, " ");
const SENTENCES = /(?<=[.!?;…])\s+|\n+/u;
const PARTS = /,(?!\s*(?:dass?(?!\p{L})|(?:pr\s*)?#?\d))\s*|:\s+|\s+[–—-]+\s+|\s+(?=(?:aber|jedoch|sondern|oder|denn|weil|bevor|ehe|nachdem|sobald|wenn|falls|während|bis(?!\s*#?\d)|damit(?=\s+(?!bitte|jetzt|auf|endlich|sofort)\p{L})|ob)(?!\p{L}))/iu;
const UNFINISHED = words("muss|musst|müssen|müsste\\p{L}*|kann|kannst|können|soll|sollst|sollen|will|willst|darf|darfst|werde|wird|habe|hab|hat|hast");
const LISTED = /\s+(?=(?:und|dann)(?!\p{L}|\s+(?:(?:pr|den|version|karte|pull[\s-]?request)\s+)?#?v?\d))/iu; // „pr 3 und 4“ bleibt beisammen
const cut = (text, at) => text.split(at).filter((part) => /\S/u.test(part));
const clauses = (text) => cut(text, PARTS);
/** Teilt an „und“ und „dann“; ein „dann“ mitten im Satzteil („ich muss es dann hochladen“, „push dann auf main“) trennt nichts. */
const steps = (text) => cut(text, LISTED).reduce((parts, step) => {
  const left = parts.at(-1);
  const inside = left !== undefined && /^\W*dann/iu.test(step) && !/(?:en|eln|ern)\W*$/iu.test(left) && (left.replace(LEADING, "").replace(/^ich\s+/iu, "").trim().split(/\s+/u).length < 2 || UNFINISHED.test(left) || /(?<!\p{L})(?:mir|dir|uns)\W*$/iu.test(left));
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

/** Ob von einem Teil nur „und Release“ übrig ist: Dann sagt erst der größere Teil, was damit ist („ein Test für Prüfung und Release“). */
function dangles(part, whole, about) {
  if (!/^\W*(?:und|oder)(?!\p{L})/iu.test(part)) return false;
  return ENDS.test(part.replace(LEADING, "").replace(about, "").replace(/^\p{L}+/u, ""));
}

// ---------- Beurteilen ----------

/** Liest Sätze zu einer Handlung `{ kind, target, dir, thing, pull, version, raw }`; `thing` sagt beim Löschen und Kaufen, welche Sache der Satz nennen muss: { words, names, pronoun, amount, byName, places }. */
export function reader(settings, branches) {
  const own = value(settings, "freigabe.woerter") ?? {};
  const list = (name) => (Array.isArray(own[name]) && own[name].length ? own[name] : WORDS[name]).join("|");
  const added = Object.values(own).flat().filter((word) => typeof word === "string" && word);
  const custom = added.length ? new RegExp(`(?<!\\p{L})(?:${added.join("|")})\\p{L}*`, "giu") : null;
  const no = words(list("nein"));
  const later = words(LATER.join("|"));
  const yes = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list("ja")})(?!\\p{L})`, "giu");
  const { guarded, into, simple, chosen } = targets(branches);
  const intoGuarded = new RegExp(`(?<!\\p{L})(?:${into.join("|")})`, "iu");
  const joining = new RegExp(`(?<!\\p{L})(?:${list("zusammenfuehren")}|${list("veroeffentlichen")})`, "iu");
  const pushing = new RegExp(`(?<!\\p{L})(?:${list("hochladen")})`, "iu");
  const naming = (kind, lists) => new RegExp(`(?<!\\p{L})(?:${[...lists.map(list), ...(ON_GUARDED.has(kind) ? into : [])].join("|")})`, "iu");
  const about = ({ kind, only: name, thing }) => (thing?.verb ? new RegExp(`(?<!\\p{L})(?:${thing.verb})`, "iu") : name ? naming(null, [name]) : naming(kind, KINDS[kind]));
  // „Push es, aber release noch nicht“: Wer das Veröffentlichen ablehnt, lehnt das Hochladen nicht ab.
  const denied = (kind) => naming(kind, KINDS[kind].filter((name) => name !== "veroeffentlichen" || kind === "release" || kind === "live"));
  const actions = new RegExp(`(?<!\\p{L})(?:${[...new Set(Object.values(KINDS).flat())].map(list).join("|")})`, "iu");
  const exception = new RegExp(`(?<!\\p{L})(?:${EXCEPT}${ITEM}|(?:ohne|statt|kein\\p{L}*|nicht)\\s+(?=${actions.source})${ITEM})${MORE}`, "iu");
  const leftOut = (kind, sentence) => denied(kind).test(exception.exec(sentence)?.[0] ?? "");
  const known = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, kind === "delete" ? only(KNOWN.delete) : only(KNOWN.immer, KNOWN[kind], branches.map(literal))]));

  /** Die Namen, die zu dieser Handlung gehören: Projekt, Ordner und die Sache selbst. */
  const namesOf = ({ target = "", dir = "", thing }) => [...target.split(/\s+/u).slice(1).flatMap((one) => { const [last, before] = one.replace(/#.*$/u, "").split(/[\\/]/u).reverse(); return [last, before && `${before}/${last}`]; }),
    path.basename(dir), ...(thing?.names ?? [])].filter(Boolean).map((name) => name.toLowerCase());

  /** Die Wörter eines Satzteils, die in einem Auftrag zu dieser Handlung keine Liste kennt. */
  function strange(action, part) {
    const { kind, thing } = action;
    const first = FIRST_IF.exec(part);
    let rest = (first && fulfillable(first[1]) ? part.slice(first[0].length) : part).replace(kind === "delete" ? "" : PHRASES, " ").replace(LEADING, " ");
    if (kind === "delete") rest = rest.replace(new RegExp(`(?<!\\p{L})(?:${thing?.words ?? "(?!)"}(?:\\s*(?:nummer\\s*|nr\\.?\\s*)?#?\\d+(?!\\.?\\d)(?:\\s*(?:,|und|&)\\s*#?\\d+)*)?|(?:(?:auf|aus|von|vom|im|in|am)\\s+(?:(?:den|dem|der|die)\\s+)?|der\\s+|des\\s+)(?:repo|repository|projekt|${thing?.places ?? "(?!)"})(?:\\s+v?\\d[\\d.]*)?)(?![\\p{L}\\p{N}_-])`, "giu"), " ");
    else rest = [NUMBERS[kind] ?? NUMBERED, ...(kind === "buy" ? [] : [NUMBERED])].reduce((text, pattern) => text.replace(pattern, " es "), rest).replace(REASON, " ").replace(custom ?? "", " ").replace(PHRASES, " ").replace(ABOUT_WORK, " ").replace(ON_GUARDED.has(kind) ? AFTER_WORK : "", " ");
    const names = namesOf(action);
    return tokens(rest).filter((word) => !listed(known[kind], word) && !names.includes(word.toLowerCase().replace(/^#/u, "")) && !(kind === "live" && /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(word)));
  }

  /** Dasselbe, wenn der Teil auch aus einer Frage von Claude stammen kann. */
  const unknown = (action, part) => strange(action, part).filter((word) => !ASKING.test(word));

  /** Ob ein Satzteil ein anderes Ziel oder eine andere Sache meint als die Handlung. */
  function elsewhere(action, part, asked = false) {
    const { kind } = action;
    if (kind === "delete") return false; // das sagt `names`
    if (kind === "database") return TRIAL.test(part) || (asked && !new RegExp(`${MIGRATION}|${DATABASE}`, "iu").test(part));
    const ours = namesOf(action);
    let home = false; let foreign = false;
    for (const [, preposition, article, word] of part.replace(ABOUT_WORK, " ").matchAll(PLACE)) {
      const name = word.replace(/\W+$/u, "");
      if (guarded.test(name) || words(OWN_NET).test(name) || ours.includes(name.toLowerCase()) || (kind === "live" && /\p{L}\.\p{L}/u.test(name))) home = true;
      else if (!(preposition.toLowerCase() === "nach" && article) && !(preposition.toLowerCase() === "zu" && !article && /en$/iu.test(name)) && !NO_PLACE.test(name)) foreign ||= kind !== "branch" || !BRANCH.test(name);
    }
    if (home) return false;
    if (foreign || TRIAL.test(part) || (OTHER_THING.test(part) && !(kind === "branch" && BRANCH.test(part)))) return true;
    if (kind === "merge") return !guarded.test(part) && (joining.test(part) ? /zusammen/iu.test(part) && OTHER_GROUP.test(part) : pushing.test(part));
    // „Push den Zweig der Karte“ meint nicht den geschützten Zweig.
    return kind === "push" && !guarded.test(part) && BRANCH.test(part);
  }

  /** Ob ein Teil beim Löschen einen Ort nennt, der nicht GitHub ist: „auf meinem PC“, „aus der Liste“. */
  const otherPlace = ({ thing }, text) => [...text.matchAll(PLACES)].some(([place]) => !new RegExp(`(?<![\\p{L}\\p{N}])(?:github|remote|origin|repo|repository|projekt|${thing.words}|${thing.places ?? "(?!)"})(?!\\p{L})`, "iu").test(place)
    && !namesOf({ thing }).some((name) => place.toLowerCase().endsWith(` ${name}`)));

  /** Wie ein Satz die Sache nennt: „each“ mit Namen, „once“ nur mit ihrem Wort, „other“, wenn dort etwas anderes steht, null, wenn nichts dasteht. „earlier“: die Sätze davor, für „Soll ich ihn löschen?“. */
  function names(action, sentence, part, earlier = []) {
    const { kind, thing } = action;
    if (!thing) return "once";
    if (thing.amount) {
      const amounts = (sentence.match(/\d+(?:[.,]\d+)?/gu) ?? []).map((number) => Number(number.replace(",", ".")));
      if (amounts.some((number) => number !== thing.amount)) return "other"; // „Kauf Credits für 20 Dollar“ erlaubt keine 500
      if (!amounts.length) return null;
    }
    if (kind === "overwrite" && (pushing.test(sentence) || guarded.test(part))) return "once"; // „Push das mit Force“: Der Zweig ist das Ziel
    const { how, where } = objectOf(action, sentence, part, earlier);
    if (!how || how === "other") return how;
    if (otherPlace(action, where) || otherPlace(action, part) || (where === part && unknown(action, part).length)) return "other";
    return thing.byName && how !== "each" ? "other" : how;
  }

  /** Die Stelle, die in „part“ oder daneben die Sache nennt: { how, where }. */
  function objectOf(action, sentence, part, earlier) {
    const { thing } = action;
    const word = new RegExp(`(?<![\\p{L}\\p{N}_./-])${thing.words || "(?!)"}(?![\\p{L}\\p{N}_/-])`, "iu");
    const called = (thing.names ?? []).filter(Boolean);
    const name = (list) => `(?<![\\p{L}\\p{N}_./-])#?(?:${list.map(literal).join("|") || "(?!)"})(?!\\.?[\\p{L}\\p{N}_/-])`;
    /** Die Stelle in „text“, die die Sache nennt; mit Namen geht vor. Ein Name, der ein gewöhnliches Wort oder eine bloße Zahl ist, zählt nur neben seiner Art oder in ihrer Aufzählung (listed). */
    const find = (text, listed = false) => {
      const direct = (pattern, how) => [...text.matchAll(new RegExp(pattern, "giu"))].map((match) => ({ how, word: match[0], to: match.index + match[0].length, lead: text.slice(0, match.index) })).filter(({ lead }) => !IS_PLACE.test(lead));
      const alone = listed ? name(called) : `${name(called.filter((one) => !/^(?:\p{L}+|\d+)$/u.test(one)))}|(?<![\\p{L}\\p{N}])#(?:${called.map(literal).join("|") || "(?!)"})(?![\\p{L}\\p{N}])`;
      return direct(`${word.source}\\s*(?:nummer|nr\\.?)?\\s*(?:#?\\d+\\s*(?:,|und|&)\\s*)*${name(called)}|${name(called)}\\s+${word.source}`, "each")[0] ?? direct(alone, "each")[0]
        // Nennt der Satz dahinter einen anderen Namen, meint er eine andere Sache; „eine Domain“ meint irgendeine.
        ?? direct(word.source, "once").find(({ lead, to }) => !/(?<!\p{L})eine?n?\s+$/iu.test(lead) && (!called.length || !OTHER_NAME.test(text.slice(to))));
    };
    if (find(SPARED.exec(sentence)?.[0] ?? "", true)) return { how: "other" };
    const at = find(part);
    if (at) return { how: at.how, where: part };
    const list = all([sentence]); const index = list.indexOf(part);
    const strangers = unknown(action, part);
    // „die Zweige alt, neu und uralt“: Was daneben nur aufzählt, gehört dazu.
    if (strangers.length) {
      if (index < 0) return { how: "other" };
      const onward = part.search(about(action)) < part.indexOf(strangers[0]);
      const beside = onward ? list.slice(index + 1) : word.test(part) || /^\W*(?:und|oder|sowie)(?!\p{L})/iu.test(part) ? list.slice(0, index).reverse() : [];
      const stop = beside.findIndex((one) => unknown(action, one).length > 1 || unknown(action, one.split(word)[0]).length > (word.test(one) ? 0 : 1));
      const near = stop < 0 ? beside : beside.slice(0, stop);
      const typed = [part, ...near].some((one) => word.test(one));
      const hit = near.map((one) => ({ where: one, found: find(one, typed) })).find(({ found }) => found && (typed || strangers.length === 1));
      return hit ? { how: hit.found.how, where: near.some((one) => otherPlace(action, one)) ? near.join(" ") : hit.where } : { how: "other" };
    }
    if (OWN_OBJECT.test(part)) return { how: "other" };
    // „Nimm den Zweig alt und lösch ihn“: Ohne eigenes Objekt zählt das letzte davor, wenn das Fürwort dazu passt.
    const pronoun = /(?<!\p{L})(?:es|das|ihn|den|sie|die)(?!\p{L})/iu.exec(part)?.[0].toLowerCase();
    const fits = (found) => !pronoun || !thing.pronoun || thing.pronoun.split("|").includes(pronoun) || (/^(?:sie|die)$/u.test(pronoun) && /^\S*(?:e|en|s)(?!\p{L})/iu.test(found));
    const one = [...earlier, ...list.slice(0, Math.max(index, 0))].reverse().find((text) => find(text) || HAS_OBJECT.test(text));
    const last = one && find(one);
    return last && !HAS_OBJECT.test(one.slice(last.to)) && fits(last.word) ? { how: last.how, where: one } : { how: null };
  }

  /** Ob jemand anderes die Handlung tut als Claude: Der Teil nennt jemanden, den keine Liste kennt, und sagt, dass der es tut („Stefan pusht das“). */
  function bySomeone(action, part, verb, asked) {
    if (OURS.test(part) || (asked && /(?<!\p{L})ich(?!\p{L})/iu.test(part)) || !(SOMEONE.test(part) || strange(action, part).length)) return false;
    return !PARTICIPLE.test(verb.at(-1)) && (TAKES.test(part) || /(?:[^nrs]t|führt|liefert)$/iu.test(verb[0]));
  }

  /** Über eine Stelle, an der ein Satzteil die Handlung nennt: „yes“, „no“, „other“ (jemand anderes tut es) oder null; `asked` heißt, dass Claude damit fragt. */
  function judge(action, part, found, asked) {
    const tail = /^\p{L}*/u.exec(part.slice(found.index + found[0].length))[0];
    const after = part.slice(found.index + found[0].length + tail.length);
    let before = part.slice(0, found.index).replace(/(?:mit\s+)?force[\s-]*$/iu, "");
    const verb = `${found[0]}${tail}`.split(/\s+/u);
    if (!asked && ASKS.test(part) && !/(?<!\p{L})bitte(?!\p{L})/iu.test(part)) return null;
    if (SUBORDINATE.test(part)) {
      if (asked ? /(?<!\p{L})wenn ich(?!\p{L})/iu.test(part) : fulfillable(FIRST_IF.exec(before)?.[1] ?? "?")) before = asked ? "" : before.replace(FIRST_IF, "");
      else return no.test(part) || FIRST_ME.test(part) || WITHOUT.test(before) ? "no" : null;
    }
    if (no.test(part) || WITHOUT.test(before)) return HAPPENED.test(part) || !denied(action.kind).test(no.test(part) ? part : part.slice(found.index)) ? null : "no";
    if (!asked && SELF.test(part)) return OTHER_THING.test(part) ? null : "no"; // „die Bilder lade ich selbst hoch“
    if (elsewhere(action, part, asked)) return null;
    if (bySomeone(action, part, verb, asked)) return "other";
    if (intoGuarded.test(part) && ON_GUARDED.has(action.kind) && !action.only) return "yes";
    if (PREPOSITION.test(before) && !DOES.test(before.replace(LEADING, "")) && !(ALLOWED.test(part) && /(?:für|fürs|zum?|mit)\s+(?:den\s+|dem\s+|das\s+)?$/iu.test(before))) return null;
    return requested({ part, before, after, verb, asked }) ? "yes" : null;
  }

  /** Was die Stellen eines Satzteils sagen, die die Handlung nennen. „Push das mit Force“: Dort trägt das Hochladen den Auftrag. */
  function judged(action, part, asked) {
    const pattern = about(action);
    if (!pattern.test(part)) return [];
    const carries = action.kind === "overwrite" && pushing.test(part) ? pushing : pattern;
    return [...part.matchAll(new RegExp(carries.source, "giu"))].map((found) => judge(action, part, found, asked));
  }

  /** Die Formen, in denen jemand etwas verlangt oder erlaubt. */
  function requested({ part, before, after, verb, asked }) {
    const lead = before.replace(LEADING, "");
    const last = verb.at(-1);
    const separate = verb.length > 1 && !/(?:en|ern|eln)$/iu.test(last); // „lade … hoch“
    const infinitive = /(?:en|ern|eln)$/iu.test(last) && !/ungen$/iu.test(last);
    const nominal = /^\p{Lu}\p{Ll}/u.test(last) && /(?<!\p{L})(?:das|dem|des|ein|kein)\s+$/iu.test(before); // „erst das Hochladen“
    if (/^\s+(?:werden|wird|haben)(?!\p{L})/iu.test(after)) return MODAL.test(part) || WANTS.test(part);
    // „geht … live“, „spielst du … ein“: jemand anderes tut es, oder es ist eine Frage.
    if ((separate || (lead && !/st$/iu.test(last))) && /(?<!scha|me)(?:[^r]t|st)$/iu.test(verb[0])) return false;
    if (ALLOWED.test(part) || (asked && /(?<!\p{L})dass\s+ich(?!\p{L})/iu.test(lead) && /^\W*$/u.test(after))) return true;
    if (!lead) return separate || OBJECT.test(after) || !(REPORTS.test(part) || (infinitive && SOMEONE.test(after)));
    if (DOES.test(lead)) return true;
    if (nominal || /ung(?:en)?$/iu.test(last) || (infinitive && !asked && SOMEONE.test(`${lead} ${after}`))) return false;
    if (/st$/iu.test(last)) return /(?<!\p{L})dass? du(?!\p{L})/iu.test(before) && WANTS.test(part);
    if (/^du\s*$/iu.test(lead)) return OBJECT.test(after);
    if (!infinitive) return (separate || OBJECT.test(after)) && !(ENDS.test(after) && REPORTS.test(before)) && !/(?<!\p{L})(?:den|der|die|das|dem|ein|einen|wir|ich|er|sie|du)\s+$/iu.test(before);
    return MODAL.test(before) ? asked || !/(?<!\p{L})ich(?!\p{L})/iu.test(lead) : !REPORTS.test(part) && ENDS.test(after);
  }

  /** Ob ein Text zu genau dieser Sache gehört: ihre Nummer oder Version, und beim SQL aus einem Werkzeug nicht bloß „die Migration“. Antwort wie `numbered`. */
  const matches = (action, ...texts) => (action.raw && new RegExp(MIGRATION, "iu").test(texts[0]) && !words(`${DATABASE}|sql|tabellen?`).test(texts[0]) ? "other" : texts.reduce((found, text) => found ?? numbered(action, text), null));

  /** Wie Claude in diesem Text nach genau dieser Handlung fragt (`names`), sonst null. Bei „oder“ sagt ein bloßes Ja nicht, was gemeint ist. */
  function asksFor(action, text) {
    const every = sentences(text);
    return every.flatMap((sentence, i) => {
      const number = matches(action, sentence, text);
      if (!isQuestion(sentence) || OR_ELSE.test(sentence) || NOT_ASKED.test(sentence) || leftOut(action.kind, sentence) || (number && number !== "each")) return [];
      return partsNaming(sentence, about(action)).filter(({ part }) => !DOES_IT_HERSELF.test(part) && judged(action, part, true).includes("yes") && clear(action, part))
        .map(({ part }) => (number ? "each" : names(action, sentence, part, every.slice(Math.max(i - 1, 0), i))));
    }).find((how) => how && how !== "other") ?? null;
  }
  /** Beim Hochladen und Zusammenführen nennt die Frage den Zweig, GitHub oder das Projekt; sonst muss auch ihr Objekt bekannt sein („den Flyer hochladen“). */
  const clear = (action, part) => !ON_GUARDED.has(action.kind) || guarded.test(part) || /(?<!\p{L})(?:push|pull[\s-]?request|github)/iu.test(part) || namesOf(action).some((name) => tokens(part.toLowerCase()).includes(name))
    || strange(action, part).every((word) => ASKING.test(word));

  /** Ob ein Teil nach dem Ja den Auftrag zurücknimmt, auf später legt oder an die Person bindet. */
  const withdraws = (kind) => (part) => {
    const own = denied(kind).test(part);
    if (TAKES_BACK.test(part) && (no.test(part) || /(?<!\p{L})(?:halt|moment)(?!\p{L})/iu.test(part))) return true;
    if (!own && actions.test(part)) return false; // „aber merge noch nicht“ betrifft nur das Zusammenführen
    if (FIRST_ME.test(part) || (LIMITS.test(part) && words("erst|vorher|zuerst").test(part) && !fulfillable(part.replace(/aber|jedoch|doch|nur/giu, " "))) || (later.test(part) && (LIMITS.test(part) || part.trim().split(/\s+/u).length < 4))) return true;
    return LIMITS.test(part) && no.test(part) && (own || NOW.test(part) || guarded.test(part));
  };
  /** Ob ein Teil auf die Person oder einen anderen Menschen wartet; `next` ist der Teil danach („warte, bis die Tests durch sind“). */
  function waits(part, next = "") {
    if (/(?<!\p{L})warte?(?!\p{L})/iu.test(part) && !no.test(part.replace(/warte?/iu, " ")) && !fulfillable(part.replace(/^.*?warte?(?:\s+auf)?(?!\p{L})/iu, " ")) ) return true;
    if (/(?<!\p{L})warte?\W*$/iu.test(part)) return !(UNTIL.test(next) && fulfillable(next));
    if (ASKS_SOMEONE.test(part) && !no.test(part)) return true;
    return CONDITION.test(part) && !UNTIL.test(part) && !fulfillable(part);
  }

  /** Was ein Teil neben dem Auftrag oder dem Ja heißt, der selbst eine Handlung nennt: true, wenn er diese hier lässt, wie sie ist („aber merge noch nicht“); null, wenn er keine nennt. */
  function alongside(action, part) {
    if (!actions.test(part)) return null;
    if (!denied(action.kind).test(part)) return !INSTEAD.test(part);
    return judged(action, part, false).every((word) => word === "yes") && !strange(action, part).length;
  }

  /** „aber fass die Datenbank nicht an“, „aber schnell“: Diese Einschränkung lässt die Handlung, wie sie ist. */
  function harmless(action, part) {
    const rest = part.replace(/^\W*(?:(?:und|aber|jedoch|allerdings|doch|bitte)(?:\s+|$))+/iu, "");
    const named = alongside(action, rest);
    if (named !== null) return named;
    if (!rest.trim() || (action.kind === "delete" && /^nicht\s+(?:den|die|das)\s/iu.test(rest))) return true; // „aber nicht den Zweig neu“: Was bleiben soll, prüft „names“
    if (/^nur\s.*nicht\W*$/iu.test(rest) || (/^ohne(?!\p{L})/iu.test(rest) && !no.test(rest) && !ME.test(rest))) return true;
    if (INSTEAD.test(rest) && (!/^\W*nur(?!\p{L})/iu.test(rest) || rest.search(NUMBERED) >= 0)) return false; // „aber nur PR 4“
    return (STARTS_ORDER.test(rest) && (no.test(rest) || /in\s+ruhe|(?<!\p{L})(?:dalli|schnell|sauber|ordentlich|richtig)\W*$|(?<!\p{L})(?:dann|danach)(?!\p{L})/iu.test(rest))) || (!strange(action, rest).length && !elsewhere(action, rest));
  }

  /** Ob im Satz des Auftrags davor oder danach etwas steht, das ihn aufhält: jemanden fragen, der Person etwas zeigen, auf einen Menschen warten. */
  function held(action, sentence, part, previous) {
    const at = sentence.indexOf(part);
    if (at < 0) return false;
    const before = all([/^\W*(?:und\s+)?(?:dann|danach|anschließend)(?!\p{L})/iu.test(sentence) ? previous : "", sentence.slice(0, at)]);
    const after = all([sentence.slice(at + part.length)]);
    const mine = (one) => ME.test(one.replace(PHRASES, " ")) && !(MY_REASON.test(one) && !FIRST.test(one)) && (/(?<!\p{L})(?:ich|mich)(?!\p{L})/iu.test(one.replace(PHRASES, " ")) || SHOWS.test(one));
    return before.some((one, i) => waits(one, before[i + 1] ?? part) || SHOWS.test(one) || mine(one) || (MUST_FIRST.test(one) && !OURS.test(one) && (FIRST.test(one) || /^\W*(?:und\s+)?dann(?!\p{L})/iu.test(part)))
        || (/^\W*(?:erst|zuerst|vorher)\s/iu.test(one) && !actions.test(one) && !/(?:en|ern|eln)\W*$/iu.test(one) && !STARTS_ORDER.test(one.replace(/^\W*(?:erst|zuerst|vorher)\s/iu, ""))))
      || after.some((one) => waits(one) || (SHOWS.test(one) && FIRST.test(one)) || /^\W*oder(?!\p{L})/iu.test(one) || (LIMITS.test(one) && !harmless(action, one)));
  }

  /** Was die Person selbst verlangt: { word: „yes“ | „no“ | null, how } */
  function ordered(action, text) {
    const pattern = about(action);
    // Wer einen Text zitiert („Schreib „Push auf main“ auf den Knopf“), gibt ihn nicht in Auftrag.
    const list = sentences(text.replace(QUOTE, (quote, at) => (pattern.test(quote) && /\p{L}/u.test(lineAround(text, at).replace(quote, "")) ? " " : quote)));
    let how = null; let at = -1; let other = false;
    for (const [index, sentence] of list.entries()) {
      if (isQuestion(sentence) && !/(?<!\p{L})(?:kannst|könntest|würdest) du(?!\p{L})[^?]*(?<!\p{L})bitte(?!\p{L})/iu.test(sentence)) continue;
      if (leftOut(action.kind, sentence)) return { word: "no" };
      for (const { part, whole } of partsNaming(sentence, pattern)) {
        for (const word of judged(action, part, false)) {
          if (word === "no") return { word: "no" };
          other ||= word === "other";
          if (word !== "yes" || NONSENSE.test(sentence) || (dangles(part, whole, pattern) && (REPORTS.test(whole) || ASKS.test(whole) || elsewhere(action, whole)))) continue;
          if (action.kind !== "delete" && strange(action, part).length) continue;
          const number = matches(action, part, sentence, text);
          if (number === "no") return { word: "no" };
          if (number === "other") { how ??= "other"; continue; }
          if (held(action, sentence, part, list[index - 1] ?? "") || list.slice(index + 1).some((one) => LIMITS.test(one) && all([one]).some((step) => waits(step)))) return { word: "no" };
          const named = number ?? names(action, sentence, part);
          how = named && named !== "other" ? named : how && how !== "other" ? how : named ?? "unnamed";
          at = index;
        }
      }
    }
    // Tut es jemand anderes, gilt auch ein früheres Ja nicht mehr.
    if (at < 0) return how ? { word: "yes", how } : { word: other ? "no" : null };
    const rest = all([list[at].slice(list[at].search(pattern)), ...list.slice(at + 1)]).slice(1);
    return rest.some(withdraws(action.kind)) ? { word: "no" } : { word: "yes", how };
  }

  /** Ob ein Teil der Antwort nur den geschützten Zweig nennt: „MAIN“, „ja, auf main“. */
  const aims = ({ kind }, part) => ON_GUARDED.has(kind) && (/(?<!\p{L})github(?!\p{L})/iu.test(part) || guarded.test(part)) && beside(part.replace(yes, " ").replace(guarded, " ").replace(/(?<!\p{L})(?:auf|nach|den|lieber|github)(?!\p{L})/giu, " ").replace(kind === "push" ? /(?<!\p{L})nur(?!\p{L})/iu : "", " "));
  /** Ob ein Teil der Antwort ein Ja ist und nichts Unbekanntes sagt. */
  function accepts(action, part) {
    const named = about(action).test(part);
    const said = part.replace(AGREES, " ja ");
    if (aims(action, said)) return true;
    yes.lastIndex = 0;
    if (!yes.test(said)) return false;
    const rest = said.replace(yes, " ");
    const states = [rest, part.replace(new RegExp(yes.source, "iu"), " ")].some((one) => STATES.test(one)); // „ja, sieht gut aus“: das „gut“ ist kein zweites Ja
    if (states || no.test(said)) return states;
    return beside(rest) || (named && !elsewhere(action, part) && !strange(action, rest).length)
      || (/(?<!\p{L})mach/iu.test(part) && !INSTEAD.test(part) && part.search(NUMBERED) < 0 && !actions.test(part) && !elsewhere(action, part) && !strange(action, rest).length);
  }
  /** Ob ein Teil neben dem Ja nichts aufhält: eine Bedingung für Claude, eine harmlose Aussage, ein neuer Auftrag. */
  function goesOn(action, part, next) {
    if (beside(part) || STATES.test(part) || (action.kind === "delete" && NOT_NEEDED.test(part))) return true;
    if (waits(part, next)) return false;
    if (/^\W*warte\W*$/iu.test(part)) return true; // der Teil danach sagt, worauf: „bis die Tests durch sind“
    if (withdraws(action.kind)(part)) return false;
    if (LIMITS.test(part)) return harmless(action, part);
    const named = alongside(action, part);
    if (named !== null) return named;
    if (/^\W*(?:bis|damit|weil|denn)(?!\p{L})/iu.test(part) || CONDITION.test(part)) return true;
    if (INSTEAD.test(part) || FIRST.test(part) || later.test(part) || HE_DOES.test(part) || ((SHOWS.test(part) || OTHER_WAY.test(part.replace(NUMBERED, " "))) && !AFTERWARDS.test(part))) return false;
    // „ja, danach die Roadmap“ ist der nächste Auftrag; „ja, schließ sie“ meint dagegen etwas anderes als die Frage.
    return NEXT.test(part) ? STARTS_ORDER.test(part) || /(?:en|ern|eln)\W*$|(?<!\p{L})(?:danach|dann|anschließend)\s+(?:die|den|das|mit|weiter|karte)(?!\p{L})/iu.test(part) : STARTS_ORDER.test(part) && !SAME_THING.test(part);
  }
  /** Ob die Antwort auf Claudes Frage zustimmt. Der ganze Satz mit dem Ja muss verstanden sein, danach zählt nur, was es zurücknimmt; alles andere ist kein Ja. */
  function agreed(action, text) {
    const list = sentences(text);
    if (!list.length || isQuestion(list[0])) return "no";
    const here = all([numbered(action, list[0]) === "each" ? list[0].replace(NUMBERS[action.kind], " ") : list[0]]);
    const at = here.findIndex((part) => accepts(action, part));
    if (at < 0 || !here.every((part, i) => accepts(action, part) || (i < at ? beside(part) : goesOn(action, part, here.slice(i + 1).join(" ").replace(/^\W*aber\s/iu, ""))))) return "no";
    const rest = list.slice(1);
    return rest.some((one) => LIMITS.test(one) && all([one]).some((step) => waits(step))) || all(rest).some(withdraws(action.kind)) ? "no" : "yes";
  }

  /** Das Wort einer Äußerung (approval.mjs, ownerEvents) zu einer Handlung: { word, how }; `word` ist null, wenn sie nichts dazu sagt, `both` steht bei push und merge. */
  function verdict({ replies }, action) {
    const found = replies.map((reply) => {
      const [before, text] = [reply.before, reply.text].map((given) => MEANS.reduce((now, [said, meant]) => now.replace(said, meant), spelled(given).replace(/[^\S\n]+/gu, " "))) // lange Lücken machen die Muster langsam
        .map((given) => (ON_GUARDED.has(action.kind) ? simple(given) : given));
      const direct = ordered(action, text);
      if (direct.how === "other") return { word: null };
      if (direct.word && direct.how !== "unnamed") return direct;
      const how = asksFor(action, before) ?? (all(sentences(text).slice(0, 1)).some((part) => guarded.test(part) && aims(action, part)) ? asksFor(action, sentences(before).map(chosen).join("\n")) : null);
      if (how) return { word: direct.word ?? agreed(action, text), how };
      const stop = direct.word ? null : halt(text);
      const asked = sentences(before).filter(isQuestion);
      return { word: stop === "hard" || (stop && (!asked.length || asked.some((sentence) => about(action).test(sentence)))) ? "no" : null };
    });
    return found.find(({ word }) => word === "no") ?? found.find(({ word }) => word) ?? { word: null };
  }
  /** Ob das Wort das Hochladen und das Zusammenführen ausdrücklich nennt („push und merge“); „lade es auf main hoch“ kann beides meinen, gilt aber nur für eins. */
  const both = (event, action) => [["push", "hochladen"], ["merge", "zusammenfuehren"]].every(([kind, name]) => verdict(event, { ...action, kind, only: name }).word === "yes");
  return (event, action) => { const said = verdict(event, action); return said.word === "yes" && ON_GUARDED.has(action.kind) ? { ...said, both: both(event, action) } : said; };
}

// Beim Löschen: ein Ort und ein eigenes Objekt mit Artikel („die alten Sachen“, „alles“).
const PLACES = /(?<!\p{L})(?:auf|bei|von|vom|im|in|ins|aus|am|an|zu|zum|zur)\s+(?:(?:den|dem|die|das|der|mein\p{L}*|dein\p{L}*)\s+)?(?!und(?!\p{L}))[^\s,;!?]+/giu;
const OWN_OBJECT = /(?<!\p{L})(?:alles|(?:den|die|das|alle)\s+(?:alt|leer|kaputt|doppelt|fertig|erledigt|gemergt|unnötig)\p{L}*)(?!\p{L})/iu;
const HAS_OBJECT = /(?<!\p{L})(?:den|die|das|alle|eine?n?|mein\p{L}*|dein\p{L}*)\s+(?!(?:ich|du|wir|kann|kannst|soll|sollst|muss|darf|brauch\p{L}*|ist|nicht|jetzt|bitte|mal|doch|einfach|auch|noch|und|dann)(?!\p{L}))\p{L}/iu;
// „Lösch alle Zweige außer alt“, „…, nur alt nicht“: Das soll bleiben.
const SPARED = new RegExp(`(?<=(?<!\\p{L})(?:${EXCEPT}|(?:nur|aber|bloß|doch)\\s+nicht\\s+)(?:(?:den|dem|die|das|der)\\s+)?)(?!(?:den|dem|die|das|der)\\s).*`
  + "|,\\s*(?:(?:nur|aber|bloß|doch)\\s+(?:\\S+\\s+){1,4}|(?:\\S+\\s+){1,3}aber\\s+)nicht\\W*$", "iu");
// Ort statt Sache („im Repo“), und ein Name gleich hinter der Sache.
const IS_PLACE = /(?<!\p{L})(?:im|ins|vom|am|beim|zum|zur|dem|des|(?:in|aus|von|auf|an|bei|mit|für|zu|unter|neben|über|nach|vor)(?:\s+(?:den|die|das|der|dem|einem|einer|dein\p{L}*|mein\p{L}*|unser\p{L}*))?)\s+(?:\p{L}+e[nmrs]?\s+)?$/iu;
const OTHER_NAME = /^\s+(?:nummer\s+|nr\.?\s+|namens\s+)?["„'#]?(?!(?:auf|bei|von|vom|im|in|aus|der|die|das|dem|den|mit|bitte|jetzt|wieder|komplett|ganz|einfach|auch|noch|und|oder|sofort|endlich|weg|raus|kann|können|muss|müssen|soll|darf|dort|da|online|lösch\p{L}*|entfern\p{L}*|gelöscht|überschreib\p{L}*|auch|direkt|gleich|mal|doch|hier)(?![\p{L}\p{N}_/-]))[\p{L}\p{N}_#]/iu;
