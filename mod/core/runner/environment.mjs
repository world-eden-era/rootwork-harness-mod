// Unter welchem Zugang der Runner arbeitet: genau die Anmeldungen seines Kontos und sonst keine. Die Umgebung entsteht im Speicher; kein Zugang steht in einer Datei des Runners oder in einer Meldung.
import path from "node:path";
import { kontoUmgebung, variableEntfernen } from "../accounts/env.mjs";
import { claudeProgram } from "../lib/exec.mjs";
import { isDirectory } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { cleanEnvironment } from "../privacy/commands.mjs";
import { lastLine } from "./outside.mjs";

// Was nach einem Zugang aussieht, gehört dem, der den Rechner bedient, nicht dem Agenten; auch Git-Einstellungen aus der Umgebung können einen tragen.
const FOREIGN = /(?:^|_)(?:TOKEN|PAT|API_?KEY|SECRET|SECRET_KEY|ACCESS_KEY|ACCESS_KEY_ID|PRIVATE_KEY|PASSWORD|PASSWD|CREDENTIALS?)$|^(?:GIT_CONFIG_(?:COUNT|PARAMETERS|KEY_\d+|VALUE_\d+)|GIT_ASKPASS|SSH_ASKPASS)$/iu;
// Von einer Git-Bash gesetzt, bräche es die Pfade in den Skripten von super-board.
const BREAKING = ["MSYS_NO_PATHCONV"];

/** Setzt Variablen; unter Windows gibt es je Name nur eine, egal wie sie geschrieben ist. */
function assign(env, values, platform) {
  for (const [name, wanted] of Object.entries(values)) { variableEntfernen(env, name, platform); env[name] = wanted; }
  return env;
}

const pathOf = (env) => env[Object.keys(env).find((name) => name.toUpperCase() === "PATH")] ?? "";
/** Eine Kopie der Umgebung mit weiteren Ordnern im Suchpfad: `first` davor, `last` dahinter. */
export const withPath = (env, { first = [], last = [] }, out) => assign({ ...env }, { PATH: [...new Set([...first, ...pathOf(env).split(path.delimiter), ...last].filter(Boolean))].join(path.delimiter) }, out.platform);

/** Git nimmt die Anmeldung nur über das gh des Kontos und fragt nie nach: Ein Anmeldefenster ohne Mensch davor hielte alles an. */
function gitAccess(env, platform) {
  const pairs = [["credential.helper", ""], ["credential.helper", "!gh auth git-credential"], ["core.longpaths", "true"]];
  return assign(env, {
    GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GH_PROMPT_DISABLED: "1", GIT_CONFIG_COUNT: String(pairs.length),
    ...Object.fromEntries(pairs.flatMap(([key, wanted], at) => [[`GIT_CONFIG_KEY_${at}`, key], [`GIT_CONFIG_VALUE_${at}`, wanted]])),
  }, platform);
}

/** Die Umgebung des Kontos `slug`. `unattended` nimmt den Jahres-Zugang von Claude dazu, wenn das Konto einen hat und die Einstellung ihn erlaubt. */
export function accountEnvironment(ctx, out, slug, { unattended = false } = {}) {
  const base = cleanEnvironment(ctx.env, out.platform);
  for (const name of Object.keys(base)) if (FOREIGN.test(name) || BREAKING.includes(name.toUpperCase())) delete base[name];
  return gitAccess(kontoUmgebung(ctx.harness, slug, { fuer: "kind", modus: "strikt", basis: base, plattform: out.platform, tokenFuer: unattended ? ["claude"] : [] }), out.platform);
}

/** Die Ordner einer Git-Installation, die ein Prozess ohne Git-Bash darüber (die geplante Aufgabe) nicht im Suchpfad hat; ohne sie endet das Skript von super-board wortlos. */
function bashFolders(bash) {
  const above = path.dirname(path.dirname(bash));
  const root = path.basename(above).toLowerCase() === "usr" ? path.dirname(above) : above;
  return [path.join(root, "usr", "bin"), path.join(root, "mingw64", "bin")].filter(isDirectory);
}

/** Die Umgebung, in der super-board mit allen seinen Arbeitern läuft: Zugänge und Name des Agentenkontos, die Werkzeuge der Git-Bash und der Ersatz für pgrep aus dem Benutzerordner. */
export function runEnvironment(ctx, out, { slug, identity, bash }) {
  const env = accountEnvironment(ctx, out, slug, { unattended: true });
  const mail = `${identity.id}+${identity.login}@users.noreply.github.com`;
  assign(env, {
    PYTHONUTF8: "1", ANTHROPIC_MODEL: value(ctx.settings, "runner.modell"),
    GIT_AUTHOR_NAME: identity.login, GIT_AUTHOR_EMAIL: mail, GIT_COMMITTER_NAME: identity.login, GIT_COMMITTER_EMAIL: mail,
    ...(out.platform === "win32" ? { CLAUDE_CODE_GIT_BASH_PATH: bash } : {}),
  }, out.platform);
  return out.platform === "win32" ? withPath(env, { first: [path.join(out.home, "bin"), ...bashFolders(bash)].filter(isDirectory) }, out) : env;
}

/** claude mit der Umgebung eines Kontos starten; ein Skript statt eines Programms (Tests) läuft mit diesem Node. */
export function askClaude(out, args, { env, timeoutMs, cwd }) {
  const program = claudeProgram(env, out.platform);
  return program.endsWith(".mjs") ? out.run(process.execPath, [program, ...args], { env, timeoutMs, cwd }) : out.run(program, args, { env, timeoutMs, cwd });
}

/** Wer im Konto bei GitHub angemeldet ist: { login, id }. Fragt GitHub, damit auch eine abgelaufene Anmeldung auffällt. */
export async function githubIdentity(out, env) {
  const asked = await out.run("gh", ["api", "user", "--jq", "{login, id}"], { env, timeoutMs: 60000 });
  if (asked.missing) throw new HarnessError("Die GitHub-Kommandozeile (gh) ist auf diesem Rechner nicht zu finden. Installiere sie und versuch es noch einmal.", "GH_FEHLT");
  let who = null;
  try { who = JSON.parse(asked.stdout); } catch { /* unten */ }
  if (asked.code !== 0 || !who?.login || !Number.isInteger(who.id)) throw new HarnessError(`GitHub nennt im Konto des Agenten keine gültige Anmeldung: ${lastLine(asked)}`, "GITHUB");
  return { login: who.login, id: who.id };
}

/** Wer im Konto bei Claude angemeldet ist: { angemeldet, email }. Ohne Jahres-Zugang gefragt: Nur die Anmeldung im Browser kennt die E-Mail-Adresse. */
export async function claudeIdentity(ctx, out, slug, cwd) {
  const asked = await askClaude(out, ["auth", "status"], { env: accountEnvironment(ctx, out, slug), timeoutMs: 60000, cwd });
  if (asked.missing) throw new HarnessError("Die Claude-Kommandozeile (claude) ist auf diesem Rechner nicht zu finden. Installiere Claude Code und versuch es noch einmal.", "CLAUDE_FEHLT");
  let status = null;
  try { status = JSON.parse(asked.stdout); } catch { /* unten */ }
  if (!status || typeof status !== "object") throw new HarnessError(`Die Claude-Anmeldung im Konto ${slug} lässt sich nicht prüfen: ${lastLine(asked)}`, "CLAUDE_STATUS");
  return { angemeldet: status.loggedIn === true, email: typeof status.email === "string" ? status.email : null };
}
