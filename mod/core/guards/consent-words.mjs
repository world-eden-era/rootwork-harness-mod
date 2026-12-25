// Die Wörter, an denen die Freigabe-Sperre einen Satz der Person versteht; wie sie zusammenwirken, steht in consent.mjs. WORDS sagt, worum es geht. KNOWN sagt, was in einem Auftrag stehen
// darf: Jedes andere Wort in diesem Satzteil heißt „nicht verstanden“ und damit kein Ja. Fehlt hier ein gewöhnliches Wort, fragt Claude einmal zu viel; steht hier ein Wort zu viel, geht
// etwas ungewollt hinaus. Einträge sind ganze Wörter oder Muster, klein geschrieben und durch Leerzeichen getrennt.

export const GAP = "\\s(?:(?:[^.!?\\n]|[.!?](?=\\S)){0,80}?\\s)?"; // was zwischen den Teilen eines getrennten Verbs steht
export const MIGRATION = "(?:(?:(?:db|datenbank)[\\s-])?\\p{L}*migration(?:en)?|sql)(?!\\p{L})";
export const DATABASE = "(?:\\p{L}*datenbank(?:en)?|db|supabase)(?!\\p{L})";
export const EXCEPT = "(?:außer|ausser|ausgenommen|bis\\s+auf|abgesehen\\s+vo[nm]|mit\\s+ausnahme\\s+vo[nm]|weder)\\s+"; // „alles außer …“
export const WORKED = "(?:commit|sicher|speicher|bau|test|prüf|fix|fertig)\\p{L}*\\s(?:(?:machen|das|es|alles)\\s)*(?:(?:und|dann|direkt|gleich)\\s)+"; // „committen und (dann) auf main“
const PULL = "(?:pull[\\s-]?requests?|prs?|mrs?)";
const FILLER = "(?:(?:die|das|den|unsere|meine|diese|jetzt|bitte|mal|doch|endlich|einfach|sofort)\\s)*";

export const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
export const words = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "iu");

export const LATER = ["morgen", "übermorgen", "nachher", "später", "heute abend", "heut abend", "demnächst", "irgendwann", "(?:am|ab|bis) (?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende)",
  "nächste\\p{L}* (?:woche|monat)"];

/** Wortanfänge (auch als Muster), an denen die Sperre erkennt, worum es geht; einstellbar unter freigabe.woerter. */
export const WORDS = {
  hochladen: ["push", "pusch", "gepusht", "hoch\\s?lad", "hoch\\s?läd", "hochzulad", "hoch\\s?geladen", `(?:lad|läd|schieb|schick)\\p{L}*${GAP}hoch(?!\\p{L})`, "hoch(?:zu)?(?:schieb|schick)", `(?:lad|läd|sicher)\\p{L}*${GAP}auf\\sgithub(?!\\p{L})`, "upload"],
  zusammenfuehren: ["merg", "gemerg", "zusammenführ", "zusammenzuführ", "zusammengeführ", `führ\\p{L}*${GAP}zusammen(?!\\p{L})`, `${PULL}${GAP}(?:kann|darf|soll)\\s(?:jetzt\\s)?rein(?!\\p{L})`,
    `${PULL}(?:\\s*#?\\d+)?(?:\\s(?:bitte|jetzt|mal))*\\srein(?:nehm|hol|zieh)?(?:en)?(?!\\p{L})`, `(?:nimm|hol|zieh)\\p{L}*\\s(?:(?:den|die|jetzt|bitte|mal)\\s)*${PULL}(?:\\s*#?\\d+)?\\s(?:(?:jetzt|bitte)\\s)*rein(?!\\p{L})`, `rein\\smit\\sde[mn]\\s${PULL}`],
  veroeffentlichen: ["releases?\\s(?:v?\\d[\\d.]*\\s)?(?:anleg|erstell|mach)", "releas", "veröffentlich", "ausliefer", "ausgeliefert", "auszuliefern", `liefer\\p{L}*${GAP}aus(?!\\p{L})`],
  live: ["deploy", "publish", "freischalt", `(?:stell|schalt|setz|nimm|nehm|bring|mach|schieb)\\p{L}*${GAP}(?:live|online)(?!\\p{L})`, `geh\\p{L}*${GAP}live(?!\\p{L})`, `schalt\\p{L}*${GAP}frei(?!\\p{L})`,
    "(?:live|online)\\s(?:gestellt|geschaltet|stell|schalt|setz|nehm|bring|geh|mach|schieb)", `(?:kann|soll|darf)(?!\\s(?:ich|wir|man)\\s)${GAP}(?:live|online)(?![\\p{L}-])`, "live(?=(?:\\s(?:damit|jetzt|bitte|noch|nicht|erst|später|morgen))*\\W*$)", "raus\\smit\\sder\\s(?:\\p{L}*seite|app)(?!\\p{L})"],
  datenbank: ["einspiel", "einzuspiel", "eingespielt", "migrier", `spiel\\p{L}*${GAP}ein(?!\\p{L})`, `(?:spiel|wend|führ|start|lass|push)\\p{L}*${GAP}${MIGRATION}`, `mach\\p{L}*\\s${FILLER}${MIGRATION}`,
    `${MIGRATION}${GAP}(?:einspiel|einzuspiel|anwend|anzuwend|ausführ|auszuführ|durchführ|laufen|starten)`, `(?:änder|aktualisier|leer|bereinig|lösch|setz)\\p{L}*\\s${FILLER}${DATABASE}`,
    `(?:änder|leg|trag|schreib|füg|lösch|setz)\\p{L}*${GAP}(?:in|aus)\\s(?:(?:die|der)\\s)?${DATABASE}`, `änderung(?:en)?\\s(?:an|in)\\sder\\s${DATABASE}`, `${DATABASE}${GAP}(?:änder|geändert|aktualisier|leeren|bereinig|lösch|anpass|schreib)`],
  loeschen: ["lösch", "loesch", "gelösch", "geloesch", "entfern", "delete", "weg\\sdamit", "weg\\smit", "(?:kann|muss|soll)\\s(?:(?:jetzt|dann|auch|endlich|doch|bitte)\\s)*weg(?!\\p{L})", "weg(?:werf|schmei|mach)",
    `(?:mach|hau|nimm|schmeiß)\\p{L}*${GAP}weg(?!\\p{L})`, `nimm${GAP}raus(?!\\p{L})`],
  ueberschreiben: ["force", "erzwing", "erzwung", "überschreib", "ueberschreib"],
  kaufen: ["kauf", "gekauft", "bestell", "buch(?:e|en|ung)?(?!\\p{L})", "gebucht", "bezahl", `hol\\p{L}*(?=${GAP}domain)`, `(?:lad|füll)\\p{L}*${GAP}(?:guthaben|credits?)${GAP}auf(?!\\p{L})`],
  ja: ["ja+", "j", "jo+a?h?", "jau", "jou", "jup+", "jep+", "jap", "jaja", "jawohl", "jawoll", "yes", "yep", "yeah", "yo", "ok", "okay", "oki", "okey", "okidoki", "genau", "klar", "klaro", "logo", "gerne?", "natürlich", "selbstverständlich", "sicher", "sure",
    "passt", "einverstanden", "go", "meinetwegen", "genehmigt", "freigegeben", "bestätigt", "gut", "machs?", "los", "weiter", "bitte", "unbedingt", "👍\\p{M}*"],
  nein: ["nicht", "nichts", "nie", "niemals", "niemand", "vergiss", "vergessen", "weglassen", "überspring\\p{L}*", "lass\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:weg|sein|bleiben|aus(?=\\W*$))", ...LATER,
    "kein\\p{L}*", "nein", "nee", "nö", "stopp", "stop", "warte", "abbrechen", "erst (?:auf|nach) (?:mein|dein)\\p{L}*", "erst wenn ich", "bevor (?:du|ich)",
    "verboten", "verbiete\\p{L}*", "tabu", "unterlass\\p{L}*", "untersteh\\p{L}*", "wehe", "finger weg", "sparen"],
};
// Welche Wörter eine Handlung nennen. Wer veröffentlichen sagt, meint das Hochladen mit; umgekehrt nicht. Eine Datenbank ändert nur, wer sie oder die Migration nennt.
export const KINDS = {
  push: ["hochladen", "veroeffentlichen"], branch: ["hochladen", "veroeffentlichen"], merge: ["zusammenfuehren", "hochladen", "veroeffentlichen"], release: ["veroeffentlichen"],
  live: ["live", "veroeffentlichen"], database: ["datenbank"], delete: ["loeschen"], overwrite: ["ueberschreiben"], buy: ["kaufen"],
};

// ---------- Was in einem Auftrag stehen darf ----------

const list = (text) => text.trim().split(/\s+/u);
const verbs = (text) => list(text).map((stem) => `${stem}(?:e|en|n|st|t|et|est|s)?`);
/** Ein Muster, das ein Wort nur ganz trifft. */
export const only = (...lists) => new RegExp(`^(?:${lists.flat().join("|")})$`, "iu");

const ARTICLES = list("das den die der dem ein eine einen es ihn sie alles alle beide beides dies diese[nrms]? unser\\p{L}{0,2} dein\\p{L}{0,2}");
const ADDRESS = list("d[ie][gk]{1,2}(?:a|ah|er|i) bruder brudi bro junge alter ey mann? claude verdammt\\p{L}* scheiß\\p{L}* scheiss\\p{L}* kack\\p{L}* fuck\\p{L}* wtf omg lol herrgott mist zeug kram ding dings?");
const FILL = list(`jetzt jz jtz jetz nun bitte bidde pls plz mal ma doch einfach endlich sofort gleich direkt ruhig auch noch nochmal nochma schon dann danach also so nur wieder schnell heute hier da damit
  komplett ganz ganze[nrs]? gesamt\\p{L}* eben kurz zackig dalli erstmal einmal fix flott asap gerne? wirklich natürlich klar eh sowieso trotzdem sogar und danke draus daraus`);
const DOING = [...verbs("mach tu versuch probier wiederhol erledig start"), ...list("du kann(?:st|ste)? könn(?:t|en|test|te) würdest darf(?:st)? dürf(?:t|en) soll(?:st|en|te|test)? muss(?:t)? müss(?:t|en) werden wird los leg ab durch fertig gib frei freigegeben freigabe erlaubt genehmigt erteilt")];
const HOME = list("auf in nach github origin remote server netz internet web produktion prod production online repo repository hauptzweig");
const WORK = list(`stand stände änderung(?:en)? aenderung(?:en)? anpassung(?:en)? korrektur(?:en)? commits? code quellcode arbeit projekt sachen? ergebnis(?:se)? rest (?:bug|hot)?fix(?:es)? features? verbesserung(?:en)? fortschritt
  neu(?:e|en|es|er|este|esten|ste|sten) aktuell(?:e|en|er|es|ste|sten)? letzte[nrs]? fertige[nrs]? geänderte[nrs]? gebaute[nrs]?`);
const UPLOAD = [...verbs("push pusch puschs? lad läd hochlad hochläd schieb hochschieb schick hochschick bring pack zieh sicher commit committ"), ...list("gepus(?:c)?ht laden hochgeladen hochzuladen hoch rauf updates? uploads? uploaden zweig branch")];
const PUBLISH = [...verbs("veröffentlich release releas liefer bring hau"), ...list("released releasen releases? raus aus ausliefern? ausgeliefert ausgerollt")];

/** Was ein Satzteil mit der Handlung nennen darf, je Art; `immer` gilt für alle außer dem Löschen. */
export const KNOWN = {
  immer: [...ARTICLES, ...ADDRESS, ...FILL, ...DOING, ...HOME, "\\W+"],
  push: [...WORK, ...UPLOAD, ...PUBLISH],
  branch: [...WORK, ...UPLOAD, ...PUBLISH, ...list("karten?zweige? zweige karte")],
  merge: [...WORK, ...UPLOAD, ...PUBLISH, ...verbs("merg führ zusammenführ hol nehm reinhol reinnehm reinzieh"), ...list("nimm gemergt gemerged merged zusammen zusammengeführt zusammenzuführen rein pull mit requests? pull-?requests? prs? mrs? zweige branches offene[nr]?")],
  release: [...WORK, ...PUBLISH, ...verbs("push lad hochlad erstell anleg"), ...list("hoch version(?:en)? versionsstand als tags? nächste[nrs]? paket plugin")],
  live: [...WORK, ...PUBLISH, ...verbs("deploy publish stell schalt setz geh nehm bring schieb freischalt"), ...list(`nimm live online frei gestellt geschaltet freigeschaltet gesetzt gebracht gegangen deployment
    seiten? websites? webseiten? homepage apps? apis? frontend backend funktion(?:en)? roadmap portal version github-stand vercel`)],
  database: [...WORK, ...verbs("spiel einspiel migrier wend anwend führ ausführ durchführ start lass änder aktualisier leer bereinig lösch setz leg anleg trag schreib füg push anpass"), ...list(`eingespielt einzuspielen geändert
    angelegt ein an aus laufen (?:db-?|datenbank-?)?migrations?(?:en)? sqls? skript datenbank(?:en)? db supabase tabellen? spalten? schema`)],
  overwrite: [...WORK, ...UPLOAD, ...verbs("überschreib erzwing"), ...list("force force-push(?:e|en)? forcen erzwungen gewalt notfalls mit historie verlauf")],
  buy: [...verbs("kauf bestell buch bezahl hol lad füll"), ...list("gekauft bestellt gebucht bezahlt auf für um domains? credits? guthaben dollars? euros? usd eur [$€]?\\d+[$€]?")],
  // Beim Löschen die engste Liste: Sie nennt nur das Löschen selbst; die Sache kommt aus dem Aufruf (github-delete.mjs).
  delete: [...ARTICLES, ...ADDRESS, ...verbs("lösch loesch entfern wegwerf wegmach mach hau schmeiß"), ...list(`gelöscht entfernt weg raus damit nimm pausier(?:e|en|t)? soll ich wir zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn kann(?:st)? können muss(?:t)? müssen soll(?:st|en)? darf(?:st)? werden du ihr und dann danach
    jetzt bitte mal doch einfach endlich sofort gleich direkt ruhig auch noch nun also nur hier komplett ganz ganze[nrs]? wirklich dauerhaft endgültig unwiderruflich
    alte[nrs]? leere[nrs]? kaputte[nrs]? doppelte[nrs]? fertige[nrs]? erledigte[nrs]? gemergte[nrs]? unnötige[nrs]? auf aus von vom im in am github remote origin`)],
};

// Eine Sache mit ihrer Nummer: „Karte 5“, „PR 3 und 4“, „Version 1.2.3“. Welche Nummer es sein darf, vergleicht consent.mjs.
export const NUMBERED = /(?<![\p{L}\p{N}])(?:(?:karten?|issues?|tickets?|aufgaben?|punkte?|schritte?|teile?|phasen?|stufen?|pull[\s-]?requests?|prs?|mrs?|version(?:en)?|releases?|tags?|nummer|nr\.?|v)\s*(?:nummer\s*|nr\.?\s*)?#?v?\d[\d.]*|#\d+|v?\d+(?:\.\d+)+|\d+er)(?:\s*(?:,|und|&|\+|bis)\s*(?:(?:karte|pull[\s-]?request|pr|version|den)\s*)?#?v?\d[\d.]*(?:er)?)*(?![\p{L}\p{N}])/giu;

const phrase = (...sources) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${sources.join("|")})(?![\\p{L}\\p{N}])`, "giu");
// Andere Worte für dasselbe: „führ den Push aus“, „erst mal“, „mach nen Release“, „und nichts anderes“, „worauf wartest du?“. Danach gelten sie wie die gewöhnlichen.
export const MEANS = [
  [/(?<!\p{L})git (?=(?:push|merge)(?!\p{L}))/giu, ""],
  [/(?<!\p{L})na\s+ja(?!\p{L})/giu, "naja"],
  [/(?<!\p{L})führe? ((?:(?:den|das) )?(?:push|merge|release|deployment|upload)) (?:aus|durch)(?!\p{L})/giu, "mach $1"],
  [/(?<!\p{L})erst mal(?!\p{L})/giu, "erstmal"],
  [/(?<=(?<!\p{L})(?:mach|bau|gib|start|erstell|bring|hau)\p{L}*\s(?:(?:mal|jetzt|doch|bitte|mir|einfach|endlich)\s)*)'?n(?:e[nm]?)?(?=\s)/giu, "ein"],
  [/(?:,\s*(?:und\s+)?|\s+und\s+)(?:sonst\s+nichts|nichts\s+(?:anderes|sonst))(?=(?:\s+bitte)?\W*$)/gimu, " nur"],
  [/(?<=^\W*(?:(?:ja|na|und|also)\W+)*)(?:(?:warum|wieso)\s+(?:denn\s+|auch\s+)?nicht|worauf\s+wartest\s+du(?:\s+(?:denn|noch))*)\s*(?:\?+|$)/iu, "ja "],
];
const OK = "(?:ok|okay|ja|go|freigabe|segen|erlaubnis|zustimmung|einverständnis)";
/** Wendungen, die als Ganzes nichts Fremdes in den Auftrag bringen. */
export const PHRASES = phrase(
  "(?:ich\\s+)?(?:hab|habe|hatte)\\s+(?:ich\\s+)?(?:(?:dir|es|das|doch|schon|ja|gerade|eben|bereits|längst|\\d+\\s?mal|tausend\\s?mal|hundert\\s?mal|mehrmals|zig\\s?mal)\\s+)*gesagt", "das\\s+hatte\\s+ich\\s+(?:doch\\s+)?(?:schon\\s+)?gesagt",
  "ich\\s+(?:sage?|wiederhole?)\\s+(?:(?:es|dir|das|dirs|jetzt|noch)\\s+)*(?:nochmal|einmal|zum\\s+letzten\\s+mal)?", "ich\\s+(?:will|möchte|erwarte|wünsche\\s+mir),?\\s+(?:(?:jetzt|endlich|einfach)\\s+)*dass?(?:\\s+du)?",
  "ich\\s+(?:will|möchte)\\s+(?=(?:das|es|alles|die|den)(?!\\p{L}).*(?<!\\p{L})haben\\W*$)", "haben(?=\\W*$)", "dass?\\s+du", "ich\\s+(?:erlaube?|genehmige?)(?:\\s+dir)?", "ich\\s+(?:gebe?|erteile?)(?:\\s+(?:dir|euch|hiermit|jetzt|dazu))*(?=\\s+(?:die|den|das|mein\\p{L}*|grünes)\\s)", "sorge?\\s+(?:bitte\\s+)?dafür,?\\s+dass?",
  "(?:wir|ihr)\\s+(?:können|könnt|dürfen|dürft)", "ich\\s+(?:brauche?|hätte|will|möchte)(?=\\s+(?:gerne?\\s+)?(?:das|es|alles)\\s+(?:[^.!?\\n]+\\s+)?auf\\s)", "(?<=auf\\s+\\S+\\s+)(?:landet|ist|kommt)(?=\\W*$)", "(?<=\\p{L}\\s+)halt(?=\\W*$)", "zu(?=\\s+(?:github|origin|remote))",
  "nach\\s+(?:den|dem|der)\\s+(?:tests?|testlauf|prüfung|review|builds?)",
  `du\\s+hast\\s+(?:hiermit\\s+|doch\\s+)?mein\\p{L}*\\s+${OK}(?:\\s+(?:zum?|fürs?|für\\s+(?:den|das|die)))?`, `mein\\p{L}*\\s+${OK}\\s+(?:zum?|fürs?|für\\s+(?:den|das|die))`, "hast\\s+du(?=\\W*$)", `(?:grünes\\s+licht|${OK})\\s+(?:zum|fürs?|für\\s+(?:den|das|die))`,
  "(?:ist|wäre)\\s+(?:(?:für|von)\\s+mir\\s+aus\\s+|jetzt\\s+|absolut\\s+|völlig\\s+)?(?:ok|okay|in\\s+ordnung|erlaubt|genehmigt|freigegeben)", "(?:ist|is)\\s+mir\\s+(?:egal|wurscht|wumpe)", "egal", "von\\s+mir\\s+aus",
  "sieht\\s+(?:(?:alles|doch|echt|sehr|richtig)\\s+)*(?:gut|super|top|perfekt|sauber|klasse)\\s+aus", "passt(?:\\s+(?:so|alles|schon))?", "zum\\s+(?:testen|test|ausprobieren)", "testweise", "bei\\s+grün(?:en\\s+tests)?", "auf\\s+jeden\\s+fall",
  "lasst?\\s+uns", "mit\\s+(?:allem|force|gewalt)", "(?:los|weiter|an|raus|rein|hoch|rauf|her)\\s+mit\\s+(?:dem|den|der)", "(?:so\\s+)?wie\\s+(?:besprochen|gesagt|vereinbart|abgemacht|immer|geplant|vorgeschlagen|es\\s+ist)", "alles\\s+ist\\s+besser\\s+als\\s+\\p{L}+", "was\\s+(?:(?:schon|jetzt|hier|bisher|so)\\s+)*(?:da|fertig|neu|offen|bereit|drin)\\s+(?:ist|is)", "was\\s+du\\s+(?:gemacht|gebaut|geändert)\\s+hast",
  "(?:außer|ausser|ohne|bis\\s+auf)\\s+(?:(?:den|dem|der|die|das|meine\\p{L}*)\\s+)?[\\p{L}\\p{N}][\\p{L}\\p{N}._-]*", "\\(?empfohlen\\)?", "tabellen?\\s+(?!in(?!\\p{L}))[\\p{L}_][\\p{L}\\p{N}_]*(?=\\s+(?:in|aus)\\s)", "claude|der\\s+agent",
);

/** Woran gearbeitet wurde: „den Fix für die Anmeldung“, „die Änderungen an der Liste“; „an den Kunden“ und „in den Ordner“ sind dagegen ein Ziel. */
export const ABOUT_WORK = /(?<=(?<!\p{L})(?:(?:bug|hot)?fix|korrektur|änderung|anpassung|verbesserung|feature|funktion|update|commit|code)(?:e[ns]?|en|s)?\s+)(?:für|am|im|beim|(?:an|in|bei)\s+(?:der|dem))\s+(?:(?:die|den|das)\s+)?(?:neue\p{L}*\s+)?\p{L}[\p{L}-]*/giu;

// Was Claude selbst erfüllen kann: „wenn die Tests grün sind“, „sobald Karte 5 fertig ist“.
export const FULFILLABLE = only(ARTICLES, FILL, list(`du ist sind bist hast hat haben wird werden sein tests? testlauf testläufe build builds? bau ci lint typecheck prüf(?:ung|ungen|lauf|er) review reviews? reviewer checks? pipeline gates? workflow lauf läufe agent(?:en)?
  arbeit sachen? änderung(?:en)? code stand commit migration bugs? fehler probleme? konflikte? grün(?:e|en)? durch durchgelaufen fertig ok okay gut sauber fehlerfrei bestanden erledigt abgeschlossen gebaut geprüft getestet gelöst behoben gefixt sicher
  zugestimmt freigegeben läuft laufen lief passt passen klappt funktioniert geht gehen stimmt findet finden mehr nichts keine[nr]? soweit bereit zufrieden`));

// ---------- Antworten ----------

/** Wendungen, die allein ein Ja auf Claudes Frage sind. */
export const AGREES = phrase(
  "von\\s+mir\\s+aus", "auf\\s+jeden\\s+fall", "(?:warum|wieso)\\s+(?:denn\\s+|auch\\s+)?nicht", "(?:ich\\s+)?stimme?\\s+(?:(?:dem|dir)\\s+)?zu", "ich\\s+bestätige?(?:\\s+(?:das|es))?", "(?:das\\s+ist\\s+)?kein\\s+(?:problem|ding|thema|stress|einwand)", "(?:ich\\s+)?(?:hab|habe)?\\s*nichts\\s+dagegen",
  "(?:ja\\s+)?(?:das\\s+)?(?:hab|habe|hatte)\\s+ich\\s+(?:(?:dir|es|das|doch|schon|ja|gerade|eben|bereits)\\s+)*gesagt", "(?:darfst|kannst|sollst)\\s+du(?:\\s+(?:ruhig\\s+|gerne\\s+)?(?:machen|tun))?", "(?:mache?|tue?)\\s+(?:(?:das|es|ruhig|einfach|mal|doch|bitte|jetzt|schon|so|gerne)\\s*)+", "mach\\s+hin(?:ne)?", "(?:zack|dalli|hopp|go)(?:[\\s,]*(?:zack|dalli|hopp|go))+", "(?:freigabe|zustimmung)(?=\\W*$)", "(?:(?:das|es)\\s+)?wäre\\s+(?:gut|super|toll|klasse|perfekt|prima|spitze)", "leg\\s+los", "na\\s+(?:klar|los|gut|dann)",
  "(?:so\\s+)?machen\\s+wir(?:\\s+(?:das|es|so))*", "so\\s+machen\\s+wir\\s+das", "alles\\s+(?:klar|gut|bestens)", "(?:(?:das|es|für\\s+mich)\\s+)*(?:ist|geht|klingt|macht|hört\\s+sich)\\s+(?:(?:für\\s+mich|so|doch|sehr|absolut)\\s+)*(?:gut|ok|okay|klar|richtig|super|perfekt|sinn|in\\s+ordnung)(?:\\s+(?:so|an|für\\s+mich))?",
  "(?:(?:das|es|für\\s+mich)\\s+)*passt(?:\\s+(?:das|es|so|alles|für\\s+mich))*", "läuft(?=\\W*$)", "(?:los|auf)\\s+geht'?s", "let'?s\\s+go", "ship\\s+it", "(?:alles\\s+)?roger", "abfahrt", "du\\s+(?:darfst|kannst|sollst)(?:\\s+(?:das|es|ruhig|gerne))*(?:\\s+(?:machen|tun))?(?=\\W*$)",
  "kannst\\s+(?:loslegen|anfangen|weitermachen)", "weiter\\s?machen", "aber\\s+(?:sicher|klar|gerne?|natürlich|hallo|ja|sowas\\s+von)(?:\\s+(?:doch|ja))*", "(?:ich\\s+)?bitte\\s+darum", "auf\\s+alle\\s+fälle", "immer\\s+her\\s+damit", "(?:nimm\\s+|nehmen\\s+wir\\s+)?deine?\\s+empfehlung(?:\\s+(?:passt|ist\\s+gut))?", "(?:ja\\s+)?was\\s+(?:denn\\s+)?sonst(?=\\W*$)", `(?:du\\s+hast\\s+)?mein\\p{L}*\\s+${OK}(?:\\s+hast\\s+du)?`, "nein,?\\s+(?:quatsch|natürlich|klar)", "freigabe\\s+(?:ist\\s+)?erteilt",
  "ich\\s+bin\\s+(?:einverstanden|dafür)", "bin\\s+(?:einverstanden|dafür)", "immer\\s+doch", "sieh\\s+zu", "hau\\s+rein", "gib\\s+gas", "ab\\s+dafür", "ab\\s+die\\s+post", "feuer\\s+frei", "nur\\s+zu", "ran\\s+da", "go\\s+for\\s+it", "do\\s+it", "(?:weg|raus|rauf|rein|hoch|ab)\\s+damit",
);
/** Was neben einem Ja stehen darf, ohne selbst eins zu sein. */
export const BESIDE_YES = only(ARTICLES, ADDRESS, list(`jetzt jz bitte pls mal ma doch einfach endlich sofort direkt ruhig auch also so schnell damit komplett ganz wirklich natürlich klar eh sowieso dann danke super top perfekt prima bestens fein spitze sehr
  man absolut definitiv na und hin freigabe erteilt zustimmung alles weiter empfohlen empfehlung vorschlag 1a eben nochmal h+m+`));
/** Aussagen neben einem Ja, die nichts aufhalten: „Stefan hat zugestimmt“, „ich schau dann drüber“. */
const NAME = "(?:(?!(?:nicht|nie|noch|kein\\p{L}*|du|ich|niemand|keiner)\\s)\\p{L}+\\s+){1,3}";
export const STATES = new RegExp(`^\\W*(?:(?:und|denn|weil|also)\\s+)*(?:${[
  `${NAME}(?:hat|haben)\\s+(?:(?:dem|es|das|schon|auch|ja|dazu)\\s+)*(?:zugestimmt|freigegeben|abgesegnet|abgenommen|genehmigt|(?:ok|okay|ja)\\s+gesagt|gesagt\\s+(?:es|das)\\s+passt)`,
  `${NAME}(?:kann|will|soll|möchte)\\s+(?:es|das|sich\\s+das)\\s+(?:dann|danach|heute|später|morgen)\\s+(?:noch\\s+)?(?:testen|sehen|anschauen|ansehen|prüfen|ausprobieren|nutzen|haben)`,
  "ich\\s+(?:schaue?|gucke?|lese?|teste?|prüfe?|sehe?)\\s+(?:(?:es|das|mir|mirs|alles)\\s+)*(?:dann|danach|hinterher)(?:\\s+(?:morgen|später|nachher|heute|abend|früh|mal|drüber|drauf|an|rein|nach|durch))*", "ich\\s+(?:will|möchte|kann)\\s+(?:das|es|alles)\\s+(?:dann|danach|morgen)(?!\\p{L}).*(?:lesen|sehen|testen|anschauen|prüfen|können|müssen)",
  `(?!wir\\s)${NAME}(?:warte[nt]|braucht\\s+(?:es|das))(?:\\s+(?:schon|heute|darauf|drauf|jetzt|dringend))*`, "ich\\s+warte(?:\\s+(?:schon|die|ganze|zeit|seit|ewig|stunden|tagen|darauf|drauf))*", "(?:so\\s+)?wie\\s+(?:du\\s+(?:es\\s+|das\\s+)?(?:vorgeschlagen|gesagt|geplant|beschrieben)\\s+hast|du\\s+(?:es\\s+|das\\s+)?(?:meinst|willst|sagst)|immer|besprochen|gesagt|vereinbart|abgemacht|geplant|vorgeschlagen)",
  "de[rn]\\s+(?:alte|letzte|erste)n?\\s+\\p{L}+\\s+ist\\s+(?:gescheitert|fehlgeschlagen|abgebrochen|kaputt)", "(?:(?:das|es)\\s+)?(?:ist\\s+(?:dringend|wichtig|eilig)|eilt)",
  "(?:auch|inklusive|samt|mitsamt)\\s+(?:die|den|das|der|dem)\\s+\\p{L}+", "mit\\s+allem", "alle\\s+(?:commits|änderungen|sachen|dateien)", "anwenden|ausführen|durchführen",
  "(?:(?:das|es|alles)\\s+)?ist\\s+(?:(?:alles|schon|jetzt|soweit|ja|doch)\\s+)*(?:fertig|getestet|geprüft|freigegeben|erledigt|abgenommen|genehmigt|bereit|soweit)",
  "(?:ich\\s+)?(?:hab|habe)\\s+(?:(?:ich|es|das|alles|mir|mirs|schon|eben|gerade)\\s+)*(?:geprüft|getestet|gelesen|gesehen|angeschaut|angesehen|angeguckt|durchgelesen|abgenommen|kontrolliert)",
  "(?:(?:das|es|alles)\\s+)*(?:sieht\\s+(?:(?:alles|doch|echt|sehr|richtig)\\s+)*(?:gut|super|top|perfekt|sauber|klasse|prima)\\s+aus|gefällt\\s+mir(?:\\s+(?:gut|sehr|so))*)",
].join("|")})\\W*$`, "iu");
/** Damit beginnt ein neuer Auftrag: „und schreib danach …“. */
export const STARTS_ORDER = new RegExp(`^\\W*(?:(?:und|dann|danach|anschließend|bitte|gleich|auch|noch|jetzt|direkt|sofort)\\s+)*(?!tests(?!\\p{L}))(?:${[...verbs(`mach bau schreib fix änder lösch räum prüf test schau guck start beginn leg setz sag zeig schick trag update aktualisier kümmer sorg erstell merg push deploy stell bring spiel
  lad schließ schliess fang geh arbeit putz kopier verschieb ergänz korrigier reparier beheb informier meld notier dokumentier hak füg vergiss lass fass`), "nimm", "gib", "sieh", "weiter", "kannst\\s+du"].join("|")})(?!\\p{L})`, "iu");

// ---------- Was ein Satz sonst noch nennt ----------

// Redensarten mit „nicht“ oder „kein“ und Klagen, die nichts verbieten.
export const HARMLESS = new RegExp(`(?<!\\p{L})(?:(?:jetzt\\s+)?kein\\p{L}*\\s+(?:rück)?(?:frage|ausrede|diskussion|sorge)\\p{L}*(?:\\s+mehr)?|frag\\s+nicht(?:\\s+(?:so\\s+viel|lange?|mehr|immer|dauernd|erst))*`
  + `|(?:warum|wieso|was)\\s+fragst\\s+du(?:\\s+(?:mich|noch|immer|das|denn|dauernd|überhaupt|so\\s+viel))*|ohne\\s+(?:zu\\s+fragen|(?:weitere\\s+)?(?:rück)?fragen?)|nicht\\s+(?:(?:lange|immer|dauernd|so\\s+viel)\\s+)*(?:fragen|labern|reden)`
  + `|hör\\p{L}*\\s+(?:endlich\\s+)?auf\\s+(?:mich\\s+)?(?:dauernd\\s+)?zu\\s+(?:fragen|nerven|labern|reden|prüfen)|guten\\s+morgen|vergiss\\s+nicht`
  + `|(?:ist|is)\\s+mir\\s+(?:egal|wurscht|wumpe)|was\\s+denn\\s+sonst|(?:wieso|warum|weshalb)\\s+(?:hast|ist|wird|machst)\\s[^.!?\\n]{0,40}?(?:nicht|nie)\\s(?:[^.!?\\n]{0,20}?\\s)?(?:ge\\p{L}+t|\\p{L}+ge\\p{L}+(?:en|t)|live|online)(?=\\s+\\p{L}+\\s+(?:es|das|den|die|alles|jetzt)(?!\\p{L})))(?!\\p{L})`
  + "|\\((?:empfohlen|recommended)\\)|(?<=(?<!\\p{L})alles(?:\\s+(?!und|mir|uns)\\p{L}+){0,3}),?\\s+was\\s+(?:(?:schon|jetzt|hier|bisher|so)\\s+)*(?:da|fertig|neu|offen|bereit|drin)\\s+(?:ist|is)(?!\\p{L}),?|(?<=^|[.!,?]\\s*)bis\\s+(?:morgen|später|nachher|dann|gleich|bald)(?=\\W*$)", "gimu");
// So klingt eine Erlaubnis, und so ein Bericht: „der Push hat nicht geklappt“.
/** Beim Löschen: „die brauch ich nicht mehr“. */
export const NOT_NEEDED = /^\W*(?:die|den|das|sie|ihn|es)\s+brauch\p{L}*\s+(?:ich|wir|man|keiner|niemand)\s+(?:(?:eh|sowieso|ja|doch)\s+)*(?:nicht\s+)?mehr\W*$/iu;
export const MODAL = words("würdest|bitte|darfst|darf|dürfen|kannst|kann|können|könntest|sollst|soll|sollen|musst|muss|müssen|lass(?:t)? uns|wollen|möchtest|willst|magst");
export const ALLOWED = words("ja (?:zum|zur|fürs?)|freigegeben|freigeb\\p{L}*|freigabe|frei|erlaub\\p{L}*|genehmig\\p{L}*|grünes licht|ok|okay|in ordnung|einverstanden|recht|(?:kann|darf|soll) (?:jetzt )?(?:raus|los|rein|hoch|kommen|laufen)|(?:macht|erledigt|übernimmt) claude|(?:machst|erledigst|übernimmst) du");
export const REPORTS = words("(?:ge)?scheiter\\p{L}*|fehlgeschlagen|abgebrochen|schiefgegangen|misslungen|kaputt|geklappt|klappt\\p{L}*|fehl(?:t|en)|funktioniert\\p{L}*|gestern|vorhin|bisher|ist|"
  + "sind|war|waren|hat|hast|habt|habe|hab|haben|hatte\\p{L}*|wurde\\p{L}*|wird|wirst|werde|konnt\\p{L}*|sollte\\p{L}*|gab|gibt|ging|geht|kam|kommt|wollte\\p{L}*|musste\\p{L}*|durfte\\p{L}*|"
  + "wäre\\p{L}*|hätte\\p{L}*|würde\\p{L}*|lief|läuft|steht|dauert\\p{L}*|sitzt|scheint|macht|braucht|nervt|spinnt|hängt|klemmt|bricht|sieht|zeigt|tut");
// In einer Frage von Claude heißt das: Er will die Handlung lassen, abschalten, künftig ohne Frage tun oder nur darüber reden.
export const NOT_ASKED = words("aufhör\\p{L}*|verzicht\\p{L}*|warten|(?:ab|aus)(?:zu)?schalt\\p{L}*|sperr\\p{L}*|künftig|zukünftig|automatisch|immer|jedes mal|in zukunft|ab jetzt|von selbst|reicht es|genügt es|fragen|wissen|nicht");

// Claude und seine Helfer; wer sie nennt, meint keinen anderen Menschen.
export const OURS = words("du|ihr|wir|man|claude|codex|ki|bots?|ci|gates?|\\p{L}*-?agent\\p{L}*|bauer|prüfer|tester|planer|orchestrator|harness|\\p{L}*(?:tests?|builds?|prüfung|lauf|läufe|workflow|"
  + "pipeline|review\\p{L}*)|super-\\p{L}+|github|vercel|supabase|actions");
// „Stefan soll das pushen“, „den Push macht der Chef“, „ich lass Stefan pushen“
export const TAKES = words("kann|soll|darf|muss|können|sollen|dürfen|müssen|will|möchte|wollen|macht|übernimmt|erledigt|besorgt|startet|kümmert|kriegt|bekommt|tut|lass[et]?");
// „frag erst Stefan“, „warte auf Stefan“, „hol dir das ok von Stefan“
export const ASKS_SOMEONE = words("(?:nach|rück)?frag\\p{L}*|(?:be|ab)?sprech\\p{L}*|(?:be)?sprich|absprache|rücksprache|(?:ab)?klär\\p{L}*|(?:ab)?stimm\\p{L}*|hol\\p{L}*(?=.*(?<!\\p{L})(?:ok|okay|ja|freigabe|zustimmung|go)(?!\\p{L}))");
export const SHOWS = words("(?:zeig|erklär|präsentier|beschreib)\\p{L}*|(?:schick|sag|nenn|gib|les|leg)\\p{L}*\\s+(?:es\\s+|das\\s+)?(?:mir|uns)");

// Ein genanntes Ziel, das weder der geschützte Zweig noch das eigene Netz (OWN_NET) ist, meint etwas anderes.
export const OWN_NET = "github|origin|remote|server|netz|internet|web|produktion|prod|production|live|online|vercel|netlify|supabase|npm|repo|repository|hauptzweig";
export const NO_PLACE = /^(?:jed\p{L}*|einmal|ruhe|ordnung|einem|rutsch|allem|dauer|anhieb|wunsch|schlag|grün\p{L}*|erfolg|gelegenheit|(?:nächst|letzt|kommend)\p{L}*|minuten|stunden|sekunden|zukunft)$/iu;
export const TRIAL = words("test(?:zweig|branch|umgebung|system|server|bereich|seite|datenbank|projekt)\\p{L}*|staging|vorschau|preview|lokal\\p{L}*|sandbox|entwurf");
export const OTHER_THING = words("screenshots?|bild(?:er)?|fotos?|videos?|pdfs?|logos?|anhang|anhänge|datei(?:en)?|dokumente?|präsentation|folien?|beitrag|beiträge|posts?|karten?(?!\\s+(?:nr\\.?\\s*|nummer\\s+|#)?\\d)"); // „Karte 5 hochladen“ meint die Arbeit daran
export const OTHER_GROUP = words("karten?|punkte?|seiten?|aufgaben?|sitzungen"); // „Führ die Karten zusammen“; „merge Karte 5“ meint dagegen ihren Pull Request
export const OTHER_WAY = words("pull[\\s-]?requests?|prs?|\\p{L}*zweige?|\\p{L}*branch(?:es)?|dev|staging|vorschau|preview|entwurf|lokal\\p{L}*");
export const ASKING = only(["ich", "wir", "zwei|drei|vier|fünf", "okay|ok|recht|nun|wenn|mir|dir|die", "möchtest|willst"]);
