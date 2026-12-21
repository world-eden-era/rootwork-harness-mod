// Aktualisieren aus einem örtlichen Ersatz für das Repo auf GitHub: auf Knopfdruck, beim Start einer Sitzung und mit einer kaputten neuen Fassung.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";
import { readSettings } from "../mod/core/lib/settings.mjs";
import { compareVersions, gitEnvironment } from "../mod/core/update/latest.mjs";
import { command, installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { git, read, write } from "./helpers.mjs";

const manifest = (dir) => path.join(dir, ".claude-plugin", "plugin.json");
const installed = (box) => read(manifest(pluginOf(box.harness))).version;
const state = (box) => { try { return read(path.join(box.harness, "runtime", "harness", "update.json")); } catch { return {}; } };

/** Die Quelle als Git-Repo, darin eine neue Fassung mit eigener Versionsnummer und einer Datei mehr. */
function release(box, version, content = "export const neu = true;\n") {
  if (!fs.existsSync(path.join(box.source, ".git"))) git(box.source, "init", "-q");
  write(manifest(path.join(box.source, "mod")), { ...read(manifest(path.join(box.source, "mod"))), version });
  write(path.join(box.source, "mod", "core", "lib", "neu.mjs"), content);
  git(box.source, "add", "-A");
  git(box.source, "commit", "-q", "-m", version);
}
function eingerichtet(t) {
  const box = sandbox(t);
  release(box, "1.0.0-alpha.1");
  const answer = installer(box, ["install", "--quelle", box.source]);
  assert.equal(answer.ok, true, answer.satz);
  return box;
}
/** Wartet, bis `check` gilt und der Hintergrundprozess seine Sperre und seinen Nebenordner wieder weggeräumt hat. */
async function until(box, check) {
  const busy = () => {
    const runtime = path.join(box.harness, "runtime", "harness");
    return fs.readdirSync(runtime).some((name) => name.startsWith("update-")) || fs.readdirSync(path.join(runtime, "locks")).length > 0;
  };
  for (const end = Date.now() + 40000; !check() || busy();) {
    assert.ok(Date.now() < end, `Das Nachsehen im Hintergrund ist nicht fertig geworden: ${JSON.stringify(state(box))}`);
    await sleep(200);
  }
  await sleep(500); // der Prozess endet; solange er läuft, lässt sich der Ordner unter Windows nicht löschen
}
const sessionStart = (box) => {
  const ran = spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "hook.mjs")], { cwd: box.harness, env: box.env, encoding: "utf8", input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: "s-1", cwd: box.harness }) });
  return ran.stdout ? JSON.parse(ran.stdout) : null;
};

test("Versionen werden nach ihrer Vorabkennung geordnet", () => {
  assert.equal(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.1"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0-rc.3"), 1);
  assert.equal(compareVersions("1.0.0-beta.1", "1.0.0-rc.1"), -1);
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
  assert.equal(compareVersions("neu", "1.0.0"), null);
});

test("Für git gilt nur die Anmeldung des Harness: ein fremdes Token aus der Umgebung kommt nicht mit", async (t) => {
  const box = sandbox(t);
  write(path.join(box.harness, ".accounts", "person", "gh", "hosts.yml"), "github.com:\n    user: ersatz\n    oauth_token: ersatz-ohne-wert\n");
  const env = { ...box.env, GH_TOKEN: "fremdes-token", GITHUB_TOKEN: "fremdes-token" };
  const made = await gitEnvironment({ harness: box.harness, env, settings: readSettings(box.harness), session: null, project: null }, box.source);
  assert.deepEqual([made.env.GH_TOKEN, made.env.GITHUB_TOKEN], [undefined, undefined]);
  assert.ok(made.env.GH_CONFIG_DIR.startsWith(box.harness), made.env.GH_CONFIG_DIR);
});

test("Auf Knopfdruck: neue Fassung holen, die vorige behalten; eine kaputte bleibt draußen", (t) => {
  const box = eingerichtet(t);
  assert.equal(command(box, ["aktualisierung", "jetzt"]).daten.aktualisiert, false);

  release(box, "1.0.0-alpha.2");
  const done = command(box, ["aktualisierung", "jetzt"]);
  assert.equal(done.ok, true, done.satz);
  assert.equal(done.daten.aktualisiert, true);
  assert.equal(installed(box), "1.0.0-alpha.2");
  assert.ok(fs.existsSync(path.join(pluginOf(box.harness), "core", "lib", "neu.mjs")));
  assert.equal(read(manifest(path.join(box.harness, ".rootwork-harness", "plugin-vorher"))).version, "1.0.0-alpha.1");
  assert.equal(read(path.join(box.harness, ".rootwork-harness", "install.json")).version, "1.0.0-alpha.2");
  const after = command(box, ["aktualisierung", "stand"]).daten;
  assert.deepEqual([after.installiert, after.neuer, after.fehler], ["1.0.0-alpha.2", false, null]);
  assert.ok(after.aktualisiert);
  assert.deepEqual(fs.readdirSync(path.join(box.harness, "runtime", "harness")).filter((name) => name.startsWith("update-")), [], "Der Nebenordner ist weg");

  release(box, "1.0.0-alpha.3", "das ist kein JavaScript {\n");
  const broken = command(box, ["aktualisierung", "jetzt"]);
  assert.equal(broken.ok, false);
  assert.equal(broken.code, "FASSUNG_KAPUTT");
  assert.equal(installed(box), "1.0.0-alpha.2");
  assert.match(command(box, ["aktualisierung", "stand"]).satz, /neu\.mjs/u);
});

test("Beim Start einer Sitzung: ohne „automatisch“ nur ein Hinweis, mit „automatisch“ wird eingesetzt", async (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.2");
  sessionStart(box);
  await until(box, () => state(box).geprueft);
  assert.equal(state(box).neuer, true);
  assert.equal(installed(box), "1.0.0-alpha.1");
  const second = sessionStart(box);
  assert.match(second.hookSpecificOutput.additionalContext, /neuere Fassung \(1\.0\.0-alpha\.2/u);
  assert.equal(state(box).versucht, state(box).geprueft, "Höchstens einmal am Tag");

  assert.equal(command(box, ["einstellung", "setzen", "--feld", "aktualisierung", "--wert", "automatisch"]).ok, true);
  write(path.join(box.harness, "runtime", "harness", "update.json"), { ...state(box), versucht: new Date(Date.now() - 2 * 86400000).toISOString() });
  sessionStart(box);
  await until(box, () => installed(box) === "1.0.0-alpha.2" && state(box).aktualisiert);
});
