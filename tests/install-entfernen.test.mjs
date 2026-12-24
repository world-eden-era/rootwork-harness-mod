// Entfernen und Austragen, wenn eine Datei kaputt ist, die sie lesen müssen: Dann ist danach alles, wie es war, und der Satz sagt, was zu tun ist. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { command, installer, snapshot } from "./install-helpers.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { enabled, HOOKS, hooksOf, projekt, quiet, registered } from "./projects-helpers.mjs";
import { claudeKnows, eingerichtet } from "./update-helpers.mjs";

const lokal = (dir) => path.join(dir, ".claude", "settings.local.json");
/** Alles, was Entfernen und Austragen ändern: die Dateien des Harness ohne Laufzeit und die Hooks je Projekt. */
const stand = (box, names) => {
  const files = Object.fromEntries(Object.entries(snapshot(box.harness)).filter(([name]) => !name.startsWith("runtime")));
  return { files, hooks: names.map((name) => hooksOf(projekt(box, name))) };
};

test("Ist die Datei von Claude in einem Projekt kaputt, ändert Entfernen nichts und sagt, was zu tun ist; danach geht es", (t) => {
  const names = ["eins", "gut", "zwei"];
  const box = eingerichtet(t, { vorher: (b) => { for (const name of names) makeRepo(projekt(b, name)); } });
  quiet(box);
  const file = lokal(projekt(box, "gut"));
  const heil = fs.readFileSync(file, "utf8");
  write(file, "{ kaputt");
  const vorher = stand(box, names);

  const answer = installer(box, ["uninstall"]);
  assert.equal(answer.ok, false);
  assert.ok(answer.satz.includes(file), answer.satz);
  assert.match(answer.satz, /Repariere .*oder benenn sie um.*Es wurde nichts geändert\.$/u);
  assert.deepEqual(stand(box, names), vorher);
  assert.deepEqual(vorher.hooks, [HOOKS, HOOKS, HOOKS]);
  assert.equal(claudeKnows(box).installed.length, 1, "Claude führt das Plugin weiter");

  write(file, heil);
  assert.equal(installer(box, ["uninstall"]).ok, true);
  assert.deepEqual([names.map((name) => hooksOf(projekt(box, name))), claudeKnows(box).installed.length], [[[], [], []], 0]);
});

test("Austragen nimmt den Git-Schutz nur, wenn auch das Plugin gehen kann; „projekt nachziehen“ nennt den Ausweg, und der stimmt", (t) => {
  const box = eingerichtet(t, { vorher: (b) => { for (const name of ["alpha", "beta"]) makeRepo(projekt(b, name)); } });
  quiet(box);
  const beta = projekt(box, "beta"); const kopie = path.join(box.base, "beta-kopie");
  git(beta, "worktree", "add", "-q", "--detach", kopie);
  assert.equal(enabled(kopie), true);
  // Kaputt ist nur die Arbeitskopie: Auch sie muss vorher angesehen sein.
  write(lokal(kopie), "{ kaputt");
  const vorher = stand(box, ["alpha", "beta"]);
  const answer = command(box, ["projekt", "austragen", "--projekt", "beta"]);
  assert.equal(answer.ok, false);
  assert.ok(answer.satz.includes(lokal(kopie)), answer.satz);
  assert.match(answer.satz, /Repariere .*oder benenn sie um/u);
  assert.deepEqual(stand(box, ["alpha", "beta"]), vorher);
  assert.deepEqual([hooksOf(beta), enabled(beta), registered(box)], [HOOKS, true, ["alpha", "beta"]]);

  const stuck = command(box, ["projekt", "nachziehen"]);
  assert.equal(stuck.ok, false);
  assert.ok(stuck.satz.includes(lokal(kopie)), stuck.satz);
  assert.match(stuck.satz, /Repariere .*oder benenn sie um.*noch einmal/u);
  assert.doesNotMatch(stuck.satz, /nichts geändert/u, "ein anderer Ordner kann schon nachgezogen sein");
  fs.renameSync(lokal(kopie), `${lokal(kopie)}.alt`);
  assert.equal(command(box, ["projekt", "nachziehen"]).ok, true);
  assert.equal(enabled(kopie), true);

  // Ein kaputtes Projekt hält ein anderes nicht auf.
  write(lokal(projekt(box, "alpha")), "[]");
  assert.equal(command(box, ["projekt", "austragen", "--projekt", "beta"]).ok, true);
  assert.deepEqual([hooksOf(beta), enabled(beta), enabled(kopie), registered(box)], [[], false, false, ["alpha"]]);
});
