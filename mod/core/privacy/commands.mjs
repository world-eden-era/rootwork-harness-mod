// Bereich `lesen`: Eine Lesearbeit an einer geschützten Quelle läuft als eigener `claude`-Prozess unter der Anmeldung der Firma, mit den Sperren des
// Plugins und nur mit den prozessWerkzeugen der Quelle. Zurück kommt nur eine Antwort, in der die Prüfung nichts Geschütztes findet; nie ein Rückfall auf
// ein anderes Konto. Kopiert aus harness-core/datenschutz/auftrag.mjs. Eine Gesamtdauer gibt es nicht, nur den Stille-Wächter.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { kontenEinstellungen } from "../accounts/einstellungen.mjs";
import { belegPruefen, kontoUmgebung, variableEntfernen } from "../accounts/env.mjs";
import { cliEintrag, liesRegister } from "../accounts/register.mjs";
import { claudeProgram } from "../lib/exec.mjs";
import { isFile, writeJson } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { oldHarnessActive, runtimeDir } from "../lib/root.mjs";
import { runWatched } from "../lib/watch/silence-watch.mjs";
import { shortage } from "../system/memory.mjs";
import { firmLogin, problemText, readList, sameDirectory, SWITCH_VARIABLE } from "./list.mjs";
import { keyHits, personalData, secretKinds } from "./patterns.mjs";

// Vorgabe für datenschutz.modell und datenschutz.aufwand.
export const ORDER_MODEL = Object.freeze({ model: "sonnet", effort: "medium" });

export const FIXED_RULES = Object.freeze([
  "Die Antwort enthält keine geschützten Daten, nur Zähler, Kennungen und neutrale Beschreibungen.",
  "Aus Tabellen mit Spenden, Bankvorgängen und Finanzen werden nur Zähler und Aufbau gelesen.",
  "Ein ausführliches Ergebnis schreibst du nur dorthin, wo der Auftrag es nennt und wo es hingehört: in die Datenquelle selbst oder in die Ablage der Firma. In den Ordner der aufrufenden Sitzung schreibst du nichts.",
]);

// Eingebaute Werkzeuge, die der Lauf nur bekommt, wenn die Quelle sie ausdrücklich nennt: sie schreiben, starten Prozesse oder tragen Text nach außen.
const WITHHELD = ["Agent", "Edit", "NotebookEdit", "SendMessage", "Task", "WebFetch", "WebSearch", "Write"];
const GUARDED_TOOLS = "Bash|PowerShell|Monitor|Read|Grep|Edit|MultiEdit|Write|NotebookEdit|WebFetch|Agent|Task|mcp__.*";

/** Die Umgebung, aus der die des Kontos entsteht: ohne CLAUDE- und ANTHROPIC-Variablen (außer dem Ort der Git-Bash), ohne den Schalter und ohne einen fremden Harness. */
export function cleanEnvironment(base, platform = process.platform) {
  const env = { ...base };
  for (const name of Object.keys(env)) if (/^(?:CLAUDE|ANTHROPIC)/iu.test(name) && name.toUpperCase() !== "CLAUDE_CODE_GIT_BASH_PATH") delete env[name];
  for (const name of [SWITCH_VARIABLE, "ROOTWORK_HARNESS_DIR", "ROOTWORK_HARNESS_FENSTER"]) variableEntfernen(env, name, platform);
  return env;
}

/** Der Aufruf von claude; der Auftrag selbst geht über die Standardeingabe. */
export function claudeArguments({ tools, model, effort, settingsFile }) {
  const builtins = [...new Set(tools.filter((tool) => !tool.startsWith("mcp__")).map((tool) => tool.split("(")[0].trim()))];
  const denied = WITHHELD.filter((name) => !builtins.includes(name));
  return [
    "-p", "--model", model, ...(effort ? ["--effort", effort] : []), "--permission-mode", "dontAsk",
    "--tools", builtins.join(","), "--allowedTools", ...tools, ...(denied.length ? ["--disallowedTools", ...denied] : []),
    ...(tools.some((tool) => tool.startsWith("mcp__")) ? [] : ["--strict-mcp-config"]),
    "--setting-sources", "", "--settings", settingsFile, "--no-session-persistence", "--output-format", "json",
  ];
}

const prompt = (source, task) => [
  `Auftrag über die geschützte Quelle „${source.name}“ (${source.erklaerung}).`, "",
  "Feste Regeln:", ...FIXED_RULES.map((rule) => `- ${rule}`), "",
  "Auftrag:", task.trim(), "",
].join("\n");

const noLogin = (reason) => new HarnessError(`${reason} Es ist nichts gestartet.`, "KEINE_ANMELDUNG");

function sourceOf(harness, name) {
  const read = readList(harness);
  if (!read.list) throw noLogin(`Die Liste der geschützten Quellen ist ungültig: ${problemText(read)}.`);
  const source = read.list.quellen.find((entry) => entry.name.toLowerCase() === name.trim().toLowerCase());
  if (!source) throw new HarnessError(`Die Quelle „${name}“ steht nicht in ${read.file}. Eingestellt sind: ${read.list.quellen.map((entry) => `„${entry.name}“`).join(", ") || "keine"}.`, "QUELLE_UNBEKANNT");
  if (!source.prozessWerkzeuge.length) throw new HarnessError(`Die Quelle „${source.name}“ nennt keine prozessWerkzeuge; damit könnte der Lauf sie nicht lesen. Trag sie in ${read.file} ein.`, "QUELLE_OHNE_WERKZEUG");
  return { list: read.list, source };
}

/** Alles, was ohne einen Prozess feststeht: Konto, Organisation, Bindung, Anmeldung im Konten-Ordner und die Sperren. */
function checkLogin(ctx, list) {
  const { konto, organisation } = list.firmenAnmeldung;
  if (!konto) throw noLogin("Es ist keine Anmeldung der Firma eingestellt (firmenAnmeldung.konto ist leer).");
  if (!organisation) throw noLogin("firmenAnmeldung.organisation ist leer; ohne sie lässt sich nicht prüfen, wessen Anmeldung im Konto liegt.");
  const login = firmLogin(ctx.harness, list);
  if (!fs.existsSync(login.harness)) throw noLogin(`Den Harness-Ordner ${login.harness} aus firmenAnmeldung.harness gibt es nicht.`);
  const register = liesRegister();
  const accounts = kontenEinstellungen(login.harness);
  if (accounts.bind.claude === false) throw noLogin(`In ${login.harness} ist die Bindung von Claude aufgehoben; dann liefe der Lauf mit einer anderen Anmeldung.`);
  const guardedNames = new Set(["CLAUDE_CONFIG_DIR", ...(cliEintrag(register, "claude").entfernen ?? [])].map((name) => name.toUpperCase()));
  const kept = accounts.behalte.filter((name) => guardedNames.has(name.toUpperCase()));
  if (kept.length) throw noLogin(`In ${login.harness} bleiben ${kept.join(", ")} erhalten; damit könnte eine andere Anmeldung gelten.`);
  if (belegPruefen("claude", login.claudeDirectory, { register }).angemeldet !== true) {
    throw noLogin(`Im Konto ${konto} liegt keine Claude-Anmeldung. Anmelden kann nur ein Mensch: harness konto run --konto ${konto} --anmelden -- claude auth login.`);
  }
  const same = sameDirectory(login.harness, ctx.harness);
  const plugin = same ? ctx.pluginRoot : path.join(login.harness, ".rootwork-harness", "plugin", "rootwork-harness");
  if (!isFile(path.join(plugin, "core", "hook.mjs"))) throw noLogin(`In ${login.harness} ist der neue Harness nicht eingerichtet; ohne seine Sperren startet der Lauf nicht.`);
  if (oldHarnessActive(login.harness)) throw noLogin(`In ${login.harness} laufen noch die Sperren des alten Harness; dort liest der alte Befehl harness-core/datenschutz/auftrag.mjs.`);
  // Die Sperre jenes Harness muss den Lauf als Anmeldung der Firma erkennen, sonst sperrt sie die Quelle, die er lesen soll.
  if (!same) {
    const theirs = readList(login.harness);
    if (!theirs.list) throw noLogin(`Die Liste im Harness der Firma ist ungültig: ${problemText(theirs)}.`);
    const seen = theirs.list.quellen.length ? firmLogin(login.harness, theirs.list) : null;
    if (theirs.list.quellen.length && (!seen || !sameDirectory(seen.claudeDirectory, login.claudeDirectory))) throw noLogin(`In ${theirs.file} muss firmenAnmeldung.konto „${konto}“ stehen und firmenAnmeldung.harness leer sein.`);
  }
  return { ...login, plugin, organisation };
}

function childEnvironment(login, base, platform) {
  const env = kontoUmgebung(login.harness, login.account, { fuer: "kind", modus: "strikt", basis: cleanEnvironment(base, platform), plattform: platform, sichern: false });
  if (!env.CLAUDE_CONFIG_DIR || !sameDirectory(env.CLAUDE_CONFIG_DIR, login.claudeDirectory, platform)) throw noLogin(`Die Umgebung bindet Claude nicht an das Konto ${login.account}.`);
  return env;
}

const sameName = (first, second) => String(first ?? "").normalize("NFC").trim().toLowerCase() === String(second ?? "").normalize("NFC").trim().toLowerCase();

/** Angemeldet, über das Abo und in der eingestellten Organisation? Nichts aus der Antwort wird ausgegeben. */
async function checkIdentity(login, run) {
  const result = await run(["auth", "status"]);
  let status = null;
  try { status = JSON.parse(String(result.stdout ?? "")); } catch { /* unten */ }
  if (result.spawnError || result.hung || !status || typeof status !== "object") throw noLogin("Der Stand der Claude-Anmeldung im Konto lässt sich nicht lesen.");
  if (status.loggedIn !== true) throw noLogin(`Im Konto ${login.account} ist niemand bei Claude angemeldet.`);
  if (status.authMethod !== undefined && status.authMethod !== "claude.ai") throw noLogin(`Das Konto ${login.account} ist nicht über ein Abo bei claude.ai angemeldet.`);
  if (!sameName(status.orgName, login.organisation)) throw noLogin(`Die Anmeldung im Konto ${login.account} gehört nicht zur eingestellten Organisation „${login.organisation}“.`);
}

/** Welche der eingestellten Arten stehen in der Antwort? Nur die Arten, nie ein Treffer. */
export function answerKinds(answer, wanted) {
  const found = new Set(personalData(answer));
  if (secretKinds(answer).length || keyHits(answer).length) found.add("Schlüssel");
  return wanted.filter((kind) => found.has(kind));
}

const failedRun = (reason) => new HarnessError(reason, "LAUF_GESCHEITERT");

// Das Ergebnis der CLI (--output-format json) ist die letzte Zeile mit einem JSON-Objekt vom Typ result.
function readAnswer(result) {
  if (result.hung) throw failedRun("Der Lauf hing (keine Ausgabe und keine Rechenarbeit) und wurde beendet.");
  if (result.spawnError) throw failedRun("claude ließ sich nicht starten.");
  const value = String(result.stdout ?? "").split(/\r?\n/u).reverse().map((line) => { try { return JSON.parse(line); } catch { return null; } }).find((entry) => entry?.type === "result");
  if (!value) throw failedRun(`Der Lauf endete ohne lesbares Ergebnis (Ende-Code ${result.code}).`);
  if (result.code !== 0 || value.is_error === true || value.subtype !== "success" || typeof value.result !== "string") {
    const api = Number.isInteger(value.api_error_status) ? `, Antwort des Anbieters ${value.api_error_status}` : "";
    throw failedRun(`Der Lauf ist gescheitert (Ende-Code ${result.code}${api}).`);
  }
  const denied = [...new Set((value.permission_denials ?? []).map((entry) => String(entry?.tool_name ?? "")).filter((name) => /^[\w-]{1,200}$/u.test(name)))];
  return { answer: value.result, denied };
}

/** Führt einen Auftrag aus. `run`, `program` und `free` ersetzen in Tests den Stille-Wächter, claude und die Messung des Arbeitsspeichers. */
export async function order(ctx, { sourceName, task, run = runWatched, program, platform = process.platform, free }) {
  if (!String(sourceName ?? "").trim()) throw new HarnessError("Nenne die Quelle: --quelle <Name>.", "AUFRUF");
  if (!String(task ?? "").trim()) throw new HarnessError("Der Auftrag ist leer. Schreib ihn in eine Datei und nenne sie mit --auftrag-datei.", "AUFRUF");
  const { list, source } = sourceOf(ctx.harness, sourceName);
  const login = checkLogin(ctx, list);
  const env = childEnvironment(login, ctx.env, platform);
  const claude = program ?? claudeProgram(env, platform);
  const silenceMs = ctx.settings.datenschutz.stilleMinuten * 60_000;
  const call = (args, extra = {}) => run(claude, args, { cwd: login.harness, env, silenceMs, ...extra });
  const short = shortage(ctx.settings, { name: "Der Lese-Lauf", free });
  if (short) throw new HarnessError(short, "SPEICHER");
  await checkIdentity(login, call);
  const settingsFile = path.join(runtimeDir(login.harness), "tmp", `lese-auftrag-${randomUUID()}.json`);
  const hook = { type: "command", command: `node "${path.join(login.plugin, "core", "hook.mjs")}"`, timeout: 30 };
  writeJson(settingsFile, { hooks: { PreToolUse: [{ matcher: GUARDED_TOOLS, hooks: [hook] }] } });
  let result;
  try {
    const model = ctx.settings.datenschutz.modell ?? ORDER_MODEL.model;
    const effort = ctx.settings.datenschutz.aufwand ?? ORDER_MODEL.effort;
    result = await call(claudeArguments({ tools: source.prozessWerkzeuge, model, effort, settingsFile }), { input: prompt(source, task) });
  } finally { fs.rmSync(settingsFile, { force: true }); }
  const { answer, denied } = readAnswer(result);
  const withheld = answerKinds(answer, list.antwortpruefung.arten);
  if (withheld.length) throw new HarnessError(`Die Antwort ist zurückgehalten, weil die Prüfung darin ${withheld.join(", ")} fand. Stell den Auftrag so, dass nur Zähler, Kennungen und neutrale Beschreibungen zurückkommen.`, "ZURUECKGEHALTEN", { arten: withheld });
  return { ...done(`Geprüfte Antwort aus „${source.name}“:`, { quelle: source.name, antwort: answer, abgelehnt: denied }), text: answer };
}

async function readInput(args) {
  if (typeof args["auftrag-datei"] === "string") {
    try { return fs.readFileSync(path.resolve(args["auftrag-datei"]), "utf8"); } catch { throw new HarnessError(`Die Auftragsdatei ${args["auftrag-datei"]} ist nicht lesbar.`, "AUFRUF"); }
  }
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export const commands = {
  auftrag: {
    hilfe: "--quelle <Name> [--auftrag-datei <Datei>]   (sonst kommt der Auftrag über die Standardeingabe)",
    run: async (ctx, args) => order(ctx, { sourceName: args.quelle, task: await readInput(args) }),
  },
};
