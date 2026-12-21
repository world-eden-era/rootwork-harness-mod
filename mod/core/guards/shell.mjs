// Befehlszeilen (Bash und PowerShell) in einzelne Aufrufe zerlegen, damit eine Sperre den Aufruf trifft und nicht den Text, der ihn nur nennt.
// Kopiert aus dem alten Harness (harness-core/freigabe/sperre.mjs, .claude/github-delete-guard.js), ergänzt um Schreibweisen, die dort fehlten.
import fs from "node:fs";
import path from "node:path";

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "pwsh", "powershell", "cmd"]);
const PREFIXES = new Set(["&", "env", "command", "exec", "nohup", "time", "sudo", "call", "start", "winpty", "xargs", "nice", "timeout", "stdbuf", "if", "elif", "then", "else", "while", "until", "do", "!"]);
const CD_PROGRAMS = new Set(["cd", "chdir", "set-location", "sl", "pushd"]);

/** Die Antwort einer Sperre nach ihrer Stufe: „aus“ schweigt, „hinweis“ sagt es nur, „sperre“ hält an. */
export const answer = (level, text) => (level === "aus" ? null : level === "hinweis" ? { hint: text } : { block: text });

export const programName = (word) => String(word || "").replaceAll("\\", "/").split("/").pop().replace(/\.(?:exe|cmd|bat)$/iu, "").toLowerCase();

// Ein Text, den ein Befehl nur weitergibt (Heredoc, Here-String), ist kein Befehl; außer eine Shell liest ihn.
function withoutHeredocs(text) {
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

// Zerlegt an ; & && | || Zeilenumbrüchen und Blockklammern außerhalb von Anführungszeichen; Anführungszeichen fallen weg.
// `&` allein vor einem Programm ist der Aufrufoperator von PowerShell und bleibt Wort; `2>&1` und `&>` gehören zum Wort.
function split(input) {
  const text = withoutHeredocs(String(input).replace(/\r\n/gu, "\n")).replace(/[\\`]\n/gu, " ").replaceAll("$(", ";(").trim();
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

// Aufrufoperator, Zuweisungen und Hüllen vor dem Programm (`sudo`, `env -u X`, `timeout 30`) weg.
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
    } else break;
  }
  return words.slice(i);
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

/** Alle Aufrufe einer Befehlszeile in der Reihenfolge ihres Auftretens: { program, words, cwd, redirects }. `words` beginnt beim Programm; `cwd` folgt jedem `cd` davor. Eine Umleitung ohne Programm steht mit leerem `program` da. */
export function commands(line, cwd = process.cwd(), depth = 0, found = []) {
  let dir = path.resolve(cwd);
  for (const raw of split(line)) {
    const plain = withoutRedirects(raw);
    const words = core(plain.words);
    const target = words.length ? cdTarget(words) : null;
    if (target !== null) { dir = path.resolve(dir, target); continue; }
    const program = words.length ? programName(words[0]) : "";
    const nested = words.length && depth < 4 ? inner(program, words) : null;
    if (nested) commands(nested, dir, depth + 1, found);
    if (words.length && !nested) found.push({ program, words, cwd: dir, redirects: plain.targets });
    else if (plain.targets.length) found.push({ program: "", words: [], cwd: dir, redirects: plain.targets });
  }
  return found;
}

/** Der ausgecheckte Zweig eines Ordners, ohne Git zu starten; null bei losgelöstem Stand oder ohne Repo. */
export function currentBranch(cwd) {
  try {
    for (let directory = path.resolve(cwd); ; directory = path.dirname(directory)) {
      const marker = path.join(directory, ".git");
      if (fs.existsSync(marker)) {
        let gitDir = marker;
        if (fs.statSync(marker).isFile()) {
          const target = /^gitdir:\s*(.+)$/mu.exec(fs.readFileSync(marker, "utf8"))?.[1]?.trim();
          if (!target) return null;
          gitDir = path.resolve(directory, target);
        }
        return /^ref:\s*refs\/heads\/(.+)$/u.exec(fs.readFileSync(path.join(gitDir, "HEAD"), "utf8").trim())?.[1] ?? null;
      }
      if (path.dirname(directory) === directory) return null;
    }
  } catch { return null; }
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
export function readPush({ program, words, cwd }) {
  if (program !== "git") return null;
  let dir = cwd;
  let i = 1;
  while (i < words.length) {
    const word = words[i];
    if (word === "-C") { dir = path.resolve(dir, words[i + 1] ?? ""); i += 2; }
    else if (word === "-c" || word === "--git-dir" || word === "--work-tree" || word === "--namespace") i += 2;
    else if (word.startsWith("-")) i += 1;
    else break;
  }
  if (words[i] !== "push") return null;
  const flags = []; const positional = [];
  let afterOptions = false; let repoOption = null;
  for (i += 1; i < words.length; i += 1) {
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
    deletesAll: has("--delete") || short("d"),
    deletes: has("--delete", "--mirror", "--prune") || short("d"),
    forces: has("--force", "--force-with-lease", "--force-if-includes") || short("f"),
    dryRun: has("--dry-run") || short("n"),
  };
}
