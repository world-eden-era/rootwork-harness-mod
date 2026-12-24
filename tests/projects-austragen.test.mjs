// Ein Projekt austragen: Plugin und Git-Schutz gehen mit, und es kommt nicht von selbst zurück. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { command, installer } from "./install-helpers.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { HOOKS, enabled, hooksOf, projekt, quiet, registered } from "./projects-helpers.mjs";
import { eingerichtet, sessionStart } from "./update-helpers.mjs";

test("Austragen nimmt den Git-Schutz aus Repo und Arbeitskopien mit; das Projekt kommt nicht von selbst zurück", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  const beta = makeRepo(projekt(box, "beta"));
  const kopie = path.join(box.base, "beta-kopie");
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "beta"]).ok, true);
  git(beta, "worktree", "add", "-q", "--detach", kopie);
  write(path.join(beta, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 0\n");
  const answer = command(box, ["projekt", "austragen", "--projekt", "beta"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual([hooksOf(beta), enabled(beta), enabled(kopie)], [[], false, false]);
  assert.equal(fs.existsSync(path.join(beta, ".git", "hooks", "pre-commit")), true, "Fremdes bleibt");
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS, "Andere Projekte bleiben geschützt");

  assert.equal(sessionStart(box).includes("beta"), false, "auch die Startfrage bietet es nicht mehr an");
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(installer(box, ["update"]).ok, true);
  assert.equal(command(box, ["projekt", "nachziehen"]).ok, true);
  git(beta, "worktree", "add", "-q", "--detach", path.join(box.base, "beta-kopie-2"));
  assert.deepEqual(registered(box), ["alpha"]);
  assert.deepEqual([hooksOf(beta), enabled(beta), enabled(kopie), enabled(path.join(box.base, "beta-kopie-2"))], [[], false, false, false]);

  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "beta"]).ok, true);
  assert.deepEqual([registered(box), hooksOf(beta), enabled(beta), enabled(kopie)], [["alpha", "beta"], HOOKS, true, true]);
});
