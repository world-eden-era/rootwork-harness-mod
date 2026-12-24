// Helfer für Einrichten, Aktualisieren und Umstellen: ein Wegwerf-Harness, ein nachgebautes claude mit eigener Kopie des Plugins (nach den Antworten von `claude plugin … --json`,
// gemessen am 24.12.2026 mit 2.1.332 und 2.1.355) und der Aufruf der Einrichtung. Nichts davon rührt den echten Benutzerordner an.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { repo, tempDir, testEnv, write } from "./helpers.mjs";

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

/** Ein nachgebautes gh für `gh api user`: Es antwortet je Anmeldeordner (GH_CONFIG_DIR) mit dem Konto aus `users` ({ Anmeldename: { id, name } }), sonst wie ohne Netz. */
export const fakeGh = (users = {}) => `
import fs from "node:fs";
import path from "node:path";
const users = ${JSON.stringify(users)};
let login = null;
try { login = /user: *(\\S+)/u.exec(fs.readFileSync(path.join(process.env.GH_CONFIG_DIR, "hosts.yml"), "utf8"))?.[1]; } catch { login = null; }
if (process.argv.slice(2).join(" ") !== "api user" || !Object.hasOwn(users, login ?? "")) { process.stderr.write("kein Netz"); process.exit(1); }
process.stdout.write(JSON.stringify({ login, ...users[login] }));
`;

/** Eine feste Kopie von Einrichtung und Plugin: So ändert sich die Quelle während eines Tests nicht, und ein Test kann an ihr eine neue Fassung bauen. */
export function copySource(to) {
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(path.join(repo, "install.mjs"), path.join(to, "install.mjs"));
  // Zwischendateien, die ein Editor gerade schreibt, sind beim Kopieren schon wieder weg.
  fs.cpSync(path.join(repo, "mod"), path.join(to, "mod"), { recursive: true, filter: (from) => !from.split(path.sep).includes("tests") && !path.basename(from).includes(".tmp.") });
  return to;
}

/** Ein leerer Ort für einen Harness samt Umgebung mit dem nachgebauten claude. */
export function sandbox(t, { name = "harness" } = {}) {
  const base = tempDir(t);
  const home = path.join(base, "home");
  // Kein Test fragt das echte GitHub: Ohne eigene Vorgabe antwortet das nachgebaute gh wie ohne Netz.
  const env = testEnv(home, { ROOTWORK_CLAUDE: write(path.join(base, "claude.mjs"), FAKE_CLAUDE), ROOTWORK_GH: write(path.join(base, "gh.mjs"), fakeGh()), GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid" });
  return { base, home, env, harness: path.join(base, name), source: copySource(path.join(base, "quelle")) };
}

const lastLine = (ran) => { try { return JSON.parse(ran.stdout.trim().split("\n").pop()); } catch { throw new Error(`Keine Antwort: ${ran.stderr || ran.stdout}`); } };

/** `node <quelle>/install.mjs <args> --target <Harness> --json`; `script` für die Kopie, die das installierte Plugin mitbringt. */
export function installer(box, args, { source = box.source, harness = box.harness, script = path.join(source, "install.mjs") } = {}) {
  const ran = spawnSync(process.execPath, [script, ...args, "--target", harness, "--json"], { env: box.env, encoding: "utf8" });
  return { ...lastLine(ran), ausgang: ran.status };
}

export const pluginOf = (harness) => path.join(harness, ".rootwork-harness", "plugin", "rootwork-harness");

/** Ein Befehl des installierten Plugins, wie im Fenster (`session`: wie aus einer Claude-Sitzung). */
export function command(box, args, { harness = box.harness, session = false } = {}) {
  const ran = spawnSync(process.execPath, [path.join(pluginOf(harness), "core", "cli.mjs"), ...args, "--json"], { cwd: harness, env: { ...box.env, ...(session ? { CLAUDECODE: "1" } : {}) }, encoding: "utf8" });
  return { ...lastLine(ran), ausgang: ran.status };
}

/** Die Einrichtung wie im Terminal, ohne --json: { ausgang, text }. */
export function terminal(box, args, { harness = box.harness } = {}) {
  const ran = spawnSync(process.execPath, [path.join(box.source, "install.mjs"), ...args, "--target", harness], { env: box.env, encoding: "utf8" });
  return { ausgang: ran.status, text: `${ran.stdout}${ran.stderr}` };
}

/** Der Start einer Sitzung, wie Claude ihn meldet: der Text, den die Sitzung vom eingerichteten Plugin bekommt. */
export function sessionText(box, { source = "startup", session = "s-1" } = {}) {
  const input = JSON.stringify({ hook_event_name: "SessionStart", source, session_id: session, cwd: box.harness });
  const ran = spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "hook.mjs")], { cwd: box.harness, input, env: box.env, encoding: "utf8" });
  return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput?.additionalContext ?? "" : "";
}

export const claudeState = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, "fake-claude.json"), "utf8")); } catch { return { markets: {}, installed: [] }; } };

/** Alle Dateien unter `dir` mit ihrer Prüfsumme (ohne Git-Interna), um „nichts geändert“ zu messen. */
export function snapshot(dir, base = dir, found = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.name === ".git" && entry.isDirectory()) { const exclude = path.join(file, "info", "exclude"); if (fs.existsSync(exclude)) found[path.relative(base, exclude)] = fs.readFileSync(exclude, "utf8"); continue; }
    if (entry.isDirectory()) snapshot(file, base, found);
    else found[path.relative(base, file)] = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  }
  return found;
}
