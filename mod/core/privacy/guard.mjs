// Datenschutz vor jedem Werkzeugaufruf: Erreicht ein Aufruf eine geschützte Quelle (Werkzeugname, Befehlstext oder Pfad) und steht der Prozess nicht
// unter der Anmeldung der Firma, wird er gesperrt; alles andere bleibt ohne Ausgabe frei. Schreiben in die Liste ist für jeden Prozess gesperrt, und ein
// claude, dem ein Befehl selbst den Schalter oder die Adresse der Firma mitgibt, auch. Er sperrt Wege, keine Inhalte. Kopiert aus .claude/datenschutz-guard.js.
// Grenzen: Quellen, die nicht in der Liste stehen, sind frei. Programme, die selbst lesen, und Skriptdateien sieht er nicht am Befehlstext.
import fs from "node:fs";
import path from "node:path";
import { writeText } from "../lib/files.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { ADDRESS_VARIABLE, canonical, compileIdForm, compilePattern, companyAddress, LIST_NAME, problemText, readList, SWITCH_VARIABLE, underFirmLogin, validateList } from "./list.mjs";

const CACHE_NAME = "datenschutz-letzte-gueltige.json";
const PROTECTED_NAMES = [LIST_NAME, CACHE_NAME];
const FILE_WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const MCP_WRITE_NAME = /write|edit|create|move|delete|remove|rename|append|put|save|update|patch|upload|copy/iu;
const PATH_KEY = /path|file|uri|folder|directory|dir$|destination|source|target/iu;

// Programme, die eine genannte Datei nur lesen. Alles andere, das die Liste nennt, gilt als Schreibversuch.
const READERS = new Set(["cat", "type", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg", "findstr", "select-string", "sls", "get-content", "gc",
  "wc", "ls", "dir", "get-item", "gi", "get-childitem", "gci", "test-path", "stat", "file", "diff", "cmp", "md5sum", "sha1sum", "sha256sum", "get-filehash",
  "echo", "printf", "write-output", "write-host", "jq", "gh", "cd", "set-location", "test", "["]);
const GIT_READERS = new Set(["log", "diff", "show", "status", "blame", "grep", "check-ignore", "ls-files", "rev-parse", "add", "commit"]);
const PIPE_WRITERS = new Set(["xargs", "while", "foreach", "foreach-object", "%", "rm", "remove-item", "ri", "del", "erase", "rd", "rmdir", "mv", "move", "move-item",
  "mi", "ren", "rni", "rename-item", "set-content", "sc", "clear-content", "clc", "set-item", "tee", "tee-object", "out-file"]);
const WRAPPERS = new Set(["&", "env", "command", "exec", "nohup", "time", "sudo", "call", "start"]);
const INTERPRETERS = /(?:^|[\s|;&(])(?:bash|sh|zsh|dash|python3?|node|pwsh|powershell|cmd|perl|ruby|iex|invoke-expression)(?:\.exe)?(?=$|[\s|;&)])/iu;
// Programme, die andere Programme starten: ein Schalter hinter ihnen muss nicht dem Programm gelten, das liest.
const RUNNERS = new Set([...WRAPPERS, "bash", "sh", "zsh", "dash", "fish", "pwsh", "powershell", "cmd", "node", "python", "python3", "py", "perl", "ruby", "iex",
  "invoke-expression", "invoke-command", "icm", "start-process", "eval", "source", "npx", "npm", "pnpm", "yarn", "bunx", "bun", "deno", "xargs", "find",
  "ssh", "wsl", "docker", "podman", "timeout", "watch", "nice"]);
const OTHER_TARGETS = ["--linked", "--db-url"];

// Der Auftrag an die Anmeldung der Firma ist immer frei, auch wenn der Name der Quelle ein Muster trifft: nur als einzelner schlichter Aufruf.
const ARGUMENT = "(?:\"[^\"$`\\r\\n]*\"|'[^'$`\\r\\n]*'|[^\\s\"'$`;&|<>()]+)";
const file = (name) => `(?:"[^"$\`\\r\\n]*${name}"|'[^'$\`\\r\\n]*${name}'|[^\\s"'$\`;&|<>()]*${name})`;
const HARNESS = `(?:node(?:\\.exe)?[ \\t]+${file("core[\\\\/]cli\\.mjs")}|harness(?:\\.cmd)?|${file("[\\\\/]harness(?:\\.cmd)?")})`;
const ORDER_CALL = new RegExp(`^[ \\t]*(?:&[ \\t]+)?${HARNESS}[ \\t]+lesen[ \\t]+auftrag(?:[ \\t]+(?:--json|--(?:auftrag-datei|quelle|projekt|sitzung)[ \\t]+${ARGUMENT}))*[ \\t]*$`, "u");

const programName = (word) => String(word || "").replaceAll("\\", "/").split("/").pop().replace(/\.(?:exe|cmd|bat)$/iu, "").toLowerCase();

/** Ein Befehl in seine Teile: je Teil die Wörter, mit Zuweisungen und Hüllen davor. */
function segments(text) {
  const parts = [];
  let words = []; let word = null; let quote = null;
  const endWord = () => { if (word !== null) { words.push(word); word = null; } };
  const endPart = () => { endWord(); if (words.length) parts.push(words); words = []; };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === quote) quote = null; else word += char;
    } else if (char === "'" || char === "\"") {
      quote = char;
      word ??= "";
    } else if (char === ";" || char === "&" || char === "|" || char === "\n" || char === "\r") {
      // „&“ allein vor einem Programm ist der Aufrufoperator von PowerShell und bleibt ein Wort.
      if (char === "&" && text[index + 1] !== "&" && text[index - 1] !== "&" && word === null && !words.length) words.push("&");
      else endPart();
    } else if (/\s/u.test(char)) endWord();
    else word = (word ?? "") + char;
  }
  endPart();
  return parts;
}

function coreWords(words) {
  let index = 0;
  while (index < words.length && (WRAPPERS.has(programName(words[index])) || /^[A-Za-z_]\w*=/u.test(words[index]))) index += 1;
  return words.slice(index);
}

const commandOf = (input) => (typeof input.tool_input?.command === "string" ? input.tool_input.command : "");

/** Der Befehl und, bei -EncodedCommand von PowerShell, auch sein entschlüsselter Text. */
function commandTexts(command, depth = 0) {
  if (!command) return [];
  const texts = [command];
  if (depth < 3 && /powershell|pwsh/iu.test(command)) {
    for (const match of command.matchAll(/(?:^|\s)[-/](?:encodedcommand|encodedc|enc|ec|e)\s+["']?([A-Za-z0-9+/=]{8,})/giu)) texts.push(...commandTexts(Buffer.from(match[1], "base64").toString("utf16le"), depth + 1));
  }
  return texts;
}

/** Pfadartige Werte in der Eingabe eines MCP-Werkzeugs. */
function mcpPaths(value, key = "", found = [], depth = 0) {
  if (depth > 6) return found;
  if (typeof value === "string") { if (PATH_KEY.test(key) && value.length <= 1024) found.push(value); }
  else if (Array.isArray(value)) for (const item of value) mcpPaths(item, key, found, depth + 1);
  else if (value && typeof value === "object") for (const [name, item] of Object.entries(value)) mcpPaths(item, name, found, depth + 1);
  return found;
}

// ---- Schreiben in die Liste --------------------------------------------------------------------------------------------------------

// Unter Windows ist es dieselbe Datei mit anderer Schreibweise, mit Punkt am Ende oder mit einem Datenstrom (Name::$DATA).
function comparableName(value, platform) {
  const name = String(value).replaceAll("\\", "/").replace(/\/+$/u, "").split("/").pop() || "";
  return platform === "win32" ? name.replace(/:.*$/u, "").replace(/[. ]+$/u, "").toLowerCase() : name;
}

function protectedPath(value, cwd, platform) {
  const wanted = PROTECTED_NAMES.map((name) => comparableName(name, platform));
  return [value, canonical(path.resolve(cwd || process.cwd(), value))].some((spelling) => wanted.includes(comparableName(spelling, platform)));
}

/** Nennt der Text die Liste (auch als Platzhalter wie .rootwork-*)? */
function mentionsProtected(text) {
  if (/rootwork-datenschutz|datenschutz-letzte-gueltige/iu.test(text)) return true;
  for (const [glob] of String(text).matchAll(/\.rootwork[^\s"'|;&<>()]*[*?[][^\s"'|;&<>()]*/giu)) {
    const pattern = glob.replace(/[.+^${}()|\\]/gu, "\\$&").replace(/\*/gu, ".*").replace(/\?/gu, ".");
    try { if (new RegExp(`^${pattern}$`, "iu").test(LIST_NAME)) return true; } catch { return true; }
  }
  return false;
}

// Ein Heredoc oder Here-String ist Text, kein Befehl (etwa eine Commit-Nachricht), außer ein Programm führt ihn aus.
function withoutTextBlocks(command) {
  const lines = command.replace(/\r\n/gu, "\n").split("\n");
  const kept = [];
  for (let index = 0; index < lines.length; index += 1) {
    kept.push(lines[index]);
    const heredoc = /(?<!<)<<(?!<)-?[ \t]*(["']?)([A-Za-z_]\w*)\1/u.exec(lines[index]);
    if (!heredoc || INTERPRETERS.test(lines[index])) continue;
    const end = lines.findIndex((line, position) => position > index && line.trim() === heredoc[2]);
    if (end > index) index = end;
  }
  const text = kept.join("\n");
  return INTERPRETERS.test(text) ? text : text.replace(/@(["'])\n[\s\S]*?\n\1@/gu, "\"\"");
}

function onlyReads(words) {
  const program = programName(words[0]);
  if (program === "git") {
    let index = 1;
    while (index < words.length && words[index].startsWith("-")) index += words[index] === "-C" || words[index] === "-c" ? 2 : 1;
    return GIT_READERS.has(words[index]) && !words.some((word) => word.startsWith("--output"));
  }
  if (program === "sed") return !words.some((word) => /^-[A-Za-z]*i|^--in-place/u.test(word));
  if (program === "find") return !words.some((word) => /^-(?:delete|exec|execdir|ok|fprint|fls)/u.test(word));
  return READERS.has(program);
}

/** Schreibt, verschiebt oder löscht dieser Befehl die Liste? Erlaubt sind nur Programme, die sie lesen, und keine Umleitung hinein. */
function commandWritesProtected(command) {
  if (!mentionsProtected(command)) return false;
  const text = withoutTextBlocks(command);
  for (const match of text.matchAll(/(?<![<=-])(?:\d+|&|\*)?>>?\|?[ \t]*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/gu)) if (mentionsProtected(match[1])) return true;
  const parts = segments(text);
  const mentioning = parts.filter((words) => mentionsProtected(words.join(" ")));
  if (!mentioning.length) return false;
  if (/(?<!\|)\|(?!\|)/u.test(text) && parts.some((words) => PIPE_WRITERS.has(programName(coreWords(words)[0])))) return true;
  return mentioning.some((words) => { const program = coreWords(words); return !program.length || !onlyReads(program); });
}

function writesProtected(input, platform) {
  const tool = String(input.tool_name || "");
  const data = input.tool_input || {};
  if (FILE_WRITE_TOOLS.has(tool)) return [data.file_path, data.notebook_path].some((value) => typeof value === "string" && value && protectedPath(value, input.cwd, platform));
  if (tool.startsWith("mcp__") && MCP_WRITE_NAME.test(tool.slice(tool.lastIndexOf("__") + 2)) && mcpPaths(data).some((value) => protectedPath(value, input.cwd, platform))) return true;
  return commandTexts(commandOf(input)).some(commandWritesProtected);
}

// ---- Welche Quellen erreicht der Aufruf? -----------------------------------------------------------------------------------------

/** Die Wörter eines einzelnen schlichten Befehls, wie das Programm sie bekommt, oder null, wenn das nicht sicher zu sagen ist. */
function plainWords(command) {
  const text = command.trim().replace(/^&[ \t]+/u, "");
  if (/[$`\r\n\u2018-\u201f]|\\[\s"';&|#()<>]/u.test(text)) return null;
  let quote = null;
  for (const char of text) {
    if (quote) { if (char === quote) quote = null; }
    else if (char === "\"" || char === "'") quote = char;
    else if (";&|<>(){}#".includes(char)) return null;
  }
  const parts = quote ? [] : segments(text);
  return parts.length === 1 ? parts[0] : null;
}

// Der Befehl ohne „harness konto run … --“ davor.
function withoutAccountCommand(words) {
  const at = programName(words[0]) === "harness" ? 1 : programName(words[0]) === "node" && /(?:^|[\\/])cli\.mjs$/iu.test(words[1] || "") ? 2 : 0;
  if (!at || words[at] !== "konto" || words[at + 1] !== "run") return words;
  const end = words.indexOf("--", at + 2);
  return end < 0 ? [] : words.slice(end + 1);
}

/** Die Kennungen, die ein Befehl als Ziel nennt, oder null, wenn sie nicht sicher lesbar sind. */
function commandIds(input, source) {
  const texts = commandTexts(commandOf(input));
  const words = texts.length === 1 ? plainWords(texts[0]) : null;
  const own = words?.length ? withoutAccountCommand(words) : [];
  if (!own.length || own.includes("--") || RUNNERS.has(programName(own[0])) || /^[A-Za-z_]\w*=/u.test(own[0])) return null;
  // Das Muster muss das Programm selbst treffen, also am Anfang: so zählt kein Schalter, der einer Hülle davor gilt.
  const match = compilePattern(source.muster).exec([programName(own[0]), ...own.slice(1)].join(" "));
  if (!match || match.index !== 0) return null;
  const switches = source.kennungSchalter.map((name) => name.toLowerCase());
  const ids = [];
  for (const word of own.slice(1)) {
    const name = word.split("=")[0].toLowerCase();
    if (OTHER_TARGETS.includes(name)) return null;
    if (!switches.includes(name)) continue;
    // Nur Schalter=Kennung nennt sicher ein Ziel: bei „--remote abc“ kann abc etwas anderes sein.
    if (!word.includes("=")) return null;
    ids.push(word.slice(word.indexOf("=") + 1));
  }
  return ids.length ? ids : null;
}

/** Meint der Aufruf nachweislich nur andere Projekte als die geschützten dieser Quelle? Im Zweifel nein. */
function onlyOtherProjects(input, source) {
  if (!source.projekte?.length) return false;
  const everything = JSON.stringify(input.tool_input || {}).toLowerCase();
  if (source.projekte.some((id) => everything.includes(id.toLowerCase()))) return false;
  let ids = null;
  if (source.art === "werkzeug") {
    const present = source.kennungFelder.filter((field) => Object.hasOwn(input.tool_input || {}, field));
    ids = present.length ? present.map((field) => input.tool_input[field]) : null;
  } else if (source.art === "befehl") ids = commandIds(input, source);
  const form = compileIdForm(source.kennungForm);
  return Boolean(ids) && ids.every((id) => typeof id === "string" && form.test(id));
}

// Ein Pfad in jeder Schreibweise, in der ein Muster ihn treffen darf; kann er ein Ordner sein (alles außer Read), auch mit Schrägstrich am Ende.
function pathSpellings(value, cwd, folder) {
  const spellings = [value, value.replaceAll("\\", "/"), canonical(path.resolve(cwd || process.cwd(), value)).replaceAll("\\", "/")];
  if (folder) spellings.push(...spellings.filter((spelling) => !/[\\/]$/u.test(spelling)).map((spelling) => `${spelling}/`));
  return [...new Set(spellings)];
}

function readPaths(input) {
  const tool = String(input.tool_name || "");
  const data = input.tool_input || {};
  if (tool === "Read") return [data.file_path].filter((value) => typeof value === "string" && value);
  // Grep liest den Inhalt jeder Datei unter seinem Ordner; ohne Angabe ist das der Arbeitsordner.
  if (tool === "Grep") return [data.path || input.cwd, data.glob].filter((value) => typeof value === "string" && value);
  return tool.startsWith("mcp__") ? mcpPaths(data) : [];
}

function reachedSources(input, sources) {
  const command = commandOf(input);
  const commands = ORDER_CALL.test(command) ? [] : commandTexts(command);
  const paths = readPaths(input).flatMap((value) => pathSpellings(value, input.cwd, input.tool_name !== "Read"));
  const pathTexts = [...paths, ...commands.flatMap((text) => [text, text.replaceAll("\\", "/")])];
  return sources.filter((source) => {
    const pattern = compilePattern(source.muster);
    const hit = source.art === "werkzeug" ? pattern.test(String(input.tool_name || "")) : source.art === "befehl" ? commands.some((text) => pattern.test(text)) : pathTexts.some((text) => pattern.test(text));
    return hit && !onlyOtherProjects(input, source);
  });
}

// ---- Selbst-Freigabe eines gestarteten claude ------------------------------------------------------------------------------------

// claude als Programm: für sich, am Ende eines Pfads oder als Paket für npx. „.claude/…“ und Zweignamen wie claude/… zählen nicht.
const CLAUDE_PROGRAM = /(?:^|[\s;&|("'`\\/=])(?:claude(?:\.exe|\.cmd)?|@anthropic-ai\/claude-code(?:@[\w.-]+)?)(?=$|[\s;&|)"'`,])/iu;
// Ein Anmeldeordner darf auf „claude“ enden; sein Wert ist kein Programmstart.
const FOLDER_ASSIGNMENT = /CLAUDE_CONFIG_DIR["'}]*[ \t]*=[ \t]*(?:"[^"\n]*"|'[^'\n]*'|[^\s"';&|]*)/giu;
const NO_VALUE = /^(?:0|false|\$null|null|undefined)?$/iu;

/** Die Werte, die ein Befehlstext der Variable `name` gibt: Shell, cmd, PowerShell, setx und Code in einem Befehl. */
function assignedValues(text, name) {
  const forms = [
    String.raw`${name}["'}]*[ \t]*(?:\+?=(?!=)|:(?![-?+=:]))[ \t]*["']?([^\s"',;&|)}]*)`,
    String.raw`SetEnvironmentVariable[ \t]*\([ \t]*["']?${name}["']?[ \t]*,[ \t]*["']?([^\s"',)]*)`,
    String.raw`(?:^|[\s;&|])(?:setx(?:[ \t]+/\w+)*[ \t]+["']?|(?:set-item|new-item|set-content|si|ni|sc)\b[^;|\n]*env:\\?)${name}["']?[ \t]+(?:-value[ \t]+)?["']?([^\s"';|&]*)`,
  ];
  return forms.flatMap((form) => [...text.matchAll(new RegExp(form, "gimu"))].map((match) => match[1]));
}

/** Was von einem Befehl ausgeführt wird: ohne Textblöcke und, wenn nichts weitergereicht wird, ohne die Teile, die nur lesen oder ausgeben. */
function executedText(text) {
  const plain = withoutTextBlocks(text);
  if (/\$\(|`|[<>]\(|(?<!\|)\|(?!\|)/u.test(plain) || INTERPRETERS.test(plain)) return plain;
  return segments(plain).filter((words) => { const program = coreWords(words); return !program.length || !onlyReads(program); }).map((words) => words.join(" ")).join("\n");
}

/** Bekommt das gestartete claude einen eigenen Anmeldeordner? Dann entscheidet dort allein er. */
function bringsOwnFolder(texts, executed, env) {
  if (texts.length === 1) {
    const parts = segments(texts[0]);
    if (parts.length === 1) {
      const start = parts[0].findIndex((word) => !/^[A-Za-z_]\w*=/u.test(word) && programName(word) === "claude");
      if (start > 0 && parts[0].slice(0, start).some((word) => /^CLAUDE_CONFIG_DIR=[^$%`]+$/u.test(word))) return true;
    }
  }
  return Boolean(String(env.CLAUDE_CONFIG_DIR || "").trim()) && !/CLAUDE_CONFIG_DIR/iu.test(executed);
}

/** Gibt der Befehl einem claude, das er ohne eigenen Anmeldeordner startet, den Schalter oder eine Adresse der Firma mit? */
function grantsItself(input, list, env) {
  if (list && (!list.quellen.length || list.firmenAnmeldung.selbstFreigabeSperren === false)) return false;
  const texts = commandTexts(commandOf(input));
  const executed = texts.map(executedText).join("\n");
  if (!CLAUDE_PROGRAM.test(executed.replace(FOLDER_ASSIGNMENT, " "))) return false;
  const given = (name) => assignedValues(executed, name).filter((value) => !NO_VALUE.test(value));
  // Eine Adresse, die sich nicht lesen lässt (Variable, Ersetzung), kann die der Firma sein.
  const mayBeCompany = (value) => !/^[^@$%`]+@[^@$%`]+$/u.test(value) || !list || companyAddress(value, list.firmenAnmeldung.domains);
  if (!given(SWITCH_VARIABLE).length && !given(ADDRESS_VARIABLE).some(mayBeCompany)) return false;
  return !bringsOwnFolder(texts, executed, env);
}

// ---- Die geltende Liste und die Entscheidung -----------------------------------------------------------------------------------------

/** Die gültige Liste; ist die Datei kaputt, die zuletzt gültige mit der Meldung, oder list null, wenn es keine gibt. */
function currentList(harness, read) {
  const cache = path.join(runtimeDir(harness), CACHE_NAME);
  if (read.list) {
    try {
      const text = `${JSON.stringify(read.list, null, 2)}\n`;
      if (!fs.existsSync(cache) || fs.readFileSync(cache, "utf8") !== text) writeText(cache, text);
    } catch { /* beim nächsten Aufruf wieder */ }
    return { list: read.list, problem: null };
  }
  let stored = null;
  try { stored = validateList(JSON.parse(fs.readFileSync(cache, "utf8"))).list; } catch { /* keine zuletzt gültige */ }
  return { list: stored, problem: problemText(read) };
}

const WRITE_REASON = `Angehalten (Datenschutz): ${LIST_NAME} und die zuletzt gültige Liste ändert keine Sitzung, auch nicht unter der Anmeldung der Firma. `
  + "Lesen ist erlaubt. Braucht es eine Änderung, macht sie ein Mensch selbst, im Editor oder in seinem Terminal.";

function sourceReason(sources, problem) {
  const [source] = sources;
  const projects = sources.every((entry) => entry.projekte?.length)
    ? ` Bei „${source.name}“ sind nur bestimmte Projekte geschützt: Ein Aufruf für ein anderes Projekt ist frei, wenn er dessen Kennung lesbar nennt, ${source.art === "werkzeug"
      ? `im Feld ${source.kennungFelder.join(" oder ")}` : `als einzelner schlichter Befehl mit ${source.kennungSchalter.map((name) => `${name}=<Kennung>`).join(" oder ")}`}.`
    : "";
  return `Angehalten (Datenschutz): Der Aufruf erreicht die geschützte Quelle ${sources.map((entry) => `„${entry.name}“`).join(", ")}, und diese Sitzung läuft nicht unter der Anmeldung der Firma. `
    + `Lass sie lesen: Schreib den Auftrag mit dem Werkzeug Write in eine Datei und starte dann allein: harness lesen auftrag --quelle "${source.name}" --auftrag-datei <Datei>. `
    + "Zurück kommt nur eine geprüfte Antwort ohne geschützte Daten. Versuche es nicht auf einem anderen Weg."
    + projects + (problem ? ` Außerdem: ${problem}. Bis das berichtigt ist, gilt die zuletzt gültige Liste.` : "");
}

const SELF_GRANT_REASON = "Angehalten (Datenschutz): Der Befehl startet claude ohne eigenen Anmeldeordner und gibt ihm den Schalter oder eine Adresse der Firma mit; "
  + "damit gälte er als Firma, auch unter einer anderen Anmeldung. Ohne diese Angaben darf claude starten. Geschützte Daten liest: harness lesen auftrag.";

/** null (frei) oder { block }. Die Stufe (aus, Hinweis, Sperre) wendet core/guards/privacy.mjs an. */
export async function handle(input, ctx, { platform = process.platform } = {}) {
  if (input.hook_event_name !== "PreToolUse") return null;
  const tool = String(input.tool_name || "");
  const isMcp = tool.startsWith("mcp__");
  let reaches = false;
  try {
    const read = readList(ctx.harness);
    if (!read.exists) return null;
    if (writesProtected(input, platform)) return { block: WRITE_REASON };
    const { list, problem } = currentList(ctx.harness, read);
    const firm = (known) => underFirmLogin({ harness: ctx.harness, list: known, env: ctx.env, platform });
    // Nur ein Befehl, der claude und den Schalter oder die Adresse nennt, kann sich selbst freigeben.
    const spoken = commandTexts(commandOf(input)).join("\n").toUpperCase();
    if (spoken.includes("CLAUDE") && [SWITCH_VARIABLE, ADDRESS_VARIABLE].some((name) => spoken.includes(name))) {
      reaches = true;
      if (grantsItself(input, list, ctx.env) && !firm(list)) return { block: SELF_GRANT_REASON };
      reaches = false;
    }
    if (!list) {
      if (!isMcp) return null;
      reaches = true;
      return firm(null) ? null : { block: `Angehalten (Datenschutz): Die Liste ist ungültig, und es gibt keine zuletzt gültige; darum sind alle MCP-Aufrufe gesperrt. ${problem}. Ein Mensch berichtigt die Datei.` };
    }
    const sources = reachedSources(input, list.quellen);
    if (!sources.length) return null;
    reaches = true;
    return firm(list) ? null : { block: sourceReason(sources, problem) };
  } catch (error) {
    // Was eine Quelle erreicht oder die Liste nennt, hält; MCP-Aufrufe halten, weil sich nicht sagen lässt, ob sie eine erreichen.
    const named = /rootwork-datenschutz|datenschutz-letzte-gueltige/iu.test(JSON.stringify(input.tool_input || {}));
    return reaches || isMcp || named ? { block: `Angehalten (Datenschutz): Die Prüfung ist gescheitert (${String(error?.message ?? error).split("\n")[0]}). Sag es dem Menschen und wiederhole den Aufruf nicht.` } : null;
  }
}
