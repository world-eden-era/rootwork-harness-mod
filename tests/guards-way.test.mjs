// Die Arbeitsweg-Sperre: Jede Änderung an Dateien steht auf einer Karte, geschlossen wird nur, was fertig ist, und ausgeliefert nur, was abgehakt ist. Dazu die Prüfung am Ende einer
// Antwort und das Kennzeichen, mit dem der Harness die Agenten einer Sitzung auseinanderhält.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { handle as hook } from "../mod/core/hook.mjs";
import { handle as way } from "../mod/core/guards/way.mjs";
import { handle as remember } from "../mod/core/guards/outgoing.mjs";
import { claimsDone, handle as atStop } from "../mod/core/guards/way-stop.mjs";
import { handle as identity } from "../mod/core/sessions/pre-tool.mjs";
import { runtimeDir } from "../mod/core/lib/root.mjs";
import { knownTool } from "../mod/core/lib/tools.mjs";
import { cardRef } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { belege, setup } from "./cards-helpers.mjs";
import { claude, said } from "./guards-helpers.mjs";
import { git, makeRepo, source, write } from "./helpers.mjs";

const file = (name, tool = "Write") => ({ tool_name: tool, tool_input: { file_path: name } });
const EINFACH = { settings: { harness: { arbeitsweg: "einfach" } } };
const shell = (command, tool = "Bash") => ({ tool_name: tool, tool_input: { command } });

/** Eine Karte, die der Mensch im Chat verlangt hat und an der die Sitzung arbeitet. */
async function working(t, options, ...args) {
  const s = setup(t, options);
  await s.run(s.karte(...args));
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  return s;
}

test("ohne Karte wird keine Datei geändert: nicht mit den Dateiwerkzeugen, nicht über die Befehlszeile, nicht mit fremden Werkzeugen", async (t) => {
  const s = setup(t);
  const inside = path.join(s.dir, "seite.html");
  for (const call of [file(inside), file(inside, "Edit"), { tool_name: "NotebookEdit", tool_input: { notebook_path: path.join(s.dir, "x.ipynb") } }, shell("echo hallo > seite.html"), shell("sed -i s/a/b/ seite.html"),
    shell("cp vorlage.html seite.html"), shell("Set-Content seite.html x", "PowerShell"), shell("cat <<'E' | tee seite.html\nx\nE")]) {
    const found = await way(call, s.ctx());
    assert.match(found?.block ?? "", /^Angehalten: Diese Sitzung arbeitet an keiner Karte, und jede Arbeit steht auf einer\. Gibt es die Karte schon, beginne sie mit „harness karte beginnen <Nummer>“/u, JSON.stringify(call));
  }
  // Das Terminal der App und der Desktop Commander sind dieselbe Befehlszeile.
  const ran = [];
  const through = (tool_name, tool_input) => hook({ hook_event_name: "PreToolUse", session_id: "s-1", cwd: s.dir, tool_name, tool_input }, {
    env: { ...s.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: s.harness }, root: source,
    handlers: { PreToolUse: [{ file: "guards/way.mjs", tools: /^(PowerShell|Write|Edit)$/u }] },
    load: async () => ({ handle: (input, ctx) => { ran.push(input.tool_name); return way(input, Object.assign(ctx, { gh: s.github.gh })); } }),
  });
  for (const [name, input] of [["mcp__terminal__run_in_terminal", { command: "Set-Content seite.html x", cwd: s.dir, title: "t" }], ["mcp__Desktop_Commander__write_file", { path: inside, content: "x" }],
    ["mcp__Desktop_Commander__edit_block", { file_path: inside, old_string: "a", new_string: "b" }], ["mcp__Desktop_Commander__move_file", { source: path.join(s.dir, "a"), destination: path.join(s.dir, "b") }]]) {
    assert.equal((await through(name, input))?.hookSpecificOutput.permissionDecision, "deny", name);
  }
  assert.deepEqual(ran, ["PowerShell", "Write", "Edit", "PowerShell"]);
  assert.deepEqual(knownTool("mcp__terminal__run_in_terminal", { command: "ls", cwd: "C:/x" }), { name: "PowerShell", input: { command: "ls" }, cwd: "C:/x" });
});

test("frei bleibt, was keine Arbeit an einer Karte ist: lesen, planen, Karten pflegen, Git aufräumen, außerhalb des Harness", async (t) => {
  const s = setup(t);
  const harness = (...parts) => path.join(s.harness, ...parts);
  for (const call of [file(path.join(s.base, "woanders.txt")), file(harness("runtime", "notiz.md")), file(harness(".claude", "plans", "plan.md")), file(path.join(s.dir, ".claude", "super-board", "configs", "alpha.json")),
    shell("git status"), shell("git commit -m x"), shell("git switch -c neu"), shell("npm test"), shell("ls 2>&1 | head"), shell("npm test > /dev/null"), shell("echo x > $HOME/x.txt"), shell("gh issue create --title x --body y"),
    shell("node cli.mjs karte anlegen --titel x"), { tool_name: "mcp__a__list_tables", tool_input: {} }]) {
    assert.equal(await way(call, s.ctx()), null, JSON.stringify(call));
  }
  assert.equal(await way(file(path.join(s.dir, "x.txt")), { ...s.ctx(), session: null }), null, "ohne Sitzung (ein Mensch im Terminal)");
});

test("mit der Karte der Sitzung geht es weiter, auch für Helfer; ein Agent mit eigener Karte arbeitet auf seiner, ein Zweig zählt auch", async (t) => {
  // Auf den Wegen von super-board baut die Sitzung des Menschen nicht selbst (guards-ohne-karte.test.mjs).
  const s = await working(t, EINFACH);
  const change = file(path.join(s.dir, "seite.html"));
  assert.equal(await way(change, s.ctx()), null);
  assert.equal(await way(change, s.ctx({ agent: "helfer" })), null, "ein Helfer ohne eigene Karte arbeitet auf der der Sitzung");
  await s.run(s.karte());
  await s.frei(2);
  await s.run(["karte", "beginnen", "2"], { agent: "bau-2", typ: "bauer" });
  assert.equal(cardRef(s.ctx({ agent: "bau-2" })).nummer, 2);
  assert.equal(cardRef(s.ctx()).nummer, 1, "die Sitzung bleibt an ihrer Karte");
  // Bauer von super-board rufen keine Kartenbefehle auf; bei ihnen nennt der Zweig die Karte.
  git(s.dir, "switch", "-q", "-c", "loop/issue-1");
  assert.equal(await way(change, s.ctx({ sitzung: "s-9" })), null);
  assert.equal(cardRef(s.ctx({ sitzung: "s-9", agent: "x" })).nummer, 1);
});

test("nennt der Startauftrag eine Karte, sagt die Sperre, wie sie begonnen wird", async (t) => {
  const s = setup(t);
  await s.say("Bitte Karte 7 bauen.");
  assert.match((await way(file(path.join(s.dir, "x.txt")), s.ctx())).block, /hat Karte 7 noch nicht begonnen\. Beginne sie mit „harness karte beginnen 7“/u);
});

test("wo keine Karte möglich ist, steht die Arbeit nicht still: GitHub nicht zu lesen, kein Repo, Issues aus", async (t) => {
  const s = setup(t);
  const change = file(path.join(s.dir, "x.txt"));
  s.github.offline = true;
  assert.match((await way(change, s.ctx())).hint, /prüft gerade nicht, weil sich die Karten nicht lesen lassen: GitHub ist gerade nicht erreichbar\. Leg die Karte nach/u);
  assert.equal(await way(change, s.ctx()), null, "gesagt wird es einmal");
  s.github.offline = false;
  await store.update(s.harness, "s-1", (record) => { record.ohneKarte.zeit = 0; });
  assert.ok((await way(change, s.ctx())).block, "nach zehn Minuten wird neu gefragt");
  s.github.hasIssues = false;
  assert.match((await way(change, s.ctx({ sitzung: "s-2" }))).hint, /sind Issues abgeschaltet/u);
  const plain = path.join(s.harness, "user-projects", "ohne-repo");
  makeRepo(plain);
  assert.match((await way(file(path.join(plain, "x.txt")), s.ctx({ sitzung: "s-3", cwd: plain }))).hint, /Das Projekt ohne-repo hat kein Repo auf GitHub/u);
});

test("die Stufe entscheidet: „hinweis“ sagt es einmal, „aus“ schweigt", async (t) => {
  const quiet = setup(t, { settings: { sperren: { arbeitsweg: "aus" } } });
  assert.equal(await way(file(path.join(quiet.dir, "x.txt")), quiet.ctx()), null);
  const s = setup(t, { settings: { sperren: { arbeitsweg: "hinweis" } } });
  assert.match((await way(file(path.join(s.dir, "x.txt")), s.ctx())).hint, /^Hinweis: Diese Sitzung arbeitet an keiner Karte/u);
  assert.equal(await way(file(path.join(s.dir, "x.txt")), s.ctx()), null);
  assert.equal(store.read(s.harness, "s-1").kartenSatz, "Diese Sitzung arbeitet ohne Karte. Sag ihr im Chat, zu welcher Karte das gehört, oder lass sie eine anlegen.", "im Fenster steht er für den Menschen, ohne Befehle");
  const locked = setup(t);
  assert.ok((await way(file(path.join(locked.dir, "x.txt")), locked.ctx())).block);
  assert.equal(store.read(locked.harness, "s-1")?.kartenSatz, undefined, "angehalten heißt, es ist nichts geschehen: davon liest der Mensch nichts");
});

test("was an der Karte fehlt, sagt die Sperre einmal; ist die Karte inzwischen zu, hält sie an", async (t) => {
  const s = setup(t);
  s.github.add({ body: "Nur ein Satz.", zustaendige: ["ich"], spalte: "Ready", labels: ["weg:einfach"] });
  await s.run(["karte", "beginnen", "1"]);
  const change = file(path.join(s.dir, "x.txt"));
  assert.match((await way(change, s.ctx())).hint, /An der Karte 1 fehlt noch: der Plan, Problem, Intent, Goal und Scope\. Trage das mit „harness karte ergaenzen 1“ nach/u);
  assert.equal(await way(change, s.ctx()), null);
  // Der Auftrag einer Unterkarte steht an ihrer Auftragskarte.
  s.github.add({ body: "## Acceptance Criteria\n- [ ] a\n", spalte: "Ready", labels: ["weg:einfach"], eltern: 1 });
  await s.run(["karte", "beginnen", "2"], { sitzung: "s-unter" });
  assert.equal(await way(change, s.ctx({ sitzung: "s-unter" })), null);
  s.github.issues.get(1).offen = false;
  await store.update(s.harness, "s-1", (record) => { record.gelesen = {}; delete record.stand; });
  assert.match((await way(change, s.ctx())).block, /Karte 1 ist inzwischen geschlossen/u);
  assert.match((await way(change, s.ctx())).block, /an keiner Karte/u, "danach zählt sie nicht mehr als Karte der Sitzung");
});

test("schließen an den Kartenbefehlen vorbei geht nur, wenn die Karte fertig ist", async (t) => {
  const s = await working(t, EINFACH);
  const refuse = async (command, pattern) => assert.match((await way(shell(command), s.ctx()))?.block ?? "", pattern, command);
  await refuse("gh issue close 1", /Karte 1 ist nicht fertig: 2 Schritte sind offen/u);
  await refuse("gh issue close https://github.com/acme/alpha/issues/1 -c fertig", /nicht fertig/u);
  await refuse("gh api -X PATCH repos/acme/alpha/issues/1 -f state=closed", /nicht fertig/u);
  await refuse("gh issue close $N", /harness karte abschliessen <Nummer>/u);
  await refuse("gh issue close 1 --reason 'not planned'", /entscheidet der Mensch: Frag ihn im Chat danach und nenn die Kartennummer/u);
  await s.say("Karte 1 brauchen wir so gar nicht mehr.");
  await refuse("gh issue close 1 --reason 'not planned'", /entscheidet der Mensch/u);
  await s.say("Schließ Karte 1, die hat sich erledigt.");
  assert.equal(await way(shell("gh issue close 1 --reason 'not planned'"), s.ctx()), null);
  assert.equal(await way(shell("gh issue close 4 -R fremd/repo"), s.ctx()), null, "ein fremdes Repo hat hier keine Karten");
  assert.equal(await way(shell("gh issue reopen 1; gh issue comment 1 --body x"), s.ctx()), null);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await refuse("gh issue close 1", /kein gültiger Test[\s\S]*harness karte abschliessen 1/u);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen, nichts fiel auf."]);
  assert.equal(await way(shell("gh issue close 1"), s.ctx()), null);
});

test("ausliefern: erst abhaken; mit der abgeschlossenen Karte geht es, ohne Karte nicht", async (t) => {
  const s = await working(t, EINFACH);
  const push = shell("git push origin main");
  assert.match((await way(push, s.ctx())).block, /An der Karte 1 sind noch 2 Schritte offen: Erledige und hake ab/u);
  assert.match((await way(push, s.ctx())).block, /Offen sind: 1\. Erster Schritt; 2\. Zweiter Schritt\. Soll das Fertige jetzt hoch.*harness karte auslagern 1 /u);
  assert.match((await way(shell("git switch main && git merge neu"), s.ctx())).block, /offen/u);
  assert.match((await way(shell(`git -C "${s.dir}" merge neu`), s.ctx({ cwd: s.harness }))).block, /offen/u, "in einem anderen Ordner");
  assert.equal(await way(shell("git merge origin/main"), s.ctx()), null, "den Stand von GitHub nachziehen");
  assert.equal(await way(shell("git push origin neu"), s.ctx()), null, "ein anderer Zweig");
  assert.match((await way(shell("vercel --prod"), s.ctx())).block, /offen/u);
  // Die Datenbank ändert man mitten in der Karte; das Ja des Menschen dazu verlangt eine andere Sperre.
  const database = { tool_name: "mcp__a3__apply_migration", tool_input: { project_id: "p", query: "create table x()" } };
  assert.equal(await way(database, s.ctx()), null);
  assert.match((await way(database, s.ctx({ sitzung: "s-ohne" }))).block, /gehört eine Karte/u);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  assert.equal(await way(push, s.ctx()), null);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen."]);
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(await way(push, s.ctx()), null, "hochgeladen wird oft erst nach dem Abschluss");
  assert.match((await way(push, s.ctx({ sitzung: "s-ohne" }))).block, /Zum Ausliefern gehört eine Karte/u);
});

test("ausliefern, wenn schon die nächste Karte läuft: nur, solange von ihr nichts dabei ist", async (t) => {
  const s = await working(t, EINFACH);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen."]);
  await s.run(["karte", "abschliessen", "1"]);
  await s.run(s.karte());
  await s.frei(2);
  await s.run(["karte", "beginnen", "2"]);
  const begun = (seit) => store.update(s.harness, "s-1", (record) => { for (const card of record.karten) card.seit = seit; });
  const push = shell("git push origin main");
  await begun(Date.now() + 60000);
  assert.equal(await way(push, s.ctx()), null, "der letzte Commit gehört noch zur fertigen Karte");
  // Was dieselbe Zeile erst eincheckt, gehört schon zur neuen Karte.
  write(path.join(s.dir, "b.html"), "<p>halb</p>\n");
  assert.match((await way(shell("git add -A && git commit -m 'Karte 2, halb' && git push origin main"), s.ctx()))?.block ?? "", /An der Karte 2 sind noch 2 Schritte offen/u);
  // „vercel --prod“ lädt den Ordner hoch, wie er liegt.
  assert.match((await way(shell("vercel --prod"), s.ctx()))?.block ?? "", /An der Karte 2.*Willst du nur die fertige Karte 1 live stellen, leg ihren Stand in einen eigenen Ordner/u);
  fs.rmSync(path.join(s.dir, "b.html"));
  assert.equal(await way(shell("vercel --prod"), s.ctx()), null, "ohne Angefangenes geht der Stand der fertigen Karte hinaus");
  const ready = git(s.dir, "rev-parse", "HEAD");
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Neue Arbeit");
  await begun(Date.now() - 60000);
  const { block } = await way(push, s.ctx());
  assert.match(block, /An der Karte 2 sind noch 2 Schritte offen.*Willst du nur die fertige Karte 1 hochladen, nenn im Befehl den letzten Commit davor \(„git push origin <Commit>:main“\)/u);
  await begun(Date.now() + 60000);
  assert.equal(await way(shell(`git push origin ${ready}:main`), s.ctx()), null);
});

test("Für die nächste Karte zählt, wann zuerst jemand an ihr begann: Ein zweites Beginnen oder ein später beginnender Agent verschiebt das nicht", async (t) => {
  const s = await working(t, EINFACH);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen."]);
  await s.run(["karte", "abschliessen", "1"]);
  await s.run(s.karte());
  await s.frei(2);
  await s.run(["karte", "beginnen", "2"]);
  await store.update(s.harness, "s-1", (record) => { record.anfang["alpha#2"] -= 5000; for (const card of record.karten) card.seit -= 5000; });
  git(s.dir, "commit", "-q", "--allow-empty", "-m", "Karte 2, halb");
  const blocked = async (warum) => assert.match((await way(shell("git push origin main"), s.ctx()))?.block ?? "", /An der Karte 2/u, warum);
  await blocked("gleich nach dem Commit");
  await store.update(s.harness, "s-1", (record) => store.openCard(record, { projekt: "alpha", repo: record.karten[0].repo, nummer: 2, titel: "x", agent: null, seit: Date.now() + 60000 }));
  await blocked("noch einmal begonnen");
  await store.update(s.harness, "s-1", (record) => { record.karten = []; store.openCard(record, { projekt: "alpha", repo: "acme/alpha", nummer: 2, titel: "x", agent: "a-1", typ: "tester", seit: Date.now() + 60000 }); });
  await blocked("ein Tester begann sie später");
});

/** Karte 1 ist fertig, ihr Commit gemerkt; `commit(name, wer)` checkt so ein, wie ein Werkzeug es tut, samt dem Hook danach. */
async function twoCards(t) {
  const s = await working(t, EINFACH);
  git(s.dir, "update-ref", "refs/remotes/origin/main", "HEAD");
  const commit = async (name, wer = {}, dir = s.dir) => {
    write(path.join(dir, name), "<p>x</p>\n");
    git(dir, "add", "-A");
    const stdout = git(dir, "commit", "-m", name);
    await remember({ ...shell(`git add -A && git commit -m ${name}`), tool_response: { stdout, stderr: "" } }, s.ctx({ cwd: dir, ...wer }));
    return git(dir, "rev-parse", "HEAD");
  };
  const first = await commit("eins.html");
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen."]);
  await s.run(["karte", "abschliessen", "1"]);
  await s.run(s.karte());
  await s.frei(2);
  const asks = async (line, wer) => (await way(shell(line), s.ctx(wer)))?.block ?? null;
  return { ...s, commit, first, asks };
}
const HALF = /Mit hinaus ginge Arbeit an Karte 2, und an ihr sind noch 2 Schritte offen\. Lass sie erst fertig werden\./u;

test("Angefangenes an der nächsten Karte geht nicht mit der fertigen hinaus, auch wenn sein Agent schon aufgehört hat oder eine andere Sitzung es eingecheckt hat", async (t) => {
  for (const wer of [{ agent: "a-1", typ: "rootwork-harness:bauer" }, { sitzung: "s-2" }]) {
    const s = await twoCards(t);
    if (wer.sitzung) await store.update(s.harness, "s-2", (record) => { record.cwd = s.dir; });
    await s.run(["karte", "beginnen", "2"], wer);
    await s.commit("zwei.html", wer);
    await store.update(s.harness, wer.sitzung ?? "s-1", (record) => { record.karten = []; });
    const block = await s.asks("git push origin main");
    assert.match(block ?? "", HALF, JSON.stringify(wer));
    assert.ok(block.includes(`„git push origin ${s.first.slice(0, 10)}:main“`), "der letzte Stand davor steht dabei");
    assert.match(await s.asks("vercel --prod") ?? "", HALF);
    assert.equal(await s.asks(`git push origin ${s.first.slice(0, 10)}:main`), null, "der genannte Befehl geht");
    // Git setzt die Commits um, die Zuordnung bleibt.
    git(s.dir, "commit", "-q", "--amend", "--no-edit", "--date", git(s.dir, "log", "-1", "--format=%aI"));
    assert.match(await s.asks("git push origin main") ?? "", HALF);
    await s.run(["karte", "haken", "2", "1", "2", ...belege(2)]);
    assert.equal(await s.asks("git push origin main"), null, "jetzt ist auch sie fertig");
  }
});

test("Laufen zwei Karten zugleich, geht die fertige hinaus, solange von der anderen kein Commit dabei ist", async (t) => {
  const s = await working(t, EINFACH);
  git(s.dir, "update-ref", "refs/remotes/origin/main", "HEAD");
  const bauer = { agent: "a-1", typ: "rootwork-harness:bauer" };
  await s.run(s.karte());
  await s.frei(2);
  const copy = path.join(s.dir, ".claude", "worktrees", "zwei");
  git(s.dir, "worktree", "add", "-q", "-b", "zwei", copy);
  const commit = async (dir, name, wer) => {
    write(path.join(dir, name), "<p>x</p>\n");
    git(dir, "add", name);
    const stdout = git(dir, "commit", "-m", name);
    await remember({ ...shell(`git commit -m ${name}`), tool_response: { stdout } }, s.ctx({ cwd: dir, ...wer }));
  };
  await s.run(["karte", "beginnen", "2"], bauer);
  await commit(copy, "zwei.html", bauer);
  await commit(s.dir, "eins.html");
  const push = async (line = "git push origin main") => (await way(shell(line), s.ctx()))?.block ?? null;
  assert.match(await push() ?? "", /An der Karte 1 sind noch 2 Schritte offen/u);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Sortiert, gesehen im Browser."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Gegen den Auftrag gelesen."]);
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(await push(), null, "die andere Karte läuft, aber nichts von ihr geht hinaus");
  assert.match(await push("git merge zwei && git push origin main") ?? "", /Karte 2.*noch 2 Schritte offen/u, "in einer Zeile zusammengeführt");
  assert.match(await push("git push origin zwei:main") ?? "", /Karte 2.*noch 2 Schritte offen/u);
});

test("Die Nummer im Betreff geht vor: Halbes und Fertiges zählt zu seiner Karte, auch wenn beim Einchecken schon eine andere läuft", async (t) => {
  const s = await twoCards(t);
  await s.run(["karte", "beginnen", "2"]);
  await s.run(s.karte());
  await s.frei(3);
  await s.run(["karte", "beginnen", "3"]);
  await s.commit("Links angefangen (#2)");
  await s.commit("Rechts gebaut (#3)");
  await s.commit("Nachgezogen (#1)");
  await s.commit("Wie im Pull Request (#77)");
  await s.commit("Ohne Nummer");
  const marks = store.read(s.harness, "s-1").commits.map(({ key, nummer }) => [key.replace(/^\d+ /u, ""), nummer]);
  assert.deepEqual(marks, [["Ohne Nummer", 3], ["Wie im Pull Request (#77)", 3], ["Nachgezogen (#1)", 1], ["Rechts gebaut (#3)", 3], ["Links angefangen (#2)", 2], ["eins.html", 1]]);
  await s.run(["karte", "haken", "3", "1", "2", ...belege(2)]);
  assert.match(await s.asks("git push origin main") ?? "", HALF, "Karte 3 ist fertig, Karte 2 nicht");
});

test("Folgt Claude dem Rat der Sperre, gilt das Ja der Person noch: Angehaltenes verbraucht es nicht", async (t) => {
  const s = await twoCards(t);
  git(s.dir, "remote", "set-url", "origin", "https://github.com/acme/alpha.git");
  await s.run(["karte", "beginnen", "2"]);
  await s.commit("zwei.html");
  const protocol = path.join(s.base, "protokoll.jsonl");
  // Die Karten kommen aus dem Ersatz-GitHub, alles andere läuft wie beim echten Hook.
  const load = async (file) => { const module = await import(pathToFileURL(file).href); return { handle: (input, ctx) => module.handle(input, { ...s.ctx({ cwd: ctx.cwd }), booking: ctx.booking }) }; };
  write(protocol, [claude("Soll ich auf main hochladen?"), said("Ja, lade Karte 1 auf main hoch.")].map((entry) => JSON.stringify(entry)).join("\n"));
  const push = async (line, id) => (await hook({ hook_event_name: "PreToolUse", session_id: "s-1", cwd: s.dir, transcript_path: protocol, tool_use_id: id, ...shell(line) }, { env: { ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: s.harness }, load }))?.hookSpecificOutput?.permissionDecisionReason ?? null;
  assert.match(await push("git push origin main", "t-1") ?? "", /An der Karte 2 sind noch 2 Schritte offen.*nenn im Befehl den letzten Commit davor \(„git push origin <Commit>:main“\)/u);
  assert.equal(await push(`git push origin ${s.first}:main`, "t-2"), null);
});

test("Nach einem stillen Commit zählt der frische letzte; ein zweiter Aufruf ordnet nichts um", async (t) => {
  const s = await twoCards(t);
  await s.run(["karte", "beginnen", "2"]);
  write(path.join(s.dir, "zwei.html"), "x\n");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "still");
  await remember({ ...shell("git add -A; git commit -q -m still"), tool_response: { stdout: "" } }, s.ctx());
  const marks = () => store.read(s.harness, "s-1").commits.map(({ key, nummer }) => [key.replace(/^\d+ /u, ""), nummer]);
  assert.deepEqual(marks(), [["still", 2], ["eins.html", 1]]);
  await remember({ ...shell("git commit -q -m still"), tool_response: { stdout: "nothing to commit" } }, s.ctx({ sitzung: "s-1", agent: "a-9" }));
  assert.deepEqual(marks(), [["still", 2], ["eins.html", 1]], "ein vergeblicher zweiter Commit ordnet nichts um");
  await remember(shell("git status"), s.ctx());
  assert.equal(marks().length, 2);
});

test("Was das Einrichten von super-board angelegt hat, lässt sich ohne Karte einchecken und hochladen; mit etwas anderem dabei nicht", async (t) => {
  // Commits hält die Sperre nur in eingetragenen Projekten an.
  const s = setup(t, { settings: { ...EINFACH.settings, projekte: { alpha: {} } } });
  git(s.dir, "update-ref", "refs/remotes/origin/main", "HEAD");
  write(path.join(runtimeDir(s.harness), "software", "alpha.json"), { installed: true, created: { ".claude/bin/super-board-run.sh": "x" }, changed: { ".claude/settings.json": "y" }, excluded: [] });
  for (const name of [".claude/bin/super-board-run.sh", ".claude/settings.json"]) write(path.join(s.dir, name), "{}\n");
  const all = shell("git add -A && git commit -m Einrichtung");
  assert.equal(await way(all, s.ctx()), null);
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Einrichtung");
  const push = shell("git push origin main");
  assert.equal(await way(push, s.ctx()), null, "sonst begänne in einem leeren Projekt nie ein Lauf");
  write(path.join(s.dir, "seite.html"), "<p>neu</p>\n");
  assert.match((await way(all, s.ctx()))?.block ?? "", /Karte/u);
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Mehr");
  assert.match((await way(push, s.ctx()))?.block ?? "", /Zum Ausliefern gehört eine Karte/u);
});

test("Was die Einrichtung hinausträgt, wird am Zielzweig gemessen: Einchecken und Hochladen in einer Zeile gehen, fremde Arbeit geht nicht mit", async (t) => {
  const s = setup(t, { settings: { ...EINFACH.settings, projekte: { alpha: {} } } });
  write(path.join(runtimeDir(s.harness), "software", "alpha.json"), { installed: true, created: { ".claude/bin/super-board-run.sh": "x" }, changed: {}, excluded: [] });
  git(s.dir, "update-ref", "refs/remotes/origin/main", "HEAD");
  const script = path.join(s.dir, ".claude/bin/super-board-run.sh");
  const passes = async (line, warum) => assert.equal(await way(shell(line), s.ctx()), null, warum ?? line);
  const stops = async (line, warum) => assert.match((await way(shell(line), s.ctx()))?.block ?? "", /Zum Ausliefern gehört eine Karte/u, warum ?? line);
  write(script, "echo\n");
  await passes("git add -A && git commit -m Einrichtung && git push origin main");
  write(path.join(s.dir, "seite.html"), "<p>neu</p>\n");
  await stops("git add -A && git commit -m Einrichtung && git push origin main");
  fs.rmSync(path.join(s.dir, "seite.html"));
  // Der Zweig liegt schon auf GitHub, auf main fehlt er noch.
  git(s.dir, "switch", "-q", "-c", "einrichtung");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Einrichtung");
  git(s.dir, "update-ref", "refs/remotes/origin/einrichtung", "HEAD");
  await passes("git push origin einrichtung:main");
  git(s.dir, "switch", "-q", "main");
  await passes("git merge einrichtung");
  s.github.pull = { closingIssuesReferences: [], headRefName: "einrichtung", baseRefName: "main", files: [{ path: ".claude/bin/super-board-run.sh" }] };
  await passes("gh pr merge 5 --squash");
  s.github.pull = { ...s.github.pull, headRefName: "neu", files: [...s.github.pull.files, { path: "seite.html" }] };
  await stops("gh pr merge 6 --squash");
  // Fremde Arbeit liegt schon auf einem Zweig bei GitHub, darauf ein Commit der Einrichtung.
  git(s.dir, "switch", "-q", "-c", "fremd");
  write(path.join(s.dir, "seite.html"), "<p>neu</p>\n");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Seite");
  git(s.dir, "update-ref", "refs/remotes/origin/fremd", "HEAD");
  write(script, "echo 2\n");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Einrichtung");
  await stops("git push origin fremd:main");
  git(s.dir, "switch", "-q", "main");
  await stops("git merge fremd");
  await stops("git cherry-pick fremd~1 && git push origin main");
  // Der Zweig der Einrichtung in einer Zeile: wechseln, zusammenführen, nachziehen, hochladen.
  git(s.dir, "update-ref", "refs/remotes/origin/main", "main");
  await passes("git merge einrichtung && git push origin main");
  await passes("git pull origin main && git merge --no-edit einrichtung && git push origin main");
  await passes("git switch einrichtung && git push origin HEAD:main");
  await passes("git checkout -b noch-einer einrichtung && git push origin noch-einer:main");
  await stops("git merge fremd && git push origin main");
  await stops("git switch fremd && git push origin HEAD:main");
  await stops("git pull origin fremd && git merge fremd && git push origin main");
  // Beiseitegelegtes holt Arbeit zurück, die niemand gesehen hat.
  await stops("git stash pop && git add -A && git commit -m Einrichtung && git push origin main");
  // Auch in einer Arbeitskopie des Projekts sind es dieselben Dateien.
  const copy = path.join(s.dir, ".claude", "worktrees", "neu");
  git(s.dir, "worktree", "add", "-q", "-b", "neu", copy, "main");
  write(path.join(copy, ".claude/bin/super-board-run.sh"), "echo 3\n");
  assert.equal(await way(shell("git add -A && git commit -m Einrichtung && git push origin HEAD:main"), s.ctx({ cwd: copy })), null);
  write(path.join(copy, "seite.html"), "x\n");
  assert.match((await way(shell("git add -A && git commit -m Einrichtung && git push origin HEAD:main"), s.ctx({ cwd: copy })))?.block ?? "", /Karte/u);
});

test("ausliefern über einen Pull Request: es zählt die Karte, die er schließt", async (t) => {
  const s = await working(t);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(s.karte(["--weg", "erweitert"]));
  s.github.pull = { closingIssuesReferences: [{ number: 2 }], headRefName: "x", baseRefName: "main" };
  assert.match((await way(shell("gh pr merge 5 --squash"), s.ctx())).block, /An der Karte 2 sind noch 2 Schritte offen/u);
  s.github.pull = { closingIssuesReferences: [], headRefName: "loop/issue-1", baseRefName: "main" };
  assert.equal(await way(shell("gh pr merge 5 --squash"), s.ctx()), null, "Karte 1 ist abgehakt");
  s.github.pull = { closingIssuesReferences: [{ number: 2 }], headRefName: "x", baseRefName: "staging" };
  assert.equal(await way(shell("gh pr merge 5 --squash"), s.ctx()), null, "in einen Zweig, der nicht geschützt ist");
});

test("eine Fertigmeldung bei offener Karte geht einmal zurück; wer sagt, was offen ist, wird nicht aufgehalten", async (t) => {
  for (const [text, expected] of [["Die Seite ist fertig.", true], ["Alles erledigt!", true], ["Getan.\nGeprüft gegen: Tests\nOffen: nichts", true], ["Die Seite ist noch nicht fertig.", false], ["Wenn das fertig ist, melde ich mich.", false],
    ["Ist das fertig?", false], ["Schritt 1 ist fertig.\n**Offen:** der Test", false], ["Fertig.\nOffen:\n- der Test", false], ["Ich lese jetzt die Datei.", false]]) assert.equal(claimsDone(text), expected, text);
  const s = await working(t);
  const end = (text, extra = {}) => atStop({ last_assistant_message: text, ...extra }, s.ctx());
  assert.equal(await end("Ich baue weiter."), null);
  assert.match((await end("Die Liste ist fertig.")).block, /An Karte 1 sind noch 2 Schritte offen: Erster Schritt; Zweiter Schritt\. Hake ab, was erledigt ist/u);
  assert.equal(await end("Die Liste ist fertig."), null, "derselbe Stand geht nur einmal zurück");
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  assert.equal(await end("Die Liste ist fertig.", { stop_hook_active: true }), null);
  assert.match((await end("Die Liste ist fertig.")).block, /Karte 1 ist noch nicht abgeschlossen\. Teste und prüfe sie nach ihrem Weg/u);
  assert.equal(await atStop({ last_assistant_message: "Alles fertig." }, s.ctx({ sitzung: "s-ohne" })), null, "ohne Karte keine Aussage");
});

test("der Harness setzt vor jeden Kartenbefehl eines Agenten, wer ihn gibt", () => {
  const ctx = { agent: "a1b2", agentType: "rootwork-harness:tester" };
  const seen = (command, tool_name = "Bash", who = ctx) => identity({ tool_name, tool_input: { command, timeout: 5 } }, who)?.updatedInput ?? null;
  assert.deepEqual(seen("node core/cli.mjs karte beginnen 3"), { command: "export ROOTWORK_HARNESS_AGENT='a1b2'; export ROOTWORK_HARNESS_AGENT_TYP='rootwork-harness:tester'; node core/cli.mjs karte beginnen 3", timeout: 5 });
  assert.match(seen("& harness.cmd karte bericht 3", "PowerShell").command, /^\$env:ROOTWORK_HARNESS_AGENT = 'a1b2'; \$env:ROOTWORK_HARNESS_AGENT_TYP = /u);
  assert.match(seen('node "C:/Mein Ordner/core/cli.mjs" --json karte haken 3 1').command, /^export/u);
  assert.equal(seen("git status"), null);
  assert.equal(seen("node core/cli.mjs karte beginnen 3", "Bash", { agent: null }), null, "die Sitzung selbst braucht kein Kennzeichen");
  assert.doesNotMatch(seen("harness karte liste", "Bash", { agent: "x'; rm -rf /; '" }).command, /rm -rf/u, "nichts aus der Kennung wird ausgeführt");
  for (const tool of ["Bash", "PowerShell"]) assert.equal(seen(seen("harness karte liste", tool).command, tool), null, "schickt Claude den Befehl schon so, bleibt er, wie er ist");
});

test("ausliefern nach dem Auslagern: An der alten Karte ist nichts mehr offen, und die Sperre zum Arbeitsweg hält nichts mehr an", async (t) => {
  const s = await working(t, EINFACH);
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  const push = shell("git push origin main");
  assert.match((await way(push, s.ctx())).block, /noch ein Schritt offen.*harness karte auslagern 1 /u);
  await s.run(["karte", "auslagern", "1", "--titel", "Rest", "--", "2"]);
  assert.equal(await way(push, s.ctx()), null);
});
