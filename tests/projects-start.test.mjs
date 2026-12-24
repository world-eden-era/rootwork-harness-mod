// Was der Start einer Sitzung an den Projekten nachholt: neue und neu geklonte eintragen, liegen gebliebenen Git-Schutz wegnehmen. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { command } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { HOOKS, added, enabled, hooksOf, projekt, quiet, registered } from "./projects-helpers.mjs";
import { eingerichtet, sessionStart } from "./update-helpers.mjs";

test("Ein neues Repo unter user-projects wird beim nächsten Start eingetragen und genannt, danach nicht mehr", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  assert.equal(added(sessionStart(box)), "", "Bekanntes wird nicht genannt");
  const beta = makeRepo(projekt(box, "beta"));
  fs.mkdirSync(projekt(box, "nur-ein-ordner"));
  // Eine Arbeitskopie eines Projekts ist kein eigenes Projekt, auch wenn sie hier liegt.
  git(projekt(box, "alpha"), "worktree", "add", "-q", "--detach", projekt(box, "alpha-karte-1"));
  const text = sessionStart(box);
  assert.equal(added(text), "„beta“");
  assert.match(text, /harness projekt austragen --projekt beta/u);
  assert.equal(text.includes("alpha-karte-1"), false, "auch die Startfrage bietet die Arbeitskopie nicht als Projekt an");
  assert.deepEqual(registered(box), ["alpha", "beta"]);
  assert.deepEqual([hooksOf(beta), enabled(beta)], [HOOKS, true]);
  assert.equal(added(sessionStart(box)), "");
});

test("Ein eingetragenes Projekt, das neu geklont wurde, bekommt Plugin und Git-Schutz beim nächsten Start wieder", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  fs.rmSync(projekt(box, "alpha"), { recursive: true, force: true, maxRetries: 5 });
  assert.equal(sessionStart(box).includes("alpha"), false, "Ein fehlender Ordner ist kein Fehler");
  makeRepo(projekt(box, "alpha"));
  sessionStart(box);
  assert.deepEqual([hooksOf(projekt(box, "alpha")), enabled(projekt(box, "alpha"))], [HOOKS, true]);
  // Auch der Befehl holt beides nach.
  fs.rmSync(path.join(projekt(box, "alpha"), ".git", "hooks", "pre-push"));
  assert.equal(command(box, ["projekt", "nachziehen"]).ok, true);
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS);
});

test("Git-Schutz, den ein früheres Austragen liegen ließ, wird beim nächsten Start weggenommen", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  const settings = path.join(box.harness, ".rootwork-harness", "settings.json");
  const { alpha: _gone, ...rest } = read(settings).projekte;
  write(settings, { ...read(settings), projekte: rest });
  // Der Hook, den die alte Fassung liegen ließ, schaltet in einer neuen Arbeitskopie nichts mehr ein.
  git(projekt(box, "alpha"), "worktree", "add", "-q", "--detach", path.join(box.base, "alpha-kopie"));
  assert.equal(enabled(path.join(box.base, "alpha-kopie")), false);
  sessionStart(box);
  assert.deepEqual([hooksOf(projekt(box, "alpha")), registered(box)], [[], []]);
});

test("Lässt sich ein neues Repo nicht eintragen, sagt der Start den Grund, und die anderen kommen trotzdem", (t) => {
  const box = eingerichtet(t);
  quiet(box);
  const kaputt = makeRepo(projekt(box, "a-kaputt"));
  write(path.join(kaputt, ".claude", "settings.local.json"), "{ das ist kein JSON");
  makeRepo(projekt(box, "b-gut"));
  const text = sessionStart(box);
  assert.match(text, /a-kaputt/u);
  assert.match(text, /lässt sich nicht lesen/u);
  assert.match(text, /b-gut/u);
  assert.deepEqual(registered(box), ["b-gut"], "Ein halb eingetragenes Projekt bleibt nicht stehen");
});
