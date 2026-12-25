// Helfer für das Aktualisieren und das Nachtragen beim Start einer Sitzung: eine Quelle mit neuen Fassungen und der echte Aufruf des Hooks.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { command, installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { git, read, write } from "./helpers.mjs";

export const stand = (box) => command(box, ["aktualisierung", "stand"]);
export const jetzt = (box) => command(box, ["aktualisierung", "jetzt"]);
export const automatisch = (box) => assert.equal(command(box, ["einstellung", "setzen", "--feld", "aktualisierung", "--wert", "automatisch"]).ok, true);
/** Die Quelle ist weg, als wäre GitHub nicht zu erreichen; der Aufruf bringt sie zurück. */
export function ohneQuelle(box) {
  fs.renameSync(box.source, `${box.source}-weg`);
  return () => fs.renameSync(`${box.source}-weg`, box.source);
}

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

/** Der Hook nach einem Befehl, wie hooks.json ihn für dieses Werkzeug bestellt; gibt den Text zurück, den die Sitzung bekommt. */
export function afterTool(box, { tool = "Bash", input = { command: "git clone" }, cwd = box.harness } = {}) {
  const hooks = read(path.join(pluginOf(box.harness), "hooks", "hooks.json")).hooks.PostToolUse ?? [];
  if (!hooks.some((entry) => new RegExp(`^(?:${entry.matcher})$`, "u").test(tool))) return "";
  const ran = spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "hook.mjs")], { cwd, env: box.env, encoding: "utf8", input: JSON.stringify({ hook_event_name: "PostToolUse", session_id: "s-1", cwd, tool_name: tool, tool_input: input, tool_response: {} }) });
  return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput.additionalContext : "";
}

/** Wartet, bis `check` gilt und der Hintergrundprozess seine Sperre und seinen Nebenordner wieder weggeräumt hat. */
export async function until(box, check) {
  const busy = () => {
    const runtime = path.join(box.harness, "runtime", "harness");
    const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
    return names(runtime).some((name) => name.startsWith("update-")) || names(path.join(runtime, "locks")).length > 0;
  };
  // Während die Fassung getauscht wird, fehlt ihr Ordner einen Augenblick lang.
  const met = () => { try { return check(); } catch (error) { if (error.code !== "ENOENT") throw error; return false; } };
  for (const end = Date.now() + 40000; !met() || busy();) {
    assert.ok(Date.now() < end, `Das Nachsehen im Hintergrund ist nicht fertig geworden: ${JSON.stringify(state(box))}`);
    await sleep(200);
  }
  await sleep(500); // der Prozess endet; solange er läuft, lässt sich der Ordner unter Windows nicht löschen
}

/** Tut so, als wäre zuletzt vor zwei Tagen nachgesehen worden. */
export const longAgo = (box) => write(stateFile(box), { ...state(box), versucht: new Date(Date.now() - 2 * 86400000).toISOString() });
