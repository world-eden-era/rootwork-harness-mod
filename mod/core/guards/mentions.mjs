// Reines Lesen und das Nennen eines Namens hält keine Sperre an. Erkannt wird das nur, wenn die ganze Zeile aus den Formen dieser Datei besteht; kommt irgendetwas anderes darin vor,
// bekommt jede Sperre die Zeile unverändert. Nichts hier bildet eine Shell nach: Was nicht in der Liste steht, ist unbekannt.
//
// Verbinden: „&&“, „||“, „;“, Zeilenumbruch. Ein Rohr nur in head, tail, wc oder eine Suche, in PowerShell nur in Select-Object, Measure-Object, Format-List, Format-Table, Out-String.
// Umleiten nur ins Nichts: „2>/dev/null“, „>/dev/null“, „2>&1“, in PowerShell „2>$null“, „2>&1“. Außerhalb von Anführungszeichen gibt es keine Ersetzung, Variable, Klammer, kein Block,
// keinen Kommentar und in Bash keinen „\“. Die Formen selbst stehen in form().
//
// In PowerShell gelten für die eingebauten Befehle eigene Formen (builtIn()) und für fremde Programme dieselben wie in Bash, solange jedes Wort so ankommt, wie es dasteht (ordinary()).
// Außen vor bleiben dort „curl“ und „find“: Unter Windows sind das andere Programme.

const SHELLS = { Bash: "bash", Monitor: "bash", PowerShell: "ps" };
const PLAIN = { bash: /[\p{L}\p{N}_./:=,@%+~*?[\]-]/u, ps: /[\p{L}\p{N}_./\\:=,@%+~*?[\]-]/u };
// Text in Anführungszeichen, der bleibt, was er ist. Hinter „PowerShell“ kann auch „cmd“ laufen (Desktop Commander): Darum darin kein Trenner und kein Zeilenumbruch.
const QUOTED = {
  bash: { "'": /'[^']*'/uy, "\"": /"(?:[^"$`\\]|\\(?!["$`\\\n])[^])*"/uy },
  ps: { "'": /'[^'\u2018-\u201B&|<>^\n]*'/uy, "\"": /"[^"$`\u201C-\u201E&|<>^\n]*"/uy },
};
const NOWHERE = { bash: /(?:2>&1|[12]?> ?\/dev\/null)(?=[ \t\n;&|]|$)/uy, ps: /(?:2>&1|2> ?\$null)(?=[ \t\n;&|]|$)/iuy };
// Die eine Commit-Nachricht über mehrere Zeilen: genau „"$(cat <<'EOF' … EOF )"“, und keine Zeile darin beginnt mit „EOF“ (Bash beendet den Text auch an „EOF)“).
const LONG_MESSAGE = /"\$\(cat <<'EOF'\n(?:(?!EOF)[^\n]*\n)*EOF\n\)"/uy;
// Was unmittelbar vor einem Anführungszeichen stehen darf: ein Schalter („-m“, „--grep=“) oder ein Name mit „=“.
const PREFIX = /^(?:-{1,2}[A-Za-z][\w-]*=?|[A-Za-z_][\w.-]*=)?$/u;

/** Die Zeile in Aufrufen: [{ words, piped, start, end }]; null, sobald etwas darin unbekannt ist. Ein Wort: { value, prefix, quoted, start, end }. */
function split(line, shell) {
  const segments = [];
  let words = [];
  let word = null;
  let piped = false;
  let needs = false;
  let start = -1;
  let last = -1;
  let i = 0;
  const open = () => { word ??= { value: "", prefix: "", quoted: false, start: i }; if (start < 0) start = i; return word; };
  const end = () => {
    if (!word) return;
    word.end = i;
    last = i;
    words.push(word);
    word = null;
  };
  const close = () => {
    if (words.length) segments.push({ words, piped, start, end: last });
    words = [];
    start = -1;
  };

  while (i < line.length) {
    const char = line[i];
    if (char === " " || char === "\t") { end(); i += 1; continue; }
    if (char === "\n" || char === ";") {
      end();
      // Hinter „&&“, „||“ und „|“ darf die nächste Zeile folgen.
      if (needs && !words.length) { if (char === ";") return null; i += 1; continue; }
      close();
      piped = false;
      needs = false;
      i += 1;
      continue;
    }
    if (char === "|" || char === "&") {
      end();
      const double = line[i + 1] === char;
      if (!words.length || (char === "&" && !double) || line[i + 1] === "&" && char === "|") return null;
      close();
      piped = char === "|" && !double;
      needs = true;
      i += double ? 2 : 1;
      continue;
    }
    if (!word) {
      NOWHERE[shell].lastIndex = i;
      const gone = NOWHERE[shell].exec(line);
      if (gone) {
        if (!words.length) return null;
        i += gone[0].length;
        last = i;
        continue;
      }
      if (shell === "ps" && char === "@") return null;
    }
    if (char === "\"" || char === "'") {
      const prefix = word?.value ?? "";
      if (word?.quoted || !PREFIX.test(prefix)) return null;
      LONG_MESSAGE.lastIndex = i;
      const long = shell === "bash" && char === "\"" ? LONG_MESSAGE.exec(line) : null;
      const quoted = QUOTED[shell][char];
      quoted.lastIndex = i;
      const found = long ?? quoted.exec(line);
      if (!found || !/^[ \t\n;&|]?$/u.test(line[i + found[0].length] ?? "")) return null;
      open();
      Object.assign(word, { prefix, value: prefix + found[0].slice(1, -1), quoted: true, long: Boolean(long) });
      i += found[0].length;
      end();
      continue;
    }
    if (!PLAIN[shell].test(char)) return null;
    open().value += char;
    i += 1;
  }
  end();
  if (needs && !words.length) return null;
  close();
  return segments;
}

/** Ein Wort mit „-“ am Anfang ist nie ein Wert: Das Programm kann es als eigenen Schalter ausführen. */
const isValue = (word) => Boolean(word) && !word.value.startsWith("-");

/** Schalter und Werte eines Aufrufs: { flags, plain, values: [{ name, word }] }; null bei einem Schalter, den die Form nicht kennt. „flags“ sind die ohne Wert, die vor „--“ stehen. */
function options(args, bare, valued = null) {
  const found = { flags: [], plain: [], values: [] };
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i];
    // Auch in Anführungszeichen bleibt ein Wert mit „-“ am Anfang für das Programm ein Schalter.
    if (word.quoted && !word.prefix && word.value.startsWith("-")) return null;
    const flag = word.quoted ? word.prefix : word.value;
    if (flag === "--") { found.plain.push(...args.slice(i + 1)); break; }
    if (!flag.startsWith("-")) { found.plain.push(word); continue; }
    const at = flag.indexOf("=");
    const name = at < 0 ? flag : flag.slice(0, at);
    if (valued?.test(name)) {
      if (at >= 0 || word.quoted) found.values.push({ name, word });
      else if (isValue(args[i + 1])) found.values.push({ name, word: args[(i += 1)] });
      else return null;
    } else if (!bare?.test(flag) || (word.quoted && at < 0)) return null;
    else found.flags.push(flag);
  }
  return found;
}

const wordsOf = (values, names) => values.filter(({ name }) => !names || names.test(name)).map(({ word }) => word);
const as = (kind, got, more = {}) => (got ? { kind, texts: [], ...more } : null);
/** Der Wert hinter „=“: „state=closed“ → „closed“. */
const after = (word) => word.value.slice(word.value.indexOf("=") + 1);

// Je Suchprogramm die Schalter, die laut seiner eigenen Hilfe nie einen Wert nehmen. Was nicht dasteht, macht die Zeile unbekannt, auch „-e“ und „--regexp“.
const GREP_BARE = /^(?:-[EFHILPRachilnoqrsvwxz]+|--(?:recursive|line-number|ignore-case|fixed-strings|extended-regexp|word-regexp|count|files-with-matches|invert-match|only-matching|quiet|no-filename|with-filename))$/u;
// Bei „rg“ nimmt „-r“ einen Ersatztext und „-E“ einen Zeichensatz: Beide fehlen.
const RG_BARE = /^(?:-[FHILPSacilnoqsvwxz]+|--(?:line-number|ignore-case|fixed-strings|word-regexp|count|files-with-matches|invert-match|only-matching|quiet|hidden|no-ignore|no-filename|with-filename))$/u;
const GIT_GREP_BARE = /^(?:-[EFHILPachilnoqrvwz]+|--(?:recursive|line-number|ignore-case|fixed-strings|extended-regexp|word-regexp|count|files-with-matches|invert-match|only-matching|quiet))$/u;
/** grep, rg, git grep: Das erste Wort ohne Schalter ist das Suchwort, alles danach sind Dateien. `reads`: Die Suche öffnet Dateien, statt nur durch das Rohr zu sehen. */
function search(bare, args, piped) {
  const got = options(args, bare);
  if (!got?.plain.length) return null;
  const [pattern, ...files] = got.plain;
  const recursive = args.some(({ value }) => /^-[a-zA-Z]*[rR]|^--recursive$/u.test(value));
  return { kind: "show", texts: [pattern], reads: !piped || recursive || files.length > 0 };
}

const COMMIT_BARE = /^(?:-[aq]|--(?:amend|all|quiet|no-edit))$/u;
// „--pretty“ und „--format“ nehmen ihren Wert nur mit „=“: Ein Wort dahinter wäre ein eigener Schalter.
const LOG_BARE = /^(?:-\d+|--(?:oneline|stat|name-only|name-status|numstat|shortstat|all|graph|decorate|follow|first-parent|merges|no-merges|reverse)|--(?:format|pretty)=.*)$/u;
const LOG_VALUED = /^(?:-n|-S|-G|--max-count|--since|--until|--author|--grep|--date)$/u;
const SUMMARY = /^--(?:stat|name-only|name-status|numstat|shortstat)$/u;
// Je Befehl von Git, der nur Namen und Stände zeigt: die Schalter ohne Wert.
const GIT_SHOWS = {
  status: /^(?:-s|-b|-sb|-u(?:no|all|normal)?|--(?:short|porcelain|branch|ignored|untracked-files=\w+))$/u,
  "ls-files": /^(?:-[ocimdz]|--(?:others|ignored|cached|modified|deleted|exclude-standard|error-unmatch))$/u,
  "ls-tree": /^(?:-r|--name-only)$/u,
  "check-ignore": /^(?:-v|-q|--(?:verbose|quiet|no-index))$/u,
};

function git(args, piped) {
  let at = 0;
  while (args[at] && !args[at].quoted && (args[at].value === "--no-pager" || args[at].value === "-C")) {
    if (args[at].value === "-C" && !isValue(args[at + 1])) return null;
    at += args[at].value === "-C" ? 2 : 1;
  }
  const verb = args[at] && !args[at].quoted ? args[at].value : "";
  const rest = args.slice(at + 1);
  if (verb === "grep") return search(GIT_GREP_BARE, rest, piped);
  if (verb === "add") return as("keep", options(rest, /^(?:-[Afu]|--(?:all|update))$/u));
  if (verb === "commit") {
    const got = options(rest, COMMIT_BARE, /^(?:-[aq]{0,2}m|--message)$/u);
    return got && !got.plain.length && got.values.length ? { kind: "commit", texts: wordsOf(got.values) } : null;
  }
  if (verb === "log") {
    const got = options(rest, LOG_BARE, LOG_VALUED);
    return got && { kind: "list", texts: wordsOf(got.values, /^(?:-S|-G|--author|--grep)$/u) };
  }
  if (verb === "diff" || verb === "show") {
    const got = options(rest, /^--(?:stat|name-only|name-status|numstat|shortstat|cached|staged)$/u);
    // „show HEAD:datei“ gäbe den Inhalt aus, ohne Übersicht auch „diff“.
    return as("list", got && got.flags.some((flag) => SUMMARY.test(flag)) && got.plain.every(({ value }) => !value.includes(":")));
  }
  return Object.hasOwn(GIT_SHOWS, verb) ? as("list", options(rest, GIT_SHOWS[verb])) : null;
}

const FIND_VALUED = /^-(?:name|iname|path|ipath|type|maxdepth|mindepth|size|mtime|mmin|newer)$/u;
// „ls“ und „dir“: die Schalter ohne Wert aus ihrer Hilfe; „-I“, „-T“ und „-w“ nehmen einen.
const LS_BARE = /^(?:-[1aAbBcCdDfFgGhHikLlmnNopqQrRsStuUvxXZ]+|--(?:all|almost-all|directory|human-readable|inode|reverse|recursive|size|group-directories-first|full-time|numeric-uid-gid|color(?:=\w+)?|classify(?:=\w+)?))$/u;
// Auflisten und Prüfen: Namen und Angaben zu Dateien, nie ihr Inhalt.
const LISTING = {
  bash: {
    ls: (args) => options(args, LS_BARE),
    dir: (args) => options(args, LS_BARE),
    test: (args) => args.length === 2 && /^-[fdesrwxhL]$/u.test(args[0].value) && isValue(args[1]),
    "[": (args) => args.length === 3 && /^-[fdesrwxhL]$/u.test(args[0].value) && isValue(args[1]) && args[2].value === "]",
    stat: (args) => options(args, /^-[Ltf]$|^--(?:format|printf)=.*$/u, /^-c$/u),
    du: (args) => options(args, /^-[ashkmcbx]+$|^-d\d+$|^--(?:summarize|human-readable|apparent-size|max-depth=\d+)$/u, /^-d$/u),
    tree: (args) => options(args, null),
    find: (args) => options(args, /^-(?:not|o|a|print)$/u, FIND_VALUED),
  },
  ps: Object.fromEntries([
    ...["ls", "dir", "get-childitem", "gci"].map((name) => [name, (args) => options(args, /^-(?:recurse|force|name|file|directory|hidden)$/iu, /^-(?:path|literalpath|filter|include|exclude|depth|erroraction)$/iu)]),
    ...["get-item", "gi", "test-path", "get-itemproperty", "gp"].map((name) => [name, (args) => options(args, /^-force$/iu, /^-(?:path|literalpath|pathtype|erroraction)$/iu)]),
  ]),
};
// Worin ein Rohr enden darf: Es zeigt nur, was hereinkommt.
const SINKS = {
  bash: {
    head: (args) => options(args, /^-\d+$/u, /^-[nc]$/u),
    tail: (args) => options(args, /^-\d+$/u, /^-[nc]$/u),
    wc: (args) => options(args, /^-[lwcm]+$/u),
  },
  ps: Object.fromEntries([
    ...["select-object", "select"].map((name) => [name, (args) => options(args, null, /^-(?:first|last|skip|property)$/iu)]),
    ...["measure-object", "measure"].map((name) => [name, (args) => options(args, /^-(?:line|word|character|sum|average)$/iu, /^-property$/iu)]),
    ...["format-list", "fl", "format-table", "ft"].map((name) => [name, (args) => options(args, /^-(?:autosize|wrap)$/iu)]),
    ["out-string", (args) => options(args, null)],
  ]),
};

const VERSIONED = new Set(["node", "npm", "pnpm", "yarn", "npx", "bun", "deno", "python", "python3", "py", "pip", "git", "gh", "docker", "vercel", "supabase", "ollama", "vite"]);
const PROCESSES = {
  // „-u“ und „-p“ nehmen einen Wert.
  ps: (args) => args.every(({ value }, i) => /^(?:aux|-[aef]+|-p|\d+)$/u.test(value) && (value !== "-p" || /^\d+$/u.test(args[i + 1]?.value ?? ""))),
  pgrep: (args) => options(args, /^-[flaix]+$/u),
  tasklist: (args) => args.length === 0,
};

/** Nachsehen, was läuft und was installiert ist: startet nichts. */
function looks(name, args) {
  if (args.length === 1 && !args[0].quoted && ((args[0].value === "--version" && VERSIONED.has(name)) || (args[0].value === "-version" && /^(?:ffmpeg|ffprobe|java)$/u.test(name)))) return true;
  // Schalter nur bei npm: pnpm und yarn sind hier nicht installiert, ihre Hilfe ist nicht nachgesehen.
  const npm = name === "npm";
  if (/^(?:npm|pnpm|yarn)$/u.test(name)) return /^(?:ls|why|outdated|explain)$/u.test(args[0]?.value ?? "") && Boolean(options(args.slice(1), npm ? /^(?:--json|--all|-g|--depth=\d+)$/u : null, npm ? /^--depth$/u : null));
  return Object.hasOwn(PROCESSES, name) && Boolean(PROCESSES[name](args));
}

// Eine Abfrage, die nur liest: „show …“, „explain select …“ oder „select …“, eine einzige.
const READ_SQL = /^\s*(?:show\s+[\w.]+|(?:explain\s+)?select\b[^;]*?);?\s*$/iu;
const CHANGING_SQL = /\b(?:insert|update|delete|drop|alter|create|truncate|grant|revoke|merge|call|do|copy|refresh|reindex|vacuum|set|into|analy[sz]e)\b/iu;

/** Ein Wert, den das Programm aus einer Datei holt: „@datei“, auch angehängt an seinen Schalter. */
const fromFile = ({ value }) => /^(?:(?:-[A-Za-z]|--[\w-]+)=?)?@/u.test(value);

/** „gh api“, das nur fragt: GET, oder an GraphQL eine einzige Angabe „query“ ohne „mutation“. Nichts darf aus einer Datei kommen. */
function ghApi(args) {
  const got = options(args, /^(?:--paginate|--silent|-i|--include)$/u, /^(?:-X|--method|-q|--jq|-H|--header|-f|-F|--field|--raw-field)$/u);
  if (!got || got.plain.length !== 1) return null;
  const fields = wordsOf(got.values, /^(?:-f|-F|--field|--raw-field)$/u);
  const methods = wordsOf(got.values, /^(?:-X|--method)$/u);
  if (methods.length > 1 || methods.some(({ value }) => !/^get$/iu.test(value)) || wordsOf(got.values, /^(?:-H|--header)$/u).some(fromFile)) return null;
  if (fields.some((field) => field.value.startsWith("-") || !field.value.includes("=") || after(field).startsWith("@"))) return null;
  if (/(?:^|\/)graphql$/iu.test(got.plain[0].value)) {
    const queries = fields.filter(({ value }) => value.startsWith("query="));
    if (queries.length !== 1 || !/^\s*(?:query\b|\{)/u.test(after(queries[0])) || fields.some(({ value }) => /\bmutation\b/iu.test(value))) return null;
  // Mit Feldern schickt gh von selbst POST.
  } else if (fields.length && !methods.length) return null;
  return { kind: "ask", texts: wordsOf(got.values, /^(?:-q|--jq)$/u) };
}

/** Fragen bei einem Dienst, der dabei nichts ändert. */
function asks(name, args) {
  if (name === "gh") {
    if (args[0]?.value === "api") return ghApi(args.slice(1));
    const searches = args[0]?.value === "search";
    if (!searches && !(/^(?:issue|pr)$/u.test(args[0]?.value ?? "") && /^(?:list|view)$/u.test(args[1]?.value ?? ""))) return null;
    const got = options(args.slice(2), /^--comments$/u, /^(?:-R|--repo|-s|--state|-L|--limit|--json|-q|--jq|-S|--search)$/u);
    return got && { kind: "ask", texts: [...(searches ? got.plain : []), ...wordsOf(got.values, /^(?:-q|--jq|-S|--search)$/u)] };
  }
  if (name === "curl") {
    const got = options(args, /^-[sSLfiIkv]+$|^--(?:silent|show-error|location|fail|head)$/u, /^(?:-H|--header|-m|--max-time)$/u);
    return as("ask", got && got.plain.length && got.plain.every(({ value }) => value.startsWith("https://")) && !wordsOf(got.values).some(fromFile));
  }
  const plain = args.map(({ value }) => value);
  if (name === "vercel") {
    const state = /^(?:promote|rollback)$/u.test(plain[0] ?? "") && plain[1] === "status" && plain.length <= 3 && !plain[2]?.startsWith("-");
    const rolling = plain[0] === "rolling-release" && /^(?:inspect|fetch)$/u.test(plain[1] ?? "") && (plain.length === 2 || (plain.length === 4 && plain[2] === "--dpl" && isValue(args[3])));
    return as("ask", state || rolling);
  }
  if (name === "supabase" && plain.length === 4 && plain[0] === "db" && plain[1] === "query" && plain.some((word) => word === "--linked" || word === "--remote")) {
    const sql = args.slice(2).find(({ quoted, prefix }) => quoted && !prefix)?.value ?? "";
    return as("ask", READ_SQL.test(sql) && !CHANGING_SQL.test(sql));
  }
  return null;
}

// Der Aufruf des Harness über „node“: Das erste Wort ist ein reiner Pfad. Eine Option wie „--eval=…//core/cli.mjs“ führt Node selbst als Code aus.
const HARNESS_CLI = /^(?!-)[\p{L}\p{N} /\\:._~-]*[\\/]core[\\/]cli\.mjs$/u;

/** Ein Bericht oder eine Notiz an eine Karte: Die Texte nennen nur. */
function report(args) {
  if (args[0]?.value !== "karte" || !/^(?:bericht|notiz)$/u.test(args[1]?.value ?? "")) return null;
  const got = options(args.slice(2), null, /^--(?:typ|projekt|getan|getestet|geprueft|offen)$/u);
  if (!got || !/^\d+$/u.test(got.plain[0]?.value ?? "") || (args[1].value === "bericht" && got.plain.length > 1)) return null;
  return { kind: "report", texts: [...wordsOf(got.values), ...got.plain.slice(1)] };
}

/**
 * Ein Wort, das auch bei einem eingebauten Befehl anders ankommt, als es dasteht: „-?.env“ und „]x“ als zwei Angaben, „--“ gar nicht, und „-Path='x'“ ist kein Schalter,
 * sondern das Suchwort, womit das nächste Wort die Datei ist. Darum beginnt ein Wort mit „-“ nur als reiner Schalter.
 */
const reshaped = ({ value, prefix, quoted }) => (quoted ? prefix.startsWith("-") : value.startsWith("]") || (value.startsWith("-") && !/^-[A-Za-z]+$/u.test(value)));

/**
 * Ein fremdes Programm bekommt in PowerShell ein gewöhnliches Wort so, wie es dasteht. Gemessen mit Windows PowerShell 5.1: Ein leeres fällt weg, „"“ zerlegt das Wort,
 * und ohne Anführungszeichen kommen „]x“ und „-o.x“ als zwei Angaben an.
 */
const ordinary = ({ value, quoted }) => value !== "" && !value.includes("\"") && (quoted || !/^\]|^-(?!-).*\./u.test(value));

/** Die eingebauten Befehle von PowerShell samt ihren Aliasen, ein Rohr endet in SINKS.ps; „undefined“ für jeden anderen Namen. */
function builtIn(name, args) {
  if (/^(?:select-string|sls)$/u.test(name)) {
    // „-Pattern“ gehört nicht zur Form: Das Suchwort ist auch hier das erste Wort ohne Schalter.
    const got = options(args, /^-(?:simplematch|casesensitive|list|quiet|notmatch|allmatches)$/iu, /^-(?:path|literalpath)$/iu);
    return got?.plain.length ? { kind: "show", texts: got.plain.slice(0, 1), reads: true } : null;
  }
  if (/^(?:echo|write-output|write-host)$/u.test(name)) return args.every(({ value, quoted }) => quoted || !value.startsWith("-")) ? { kind: "show", texts: args } : null;
  if (Object.hasOwn(LISTING.ps, name)) return as("list", LISTING.ps[name](args));
  if (/^(?:get-process|gps)$/u.test(name)) return as("look", options(args, null, /^-(?:name|id)$/iu));
  // Der Ordner wechselt: Er zählt weiter, wie er dasteht.
  return /^(?:cd|set-location)$/u.test(name) ? as("keep", args.length === 1) : undefined;
}

/** Die Form eines Aufrufs: { kind, texts, reads }; null, wenn er zu keiner gehört. */
function form({ words: [first, ...args], piped }, shell) {
  if (first.quoted) return null;
  const name = shell === "ps" ? first.value.toLowerCase() : first.value;
  const own = shell === "ps" ? builtIn(name, args) : undefined;
  // Ein eingebauter Befehl liest seine Schalter selbst, ein fremdes Programm bekommt die Wörter weitergereicht.
  const cmdlet = own !== undefined || (shell === "ps" && Object.hasOwn(SINKS.ps, name));
  if (shell === "ps" && (cmdlet ? args.some(reshaped) : /^(?:curl|find)$/u.test(name) || !args.every(ordinary))) return null;
  // Ein Muster („*“, „?“, „[“) setzt Bash selbst ein; nur beim Auflisten und Ausgeben zählt nicht, was daraus wird.
  if (shell === "bash" && !/^(?:ls|dir|echo|\[)$/u.test(name) && args.some(({ value, quoted }) => !quoted && /[*?[\]]/u.test(value))) return null;
  if (piped) {
    if (Object.hasOwn(SINKS[shell], name)) return as("keep", SINKS[shell][name](args)?.plain.length === 0 || (shell === "ps" && SINKS[shell][name](args)));
    if (shell !== "bash" || !/^(?:grep|egrep|fgrep|rg)$/u.test(name)) return null;
  }
  if (own !== undefined) return own;
  // 1. Commit-Nachricht (und „git add“ davor), 5. git beim Auflisten
  if (name === "git" && !looks(name, args)) return git(args, piped);
  // 2. Suchwort
  if (/^(?:grep|egrep|fgrep|rg)$/u.test(name)) return search(name === "rg" ? RG_BARE : GREP_BARE, args, piped);
  // 3. Ausgabe
  if (name === "echo") return { kind: "show", texts: args };
  if (name === "printf") {
    // „%n“ schreibt in eine Variable und führt dabei aus, was in ihrem Namen steht.
    return args[0] && !args[0].value.startsWith("-") && !/%(?!%|-?\d*s)/u.test(args[0].value.replaceAll("%%", "")) ? { kind: "show", texts: args } : null;
  }
  // 4. Bericht
  if (name === "harness") return report(args);
  if (name === "node") return HARNESS_CLI.test(args[0]?.value ?? "") ? report(args.slice(1)) : looks(name, args) ? as("look", true) : null;
  // 5. Auflisten
  if (Object.hasOwn(LISTING.bash, name)) return as("list", LISTING.bash[name](args));
  // 6. Nachsehen und Fragen
  if (looks(name, args)) return as("look", true);
  // Der Ordner wechselt: Er zählt weiter, wie er dasteht.
  if (name === "cd") return as("keep", args.length === 1);
  return asks(name, args);
}

/**
 * Für eine Zeile, die ganz aus diesen Formen besteht, was die Sperren davon noch sehen; sonst null. `tool` sagt, welche Shell die Zeile liest.
 * `named`: die Texte sind leer (Datenschutz). `reading`: dazu fehlt, was nur auflistet oder nachsieht (Zugangsdaten, Einstellungen, Speicher); öffnet eine Suche der Zeile Dateien, bleibt
 * das Auflisten stehen. `outward`: es fehlt, was nur liest oder bei einem Dienst fragt, und Ausgaben und Suchwörter sind leer (Freigabe, Löschschutz, Arbeitsweg).
 */
export function simpleForms(line, tool) {
  const shell = SHELLS[tool];
  const text = String(line).replace(/\r\n/gu, "\n");
  if (!shell || text.includes("\r") || /\\["']/u.test(text) || (shell === "ps" && /--%|%[^%\s]+%/u.test(text))) return null;
  const segments = split(text, shell);
  // In PowerShell führt ein Komma am Rand eines Worts die Liste im nächsten fort: „-Path a, b“ sind zwei Dateien.
  if (shell === "ps" && segments?.some(({ words }) => words.some(({ value, quoted }) => !quoted && /^,|,$/u.test(value)))) return null;
  const known = segments?.map((segment) => form(segment, shell));
  // Die lange Nachricht gehört nur zum Commit: Anderswo entscheidet ihr Inhalt, was das Programm tut.
  if (!known?.length || known.some((each, i) => !each || (each.kind !== "commit" && segments[i].words.some((word) => word.long)))) return null;
  const searching = known.some((each) => each.reads);
  const rebuild = (blank, drop) => segments.map((segment, i) => ({ segment, ...known[i] })).reverse().reduce((result, { segment, kind, texts }) => {
    if (drop.includes(kind)) return `${result.slice(0, segment.start)}echo${result.slice(segment.end)}`;
    if (!blank.includes(kind)) return result;
    // Ausgabe und Suchwort sind immer Text; anderswo nur, was in Anführungszeichen steht.
    return [...texts].sort((a, b) => b.start - a.start).filter((word) => kind === "show" || word.quoted)
      .reduce((out, word) => `${out.slice(0, word.start)}${word.quoted ? word.prefix : ""}''${out.slice(word.end)}`, result);
  }, text);
  const everywhere = ["show", "commit", "report", "list", "ask"];
  return {
    named: rebuild(everywhere, []),
    reading: rebuild(everywhere, searching ? ["look"] : ["look", "list"]),
    outward: rebuild(["show"], ["list", "look", "ask"]),
  };
}
