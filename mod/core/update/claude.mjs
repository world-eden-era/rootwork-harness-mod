// Was der Harness bei Claude einträgt: je Konfigurationsordner seinen Marktplatz und das Plugin nur für den Harness-Ordner (--scope local). Projekten genügt die Zeile enabledPlugins
// (lib/enable.mjs). Claude merkt sich Plugins je Konfigurationsordner, darum wird in jedem eingetragen, unter dem eine Sitzung dieses Harness laufen kann.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { kontenEinstellungen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { enableFolder, marketName, pluginKey } from "../lib/enable.mjs";
import { claudeProgram, run } from "../lib/exec.mjs";
import { comparable, isDirectory, isInside } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { installedVersion, marketDir, pluginDir } from "./place.mjs";
import { readRecord, remember } from "./record.mjs";

const standardDir = (env) => path.join((process.platform === "win32" ? env.USERPROFILE : env.HOME) || os.homedir(), ".claude");

/** Die Claude-Ordner der Konten dieses Harness, soweit es sie gibt: [{ konto, ordner }]. */
export function claudeAccounts(harness) {
  const einstellungen = kontenEinstellungen(harness);
  const base = kontenWurzel(harness, einstellungen);
  const register = liesKontenRegister(base);
  const cli = liesRegister({ wurzel: harness }).clis.claude;
  const names = [...Object.keys(register.konten), ...(isDirectory(base) ? fs.readdirSync(base) : [])].filter((name) => /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u.test(name));
  return [...new Set(names)].sort().map((konto) => ({ konto, ordner: cliOrdner(kontenOrdner(harness, konto, { einstellungen, register }), cli) })).filter(({ ordner }) => isDirectory(ordner));
}

/** Die Konfigurationsordner: der laufende, der übliche (~/.claude, ihn nimmt die Desktop-App) und je Konto des Harness sein eigener. */
export function configDirs(harness, env) {
  const all = [env.CLAUDE_CONFIG_DIR, standardDir(env), ...claudeAccounts(harness).map(({ ordner }) => ordner)].filter(Boolean).map((dir) => path.resolve(dir));
  return [...new Map(all.map((dir) => [comparable(dir), dir])).values()];
}

/** Die Umgebung für einen Konfigurationsordner. Für den üblichen wird die Variable entfernt: Mit ihr legt Claude dort zusätzliche Dateien an. */
function environment(env, dir) {
  const next = { ...env };
  if (comparable(dir) === comparable(standardDir(env))) delete next.CLAUDE_CONFIG_DIR;
  else next.CLAUDE_CONFIG_DIR = dir;
  return next;
}

async function claude(harness, env, dir, args) {
  const own = environment(env, dir);
  const program = claudeProgram(own);
  // Ein Skript statt eines Programms (Tests) läuft mit diesem Node.
  const [file, first] = program.endsWith(".mjs") ? [process.execPath, [program]] : [program, []];
  const ran = await run(file, [...first, "plugin", ...args, "--json"], { cwd: harness, env: own, timeoutMs: 120000 });
  if (ran.missing) throw new HarnessError("Die Claude-Kommandozeile (claude) ist auf diesem Rechner nicht zu finden. Installiere Claude Code und versuch es noch einmal.", "CLAUDE_FEHLT");
  let data = null;
  try { data = JSON.parse(ran.stdout); } catch { /* dann zählt der Ausgang */ }
  if (ran.code !== 0) {
    const reason = data?.message ?? (ran.stderr || ran.stdout).trim().split("\n").pop();
    throw new HarnessError(`Claude hat „claude plugin ${args.join(" ")}“ abgelehnt: ${reason || `Ausgang ${ran.code}`}`, "CLAUDE_ABGELEHNT");
  }
  return data;
}

const rows = (data) => (Array.isArray(data) ? data : []);

/** Wirft, wenn es claude nicht gibt: vor dem ersten Schreiben. */
export const requireClaude = (env) => claude(os.tmpdir(), env, env.CLAUDE_CONFIG_DIR || standardDir(env), ["marketplace", "list"]);

/**
 * Was Claude in diesem Konfigurationsordner von diesem Harness führt. `version` und `kopie`: die Kopie in seinem Zwischenspeicher; `gelesen`: der Ordner, aus dem es das Plugin nach
 * eigener Angabe liest. Gemessen am 24.12.2026 mit 2.1.332 und 2.1.355: Sitzungen laufen aus `gelesen`, die Kopie bleibt bei gleicher Nummer trotzdem alt. Ältere nennen nur einen Teil davon.
 */
export async function state(harness, env, dir) {
  const market = rows(await claude(harness, env, dir, ["marketplace", "list"])).some((row) => row.name === marketName(harness));
  const plugin = rows(await claude(harness, env, dir, ["list"])).find((row) => row.id === pluginKey(harness) && row.projectPath && comparable(row.projectPath) === comparable(harness));
  return { ordner: dir, marktplatz: market, plugin: Boolean(plugin), eingeschaltet: plugin?.enabled === true, version: plugin?.version ?? plugin?.folderVersion ?? null, kopie: plugin?.installPath ?? null, gelesen: plugin?.readFromFolder ?? null };
}

const filesIn = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? filesIn(file, base) : [path.relative(base, file).split(path.sep).join("/")];
});

/** Ob in Claudes Kopie genau die Dateien der Fassung liegen. Was Claude selbst darin ablegt (gemessen: .in_use und erzeugte Typen), zählt nicht. In kleinen Gruppen gleichzeitig gelesen: rund 100 statt 300 Millisekunden, und nie zu viele offene Dateien. */
async function sameFiles(source, copy) {
  if (!isDirectory(copy)) return false;
  const counts = (name) => !name.startsWith(".claude-plugin/types/");
  const wanted = new Set(filesIn(source).filter(counts));
  if (filesIn(copy).some((name) => counts(name) && !name.startsWith(".") && !wanted.has(name))) return false;
  const same = async (name) => { try { const [a, b] = await Promise.all([source, copy].map((dir) => fs.promises.readFile(path.join(dir, name)))); return a.equals(b); } catch { return false; } };
  const names = [...wanted];
  for (let at = 0; at < names.length; at += 32) if (!(await Promise.all(names.slice(at, at + 32).map(same))).every(Boolean)) return false;
  return true;
}

/** Warum das, was Claude hier führt, nicht die Fassung im Harness ist, als Satz; null, wenn Version und Inhalt stimmen. */
export async function outdated(harness, row) {
  const version = installedVersion(harness);
  if (!row.marktplatz || !row.plugin) return "Claude führt das Plugin dort nicht.";
  if (row.gelesen && comparable(row.gelesen) !== comparable(pluginDir(harness))) return `Claude liest das Plugin dort aus ${row.gelesen}.`;
  if (row.version && row.version !== version) return `Claude führt dort noch Version ${row.version}.`;
  if (row.kopie && !(await sameFiles(pluginDir(harness), row.kopie))) return `Claude führt dort von Version ${version} noch einen alten Inhalt.`;
  return null;
}

/** Ein Konto dieses Harness, dessen Ordner es nicht mehr gibt: Er wird nicht wieder angelegt. */
const gone = (harness, dir) => !isDirectory(dir) && !isDirectory(path.dirname(dir)) && isInside(dir, harness);

/** Trägt ein, was fehlt, und erneuert, was alt ist. Gibt zurück, ob sich etwas geändert hat; wirft, wenn Claude danach nicht die Fassung im Harness führt. */
export async function register(harness, env, dir) {
  if (gone(harness, dir)) return false;
  fs.mkdirSync(dir, { recursive: true });
  const now = await state(harness, env, dir);
  if (!now.marktplatz) await claude(harness, env, dir, ["marketplace", "add", marketDir(harness)]);
  if (!now.plugin) await claude(harness, env, dir, ["install", pluginKey(harness), "--scope", "local"]);
  if (now.marktplatz && now.plugin && !(await outdated(harness, now))) return false;
  await refresh(harness, env, dir);
  return true;
}

/** Nimmt Plugin und Marktplatz dieses Harness wieder weg, samt der Kopie in Claudes Zwischenspeicher. */
export async function unregister(harness, env, dir) {
  if (!isDirectory(dir)) return;
  const now = await state(harness, env, dir);
  if (now.plugin) await claude(harness, env, dir, ["uninstall", pluginKey(harness), "--scope", "local", "-y"]);
  if (now.marktplatz) await claude(harness, env, dir, ["marketplace", "remove", marketName(harness)]);
  fs.rmSync(path.join(dir, "plugins", "cache", marketName(harness)), { recursive: true, force: true });
}

/** Bringt Claude auf die Fassung im Harness und fragt nach, ob es sie wirklich führt. Gibt zurück, ob etwas zu tun war; wirft mit dem Grund, wenn es nicht gelang. */
export async function refresh(harness, env, dir) {
  if (gone(harness, dir)) return false;
  const key = pluginKey(harness);
  let row = await state(harness, env, dir);
  if (!(await outdated(harness, row))) return false;
  let refused = null;
  const attempt = async (steps) => {
    try { for (const step of steps) await claude(harness, env, dir, step); refused = null; }
    catch (error) { refused = error.message; }
    row = await state(harness, env, dir);
    return !(await outdated(harness, row));
  };
  const market = () => (row.marktplatz ? [] : [["marketplace", "add", marketDir(harness)]]);
  // „update“ holt nur eine andere Nummer. Bei gleicher Nummer sagt Claude, es sei alles da, und behält die alte Kopie: Dann hilft nur austragen und neu eintragen.
  if (row.plugin && row.version !== installedVersion(harness) && await attempt([...market(), ["update", key, "--scope", "local"]])) return true;
  if (await attempt([...market(), ...(row.plugin ? [["uninstall", key, "--scope", "local", "-y", "--keep-data"]] : []), ["install", key, "--scope", "local"]])) return true;
  // Beim Austragen nimmt Claude die Zeile im Harness-Ordner mit. Sie allein genügt ihm, um das Plugin dort zu laden, darum bleibt sie.
  await enableFolder(harness, harness);
  throw new HarnessError([await outdated(harness, row), refused].filter(Boolean).join(" "), "CLAUDE_NICHT_UEBERNOMMEN");
}

/**
 * Fragt Claude in jedem Konfigurationsordner, in dem der Harness eingetragen ist, was es führt, und bringt es auf die Fassung im Harness; `repair: false` sieht nur nach.
 * Gibt null zurück, wenn alles stimmt, sonst einen Satz mit dem Grund.
 */
export async function settle(harness, env, { repair = true } = {}) {
  const dirs = readRecord(harness)?.claude ?? [];
  if (repair && dirs.some((dir) => gone(harness, dir))) await remember(harness, (record) => { record.claude = record.claude.filter((dir) => !gone(harness, dir)); });
  const reasons = new Map();
  for (const dir of dirs.filter(isDirectory)) {
    let reason = null;
    try {
      if (repair) await register(harness, env, dir);
      else reason = await outdated(harness, await state(harness, env, dir));
    } catch (error) { reason = error.message; }
    if (reason) reasons.set(reason, [...(reasons.get(reason) ?? []), dir]);
  }
  if (!reasons.size) return null;
  return `Claude hat die Fassung, die im Harness liegt, nicht übernommen. ${[...reasons].map(([reason, where]) => `${where.join(" und ")}: ${reason}`).join(" ")}`;
}
