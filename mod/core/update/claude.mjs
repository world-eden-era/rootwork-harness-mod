// Was der Harness bei Claude einträgt: je Konfigurationsordner seinen Marktplatz und das Plugin nur für den Harness-Ordner (--scope local). Projekten genügt die Zeile enabledPlugins
// (lib/enable.mjs). Claude merkt sich Plugins je Konfigurationsordner, darum wird in jedem eingetragen, unter dem eine Sitzung dieses Harness laufen kann.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { marketName, pluginKey } from "../lib/enable.mjs";
import { claudeProgram, run } from "../lib/exec.mjs";
import { comparable, isDirectory } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { marketDir } from "./place.mjs";

const standardDir = (env) => path.join((process.platform === "win32" ? env.USERPROFILE : env.HOME) || os.homedir(), ".claude");

/** Die Konfigurationsordner: der laufende, der übliche (~/.claude, ihn nimmt die Desktop-App) und je Konto des Harness sein eigener. */
export function configDirs(harness, env) {
  const accounts = path.join(harness, ".accounts");
  const own = isDirectory(accounts) ? fs.readdirSync(accounts).map((name) => path.join(accounts, name, "claude")).filter(isDirectory) : [];
  const all = [env.CLAUDE_CONFIG_DIR, standardDir(env), ...own].filter(Boolean).map((dir) => path.resolve(dir));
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

/** Ob Marktplatz und Plugin in diesem Konfigurationsordner für diesen Harness eingetragen sind. */
export async function state(harness, env, dir) {
  const market = rows(await claude(harness, env, dir, ["marketplace", "list"])).some((row) => row.name === marketName(harness));
  const plugin = rows(await claude(harness, env, dir, ["list"])).find((row) => row.id === pluginKey(harness) && row.projectPath && comparable(row.projectPath) === comparable(harness));
  return { ordner: dir, marktplatz: market, plugin: Boolean(plugin), eingeschaltet: plugin?.enabled === true, version: plugin?.folderVersion ?? plugin?.version ?? null };
}

/** Trägt ein, was fehlt. Gibt zurück, ob sich etwas geändert hat. */
export async function register(harness, env, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const now = await state(harness, env, dir);
  if (!now.marktplatz) await claude(harness, env, dir, ["marketplace", "add", marketDir(harness)]);
  if (!now.plugin) await claude(harness, env, dir, ["install", pluginKey(harness), "--scope", "local"]);
  return !now.marktplatz || !now.plugin;
}

/** Nimmt Plugin und Marktplatz dieses Harness wieder weg, samt der Kopie in Claudes Zwischenspeicher. */
export async function unregister(harness, env, dir) {
  if (!isDirectory(dir)) return;
  const now = await state(harness, env, dir);
  if (now.plugin) await claude(harness, env, dir, ["uninstall", pluginKey(harness), "--scope", "local", "-y"]);
  if (now.marktplatz) await claude(harness, env, dir, ["marketplace", "remove", marketName(harness)]);
  fs.rmSync(path.join(dir, "plugins", "cache", marketName(harness)), { recursive: true, force: true });
}

/** Sagt Claude, dass im Ordner eine neue Fassung liegt. */
export const refresh = (harness, env, dir) => claude(harness, env, dir, ["update", pluginKey(harness), "--scope", "local"]);
