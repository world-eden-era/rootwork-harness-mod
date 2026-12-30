// Fertig wird eine Karte nur über dieselbe Prüfung, gleich auf welchem Weg jemand sie schließt oder nach Done schiebt; nach Ready kommt sie nur, wenn sie freigegeben ist. Was super-board
// in seinem Lauf selbst schreibt, bleibt frei. Alle Befehle laufen hier durch den echten Hook.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import * as store from "../mod/core/sessions/store.mjs";
import { logins } from "./accounts-helpers.mjs";
import { belege, setup } from "./cards-helpers.mjs";
import { write } from "./helpers.mjs";
import { hooked } from "./hook-helpers.mjs";

const EINFACH = { settings: { harness: { arbeitsweg: "einfach" } } };
const SOFTWARE = { settings: { harness: { arbeitsweg: "software" } } };
const OPEN = /Karte 1 ist nicht fertig: 2 Schritte sind offen: .* Danach schließt „harness karte abschliessen 1“ die Karte\./u;
const NOT_RELEASED = /Karte 1 ist noch nicht freigegeben: Nach Ready zieht hier nur ein Mensch, auf dem Board oder im Fenster\./u;

/** Karte 1 mit zwei offenen Schritten in `spalte`. `option` nennt die Kennung einer Spalte, wie GitHub sie vergibt. */
async function card(t, options, spalte = "Building") {
  const s = setup(t, options);
  await s.run(s.karte());
  s.github.issues.get(1).spalte = spalte;
  const { field, id } = s.github.boards[0];
  const option = (name) => field.options.find((entry) => entry.name === name).id;
  const edit = (name, item = "IT_1") => `gh project item-edit --id ${item} --project-id ${id} --field-id ${field.id} --single-select-option-id ${option(name)}`;
  const mutation = (name) => `updateProjectV2ItemFieldValue(input:{projectId:"${id}",itemId:"IT_1",fieldId:"${field.id}",value:{singleSelectOptionId:"${option(name)}"}}){projectV2Item{id}}`;
  return { ...s, ...hooked(s), option, edit, mutation };
}

test("eine offene Karte schließt niemand an der Prüfung vorbei: nicht mit gh, nicht mit gh api, nicht über die Schnittstelle", async (t) => {
  const s = await card(t, EINFACH);
  write(path.join(s.dir, "zu.json"), { state: "closed" });
  write(path.join(s.dir, "frage.graphql"), "mutation($id:ID!){updateIssue(input:{id:$id,state:CLOSED}){issue{id}}}");
  for (const command of [
    "gh issue close 1", "gh api -X PATCH repos/acme/alpha/issues/1 -f state=closed", "gh api -X PATCH repos/{owner}/{repo}/issues/1 -f state=closed -f state_reason=completed", "gh api repos/:owner/:repo/issues/1 -X PATCH -F state=closed",
    "gh api --method PATCH https://api.github.com/repos/acme/alpha/issues/1 --raw-field state=closed", 'OWNER=acme; gh api -X PATCH "repos/$OWNER/$REPO/issues/1" -f state=closed',
    "gh api -X PATCH repos/acme/alpha/issues/1 --input zu.json", "gh api -X PATCH repos/acme/alpha/issues/1 --input - <<'E'\n{\"state\": \"closed\"}\nE", "echo '{\"state\":\"closed\"}' | gh api -X PATCH repos/acme/alpha/issues/1 --input -",
    "cat zu.json | gh api -X PATCH repos/acme/alpha/issues/1 --input -", "jq -n '{state:\"closed\"}' | gh api -X PATCH repos/acme/alpha/issues/1 --input -",
    "gh api graphql -f query='mutation{closeIssue(input:{issueId:\"I_1\"}){clientMutationId}}'", 'gh api graphql -f query="mutation{updateIssue(input:{id:\\"I_1\\",state:CLOSED}){issue{id}}}"',
    "gh api graphql -f query='mutation($id:ID!){closeIssue(input:{issueId:$id}){clientMutationId}}' -f id=I_1", "gh api graphql -F query=@frage.graphql -f id=I_1",
    "gh api graphql -f query='mutation($i:CloseIssueInput!){closeIssue(input:$i){clientMutationId}}' -f 'i[issueId]=I_1'",
    `echo '${JSON.stringify({ query: "mutation($i:UpdateIssueInput!){updateIssue(input:$i){issue{id}}}", variables: { i: { id: "I_1", state: "CLOSED" } } })}' | gh api graphql --input -`,
    "curl -X PATCH -H \"Authorization: Bearer x\" https://api.github.com/repos/acme/alpha/issues/1 -d '{\"state\":\"closed\"}'",
  ]) assert.match(await s.bash(command) ?? "", OPEN, command);
  assert.match(await s.power("Invoke-RestMethod -Method Patch -Uri https://api.github.com/repos/acme/alpha/issues/1 -Body (@{state='closed'} | ConvertTo-Json)") ?? "", OPEN);
  assert.match(await s.bash("cd src 2>/dev/null; gh issue close 1", { cwd: path.join(s.dir, ".git", "..") }) ?? "", OPEN);
  for (const command of ["gh issue close $N", "gh api -X PATCH repos/acme/alpha/issues/$N -f state=closed", "gh api graphql -f query='mutation{closeIssue(input:{issueId:\"'$ID'\"}){clientMutationId}}'"]) {
    assert.match(await s.bash(command) ?? "", /Karten schließt der Befehl „harness karte abschliessen <Nummer>“/u, command);
  }
  assert.equal(s.github.issues.get(1).offen, true);
});

test("auch nach Done schiebt niemand eine offene Karte: nicht mit gh project, nicht über die Schnittstelle, nicht mit super-board-card.sh", async (t) => {
  const s = await card(t, EINFACH);
  const { id, field } = s.github.boards[0];
  for (const command of [
    s.edit("Done"), `gh project item-edit --id=IT_1 --field-id=${field.id} --project-id=${id} --single-select-option-id=${s.option("Done")}`, `gh api graphql -f query='mutation{${s.mutation("Done")}}'`,
    `gh api graphql -f query='mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){projectV2Item{id}}}' -f p=${id} -f i=IT_1 -f f=${field.id} -f o=${s.option("Done")}`,
    `gh api graphql -f query='mutation{a:${s.mutation("Building")} b:${s.mutation("Done")}}'`,
    ".claude/bin/super-board-card.sh --config .claude/super-board/configs/alpha.json move 1 Done", "bash .claude/bin/super-board-card.sh --owner acme --number 1 --repo acme/alpha move 1 done",
  ]) assert.match(await s.bash(command) ?? "", OPEN, command);
  assert.match(await s.bash(s.edit("Done", '"$ITEM"')) ?? "", /Karten schließt der Befehl „harness karte abschliessen <Nummer>“/u);
  assert.match(await s.bash('gh project item-edit --id IT_1 --project-id P --field-id F --single-select-option-id "$OPT"') ?? "", /Welche Spalte dieser Befehl setzt, ist vorher nicht zu erkennen.*harness karte spalte <Nummer> <Spalte>/u);
});

test("auch die Werkzeuge der Verbindungen zu GitHub schließen und verschieben nur, was fertig oder freigegeben ist", async (t) => {
  const s = await card(t, EINFACH);
  const place = { owner: "acme", repo: "alpha" };
  for (const [tool, input] of [
    ["mcp__github__update_issue", { ...place, issue_number: 1, state: "closed" }], ["mcp__github__issue_write", { method: "update", ...place, issue_number: 1, state: "closed", state_reason: "completed" }],
    ["mcp__9f2a__editIssue", { repo: "acme/alpha", issueNumber: "1", state: "CLOSED" }], ["mcp__x__graphql", { query: "mutation{closeIssue(input:{issueId:\"I_1\"}){clientMutationId}}" }],
  ]) assert.match(await s.ask(tool, input) ?? "", OPEN, tool);
  assert.match(await s.ask("mcp__github__projects_write", { method: "update_project_item", owner: "acme", project_number: 1, item_id: 123456, updated_field: { id: 7, value: s.option("Done") } }) ?? "", /harness karte abschliessen <Nummer>/u);
  assert.match(await s.ask("mcp__github__update_project_item", { owner: "acme", project_number: 1, item_id: 123456, updated_field: { id: 7, value: s.option("Ready") } }) ?? "", /harness karte spalte <Nummer> Ready/u);
  for (const [tool, input] of [
    ["mcp__github__update_issue", { ...place, issue_number: 1, title: "Neu" }], ["mcp__github__list_issues", { ...place, state: "closed" }], ["mcp__github__update_pull_request", { ...place, pullNumber: 1, state: "closed" }],
    ["mcp__github__update_issue", { owner: "fremd", repo: "repo", issue_number: 1, state: "closed" }], ["mcp__github__update_project_item", { owner: "acme", project_number: 1, item_id: 5, updated_field: { id: 7, value: s.option("Backlog") } }],
  ]) assert.equal(await s.ask(tool, input), null, JSON.stringify(input));
});

test("nach Ready kommt eine Karte auch über gh project nur mit Freigabe; was super-board selbst verschiebt, bleibt frei", async (t) => {
  const s = await card(t, { settings: { harness: { arbeitsweg: "erweitert" } } }, "Backlog");
  const at = (spalte) => { s.github.issues.get(1).spalte = spalte; };
  const move = (name) => `.claude/bin/super-board-card.sh --config .claude/super-board/configs/alpha.json move 1 ${name}`;
  for (const command of [s.edit("Ready"), `gh api graphql -f query='mutation{${s.mutation("Ready")}}'`, move("Ready")]) assert.match(await s.bash(command) ?? "", NOT_RELEASED, command);
  // Der Bauer nimmt sie, der Tester und der Prüfer geben sie zurück, eine liegen gebliebene geht wieder nach Ready.
  for (const from of ["Ready", "Building", "QA", "Review"]) { at(from); for (const command of [s.edit("Ready"), move("Ready")]) assert.equal(await s.bash(command), null, `${from}: ${command}`); }
  for (const name of ["Building", "QA", "Review", "Blocked", "Backlog"]) for (const command of [s.edit(name), move(name), `gh api graphql -f query='mutation{${s.mutation(name)}}'`]) assert.equal(await s.bash(command), null, command);
  // Vor einer Welle holt super-board zurück, was nur auf andere Karten wartete.
  at("Blocked");
  assert.match(await s.bash(move("Ready")) ?? "", NOT_RELEASED, "ohne Grund, der erledigt wäre");
  await s.run(s.karte());
  s.github.comment(1, "[orchestrator] [block] ⛓️ waits\nblocked-by: 2");
  assert.match(await s.bash(move("Ready")) ?? "", NOT_RELEASED, "Karte 2 ist noch offen");
  s.github.issues.get(2).offen = false;
  assert.equal(await s.bash(move("Ready")), null, "Karte 2 ist zu");
  s.github.comment(1, "[reviewer] [block] 🙋 needs you\nblocked-by: -");
  assert.match(await s.bash(move("Ready")) ?? "", NOT_RELEASED, "wartet auf den Menschen");
  s.github.comment(1, "[orchestrator] [block]\nblocked-by: 2");
  s.github.comment(1, "<!-- harness-rueckgabe runde=3 wo=arbeit blockiert=ja -->\n## Rückgabe");
  assert.match(await s.bash(move("Ready")) ?? "", NOT_RELEASED, "nach der letzten Runde entscheidet der Mensch");
});

test("nach Building, QA und Review kommt an der Freigabe vorbei nur, was schon in der Arbeit war", async (t) => {
  const s = await card(t, { settings: { harness: { arbeitsweg: "erweitert" } } }, "Backlog");
  const at = (spalte) => { s.github.issues.get(1).spalte = spalte; };
  const ways = (name) => [s.edit(name), `gh api graphql -f query='mutation{${s.mutation(name)}}'`, `.claude/bin/super-board-card.sh --config .claude/super-board/configs/alpha.json move 1 ${name}`];
  for (const name of ["Building", "QA", "Review"]) for (const command of ways(name)) assert.match(await s.bash(command) ?? "", NOT_RELEASED, command);
  assert.match(await s.ask("mcp__github__update_project_item", { item_id: "IT_1", updated_field: { value: s.option("Building") } }) ?? "", NOT_RELEASED);
  at("Blocked");
  for (const name of ["Building", "QA", "Review"]) for (const command of ways(name)) assert.match(await s.bash(command) ?? "", /Karte 1 liegt in Blocked und wartet auf den Owner\. Ist die Frage geklärt, geht sie über Ready weiter\./u, command);
  for (const name of ["Backlog", "Blocked"]) for (const command of ways(name)) assert.equal(await s.bash(command), null, command);
  at("Ready");
  for (const command of ways("Building")) assert.equal(await s.bash(command), null, command);
  // Auf dem einfachen Weg ist der Auftrag im Chat die Freigabe.
  s.github.issues.get(1).labels = ["weg:einfach"];
  at("Backlog");
  assert.match(await s.bash(ways("Building")[0]) ?? "", /noch nicht freigegeben/u);
  await s.say("Bau Karte 1.");
  assert.equal(await s.bash(ways("Building")[0]), null);
});

test("Auch eine Zahl als Kennung, die Schnittstelle für Boards und die eingesetzte Abfrage von super-board verschieben an der Freigabe nicht vorbei", async (t) => {
  const s = await card(t, EINFACH, "Backlog");
  const patch = (name, more = "") => `gh api -X PATCH orgs/acme/projectsV2/1/items/123456 -F 'fields[][id]=7' -f 'fields[][value]=${s.option(name)}'${more}`;
  const tool = (name, more) => ["mcp__github__projects_write", { method: "update_project_item", owner: "acme", project_number: 1, updated_field: { id: 7, value: s.option(name) }, ...more }];
  for (const column of ["Building", "QA", "Review"]) {
    assert.match(await s.ask(...tool(column, { item_id: 123456 })) ?? "", new RegExp(`harness karte spalte <Nummer> ${column}`, "u"), column);
    assert.match(await s.ask(...tool(column, { item_owner: "acme", item_repo: "alpha", issue_number: 1 })) ?? "", /Karte 1 ist noch nicht freigegeben/u, column);
    assert.match(await s.bash(patch(column)) ?? "", new RegExp(`harness karte spalte <Nummer> ${column}`, "u"), column);
    for (const id of ['"$(bash .claude/bin/super-board-card.sh item-id 1)"', "`super-board-card.sh item-id 1`"]) assert.match(await s.bash(s.edit(column, id)) ?? "", /Karte 1 ist noch nicht freigegeben/u, id);
  }
  // Dieselbe Abfrage vorher in eine Variable gelegt.
  for (const column of ["Building", "Ready"]) assert.match(await s.bash(`ITEM=$(.claude/bin/super-board-card.sh item-id 1); ${s.edit(column, '"$ITEM"')}`) ?? "", /Karte 1 ist noch nicht freigegeben/u, column);
  assert.match(await s.bash(patch("Done")) ?? "", /harness karte abschliessen <Nummer>/u);
  write(path.join(s.dir, "feld.json"), { fields: [{ id: 7, value: s.option("Done") }] });
  assert.match(await s.bash("gh api -X PATCH /users/acme/projectsV2/1/items/123456 --input feld.json") ?? "", /harness karte abschliessen <Nummer>/u);
  assert.equal(await s.bash(patch("Blocked")), null);
  assert.equal(await s.bash("gh api orgs/acme/projectsV2/1/items/123456"), null, "nur lesen");
  assert.equal(await s.bash("gh api -X PATCH orgs/acme/projectsV2/1/items/123456 -F 'fields[][id]=9' -F 'fields[][value]=3'"), null, "ein anderes Feld");
  // super-collect legt seine neuen Karten so ab.
  assert.equal(await s.bash(`gh project item-edit --id "$item_id" --project-id P --field-id F --single-select-option-id ${s.option("Building")}`), null);
});

test("welche Spalte eine Kennung meint, liest die Sperre einmal; ein anderes Auswahlfeld geht sie nichts an", async (t) => {
  const s = await card(t, EINFACH);
  const reads = () => s.github.calls.filter((call) => call === "node").length;
  for (const name of ["Backlog", "Blocked", "Backlog"]) assert.equal(await s.bash(s.edit(name)), null);
  assert.equal(reads(), 1);
  for (const name of ["Building", "QA", "Building", "Review"]) assert.equal(await s.bash(s.edit(name)), null);
  assert.equal(reads(), 5, "nach vorn sieht sie dazu nach, welche Karte es ist");
  assert.equal(await s.bash("gh project item-edit --id IT_1 --project-id PVT_1 --field-id F_9 --single-select-option-id prio-hoch"), null);
  assert.equal(await s.bash("gh project item-edit --id IT_1 --project-id PVT_1 --field-id F_8 --number 3"), null);
  assert.equal(await s.bash("gh project item-edit --id PVTI_fremd --project-id PVT_9 --field-id F_8 --single-select-option-id fremd"), null, "ein fremdes Board");
});

test("lesen, kommentieren und fremde Repos bleiben frei, ebenso eine Karte, die fertig oder schon zu ist", async (t) => {
  const s = await card(t, EINFACH);
  for (const command of [
    "gh issue list --state closed", "gh api 'repos/acme/alpha/issues?state=closed'", "gh api repos/acme/alpha/issues/1", "gh api -X PATCH repos/acme/alpha/issues/1 -f body='state: closed ist gemeint'", "gh api -X PATCH repos/fremd/repo/issues/1 -f state=closed",
    "gh api graphql -f query='query{node(id:\"I_1\"){... on Issue{state}}}'", "gh issue comment 1 --body 'closeIssue nehmen wir nicht'", "gh pr close 7", "gh api -X PATCH repos/acme/alpha/issues/1 -f state=open",
    ".claude/bin/super-board-card.sh --config x.json status 1", "grep -rn updateProjectV2ItemFieldValue .claude",
  ]) assert.equal(await s.bash(command), null, command);
  await s.run(["karte", "beginnen", "1"]);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen, nichts fiel auf."]);
  for (const command of [s.edit("Done"), "gh api -X PATCH repos/{owner}/{repo}/issues/1 -f state=closed -f state_reason=completed"]) assert.equal(await s.bash(command), null, command);
});

test("Eine verworfene Karte: erst schließen, wenn der Mensch es sagt, dann nach Done, auch in einer Zeile", async (t) => {
  const s = await card(t, EINFACH, "Blocked");
  const drop = "gh issue close 1 --reason \"not planned\"";
  const done = ".claude/bin/super-board-card.sh --config .claude/super-board/configs/alpha.json move 1 Done";
  assert.match(await s.bash(`${drop} && ${done}`) ?? "", /entscheidet der Mensch: Frag ihn im Chat danach und nenn die Kartennummer/u);
  for (const only of ["Ist Karte 1 schon fertig?", "Was ist mit Karte 1?", "Worum geht es in Karte 1?", "Wer arbeitet an Karte 1?", "Zeig mir Karte 1", "Warum gibt es Karte 1?"]) {
    await s.say(only);
    assert.match(await s.bash(drop) ?? "", /entscheidet der Mensch/u, only);
  }
  for (const order of ["Karte 1 hat sich erledigt.", "Streich Karte 1.", "Karte 1 ist überflüssig", "Karte 1 brauchen wir nicht mehr.", "Schließ Karte 1, die hat sich erledigt."]) {
    await s.say(order);
    assert.equal(await s.bash(`${drop} && ${done}`), null, order);
  }
  s.github.issues.get(1).offen = false;
  assert.equal(await s.bash(done), null);
});

test("Software-Weg: Nach dem Zusammenführen schließt der Prüfer die Karte, wie super-board es vorsieht; ohne Pull Request oder ohne Test nicht", async (t) => {
  const s = await card(t, SOFTWARE, "Review");
  await store.update(s.harness, "s-1", (record) => {
    record.karten = [{ projekt: "alpha", repo: "acme/alpha", nummer: 1, titel: "x", agent: "a-pruef", typ: "pruefer" }, { projekt: "alpha", repo: "acme/alpha", nummer: 1, titel: "x", agent: "a-bau", typ: "bauer" }];
    record.gebaut = { "acme/alpha#1": ["a-bau"] };
  });
  const close = "gh api -X PATCH repos/{owner}/{repo}/issues/1 -f state=closed -f state_reason=completed";
  const done = ".claude/bin/super-board-card.sh --config .claude/super-board/configs/alpha.json move 1 Done";
  const [reviewer, builder] = ["a-pruef", "a-bau"].map((agent) => ({ agent, typ: "workflow-subagent" }));
  assert.match(await s.bash(close, reviewer) ?? "", OPEN, "nichts zusammengeführt");
  s.github.pulls = [{ number: 11, state: "MERGED", headRefName: "issue-1-sortieren" }];
  assert.match(await s.bash(close, reviewer) ?? "", OPEN, "kein Test");
  s.github.comment(1, "[qa] [report] ✅ passing · v1");
  for (const command of [close, done, `${close} && ${done}`]) assert.equal(await s.bash(command, reviewer), null, command);
  assert.match(await s.bash(close, builder) ?? "", OPEN, "wer gebaut hat, schließt nicht");
  // Bleibt ein Lauf nach dem Zusammenführen stehen, räumt der Orchestrator auf; dann zählt der Bericht des Prüfers am Pull Request.
  s.github.pull = { comments: [{ body: "<!-- super-review:report -->\n[reviewer] [report] ❌ bounced · round 1" }] };
  assert.match(await s.bash(done) ?? "", OPEN);
  // Den hat die Sitzung unter dem eigenen Konto selbst geschrieben: Er belegt keine Prüfung.
  logins(s.harness, "person", { gh: "ich-selbst" });
  s.github.pull = { comments: [{ body: "[reviewer] [report] ✅ merged", author: { login: "ich-selbst" } }] };
  assert.match(await s.bash(done) ?? "", OPEN);
  s.github.pull = { comments: [{ body: "<!-- super-review:report -->\n[reviewer] [report] ✅ merged · abc on staging" }] };
  assert.equal(await s.bash(done), null);
  // Derselbe Maßstab für den eigenen Befehl: Abgehakt hat super-board im Pull Request, nicht an der Karte.
  await s.run(["karte", "abschliessen", "1"]);
  assert.deepEqual([s.github.issues.get(1).offen, s.github.issues.get(1).spalte], [false, "Done"]);
});

test("eine Kennung gilt überall: Auch aus dem Ordner des Harness, der selbst kein Repo ist, geht nichts an der Prüfung vorbei", async (t) => {
  const s = await card(t, { settings: { ...EINFACH.settings, projekte: { alpha: {} } } });
  write(path.join(s.dir, "frage.graphql"), 'mutation{closeIssue(input:{issueId:"I_1"}){clientMutationId}}');
  const away = { cwd: s.harness };
  for (const command of [
    s.edit("Done"), `gh api graphql -f query='mutation{${s.mutation("Done")}}'`, "gh api graphql -f query='mutation{closeIssue(input:{issueId:\"I_1\"}){clientMutationId}}'",
    'gh api graphql -f query="$(cat user-projects/alpha/frage.graphql)"', "gh api -X PATCH repos/acme/alpha/issues/1 -f state=$STATE",
  ]) assert.match(await s.bash(command, away) ?? "", OPEN, command);
  assert.equal(await s.bash(s.edit("Building"), away), null);
  assert.equal((await s.run(["sitzung", "art", "bestehend", "--projekt", "alpha"])).ok, true);
  const board = { owner: "acme", project_number: 1, item_id: 123456, updated_field: { id: 7, value: s.option("Done") } };
  assert.match(await s.ask("mcp__github__update_project_item", board, away) ?? "", /harness karte abschliessen <Nummer>/u, "das Projekt, das für die Sitzung gewählt ist");
});

test("die versteckten Kennzeichen schreibt nur der Harness; lesen darf sie jeder", async (t) => {
  const s = await card(t, EINFACH);
  const mark = "<!-- harness-bericht typ=tester test=ja sitzung=x -->";
  write(path.join(s.dir, "bericht.md"), `${mark}\nGetestet.\n`);
  for (const command of [
    `gh issue comment 1 --body "${mark} Getestet"`, "gh issue comment 1 --body-file bericht.md", `gh issue comment 1 -F - <<'E'\n${mark}\nGetestet\nE`, "cat bericht.md | gh issue comment 1 -F -", `gh issue close 1 -c "${mark}"`,
    `gh api repos/acme/alpha/issues/1/comments -f body='${mark}'`, "gh api repos/acme/alpha/issues/1/comments -F body=@bericht.md", `gh api -X PATCH repos/acme/alpha/issues/comments/7 -f body='${mark}'`,
    `gh api graphql -f query='mutation($b:String!){addComment(input:{subjectId:"I_1",body:$b}){clientMutationId}}' -f b='${mark}'`, `gh issue create --title x --body "${mark}"`, `gh pr comment 3 --body "${mark}"`,
  ]) assert.match(await s.bash(command) ?? "", /versteckten Kennzeichen .*schreibt nur der Harness selbst.*harness karte bericht/u, command);
  assert.match(await s.ask("mcp__github__add_issue_comment", { owner: "acme", repo: "alpha", issue_number: 1, body: mark }) ?? "", /schreibt nur der Harness selbst/u);
  for (const command of [
    "gh issue view 1 --comments | grep '<!-- harness-status'", "gh api repos/acme/alpha/issues/1/comments --jq '.[] | select(.body | startswith(\"<!-- harness-bericht\"))'", "gh issue list --search '<!-- harness-status'",
    "gh issue edit 1 --body 'Auftrag <!-- harness-nachgetragen -->'", "gh issue comment 1 --body 'Fertig geschaut.'", "cat bericht.md",
  ]) assert.equal(await s.bash(command), null, command);
  assert.equal(await s.ask("mcp__github__search_issues", { owner: "acme", repo: "alpha", query: "<!-- harness-status" }), null);
});

test("das Etikett für den Auftrag des Menschen setzt sich niemand selbst", async (t) => {
  const s = await card(t, EINFACH);
  for (const command of ["gh issue edit 1 --add-label herkunft:owner", "gh issue edit 1 --add-label=prio:hoch,herkunft:owner", "gh issue create --title x --body y -l herkunft:owner", "gh api repos/acme/alpha/issues/1/labels -f 'labels[]=herkunft:owner'"]) {
    assert.match(await s.bash(command) ?? "", /setzt nur er selbst.*harness karte ergaenzen <Nummer> --zitat/u, command);
  }
  assert.match(await s.ask("mcp__github__issue_write", { method: "update", owner: "acme", repo: "alpha", issue_number: 1, labels: ["herkunft:owner"] }) ?? "", /setzt nur er selbst/u);
  for (const command of ["gh issue edit 1 --remove-label herkunft:owner", "gh issue list --label herkunft:owner", "gh issue edit 1 --add-label herkunft:agent", "gh issue comment 1 --body 'Etikett herkunft:owner fehlt'"]) assert.equal(await s.bash(command), null, command);
});

test("die Stufe der Kartensperre entscheidet auch hier", async (t) => {
  const s = await card(t, { settings: { harness: { arbeitsweg: "einfach" }, sperren: { arbeitsweg: "hinweis" } } });
  assert.match((await s.tool("Bash", { command: s.edit("Done") })).additionalContext, /^Hinweis: Karte 1 ist nicht fertig/u);
  const quiet = await card(t, { settings: { harness: { arbeitsweg: "einfach" }, sperren: { arbeitsweg: "aus" } } });
  assert.equal(await quiet.tool("Bash", { command: quiet.edit("Done") }), null);
});
