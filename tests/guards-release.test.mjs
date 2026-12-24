// Freigabe-Sperre: Push auf main und Release nur mit dem Ja der Person. Fälle aus test/freigabe-sperre.test.js des alten Harness, dazu Umgehungen.
// Echte Wegwerf-Repos mit erfundenen Adressen; kein Netz, nichts wird hochgeladen.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { deliveries, handle, releaseActions, writesSql } from "../mod/core/guards/release.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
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
    ["git push origin HEAD", side, null], ["git push", side, null], ["git push origin pkg/x", main, null], ["git push --tags", main, "release"], ["git push origin v1.0.0", main, "release"], ["git push origin refs/tags/neu", main, "release"],
    ["git push origin :main", side, null], ["git push --delete origin main", main, null], ["git push --dry-run origin main", main, null], ["git push origin main", local, null],
    [`git push "${path.join(s.base, "bare.git")}" main`, side, null], ["git push file:///tmp/bare.git main", side, null],
    ["echo git push origin main", main, null], ["git log --oneline", main, null], ["git commit -m \"push auf main\"", main, null],
    ["gh release view v1", main, null], ["gh api repos/example/produkt/releases", main, null], ["gh api repos/example/produkt/contents/a.md -X PUT -f branch=pkg/x", main, null],
    // Zusammenführen auf GitHub
    ["gh pr merge 12 --merge", main, "merge"], ["gh pr merge --squash --auto", main, "merge"], ["gh pr merge https://github.com/example/produkt/pull/12 --admin", main, "merge"],
    ["gh api -X PUT repos/example/produkt/pulls/3/merge", main, "merge"], ["gh api graphql -f query='mutation{mergePullRequest(input:{})}'", main, "merge"], ["gh pr merge 12 --disable-auto", main, null],
    ["gh pr view 12", main, null], ["gh pr create --title 'Merge das' --body x", main, null],
    // Seiten, Pakete, Funktionen, Datenbanken
    ["vercel --prod", main, "live"], ["npx vercel --prod", main, "live"], ["npx --yes vercel@latest --prod", main, "live"], ["vercel deploy --target=production", main, "live"],
    ["vercel --global-config x deploy --target production", main, "live"], ["vercel promote abc", main, "live"], ["vercel rollback", main, "live"], ["vercel alias set a b", main, "live"],
    ["vercel", main, null], ["vercel deploy", main, null], ["vercel build --prod", main, null], ["vercel ls", main, null], ["netlify deploy --prod", main, "live"], ["netlify deploy", main, null],
    ["npm publish", main, "live"], ["npx npm publish", main, "live"], ["pnpm publish --access public", main, "live"], ["yarn npm publish", main, "live"], ["npm publish --dry-run", main, null], ["npm test", main, null],
    ["supabase db push", main, "database"], ["npx supabase db push", main, "database"], ["supabase db push --local", main, null], ["supabase db reset", main, null], ["supabase db reset --linked", main, "database"],
    ["supabase functions deploy x", main, "live"], ["supabase migration new x", main, null], ["supabase functions serve", main, null],
    ["gh workflow run release.yml", main, "release"], ["gh workflow run pruefung.yml", main, null], ["gh workflow list", main, null],
    ["npm run deploy", main, "live"], ["npm run hinaus", main, "live"], ["npm run bauen", main, null], ["bash scripts/deploy.sh", main, "live"], ["node scripts/release.mjs", main, "live"],
    ["node scripts/release.mjs --dry-run", main, null], ["node scripts/bauen.mjs", main, null], ["cat scripts/deploy.sh", main, null],
    // Verkleidet: Kurzname, Variable
    ["git config alias.hoch push; git hoch origin main", main, "push"], ["git -c alias.hoch=push hoch --no-verify origin main", main, "push"], ["G=git; $G push origin main", main, "push"],
    ["env -u CLAUDECODE git push origin main", main, "push"], ["$g = 'git'; & $g push origin main", main, "push"],
    // Der Zweig einer Karte
    ["git push origin loop/issue-3", main, "branch"], ["git push -u origin HEAD:issue-3-liste", main, "branch"],
  ];
  write(path.join(main, "package.json"), { scripts: { hinaus: "npm run bauen && vercel --prod", bauen: "vite build --mode release" } });
  write(path.join(main, ".github", "workflows", "pruefung.yml"), "on: workflow_dispatch\njobs: { test: { steps: [{ run: npm test }] } }\n");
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

test("ein Pull Request in einen ungeschützten Zweig braucht kein Ja; sagt GitHub das Ziel nicht, gilt er als geschützt", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  const answers = { 7: "staging", 8: "main" };
  const ctx = { ...s.ctx, cwd: dir, gh: async (args) => { if (!answers[args[2]]) throw new Error("offline"); return JSON.stringify({ baseRefName: answers[args[2]], headRefName: "x", closingIssuesReferences: [] }); } };
  assert.equal(await handle(s.call("gh pr merge 7 --squash"), ctx), null);
  assert.match((await handle(s.call("gh pr merge 8 --squash"), ctx)).block, /^Angehalten: In main oder master wird nur mit einem Ja im Chat zusammengeführt/u);
  assert.ok((await handle(s.call("gh pr merge 9 --squash"), ctx)).block);
  assert.ok((await handle({ tool_name: "mcp__ccd_pr__set_auto_merge", tool_input: { enabled: true, url: "https://github.com/example/produkt/pull/8" }, transcript_path: s.transcript }, ctx)).block);
  assert.equal(await handle({ tool_name: "mcp__ccd_pr__set_auto_merge", tool_input: { enabled: false, url: "https://github.com/example/produkt/pull/8" } }, ctx), null);
  s.say(said("Führ den Pull Request zusammen."));
  assert.equal(await handle(s.call("gh pr merge 8 --squash"), ctx), null);
  assert.match((await handle(s.call("gh pr merge 9 --squash"), ctx)).block, /verbraucht/u);
});

test("das Prüfgate von super-board: führt es ohne Menschen zusammen, braucht es das Ja; wartet es auf ihn, nicht", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  write(path.join(dir, "auto.json"), { merge_policy: { default: "auto" } });
  write(path.join(dir, "mensch.json"), { merge_policy: { default: "human" } });
  const gate = (config) => releaseActions(`bash .claude/bin/super-board-merge-gate.sh --pr 5 --config ${config} --subject x`, dir, s.env);
  assert.deepEqual((await gate("auto.json")).map((action) => [action.kind, action.pull.nummer]), [["merge", 5]]);
  assert.deepEqual(await gate("mensch.json"), []);
});

test("Verbindungen zu Diensten: Vercel, Supabase und GitHub; Testziele sind frei", async (t) => {
  const s = setup(t, { settings: { freigabe: { testziele: ["prj_test"] } } });
  const table = [
    ["mcp__7e6d__create_deployment", { target: "production", name: "seite" }, "live"], ["mcp__7e6d__create_deployment", { name: "seite" }, null], ["mcp__7e6d__request_promote", { projectId: "p" }, "live"],
    ["mcp__7e6d__list_deployments", {}, null], ["mcp__a3fb__apply_migration", { project_id: "abc", query: "x" }, "database"], ["mcp__a3fb__apply_migration", { project_id: "prj_test", query: "x" }, null],
    ["mcp__a3fb__deploy_edge_function", { project_id: "abc" }, "live"], ["mcp__a3fb__execute_sql", { project_id: "abc", query: "select * from updates where name = 'drop'" }, null],
    ["mcp__a3fb__execute_sql", { project_id: "abc", query: "delete from t" }, "database"], ["mcp__a3fb__merge_branch", { branch_id: "b" }, "database"], ["mcp__a3fb__list_tables", {}, null],
    ["mcp__github__merge_pull_request", { owner: "a", repo: "b", pull_number: 3 }, "merge"], ["mcp__github__push_files", { branch: "main" }, "push"], ["mcp__github__push_files", { branch: "x" }, null],
    ["mcp__ccd_session__start_session", {}, null],
  ];
  for (const [tool_name, tool_input, kind] of table) {
    assert.deepEqual((await deliveries({ tool_name, tool_input }, s.ctx)).map((action) => action.kind), kind ? [kind] : [], `${tool_name} ${JSON.stringify(tool_input)}`);
  }
  const call = { tool_name: "mcp__a3fb__apply_migration", tool_input: { project_id: "abc", query: "x" }, transcript_path: s.transcript };
  assert.match((await handle(call, s.ctx)).block, /^Angehalten: Eine Datenbank im Netz/u);
  s.say(said("Spiel die Migration ein."));
  assert.equal(await handle(call, s.ctx), null);
  assert.equal(await handle(call, s.ctx), null, "ein zweiter Versuch kurz danach");
  assert.ok((await handle({ ...call, tool_input: { project_id: "andere" } }, s.ctx)).block);
  for (const [sql, writes] of [["select 1", false], ["with a as (select 1) select * from a -- delete", false], ["/* drop */ explain select 1", false], ["insert into t values (1)", true], ["select 1; drop table x", true]]) assert.equal(writesSql(sql), writes, sql);
});

test("„Zweige hochladen“ wirkt: ohne die Erlaubnis geht der Zweig einer Karte nur mit einem Ja hoch", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL, "loop/issue-3");
  const push = s.call("git push -u origin loop/issue-3");
  assert.match((await handle(push, { ...s.ctx, cwd: dir })).block, /weil „Zweige hochladen“ aus ist/u);
  assert.equal(await handle(push, { ...s.ctx, cwd: dir, settings: { ...s.ctx.settings, projekte: { projekt: { zweigeHochladen: true } } } }), null);
  s.say(said("Push den Zweig."));
  assert.equal(await handle(push, { ...s.ctx, cwd: dir }), null);
});

test("die Stufe entscheidet", async (t) => {
  const hint = setup(t, { settings: { sperren: { freigabe: "hinweis" } } });
  assert.ok((await handle(hint.call("gh release create v1"), hint.ctx)).hint);
  const off = setup(t, { settings: { sperren: { freigabe: "aus" } } });
  assert.equal(await handle(off.call("gh release create v1"), off.ctx), null);
});
