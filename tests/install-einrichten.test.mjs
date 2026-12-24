// Einrichten, zweites Einrichten, zwei Harnesse nebeneinander und Entfernen.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pluginKey } from "../mod/core/lib/enable.mjs";
import { claudeState, command, installer, pluginOf, sandbox, snapshot } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";

const local = (dir) => path.join(dir, ".claude", "settings.local.json");
const ignored = (repo, file) => { try { git(repo, "check-ignore", "-q", file); return true; } catch { return false; } };

test("Einrichten legt alles an, ein zweiter Lauf ändert nichts, Entfernen nimmt nur das Eigene weg", (t) => {
  const box = sandbox(t);
  const { harness } = box;
  makeRepo(harness);
  const alpha = makeRepo(path.join(harness, "user-projects", "alpha"));
  write(path.join(harness, "user-projects", "notizen", "a.md"), "kein Repo\n");
  write(local(harness), { env: { A: "1" }, enabledPlugins: { "fremd@woanders": true } });
  write(path.join(harness, ".accounts", "person", "claude", "leer.txt"), "\n");

  const first = installer(box, ["install"]);
  assert.equal(first.ok, true, first.satz);
  assert.equal(first.daten.geaendert, true);
  const key = pluginKey(harness);
  assert.ok(fs.existsSync(path.join(pluginOf(harness), "core", "cli.mjs")));
  assert.equal(fs.existsSync(path.join(pluginOf(harness), "tests")), false);
  assert.equal(read(path.join(harness, ".rootwork-harness", "plugin", ".claude-plugin", "marketplace.json")).name, key.split("@")[1]);
  const settings = read(path.join(harness, ".rootwork-harness", "settings.json"));
  assert.deepEqual(Object.keys(settings.projekte), ["alpha"]);
  assert.deepEqual(read(local(harness)), { env: { GCM_INTERACTIVE: "never", GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "", A: "1" }, enabledPlugins: { "fremd@woanders": true, [key]: true } });
  assert.equal(read(local(alpha)).enabledPlugins[key], true);
  assert.equal(git(harness, "status", "--porcelain"), "", "Im Harness-Repo taucht nichts Neues auf");
  assert.ok(ignored(alpha, ".claude/settings.local.json"));
  const hook = path.join(alpha, ".git", "hooks", "post-checkout");
  assert.match(fs.readFileSync(hook, "utf8"), /# rootwork-harness post-checkout/u);
  for (const dir of [path.join(box.home, ".claude"), path.join(harness, ".accounts", "person", "claude")]) {
    assert.equal(claudeState(dir).installed[0]?.id, key, `Eingetragen in ${dir}`);
  }
  // Eingerichtet, aber niemand ist angemeldet: Das ist nicht in Ordnung, und die Selbstprüfung sagt es.
  const checked = installer(box, ["doctor"]);
  assert.equal(checked.ok, false);
  assert.ok(checked.daten.punkte.some((entry) => entry.id === "anmeldung-fehlt" && entry.stufe === "fehler"), checked.satz);
  assert.equal(command(box, ["einstellung", "zeigen", "--feld", "arbeitsweg"]).ok, true);

  const before = snapshot(box.base);
  const second = installer(box, ["install"]);
  assert.equal(second.ok, true, second.satz);
  assert.equal(second.daten.geaendert, false, second.satz);
  assert.deepEqual(snapshot(box.base), before);

  const gone = installer(box, ["--entfernen"]);
  assert.equal(gone.ok, true, gone.satz);
  assert.equal(fs.existsSync(path.join(harness, ".rootwork-harness", "plugin")), false);
  assert.equal(fs.existsSync(path.join(harness, ".rootwork-harness", "install.json")), false);
  assert.ok(fs.existsSync(path.join(harness, ".rootwork-harness", "settings.json")), "Die Einstellungen bleiben");
  assert.ok(fs.existsSync(path.join(alpha, "README.md")));
  assert.deepEqual(read(local(harness)), { env: { A: "1" }, enabledPlugins: { "fremd@woanders": true } });
  assert.equal(fs.existsSync(local(alpha)), false);
  assert.equal(fs.existsSync(hook), false);
  assert.equal(fs.readFileSync(path.join(alpha, ".git", "info", "exclude"), "utf8").includes("settings.local.json"), false);
  assert.ok(ignored(harness, ".accounts/"), "Was bleibt, bleibt ausgenommen");
  const known = claudeState(path.join(box.home, ".claude"));
  assert.deepEqual([known.markets, known.installed], [{}, []]);
  assert.equal(fs.existsSync(path.join(box.home, ".claude", "plugins", "cache", key.split("@")[1])), false, "Auch Claudes Kopie ist weg");
  assert.equal(installer(box, ["uninstall"]).daten.entfernt, false);
});

test("Eine Arbeitskopie eines anderen Repos wird kein eigenes Projekt", (t) => {
  const box = sandbox(t);
  const alpha = makeRepo(path.join(box.harness, "user-projects", "alpha"));
  const copy = path.join(box.harness, "user-projects", "alpha-kopie");
  git(alpha, "worktree", "add", "-q", copy, "-b", "kopie");
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(Object.keys(read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte), ["alpha"]);
  assert.equal(read(local(copy)).enabledPlugins[pluginKey(box.harness)], true, "Das Plugin gilt trotzdem auch dort");
});

test("Ein ausgetragenes Projekt kommt beim nächsten Einrichten nicht wieder, ein neues schon", (t) => {
  const box = sandbox(t);
  makeRepo(path.join(box.harness, "user-projects", "alpha"));
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(command(box, ["projekt", "austragen", "--projekt", "alpha"]).ok, true);
  makeRepo(path.join(box.harness, "user-projects", "beta"));
  assert.equal(installer(box, ["install"]).ok, true);
  assert.deepEqual(Object.keys(read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte), ["beta"]);
});

test("Zwei Harnesse nebeneinander laden je ihr eigenes Plugin, Entfernen des einen lässt den anderen", (t) => {
  const box = sandbox(t);
  const one = box.harness;
  const two = path.join(box.base, "zweiter", "harness");
  write(local(one), { env: { A: "1" } });
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(installer(box, ["install"], { harness: two }).ok, true);
  assert.notEqual(pluginKey(one), pluginKey(two));
  assert.deepEqual(Object.keys(read(local(one)).enabledPlugins), [pluginKey(one)]);
  assert.deepEqual(Object.keys(read(local(two)).enabledPlugins), [pluginKey(two)]);
  // Entfernen geht auch ohne das Repo, mit der Kopie im installierten Plugin.
  const gone = installer(box, ["uninstall"], { script: path.join(pluginOf(one), "core", "update", "install.mjs") });
  assert.equal(gone.ok, true, gone.satz);
  assert.equal(fs.existsSync(pluginOf(one)), false);
  assert.equal(fs.existsSync(path.join(one, "runtime")), false);
  assert.deepEqual(read(local(one)), { env: { A: "1" } });
  const left = claudeState(path.join(box.home, ".claude"));
  assert.deepEqual(left.installed.map((entry) => entry.id), [pluginKey(two)]);
  const other = installer(box, ["doctor"], { harness: two }).daten.punkte.map((entry) => entry.id);
  assert.deepEqual(other.filter((id) => ["plugin", "claude-eintrag", "eingeschaltet", "git-schutz"].includes(id)), [], "Dem anderen fehlt dadurch nichts");
});

test("Lehnt Claude das Plugin ab, gilt der Harness überall als nicht fertig eingerichtet, bis ein Lauf durchkommt; ein späterer Fehler nimmt das nicht zurück", (t) => {
  const box = sandbox(t);
  const mode = path.join(box.home, ".claude", "fake-modus.json");
  const record = () => read(path.join(box.harness, ".rootwork-harness", "install.json"));
  const finished = () => [installer(box, ["status"]).daten.eingerichtet, installer(box, ["doctor"]).daten.eingerichtet, !record().unfertig];
  for (const lauf of ["erster", "zweiter"]) {
    write(mode, { install: "Plugin-Speicher ist nicht beschreibbar" });
    const failed = installer(box, ["install"]);
    assert.equal(failed.ok, false, lauf);
    assert.match(failed.satz, /Plugin-Speicher ist nicht beschreibbar.*noch nicht fertig/u);
    assert.deepEqual(finished(), [false, false, false], lauf);
    assert.ok(installer(box, ["doctor"]).daten.punkte.some((entry) => entry.id === "einrichtung" && entry.stufe === "fehler"));
  }
  fs.rmSync(mode);
  assert.equal(installer(box, ["install"]).ok, true);
  assert.deepEqual(finished(), [true, true, true]);
  write(mode, { list: "Claude antwortet gerade nicht" });
  assert.equal(installer(box, ["install"]).ok, false);
  assert.equal(record().unfertig, undefined, "Eingerichtet war er schon");
});

test("Ohne claude wird nichts angelegt", (t) => {
  const box = sandbox(t);
  box.env.ROOTWORK_CLAUDE = path.join(box.base, "gibt-es-nicht.exe");
  const failed = installer(box, ["install"]);
  assert.equal(failed.ok, false);
  assert.equal(failed.code, "CLAUDE_FEHLT");
  assert.equal(fs.existsSync(box.harness), false);
});
