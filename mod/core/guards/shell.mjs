// Befehlszeilen (Bash und PowerShell) in einzelne Aufrufe zerlegen, damit eine Sperre den Aufruf trifft und nicht den Text, der ihn nur nennt.
// Kopiert aus dem alten Harness (harness-core/freigabe/sperre.mjs, .claude/github-delete-guard.js), ergänzt um Schreibweisen, die dort fehlten.
import fs from "node:fs";
import path from "node:path";

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "pwsh", "powershell", "cmd"]);
const PREFIXES = new Set(["&", "env", "command", "exec", "nohup", "time", "sudo", "call", "start", "winpty", "xargs", "nice", "timeout", "stdbuf", "if", "elif", "then", "else", "while", "until", "do", "!"]);
// Programme, die ein anderes Programm holen und starten: npx vercel, pnpm dlx vercel, npm exec -- vercel.
const RUNNERS = new Set(["npx", "pnpx", "bunx"]);
const RUNS_WITH = { npm: ["exec", "x"], pnpm: ["dlx", "exec"], yarn: ["dlx", "exec"], bun: ["x"] };
const SETS_VARIABLE = new Set(["export", "set", "setx", "declare", "typeset", "local", "readonly"]);
const CD_PROGRAMS = new Set(["cd", "chdir", "set-location", "sl", "pushd"]);

/** Die Antwort einer Sperre nach ihrer Stufe: „aus“ schweigt, „hinweis“ sagt es nur, „sperre“ hält an. */
export const answer = (level, text) => (level === "aus" ? null : level === "hinweis" ? { hint: text } : { block: text });

export const programName = (word) => String(word || "").replaceAll("\\", "/").split("/").pop().replace(/(?<=.)@[\w.^~-]+$/u, "").replace(/\.(?:exe|cmd|bat)$/iu, "").toLowerCase();

// Ein Text, den ein Befehl nur weitergibt (Heredoc, Here-String), ist kein Befehl; außer eine Shell liest ihn.
export function withoutHeredocs(text) {
  const lines = text.replace(/@(["'])\n[\s\S]*?\n\1@/gu, "''").split("\n");
  const kept = [];
  let waiting = [];
  for (const line of lines) {
    if (waiting.length) {
      if (line.trim() === waiting[0]) waiting.shift();
      continue;
    }
    kept.push(line);
    if (/(?:^|[;&|]\s*)(?:bash|sh|zsh|dash|pwsh|powershell)(?:\.exe)?\s[^;&|]*<</iu.test(line)) continue;
    waiting = [...line.matchAll(/(?<!<)<<-?\s*(["']?)([A-Za-z_]\w*)\1/gu)].map((match) => match[2]);
  }
  return kept.join("\n");
}

/** Steht für einen Wert, den erst ein Befehl liefert (`X=$(git …)`). */
const OUTPUT = "\0";

// Zerlegt an ; & && | || Zeilenumbrüchen und Blockklammern außerhalb von Anführungszeichen; Anführungszeichen fallen weg.
// `&` allein vor einem Programm ist der Aufrufoperator von PowerShell und bleibt Wort; `2>&1` und `&>` gehören zum Wort.
function split(input) {
  const text = withoutHeredocs(String(input).replace(/\r\n/gu, "\n")).replace(/[\\`]\n/gu, " ").replace(/(?<![^\s;&|({])((?:\$env:)?[A-Za-z_]\w*=)\$\(/gu, `$1${OUTPUT};(`).replaceAll("$(", ";(").trim();
  const parts = [];
  let words = []; let word = null; let quote = null;
  const endWord = () => { if (word !== null) { words.push(word); word = null; } };
  const endPart = () => { endWord(); if (words.length) parts.push(words); words = []; };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (quote) {
      if (char === quote) quote = null; else word += char;
    } else if (char === "'" || char === "\"") {
      quote = char;
      word ??= "";
    } else if (char === "&") {
      if (next === "&") { endPart(); i += 1; }
      else if (word !== null && /[<>]$/u.test(word)) word += char;
      else if (word === null && next === ">") word = char;
      else if (word === null && !words.length && next !== undefined && /\s/u.test(next)) words.push("&");
      else endPart();
    } else if (char === "|" || char === ";" || char === "\n" || char === "\r") endPart();
    else if ((char === "{" || char === "(") && word === null) endPart();
    else if (char === "}" && /\{[^}]*$/u.test(word ?? "")) word += char; // @{u}, {a,b}
    else if ((char === "}" || char === ")") && /^[\s;&|)}]?$/u.test(next ?? "")) endPart();
    else if (/\s/u.test(char)) endWord();
    else word = (word ?? "") + char;
  }
  endPart();
  return parts;
}

// Umleitungen (2>&1, >/dev/null, > datei) gehören nicht zu den Argumenten; ihre Ziele werden gesammelt.
function withoutRedirects(words) {
  const result = []; const targets = [];
  for (let i = 0; i < words.length; i += 1) {
    const redirect = /^(?:\d*|&)>>?(.*)$/u.exec(words[i]);
    if (!redirect) result.push(words[i]);
    else {
      const target = redirect[1] || words[(i += 1)] || "";
      if (target && !target.startsWith("&")) targets.push(target);
    }
  }
  return { words: result, targets };
}

// Aufrufoperator, Zuweisungen und Hüllen vor dem Programm (`sudo`, `env -u X`, `timeout 30`, `npx`) weg: { words, before }.
function core(words) {
  let i = 0;
  while (i < words.length) {
    const name = programName(words[i]);
    if (/^(?:\$env:)?[A-Za-z_]\w*=/u.test(words[i])) i += 1;
    else if (/^\$[\w:]+$/u.test(words[i]) && words[i + 1] === "=") i += 2;
    else if (PREFIXES.has(name)) {
      i += 1;
      while (name !== "&" && i < words.length && words[i].startsWith("-")) i += name === "env" && /^(?:-u|--unset|-C|-S)$/u.test(words[i]) ? 2 : 1;
      if (name === "timeout" && /^\d/u.test(words[i] ?? "")) i += 1;
    } else if (RUNNERS.has(name) || RUNS_WITH[name]?.includes(words[i + 1])) {
      i += RUNNERS.has(name) ? 1 : 2;
      while (i < words.length && words[i].startsWith("-")) i += /^(?:-p|--package|-w|--workspace)$/u.test(words[i]) ? 2 : 1;
    } else break;
  }
  return { words: words.slice(i), before: words.slice(0, i) };
}

function cdTarget(words) {
  if (!CD_PROGRAMS.has(programName(words[0]))) return null;
  const rest = words.slice(1).filter((word) => !/^(?:-path|-literalpath|\/d)$/iu.test(word));
  return rest.length === 1 ? rest[0] : null;
}

// Der Text, den eine verschachtelte Shell ausführt, oder null.
function inner(program, words) {
  if (program === "eval" || program === "invoke-expression" || program === "iex") return words.slice(1).filter((word) => !/^-command$/iu.test(word)).join(" ");
  if (program === "start-process" || program === "saps") {
    const rest = [];
    for (let i = 1; i < words.length; i += 1) {
      if (/^-(?:workingdirectory|windowstyle|verb|credential|redirect\w+)$/iu.test(words[i])) i += 1;
      else if (!/^-(?:filepath|argumentlist|args|nonewwindow|wait|passthru|loaduserprofile)$/iu.test(words[i])) rest.push(words[i].replaceAll(",", " "));
    }
    return rest.join(" ");
  }
  if (!SHELLS.has(program)) return null;
  const powershell = program === "pwsh" || program === "powershell";
  const flag = powershell ? /^-(?:c|com\w*|e|ec|en\w*)$/iu : program === "cmd" ? /^\/[ck]$/iu : /^-[a-z]*c[a-z]*$/iu;
  const at = words.findIndex((word, i) => i > 0 && flag.test(word));
  if (at > 0 && words[at + 1] !== undefined) {
    if (powershell && /^-(?:e|ec|en\w*)$/iu.test(words[at])) return Buffer.from(words[at + 1], "base64").toString("utf16le");
    return words.slice(at + 1).join(" ");
  }
  const last = words.at(-1);
  return powershell && words.length > 1 && /\s/u.test(last) ? last : null;
}

/** Ein Pfad, wie Bash ihn unter Windows schreibt (/c/Ordner), als Pfad, den Node versteht. */
export const nativePath = (word) => (process.platform === "win32" ? word.replace(/^\/([a-z])(?=\/|$)/iu, (_, drive) => `${drive.toUpperCase()}:`) : word);

/** Programme, die nur ihr Ziel ändern und den Rest lesen. */
export const COPIES = new Set(["cp", "copy", "copy-item", "cpi", "install"]);
export const MOVES = new Set(["mv", "move", "move-item", "mi"]);
const LAST_IS_TARGET = new Set([...COPIES, ...MOVES]);
const WRITES_PATH = new Set(["set-content", "add-content", "clear-content", "out-file", "new-item", "tee-object", "sc", "ac", "clc", "ni"]);
/** Die Dateien, in die ein Aufruf aus `commands` schreibt, als ganze Pfade. Ein Ziel, das erst beim Lauf feststeht ($DATEI), fehlt. */
export function writtenFiles({ program, words, cwd, redirects }) {
  const plain = words.slice(1).filter((word) => !word.startsWith("-"));
  const flag = (pattern) => { const at = words.findIndex((word) => pattern.test(word)); return at > 0 ? words[at + 1] : undefined; };
  const found = [...redirects];
  if (program === "tee" || program === "touch") found.push(...plain);
  else if ((program === "sed" || program === "perl") && words.some((word) => /^-[a-z]*i/u.test(word) || word.startsWith("--in-place"))) found.push(plain.at(-1));
  else if (LAST_IS_TARGET.has(program)) found.push(flag(/^-dest/iu) ?? plain.at(-1));
  else if (WRITES_PATH.has(program)) found.push(flag(/^-(?:path|literalpath|filepath)$/iu) ?? plain[0]);
  return found.filter((word) => word && !/[$`%*?]|^(?:nul|\/dev\/\w+)$/iu.test(word)).map((word) => path.resolve(cwd, nativePath(word)));
}

const GIT_VALUE_FLAGS = /^(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env)$/u;
const PRINTS = new Set(["echo", "printf", "write-output", "write-host", "write-error", "write-verbose"]);
const SEARCHES = new Set(["grep", "egrep", "fgrep", "rg", "ag", "ack", "findstr", "select-string", "sls", "sed", "awk", "jq", "tr"]);
const RUNS_TEXT = new Set(["node", "python", "python3", "py", "perl", "ruby", "deno", "bun", "awk", "sed", "osascript"]);
const TEXT_FLAG = /^(?:-m|--message|-t|--title|-b|--body|-n|--notes|--reason|-c|--comment|--subject|--titel|--text|--wort|-pattern)$/iu;
/**
 * Die Wörter eines Aufrufs, die eine Datei nennen können, dazu die Ziele seiner Umleitungen und seine Zuweisungen. Weg fällt, was nur Text ist: ausgegebener Text, Sätze, das Suchwort von grep,
 * Nachrichten (-m, --body). Ein Programmtext (node -e) bleibt ganz, denn er kann eine Datei öffnen.
 */
export function fileWords({ program, words, before = [], redirects = [] }) {
  const code = RUNS_TEXT.has(program) || !program;
  let pattern = SEARCHES.has(program) && !code && !words.some((word) => /^(?:-e|-f|--regexp|--file|-pattern)$/iu.test(word));
  const kept = PRINTS.has(program) ? [] : words.slice(1).filter((word, i) => {
    if (word.startsWith("-") && !word.includes("=")) return false;
    if (code) return true;
    if (TEXT_FLAG.test(words[i]) || /^(?:-e|--regexp)$/u.test(words[i])) return false;
    if (pattern) { pattern = false; return false; }
    return !/\s/u.test(word) || /[\\/]/u.test(word);
  });
  return [...before, words[0] ?? "", ...kept, ...redirects];
}

/** Wo ein Git-Aufruf arbeitet und an welcher Stelle sein Verb steht: { dir, at }. Es zählen -C, --git-dir und GIT_DIR davor. */
export function gitCall({ words, cwd, before = [] }) {
  let dir = cwd; let at = 1;
  let own = before.map((word) => /^GIT_DIR=(.+)$/u.exec(word)?.[1]).find(Boolean);
  for (; at < words.length && words[at].startsWith("-"); at += GIT_VALUE_FLAGS.test(words[at]) ? 2 : 1) {
    if (words[at] === "-C") dir = path.resolve(dir, nativePath(words[at + 1] ?? ""));
    else if (/^--git-dir(?:=|$)/u.test(words[at])) own = words[at].slice("--git-dir=".length) || words[at + 1];
  }
  if (own) dir = path.resolve(dir, nativePath(own));
  return { dir: own && path.basename(dir) === ".git" ? path.dirname(dir) : dir, at };
}
export const gitFolder = (command) => gitCall(command).dir;

/** Der Zweig, auf den `git checkout` oder `git switch` wechselt: undefined, wenn der Aufruf nicht wechselt; null, wenn er nicht dasteht; leer ohne Zweig (--detach). */
function switchesTo([verb, ...rest], dir) {
  if (verb !== "checkout" && verb !== "switch") return undefined;
  const made = rest.findIndex((word) => /^(?:-[bBcC]|--create|--force-create|--orphan)$/u.test(word));
  if (made >= 0) return rest[made + 1] ?? null;
  const plain = rest.filter((word) => word === "-" || !word.startsWith("-"));
  // „git checkout main datei“ holt nur eine Datei.
  if (plain.length !== 1 || rest.includes("--") || (verb === "checkout" && fs.existsSync(path.join(dir, plain[0])))) return undefined;
  if (rest.some((word) => word === "--detach" || word === "-d")) return "";
  if (plain[0] === "-" || /[$`]/u.test(plain[0])) return null;
  return rest.some((word) => word === "-t" || word === "--track") ? plain[0].replace(/^[^/]+\//u, "") : plain[0];
}
/** Trägt an jedem Git-Aufruf `branch` ein, wenn dieselbe Zeile davor den Zweig wechselt: „git switch main && git merge x“. */
export function followBranches(list) {
  const now = new Map();
  return list.map((command) => {
    if (command.program !== "git") return command;
    const { dir, at } = gitCall(command);
    const repo = gitDirOf(dir) ?? dir;
    const seen = now.has(repo) ? { ...command, branch: now.get(repo) } : command;
    const target = switchesTo(command.words.slice(at), dir);
    if (target !== undefined) now.set(repo, target);
    return seen;
  });
}
/** Der Zweig, auf dem ein Git-Aufruf aus `followBranches` läuft. */
export const branchOf = (command) => ("branch" in command ? command.branch : currentBranch(gitFolder(command)));

/** `gh …` gelesen: die Wörter ohne Schalter und je Schalter sein Wert (null: fehlt); null, wenn es kein gh ist. `valued`: Schalter, denen ein Wert folgt. */
export function readGh({ program, words }, valued) {
  if (program !== "gh") return null;
  const rest = words.slice(1);
  const takes = new Set(["-R", "--repo", "--hostname", ...valued]);
  const flag = (...names) => {
    const at = rest.findIndex((word) => names.includes(word.split("=")[0]));
    if (at >= 0) return rest[at].startsWith("--") && rest[at].includes("=") ? rest[at].slice(rest[at].indexOf("=") + 1) : rest[at + 1] ?? "";
    const short = names.filter((name) => /^-[A-Za-z]$/u.test(name)).map((name) => rest.find((word) => word.startsWith(name) && word.length > 2)?.slice(2)).find(Boolean);
    return short ?? null;
  };
  return { verbs: rest.filter((word, i) => !word.startsWith("-") && !takes.has(rest[i - 1])), flag, has: (...names) => rest.some((word) => names.includes(word)), rest };
}

const API_FLAGS = ["-X", "--method", "-f", "-F", "--field", "--raw-field", "-H", "--header", "-q", "--jq", "-t", "--template", "--input", "-p", "--preview", "--cache"];
const HTTP = new Set(["curl", "wget", "http", "https", "xh", "invoke-restmethod", "irm", "invoke-webrequest", "iwr"]);
const GITHUB_API = /^(?:--url=)?https?:\/\/api\.github\.com\//iu;
const METHOD = /^(?:-[a-z]*X|--?(?:request|method)[=:])?(GET|POST|PUT|PATCH|DELETE)$/iu;
/** Ein Aufruf der Schnittstelle von GitHub, über `gh api` oder ein Programm wie curl: { method, path, text }; sonst null. */
export function readApi(command) {
  const { program, words } = command;
  const call = readGh(command, API_FLAGS);
  const address = call ? (call.verbs[0] === "api" ? call.verbs[1] : null) : HTTP.has(program) ? words.find((word) => GITHUB_API.test(word)) : null;
  if (!address) return null;
  const sends = words.some((word) => (call ? /^(?:-f|-F|--field|--raw-field|--input)/u : /^(?:-d|--data|--json|-F|--form|--post|--body|-body)/iu).test(word));
  const method = call ? call.flag("-X", "--method") : words.map((word) => METHOD.exec(word)?.[1]).find(Boolean);
  return { method: (method || (sends ? "POST" : "GET")).toUpperCase(), path: address.replace(GITHUB_API, "").replace(/^\/|\?.*$/gu, ""), text: words.join(" ") };
}

/** Ob eine Anfrage an GraphQL nur fragt: Sie steht im Aufruf, beginnt mit „query“ oder „{“, und nirgends steht „mutation“. `text`: die Wörter des Aufrufs. */
export const onlyAsks = (text) => /(?:^|\s)query=\s*(?:query\b|\{)/u.test(text) && !/\bmutation\b|(?:^|\s)--input\b/u.test(text);

// Schalter, mit denen curl oder Invoke-RestMethod nichts mitschickt; jeder andere zählt als Senden.
const CURL_QUIET = /^(?:-[sSLfiIkvOGn]+o?|-[HoAumwcbe]|-X(?:GET)?|--(?:silent|show-error|location|fail|fail-with-body|include|head|verbose|header|output|remote-name|user-agent|user|max-time|connect-timeout|write-out|get|compressed|retry|request|insecure|url)(?:=.*)?)$/u;
const PS_QUIET = /^-(?:uri|method|headers|usebasicparsing|outfile|timeoutsec|useragent|contenttype|authentication|token|erroraction|passthru|skipcertificatecheck|maximumretrycount)(?::.*)?$/iu;
/** Ob ein Aufruf über curl oder Invoke-RestMethod nur holt: jede Angabe der Methode ist GET, und kein Schalter schickt etwas mit. */
export function onlyGets(command) {
  const { program, words } = command;
  const quiet = program === "curl" ? CURL_QUIET : /^(?:irm|iwr|invoke-restmethod|invoke-webrequest)$/u.test(program) ? PS_QUIET : null;
  return Boolean(quiet) && readApi(command)?.method === "GET" && words.slice(1).every((word) => (!word.startsWith("-") || quiet.test(word)) && (METHOD.exec(word)?.[1] ?? "GET").toUpperCase() === "GET");
}

const SHOWS = new Set(["echo", "printf", "write-output", "write-host", "grep", "egrep", "fgrep", "rg", "findstr", "select-string", "sls", "cat", "head", "tail", "get-content", "gc", "ls", "dir", "get-childitem", "gci"]);
/** Ob in den Wörtern eines Aufrufs etwas steckt, das selbst läuft: „$(…)“, „<(…)“, ein Block oder ein Gravis. */
export const runsInside = ({ words }) => words.some((word) => /[`{]|\$\(|[<>;]\(/u.test(word));
/** Ob ein Aufruf nur zeigt oder sucht und seine Zeile die Ausgabe an niemanden weitergibt: Dann sind seine Wörter bloß Text. */
export const onlyShows = ({ program }, line) => SHOWS.has(program) && !/[|>`(){}$]|\b(?:iex|invoke-expression|eval|source)\b/iu.test(line);

/**
 * Setzt ein, was dieselbe Zeile vorher zugewiesen hat (G=git; $G push); alles andere bleibt stehen, wie es da steht. Was erst ein Befehl liefert, fehlt; nur vor einem Doppelpunkt bleibt der
 * Name stehen: „git push origin $SHA:main“ lädt einen Stand hoch, „:main“ löschte den Zweig.
 */
const filled = (word, vars) => word.replace(/\$(?:\{(?:env:)?(\w+)\}|(?:env:)?(\w+))/giu, (whole, braced, bare, at) => {
  const value = vars.get((braced ?? bare).toLowerCase());
  return value !== OUTPUT ? value ?? whole : at === 0 && word[whole.length] === ":" ? whole : "";
});
function remember(vars, { words, before }) {
  for (const word of [...before, ...(SETS_VARIABLE.has(programName(words[0])) ? words.slice(1) : [])]) {
    const given = /^(?:\$env:)?([A-Za-z_]\w*)=(.*)$/su.exec(word);
    if (given) vars.set(given[1].toLowerCase(), /^;\(.*\)$/su.test(given[2]) ? OUTPUT : given[2]);
  }
  // In PowerShell steht der Befehl ohne Klammern da: „$sha = git rev-parse HEAD“.
  if (before.at(-1) === "=") vars.set(before.at(-2).replace(/^\$(?:env:)?/iu, "").toLowerCase(), programName(words[0]) === "git" && words.length > 1 ? OUTPUT : words.join(" "));
}

/** Der Kopf einer Schleife: { name, values }, oder null. PowerShell schreibt „foreach ($f in a, b)“, davon bleibt „$f in a,b“. */
function loopHead(part) {
  const words = part[0] === "do" || part[0] === "then" ? part.slice(1) : part;
  if (words[0] === "for" && words[2] === "in") return { name: words[1], values: words.slice(3) };
  return /^\$\w+$/u.test(words[0] ?? "") && words[1] === "in" ? { name: words[0].slice(1), values: words.slice(2).flatMap((word) => word.replace(/^@?\(/u, "").split(",")).filter(Boolean) } : null;
}
/** Rollt Schleifen auf: Der Körper steht je Wert einmal da, davor die Zuweisung. Stehen die Werte erst beim Lauf fest, bleibt er, wie er ist. */
function unrolled(parts) {
  const at = parts.findIndex((part) => loopHead(part)?.values.length);
  if (at < 0) return parts;
  const { name, values } = loopHead(parts[at]);
  let end = at + 1;
  for (let depth = 1; end < parts.length; end += 1) {
    if (parts[end].slice(0, 2).some((word) => /^(?:for|while|until|select)$/u.test(word))) depth += 1;
    if (parts[end][0] === "done" && (depth -= 1) === 0) break;
  }
  const body = parts.slice(at + 1, end);
  return [...parts.slice(0, at), ["for", ...parts[at]], ...values.slice(0, 50).flatMap((value) => [[`${name}=${value}`], ...unrolled(body)]), ...unrolled(parts.slice(end))];
}

/**
 * Alle Aufrufe einer Befehlszeile in der Reihenfolge ihres Auftretens: { program, words, before, cwd, redirects }. `words` beginnt beim Programm, `before` ist, was davor stand (Zuweisungen,
 * Hüllen); `cwd` folgt jedem `cd` davor. Eine Zuweisung oder Umleitung ohne Programm steht mit leerem `program` da.
 */
export function commands(line, cwd = process.cwd(), depth = 0, found = [], vars = new Map()) {
  let dir = path.resolve(cwd);
  for (const given of unrolled(split(line))) {
    const raw = given.map((word) => filled(word, vars));
    // Eine Variable vor allen Argumenten kann Programm und Schalter zusammen enthalten.
    const first = raw[0] === "&" ? 1 : 0;
    if (raw[first] !== given[first] && /^\$/u.test(given[first])) raw.splice(first, 1, ...raw[first].split(/\s+/u).filter(Boolean));
    const plain = withoutRedirects(raw);
    const read = core(plain.words);
    remember(vars, read);
    const [words, before] = [read.words, read.before].map((list) => list.map((word) => word.replaceAll(OUTPUT, "")));
    const target = words.length ? cdTarget(words) : null;
    if (target !== null) { dir = path.resolve(dir, nativePath(target)); continue; }
    const program = words.length ? programName(words[0]) : "";
    const nested = words.length && depth < 4 ? inner(program, words) : null;
    if (nested) commands(nested, dir, depth + 1, found, vars);
    if (words.length && !nested) found.push({ program, words, before, cwd: dir, redirects: plain.targets });
    else if (before.length || plain.targets.length) found.push({ program: "", words: [], before, cwd: dir, redirects: plain.targets });
  }
  return found;
}

const GIT_OWN = new Set(`add am apply archive bisect blame branch bundle cat-file check-ignore checkout cherry cherry-pick clean clone commit config describe diff difftool fetch filter-branch
  for-each-ref format-patch fsck gc grep help init lfs log ls-files ls-remote ls-tree maintenance merge merge-base mergetool mv notes pull push range-diff rebase reflog remote rerere reset restore
  rev-list rev-parse revert rm shortlog show show-ref sparse-checkout stash status submodule subtree switch symbolic-ref tag update-index update-ref version worktree`.split(/\s+/u));

/** Löst Kurznamen von Git auf: „git hoch“ ist ein Push, wenn `alias.hoch` push heißt, auch wenn erst dieselbe Zeile das festlegt. `lookup(ordner, name)` liest einen eingetragenen. */
export async function withAliases(list, lookup) {
  const own = new Map();
  const result = [];
  for (const command of list) {
    const { words } = command;
    const { at, dir } = command.program === "git" ? gitCall(command) : { at: 1, dir: command.cwd };
    const verb = command.program === "git" ? words[at] : undefined;
    const set = verb === "config" ? words.findIndex((word) => /^alias\.\S/iu.test(word)) : -1;
    if (set > 0 && words[set + 1]) own.set(words[set].slice(6).toLowerCase(), words.slice(set + 1).join(" "));
    if (!verb || GIT_OWN.has(verb)) { result.push(command); continue; }
    const inline = words.slice(1, at).map((word) => /^alias\.([^=]+)=(.+)$/isu.exec(word)).find((match) => match?.[1].toLowerCase() === verb.toLowerCase())?.[2];
    const meant = inline ?? own.get(verb.toLowerCase()) ?? await lookup(dir, verb);
    if (!meant) result.push(command);
    else if (meant.startsWith("!")) result.push(...commands([meant.slice(1), ...words.slice(at + 1)].join(" "), command.cwd));
    else result.push({ ...command, words: [...words.slice(0, at), ...meant.split(/\s+/u), ...words.slice(at + 1)] });
  }
  return result;
}

/** Der Git-Ordner, der für `cwd` gilt, ohne Git zu starten, oder null. */
function gitDirOf(cwd) {
  try {
    for (let directory = path.resolve(cwd); ; directory = path.dirname(directory)) {
      const marker = path.join(directory, ".git");
      if (fs.existsSync(marker)) {
        if (!fs.statSync(marker).isFile()) return marker;
        const target = /^gitdir:\s*(.+)$/mu.exec(fs.readFileSync(marker, "utf8"))?.[1]?.trim();
        return target ? path.resolve(directory, target) : null;
      }
      // Der Ordner ist selbst ein Git-Ordner (--git-dir, ein Repo ohne Arbeitsordner).
      if (fs.existsSync(path.join(directory, "HEAD")) && fs.existsSync(path.join(directory, "refs"))) return directory;
      if (path.dirname(directory) === directory) return null;
    }
  } catch { return null; }
}
/** Der ausgecheckte Zweig eines Ordners, ohne Git zu starten; null bei losgelöstem Stand oder ohne Repo. */
export function currentBranch(cwd) {
  const own = gitDirOf(cwd);
  try { return own && (/^ref:\s*refs\/heads\/(.+)$/u.exec(fs.readFileSync(path.join(own, "HEAD"), "utf8").trim())?.[1] ?? null); } catch { return null; }
}

// Alle langen Optionen von `git push`; git nimmt jede eindeutige Abkürzung (--mir, --del).
const PUSH_LONG_FLAGS = [
  "--verbose", "--quiet", "--repo", "--all", "--branches", "--mirror", "--delete", "--tags", "--dry-run", "--porcelain",
  "--force", "--force-with-lease", "--force-if-includes", "--recurse-submodules", "--thin", "--receive-pack", "--exec",
  "--set-upstream", "--progress", "--prune", "--verify", "--follow-tags", "--signed", "--atomic", "--push-option", "--ipv4", "--ipv6",
  "--no-verify", "--no-follow-tags", "--no-thin", "--no-progress", "--no-recurse-submodules", "--no-signed", "--no-atomic", "--no-force-with-lease",
  "--no-force-if-includes", "--no-prune", "--no-mirror",
];
const VALUE_FLAGS = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

function expandFlag(word) {
  if (!word.startsWith("--") || word.length < 3) return word;
  const [name, ...value] = word.split("=");
  if (PUSH_LONG_FLAGS.includes(name)) return word;
  const matches = PUSH_LONG_FLAGS.filter((flag) => flag.startsWith(name));
  return matches.length === 1 ? [matches[0], ...value].join("=") : word;
}

/** `git [-C d] [-c k=v] push ARGS` gelesen: Ordner, Remote, Refspecs und was der Aufruf tut; null, wenn es kein Push ist. */
export function readPush(command) {
  const { program, words } = command;
  if (program !== "git") return null;
  const { dir, at } = gitCall(command);
  if (words[at] !== "push") return null;
  const flags = []; const positional = [];
  let afterOptions = false; let repoOption = null;
  for (let i = at + 1; i < words.length; i += 1) {
    const word = words[i];
    if (!afterOptions && word === "--") afterOptions = true;
    else if (!afterOptions && word.startsWith("-")) {
      const flag = expandFlag(word);
      flags.push(flag);
      if (flag.startsWith("--repo")) repoOption = flag.includes("=") ? flag.slice(flag.indexOf("=") + 1) : words[i + 1] ?? null;
      if (VALUE_FLAGS.has(flag)) i += 1;
    } else positional.push(word);
  }
  const has = (...names) => flags.some((flag) => names.includes(flag.split("=")[0]));
  const short = (letter) => flags.some((flag) => /^-[A-Za-z]+$/u.test(flag) && flag.includes(letter));
  return {
    dir,
    remote: repoOption ?? positional[0] ?? null,
    refspecs: repoOption === null ? positional.slice(1) : positional,
    all: has("--all", "--branches", "--mirror"),
    tagsOnly: has("--tags"),
    followTags: has("--follow-tags"),
    deletesAll: has("--delete") || short("d"),
    deletes: has("--delete", "--mirror", "--prune") || short("d"),
    forces: has("--force", "--force-with-lease", "--force-if-includes") || short("f"),
    dryRun: has("--dry-run") || short("n"),
  };
}
