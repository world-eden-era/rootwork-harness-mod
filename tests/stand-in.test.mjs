// Das Ersatz-GitHub (tests/stand-in): eine Welt bauen, eine Karte anlegen und verschieben wie super-board-card.sh, einen Pull Request
// anlegen und zusammenführen, zwei Schreiber zugleich. Alles auf diesem Rechner; die Abfragen sind die aus super-board 3.3.0.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { tempDir } from "./helpers.mjs";
import { buildWorld } from "./stand-in/world.mjs";
import { main } from "./stand-in/lib/main.mjs";

const IDS = `query($owner:String!,$number:Int!){
  repositoryOwner(login:$owner){ ... on ProjectV2Owner { projectV2(number:$number){ id
    field(name:"Status"){ ... on ProjectV2SingleSelectField { id options { id name } } } } } } }`;
const CARD = `query($owner:String!,$name:String!,$issue:Int!){
  repository(owner:$owner,name:$name){ issueOrPullRequest(number:$issue){
    ... on Issue { projectItems(first:20){ nodes{ id project{ number owner{ ... on User{login} ... on Organization{login} } }
      fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue{ name } } } } } } } }`;
const MOVE = `mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){
  updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){ projectV2Item{ id } } }`;
const ITEMS = `query($owner:String!,$number:Int!,$endCursor:String){
  repositoryOwner(login:$owner){ ... on ProjectV2Owner { projectV2(number:$number){
    items(first:100, after:$endCursor){ totalCount pageInfo{ hasNextPage endCursor }
      nodes{ id fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue{ name } }
        content{ __typename ... on Issue { number title labels(first:30){ nodes{ name } } } } } } } } } }`;

/** Eine Welt in einem Wegwerf-Ordner; `gh` läuft im Prozess, `program` ist das gebaute Programm wie bei super-board. */
function world(t, options) {
  const made = buildWorld(path.join(tempDir(t, "rh-standin-"), "welt"), options);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GH_|GITHUB_|GIT_|PATH$)/iu.test(key)) env[key] = value;
  Object.assign(env, made.env);
  const call = (args, extra = {}) => main(args, { env: { ...env, ...extra }, cwd: made.projekt });
  const gh = (...args) => {
    const ran = call(args);
    assert.equal(ran.exit, 0, `gh ${args.join(" ")}: ${ran.stderr}`);
    return ran.stdout;
  };
  const program = (args, { input } = {}) => spawnSync(made.gh, args, { env, cwd: made.projekt, input, encoding: "utf8" });
  const ask = (query, variables) => JSON.parse(gh("api", "graphql", "-f", `query=${query}`, ...Object.entries(variables).flatMap(([name, value]) => [typeof value === "number" ? "-F" : "-f", `${name}=${value}`]))).data;
  const git = (...args) => execFileSync("git", args, { env, cwd: made.projekt, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  return { ...made, exe: made.gh, env, call, gh, program, ask, git };
}

test("Karte anlegen, verschieben, Pull Request zusammenführen", (t) => {
  const w = world(t, { withCode: false, cards: [{ titel: "Erste Karte", spalte: "Ready", labels: ["feature"], kommentare: ["Ein Kommentar"] }] });
  assert.ok(!fs.existsSync(path.join(w.projekt, "package.json")) && fs.existsSync(path.join(w.projekt, "texte")));
  assert.equal(w.git("remote", "get-url", "origin"), "https://github.com/probe-org/probe.git");

  // Das gebaute Programm reicht Argumente, Eingabe, Ausgabe und Ausgang unverändert durch.
  const title = 'Grüße an die "Welt" \\ 100 % & mehr';
  const made = w.program(["issue", "create", "--title", title, "--body", "Zeile eins\nZeile zwei"]);
  assert.equal(made.status, 0, made.stderr);
  assert.equal(made.stdout.trim(), "https://github.com/probe-org/probe/issues/2");
  assert.equal(w.program(["issue", "edit", "1", "--body", ""]).status, 0);
  const seen = w.program(["api", "graphql", "--input", "-"], { input: JSON.stringify({ query: 'query{repository(owner:"probe-org",name:"probe"){a:issue(number:1){body} b:issue(number:2){title body}}}' }) });
  assert.deepEqual(JSON.parse(seen.stdout).data.repository, { a: { body: "" }, b: { title, body: "Zeile eins\nZeile zwei" } });
  const wrong = w.program(["api", "graphql", "-f", "query=query{viewer{gibtsnicht}}"]);
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /Field 'gibtsnicht' doesn't exist on type 'User'/u);

  // Wie super-board-card.sh: Kennungen, Eintrag der Karte, verschieben, Board lesen.
  const owner = { owner: "probe-org", number: 1 };
  const project = w.ask(IDS, owner).repositoryOwner.projectV2;
  const node = w.ask(CARD, { owner: "probe-org", name: "probe", issue: 1 }).repository.issueOrPullRequest.projectItems.nodes[0];
  assert.equal(node.fieldValueByName.name, "Ready");
  w.ask(MOVE, { p: project.id, i: node.id, f: project.field.id, o: project.field.options.find((option) => option.name === "QA").id });
  const pages = JSON.parse(w.gh("api", "graphql", "--paginate", "--slurp", "-f", `query=${ITEMS}`, "-f", "owner=probe-org", "-F", "number=1"));
  assert.deepEqual(pages[0].data.repositoryOwner.projectV2.items.nodes.map((item) => [item.content.number, item.fieldValueByName.name, item.content.labels.nodes[0].name]), [[1, "QA", "feature"]]);

  // Zweig, Pull Request, zusammenführen: git spricht mit dem Bare-Repo, die Karte geht zu.
  w.git("checkout", "-q", "-b", "loop/issue-1");
  fs.writeFileSync(path.join(w.projekt, "texte", "gruss.md"), "Hallo\n");
  w.git("add", "-A");
  w.git("commit", "-q", "-m", "Gruß");
  w.git("push", "-q", "-u", "origin", "loop/issue-1");
  w.gh("pr", "create", "--base", "main", "--head", "loop/issue-1", "--title", "Gruß", "--body", "Closes #1");
  const pull = JSON.parse(w.gh("pr", "view", "3", "--json", "headRefOid,files,closingIssuesReferences"));
  assert.equal(pull.headRefOid, w.git("rev-parse", "HEAD"));
  assert.deepEqual([pull.files.map((file) => file.path), pull.closingIssuesReferences.map((issue) => issue.number)], [["texte/gruss.md"], [1]]);
  w.gh("pr", "merge", "3", "--squash", "--delete-branch", "--match-head-commit", pull.headRefOid);
  w.git("fetch", "-q", "--prune", "origin");
  assert.equal(w.git("show", "origin/main:texte/gruss.md"), "Hallo");
  assert.equal(w.git("ls-remote", "--heads", "origin", "loop/issue-1"), "");
  assert.equal(JSON.parse(w.gh("issue", "view", "1", "--json", "state,stateReason")).state, "CLOSED");

  // Wer angemeldet ist, entscheidet die Umgebung; das Protokoll nennt nie ein Token.
  assert.equal(w.call(["api", "user", "--jq", ".login"], { GH_STANDIN_LOGIN: "agent" }).stdout, "agent\n");
  const stranger = w.call(["api", "user"], { GH_TOKEN: "gho_falsch" });
  assert.match(stranger.stderr, /HTTP 401: Bad credentials/u);
  const log = fs.readFileSync(path.join(w.state, "calls.jsonl"), "utf8");
  assert.ok(!/kein-echtes-token/u.test(log));
  assert.ok(log.trim().split("\n").every((line) => JSON.parse(line).account !== undefined));
});

test("Gleichzeitige Schreiber verlieren nichts", async (t) => {
  const w = world(t, { cards: [{ titel: "Gemeinsame Karte" }] });
  const write = (args, login) => new Promise((resolve) => {
    const child = spawn(w.exe, args, { env: { ...w.env, GH_STANDIN_LOGIN: login }, cwd: w.projekt, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("close", (code) => resolve({ code, err }));
  });
  const results = await Promise.all([1, 2, 3, 4, 5, 6].map((number) => write(["issue", "comment", "1", "--body", `Kommentar ${number}`], number % 2 ? "mensch" : "agent")));
  assert.deepEqual(results.filter((result) => result.code !== 0), []);
  const comments = JSON.parse(w.gh("issue", "view", "1", "--json", "comments")).comments;
  assert.deepEqual(comments.map((comment) => comment.body).sort(), [1, 2, 3, 4, 5, 6].map((number) => `Kommentar ${number}`));
  assert.equal(new Set(comments.map((comment) => comment.id)).size, 6);
});
