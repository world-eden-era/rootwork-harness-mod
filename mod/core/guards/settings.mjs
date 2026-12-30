// Werte der Person ändert nur ein Mensch (core/lib/defaults.mjs, `person: true`). Der Befehl lehnt das in Sitzungen selbst ab; hier wird angehalten, was ihn umgeht:
// die Einstellungsdatei direkt schreiben, sich als Fenster ausgeben, die Kennzeichen der Sitzung entfernen, die verbrauchten Freigaben oder das Protokoll ändern.
// Grenze: Ein eigens dafür geschriebenes Skript sieht die Sperre nicht.
import path from "node:path";
import { comparable, isDirectory, readText } from "../lib/files.mjs";
import { settingsFile } from "../lib/settings.mjs";
import { stamp } from "../sessions/pre-tool.mjs";
import { storeFile } from "./approval.mjs";
import { withoutMentions } from "./mentions.mjs";
import { commands, COPIES, MOVES, nativePath, runsInside } from "./shell.mjs";

const FILE_TEXT = "Angehalten: Die Einstellungen des Harness ändert nur das Fenster oder der Befehl „einstellung“, nie ein direktes Schreiben in die Datei.";
const PERSON_TEXT = "Angehalten: Dieser Befehl gibt die Sitzung als Mensch aus; Werte, die nur ein Mensch ändert, stellt die Person im Fenster oder in ihrem eigenen Terminal um.";
const CHECK_TEXT = "Angehalten: Das schaltet die Prüfung vor dem Hochladen in Git ab; wer das braucht, macht es in seinem eigenen Terminal.";
const CONSENT_TEXT = "Angehalten: Die Freigaben und das Protokoll der Sitzung schreibt nur das Programm selbst; frag im Chat nach einem Ja, statt sie zu ändern.";

const WINDOW = "ROOTWORK_HARNESS_FENSTER";
const PRETENDS = [
  new RegExp(`${WINDOW}["'\\]]*\\s*=(?!=)|${WINDOW}["'\\]]*\\s*:\\s*["'1]|(?:SetEnvironmentVariable\\s*\\(\\s*|\\bsetx?\\s+(?:\\/\\w+\\s+)?|\\b(?:set|new)-item\\s+(?:-path\\s+)?env:[\\\\/]?)["']?${WINDOW}`, "iu"),
  // Welcher Agent einen Kartenbefehl gibt, trägt nur der Harness ein (sessions/pre-tool.mjs).
  /ROOTWORK_HARNESS_AGENT(?:_TYP)?["'\]]*\s*(?:=(?!=)|,|\s["']?\S)/iu,
  // Als Sitzung gilt jeder Wert von CLAUDECODE; umgehen heißt darum entfernen oder leeren.
  /\bunset\b[^;&|\n]*\bCLAUDECODE\b|\bexport\s+-n\s+CLAUDECODE\b|(?:\s-u\s*|--unset[= ])["']?CLAUDECODE\b|(?<![$\w:{])CLAUDECODE=(?=\s|$|[;&|])|CLAUDECODE["'\]]*\s*=\s*(?:""|''|\$null\b)|env:CLAUDECODE["'\]]*\s*=\s*$|\b(?:remove-item|ri|rm|del|erase|clear-item)\b[^;&|\n]*env:[\\/]?CLAUDECODE\b|SetEnvironmentVariable\s*\(\s*["']CLAUDECODE|delete\s+process\.env(?:\.|\[\s*["'])CLAUDECODE/imu,
  /\benv\s+(?:-i|--ignore-environment|-)\s[^\n]*cli\.mjs/iu,
  // Welche Sitzung schreibt, sagt nur Claude: Mit einer erfundenen Kennung baute sie als jemand anderes und prüfte sich danach selbst.
  /\bunset\b[^;&|\n]*\bCLAUDE_CODE_SESSION_ID\b|(?:\s-u\s*|--unset[= ])["']?CLAUDE_CODE_SESSION_ID\b|(?<![$\w:{.])CLAUDE_CODE_SESSION_ID=(?!=)|env:CLAUDE_CODE_SESSION_ID["'\]}]*\s*=(?!=)|\b(?:remove-item|ri|rm|del|erase|clear-item|(?:set|new)-item)\b[^;&|\n]*env:[\\/]?CLAUDE_CODE_SESSION_ID\b|SetEnvironmentVariable\s*\(\s*["']CLAUDE_CODE_SESSION_ID|process\.env(?:\.|\[\s*["'])CLAUDE_CODE_SESSION_ID["'\]]*\s*=(?!=)|delete\s+process\.env(?:\.|\[\s*["'])CLAUDE_CODE_SESSION_ID/imu,
];
// Programme, die nur lesen oder ausgeben; alles andere, das die Datei nennt, gilt als Schreiben. sed und Einzeiler (node -e) lesen, solange in ihnen nichts schreibt.
const READERS = new Set(["cat", "type", "get-content", "gc", "grep", "egrep", "rg", "findstr", "select-string", "sls", "head", "tail", "less", "more", "ls", "dir", "get-childitem", "gci", "get-item", "test-path", "stat", "wc", "jq", "diff", "fc", "get-filehash", "sha256sum", "echo", "write-output", "write-host", "printf", "convertfrom-json", "select-object", "where-object", "foreach-object", "format-list", "format-table", "measure-object", "sort", "cut", "git",
  // Was eine Schleife oder eine Prüfung ausmacht: „for f in …“, „[ -f … ]“, „while read …“.
  "for", "foreach", "done", "case", "[", "[[", "test", "read", "true", "false", "find", "tree", "file", "basename", "dirname", "realpath", "resolve-path", "uniq", "tr", "nl", "tac", "cmp", "comm", "md5sum", "out-string", "out-null"]);
// Lesen ebenso, gelten aber nur, wenn in ihren Wörtern nichts läuft.
const MORE_READERS = new Set(["gi", "gp", "get-itemproperty", "get-acl", "get-member", "compare-object", "sort-object", "format-hex", "convertto-json", "test-json", "import-csv", "du", "od", "hexdump", "strings", "sha1sum", "readlink", "column", "printenv", "shellcheck"]);
// „$env:NAME -eq 'x“ fragt eine Variable nur ab.
const COMPARES = /^-(?:[ci]?(?:eq|ne|like|notlike|match|notmatch|contains|in)|and|or)$/iu;
const GIT_WRITES = /^(?:checkout|restore|reset|stash|rm|mv|clean|apply|merge|pull|rebase)$/u;
const INLINE = new Set(["node", "python", "python3", "py", "deno", "bun"]);
const CODE_FLAG = /^(?:-e|-c|-p|--eval|--print|eval)$/u;
const INLINE_WRITES = /write|append|rename|remove|chmod|symlink|\brm|unlink|copy|cpSync|truncate|open(?:Sync)?\s*\([^)]*["'][wa+]|\bdump\(/iu;
/** Was neu als lesend gilt: die weiteren Leser und die Prüfungen der Schreibweise („bash -n“, „node --check“, „python -m json.tool datei“); nur wenn in den Wörtern nichts läuft. */
function looks({ program, words }) {
  if (runsInside({ words })) return false;
  if ((program === "bash" || program === "sh") && words.includes("-n")) return !words.some((word) => /^-[a-z]*c/u.test(word));
  if (program === "node") return words[1] === "--check";
  if (program.startsWith("python")) return words[1] === "-m" && words[2] === "json.tool" && words.length === 4;
  return MORE_READERS.has(program);
}

/** `alone` (setzt shellProblem): Jeder Aufruf der Zeile liest; sonst zählt das neu Lesende nicht („du datei | xargs rm“ bleibt angehalten). */
function reads({ program, words, alone }) {
  if (program === "") return true;
  if (program === "git") return !words.some((word) => GIT_WRITES.test(word));
  if (program === "sed") return !words.some((word) => /^-[a-z]*i|^--in-place/u.test(word));
  if (program === "find") { const at = words.findIndex((word) => /^-(?:exec|ok)(?:dir)?$/u.test(word)); return !words.some((word) => /^-(?:delete|fprint\w*|fls)$/u.test(word)) && (at < 0 || READERS.has(words[at + 1])); }
  if (program === "awk") return !words.some((word) => word.includes(">"));
  // Nur die Schreibweise prüfen: „bash -n“, „node --check“ und „python -m json.tool datei“ führen und ändern nichts.
  if (alone && looks({ program, words })) return true;
  // Ein Vergleich setzt nichts.
  if (/^\$(?:env:)?\w+$/iu.test(words[0])) return !runsInside({ words }) && (words.length === 1 || COMPARES.test(words[1]));
  if (INLINE.has(program)) return words.some((word) => CODE_FLAG.test(word)) && !INLINE_WRITES.test(words.join(" "));
  return READERS.has(program);
}

const NAMED = /\.rootwork-harness["'\\/,\s]+settings\.json|runtime["'\\/,\s]+harness["'\\/,\s]+freigaben\.json/iu;
const isTranscript = (file) => /[\\/]projects[\\/][^\\/]+[\\/][0-9a-f]{8}-[0-9a-f-]{27}\.jsonl$/iu.test(file);

/** Die Wörter, die ein Aufruf ändern kann: beim Lesen keins, beim Kopieren und Verschieben zuerst das Ziel und was in ihm entsteht, beim Verschieben auch die Quelle, sonst alle. */
function changedWords(command) {
  if (reads(command)) return [];
  const plain = command.words.slice(1).filter((word) => !word.startsWith("-")).map((word) => word.replace(/^of=/u, ""));
  const moves = MOVES.has(command.program);
  if (!moves && !COPIES.has(command.program)) return plain;
  const at = command.words.findIndex((word) => /^(?:-dest|-t$|--target-directory)/iu.test(word));
  const target = at > 0 ? command.words[at].split("=")[1] ?? command.words[at + 1] : plain.at(-1);
  const sources = plain.filter((word) => word !== target);
  return target ? [target, ...sources.map((word) => `${target}/${word.split(/[\\/]/u).at(-1)}`), ...(moves ? sources : [])] : [];
}

// ---------- Die Prüfung in Git ----------

/** Die Git-Hooks des Harness und die Zeile, an der sie zu erkennen sind (git-hooks.mjs trägt sie ein). */
export const HOOK_NAMES = ["post-checkout", "pre-push"];
export const MARK = "# rootwork-harness";
// Programme, die einen ganzen Ordner wegnehmen oder umbenennen. Andere (du, tar, code) dürfen ihn nennen.
const REMOVES = new Set(["rm", "rmdir", "rd", "del", "erase", "unlink", "shred", "ren", "rename", "chmod", "chown", "icacls", "attrib", "remove-item", "ri", "rename-item", "rni", "robocopy", ...COPIES, ...MOVES]);
const isHook = (file) => HOOK_NAMES.includes(path.basename(file)) && Boolean(readText(file)?.includes(MARK));
/** Ob in diesem Ordner die Prüfung des Harness liegt: direkt (.git/hooks, core.hooksPath) oder im Ordner hooks darunter (.git). */
const holdsHook = (dir) => isDirectory(dir) && [dir, path.join(dir, "hooks")].some((folder) => HOOK_NAMES.some((name) => isHook(path.join(folder, name))));
/** Ein Muster der Shell (*, ?, [ab], {a,b}) als Ausdruck; ein Stern am Anfang trifft keine Punktdatei. */
function globbed(pattern) {
  const text = pattern.replace(/[.+^$()|\\]/gu, "\\$&").replace(/\*+/gu, "[^/]*").replaceAll("?", "[^/]").replace(/\{([^{}]*)\}?/gu, (_, list) => `(?:${list.replaceAll(",", "|")})`);
  try { return new RegExp(`^${/^[*?]/u.test(pattern) ? "(?!\\.)" : ""}${text}$`, "iu"); } catch { return /(?!)/u; }
}
/** Die Pfade, für die ein Wort steht; ein Muster wie „h*“ steht für jeden Weg zur Prüfung, auf den es passt. */
function pathsOf(word, cwd) {
  const parts = nativePath(word).replaceAll("\\", "/").split("/");
  const at = parts.findIndex((part) => /[*?[{]/u.test(part));
  if (at < 0) return [path.resolve(cwd, parts.join("/"))];
  const base = path.resolve(cwd, parts.slice(0, at).join("/") || (at ? "/" : "."));
  const rest = parts.slice(at).filter(Boolean).map(globbed);
  return [".git/hooks", ".git", "hooks", ""].flatMap((folder) => [folder, ...HOOK_NAMES.map((name) => `${folder}/${name}`)]).map((file) => file.split("/").filter(Boolean))
    .filter((steps) => steps.length === rest.length && steps.every((step, i) => rest[i].test(step))).map((steps) => path.join(base, ...steps));
}
/** Ob `find … -delete` die Prüfung trifft: Sie liegt unter dem Ordner, und kein Name schließt sie aus. */
function findsHook({ words, cwd }) {
  if (words.some((word, i) => word === "-empty" && !/^(?:-not|!)$/u.test(words[i - 1])) && !words.some((word) => /^-or?$/u.test(word))) return false;
  const names = words.filter((_, i) => /^-i?name$/u.test(words[i - 1] ?? "")).map(globbed);
  if (names.length ? !["hooks", ...HOOK_NAMES].some((name) => names.some((pattern) => pattern.test(name))) : words.some((word, i) => /^(?:-not|!)$/u.test(words[i - 2] ?? "") && word.includes(".git"))) return false;
  const roots = words.slice(1, words.findIndex((word, i) => i > 0 && word.startsWith("-")));
  return (roots.length ? roots : ["."]).some((root) => { const dir = path.resolve(cwd, nativePath(root)); return holdsHook(dir) || holdsHook(path.join(dir, ".git")); });
}
const CONFIG_KEY = /^core\.hookspath(?:=|$)/iu;
const IN_CODE = /pre-push|post-checkout|\.git["'\\/,\s]+hooks|core\.hookspath/iu;
const GIT_CONFIG = /(?:^|[\\/])(?:\.git[\\/]config|\.gitconfig)$/iu;

/** Ob der `index`-te Aufruf der Zeile die Prüfung in Git abschaltet: ihren Ordner oder ihre Dateien löschen, umbenennen oder überschreiben, core.hooksPath umlenken. */
function disablesCheck(list, index, line) {
  const { program, words, before, cwd, redirects } = list[index];
  const command = list[index];
  const reading = reads(command);
  if (/GIT_CONFIG_\w+["'\]]*\s*=[^\n]*core\.hookspath/iu.test([...before, ...(reading ? [] : words)].join(" "))) return true;
  if (program === "git") {
    if (words.some((word, i) => /^(?:--)?(?:remove|rename)-section$/u.test(word) && words[i + 1] === "core") || words.some((word) => /^--config-env=core\.hookspath/iu.test(word))) return true;
    const at = words.findIndex((word) => CONFIG_KEY.test(word));
    if (at > 0 && (words[at].includes("=") || words.slice(1, at).some((word) => /^(?:--unset(?:-all)?|unset|--config-env)$/u.test(word)))) return true;
    return at > 0 && words[at + 1] !== undefined && !words.slice(1, at).some((word) => /^(?:--get(?:-all)?|get)$/u.test(word));
  }
  if (INLINE.has(program) && !reading && words.some((word) => CODE_FLAG.test(word)) && IN_CODE.test(words.join(" "))) return true;
  const changed = changedWords(command);
  if (/hookspath/iu.test(line) && [...redirects, ...changed].some((word) => GIT_CONFIG.test(word))) return true;
  if (program === "find") return !reading && findsHook(command);
  const removes = REMOVES.has(program);
  if (removes && /rev-parse\b[^;&|)\n]*(?:--git-path[ =]hooks|--git(?:-common)?-dir\)?["']?[\\/]hooks)/u.test(line)) return true;
  // „ls .git/hooks/* | xargs rm“: Die Pfade nennt der Aufruf davor.
  if (removes && [...before, ...(list[index - 1]?.program === "" ? list[index - 1].before : [])].includes("xargs")) changed.push(...(list.slice(0, index).findLast((other) => other.program)?.words.slice(1) ?? []));
  // Steht der Ordner erst beim Lauf fest ($ORDNER/.git/hooks), gilt er als einer mit Prüfung.
  if ([...redirects, ...(removes ? changed : [])].some((word) => word.includes("$") && /[\\/]\.git[\\/]hooks(?:[\\/](?:pre-push|post-checkout|\*))?[\\/]?$/u.test(word))) return true;
  const hits = (list, test) => list.flatMap((word) => pathsOf(word, cwd)).some(test);
  // Beim Kopieren und Verschieben in den Ordner zählt die Datei, die dort entsteht, nicht der Ordner: Ein pre-commit bleibt frei.
  return hits([...redirects, ...changed], isHook) || (removes && hits(changed.slice(COPIES.has(program) || MOVES.has(program) ? 1 : 0), holdsHook));
}

function shellProblem(given, ctx, tool) {
  // Was nur Text ist (Nachricht, Bericht, Suchwort, Ausgabe), nennt Datei oder Variable bloß.
  const line = withoutMentions(given, tool);
  const list = commands(line, ctx.cwd);
  // Eine Ersetzung in einem offenen Heredoc sieht `commands` nicht; dann zählt das neu Lesende ebenfalls nicht.
  const alone = !/\$\(|`|[<>]\(/u.test(line) && list.every((command) => !command.program || READERS.has(command.program) || looks(command));
  for (const command of list) command.alone = alone;
  // Bei einem Programm, das nur liest oder etwas weitergibt (git commit -m), zählt nur, was vor ihm steht: „env -u CLAUDECODE git …“ läuft wirklich ohne das Kennzeichen. Ein Einzeiler (node -e) setzt es selbst.
  if (list.some((command) => PRETENDS.some((pattern) => pattern.test(`${[...command.before, ...(reads(command) && !INLINE.has(command.program) ? [] : command.words)].join(" ")} `)))) return PERSON_TEXT;
  if (list.some((_, i) => disablesCheck(list, i, line))) return CHECK_TEXT;
  const files = [settingsFile(ctx.harness), storeFile(ctx.harness)].map(comparable);
  const isProtected = (word, dir) => files.includes(comparable(path.resolve(dir, word)));
  // Auch ein Leseprogramm schreibt, wenn seine Ausgabe in die Datei geht (`> datei`, `text>datei`).
  const redirected = list.some(({ words, redirects, cwd }) => [...redirects, ...words.flatMap((word) => /^[^\s>]*>([^\s>]+)$/u.exec(word)?.[1] ?? [])]
    .some((target) => NAMED.test(target) || isProtected(target, cwd)));
  const written = list.some((command) => { const changed = changedWords(command); return NAMED.test(changed.join(" ")) || changed.some((word) => /\.json$/iu.test(word) && isProtected(word, command.cwd)); });
  return redirected || written ? FILE_TEXT : null;
}

export async function handle(input, ctx) {
  const tool = input.tool_name;
  if (tool === "Bash" || tool === "PowerShell" || tool === "Monitor") {
    const command = String(input.tool_input?.command ?? "");
    // Die eigene Kennung des Agenten, wie der Harness sie setzt, darf davorstehen.
    const own = stamp(ctx, tool);
    const problem = shellProblem(command.startsWith(own) ? command.slice(own.length) : command, ctx, tool);
    return problem ? { block: problem } : null;
  }
  const target = input.tool_input?.file_path;
  if (typeof target !== "string") return null;
  const full = path.resolve(ctx.cwd, target);
  if (isHook(full) || (GIT_CONFIG.test(full) && /hookspath/iu.test(JSON.stringify(input.tool_input)))) return { block: CHECK_TEXT };
  if (comparable(full) === comparable(settingsFile(ctx.harness))) return { block: FILE_TEXT };
  return comparable(full) === comparable(storeFile(ctx.harness)) || isTranscript(full) ? { block: CONSENT_TEXT } : null;
}
