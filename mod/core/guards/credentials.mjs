// Zugangsdaten: keine Zugangsdatei lesen, keinen echten Schlüssel in eine Datei schreiben. Kopiert aus .claude/zugangsdaten-guard.js des alten Harness
// (super-board guard-secrets.py und guard-key-literals.py, MIT, Eric Tech); die Muster für Schlüssel stehen in core/privacy/patterns.mjs.
// Ein gefundener Wert wird nie ausgegeben, nur Zeilennummern. Windows: Dateinamen ohne Rücksicht auf Groß- und Kleinschreibung.
import { value } from "../lib/settings.mjs";
import { listingRest, withoutMentions } from "./mentions.mjs";
import { answer, commands, fileWords } from "./shell.mjs";

const B = "(?:^|[^A-Za-z0-9._-])"; // Grenze vor einem Namen
const E = "(?:[^A-Za-z0-9._-]|$)"; // Grenze nach einem Namen
// Programmtext ist keine Datei: eigene?.env, process.env.TEST, import.meta.env.DEV.
const SECRET_SOURCE = [
  B + "(?<!\\w\\?)\\.env" + E,
  "(?<!\\w\\?|\\b(?:process|import\\.meta)\\??)\\.env\\.(?:local|production|prod|staging|development|dev|test)" + E,
  B + "id_(?:rsa|ed25519|ecdsa)" + E,
  B + "\\.npmrc" + E,
  // Ohne Endung nur als Pfad (.aws/credentials): Das bloße Wort steht in vielen Texten.
  B + "credentials\\.json" + E,
  "[\\\\/]credentials(?![\\w./\\\\-])",
  "service-account[A-Za-z0-9._-]*\\.json",
  "\\.pem" + E,
  // Anmeldedateien der CLIs: gh, Vercel, Codex, Gemini, GAM, Supabase-Tokendatei, Claude.
  B + "hosts\\.yml" + E,
  B + "auth\\.json" + E,
  B + "oauth_creds\\.json" + E,
  B + "oauth2(?:service)?\\.(?:txt|json)" + E,
  B + "token\\.env" + E,
  B + "\\.credentials\\.json" + E,
].join("|");
// Die Anmeldeordner des Harness: ein Weg unter .accounts/ (außer dem Register accounts.json, das nie ein Geheimnis trägt) und der Ordner selbst,
// wenn ein Befehl seinen Inhalt liest. Das Lese-Programm steht am Anfang eines Befehls, damit ein Wort in einer Commit-Nachricht nichts sperrt.
const ACCOUNTS_PATH_SOURCE = B + "\\.accounts[\\\\/](?!accounts\\.json" + E + ")[^\\s\"'`\\\\/]";
const ACCOUNTS_DIR_SOURCE = B + "\\.accounts[\\\\/]?(?=[\\s\"'`|;&]|$)";
const ACCOUNTS_READ_SOURCE = "(?:^|[|;&(`]|\\n)\\s*(?:(?:sudo|env|command|xargs)\\s+)?(?:grep|egrep|fgrep|rg|findstr|Select-String|sls|cat|type|more|less|head|tail|Get-Content|gc)\\b[^\\n|;&]*" + ACCOUNTS_DIR_SOURCE;

// Eigene Namen aus zugangsdaten.dateien kommen zur Grundliste dazu, nie an ihre Stelle: `*` steht für beliebige Zeichen, alles andere gilt wörtlich.
function ownNames(settings) {
  const own = value(settings, "zugangsdaten.dateien");
  const piece = (text) => text.replace(/[.+?^${}()|[\]]/gu, "\\$&");
  return (Array.isArray(own) ? own : []).map((name) => String(name).trim()).filter((name) => name.replace(/[*\\/]/gu, ""))
    .map((name) => B + name.split("*").map((part) => part.split(/[\\/]/u).map(piece).join("[\\\\/]")).join("[^\\s\"'\\\\/]*") + E);
}

const rules = (platform, extra) => {
  const flags = platform === "win32" ? "iu" : "u";
  return {
    secret: new RegExp([SECRET_SOURCE, ...extra].join("|"), flags),
    accounts: new RegExp(`${ACCOUNTS_PATH_SOURCE}|${ACCOUNTS_READ_SOURCE}`, flags),
    accountsDir: new RegExp(ACCOUNTS_DIR_SOURCE, flags),
  };
};

// Der eine zugelassene Weg zu fragen „ist KEY gesetzt?“: nur als einzelner schlichter Aufruf, ohne Pipe, Umleitung oder Verkettung.
const ENV_CHECK = /^[ \t]*(?:(?:bash|sh)[ \t]+)?(?:[A-Za-z0-9_./-]*\/)?super-board-env-check\.sh(?:[ \t]+[A-Za-z0-9_./=-]+)*[ \t]*$/u;
const SHELLS = new Set(["Bash", "PowerShell", "Monitor"]);

const READ_TEXT = "Angehalten: Das liest eine Zugangsdatei; die Namen der Schlüssel stehen in der Beispieldatei (.env.example), den Wert sieht nur ein Mensch in seinem eigenen Terminal.";
const ACCOUNTS_TEXT = "Angehalten: Das berührt einen Anmeldeordner des Harness (.accounts/), den Stand der Anmeldungen zeigt ohne jeden Wert der Befehl „konto status“.";

export function readProblem({ tool_name: tool, tool_input: input = {} }, platform = process.platform, settings = {}) {
  // Ein Muster von Grep, das mit „!“ beginnt, schließt Dateien aus und liest sie nicht.
  const glob = String(input.glob ?? "").split(/[\s,]+/u).filter((part) => !part.startsWith("!")).join(" ");
  const text = SHELLS.has(tool) ? String(input.command ?? "") : tool === "Read" ? String(input.file_path ?? "") : tool === "Grep" ? `${input.path ?? ""} ${glob}` : "";
  if (!text.trim() || (SHELLS.has(tool) && ENV_CHECK.test(text))) return null;
  const { secret, accounts, accountsDir } = rules(platform, ownNames(settings));
  // Ein Text, der eine Datei nur nennt (Commit-Nachricht, Bericht, Suchwort, Ausgabe), sperrt nichts.
  const line = SHELLS.has(tool) ? withoutMentions(text, tool) : text;
  // Wer nur auflistet oder prüft, liest keinen Inhalt; dann zählt allein, was darüber hinaus in der Zeile steht.
  const rest = SHELLS.has(tool) ? listingRest(line, tool)?.join("\n") : undefined;
  if (rest !== undefined) return accounts.test(rest) || accountsDir.test(rest) ? ACCOUNTS_TEXT : secret.test(rest) ? READ_TEXT : null;
  // Bei einem Befehl zählt, was eine Datei sein kann.
  const files = SHELLS.has(tool) ? commands(line).map((command) => fileWords(command).join("\n")).join("\n") : line;
  // Grep liest jede Datei unter dem genannten Ordner, darum ist schon der Anmeldeordner selbst gesperrt.
  if (accounts.test(line) || (tool === "Grep" && accountsDir.test(line))) return ACCOUNTS_TEXT;
  return secret.test(files) ? READ_TEXT : null;
}

// Was der Aufruf in eine Datei bringen kann; bei einem Befehl sein ganzer Text (Heredoc, echo, sed -i).
function written({ tool_name: tool, tool_input: input = {} }) {
  if (tool === "Write") return String(input.content ?? "");
  if (tool === "Edit" || tool === "MultiEdit") return [input.new_string, ...(input.edits ?? []).map((edit) => edit?.new_string)].map((part) => String(part ?? "")).join("\n");
  if (tool === "NotebookEdit") return String(input.new_source ?? "");
  return SHELLS.has(tool) ? String(input.command ?? "") : "";
}

export async function handle(input, ctx, { platform = process.platform, keyHits = null } = {}) {
  const level = ctx.settings.sperren.zugangsdaten;
  if (level === "aus") return null;
  const reading = readProblem(input, platform, ctx.settings);
  if (reading) return answer(level, reading);
  const text = written(input);
  if (!text) return null;
  const find = keyHits ?? (await import("../privacy/patterns.mjs")).keyHits;
  const hits = find(text);
  if (!hits.length) return null;
  return answer(level, `Angehalten: Hier steht wohl ein echter Schlüssel (Zeile ${hits.slice(0, 5).join(", ")}), der gehört in eine lokale .env-Datei und nur sein Name in den Code; ein Platzhalter beginnt mit YOUR_ oder example_.`);
}
