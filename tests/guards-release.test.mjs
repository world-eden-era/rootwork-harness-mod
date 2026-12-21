// Freigabe-Sperre: Push auf main und Release nur mit dem Ja der Person. Fälle aus test/freigabe-sperre.test.js des alten Harness, dazu Umgehungen.
// Echte Wegwerf-Repos mit erfundenen Adressen; kein Netz, nichts wird hochgeladen.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { handle, releaseActions } from "../mod/core/guards/release.mjs";
import { git, makeRepo } from "./helpers.mjs";
import { said, setup } from "./guards-helpers.mjs";

const URL = "https://github.com/example/produkt.git";

function withRepo(s, name, url, branch = "main") {
  const dir = makeRepo(path.join(s.harness, "user-projects", name));
  git(dir, "remote", "add", "origin", url);
  if (branch !== "main") git(dir, "checkout", "-q", "-b", branch);
  return dir;
}

test("was nach main oder als Release hinausgeht", async (t) => {
  const s = setup(t);
  const main = withRepo(s, "auf-main", URL);
  const side = withRepo(s, "auf-zweig", URL, "pkg/x");
  const local = withRepo(s, "lokal", path.join(s.base, "bare.git"));
  // [Befehl, Ordner, Art oder null]
  const table = [
    ["git push origin main", main, "push"], ["git push -u origin main", main, "push"], ["git push origin HEAD:main", side, "push"], ["git push origin pkg/x:main", side, "push"],
    ["git push origin refs/heads/main", main, "push"], ["git push origin HEAD", main, "push"], ["git push", main, "push"], ["git push --force origin main", main, "push"],
    ["git push origin +main", main, "push"], ["git push --all origin", side, "push"], ["git push --mirror origin", side, "push"], ["git push origin main pkg/x", main, "push"],
    ["git push origin main && echo fertig", main, "push"], ["git push --no-verify origin main", main, "push"], ["bash -c \"git push origin main\"", main, "push"],
    ["pwsh -Command \"git push origin main\"", main, "push"], ["eval \"git push origin main\"", main, "push"], ["& git push origin main", main, "push"],
    ["git push origin main 2>&1", main, "push"], [`cd "${main}" && git push origin main`, side, "push"], [`git -C "${main}" push`, side, "push"], [`Set-Location "${main}"; git push`, side, "push"],
    ["git push origin $BRANCH", side, "push"], ["git push $REMOTE main", side, "push"], [`git push ${URL} main`, side, "push"], ["git push git@github.com:example/produkt.git HEAD:main", side, "push"],
    ["git push --repo=origin main", side, "push"], ["git push origin master", side, "push"], ["git push origin HEAD:master", side, "push"],
    ["gh release create v1 --notes x", main, "release"], ["gh release upload v1 datei.zip", main, "release"], ["gh -R example/produkt release create v2", main, "release"],
    ["gh api -X POST repos/example/produkt/releases -f tag_name=v1", main, "release"], ["gh api repos/example/produkt/git/refs/heads/main -X PATCH -f sha=abc", main, "push"],
    ["gh api repos/example/produkt/contents/a.md -X PUT -f message=x", main, "push"],
    ["gh repo create example/neu --private --source . --push", main, "push"], ["gh repo create example/neu --private --source . --push", side, null], ["gh repo create example/neu --private", main, null],
    ["git push origin HEAD", side, null], ["git push", side, null], ["git push origin pkg/x", main, null], ["git push --tags", main, null], ["git push origin v1.0.0", main, null],
    ["git push origin :main", side, null], ["git push --delete origin main", main, null], ["git push --dry-run origin main", main, null], ["git push origin main", local, null],
    [`git push "${path.join(s.base, "bare.git")}" main`, side, null], ["git push file:///tmp/bare.git main", side, null],
    ["echo git push origin main", main, null], ["git log --oneline", main, null], ["git commit -m \"push auf main\"", main, null], ["gh pr merge 12 --merge", main, null],
    ["gh release view v1", main, null], ["gh api repos/example/produkt/releases", main, null], ["gh api repos/example/produkt/contents/a.md -X PUT -f branch=pkg/x", main, null],
  ];
  for (const [command, cwd, kind] of table) {
    const actions = await releaseActions(command, cwd, s.env);
    assert.deepEqual(actions.map((action) => action.kind), kind ? [kind] : [], command);
  }
});

test("ohne Ja angehalten, mit Ja genau einmal je Stand", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  const ctx = { ...s.ctx, cwd: dir };
  const push = s.call("git push origin main");
  assert.match((await handle(push, ctx)).block, /^Angehalten: Auf main oder master wird nur mit einem Ja im Chat hochgeladen.*\.$/u);
  s.say(said("Ja, push auf main."));
  assert.equal(await handle(push, ctx), null);
  assert.equal(await handle(push, ctx), null);
  git(dir, "commit", "-q", "--allow-empty", "-m", "Neu");
  assert.match((await handle(push, ctx)).block, /verbraucht/u);
  assert.match((await handle(s.call("gh release create v1"), ctx)).block, /Release/u);
  s.say(said("Ja, push auf main."), said("Und veröffentliche das Release."));
  assert.equal(await handle(s.call("git push origin main && gh release create v1"), ctx), null);
});

test("freigabe.zweige wirkt: nur die genannten Zweige brauchen ein Ja", async (t) => {
  const s = setup(t, { settings: { freigabe: { zweige: ["live"] } } });
  const dir = withRepo(s, "projekt", URL);
  const ctx = { ...s.ctx, cwd: dir };
  for (const command of ["git push origin main", "git push origin master", "gh api repos/a/b/git/refs/heads/main -X PATCH -f sha=abc"]) assert.equal(await handle(s.call(command), ctx), null, command);
  for (const command of ["git push origin HEAD:live", "gh api repos/a/b/git/refs/heads/live -X PATCH -f sha=abc"]) assert.match((await handle(s.call(command), ctx))?.block ?? "", /^Angehalten: Auf live wird nur/u, command);
  s.say(said("Ab auf live damit."));
  assert.equal(await handle(s.call("git push origin HEAD:live"), ctx), null);
});

test("die Stufe entscheidet", async (t) => {
  const hint = setup(t, { settings: { sperren: { freigabe: "hinweis" } } });
  assert.ok((await handle(hint.call("gh release create v1"), hint.ctx)).hint);
  const off = setup(t, { settings: { sperren: { freigabe: "aus" } } });
  assert.equal(await handle(off.call("gh release create v1"), off.ctx), null);
});
