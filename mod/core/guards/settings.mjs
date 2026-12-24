// Werte der Person ändert nur ein Mensch (core/lib/defaults.mjs, `person: true`). Der Befehl lehnt das in Sitzungen selbst ab; hier wird angehalten, was ihn umgeht:
// die Einstellungsdatei direkt schreiben, sich als Fenster ausgeben, die Kennzeichen der Sitzung entfernen, die verbrauchten Freigaben oder das Protokoll ändern.
// Grenze: Ein eigens dafür geschriebenes Skript sieht die Sperre nicht.
import path from "node:path";
import { comparable, readText } from "../lib/files.mjs";
import { settingsFile } from "../lib/settings.mjs";
import { storeFile } from "./approval.mjs";
import { commands } from "./shell.mjs";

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
];
// Programme, die nur lesen oder ausgeben; alles andere, das die Datei nennt, gilt als Schreiben. sed und Einzeiler (node -e) lesen, solange in ihnen nichts schreibt.
const READERS = new Set(["cat", "type", "get-content", "gc", "grep", "egrep", "rg", "findstr", "select-string", "sls", "head", "tail", "less", "more", "ls", "dir", "get-childitem", "gci", "get-item", "test-path", "stat", "wc", "jq", "diff", "fc", "get-filehash", "sha256sum", "echo", "write-output", "write-host", "printf", "convertfrom-json", "select-object", "where-object", "foreach-object", "format-list", "format-table", "measure-object", "sort", "cut", "git"]);
const GIT_WRITES = /^(?:checkout|restore|reset|stash|rm|mv|clean|apply|merge|pull|rebase)$/u;
const INLINE = new Set(["node", "python", "python3", "py", "deno", "bun"]);
const INLINE_WRITES = /write|append|rename|\brm|unlink|copy|cpSync|truncate|open(?:Sync)?\s*\([^)]*["'][wa+]|\bdump\(/iu;
function reads({ program, words }) {
  if (program === "") return true;
  if (program === "git") return !words.some((word) => GIT_WRITES.test(word));
  if (program === "sed") return !words.some((word) => /^-[a-z]*i|^--in-place/u.test(word));
  if (program === "awk") return !words.some((word) => word.includes(">"));
  if (INLINE.has(program)) return words.some((word) => /^(?:-e|-c|-p|--eval|--print|eval)$/u.test(word)) && !INLINE_WRITES.test(words.join(" "));
  return READERS.has(program);
}

const NAMED = /\.rootwork-harness["'\\/,\s]+settings\.json|runtime["'\\/,\s]+harness["'\\/,\s]+freigaben\.json/iu;
const isTranscript = (file) => /[\\/]projects[\\/][^\\/]+[\\/][0-9a-f]{8}-[0-9a-f-]{27}\.jsonl$/iu.test(file);

const GIT_CHECK = /[\\/]hooks[\\/](?:pre-push|post-checkout)$/u;
/** Ob ein Aufruf den Git-Hook des Harness abschaltet: core.hooksPath umlenken, den Hook löschen oder überschreiben. */
function disablesCheck(command) {
  const { program, words, cwd, redirects } = command;
  if (program === "git") {
    const at = words.findIndex((word) => /^core\.hookspath(?:=|$)/iu.test(word));
    return at > 0 && (words[at].includes("=") || (words[at - 1] !== "--get" && (words[at + 1] !== undefined || words[at - 1] === "--unset")));
  }
  return [...redirects, ...(reads(command) ? [] : words)].some((word) => GIT_CHECK.test(word) && readText(path.resolve(cwd, word))?.includes("# rootwork-harness"));
}

function shellProblem(line, ctx) {
  const list = commands(line, ctx.cwd);
  // Bei einem Programm, das nur liest oder etwas weitergibt (git commit -m), zählt nur, was vor ihm steht: „env -u CLAUDECODE git …“ läuft wirklich ohne das Kennzeichen.
  if (list.some((command) => PRETENDS.some((pattern) => pattern.test(`${[...command.before, ...(reads(command) ? [] : command.words)].join(" ")} `)))) return PERSON_TEXT;
  if (list.some((command) => disablesCheck(command))) return CHECK_TEXT;
  const files = [settingsFile(ctx.harness), storeFile(ctx.harness)].map(comparable);
  const isProtected = (word, dir) => files.includes(comparable(path.resolve(dir, word)));
  // Auch ein Leseprogramm schreibt, wenn seine Ausgabe in die Datei geht (`> datei`, `text>datei`).
  const redirected = list.some(({ words, redirects, cwd }) => [...redirects, ...words.flatMap((word) => /^[^\s>]*>([^\s>]+)$/u.exec(word)?.[1] ?? [])]
    .some((target) => NAMED.test(target) || isProtected(target, cwd)));
  const written = list.some((command) => !reads(command) && (NAMED.test(command.words.join(" ")) || command.words.some((word) => /\.json$/iu.test(word) && isProtected(word, command.cwd))));
  return redirected || written ? FILE_TEXT : null;
}

export async function handle(input, ctx) {
  const tool = input.tool_name;
  if (tool === "Bash" || tool === "PowerShell" || tool === "Monitor") {
    const problem = shellProblem(String(input.tool_input?.command ?? ""), ctx);
    return problem ? { block: problem } : null;
  }
  const target = input.tool_input?.file_path;
  if (typeof target !== "string") return null;
  const full = path.resolve(ctx.cwd, target);
  if (comparable(full) === comparable(settingsFile(ctx.harness))) return { block: FILE_TEXT };
  return comparable(full) === comparable(storeFile(ctx.harness)) || isTranscript(full) ? { block: CONSENT_TEXT } : null;
}
