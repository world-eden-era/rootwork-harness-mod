// Die Berichte von super-board („[qa] [report]“, „[reviewer] [report]“) belegen Test und Prüfung. Schreiben darf sie nur, wer testen und prüfen darf: nie die Sitzung selbst, nie wer gebaut hat.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { demandProof, evidences } from "../mod/core/cards/proof.mjs";
import { handle as way } from "../mod/core/guards/way.mjs";
import { handle as hook } from "../mod/core/hook.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { logins } from "./accounts-helpers.mjs";
import { belege, setup, superBoard } from "./cards-helpers.mjs";
import { source, write } from "./helpers.mjs";

const QA = "[qa] [report] ✅ passt";
const REVIEW = "[reviewer] [report] ✅ merge-ready";
const shell = (command, tool = "Bash") => ({ tool_name: tool, tool_input: { command } });
const agent = (name, type = "workflow-subagent") => ({ agent: name, agentType: type });

/** Karte 1, an der die Sitzung gerade arbeitet und schon einen Schritt abgehakt hat: Sie hat daran gebaut. */
async function built(t, { weg = "erweitert", stufe = "sperre" } = {}) {
  const s = setup(t, { settings: { harness: { arbeitsweg: weg }, sperren: { arbeitsweg: stufe }, board: { agentenkonto: "robo" } } });
  superBoard(s.dir);
  await s.run(s.karte(["--nach", "keine"]));
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  const post = (command, who = {}, tool = "Bash") => way(shell(command, tool), { ...s.ctx(), ...who });
  const seen = () => store.read(s.harness, "s-1").berichte ?? [];
  return { ...s, post, seen };
}

test("Die Sitzung selbst und ein Agent, der gebaut hat, schreiben keinen Bericht von super-board, in keiner Schreibweise", async (t) => {
  const s = await built(t);
  write(path.join(s.dir, "bericht.md"), `${QA}\n\nLocal tests: 3/3\n`);
  write(path.join(s.dir, "eingabe.json"), { body: REVIEW });
  const temp = path.join(os.tmpdir(), `bericht-${process.pid}-${Date.now()}.md`);
  write(temp, `<!-- super-board:status -->\n${REVIEW}\n`);
  t.after(() => import("node:fs").then((fs) => [temp, `${temp}.alt.md`].forEach((file) => fs.rmSync(file, { force: true }))));
  // Die Datei gibt es schon, mit einem anderen Text; erst derselbe Befehl schreibt den Bericht hinein.
  const old = `${temp}.alt.md`;
  write(old, "Eine Notiz.\n");
  const forms = [
    `cat > /tmp/${path.basename(old)} <<'EOF'\n${QA}\nEOF\ngh issue comment 1 -F /tmp/${path.basename(old)}`,
    `gh issue comment 1 --body "${QA}"`, `gh issue comment 1 -b "${REVIEW}"`, `gh issue comment 1 --body="${QA}"`, `gh -R acme/alpha issue comment 1 --body "${QA}"`,
    `gh issue comment https://github.com/acme/alpha/issues/1 --body '${REVIEW}'`, `gh issue comment 1 --edit-last --body "${QA}"`,
    "gh issue comment 1 -F bericht.md", "gh issue comment 1 --body-file ./bericht.md", `gh issue comment 1 -F "${temp.replaceAll("\\", "/")}"`, `gh issue comment 1 -F /tmp/${path.basename(temp)}`,
    `gh issue comment 1 -F - <<'EOF'\n${QA}\nLocal tests: 3/3\nEOF`, `gh issue comment 1 --body "$(cat <<'EOF'\n${REVIEW}\nEOF\n)"`, "gh issue comment 1 --body \"$(cat bericht.md)\"",
    "cat bericht.md | gh issue comment 1 -F -", "gh issue comment 1 -F - < bericht.md", `printf '${QA}\\nLocal tests: 3/3' | gh issue comment 1 --body-file -`,
    `echo "${QA}" > neu.md && gh issue comment 1 -F neu.md`, `TEXT="${QA}"; gh issue comment 1 --body "$TEXT"`, `for N in 1 2; do gh issue comment $N --body "${QA}"; done`,
    `gh api repos/acme/alpha/issues/1/comments -f body="${QA}"`, `gh api repos/{owner}/{repo}/issues/1/comments -F body=@bericht.md`, "gh api /repos/acme/alpha/issues/1/comments --input eingabe.json",
    `gh api -X PATCH repos/acme/alpha/issues/comments/77 -f "body=${REVIEW}"`, `gh api graphql -f query='mutation($b:String!){addComment(input:{subjectId:"I_1",body:$b}){clientMutationId}}' -f b="${QA}"`,
    `gh api graphql -f query='mutation{addComment(input:{subjectId:"I_1",body:"${REVIEW}"}){clientMutationId}}'`, `echo ${QA} | gh issue comment 1 -F -`, `gh issue comment 1 -F - <<< "${QA}"`, `gh issue close 1 --comment "${REVIEW}"`, `gh issue reopen 1 -c "${QA}"`,
  ];
  for (const command of forms) assert.match((await s.post(command))?.block ?? "", /^Angehalten: .*Diese Sitzung schreibt ihn nicht selbst: .*eigenen Agenten.*tester.*pruefer/u, command);
  assert.match((await s.post(`gh issue comment 1 --body @'\n${QA}\n'@`, {}, "PowerShell"))?.block ?? "", /schreibt ihn nicht selbst/u);
  assert.match((await s.post("Get-Content bericht.md -Raw | gh issue comment 1 -F -", {}, "PowerShell"))?.block ?? "", /schreibt ihn nicht selbst/u);

  // Ein Agent, der an der Karte gebaut hat, ist auch dann ihr Bauer, wenn er sich anders nennt.
  await store.update(s.harness, "s-1", (record) => { record.gebaut["acme/alpha#1"].push("a-bau"); });
  for (const type of ["workflow-subagent", "rootwork-harness:tester", undefined]) assert.match((await s.post(forms[0], agent("a-bau", type)))?.block ?? "", /Du hast an Karte 1 gebaut/u, type);
  assert.match((await s.post(forms[0], agent("a-neu", "rootwork-harness:bauer")))?.block ?? "", /Du bist hier der Bauer/u);
  // Die Rolle aus dem Lauf zählt auch, wenn der Hook den Typ nicht kennt.
  await store.update(s.harness, "s-1", (record) => store.openCard(record, { projekt: "alpha", repo: "acme/alpha", nummer: 1, titel: "x", agent: "a-lauf", typ: "bauer", seit: 1 }));
  assert.match((await s.post(forms[0], agent("a-lauf")))?.block ?? "", /Du bist hier der Bauer/u);
  // super-board schreibt den Bericht des Prüfers an den Pull Request; dort gilt dasselbe.
  s.github.pull = { closingIssuesReferences: [{ number: 1 }], headRefName: "issue-1-x" };
  for (const command of [`gh pr comment 11 --body "${REVIEW}"`, "gh pr comment 11 -F eingabe.md", `gh pr review 11 --comment -b "${REVIEW}"`, `gh pr close 11 -c "${QA}"`, `gh pr comment https://github.com/acme/alpha/pull/11 -b "${REVIEW}"`,
    `gh api repos/acme/alpha/pulls/11/reviews -f event=COMMENT -f body="${REVIEW}"`]) {
    write(path.join(s.dir, "eingabe.md"), `${REVIEW}\n`);
    assert.match((await s.post(command))?.block ?? "", /Diese Sitzung schreibt ihn nicht selbst/u, command);
  }
  assert.deepEqual(s.seen(), [], "was angehalten wurde, steht nicht auf GitHub");
});

test("Ein Tester schreibt nur den Test, ein Prüfer nur die Prüfung; ein Agent, dessen Typ niemand kennt und der nicht gebaut hat, darf weiter", async (t) => {
  const s = await built(t);
  const say = (text) => `gh issue comment 1 --body "${text}"`;
  assert.equal(await s.post(say(QA), agent("a-t", "rootwork-harness:tester")), null);
  assert.equal(await s.post(say(REVIEW), agent("a-p", "rootwork-harness:pruefer")), null);
  assert.equal(await s.post(say("[qa] [report] ❌ failing"), agent("a-t", "rootwork-harness:tester")), null);
  assert.match((await s.post(say(REVIEW), agent("a-t", "rootwork-harness:tester"))).block, /Ein Tester schreibt nur „\[qa\] \[report\]“/u);
  assert.match((await s.post(say(QA), agent("a-p", "rootwork-harness:pruefer"))).block, /Ein Prüfer schreibt nur „\[reviewer\] \[report\]“/u);
  assert.match((await s.post(say(QA), agent("a-pl", "rootwork-harness:planer"))).block, /Du bist hier der Planer/u);
  for (const type of ["workflow-subagent", "general-purpose", null]) assert.equal(await s.post(say(QA), agent(`a-${type}`, type)), null, String(type));
  // Der Harness merkt sich je Bericht, wer ihn schrieb; daran hängt, ob er beim Abschließen zählt.
  assert.deepEqual(s.seen().slice(0, 3).map(({ repo, nummer, rolle, agent: who, zeile }) => ({ repo, nummer, rolle, who, zeile })), [
    { repo: "acme/alpha", nummer: 1, rolle: "qa", who: "a-null", zeile: QA }, { repo: "acme/alpha", nummer: 1, rolle: "qa", who: "a-general-purpose", zeile: QA }, { repo: "acme/alpha", nummer: 1, rolle: "qa", who: "a-workflow-subagent", zeile: QA },
  ]);
});

test("Frei bleibt, was kein solcher Bericht ist, und alles, wo eine Sitzung selbst testet und prüft", async (t) => {
  const s = await built(t);
  write(path.join(s.dir, "notiz.md"), "Der Tester schreibt später „[qa] [report]“.\n");
  // Ein Text, der die Berichte nur erklärt, auch mit Backticks, Variablen und Anführungszeichen.
  const about = `Ab jetzt schreibt „${QA}“ nur der Tester; "${QA}" von Hand geht nicht mehr.\n\n"${REVIEW}" auch nicht.`;
  for (const command of [`gh issue comment 1 --body 'In \`proof.mjs\` steht: "${QA}" kostet $5'`, `gh issue comment 1 -F - <<'EOF'\n${about}\nEOF`, `gh issue comment 1 --body "$(cat <<'EOF'\n${about}\nEOF\n)"`, "gh issue comment 1 --body x", `gh issue comment 1 --body "Es fehlt noch ${QA} an der Karte"`, "gh issue comment 1 -F notiz.md", 'gh issue comment 1 --body "[orchestrator] [report] Welle 1 fertig"',
    'gh issue comment 1 --body "[builder] [report] ✅ gebaut"', `gh issue comment 4 -R fremd/repo --body "${QA}"`, `gh issue list --search "${QA}"`, `grep -rn "${QA}" docs`, `echo "${QA}"`,
    "gh api repos/acme/alpha/issues/1/comments", `gh api graphql -f query='query{search(query:"${QA}",type:ISSUE,first:1){issueCount}}'`]) {
    assert.equal(await s.post(command), null, command);
  }
  s.github.issues.get(1).labels = ["weg:einfach"];
  assert.equal(await s.post(`gh issue comment 1 --body "${QA}"`), null, "das Etikett der Karte geht vor");
  const plain = await built(t, { weg: "einfach" });
  for (const labels of [[], ["weg:direkt"]]) {
    plain.github.issues.get(1).labels = labels;
    assert.equal(await plain.post(`gh issue comment 1 --body "${QA}"`), null, String(labels));
  }
  // Für Test und Prüfung hat der direkte Weg nichts Eigenes: Es gilt der Weg darüber. Sonst hebelte ein Etikett, das jeder setzen darf, die Prüfung aus.
  s.github.issues.get(1).labels = ["weg:direkt"];
  assert.match((await s.post(`gh issue comment 1 --body "${QA}"`)).block, /schreibt ihn nicht selbst/u);
});

test("Lässt sich die Karte nicht lesen oder steht ihre Nummer nicht da, gilt der eingestellte Weg", async (t) => {
  const s = await built(t);
  s.github.offline = true;
  assert.match((await s.post(`gh issue comment 1 --body "${QA}"`)).block, /schreibt ihn nicht selbst/u);
  assert.match((await s.post(`gh issue comment $NR --body "${QA}"`, agent("a-x", "rootwork-harness:bauer"))).block, /Du bist hier der Bauer/u);
  await store.update(s.harness, "s-1", (record) => { record.gebaut["acme/alpha#1"].push("a-bau"); });
  assert.match((await s.post(`gh issue comment $NR --body "${QA}"`, agent("a-bau"))).block, /gebaut/u, "ohne Nummer zählt jede Karte dieses Repos");
});

test("Ist die Sperre nur ein Hinweis oder aus, zählt der Bericht beim Abschließen trotzdem nicht, wenn sein Schreiber gebaut hat", async (t) => {
  for (const stufe of ["hinweis", "aus"]) {
    const s = await built(t, { stufe });
    const key = { repo: "acme/alpha", nummer: 1 };
    const send = async (text, who) => {
      const found = await s.post(`gh issue comment 1 --body "${text}"`, who);
      if (!who && stufe === "hinweis") assert.match(found.hint, /^Hinweis: .*schreibt ihn nicht selbst/u);
      else assert.equal(found, null);
      s.github.comment(1, `${text}\n\nMehr dazu.`);
    };
    const proof = () => demandProof(1, evidences(s.ctx(), key, s.github.issues.get(1).comments.map((id) => s.github.comments.get(id))), { geaendert: null, danach: "erweitert" });
    await send(QA);
    await send(REVIEW);
    assert.throws(proof, (error) => error.code === "KEIN_TEST" && /Den Bericht dazu hat jemand geschrieben, der selbst an der Karte gebaut hat; er zählt nicht\./u.test(error.message));
    await send("[qa] [report] ✅ Test 2", agent("a-1"));
    assert.throws(proof, (error) => error.code === "KEINE_PRUEFUNG" && /selbst an der Karte gebaut hat/u.test(error.message));
    // Derselbe Agent darf nicht beides sein, auch wenn er nicht gebaut hat.
    await send("[reviewer] [report] ✅ Prüfung 2", agent("a-1"));
    assert.throws(proof, { code: "SELBST_GEPRUEFT" });
    await send("[reviewer] [report] ✅ Prüfung 3", agent("a-2"));
    assert.ok(proof().pruefung);
    // Wer erst nach seinem Bericht an der Karte arbeitet, hat sie auch gebaut; übrig bleibt die Prüfung des Agenten, der getestet hat.
    await store.update(s.harness, "s-1", (record) => { record.gebaut["acme/alpha#1"].push("a-2"); });
    assert.throws(proof, { code: "SELBST_GEPRUEFT" });
  }
});

test("Eine Sitzung, die gebaut hat, bekommt ihre Karte mit eigenen Berichten nicht zu", async (t) => {
  const s = await built(t);
  await s.run(["karte", "haken", "1", "2", ...belege()]);
  for (const text of [QA, REVIEW]) if (!(await s.post(`gh issue comment 1 --body "${text}"`))?.block) s.github.comment(1, text);
  await assert.rejects(s.run(["karte", "abschliessen", "1"]), { code: "KEIN_TEST" });
  assert.match((await s.post(`gh issue close 1 -c "${REVIEW}"`)).block, /schreibt ihn nicht selbst/u);
  for (const [text, who] of [[QA, agent("a-1")], [REVIEW, agent("a-2")]]) if (!(await s.post(`gh issue comment 1 --body "${text}"`, who))?.block) s.github.comment(1, text);
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false, "mit den Berichten zweier eigener Agenten geht sie zu");
});

test("Steht die Sperre auf Hinweis, landen die eigenen Berichte auf GitHub; die Karte geht damit trotzdem nicht zu", async (t) => {
  const s = await built(t, { stufe: "hinweis" });
  await s.run(["karte", "haken", "1", "2", ...belege()]);
  const send = async (text, who) => { await s.post(`gh issue comment 1 --body "${text}"`, who); s.github.comment(1, text); };
  await send(QA);
  await send(REVIEW);
  await assert.rejects(s.run(["karte", "abschliessen", "1"]), { code: "KEIN_TEST" });
  await send("[qa] [report] ✅ Test vom Agenten", agent("a-1"));
  await send("[reviewer] [report] ✅ Prüfung vom Agenten", agent("a-2"));
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false);
});

test("Nennt ein Bericht von super-board selbst noch etwas Offenes, hält das die Karte offen; „nichts“ nicht", async (t) => {
  const s = await built(t, { stufe: "aus" });
  const key = { repo: "acme/alpha", nummer: 1 };
  const list = () => evidences(s.ctx(), key, s.github.issues.get(1).comments.map((id) => s.github.comments.get(id)));
  const proof = () => demandProof(1, list(), { geaendert: null, danach: "software" });
  s.github.comment(1, `${QA}\n\n✅ Done: Liste\n❌ Not done: Safari ungeprüft`);
  s.github.comment(1, REVIEW);
  assert.throws(proof, (error) => error.code === "KEIN_TEST" && /etwas offen: „Safari ungeprüft“/u.test(error.message));
  for (const nothing of ["nothing", "none", "nichts", "—"]) {
    s.github.comment(1, `${QA}\n\n❌ Not done: ${nothing}`);
    s.github.comment(1, `${REVIEW}\n\n❌ Not done: ${nothing}`);
    assert.ok(proof().pruefung, nothing);
  }
  s.github.comment(1, `${REVIEW}\n\n❌ Not done:\n- Umlaute stehen hinten`);
  assert.throws(proof, (error) => error.code === "KEINE_PRUEFUNG" && /Umlaute stehen hinten/u.test(error.message));
});

test("Kommt ein Bericht von einem fremden Konto, zählt er weiter; auf dem einfachen Weg ändert sich nichts", async (t) => {
  const s = await built(t, { stufe: "aus" });
  const key = { repo: "acme/alpha", nummer: 1 };
  s.github.comment(1, QA);
  s.github.comment(1, REVIEW);
  const list = () => evidences(s.ctx(), key, s.github.issues.get(1).comments.map((id) => s.github.comments.get(id)));
  assert.ok(demandProof(1, list(), { geaendert: null, danach: "software" }).pruefung);
  await s.post(`gh issue comment 1 --body "${QA}"`);
  assert.throws(() => demandProof(1, list(), { geaendert: null, danach: "software" }), { code: "KEIN_TEST" });
  assert.ok(demandProof(1, list(), { geaendert: null, danach: "einfach" }).test);
});

test("Ein Bericht von einem Konto dieses Rechners, den hier niemand hinausgehen sah, zählt nicht: So umgeht kein eigenes Skript die Sperre", async (t) => {
  const s = await built(t);
  logins(s.harness, "person", { gh: "Ich-Selbst" });
  logins(s.harness, "agent", { gh: "robo" });
  const list = () => evidences(s.ctx(), { repo: "acme/alpha", nummer: 1 }, s.github.issues.get(1).comments.map((id) => s.github.comments.get(id)));
  const proof = (danach = "erweitert") => demandProof(1, list(), { geaendert: null, danach });
  for (const login of ["ich-selbst", "robo"]) for (const text of [QA, REVIEW]) s.github.comment(1, text, login);
  assert.throws(proof, (error) => error.code === "KEIN_TEST" && /kommt von einem Konto dieses Rechners, aber keine Sitzung hier hat ihn geschrieben/u.test(error.message));
  assert.ok(proof("einfach").pruefung, "auf dem einfachen Weg testet und prüft die Sitzung selbst");
  // Derselbe Bericht aus einem Lauf hier: Der Hook hat ihn gesehen.
  await s.post(`gh issue comment 1 --body "${QA}"`, agent("a-1"));
  assert.ok(list().some((entry) => entry.art === "test" && !entry.ungesehen));
  assert.throws(proof, { code: "KEINE_PRUEFUNG" });
  s.github.comment(1, REVIEW, "kollege");
  assert.ok(proof().pruefung, "der Prüfer auf einem anderen Rechner");
});

test("Auch über das Werkzeug einer Verbindung zu GitHub schreibt die Sitzung keinen Bericht; der eines eigenen Agenten geht durch und wird gemerkt", async (t) => {
  const s = await built(t);
  const send = (tool, input, who = {}) => way({ tool_name: tool, tool_input: input }, { ...s.ctx(), ...who });
  const place = { owner: "acme", repo: "alpha", issue_number: 1 };
  for (const [tool, input] of [
    ["mcp__github__add_issue_comment", { ...place, body: QA }], ["mcp__9f2a__createComment", { repo: "acme/alpha", issueNumber: "1", body: `${REVIEW}\n\nMehr dazu.` }],
    ["mcp__x__graphql", { query: `mutation{addComment(input:{subjectId:"I_1",body:"${QA}"}){clientMutationId}}` }], ["mcp__x__graphql", { query: "mutation($b:String!){addComment(input:{subjectId:\"I_1\",body:$b}){clientMutationId}}", variables: { b: QA } }],
    ["mcp__x__graphql", { query: "mutation($b:String!){addComment(input:{subjectId:\"I_1\",body:$b}){clientMutationId}}", variables: JSON.stringify({ b: QA }) }],
    ["mcp__x__comment", { repository: "acme/alpha", issue_number: 1, body: QA }], ["mcp__x__comment", { issue_url: "https://github.com/acme/alpha/issues/1", body: QA }], ["mcp__github__create_pull_request_review", { ...place, issue_number: undefined, pull_number: 11, body: REVIEW }],
  ]) assert.match((await send(tool, input))?.block ?? "", /Diese Sitzung schreibt ihn nicht selbst/u, JSON.stringify(input));
  for (const [tool, input] of [
    ["mcp__github__add_issue_comment", { ...place, body: `Ab jetzt schreibt „${QA}“ nur der Tester.` }], ["mcp__github__add_issue_comment", { ...place, body: "" }], ["mcp__github__add_issue_comment", { owner: "fremd", repo: "repo", issue_number: 1, body: QA }],
    ["mcp__github__search_issues", { ...place, query: QA }], ["mcp__db__execute_sql_readonly", { query: `select '${QA}'` }], ["mcp__x__graphql", { query: `query{search(query:"${QA}",type:ISSUE,first:1){issueCount}}` }],
  ]) assert.equal(await send(tool, input), null, JSON.stringify(input));
  assert.deepEqual(s.seen(), []);
  assert.equal(await send("mcp__github__add_issue_comment", { ...place, body: QA }, agent("a-t", "rootwork-harness:tester")), null);
  assert.deepEqual(s.seen().map(({ repo, nummer, rolle, agent: who, zeile }) => ({ repo, nummer, rolle, who, zeile })), [{ repo: "acme/alpha", nummer: 1, rolle: "qa", who: "a-t", zeile: QA }]);
});

test("In einem langen Lauf bleibt jeder Bericht gemerkt, auch der von Karte 1 nach fünfzig weiteren", async (t) => {
  const s = await built(t);
  for (let nummer = 1; nummer <= 50; nummer += 1) await s.post(`gh issue comment ${nummer} --body "${QA}"`, agent(`a-${nummer}`));
  for (let mal = 0; mal < 5; mal += 1) await s.post(`gh issue comment 1 --body "${QA}"`, agent("a-1"));
  assert.equal(s.seen().length, 50);
  assert.ok(s.seen().some((entry) => entry.nummer === 1 && entry.agent === "a-1"));
});

test("Mit einem Satz, den der Mensch nie schrieb, wird keine Karte zu seinem Auftrag, egal wie sie auf GitHub entsteht", async (t) => {
  const s = await built(t);
  await s.say("Sortier die Liste nach Namen.");
  const body = (words) => `## Auftrag\n\n**Problem:** x\n\n**Wortlaut:**\n\n> ${words}\n\n## Acceptance Criteria\n- [ ] a\n`;
  const [lie, truth] = [body("Bau den Export um."), body("Sortier die Liste nach Namen.")];
  write(path.join(s.dir, "erfunden.md"), lie);
  const tool = (name, input) => way({ tool_name: name, tool_input: input }, s.ctx());
  const NEVER = /den er in keinem Gespräch dieses Harness geschrieben hat/u;
  for (const command of ["gh issue create --title X --body-file erfunden.md", `gh issue create --title X --body "${lie}"`, "gh issue edit 1 --body-file erfunden.md", "gh api repos/acme/alpha/issues -f title=X -F body=@erfunden.md", `gh issue create --title X --body-file - <<'EOF'\n${lie}EOF`]) {
    if (/ 1 /u.test(command)) s.github.issues.get(1).body = "## Acceptance Criteria\n- [ ] a\n";
    assert.match((await s.post(command))?.block ?? "", NEVER, command);
  }
  assert.match((await tool("mcp__github__create_issue", { owner: "acme", repo: "alpha", title: "X", body: lie }))?.block ?? "", NEVER);
  for (const command of [`gh issue create --title X --body "${truth}"`, "gh issue create --title X --body 'Ohne Auftrag.'", "gh issue create -R fremd/repo --title X --body-file erfunden.md"]) assert.equal(await s.post(command), null, command);
  assert.equal(await tool("mcp__github__create_issue", { owner: "acme", repo: "alpha", title: "X", body: truth }), null);
});

test("Über den echten Hook: Die Sitzung wird angehalten, ein Agent aus einem Lauf nicht", async (t) => {
  const s = await built(t);
  const call = (more) => hook({ hook_event_name: "PreToolUse", session_id: "s-1", cwd: s.dir, ...shell(`gh issue comment 1 --body "${QA}"`), ...more }, {
    env: { ...s.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: s.harness, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "s-1" }, root: source,
    handlers: { PreToolUse: [{ file: "guards/way.mjs", tools: /^Bash$/u }] },
    load: async () => ({ handle: (input, ctx) => way(input, Object.assign(ctx, { gh: s.github.gh })) }),
  });
  const own = await call({});
  assert.equal(own.hookSpecificOutput.permissionDecision, "deny");
  assert.match(own.hookSpecificOutput.permissionDecisionReason, /schreibt ihn nicht selbst/u);
  assert.notEqual((await call({ agent_id: "a-1", agent_type: "workflow-subagent" }))?.hookSpecificOutput?.permissionDecision, "deny");
});
