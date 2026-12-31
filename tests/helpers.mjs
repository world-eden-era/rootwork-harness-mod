// Gemeinsame Helfer der Tests: ein Wegwerf-Harness mit dem Plugin an seinem echten Platz und ein Wegwerf-Benutzerordner. Kein Test liest oder schreibt den echten Benutzerordner.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withDefaults } from "../mod/core/lib/settings.mjs";
import { answerForm, answerPoints, filled, workRules } from "../mod/core/rules/text.mjs";

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const source = path.join(repo, "mod");

/** Ohne eigene Einstellungen: was bei jeder Nachricht kommt, und wie ein fester Text mit dem Satz zu den Schaltern ausgegeben wird. */
export const unset = { settings: withDefaults({}), session: null, project: null };
export const BLOCK = workRules(unset);
export const FORM = answerForm(unset);
export const POINTS = answerPoints(unset);
export const EACH = `${BLOCK}\n\n${POINTS}`;
export const asSaid = (text) => filled(text, unset);

/**
 * Ein gh ohne Netz steht im Suchpfad ganz vorn, für diesen Prozess und alles, was er startet: Kein Test startet das echte gh. Unter Windows findet „spawn“ nur eine gh.exe; dort ist es
 * Node unter anderem Namen, das die Wörter des Aufrufs für eine Datei hält, sie nicht findet und mit einem Fehler endet. Wer Antworten braucht, gibt `ctx.gh` oder ein eigenes gh davor.
 */
function withoutRealGh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rh-gh-"));
  const file = path.join(dir, process.platform === "win32" ? "gh.exe" : "gh");
  if (process.platform !== "win32") fs.writeFileSync(file, "#!/bin/sh\necho 'Kein Netz im Test' >&2\nexit 1\n", { mode: 0o755 });
  else try { fs.linkSync(process.execPath, file); } catch { fs.copyFileSync(process.execPath, file); }
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH}`;
  process.on("exit", () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ein Kind läuft noch; der Ordner liegt im Ordner für Wegwerf-Dateien */ } });
}
withoutRealGh();

export function tempDir(t, name = "rh-test-") {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

export function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  return file;
}
export const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** Umgebung eines Tests: eigener Benutzerordner, eigene Ordner für Claude, gh und TEMP; keine Werte der laufenden Sitzung. */
export function testEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(CLAUDE|ANTHROPIC|ROOTWORK|GH_|GITHUB_|GIT_|GCM_|VERCEL|SUPABASE|GOOGLE)/iu.test(key)) env[key] = value;
  const at = (...parts) => { const dir = path.join(home, ...parts); fs.mkdirSync(dir, { recursive: true }); return dir; };
  return {
    ...env, USERPROFILE: home, HOME: home, APPDATA: at("AppData", "Roaming"), LOCALAPPDATA: at("AppData", "Local"), TEMP: at("tmp"), TMP: at("tmp"),
    CLAUDE_CONFIG_DIR: at(".claude"), GH_CONFIG_DIR: at("gh"), GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"), GIT_CONFIG_NOSYSTEM: "1", ROOTWORK_INSTALLER: path.join(home, "kein-installer.exe"), ...extra,
  };
}

/** Ein eingerichteter Harness: <dir>/harness mit Einstellungen und dem Plugin unter .rootwork-harness/plugin/rootwork-harness (als Verweis auf den Quellordner). */
export function makeHarness(t, { settings = {}, name = "harness" } = {}) {
  const base = tempDir(t);
  const harness = path.join(base, name);
  const home = path.join(base, "home");
  write(path.join(harness, ".rootwork-harness", "settings.json"), settings);
  fs.mkdirSync(path.join(harness, "user-projects"), { recursive: true });
  const plugin = path.join(harness, ".rootwork-harness", "plugin", "rootwork-harness");
  fs.mkdirSync(path.dirname(plugin), { recursive: true });
  fs.cpSync(path.join(source, "core"), path.join(plugin, "core"), { recursive: true });
  fs.cpSync(path.join(source, ".claude-plugin", "plugin.json"), path.join(plugin, ".claude-plugin", "plugin.json"));
  // Ein gh ohne Netz: Nach einer Anmeldung fragt der Harness gh nach dem Namen des Kontos, und kein Test fragt das echte GitHub.
  const env = testEnv(home, { ROOTWORK_GH: write(path.join(base, "gh.mjs"), "process.exit(1);\n") });
  /** Ein Aufruf des Befehls wie im Fenster; gibt die eine JSON-Zeile zurück. */
  const cli = (args, { cwd = harness, session = false, input } = {}) => {
    const ran = spawnSync(process.execPath, [path.join(plugin, "core", "cli.mjs"), ...args, "--json"], { cwd, input, encoding: "utf8", env: { ...env, ...(session ? { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: session === true ? "s-1" : session } : {}) } });
    return { ...JSON.parse(ran.stdout), ausgang: ran.status, stderr: ran.stderr };
  };
  /** Ein Hook-Ereignis wie von Claude; gibt die Antwort oder null zurück. */
  const hook = (input, { cwd = harness } = {}) => {
    const ran = spawnSync(process.execPath, [path.join(plugin, "core", "hook.mjs")], { cwd, input: JSON.stringify({ session_id: "s-1", cwd, ...input }), encoding: "utf8", env });
    return ran.stdout ? JSON.parse(ran.stdout) : null;
  };
  return { base, harness, home, plugin, env, cli, hook };
}

export function git(dir, ...args) {
  return execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "init.defaultBranch=main", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
export function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  write(path.join(dir, "README.md"), "Test\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "Anfang");
  return dir;
}
