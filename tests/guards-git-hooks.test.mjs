// Git-Hooks in Wegwerf-Repos. Der Push läuft wirklich über git, mit der Übertragung „ext::“ in ein zweites Wegwerf-Repo: für die Prüfung sieht das
// wie eine Adresse draußen aus, ohne Netz. Die Hooks und Einstellungen eines echten Projekts werden nie berührt.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { git, makeRepo, write } from "./helpers.mjs";
import { claude, protocol, said, setup } from "./guards-helpers.mjs";

async function installed(t, options) {
  const s = setup(t, options);
  const load = (file) => import(pathToFileURL(path.join(s.plugin, "core", ...file)).href);
  const hooks = await load(["guards", "git-hooks.mjs"]);
  const enable = await load(["lib", "enable.mjs"]);
  const dir = makeRepo(path.join(s.harness, "user-projects", "projekt"));
  const bare = path.join(s.base, "ziel.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare], { env: s.env });
  git(dir, "remote", "add", "origin", `ext::git %s ${bare.replaceAll("\\", "/")}`);
  const ctx = { ...s.ctx, pluginRoot: s.plugin };
  const push = (extra = {}, args = ["origin", "main"]) => spawnSync("git", ["-C", dir, "-c", "protocol.ext.allow=always", "push", ...args], { env: { ...s.env, ...extra }, encoding: "utf8" });
  return { ...s, ctx, dir, bare, push, hooks, enable };
}
const session = { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "abc-123" };

test("pre-push: aus einer Sitzung nur mit Ja, aus dem Terminal eines Menschen nie angehalten", async (t) => {
  const s = await installed(t);
  assert.deepEqual(await s.hooks.installGitHooks(s.ctx, s.dir), { installed: ["post-checkout", "pre-push"], foreign: [], problem: null });
  const transcript = path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl");
  protocol(transcript, said("Schau dir das an."));
  const refused = s.push(session);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Angehalten: Auf main oder master wird nur mit einem Ja im Chat hochgeladen/u);
  assert.equal(s.push(session, ["origin", "main:zweig"]).status, 0, "ein anderer Zweig ist frei");
  protocol(transcript, said("Push das auf main."));
  const allowed = s.push(session);
  assert.equal(allowed.status, 0, allowed.stderr);
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Mensch");
  assert.equal(s.push().status, 0, "Terminal ohne Claude");
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Sitzung");
  assert.notEqual(s.push(session).status, 0, "das Ja ist verbraucht");
});

test("pre-push liest die Sätze der Person mit denselben Regeln wie die Sperre vor dem Befehl", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  const transcript = path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl");
  const QUESTION = "Soll ich auf main hochladen?";
  for (const [entries, free] of [
    [[said("Push auf den Testzweig.")], false], [[said("Ich will vor dem Push alles sehen.")], false], [[said("Lade den Screenshot in Canva hoch.")], false], [[claude("Soll ich noch den Test bauen, bevor wir pushen?"), said("ja")], false],
    [[said("führ alles in main zusammen und push es")], true], [[claude(QUESTION), said("ja mach das und sag mir dann bescheid")], true],
  ]) {
    git(s.dir, "commit", "-q", "--allow-empty", "-m", "Neu");
    protocol(transcript, ...entries);
    const { status, stderr } = s.push(session);
    assert.equal(status === 0, free, JSON.stringify(entries));
    if (!free) assert.ok(stderr.includes(QUESTION), stderr);
  }
  // Ein Ja für die Tags gilt für genau diese Tags.
  protocol(transcript, said("Veröffentliche das Release."));
  git(s.dir, "tag", "v1");
  assert.equal(s.push(session, ["origin", "v1"]).status, 0);
  git(s.dir, "tag", "v2");
  assert.notEqual(s.push(session, ["origin", "v2"]).status, 0);
});

test("pre-push: Ist das Ja schon für einen Pull Request eingelöst, geht ein anderer Stand nicht mehr hinaus, derselbe schon", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  const transcript = path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl");
  const release = await import(pathToFileURL(path.join(s.plugin, "core", "guards", "release.mjs")).href);
  const merge = (headRefOid) => release.handle({ tool_name: "Bash", tool_input: { command: "gh pr merge 9 --squash" }, transcript_path: transcript },
    { ...s.ctx, settings: { ...s.ctx.settings }, cwd: s.dir, gh: async () => JSON.stringify({ baseRefName: "main", headRefName: "x", headRefOid, closingIssuesReferences: [] }) });
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Neu");
  protocol(transcript, claude("Soll ich auf main hochladen?"), said("ja"));
  assert.equal(await merge("f".repeat(40)), null);
  const refused = s.push(session);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /verbraucht/u);
  protocol(transcript, claude("Soll ich auf main hochladen?"), said("ja"));
  assert.equal(await merge(git(s.dir, "rev-parse", "HEAD").trim()), null);
  const same = s.push(session);
  assert.equal(same.status, 0, same.stderr);
});

test("pre-push: main und master in einem Push brauchen nur ein Ja, vor dem Befehl und im Hook", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  git(s.dir, "checkout", "-q", "-b", "master");
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Anderer Stand");
  const transcript = path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl");
  protocol(transcript, said("Schau dir das an."));
  assert.notEqual(s.push(session, ["origin", "master"]).status, 0, "master ist geschützt");
  protocol(transcript, said("Push beides."));
  const release = await import(pathToFileURL(path.join(s.plugin, "core", "guards", "release.mjs")).href);
  const command = { tool_name: "Bash", tool_input: { command: "git push origin main master" }, transcript_path: transcript };
  assert.equal(await release.handle(command, { ...s.ctx, cwd: s.dir }), null);
  const pushed = s.push(session, ["origin", "main", "master"]);
  assert.equal(pushed.status, 0, pushed.stderr);
  // Nur main ändert sich: Der Hook sieht master dann nicht mehr, dasselbe Ja deckt den Push trotzdem.
  git(s.dir, "checkout", "-q", "main");
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Weiter auf main");
  protocol(transcript, said("Push beides."));
  assert.equal(await release.handle(command, { ...s.ctx, cwd: s.dir }), null);
  const again = s.push(session, ["origin", "main", "master"]);
  assert.equal(again.status, 0, again.stderr);
});

test("pre-push: „nachMain“ lässt den Push auf main durch, ein Versionsstand braucht weiter „liveStellen“", async (t) => {
  const s = await installed(t, { settings: { projekte: { projekt: { nachMain: true } } } });
  await s.hooks.installGitHooks(s.ctx, s.dir);
  protocol(path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl"), said("Schau dir das an."));
  const pushed = s.push(session);
  assert.equal(pushed.status, 0, pushed.stderr);
  git(s.dir, "tag", "v1.0.0");
  const refused = s.push(session, ["origin", "v1.0.0"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Angehalten: Ein Release oder ein Versionsstand/u);
});

test("pre-push: freigabe.zweige wirkt auch im Hook", async (t) => {
  const s = await installed(t, { settings: { freigabe: { zweige: ["live"] } } });
  await s.hooks.installGitHooks(s.ctx, s.dir);
  protocol(path.join(s.env.CLAUDE_CONFIG_DIR, "projects", "ordner", "abc-123.jsonl"), said("Schau dir das an."));
  const refused = s.push(session, ["origin", "main:live"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Angehalten: Auf live wird nur/u);
  assert.equal(s.push(session).status, 0, "main steht hier nicht in der Liste");
});

test("pre-push: Ordner auf diesem Rechner sind frei; neben dem alten Harness prüft der Hook weiter", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  git(s.dir, "remote", "add", "lokal", s.bare);
  const toFolder = s.push(session, ["lokal", "main"]);
  assert.equal(toFolder.status, 0, toFolder.stderr);
  write(path.join(s.harness, ".claude", "settings.json"), { hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "node \"$CLAUDE_PROJECT_DIR/.claude/freigabe-sperre.js\"" }] }] } });
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Neu");
  assert.equal(s.push(session).status, 1);
});

test("post-checkout schaltet das Plugin in einer neuen Arbeitskopie ein, sonst nicht", async (t) => {
  const s = await installed(t, { settings: { projekte: { projekt: {} } } });
  await s.hooks.installGitHooks(s.ctx, s.dir);
  const copy = path.join(s.base, "kopie");
  git(s.dir, "worktree", "add", "-q", "--detach", copy);
  assert.equal(s.enable.isEnabled(s.harness, copy), true);
  git(s.dir, "checkout", "-q", "-b", "anderer");
  assert.equal(s.enable.isEnabled(s.harness, s.dir), false);
});

test("post-checkout lässt ein ausgetragenes Projekt in Ruhe, auch wenn sein Hook noch liegt", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  const copy = path.join(s.base, "kopie");
  git(s.dir, "worktree", "add", "-q", "--detach", copy);
  assert.equal(s.enable.isEnabled(s.harness, copy), false);
});

test("Hooks kommen und gehen nur im genannten Repo: Ein Ordner ohne brauchbares Git meint nie das Repo darüber", async (t) => {
  const s = await installed(t);
  await s.hooks.installGitHooks(s.ctx, s.dir);
  const inner = path.join(s.dir, "innen");
  fs.mkdirSync(path.join(inner, ".git"), { recursive: true });
  assert.match((await s.hooks.installGitHooks(s.ctx, inner)).problem, /kein Git-Repo/u);
  const removed = await s.hooks.removeGitHooks(s.ctx, inner);
  assert.deepEqual(removed.removed, []);
  assert.match(removed.problem, /Git sagt nicht/u);
  assert.equal(fs.existsSync(path.join(s.dir, ".git", "hooks", "pre-push")), true);
});

test("fremde Hooks bleiben, eigene werden entfernt, zweimal einrichten ändert nichts", async (t) => {
  const s = await installed(t);
  const own = path.join(s.dir, ".git", "hooks", "pre-push");
  write(own, "#!/bin/sh\nexit 0\n");
  const first = await s.hooks.installGitHooks(s.ctx, s.dir);
  assert.deepEqual([first.installed, first.foreign], [["post-checkout"], ["pre-push"]]);
  const before = fs.readFileSync(path.join(s.dir, ".git", "hooks", "post-checkout"), "utf8");
  await s.hooks.installGitHooks(s.ctx, s.dir);
  assert.equal(fs.readFileSync(path.join(s.dir, ".git", "hooks", "post-checkout"), "utf8"), before);
  assert.deepEqual(await s.hooks.removeGitHooks(s.ctx, s.dir), { removed: ["post-checkout"] });
  assert.equal(fs.readFileSync(own, "utf8"), "#!/bin/sh\nexit 0\n");
});

test("core.hooksPath: im Repo wird eingerichtet und ausgenommen, außerhalb gar nicht", async (t) => {
  const s = await installed(t);
  git(s.dir, "config", "core.hooksPath", ".githooks");
  const inside = await s.hooks.installGitHooks(s.ctx, s.dir);
  assert.equal(inside.installed.length, 2);
  assert.equal(git(s.dir, "status", "--porcelain"), "");
  git(s.dir, "config", "core.hooksPath", path.join(s.base, "gemeinsam"));
  const outside = await s.hooks.installGitHooks(s.ctx, s.dir);
  assert.match(outside.problem, /außerhalb/u);
  assert.equal(fs.existsSync(path.join(s.base, "gemeinsam")), false);
  assert.match((await s.hooks.installGitHooks(s.ctx, s.base)).problem, /kein Git-Repo/u);
});
