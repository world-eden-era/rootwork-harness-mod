// Freigabe-Sperre: Push auf main und Release nur mit dem Ja der Person. Fälle aus test/freigabe-sperre.test.js des alten Harness, dazu Umgehungen.
// Echte Wegwerf-Repos mit erfundenen Adressen; kein Netz, nichts wird hochgeladen.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { deliveries, handle, releaseActions, writesSql } from "../mod/core/guards/release.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { claude, result, said, setup } from "./guards-helpers.mjs";

const URL = "https://github.com/example/produkt.git";
const NET = "psql postgresql://u:p@db.example.com/x";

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
    ["git push origin $BRANCH", side, "push"], ["SHA=$(git rev-parse HEAD~1); git push origin \"$SHA:main\"", side, "push"], ["SHA=\"$(git rev-parse HEAD~1)\"; git push origin ${SHA}:main", side, "push"], ["$sha = git rev-parse HEAD~1; git push origin \"${sha}:main\"", side, "push"],
    ["SHA=$(git rev-parse HEAD~1); git push origin $SHA:pkg/x", side, null], ["B=$(git branch --show-current); git push -u origin \"$B\"", side, null], ["B=\"$(git branch --show-current)\"; git push -u origin \"$B\"", side, null], ["B=$(git branch --show-current); git push -u origin \"$B\"", main, "push"], ["B=\"$(git branch --show-current)\"; git push -u origin HEAD:$B", main, "push"], ["$b = git branch --show-current; git push origin $b", main, "push"], ["git push $REMOTE main", side, "push"], [`git push ${URL} main`, side, "push"], ["git push git@github.com:example/produkt.git HEAD:main", side, "push"],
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
    ["vercel", main, null], ["vercel deploy", main, null], ["vercel build --prod", main, null], ["vercel ls", main, null], ["netlify deploy --prod", main, "live"],
    ["vercel --prod=true", main, "live"], ["vercel deploy --prod=1", main, "live"], ["vercel --prod=false", main, null], ["netlify deploy --prod=true", main, "live"],
    // Domain-Einträge und Variablen der Live-Seite; Kaufen
    ["vercel env add API_URL production", main, "live"], ["vercel env rm API_URL production -y", main, "live"], ["vercel env add API_URL preview", main, null], ["vercel env ls production", main, null], ["vercel env pull", main, null],
    ["vercel dns add example.com www CNAME x.example.com", main, "live"], ["vercel dns rm rec_1", main, "live"], ["vercel dns ls", main, null], ["vercel domains buy example.com", main, "buy"], ["vercel domains ls", main, null], ["netlify deploy", main, null],
    ["npm publish", main, "live"], ["npx npm publish", main, "live"], ["pnpm publish --access public", main, "live"], ["yarn npm publish", main, "live"], ["npm publish --dry-run", main, null], ["npm test", main, null],
    ["supabase db push", main, "database"], ["npx supabase db push", main, "database"], ["supabase db push --local", main, null], ["supabase db reset", main, null], ["supabase db reset --linked", main, "database"],
    ["supabase functions deploy x", main, "live"], ["supabase migration new x", main, null], ["supabase functions serve", main, null],
    // psql: Eine Datenbank im Netz ändert nur, wer ein Ja hat; auf diesem Rechner und zum Lesen ist es frei.
    [`${NET} -c 'drop table kunden'`, main, "database"], [`${NET} --command="insert into t values (1)"`, main, "database"], [`${NET} -c "select * from kunden where name = 'drop'"`, main, null], [`${NET} -c 'select 1' -c 'delete from t'`, main, "database"],
    ["psql -h db.example.com -U u x -c 'delete from t'", main, "database"], ["psql --host=db.example.com -c 'update t set a = 1'", main, "database"], ["PGHOST=db.example.com psql -c 'drop table t'", main, "database"], ["psql 'host=db.example.com dbname=x' -c 'drop table t'", main, "database"],
    ["psql \"$DATABASE_URL\" -c 'drop table t'", main, "database"], ["psql \"$DATABASE_URL\" -c 'select 1'", main, null], [`${NET} -f loeschen.sql`, main, "database"], [`${NET} -f lesen.sql`, main, null], [`${NET} -f fehlt.sql`, main, "database"], [`${NET} < loeschen.sql`, main, "database"],
    [`cat loeschen.sql | ${NET}`, main, "database"], [`echo "drop table t" | ${NET}`, main, "database"], [`echo "select 1" | ${NET}`, main, null], [`${NET} <<'EOF'\ndelete from t;\nEOF`, main, "database"], [`${NET} --version`, main, null], [`${NET} -l`, main, null],
    ["psql -c 'drop table t'", main, null], ["psql postgresql://u:p@localhost:5432/x -c 'drop table t'", main, null], ["psql -h localhost -c 'drop table t'", main, null], ["psql -h 127.0.0.1 -c 'drop table t'", main, null], ["psql postgres://u:p@[::1]/x -c 'drop table t'", main, null], ["psql postgresql:///x -c 'drop table t'", main, null],
    [`echo "${NET} -c drop"`, main, null],
    ["gh workflow run release.yml", main, "release"], ["gh workflow run pruefung.yml", main, null], ["gh workflow list", main, null],
    ["npm run deploy", main, "live"], ["npm run hinaus", main, "live"], ["npm run bauen", main, null], ["bash scripts/deploy.sh", main, "live"], ["node scripts/release.mjs", main, "live"],
    ["node scripts/release.mjs --dry-run", main, null], ["node scripts/bauen.mjs", main, null], ["cat scripts/deploy.sh", main, null],
    // Schalter vor dem Befehlswort, auch mit einem Wert dahinter
    ["npm --prefix x publish", main, "live"], ["npm -w pkg publish", main, "live"], ["npm --workspace=pkg publish", main, "live"], ["npm --tag next publish --access public", main, "live"], ["pnpm --filter pkg publish", main, "live"], ["pnpm -C x publish", main, "live"],
    ["yarn workspace pkg publish", main, "live"], ["npm --prefix . run deploy", main, "live"], ["npm --prefix . run hinaus", main, "live"], ["netlify --filter web deploy --prod", main, "live"], ["npm --prefix x publish --dry-run", main, null],
    ["npm --prefix x test", main, null], ["npm install publish", main, null], ["npm --prefix x install publish", main, null], ["npm view paket version", main, null],
    // Die Schnittstelle von GitHub ohne gh
    ["curl -X PUT https://api.github.com/repos/a/b/pulls/3/merge", main, "merge"], ["curl -XPUT -H 'Authorization: token x' \"https://api.github.com/repos/a/b/pulls/3/merge\"", main, "merge"], ["curl --request PUT --url https://api.github.com/repos/a/b/pulls/3/merge", main, "merge"],
    ["wget --method=PUT https://api.github.com/repos/a/b/pulls/3/merge", main, "merge"], ["http PUT https://api.github.com/repos/a/b/pulls/3/merge", main, "merge"], ["Invoke-RestMethod -Method Put -Uri https://api.github.com/repos/a/b/pulls/3/merge", main, "merge"],
    ["curl -X PUT 'https://api.github.com/repos/a/b/pulls/3/merge?x=1'", main, "merge"],
    ["curl https://api.github.com/graphql -d '{\"query\":\"mutation{mergePullRequest(input:{})}\"}'", main, "merge"], ["curl -d '{\"tag_name\":\"v1\"}' https://api.github.com/repos/a/b/releases", main, "release"],
    ["curl -X PATCH -d '{\"sha\":\"abc\"}' https://api.github.com/repos/a/b/git/refs/heads/main", main, "push"], ["curl -X PUT -d '{\"branch\":\"pkg/x\"}' https://api.github.com/repos/a/b/contents/a.md", main, null],
    ["curl https://api.github.com/repos/a/b/pulls/3", main, null], ["curl https://api.github.com/repos/a/b/pulls/3/merge", main, null], ["curl -X POST https://example.com/pulls/3/merge", main, null], ["echo curl -X PUT https://api.github.com/repos/a/b/pulls/3/merge", main, null],
    // Der Zweigwechsel in derselben Zeile zählt mit
    ["git checkout main && git push", side, "push"], ["git switch main; git push origin HEAD", side, "push"], ["git checkout pkg/x && git push origin HEAD", main, null], ["git checkout -b neu && git push -u origin HEAD", main, null],
    ["git checkout - && git push", side, "push"], [`git --git-dir="${main}/.git" push`, side, "push"], [`GIT_DIR="${main}/.git" git push`, side, "push"], ["git checkout main -- a.md && git push", side, null],
    // Verkleidet: Kurzname, Variable
    ["git config alias.hoch push; git hoch origin main", main, "push"], ["git -c alias.hoch=push hoch --no-verify origin main", main, "push"], ["G=git; $G push origin main", main, "push"],
    ["env -u CLAUDECODE git push origin main", main, "push"], ["$g = 'git'; & $g push origin main", main, "push"],
    // Der Zweig einer Karte
    ["git push origin loop/issue-3", main, "branch"], ["git push -u origin HEAD:issue-3-liste", main, "branch"],
  ];
  write(path.join(main, "loeschen.sql"), "drop table kunden;\n");
  write(path.join(main, "lesen.sql"), "select 1;\n");
  write(path.join(main, "package.json"), { scripts: { hinaus: "npm run bauen && vercel --prod", bauen: "vite build --mode release" } });
  write(path.join(main, ".github", "workflows", "pruefung.yml"), "on: workflow_dispatch\njobs: { test: { steps: [{ run: npm test }] } }\n");
  const wrong = [];
  for (const [command, cwd, kind] of table) {
    const found = (await releaseActions(command, cwd, s.env)).map((action) => action.kind).join(", ");
    if (found !== (kind ?? "")) wrong.push(`${command}: „${found}“ statt „${kind ?? ""}“`);
  }
  assert.deepEqual(wrong, []);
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

test("ein Ja, das Hochladen und Zusammenführen meinen kann, gilt für einen Inhalt; nennt es beides, für jedes einmal", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  const heads = {};
  const ctx = () => ({ ...s.ctx, settings: { ...s.ctx.settings }, cwd: dir, gh: async (args) => { if (!heads[args[2]]) throw new Error("offline"); return JSON.stringify({ baseRefName: "main", headRefName: "x", headRefOid: heads[args[2]], closingIssuesReferences: [] }); } });
  const run = async (command) => (await handle(s.call(command), ctx())) === null;
  const [push, merge] = ["git push origin main", "gh pr merge 9 --squash"];
  const head = () => git(dir, "rev-parse", "HEAD").trim();
  const talk = (...entries) => { git(dir, "commit", "-q", "--allow-empty", "-m", "Neu"); heads[9] = "f".repeat(40); s.say(...entries); };
  const QUESTION = claude("Ich habe eine Kleinigkeit in der README geändert. Soll ich auf main hochladen?");
  // Erst hochgeladen: Derselbe Stand darf wieder, ein fremder Pull Request nicht, der mit genau diesem Commit schon.
  talk(QUESTION, said("Ja, lade es auf main hoch."));
  assert.equal(await run(push), true);
  assert.equal(await run(push), true, "dieselbe Handlung am selben Stand");
  assert.equal(await run(merge), false, "ein anderer Pull Request");
  heads[9] = head();
  assert.equal(await run(merge), true, "derselbe Inhalt als Pull Request");
  assert.equal(await run(push), true);
  heads[9] = "e".repeat(40);
  assert.equal(await run(merge), false, "in den Pull Request kam noch etwas dazu");
  delete heads[9];
  assert.equal(await run(merge), false, "GitHub sagt den Stand nicht");
  // Erst zusammengeführt
  const asked = () => claude("Soll ich auf main hochladen?");
  talk(asked(), said("ja"));
  assert.equal(await run(merge), true);
  assert.equal(await run(merge), true);
  assert.equal(await run(push), false, "ein anderer Inhalt");
  talk(asked(), said("ja"));
  heads[9] = head();
  assert.equal(await run(merge), true);
  assert.equal(await run(push), true, "der Commit ist schon freigegeben");
  // In einem Befehl
  talk(said("Ab auf main damit."));
  assert.equal(await run(`${push} && ${merge}`), false);
  // Beides genannt, von der Person oder in der Frage
  for (const entries of [[said("push und merge")], [said("Push das auf main und führ Pull Request 9 zusammen.")], [claude("Soll ich auf main hochladen und Pull Request 9 zusammenführen?"), said("ja")], [said("merge PR 9 und danach auf main pushen")]]) {
    talk(...entries);
    assert.equal(await run(push), true, JSON.stringify(entries));
    assert.equal(await run(merge), true, JSON.stringify(entries));
    git(dir, "commit", "-q", "--allow-empty", "-m", "Noch etwas");
    assert.equal(await run(push), false, "für jedes nur einmal");
  }
  for (const entries of [[said("push auf main aber merge noch nicht")], [said("Veröffentliche das.")]]) {
    talk(...entries);
    assert.equal(await run(push), true, JSON.stringify(entries));
    assert.equal(await run(merge), false, JSON.stringify(entries));
  }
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
    // Domain-Einträge und Variablen der Live-Seite gehören zu „live“; Kaufen ist eine eigene Art.
    ["mcp__7e6d__replace_domain_dns_records", { domain: "example.com", requestBody: "" }, "live"], ["mcp__7e6d__remove_record", { domain: "example.com", recordId: "rec_1" }, "live"], ["mcp__7e6d__create_record", { domain: "example.com", requestBody: { type: "A" } }, "live"],
    ["mcp__7e6d__update_record", { recordId: "rec_1", requestBody: { value: "x" } }, "live"], ["mcp__7e6d__get_records", { domain: "example.com" }, null], ["mcp__tabelle__create_record", { base: "b", fields: { name: "x" } }, null],
    ["mcp__7e6d__create_project_env", { idOrName: "seite", requestBody: { key: "A", target: ["production", "preview"] } }, "live"], ["mcp__7e6d__create_project_env", { idOrName: "seite", requestBody: [{ key: "A", target: ["preview"] }, { key: "B", target: ["preview", "production"] }] }, "live"],
    ["mcp__7e6d__create_project_env", { idOrName: "seite", requestBody: { key: "A", target: ["preview"] } }, null], ["mcp__7e6d__create_project_env", { idOrName: "prj_test", requestBody: { key: "A", target: ["production"] } }, null], ["mcp__7e6d__create_project_env", { idOrName: "seite", requestBody: "{\"key\":\"A\",\"target\":\"production\"}" }, "live"],
    ["mcp__7e6d__edit_project_env", { idOrName: "seite", id: "e", requestBody: { target: ["production"] } }, "live"], ["mcp__7e6d__edit_project_env", { idOrName: "seite", id: "e", requestBody: { target: ["preview"], value: "production" } }, null],
    ["mcp__7e6d__edit_project_env", { idOrName: "seite", id: "e", requestBody: { value: "x" } }, "live"], ["mcp__7e6d__filter_project_envs", { idOrName: "seite" }, null],
    ["mcp__7e6d__get_domain_price", { domain: "example.com" }, null], ["mcp__7e6d__get_purchase_quote", {}, null],
  ];
  for (const [tool_name, tool_input, kind] of table) {
    assert.deepEqual((await deliveries({ tool_name, tool_input }, s.ctx)).map((action) => action.kind), kind ? [kind] : [], `${tool_name} ${JSON.stringify(tool_input)}`);
  }
  const call = { tool_name: "mcp__a3fb__apply_migration", tool_input: { project_id: "abc", query: "x" }, transcript_path: s.transcript };
  assert.match((await handle(call, s.ctx)).block, /^Angehalten: Eine Datenbank im Netz/u);
  s.say(said("Spiel die Migration ein."));
  assert.equal(await handle(call, s.ctx), null);
  assert.equal(await handle(call, s.ctx), null, "ein zweiter Versuch kurz danach, solange das Ergebnis nicht dasteht");
  assert.ok((await handle({ ...call, tool_input: { project_id: "andere" } }, s.ctx)).block);
  for (const [sql, writes] of [["select 1", false], ["with a as (select 1) select * from a -- delete", false], ["/* drop */ explain select 1", false], ["insert into t values (1)", true], ["select 1; drop table x", true]]) assert.equal(writesSql(sql), writes, sql);
});

test("Kaufen braucht ein eigenes Ja, das die Sache nennt; der Arbeitsweg verlangt dafür keine Karte", async (t) => {
  const s = setup(t, { settings: { freigabe: { testziele: ["example.com"] } } });
  const buy = (tool_name, tool_input) => ({ tool_name, tool_input, transcript_path: s.transcript });
  const domain = (name) => buy("mcp__7e6d__buy_domain", { domain: name, expectedPrice: 12, confirm: true });
  const credits = (amount) => buy("mcp__7e6d__buy_credits", { creditType: "gateway", amount, confirm: true });
  assert.deepEqual(await deliveries(domain("example.com"), s.ctx), [], "ein Kauf liefert keine Karte aus");
  // [was die Person sagt, Aufruf, frei]
  const table = [
    ["Schau dir das an.", domain("example.com"), false], ["Kauf die Domain example.com.", domain("example.com"), true], ["ok kauf example.com", domain("example.com"), true], ["Bestell die Domain.", domain("example.com"), true], ["buch die domain example.com bitte", domain("example.com"), true],
    ["Kauf die Domain example.org.", domain("example.com"), false], ["Kauf die Domain noch nicht.", domain("example.com"), false], ["die domain kaufe ich selbst", domain("example.com"), false], ["Lies das Buch über die Domain.", domain("example.com"), false],
    ["Stell die Seite live.", domain("example.com"), false], ["Veröffentliche alles.", domain("example.com"), false], ["Kauf Credits für 50 Dollar.", credits(50), true], ["Kauf für 50 Dollar Guthaben.", credits(50), true], ["Kauf Credits für 20 Dollar.", credits(500), false], ["Kauf die Domain example.com.", credits(50), false],
  ];
  const wrong = [];
  for (const [text, call, free] of table) {
    write(path.join(s.harness, "runtime", "harness", "freigaben.json"), {});
    s.say(said(text));
    if (((await handle(call, s.ctx)) === null) !== free) wrong.push(`„${text}“ ${JSON.stringify(call.tool_input)}`);
  }
  assert.deepEqual(wrong, []);
  // Die Frage, die der Satz der Sperre nennt, reicht mit einem Ja, einmal je Kauf.
  for (const call of [domain("example.com"), credits(50), s.call("vercel domains buy example.com")]) {
    s.say(said("Schau dir das an."));
    const { block } = await handle(call, s.ctx);
    assert.match(block, /^Angehalten: Gekauft wird nur mit einem Ja im Chat/u);
    s.say(claude(/„([^“]+\?)“/u.exec(block)[1]), said("ja"));
    assert.equal(await handle(call, s.ctx), null, block);
    assert.ok((await handle(domain("example.org"), s.ctx)).block);
  }
});

test("Die geteilte Roadmap ersetzt nur, wer dazu ein Ja hat; andere Seiten auf claude.ai sind frei", async (t) => {
  // Kennung und kurzer Name derselben Seite; beide ausgedacht.
  const page = "c0112233-4455-6677-8899-aabbccddeeff"; const short = "https://claude.ai/artifact/QibojkzKHF9jeQCi19QVdG";
  for (const adresse of [short, `https://claude.ai/public/artifacts/${page}`]) {
    const s = setup(t, { settings: { roadmap: { adresse } } });
    const kinds = async (tool_name, tool_input) => (await deliveries({ tool_name, tool_input }, s.ctx)).map((action) => action.kind);
    for (const slug of [page, short]) for (const tool of ["mcp__claude-artifacts__publish_files", "mcp__claude-artifacts__publish_version", "mcp__claude-artifacts__edit_version"]) assert.deepEqual(await kinds(tool, { slug }), ["live"], `${tool} ${slug}`);
    assert.deepEqual(await kinds("Artifact", { file_path: "x.html", url: short }), ["live"]);
    assert.deepEqual(await kinds("mcp__claude-artifacts__publish_files", { slug: "11112233-4455-6677-8899-aabbccddeeff" }), []);
    assert.deepEqual(await kinds("mcp__claude-artifacts__publish_files", { title: "neu" }), []);
    assert.deepEqual(await kinds("mcp__claude-artifacts__read_artifact", { slug: page }), []);
    const call = { tool_name: "mcp__claude-artifacts__publish_files", tool_input: { slug: page, files: [] }, transcript_path: s.transcript };
    assert.match((await handle(call, s.ctx)).block, /^Angehalten: Live gestellt oder veröffentlicht wird nur mit einem Ja im Chat/u);
    s.say(said("Veröffentliche die Roadmap."));
    assert.equal(await handle(call, s.ctx), null);
  }
  const without = setup(t);
  assert.deepEqual(await deliveries({ tool_name: "mcp__claude-artifacts__publish_files", tool_input: { slug: page } }, without.ctx), []);
});

test("„Zweige hochladen“ wirkt: ohne die Erlaubnis geht der Zweig einer Karte nur mit einem Ja hoch", async (t) => {
  const s = setup(t, { settings: { harness: { zweigeHochladen: false } } });
  const dir = withRepo(s, "projekt", URL, "loop/issue-3");
  const push = s.call("git push -u origin loop/issue-3");
  assert.match((await handle(push, { ...s.ctx, cwd: dir })).block, /weil „Zweige hochladen“ aus ist/u);
  assert.equal(await handle(push, { ...s.ctx, cwd: dir, settings: { ...s.ctx.settings, projekte: { projekt: { zweigeHochladen: true } } } }), null);
  s.say(said("Push den Zweig."));
  assert.equal(await handle(push, { ...s.ctx, cwd: dir }), null);
});

test("der Schalter entscheidet", async (t) => {
  const off = setup(t);
  assert.ok((await handle(off.call("gh release create v1"), off.ctx)).block);
  const on = setup(t, { settings: { harness: { liveStellen: true } } });
  assert.equal(await handle(on.call("gh release create v1"), on.ctx), null);
});

test("Datenbank und Live-Stellen: Ein Ja gilt einmal und nur für den Inhalt, zu dem gefragt wurde; nach einem Fehlschlag darf derselbe Befehl noch einmal", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  const ctx = { ...s.ctx, cwd: dir };
  const talk = [claude("Darf ich die Migration auf die Datenbank anwenden?"), said("ja")];
  const migrate = (query, id, name = "apply_migration") => handle({ tool_name: `mcp__a3fb__${name}`, tool_input: { project_id: "abc", query }, tool_use_id: id, transcript_path: s.transcript }, ctx);
  const run = (command, id) => handle({ ...s.call(command), tool_use_id: id }, ctx);
  const ended = (id, failed = false) => { const entry = result(failed ? "Fehler" : "fertig", id); if (failed) entry.message.content[0].is_error = true; return entry; };
  s.say(...talk);
  assert.equal(await migrate("create table a()", "d1"), null);
  for (const [query, name] of [["drop table kunden"], ["delete from kunden", "execute_sql"], ["create table a(); drop table kunden"]]) assert.match((await migrate(query, "d2", name)).block, /anderen Inhalt verbraucht/u, query);
  s.say(...talk, ended("d1", true));
  assert.equal(await migrate("create table a()", "d3"), null, "derselbe Inhalt nach einem Fehlschlag");
  assert.ok((await migrate("drop table kunden", "d4")).block, "ein anderer Inhalt auch nach einem Fehlschlag nicht");
  s.say(...talk, ended("d1", true), ended("d3"));
  assert.ok((await migrate("create table a()", "d5")).block, "nach dem Erfolg ist das Ja eingelöst");
  s.say(...talk, ended("d3"), claude("Soll ich die Datenbank ändern? Ich lösche die alte Tabelle."), said("ja"));
  assert.equal(await migrate("drop table alt", "d6"), null, "ein neues Ja");
  // Live stellen
  const live = said("Stell die Seite live.");
  s.say(live);
  assert.equal(await run("vercel --prod", "l1"), null);
  assert.ok((await run("vercel promote abc", "l2")).block);
  assert.equal(await run("vercel --prod 2>&1", "l3"), null, "dasselbe mit anderer Ausgabe, solange kein Ergebnis dasteht");
  s.say(live, ended("l3"));
  assert.ok((await run("vercel --prod", "l4")).block, "dreimal nacheinander live stellen braucht drei Ja");
  s.say(said("Stell alles live."));
  assert.equal(await run("supabase functions deploy a && supabase functions deploy b", "l5"), null, "was ein Befehl zusammen hinausträgt, ist ein Inhalt");
  assert.ok((await run("supabase functions deploy c", "l6")).block);
  // Beim Befehl zählen auch die Migrationen, die er mitnimmt.
  write(path.join(dir, "supabase", "migrations", "1_a.sql"), "create table a();");
  s.say(said("Spiel die Migration ein."));
  assert.equal(await run("supabase db push", "p1"), null);
  assert.equal(await run("supabase db push", "p2"), null);
  write(path.join(dir, "supabase", "migrations", "2_b.sql"), "delete from kunden;");
  assert.ok((await run("supabase db push", "p3")).block, "eine Migration mehr ist ein anderer Inhalt");
});

test("Wege ins Netz, die sich verkleiden: Datenbank über Umgebung, Dienst oder docker, Vercel unter anderem Namen", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  write(path.join(dir, "scripts", "release-notes.mjs"), "");
  const DROP = "-c 'drop table t'";
  const table = [
    [`export PGHOST=db.example.com; psql ${DROP}`, "database"], [`export PGSERVICE=live && psql ${DROP}`, "database"], [`$env:PGHOST = 'db.example.com'; psql ${DROP}`, "database"], [`$env:PGSERVICE='live'; psql ${DROP}`, "database"],
    [`psql -hdb.example.com ${DROP}`, "database"], [`psql service=live ${DROP}`, "database"], [`docker run --rm postgres psql -h db.example.com ${DROP}`, "database"], ["docker exec db psql postgresql://u:p@db.example.com/x -c 'drop table t'", "database"],
    ["pg_restore -h db.example.com -d x sicherung.dump", "database"], ["dropdb -h db.example.com x", "database"], ["supabase db query --linked \"drop table t\"", "database"], ["supabase db execute --linked --file weg.sql", "database"],
    ["export PGHOST=localhost; psql -c 'drop table t'", null], ["docker exec db psql -U postgres -c 'drop table t'", null], ["dropdb x", null], ["supabase db query --linked \"select 1\"", null], ["supabase db query \"drop table t\"", null],
    // Seit Fassung 3 der Supabase-CLI heißt „--linked“ „--remote“, für ein Ziel mit Namen „--remote=…“.
    ["supabase db reset --remote", "database"], ["supabase db reset --remote=vorschau", "database"], ["supabase migration up --remote", "database"], ["supabase migration down --remote", "database"],
    ["supabase migration repair 20240101000000 --status reverted --remote", "database"], ["supabase seed buckets --remote", "database"], ["supabase db query --remote \"drop table t\"", "database"],
    ["supabase db query \"delete from t\" --remote", "database"], ["supabase db execute --remote --file weg.sql", "database"],
    ["supabase db query --remote \"select 1\"", null], ["supabase db query --remote --read-only \"select 1\"", null], ["supabase migration list --remote", null], ["supabase db dump --remote", null],
    ["vc --prod", "live"], ["yarn vercel --prod", "live"], ["pnpm vercel --prod", "live"], ["node node_modules/vercel/dist/index.js --prod", "live"], ["vercel alias meine-seite.vercel.app example.com", "live"], ["vercel domains add example.com", "live"], ["vercel domains rm example.com", "live"],
    ["vercel domains move example.com team", "live"], ["vercel domains transfer-in example.com", "live"], ["vc domains buy example.com", "buy"], ["vercel env add API_URL", "live"], ["vercel env rm API_URL", "live"],
    ["vercel alias ls", null], ["pnpm vercel ls", null], ["vercel env add API_URL preview", null], ["node scripts/release-notes.mjs", null], ["psql postgresql://u:p@db.example.com/x -c 'select comment, call from anrufe'", null],
  ];
  const wrong = [];
  for (const [command, kind] of table) {
    const found = (await releaseActions(command, dir, s.env)).map((action) => action.kind).join(", ");
    if (found !== (kind ?? "")) wrong.push(`${command}: „${found}“ statt „${kind ?? ""}“`);
  }
  for (const [tool_name, tool_input, kind] of [
    ["mcp__7e6d__add_project_domain", { idOrName: "seite", requestBody: { name: "example.com" } }, "live"], ["mcp__7e6d__create_or_transfer_domain", { requestBody: { name: "example.com", method: "add" } }, "live"],
    ["mcp__7e6d__update_shared_env_var", { requestBody: { updates: { env_1: { value: "x" } } } }, "live"], ["mcp__7e6d__update_shared_env_var", { requestBody: { updates: { env_1: { target: ["preview"] } } } }, null],
    ["mcp__airtable__update_record", { baseId: "app1", tableId: "tbl1", recordId: "rec1", fields: { Name: "x" } }, null], ["mcp__a3fb__execute_sql", { project_id: "abc", query: "select comment, call from anrufe" }, null],
  ]) {
    const found = (await deliveries({ tool_name, tool_input }, s.ctx)).map((action) => action.kind).join(", ");
    if (found !== (kind ?? "")) wrong.push(`${tool_name}: „${found}“`);
  }
  assert.deepEqual(wrong, []);
});

test("„mach ein release“ deckt den Versionsstand und das Release derselben Version, eine andere nicht", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  for (const tag of ["v1.0.0", "v1.0.1"]) git(dir, "tag", tag);
  const run = async (command) => (await handle(s.call(command), { ...s.ctx, settings: { ...s.ctx.settings }, cwd: dir })) === null;
  s.say(said("mach ein release"));
  assert.equal(await run("git push origin v1.0.0 && gh release create v1.0.0"), true, "in einem Befehl");
  s.say(said("mach ein release"));
  assert.equal(await run("git push origin v1.0.0"), true);
  assert.equal(await run("gh release create v1.0.0 --notes x"), true, "nacheinander");
  assert.equal(await run("gh release create v1.0.1"), false);
  assert.equal(await run("git push origin v1.0.1"), false);
  s.say(said("release 1.0.1"));
  assert.equal(await run("gh release create v1.0.0"), false);
  assert.equal(await run("git push origin v1.0.1 && gh release create v1.0.1"), true);
  s.say(said("release 1.0.1"));
  assert.equal(await run("gh release create"), false, "der Befehl nennt keine Version");
});

test("ein Ja für einen Pull Request gilt für seine Nummer oder seine Karte; Guthaben nur mit dem Betrag", async (t) => {
  const s = setup(t);
  const dir = withRepo(s, "projekt", URL);
  const gh = async (args) => JSON.stringify({ baseRefName: "main", headRefName: "x", headRefOid: String(args[2]).repeat(40).slice(0, 40), closingIssuesReferences: [{ number: Number(args[2]) + 100, repository: { owner: { login: "example" }, name: "produkt" } }] });
  const run = async (call, ...entries) => { write(path.join(s.harness, "runtime", "harness", "freigaben.json"), {}); s.say(...entries); return (await handle(typeof call === "string" ? s.call(call) : call, { ...s.ctx, settings: { ...s.ctx.settings }, cwd: dir, gh })) === null; };
  assert.equal(await run("gh pr merge 3 --squash", said("merge pr 3")), true);
  assert.equal(await run("gh pr merge 4 --squash", said("merge pr 3")), false);
  assert.equal(await run("gh pr merge 3 --squash && gh pr merge 4 --squash", said("merge pr 3 und 4")), true);
  assert.equal(await run("gh pr merge 3 --squash", said("merge karte 103")), true, "der Pull Request der Karte");
  assert.equal(await run("gh pr merge 3 --squash", said("merge karte 104")), false);
  const credits = { tool_name: "mcp__7e6d__buy_credits", tool_input: { creditType: "gateway", amount: 50, confirm: true }, transcript_path: s.transcript };
  assert.equal(await run(credits, said("kauf credits")), false);
  assert.equal(await run(credits, claude("Soll ich für 50 Dollar Guthaben kaufen?"), said("ja")), true);
  assert.equal(await run(credits, claude("Soll ich Guthaben kaufen?"), said("ja")), false);
});
