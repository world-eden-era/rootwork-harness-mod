// Helfer für das Aktualisieren und das Nachtragen beim Start einer Sitzung: ein nachgebautes claude mit eigener Kopie des Plugins (nach den Antworten von `claude plugin … --json`,
// gemessen am 24.12.2026 mit 2.1.332 und 2.1.355), eine Quelle mit neuen Fassungen und der echte Aufruf des Hooks.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { git, read, write } from "./helpers.mjs";

// Wie das echte: Beim Eintragen legt Claude eine Kopie an; „update“ holt nur eine andere Versionsnummer, bei gleicher Nummer sagt es „up_to_date“ und lässt die alte Kopie liegen;
// austragen und neu eintragen überschreibt sie. In <Konfigurationsordner>/fake-modus.json lässt sich je Befehl ein Fehlschlag einstellen: { "update": "Grund", "install": "Grund" }.
const FAKE_CLAUDE = `
import fs from "node:fs";
import path from "node:path";
const dir = process.env.CLAUDE_CONFIG_DIR || path.join(process.env.USERPROFILE || process.env.HOME, ".claude");
const file = path.join(dir, "fake-claude.json");
const read = (name, fallback) => { try { return JSON.parse(fs.readFileSync(name, "utf8")); } catch { return fallback; } };
const save = (name, value) => { fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, JSON.stringify(value)); };
const state = read(file, { markets: {}, installed: [], calls: [] });
const modes = read(path.join(dir, "fake-modus.json"), {});
const local = path.join(process.cwd(), ".claude", "settings.local.json");
const args = process.argv.slice(2).filter((part) => !["--json", "-y", "--scope", "local", "--keep-data"].includes(part));
const done = (value) => { process.stdout.write(JSON.stringify(value)); process.exit(0); };
const fail = (message) => { process.stdout.write(JSON.stringify({ outcome: "failed", message })); process.exit(1); };
const [, first, second, third] = args;
if (first !== "list" && second !== "list") { state.calls = [...(state.calls || []), args.slice(1).join(" ")]; save(file, state); }
if (modes[first]) fail(modes[first]);
if (first === "marketplace") {
  if (second === "list") done(Object.entries(state.markets).map(([name, folder]) => ({ name, source: "directory", path: folder })));
  if (second === "add") { const market = read(path.join(third, ".claude-plugin", "marketplace.json"), null); if (!market) fail("kein Marktplatz"); state.markets[market.name] = third; save(file, state); done({ outcome: "ok" }); }
  if (second === "remove") { delete state.markets[third]; save(file, state); done({ outcome: "ok" }); }
}
const folderOf = (id) => { const market = state.markets[id.split("@")[1]]; return market ? path.join(market, "rootwork-harness") : null; };
const versionIn = (folder) => (folder ? read(path.join(folder, ".claude-plugin", "plugin.json"), {}).version : undefined);
const copy = (id) => {
  const from = folderOf(id); const version = versionIn(from);
  const to = path.join(dir, "plugins", "cache", id.split("@")[1], "rootwork-harness", version);
  fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true });
  fs.mkdirSync(path.join(to, ".in_use"), { recursive: true });
  return { version, installPath: to };
};
if (first === "list") done(state.installed.map((entry) => ({ ...entry, enabled: (read(local, {}).enabledPlugins || {})[entry.id] === true, readFromFolder: folderOf(entry.id), folderVersion: versionIn(folderOf(entry.id)) })));
const mine = state.installed.find((entry) => entry.id === second && entry.projectPath === process.cwd());
if (first === "install") {
  if (!folderOf(second)) fail("Marktplatz unbekannt");
  if (!mine) state.installed.push({ id: second, scope: "local", projectPath: process.cwd(), ...copy(second) });
  save(file, state);
  const own = read(local, {}); save(local, { ...own, enabledPlugins: { ...own.enabledPlugins, [second]: true } }); done({ outcome: "ok" });
}
if (first === "uninstall") {
  state.installed = state.installed.filter((entry) => entry !== mine); save(file, state);
  const own = read(local, null); if (own && own.enabledPlugins) { delete own.enabledPlugins[second]; save(local, own); } done({ outcome: "ok" });
}
if (first === "update") {
  if (!mine) fail("nicht eingetragen");
  if (mine.version === versionIn(folderOf(second))) done({ outcome: "ok", updateOutcome: "up_to_date" });
  Object.assign(mine, copy(second)); save(file, state); done({ outcome: "ok", updateOutcome: "updated" });
}
fail("unbekannt: " + args.join(" "));
`;

export const manifest = (dir) => path.join(dir, ".claude-plugin", "plugin.json");
export const installed = (box) => read(manifest(pluginOf(box.harness))).version;
export const stateFile = (box) => path.join(box.harness, "runtime", "harness", "update.json");
export const state = (box) => { try { return read(stateFile(box)); } catch { return {}; } };
export const record = (box) => read(path.join(box.harness, ".rootwork-harness", "install.json"));
/** Was das nachgebaute claude in einem Konfigurationsordner weiß (ohne `dir`: im üblichen). */
export const claudeKnows = (box, dir = path.join(box.home, ".claude")) => { try { return read(path.join(dir, "fake-claude.json")); } catch { return { markets: {}, installed: [], calls: [] }; } };
/** Lässt einen Befehl des nachgebauten claude mit diesem Grund scheitern; ohne `modes` klappt wieder alles. */
export const claudeRefuses = (box, modes = {}, dir = path.join(box.home, ".claude")) => write(path.join(dir, "fake-modus.json"), modes);
/** Der Inhalt einer Datei in der Kopie, die Claude führt. */
export const copyText = (box, relative, dir) => { const row = claudeKnows(box, dir).installed[0]; try { return fs.readFileSync(path.join(row.installPath, relative), "utf8"); } catch { return null; } };

/** Die Quelle als Git-Repo, darin eine neue Fassung mit eigener Versionsnummer und einer Datei mehr. */
export function release(box, version, content = "export const neu = true;\n") {
  if (!fs.existsSync(path.join(box.source, ".git"))) git(box.source, "init", "-q");
  write(manifest(path.join(box.source, "mod")), { ...read(manifest(path.join(box.source, "mod"))), version });
  write(path.join(box.source, "mod", "core", "lib", "neu.mjs"), content);
  git(box.source, "add", "-A");
  git(box.source, "commit", "-q", "--allow-empty", "-m", version);
}

/** Ein eingerichteter Harness aus einer örtlichen Quelle, bei einem claude mit eigener Kopie. */
export function eingerichtet(t, { version = "1.0.0-alpha.1", vorher = () => {} } = {}) {
  const box = sandbox(t);
  write(box.env.ROOTWORK_CLAUDE, FAKE_CLAUDE);
  release(box, version);
  vorher(box);
  const answer = installer(box, ["install", "--quelle", box.source]);
  assert.equal(answer.ok, true, answer.satz);
  return box;
}

/** Der Hook, wie Claude ihn beim Start einer Sitzung aufruft; gibt den Text zurück, den die Sitzung bekommt. */
export function sessionStart(box, { cwd = box.harness, env = {} } = {}) {
  const ran = spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "hook.mjs")], { cwd, env: { ...box.env, ...env }, encoding: "utf8", input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: "s-1", cwd }) });
  return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput.additionalContext : "";
}

/** Wartet, bis `check` gilt und der Hintergrundprozess seine Sperre und seinen Nebenordner wieder weggeräumt hat. */
export async function until(box, check) {
  const busy = () => {
    const runtime = path.join(box.harness, "runtime", "harness");
    const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
    return names(runtime).some((name) => name.startsWith("update-")) || names(path.join(runtime, "locks")).length > 0;
  };
  for (const end = Date.now() + 40000; !check() || busy();) {
    assert.ok(Date.now() < end, `Das Nachsehen im Hintergrund ist nicht fertig geworden: ${JSON.stringify(state(box))}`);
    await sleep(200);
  }
  await sleep(500); // der Prozess endet; solange er läuft, lässt sich der Ordner unter Windows nicht löschen
}

/** Tut so, als wäre zuletzt vor zwei Tagen nachgesehen worden. */
export const longAgo = (box) => write(stateFile(box), { ...state(box), versucht: new Date(Date.now() - 2 * 86400000).toISOString() });
