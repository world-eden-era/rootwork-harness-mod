// Was in einem Befehl nur Text ist (eine Nachricht, ein Bericht, ein Suchwort, eine Ausgabe), nennt eine Datei bloß. Die Sperren sehen sich dafür eine Fassung der Zeile an, in der
// genau diese Stellen leer sind (withoutMentions). Ist das nicht sicher zu sagen, bleibt die Zeile, wie sie ist, und jede Sperre gilt wie bisher.
import { programName, withoutHeredocs } from "./shell.mjs";

const SHELLS = new Set(["Bash", "PowerShell", "Monitor"]);
// Außerhalb von Text trennt die Shell nur an Leerzeichen, Tabulator und Zeilenumbruch; jedes andere Leerzeichen ist unklar.
const ODD_SPACE = /[^\S \t\n]/u;
// PowerShell liest „ “ ” als doppeltes und ‘ ’ ‚ ‛ als einfaches Anführungszeichen und – — ― als Strich vor einem Schalter.
const PS_SIGNS = /[\u2012-\u2015\u2018-\u201F]/u;
const PS_DOUBLE = /[\u201C-\u201E]/u;
const PS_SINGLE = /[\u2018-\u201B]/u;
// „"$(cat <<'EOF' … EOF)"“: ein Text über mehrere Zeilen, den die Shell unverändert einsetzt.
const HEREDOC_TEXT = /"\$\(cat <<(-?)[ \t]*'([A-Za-z_]\w*)'\n(?:([\s\S]*?)\n)??(\t*)\2\n[ \t\n]*\)"/uy;
const HEREDOC = /<<(-?)[ \t]*(?:'([A-Za-z_]\w*)'|"([A-Za-z_]\w*)"|(\\?)([A-Za-z_]\w*))/uy;
// Was nach einer schließenden Klammer stehen darf, damit sie sicher eine ist.
const AFTER_GROUP = /^[\s;&|)}<>]?$/u;
// Vor einer Klammer dieser Wörter entsteht kein Wert, den jemand weitergibt.
const BLOCK_WORD = /^(?:if|elseif|elif|else|then|while|until|do|try|catch|finally|foreach|for|switch)$/iu;

/** Die Zeile in Wörtern, Trennern, Umleitungen, Heredocs und Kommentaren, je mit ihrer Stelle; null, wenn sie nicht sicher zu lesen ist. */
function lex(line, powershell) {
  const tokens = [];
  const waiting = [];
  // Je offener Klammer: ob ihr Ergebnis an jemanden weitergeht („gc (echo x)“, „$y = 1 | % { x }“).
  const groups = [];
  const inside = () => groups.at(-1) ?? false;
  let word = null;
  let i = 0;
  const open = () => { word ??= { type: "word", start: i, value: "", safe: true, quoted: false, captured: inside(), round: 0, curly: 0 }; return word; };
  const end = () => {
    if (!word) return;
    word.end = i;
    tokens.push(word);
    for (let n = word.round + word.curly; n > 0; n -= 1) groups.push(true);
    word = null;
  };
  const captures = () => {
    if (inside()) return true;
    const [before, previous] = [null, null, ...tokens.filter(({ type }) => type !== "comment")].slice(-2);
    if (!previous) return false;
    if (previous.type === "op") return /^\|&?$/u.test(previous.text);
    return previous.type !== "word" || previous.quoted || !BLOCK_WORD.test(previous.value) || Boolean(before && (before.type !== "op" || /^\|&?$/u.test(before.text)));
  };
  const sign = (text) => {
    end();
    if (text === "(" || text === "{") groups.push(captures());
    else if (text === ")" || text === "}") groups.pop();
    tokens.push({ type: "op", text });
    i += text.length;
  };
  const redirect = (text) => { tokens.push({ type: "redirect", text }); };
  /** Der Text bis zum schließenden Anführungszeichen; false, wenn darin etwas läuft oder er nicht endet. */
  const quoted = (mark) => {
    open().quoted = true;
    for (i += 1; i < line.length; i += 1) {
      const char = line[i];
      if (char === mark) {
        if (powershell && line[i + 1] === mark) { word.value += mark; i += 1; continue; }
        i += 1;
        return true;
      }
      if (powershell && (mark === "\"" ? PS_DOUBLE : PS_SINGLE).test(char)) return false;
      if (mark === "\"") {
        if (char === "`" || (char === "$" && line[i + 1] === "(")) return false;
        if (!powershell && char === "\\" && /["\\$`\n]/u.test(line[i + 1] ?? "")) { i += 1; if (line[i] !== "\n") word.value += line[i]; continue; }
        if (char === "$") word.safe = false;
      // „cmd“ kennt keine einfachen Anführungszeichen: Ein Trenner darin liefe dort.
      } else if (powershell && /[&|<>^]/u.test(char)) word.splits = true;
      word.value += char;
    }
    return false;
  };
  /** Die Texte der Heredocs, die auf diese Zeile warten. */
  const bodies = () => {
    for (const doc of waiting.splice(0)) {
      doc.start = i;
      for (;;) {
        const next = line.indexOf("\n", i);
        const row = line.slice(i, next < 0 ? line.length : next);
        const last = (doc.tabs ? row.replace(/^\t+/u, "") : row) === doc.tag;
        if (last) doc.end = i;
        i = next < 0 ? line.length : next + 1;
        if (last) break;
        if (next < 0) return false;
      }
      doc.safe = doc.literal || !/[$`]/u.test(line.slice(doc.start, doc.end));
    }
    return true;
  };

  while (i < line.length) {
    const char = line[i];
    const next = line[i + 1];
    if (char === " " || char === "\t") { end(); i += 1; continue; }
    if (char === "\n") { sign("\n"); if (!bodies()) return null; continue; }
    if (ODD_SPACE.test(char) || char === "`" || (powershell && (char === "<" || PS_SIGNS.test(char)))) return null;
    if (!powershell && char === "\\") {
      if (next === undefined) return null;
      if (next !== "\n") open().value += next;
      i += 2;
      continue;
    }
    // „^“ vor einem Anführungszeichen (cmd) und „\“ davor (Bash) lesen andere Shells als Zeichen; Desktop Commander kann hinter „PowerShell“ eine davon starten.
    if (powershell && (char === "^" || char === "\\") && (next === "\"" || next === "'")) return null;
    if (char === "\"" && !powershell) {
      HEREDOC_TEXT.lastIndex = i;
      const found = HEREDOC_TEXT.exec(line);
      // Steht die Endmarke schon früher allein in einer Zeile, endet der Text dort, und der Rest läuft.
      if (found && (found[1] || !found[4]) && !(found[3] ?? "").split("\n").some((row) => (found[1] ? row.replace(/^\t+/u, "") : row) === found[2])) {
        open().quoted = true;
        word.value += found[3] ?? "";
        i += found[0].length;
        continue;
      }
    }
    if (char === "\"" || char === "'") { if (!quoted(char)) return null; continue; }
    if (char === "$" && (next === "(" || next === "'" || next === "\"")) return null;
    if (powershell && char === "@" && (next === "'" || next === "\"") && line[i + 2] === "\n") {
      const close = line.indexOf(`\n${next}@`, i + 2);
      const body = line.slice(i + 3, close);
      if (close < 0 || /\n[\u2018-\u201E]@/u.test(body)) return null;
      open().quoted = true;
      word.value += body;
      if (next === "\"" && /[$`]/u.test(body)) word.safe = false;
      if (/[&|<>^]/u.test(body)) word.splits = true;
      i = close + 3;
      continue;
    }
    if (char === "#" && !word) {
      const stop = line.indexOf("\n", i);
      const until = stop < 0 ? line.length : stop;
      tokens.push({ type: "comment", start: i, end: until });
      i = until;
      continue;
    }
    if (char === "<") {
      if (next === "(") return null;
      if (next === "<") {
        HEREDOC.lastIndex = i;
        const found = HEREDOC.exec(line);
        if (!found) return null;
        end();
        const doc = { type: "heredoc", tag: found[2] ?? found[3] ?? found[5], tabs: found[1] === "-", literal: Boolean(found[2] ?? found[3]) || found[4] === "\\" };
        tokens.push(doc);
        waiting.push(doc);
        i += found[0].length;
        continue;
      }
      end();
      redirect("<");
      i += 1;
      continue;
    }
    if (char === ">") {
      if (next === "(") return null;
      // „2>“ und „*>“: Die Zahl davor gehört zur Umleitung.
      if (word && /^(?:\d+|\*)$/u.test(line.slice(word.start, i))) word = null; else end();
      i += 1;
      if (line[i] === ">") i += 1;
      if (line[i] === "|") i += 1;
      const copy = /&(?:\d+|-)/uy;
      copy.lastIndex = i;
      const same = copy.exec(line);
      if (same) { i += same[0].length; continue; }
      if (line[i] === "&") i += 1;
      redirect(">");
      continue;
    }
    if (char === "&" && next === ">") { end(); i += 1; continue; }
    if (char === "&" && next === "&") { sign("&&"); continue; }
    if (char === "|") { sign(next === "|" ? "||" : next === "&" ? "|&" : "|"); continue; }
    if (char === ";") { sign(";"); continue; }
    if (char === "&") {
      // Der Aufrufoperator von PowerShell vor einem Programm ist ein Wort, sonst trennt „&“.
      if (powershell && !word && (tokens.at(-1)?.type ?? "op") === "op") { open().value = "&"; i += 1; end(); } else sign("&");
      continue;
    }
    if (char === "(" || char === "{") {
      const round = char === "(";
      // „x=(…)“ ist eine Liste, „((“ eine Rechnung: beides liest die Shell anders.
      if (!powershell && round && (word?.value.endsWith("=") || (!word && next === "("))) return null;
      if (!word && (powershell || round || /^\s?$/u.test(next ?? ""))) { sign(char); continue; }
      open()[round ? "round" : "curly"] += 1;
      word.value += char;
      i += 1;
      continue;
    }
    if (char === ")" || char === "}") {
      const kind = char === ")" ? "round" : "curly";
      // In Bash ist „}“ mitten in einem Wort oder vor einem anderen Zeichen bloß ein Zeichen.
      const literal = word?.[kind] > 0 || (!powershell && char === "}" && (word || !AFTER_GROUP.test(next ?? "")));
      if (!literal) {
        if (!AFTER_GROUP.test(next ?? "")) return null;
        sign(char);
        continue;
      }
      if (open()[kind] > 0) word[kind] -= 1;
      word.value += char;
      i += 1;
      continue;
    }
    open().value += char;
    if (char === "$") word.safe = false;
    i += 1;
  }
  end();
  return waiting.length ? null : tokens;
}

/** Die Zeile, in der Texte in Anführungszeichen, Heredocs und Kommentare leer sind: was übrig ist, führt die Shell aus. */
function bare(line, tokens) {
  const texts = tokens.filter((token) => token.type === "comment" || (token.type === "word" && token.quoted && token.safe) || (token.type === "heredoc" && token.safe)).sort((a, b) => a.start - b.start);
  let code = "";
  let at = 0;
  for (const { start, end } of texts) {
    code += line.slice(at, start) + " ".repeat(end - start);
    at = end;
  }
  return code + line.slice(at);
}

/** Ob die Zeile etwas tut, wodurch ein genannter Name doch bei einem Programm ankommen kann: eigene Funktion, „$_“, die Ausgabe eines ganzen Blocks, eine Liste von Namen als Eingabe. */
function carriesNames(line, tokens, powershell) {
  const code = bare(line, tokens);
  if (/[\w-]+\s*\(\s*\)\s*\{|(?:^|[\s;&|{(])(?:function|alias|trap|exec|coproc|set-alias|new-alias|nal|sal|import-module|ipmo)(?=[\s;:]|$)|(?:function|alias):|\bPATH\s*=/iu.test(code)) return true;
  if (/(?:^|[;&|({\n])\s*(?:\.|source|eval|iex|invoke-expression)(?=\s)/iu.test(code)) return true;
  if (!powershell && /\$_(?!\w)|\$\{_|!\$|BASH_COMMAND/u.test(code)) return true;
  if (powershell && (/(?:^|\s)-(?:ov|pv|outv\w*|pipelinev\w*)(?=[\s:]|$)|MyInvocation|\$\$/iu.test(code) || /=\s*(?:[&@({]|(?:if|switch|foreach|for|while|do|try)\b)/iu.test(code))) return true;
  if (tokens.some((token) => token.type === "word" && /files0-from|--fromfile/iu.test(token.value))) return true;
  return tokens.some((token, i) => ((token.type === "op" && (token.text === ")" || token.text === "}")) || (token.type === "word" && /^(?:done|fi|esac)$/u.test(token.value)))
    && (tokens[i + 1]?.type === "redirect" || /^\|&?$/u.test(tokens[i + 1]?.text ?? "")));
}

/** Die Aufrufe zwischen den Trennern: { words, redirects, heredocs, after }. */
function segmentsOf(tokens) {
  const list = [];
  const fresh = () => ({ words: [], redirects: [], heredocs: [], after: null });
  let current = fresh();
  let pending = null;
  for (const token of tokens) {
    if (token.type === "word") { if (pending) current.redirects.push({ op: pending, target: token }); else current.words.push(token); pending = null; }
    else if (token.type === "redirect") pending = token.text;
    else if (token.type === "heredoc") current.heredocs.push(token);
    else if (token.type === "op") { current.after = token.text; list.push(current); current = fresh(); pending = null; }
  }
  list.push(current);
  return list;
}

const KEYWORDS = new Set(["&", "if", "then", "else", "elif", "do", "while", "until", "!", "time"]);
/** Programm und Argumente eines Aufrufs; `at` ist die Stelle des Programms. */
function programOf({ words }) {
  let at = 0;
  while (at < words.length && !words[at].quoted && (KEYWORDS.has(words[at].value) || /^[A-Za-z_]\w*=/u.test(words[at].value))) at += 1;
  const word = words[at];
  return { program: word ? (word.safe ? programName(word.value) : word.value) : "", args: words.slice(at + 1), word, at };
}

/** Die Argumente von „harness karte …“, auch über „node …/core/cli.mjs“; sonst null. */
function cardArgs(program, args) {
  const rest = program === "node" && /(?:^|[\\/])core[\\/]cli\.mjs$/u.test(args[0]?.value ?? "") ? args.slice(1) : program === "harness" ? args : [];
  return rest[0]?.value === "karte" ? rest : null;
}

const PRINTS = new Set(["echo", "printf", "write-output", "write-host", "write-error", "write-verbose"]);
// Wohin eine Ausgabe fließen darf: Programme, die aus den Namen darin nie den Inhalt einer Datei machen.
const SINKS = new Set(["head", "tail", "grep", "egrep", "fgrep", "rg", "sort", "uniq", "wc", "cut", "tr", "nl", "cat"]);
const PS_SINKS = new Set(["head", "tail", "grep", "findstr", "select-object", "select", "select-string", "sls", "sort-object", "sort", "measure-object", "measure", "out-string", "out-null", "out-host",
  "format-table", "ft", "format-list", "fl"]);
const PS_WRITERS = new Set(["set-content", "add-content", "out-file"]);
// Bei diesen ist „*“ allein die Wahl aller Eigenschaften, keine Dateien.
const PS_PROPERTIES = new Set(["select-object", "select", "format-table", "ft", "format-list", "fl", "sort-object", "sort", "measure-object", "measure"]);
// In einer solchen Zeile führt nichts aus, was davor in eine Datei geschrieben wurde.
const TEXT_ONLY = new Set(["", "echo", "printf", "write-output", "write-host", "cat", "tee", "mkdir", "new-item", "cd", "set-location", "pushd", "popd", "ls", "dir", "test-path", "wc", "head", "tail",
  "grep", "rg", "set-content", "add-content", "out-file", "out-null", "true", "false", "test", "[", "[[", "fi", "done", "then", "else"]);
const DOCUMENT = /\.(?:md|markdown|txt|log)$/iu;
const GUARDED_FOLDER = /(?:^|[\\/])\.(?:git|accounts|secrets|claude|ssh|aws)[\\/]|rootwork-datenschutz/iu;
const DISCARDED = /^(?:\/dev\/null|\$null|nul)$/iu;
const isDocument = (word) => Boolean(word?.safe) && DOCUMENT.test(word.value) && !GUARDED_FOLDER.test(word.value) && !/[*?]/u.test(word.value);

const GIT_VALUED = /^(?:-C|-c|--git-dir|--work-tree|--namespace)$/u;
const GIT_MESSAGES = new Set(["commit", "tag", "merge", "stash", "notes"]);
const GH_TEXT = ["--body", "-b", "--title", "-t", "--notes", "-n", "--comment", "-c", "--subject", "--search", "-S", "--jq", "-q"];
const CARD_TEXT = ["--titel", "--problem", "--intent", "--goal", "--scope", "--zitat", "--kontext", "--fix", "--risiko", "--getan", "--getestet", "--geprueft", "--offen", "--befund", "--grund", "--text", "--fehlgeschlagen", "--unter"];
// Schalter ohne Wert: Nur hinter ihnen steht sicher das Suchwort.
const SEARCH_SWITCH = /^(?:-[rnilohHEFwxcvqsPIaRzLbTUSNu]+|--(?:recursive|line-number|ignore-case|color(?:=\w+)?|include=.*|exclude=.*|exclude-dir=.*|hidden|no-ignore|fixed-strings|extended-regexp|word-regexp|count|files-with-matches|invert-match|only-matching|quiet|no-filename|with-filename)|--)$/u;
const SEARCHES = new Set(["grep", "egrep", "fgrep", "rg", "ag", "ack"]);
// sed nur mit „-n“ und einem Befehl, der Zeilen zeigt: „/muster/p“, „1,5p“.
const SED_SHOWS = /^(?:\d+(?:,(?:\d+|\$))?|\/(?:[^/\\\n]|\\.)*\/(?:,\/(?:[^/\\\n]|\\.)*\/)?)p$/u;

/** Die Werte dieser Schalter: als eigenes Wort dahinter oder als „--name=wert“; `keep` bleibt davon stehen. */
function valuesOf(args, names, { short = null, attached = null, anyCase = false } = {}) {
  const found = [];
  const known = (name) => names.includes(anyCase ? name.toLowerCase() : name);
  for (let i = 0; i < args.length && args[i].value !== "--"; i += 1) {
    const { value, quoted } = args[i];
    const at = value.indexOf("=");
    if (known(value) || short?.test(value)) { if (args[i + 1]) found.push({ word: args[(i += 1)], keep: "" }); }
    else if (at > 0 && value.startsWith("--") && known(value.slice(0, at))) found.push({ word: args[i], keep: value.slice(0, at + 1) });
    else if (quoted && attached && value.startsWith(attached) && value.length > attached.length) found.push({ word: args[i], keep: attached });
  }
  return found;
}

/** Das Suchwort einer Suche: hinter -e, sonst das erste Wort, vor dem nur Schalter ohne Wert stehen. */
function patternOf(args) {
  const given = valuesOf(args, ["-e", "--regexp"]);
  if (given.length || args.some(({ value }) => /^(?:-f|--file|--files|--type-list)(?:=|$)/u.test(value))) return given;
  const at = args.findIndex(({ value }) => !SEARCH_SWITCH.test(value));
  return at >= 0 && !args[at].value.startsWith("-") ? [{ word: args[at], keep: "" }] : [];
}

/** Die Wörter eines Aufrufs, die nur Text sind. */
function textWords(program, args, name) {
  const all = (words) => words.map((word) => ({ word, keep: "" }));
  // „./echo“ ist ein eigenes Programm, „printf -v“ setzt eine Variable.
  if (PRINTS.has(program)) return /[\\/]/u.test(name) || (program === "printf" && args.some(({ value }) => value.startsWith("-v"))) ? [] : all(args);
  if (SEARCHES.has(program)) return patternOf(args);
  if (program === "select-string" || program === "sls") {
    const given = valuesOf(args, ["-pattern"], { anyCase: true });
    return given.length || !args[0] || args[0].value.startsWith("-") ? given : all([args[0]]);
  }
  if (program === "sed") {
    const script = args.find(({ value }) => !value.startsWith("-"));
    return args.some(({ value }) => value === "-n") && !args.some(({ value }) => /^-[a-z]*[ief]|^--(?:in-place|expression|file)/u.test(value)) && SED_SHOWS.test(script?.value ?? "") ? all([script]) : [];
  }
  if (program === "git") {
    let at = 0;
    while (at < args.length && args[at].value.startsWith("-")) at += GIT_VALUED.test(args[at].value) ? 2 : 1;
    const verb = args[at]?.value;
    const rest = args.slice(at + 1);
    if (GIT_MESSAGES.has(verb)) return valuesOf(rest, ["-m", "--message"], { short: /^-[a-zA-Z]*m$/u, attached: "-m" });
    if (verb === "grep") return patternOf(rest);
    return /^(?:log|shortlog|rev-list)$/u.test(verb ?? "") ? valuesOf(rest, ["--grep", "-S", "-G", "--author"], { attached: "-S" }) : [];
  }
  if (program === "gh") {
    if (args[0]?.value === "search") return all(args.slice(2).filter(({ value }) => !value.startsWith("-")));
    const fields = args[0]?.value !== "api" ? [] : valuesOf(args, ["-f", "--raw-field"]).map(({ word }) => ({ word, keep: /^[\w[\].-]+=/u.exec(word.value)?.[0] ?? "" }));
    return [...valuesOf(args, GH_TEXT), ...fields];
  }
  const card = cardArgs(program, args);
  if (!card) return [];
  const verb = card[1]?.value;
  const dash = card.findIndex(({ value }) => value === "--");
  const steps = dash > 0 && /^(?:anlegen|ergaenzen|unterpunkte)$/u.test(verb) ? card.slice(dash + 1) : [];
  const notes = /^(?:notiz|haken)$/u.test(verb) ? card.slice(3).filter(({ value }, i, rest) => !value.startsWith("-") && !/^--(?:datei|spec)$/u.test(rest[i - 1]?.value ?? "")) : [];
  return [...valuesOf(card, CARD_TEXT), ...all([...steps, ...notes])];
}

/** Ob das Ziel eines Rohrs die Namen nur weiter zeigt und selbst keine Datei dafür öffnet; `after` ist, was hinter dem Aufruf steht. */
function sinks({ program, args }, powershell, after) {
  if (!(powershell ? PS_SINKS : SINKS).has(program)) return false;
  // Ein Block oder ein Ausdruck an einem Filter von PowerShell läuft über alles, was hereinkommt, und „findstr /f:“ öffnet die Dateien, deren Namen es bekommt.
  if (powershell && (after === "(" || after === "{" || args.some((arg) => !arg.safe || arg.value.includes("{")))) return false;
  if (program === "findstr" && args.some(({ value }) => /^[/-]f:/iu.test(value))) return false;
  if (program === "sort") return !args.some(({ value }) => /^(?:-[a-z]*o|--output)/u.test(value));
  return program !== "uniq" || args.filter(({ value }) => !value.startsWith("-")).length < 2;
}

/** Die Stellen der Zeile, die nur Text sind: [{ start, end, put }]. */
function mentionsIn(tokens, powershell) {
  const segments = segmentsOf(tokens);
  const programs = segments.map(programOf);
  const textOnly = programs.every(({ program, args, word }, i) => (program === "git" ? /^(?:add|commit|status|diff|log)$/u.test(args[0]?.value ?? "") : program === "gh" ? /^(?:issue|pr|release|api|label|project)$/u.test(args[0]?.value ?? "")
    : TEXT_ONLY.has(program) || Boolean(cardArgs(program, args)) || (powershell && segments[i].words.length === 1 && Boolean(word?.quoted))));
  /** Ob die Ausgabe des Aufrufs irgendwo landet, wo aus einem Namen darin mehr werden kann. */
  const flows = (index, writers) => {
    for (let at = index; ; at += 1) {
      if (segments[at].redirects.some(({ op, target }) => op !== "<" && !DISCARDED.test(target.value) && !(textOnly && isDocument(target)))) return true;
      if (!/^\|&?$/u.test(segments[at].after ?? "")) return false;
      const next = programs[at + 1];
      if (!sinks(next, powershell, segments[at + 1].after) && !(writers && textOnly && PS_WRITERS.has(next.program) && isDocument(fileTarget(next.args)))) return true;
    }
  };
  const found = tokens.filter(({ type }) => type === "comment").map(({ start, end }) => ({ start, end, put: "" }));
  const blank = ({ word, keep }) => { if (word?.safe && !word.captured && !word.splits) found.push({ start: word.start, end: word.end, put: `${keep}''` }); };
  segments.forEach((segment, i) => {
    const { program, args, word, at } = programs[i];
    if (!word || word.captured) return;
    // „'Text' | Set-Content bericht.md“: In PowerShell ist ein Text am Anfang einer Kette nur ein Wert.
    if (powershell && word.quoted && at === 0 && !args.length) { if (segment.after === "|" && !flows(i, true)) blank({ word, keep: "" }); return; }
    if (/^(?:set-content|add-content|sc|ac)$/u.test(program)) {
      if (textOnly && isDocument(fileTarget(args))) valuesOf(args, ["-value"], { anyCase: true }).forEach(blank);
      return;
    }
    if (flows(i, false)) return;
    textWords(program, args, word.value).forEach(blank);
    for (const doc of segment.heredocs) {
      const fromInput = (program === "git" || program === "gh") && args.some((arg, k) => /^(?:-F|--file|--body-file)$/u.test(arg.value) && args[k + 1]?.value === "-");
      const toFile = (program === "cat" || program === "tee") && args.every((arg) => arg.value.startsWith("-") || isDocument(arg));
      if (doc.safe && (fromInput || toFile)) found.push({ start: doc.start, end: doc.end, put: "" });
    }
  });
  return found;
}

/** Die Datei, in die ein Aufruf von PowerShell schreibt: hinter -Path, -LiteralPath oder -FilePath, sonst das erste Wort. */
function fileTarget(args) {
  return valuesOf(args, ["-path", "-literalpath", "-filepath"], { anyCase: true })[0]?.word ?? (args[0]?.value.startsWith("-") ? undefined : args[0]);
}

/** Die Zeile zerlegt, wenn sicher zu sagen ist, was die Shell liest und dass kein genannter Name weitergereicht wird; sonst null. */
function parse(line, tool) {
  if (!SHELLS.has(tool)) return null;
  const powershell = tool === "PowerShell";
  const text = String(line).replace(/\r\n/gu, "\n");
  const tokens = lex(text, powershell);
  return tokens && !carriesNames(text, tokens, powershell) ? { text, tokens, powershell } : null;
}

/** Ob in diesem Stück ein Anführungszeichen ohne Gegenstück steht, so wie die Sperren zählen: ohne „\\“ davor und ohne Kommentare zu kennen. */
function unpaired(text) {
  let quote = null;
  for (const char of text) {
    if (quote) { if (char === quote) quote = null; }
    else if (char === "\"" || char === "'") quote = char;
  }
  return quote !== null;
}

/** Die Zeile eines Befehls, in der bloße Nennungen leer sind; im Zweifel die Zeile, wie sie ist. `tool` sagt, welche Shell sie liest. */
export function withoutMentions(line, tool) {
  const parsed = parse(line, tool);
  if (!parsed) return line;
  const { text, tokens, powershell } = parsed;
  // Die Sperren zerlegen die Zeile einfacher als dieser Leser. Würde das Ausblenden dabei verschieben, was sie für Text halten, bleibt die Zeile, wie sie ist.
  const read = withoutHeredocs(text);
  const shifts = (token) => (token.type === "comment" || (token.type === "heredoc" && read.includes(text.slice(token.start, token.end)))) && unpaired(text.slice(token.start, token.end));
  if (/\\["']/u.test(text) || tokens.some(shifts)) return line;
  const spans = mentionsIn(tokens, powershell).filter(({ start, end }) => !unpaired(text.slice(start, end))).sort((a, b) => b.start - a.start);
  return spans.length ? spans.reduce((result, { start, end, put }) => result.slice(0, start) + put + result.slice(end), text) : line;
}

// Programme, die nur Namen und Angaben zu Dateien zeigen, nie deren Inhalt. In PowerShell liest „cat“ eine Datei auch aus dem Rohr, darum eigene Listen.
const LISTERS = new Set(["ls", "dir", "test", "[", "[[", "stat", "du", "tree", "realpath", "readlink", "basename", "dirname", "find"]);
const PS_LISTERS = new Set(["ls", "dir", "get-childitem", "gci", "get-item", "gi", "test-path", "resolve-path", "where-object", "where"]);
const PS_FILTERS = new Set([...PS_SINKS].filter((name) => name !== "select-string" && name !== "sls"));
const HARMLESS = new Set([...PRINTS, "", "cd", "for", "fi", "done", "esac", "true", "false", ":"]);
// Mit diesen Schaltern schreibt, löscht oder startet ein solches Programm doch etwas.
const CHANGES = { find: /^-(?:exec|execdir|ok|okdir|delete|fprint|fprintf|fprint0|fls)$/u, tree: /^-[a-zA-Z]*o/u };

/** Ob ein Git-Aufruf nur Namen, Stände und Nachrichten zeigt, nie den Inhalt einer Datei. */
function gitListing(args) {
  let at = 0;
  for (; at < args.length && args[at].value.startsWith("-"); at += GIT_VALUED.test(args[at].value) ? 2 : 1) if (/^(?:-c$|--config)/u.test(args[at].value)) return false;
  const verb = args[at]?.value ?? "";
  const rest = args.slice(at + 1).map((arg) => arg.value);
  if (rest.some((value) => /^--(?:output|ext-diff|textconv)/u.test(value))) return false;
  if (verb === "status") return !rest.some((value) => /^(?:-[a-z]*v[a-z]*|--verbose)$/u.test(value));
  if (/^(?:ls-files|ls-tree|check-ignore|rev-parse)$/u.test(verb)) return true;
  const patch = rest.some((value) => /^(?:-[a-zA-Z]*[puLSGc][\w.,:]*|-U\d*|--patch.*|--cc|--combined|--word-diff.*|--color-words.*|--binary|--full-diff|--unified.*)$/u.test(value));
  if (verb === "log") return !patch;
  const summary = rest.some((value) => /^--(?:name-only|name-status|stat|numstat|shortstat)(?:=|$)/u.test(value));
  return (verb === "diff" || verb === "show") && summary && !patch && !(verb === "show" && rest.some((value) => value.includes(":")));
}

/**
 * Für eine Zeile, die Dateien nur auflistet oder prüft („ls .env“, „test -f .env && echo da“, „git check-ignore .env“): die Wörter, die trotzdem einen Inhalt lesen oder etwas schreiben können
 * (Umleitungen, die Argumente aller anderen Aufrufe). null, wenn die Zeile mehr tut oder nicht sicher zu lesen ist.
 */
export function listingRest(line, tool) {
  const parsed = parse(line, tool);
  if (!parsed) return null;
  const { text, tokens, powershell } = parsed;
  if (tokens.some((token) => token.type === "heredoc" || (token.type === "redirect" && token.text === "<"))) return null;
  // In PowerShell kann ein Block an einem Programm hängen und dort lesen; erlaubt ist nur der Block von „if“, „else“, „try“ und „do“.
  const code = bare(text, tokens);
  if (powershell && [...code.matchAll(/\{/gu)].some(({ index }) => !/(?:\)|\$|\b(?:else|try|finally|do))\s*$/iu.test(code.slice(0, index)))) return null;
  const rest = [];
  let listed = false;
  for (const segment of segmentsOf(tokens)) {
    const { program, args, word, at } = programOf(segment);
    // „[[ 'a[$(…)]' -eq 0 ]]“ führt aus, was in dem Text steht.
    if (segment.words.some((each) => /\$\(|`/u.test(each.value))) return null;
    const read = [...segment.words.slice(0, at), ...segment.redirects.map(({ target }) => target)];
    const lists = word && (program === "git" ? gitListing(args)
      : (powershell ? PS_LISTERS : LISTERS).has(program) && !/[\\/]/u.test(word.value) && !args.some(({ value }) => CHANGES[program]?.test(value)));
    if (lists) listed = true;
    else if (word) {
      if (!HARMLESS.has(program) && !(powershell ? PS_FILTERS : SINKS).has(program)) return null;
      if (program === "findstr" && args.some(({ value }) => /^[/-]f:/iu.test(value))) return null;
      read.push(word, ...args);
    }
    // Ein Wert aus einer Variablen oder einem Muster kann die genannte Datei sein („F=.env; cat $F“, „cat .e*“); „$?“ ist nur der Ausgang.
    if (read.some((each) => /^[A-Za-z_]\w*\+?=/u.test(each.value) || (!each.safe && each.value.replaceAll("$?", "").includes("$")) || (!each.quoted && /[*?[]/u.test(each.value.replaceAll("$?", "")) && !(powershell && each.value === "*" && PS_PROPERTIES.has(program))))) return null;
    rest.push(...read.map((each) => each.value));
  }
  return listed ? rest : null;
}
