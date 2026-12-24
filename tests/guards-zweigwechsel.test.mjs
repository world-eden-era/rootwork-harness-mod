// Zusammenführen auf diesem Rechner: Welcher Zweig dabei ausgecheckt ist, sagt auch die Zeile selbst. An einer offenen Karte kommt so nichts auf main, und in die andere Richtung hält nichts auf.
// Die Befehle gehen nur als Text an die Sperre, ausgeführt wird keiner.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { deliveries, handle as release } from "../mod/core/guards/release.mjs";
import { handle as way } from "../mod/core/guards/way.mjs";
import { setup } from "./cards-helpers.mjs";
import { git, makeRepo } from "./helpers.mjs";
import { setup as guards } from "./guards-helpers.mjs";

const shell = (command) => ({ tool_name: "Bash", tool_input: { command } });

test("steht das Projekt auf dem Arbeitszweig, hält eine offene Karte jeden Weg nach main an", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  git(s.dir, "checkout", "-q", "-b", "zweig-a");
  const slashed = s.dir.replaceAll("\\", "/");
  for (const command of [
    "git checkout main && git merge zweig-a", "git switch main; git merge zweig-a", "git checkout main && git pull . zweig-a", "git branch -f main zweig-a", "git checkout -B main zweig-a", "git switch -C main zweig-a",
    `git --git-dir="${slashed}/.git" branch -f main zweig-a`, "git checkout -q main\ngit merge --no-ff -m 'Zusammenführen' zweig-a", "git update-ref refs/heads/main zweig-a",
  ]) assert.match((await way(shell(command), s.ctx()))?.block ?? "ging durch", /An der Karte 1 sind noch 2 Schritte offen/u, command);
  assert.equal(await way(shell("git merge andere-arbeit"), s.ctx()), null, "auf dem Arbeitszweig");
  git(s.dir, "checkout", "-q", "main");
  for (const command of [`git --git-dir="${slashed}/.git" merge zweig-a`, `git --git-dir "${slashed}/.git" merge zweig-a`, `GIT_DIR="${slashed}/.git" git merge zweig-a`]) {
    assert.match((await way(shell(command), s.ctx({ cwd: s.harness })))?.block ?? "ging durch", /offen/u, command);
  }
  // Von main in den Arbeitszweig liefert nichts aus.
  for (const command of ["git checkout zweig-a && git merge main", "git switch zweig-a; git merge main", "git switch -c neu && git merge zweig-a"]) assert.equal(await way(shell(command), s.ctx()), null, command);
  assert.match((await way(shell("git pull . zweig-a"), s.ctx()))?.block ?? "ging durch", /offen/u);
});

test("der Zweigwechsel in derselben Zeile zählt in beide Richtungen; zusammengeführt wird auf diesem Rechner ohne Ja", async (t) => {
  const s = guards(t);
  const repo = (name, branch) => {
    const dir = makeRepo(path.join(s.harness, "user-projects", name));
    git(dir, "remote", "add", "origin", "https://github.com/example/produkt.git");
    if (branch) git(dir, "checkout", "-q", "-b", branch);
    return dir;
  };
  const main = repo("auf-main"); const side = repo("auf-zweig", "zweig-a");
  const wrong = [];
  for (const [command, cwd, delivers] of [
    ["git merge zweig-a", main, true], ["git checkout main && git merge zweig-a", side, true], ["git switch main; git merge zweig-a", side, true], [`git -C "${side}" switch main && git -C "${side}" merge zweig-a`, main, true],
    ["git checkout - && git merge x", side, true], ["git checkout $ZIEL && git merge x", side, true], ["git switch zweig-a && git switch main && git merge x", main, true], [`git switch main && cd "${main}" && git merge x`, side, true],
    ["git pull . zweig-a", main, true], ["git branch -f main zweig-a", side, true], ["git branch --force main", side, true], ["git checkout -B main zweig-a", side, true], ["git switch -C main zweig-a", side, true],
    // Von main in den Arbeitszweig, nachziehen, ansehen
    ["git checkout zweig-a && git merge main", main, false], ["git switch zweig-a; git merge main", main, false], ["git checkout -b neu && git merge zweig-a", main, false], ["git switch -c neu; git pull . zweig-a", main, false], ["git merge main", side, false],
    ["git switch --detach main && git merge zweig-a", main, false], [`git -C "${side}" merge main`, main, false], [`git switch main && cd "${side}" && git merge x`, main, false], ["git checkout main -- a.md && git merge x", side, false],
    ["git merge origin/main", main, false], ["git checkout main && git merge FETCH_HEAD", side, false], ["git merge --ff-only @{u}", main, false], ["git pull", main, false], ["git pull origin main", main, false], ["git merge --abort", main, false],
    ["git branch -f zweig-a main", main, false], ["git branch -f main origin/main", side, false], ["git branch main", side, false], ["git checkout -B zweig-b main", main, false], ["git log main..zweig-a", main, false], ["git commit -m \"git merge zweig-a\"", main, false],
    ["git merge-base main zweig-a", main, false], ["git mergetool", main, false],
  ]) {
    const found = await deliveries(shell(command), { ...s.ctx, cwd });
    if (found.length !== (delivers ? 1 : 0)) wrong.push(`${delivers ? "nicht erkannt" : "zu Unrecht erkannt"}: ${command}`);
    if (delivers && found[0]) assert.equal(path.resolve(found[0].dir), command.includes(`cd "${main}"`) ? main : command.includes(`-C "${side}"`) ? side : cwd, command);
    // Ein Ja braucht nur, was den Rechner verlässt.
    if (await release(s.call(command), { ...s.ctx, cwd })) wrong.push(`verlangt ein Ja: ${command}`);
  }
  assert.deepEqual(wrong, []);
});
