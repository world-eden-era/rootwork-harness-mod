// Projekte, die nach dem Einrichten eingetragen werden: Plugin und Git-Schutz kommen mit dem Eintragen. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { command, pluginOf } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { HOOKS, enabled, hooks, hooksOf, projekt, registered } from "./projects-helpers.mjs";
import { eingerichtet } from "./update-helpers.mjs";

test("Ein später eingetragenes Projekt bekommt mit dem Eintragen auch den Git-Schutz, in jeder Arbeitskopie", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS, "So kommt ein Projekt beim Einrichten herein");
  const beta = makeRepo(projekt(box, "beta"));
  const answer = command(box, ["projekt", "eintragen", "--projekt", "beta"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(hooksOf(beta), HOOKS);
  assert.equal(enabled(beta), true);
  // Der Hook zeigt auf das eingerichtete Plugin und wirkt: Eine neue Arbeitskopie bekommt das Plugin.
  assert.ok(fs.readFileSync(path.join(beta, ".git", "hooks", "pre-push"), "utf8").includes(pluginOf(box.harness).replaceAll("\\", "/")));
  git(beta, "worktree", "add", "-q", "--detach", path.join(box.base, "beta-kopie"));
  assert.equal(enabled(path.join(box.base, "beta-kopie")), true);

  // Hook-Ordner je Arbeitskopie: Auch eine Arbeitskopie, die es schon gab, ist geschützt.
  const gamma = makeRepo(projekt(box, "gamma"));
  git(gamma, "config", "core.hooksPath", ".githooks");
  git(gamma, "worktree", "add", "-q", "--detach", path.join(box.base, "gamma-kopie"));
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "gamma"]).ok, true);
  assert.deepEqual([hooks(path.join(gamma, ".githooks")), hooks(path.join(box.base, "gamma-kopie", ".githooks"))], [HOOKS, HOOKS]);
  assert.equal(git(gamma, "status", "--porcelain"), "");
});

test("Eine Arbeitskopie im Ordner eines anderen Harness gehört dorthin: Hier wird sie weder eingerichtet noch angemahnt", (t) => {
  const box = eingerichtet(t);
  const repo = makeRepo(projekt(box, "alpha"));
  const alt = path.join(box.base, "harness-alt");
  write(path.join(alt, ".rootwork-harness.json"), {});
  const copy = path.join(alt, ".claude", "worktrees", "karte-1");
  git(repo, "worktree", "add", "-q", "--detach", copy);
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "alpha"]).ok, true);
  assert.equal(enabled(repo), true);
  assert.equal(enabled(copy), false);
  assert.doesNotMatch(command(box, ["rechner", "pruefen"]).satz, /karte-1/u);
});

test("Der Import trägt ein Projekt mit Git-Schutz ein; was nicht ging, steht im Satz", async (t) => {
  const box = eingerichtet(t);
  const dir = makeRepo(projekt(box, "importiert"));
  // Genau dieser Aufruf steht in core/importer/index.mjs.
  const { registerProject } = await import(pathToFileURL(path.join(pluginOf(box.harness), "core", "projects", "commands.mjs")).href);
  await registerProject({ harness: box.harness, cwd: box.harness, env: box.env, pluginRoot: pluginOf(box.harness) }, "importiert", dir);
  assert.deepEqual(hooksOf(dir), HOOKS);
  assert.deepEqual(registered(box), ["importiert"]);

  const eigen = makeRepo(projekt(box, "eigene-hooks"));
  write(path.join(eigen, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 0\n");
  const answer = command(box, ["projekt", "eintragen", "--projekt", "eigene-hooks"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.match(answer.satz, /eigene.*pre-push|pre-push.*eigene/u);
  assert.equal(fs.readFileSync(path.join(eigen, ".git", "hooks", "pre-push"), "utf8"), "#!/bin/sh\nexit 0\n");
});

test("Liegt ein Projekt jetzt unter user-projects, gilt sein früherer Ordner nicht weiter", (t) => {
  const box = eingerichtet(t);
  const frueher = makeRepo(path.join(box.base, "daneben", "umzug"));
  const eintrag = () => read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte.umzug;
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "umzug", "--ordner", frueher]).ok, true);
  assert.equal(eintrag().ordner, frueher);
  assert.equal(command(box, ["einstellung", "setzen", "--projekt", "umzug", "--feld", "zweigeHochladen", "--wert", "ja"]).ok, true);
  const jetzt = makeRepo(projekt(box, "umzug"));
  const answer = command(box, ["projekt", "eintragen", "--projekt", "umzug"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(eintrag(), { zweigeHochladen: true }, "Der alte Ordner ist weg, die übrigen Einstellungen bleiben");
  assert.equal(command(box, ["projekt", "liste"]).daten.projekte.find((row) => row.id === "umzug").ordner, jetzt);
  assert.deepEqual(hooksOf(jetzt), HOOKS);
});

test("Ein Ordner ohne eigenes Git wird eingetragen, ohne das Repo des Harness anzufassen", (t) => {
  const box = eingerichtet(t, { vorher: (b) => { fs.mkdirSync(b.harness, { recursive: true }); makeRepo(b.harness); } });
  const kopie = path.join(box.base, "harness-kopie");
  git(box.harness, "worktree", "add", "-q", "--detach", kopie);
  assert.equal(enabled(kopie), true);
  fs.mkdirSync(projekt(box, "notizen"), { recursive: true });
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "notizen"]).ok, true);
  assert.equal(enabled(projekt(box, "notizen")), true);
  assert.equal(command(box, ["projekt", "austragen", "--projekt", "notizen"]).ok, true);
  assert.equal(enabled(projekt(box, "notizen")), false);
  assert.deepEqual([enabled(box.harness), enabled(kopie), hooksOf(box.harness)], [true, true, HOOKS], "Der Harness selbst bleibt geschützt");
});
