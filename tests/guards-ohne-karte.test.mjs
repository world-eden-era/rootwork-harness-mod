// Ohne Karte wird nicht gearbeitet, auch nicht mit Löschen, Umbenennen, einem Patch oder einem Commit; was ein eigenes Skript geändert hat, zeigt sich am Ende der Antwort. Und auf den Wegen von
// super-board baut nicht die Sitzung, in der der Mensch schreibt. Alles läuft hier durch den echten Hook.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as store from "../mod/core/sessions/store.mjs";
import { setup, superBoard } from "./cards-helpers.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { hooked } from "./hook-helpers.mjs";

const NO_CARD = /^Angehalten: Diese Sitzung arbeitet an keiner Karte, und jede Arbeit steht auf einer\./u;
const NOT_ITSELF = /^Angehalten: Hier gilt „(?:Erweiterter Weg|Software-Weg)“, und dabei baut diese Sitzung nicht selbst/u;

/** Das eingetragene Projekt alpha mit ein paar Dateien und einem Ordner, den Git übergeht. */
function project(t, { weg = "einfach", projekte = { alpha: {} }, ...rest } = {}) {
  const s = setup(t, { settings: { harness: { arbeitsweg: weg }, projekte, ...rest } });
  write(path.join(s.dir, "src", "a.js"), "a\n");
  write(path.join(s.dir, "src", "b.js"), "b\n");
  write(path.join(s.dir, ".gitignore"), "node_modules/\ndist/\n*.log\n");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Dateien");
  write(path.join(s.dir, "dist", "x.js"), "x\n");
  write(path.join(s.dir, "node_modules", "p", "i.js"), "x\n");
  return { ...s, ...hooked(s) };
}
async function begun(s, extra = []) {
  await s.run(s.karte(extra));
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
}

test("löschen, umbenennen und Patches ändern Dateien wie jedes Schreiben", async (t) => {
  const s = project(t);
  write(path.join(s.dir, "x.patch"), "");
  const bash = [
    "rm src/a.js", "rm -rf src", "rm -f src/*.js", "cd src && rm a.js b.js", `rm "${path.join(s.dir, "src", "a.js").replaceAll("\\", "/")}"`, "unlink src/a.js", "rmdir src", "mv src/a.js ../../../a.js", "git rm src/a.js", "git rm -r --force src",
    "git mv src/a.js src/c.js", "git apply x.patch", "git apply --index x.patch", "patch -p1 < x.patch", "patch -p1 -i x.patch", "git checkout -- src/a.js", "git checkout HEAD -- src/a.js", "git checkout .", "git checkout src/a.js", "git restore src/a.js", "git restore -s HEAD src/a.js",
    "rm dist/x.js src/a.js", `git -C "${s.dir.replaceAll("\\", "/")}" rm src/a.js`,
  ];
  for (const command of bash) assert.match(await s.bash(command) ?? "", NO_CARD, command);
  const power = ["Remove-Item src/a.js", "Remove-Item -Path src -Recurse -Force", "del src\\a.js", "ri -LiteralPath src/a.js -ErrorAction SilentlyContinue", "Rename-Item src/a.js b2.js", "ren src/a.js b2.js", "Move-Item -Path src/a.js -Destination C:/anderswo/a.js"];
  for (const command of power) assert.match(await s.power(command) ?? "", NO_CARD, command);
  assert.match(await s.ask("mcp__Desktop_Commander__move_file", { source: path.join(s.dir, "src", "a.js"), destination: path.join(s.base, "a.js") }) ?? "", NO_CARD);
});

test("frei bleibt, was Git übergeht, was außerhalb liegt, was nur nachsieht und das Aufräumen in Git", async (t) => {
  const s = project(t);
  for (const command of [
    "rm -rf node_modules", "rm -rf dist", "rm dist/x.js", "rm *.log", "cp src/a.js dist/a.js", "npm install", "npm ci", "npm test", "rm -f .claude/super-board/inflight/*", "rm -f .git/index.lock", "rm -rf \"$TMPDIR/probe\"", `rm ${s.base.replaceAll("\\", "/")}/a.txt`,
    "git rm --cached src/a.js", "git rm -n src/a.js", "git apply --check x.patch", "git apply --stat x.patch", "patch --dry-run -p1 -i x.patch", "git restore --staged src/a.js", "git checkout main", "git checkout -b neu", "git switch main", "git stash", "git status", "git log -- src/a.js",
    "echo 'rm src/a.js'", "gh issue list",
  ]) assert.equal(await s.bash(command), null, command);
  for (const command of ["Remove-Item -Recurse -Force node_modules", "Remove-Item \"$env:TEMP/x\" -ErrorAction SilentlyContinue", "Remove-Item C:/anderswo/a.js -ErrorAction SilentlyContinue"]) assert.equal(await s.power(command), null, command);
  assert.equal(await s.write(path.join(s.dir, "dist", "y.js")), null);
  await begun(s);
  for (const command of ["rm src/a.js", "git mv src/a.js src/c.js", "git apply x.patch", "git commit -am x"]) assert.equal(await s.bash(command), null, `mit Karte: ${command}`);
});

test("ein Commit ohne Karte wird in einem eingetragenen Projekt angehalten; Berichte und Zustände von super-board nicht", async (t) => {
  const s = project(t);
  assert.equal(await s.bash("git commit -m x"), null, "es gibt nichts festzuhalten");
  write(path.join(s.dir, "src", "a.js"), "aus einem Skript\n");
  write(path.join(s.dir, "docs", "super-board", "runs", "heute.md"), "| #1 |\n");
  for (const command of ["git commit -am x", "git add -A && git commit -m x", "git add src/a.js && git commit -m x", "git commit -m x -- src/a.js", "git add .; git commit -m x", `git -C "${s.dir.replaceAll("\\", "/")}" commit -a -m x`]) {
    assert.match(await s.bash(command) ?? "", NO_CARD, command);
  }
  for (const command of ["git commit -m x", "git add docs/super-board/runs/heute.md && git commit -m x", "git commit -m 'Lauf -a' -- docs/super-board/runs/heute.md", "git commit --dry-run -am x"]) assert.equal(await s.bash(command), null, command);
  git(s.dir, "add", "src/a.js");
  assert.match(await s.bash("git commit -m x") ?? "", NO_CARD, "schon vorgemerkt");
  // Nach dem Abschluss gehört der Commit noch zur Karte.
  await store.update(s.harness, "s-1", (record) => { record.fertig = [{ projekt: "alpha", repo: "acme/alpha", nummer: 1, zeit: Date.now() }]; });
  assert.equal(await s.bash("git commit -m x"), null);
  const other = project(t, { projekte: {} });
  write(path.join(other.dir, "src", "a.js"), "neu\n");
  assert.equal(await other.bash("git commit -am x"), null, "ein Projekt, das nicht eingetragen ist");
});

test("wo keine Karte möglich ist, halten auch Löschen und Commit nicht an", async (t) => {
  const s = project(t);
  s.github.offline = true;
  assert.match((await s.tool("Bash", { command: "rm src/a.js" })).additionalContext, /prüft gerade nicht, weil sich die Karten nicht lesen lassen/u);
  assert.equal(await s.bash("git add -A && git commit -m x"), null);
  const quiet = project(t, { sperren: { arbeitsweg: "aus" } });
  assert.equal(await quiet.bash("rm src/a.js"), null);
});

test("was ein eigenes Skript ändert, sagt der Harness am Ende der Antwort einmal", async (t) => {
  const s = project(t);
  write(path.join(s.dir, "src", "b.js"), "schon vorher geändert\n");
  await s.prompt();
  assert.equal(await s.bash("python umbau.py"), null);
  write(path.join(s.dir, "src", "a.js"), "vom Skript\n");
  write(path.join(s.dir, "neu.txt"), "vom Skript\n");
  write(path.join(s.dir, "dist", "z.js"), "gebaut\n");
  const { systemMessage } = await s.stop();
  assert.match(systemMessage, /Während dieser Antwort haben sich im Projekt alpha Dateien geändert, ohne dass eine Karte davon weiß: src\/a\.js, neu\.txt\. /u);
  assert.match(systemMessage, /harness karte beginnen <Nummer>/u);
  assert.match(store.read(s.harness, "s-1").kartenSatz, /ohne dass eine Karte davon weiß/u, "im Fenster bleibt es stehen, bis die Sitzung an einer Karte arbeitet");
  assert.doesNotMatch((await s.stop())?.systemMessage ?? "", /ohne dass eine Karte/u);
  await s.bash("node nochmal.mjs");
  assert.doesNotMatch((await s.stop())?.systemMessage ?? "", /ohne dass eine Karte/u, "in dieser Antwort kam nichts dazu");
  for (const [i, command] of ["[IO.File]::WriteAllText('src/a.js', 'x')", "node -e \"require('fs').writeFileSync('src/a.js','x')\"", "npm install lodash"].entries()) {
    assert.equal(await s.power(command), null, command);
    write(path.join(s.dir, "src", "a.js"), `noch einmal ${i}\n`);
    assert.match((await s.stop())?.systemMessage ?? "", /ohne dass eine Karte davon weiß: src\/a\.js\./u, command);
  }
});

test("auch aus dem Ordner des Harness fällt es auf, wenn ein Skript in ein Projekt schreibt; was super-board und der Harness dort selbst einrichten, nicht", async (t) => {
  const s = project(t);
  const away = { cwd: s.harness };
  const told = async () => (await s.stop("Hier.", away))?.systemMessage ?? "";
  await s.bash("python -c \"open('user-projects/alpha/umgangen.txt','w').write('x')\"", away);
  write(path.join(s.dir, "umgangen.txt"), "x");
  assert.match(await told(), /im Projekt alpha Dateien geändert, ohne dass eine Karte davon weiß: umgangen\.txt\./u);
  await s.bash("harness software einrichten --projekt alpha; cd user-projects/alpha && .claude/bin/super-board-skills-ready.py", away);
  for (const file of [".claude/bin/super-board-card.sh", ".claude/bin/__pycache__/x.pyc", ".claude/settings.json", "tools/__pycache__/y.pyc", "AGENTS.md", "docs/super-board/pre-flight.md"]) write(path.join(s.dir, ...file.split("/")), "eingerichtet\n");
  fs.appendFileSync(path.join(s.dir, ".gitignore"), ".claude/super-board/inflight/\n");
  assert.doesNotMatch(await told(), /ohne dass eine Karte/u);
});

test("niemandem wird etwas angelastet, was er nicht war: ältere Änderungen, eine andere Sitzung, der Mensch zwischen zwei Antworten, eine Karte, Aufräumen in Git", async (t) => {
  const told = async (s, who) => /ohne dass eine Karte/u.test((await s.stop("Fertig gelesen.", who))?.systemMessage ?? "");
  const change = (s, text) => write(path.join(s.dir, "src", "a.js"), text);
  const s = project(t);
  change(s, "alt\n");
  await s.prompt();
  await s.bash("node lesen.mjs");
  assert.equal(await told(s), false, "schon vorher geändert");
  await s.bash("node lesen.mjs");
  await s.prompt();
  change(s, "vom Menschen, nach einem Abbruch\n");
  await s.bash("node lesen.mjs");
  assert.equal(await told(s), false, "die Antwort davor wurde abgebrochen");
  await s.bash("git add -A");
  git(s.dir, "add", "-A");
  assert.equal(await told(s), false, "vormerken ändert keine Datei");
  await s.bash("git stash");
  git(s.dir, "stash", "-q");
  assert.equal(await told(s), false, "weglegen auch nicht");

  await s.bash("node lesen.mjs");
  git(s.dir, "worktree", "add", "-q", path.join(s.dir, ".claude", "worktrees", "neu"));
  assert.equal(await told(s), false, "eine neue Arbeitskopie ist keine Datei des Projekts");
  const copy = { cwd: path.join(s.dir, ".claude", "worktrees", "neu") };
  await s.bash("node bauen.mjs", copy);
  write(path.join(copy.cwd, "src", "a.js"), "in der Arbeitskopie\n");
  assert.equal(await told(s, copy), true, "was in ihr geändert wird, schon");

  await s.bash("node lesen.mjs");
  await store.update(s.harness, "s-2", (record) => { record.projekt = "alpha"; });
  change(s, "von der anderen Sitzung\n");
  assert.equal(await told(s), false, "eine andere Sitzung arbeitet im selben Projekt");

  const own = project(t);
  await own.bash("node bauen.mjs");
  await begun(own);
  change(own, "an der Karte\n");
  assert.equal(await told(own), false, "die Karte weiß davon");
  const plain = project(t);
  makeRepo(path.join(plain.harness, "user-projects", "beta"));
  await plain.bash("node bauen.mjs");
  fs.writeFileSync(path.join(plain.harness, "user-projects", "beta", "x.txt"), "x");
  assert.equal(await told(plain), false, "ein anderes Projekt, nicht eingetragen");
});

test("der Vergleich verzögert keine Antwort: ohne Befehl fragt er Git gar nicht, sonst einmal davor und einmal danach", async (t) => {
  const s = project(t);
  await s.prompt();
  assert.equal(store.read(s.harness, "s-1").vorher, undefined);
  await s.bash("node a.mjs");
  const first = store.read(s.harness, "s-1").vorher;
  assert.deepEqual(Object.values(first).map(({ projekt }) => projekt), ["alpha"]);
  await s.bash("node b.mjs");
  assert.deepEqual(store.read(s.harness, "s-1").vorher, first, "je Antwort nur einmal");
});

test("auf den Wegen von super-board baut nicht die Sitzung, in der der Mensch schreibt, sondern ein Bauer", async (t) => {
  for (const weg of ["erweitert", "software"]) {
    const s = project(t, { weg });
    if (weg === "software") superBoard(s.dir);
    await begun(s);
    const reason = await s.write(path.join(s.dir, "src", "a.js"));
    assert.match(reason ?? "", NOT_ITSELF, weg);
    assert.match(reason, /„\/super-board run“.*gib Karte 1 einem Bauer.*„Direkter Weg“.*„harness sitzung art direkt --projekt alpha“/u);
    for (const command of ["echo x > src/a.js", "rm src/a.js"]) assert.match(await s.bash(command) ?? "", NOT_ITSELF, command);
    // Was super-board in der Hauptsitzung selbst schreibt.
    for (const file of [["docs", "super-board", "runs", "2026-12-24-alpha.md"], ["docs", "super-board", "pre-flight.md"], [".claude", "super-board", "configs", "alpha.json"], ["docs", "agents", "issue-tracker.md"], ["docs", "adr", "0001-x.md"], ["GLOSSARY.md"], ["AGENTS.md"], ["dist", "x.js"]]) {
      assert.equal(await s.write(path.join(s.dir, ...file)), null, file.join("/"));
    }
    assert.equal(await s.bash("git commit -am x"), null, "festhalten ist kein Bauen");
    assert.equal(await s.write(path.join(s.dir, "src", "a.js"), { agent: "a-1", typ: "rootwork-harness:bauer" }), null, "ein Bauer dieser Sitzung");
    assert.equal(await s.write(path.join(s.dir, "src", "a.js"), { agent: "a-2", typ: "general-purpose" }), null, "ein Agent aus /implement-spec");
  }
});

test("frei ist, wer als Bauer gestartet wurde, wessen Karte einen anderen Weg trägt und wen der Mensch umgestellt hat", async (t) => {
  const file = (s) => path.join(s.dir, "src", "a.js");
  const bauer = project(t, { weg: "erweitert" });
  await bauer.run(bauer.karte(), { sitzung: "s-planung" });
  await bauer.frei();
  await bauer.say("Bau Karte 1.\n\nAgententyp: Bauer");
  await bauer.run(["karte", "beginnen", "1"]);
  assert.equal(await bauer.write(file(bauer)), null, "als Bauer gestartet");

  const claimed = project(t, { weg: "erweitert" });
  await claimed.run(claimed.karte());
  await claimed.frei();
  await claimed.run(["karte", "beginnen", "1", "--typ", "bauer"]);
  assert.match(await claimed.write(file(claimed)) ?? "", NOT_ITSELF, "sich selbst Bauer zu nennen reicht nicht");

  const label = project(t, { weg: "erweitert" });
  await begun(label);
  assert.match(await label.write(file(label)) ?? "", NOT_ITSELF);
  await label.say("Karte 1 machen wir auf dem einfachen Weg.");
  assert.equal((await label.run(["karte", "weg", "1", "einfach"])).ok, true);
  assert.equal(await label.write(file(label)), null, "das Etikett gilt sofort");

  const direct = project(t, { weg: "erweitert" });
  await begun(direct);
  assert.match(await direct.write(file(direct)) ?? "", NOT_ITSELF);
  await direct.say("Direkt");
  assert.equal((await direct.run(["sitzung", "art", "direkt", "--projekt", "alpha"])).ok, true);
  assert.equal(await direct.write(file(direct)), null, "auf „Direkt“ gestellt");

  const worker = project(t, { weg: "erweitert" });
  git(worker.dir, "switch", "-q", "-c", "issue-1-sortieren");
  await worker.run(worker.karte());
  await store.update(worker.harness, "s-1", (record) => { record.bedient = false; });
  assert.equal(await worker.write(file(worker)), null, "ein eigener Lauf von super-board ohne Menschen davor");

  const simple = project(t, { weg: "einfach" });
  await begun(simple);
  assert.equal(await simple.write(file(simple)), null, "auf dem einfachen Weg baut sie selbst");
});

test("ist die Karte nicht zu lesen, geht die Arbeit weiter, ohne bei jedem Schritt neu zu fragen; auf der Stufe „hinweis“ steht der Satz einmal da", async (t) => {
  const s = project(t, { weg: "erweitert" });
  await begun(s);
  const file = path.join(s.dir, "src", "a.js");
  assert.match(await s.write(file) ?? "", NOT_ITSELF);
  const { gh } = s.github;
  let asked = 0;
  s.github.gh = async (...given) => { asked += 1; return gh(...given); };
  s.github.offline = true;
  assert.equal(await s.write(file), null);
  assert.ok(asked > 0);
  asked = 0;
  assert.equal(await s.write(file), null);
  assert.equal(asked, 0);

  const mild = project(t, { weg: "erweitert", sperren: { arbeitsweg: "hinweis" } });
  await begun(mild);
  const call = { file_path: path.join(mild.dir, "src", "a.js"), content: "x" };
  assert.match((await mild.tool("Write", call)).additionalContext, /^Hinweis: Hier gilt „Erweiterter Weg“/u);
  assert.equal(await mild.tool("Write", call), null);
});

test("ohne Karte sagt die Sperre auf den Wegen von super-board gleich, wer baut", async (t) => {
  const s = project(t, { weg: "erweitert" });
  const reason = await s.write(path.join(s.dir, "src", "a.js"));
  assert.match(reason, NO_CARD);
  assert.match(reason, /Gebaut wird sie danach von einem Bauer, nicht von dieser Sitzung/u);
  for (const file of ["docs/super-board/runs/heute.md", ".scratch/x/spec.md"]) assert.equal(await s.write(path.join(s.dir, ...file.split("/"))), null, file);
});

/** Der alte Harness im Ordner des Harness: diese Hooks laufen noch. */
function oldHooks(s, ...names) {
  for (const name of names) write(path.join(s.harness, ".claude", `${name}.js`), "");
  write(path.join(s.harness, ".claude", "settings.json"), { hooks: { PreToolUse: [{ hooks: names.map((name) => ({ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/${name}.js"` })) }] } });
}

test("ein alter Hook schaltet nur die Sperre ab, die dasselbe tut", async (t) => {
  const s = project(t);
  const file = path.join(s.dir, "src", "a.js");
  const inHarness = hooked(s, { env: { CLAUDE_PROJECT_DIR: s.harness } });
  oldHooks(s, "github-delete-guard", "prompt-form");
  assert.match(await inHarness.write(file) ?? "", NO_CARD, "der alte Löschschutz prüft keine Karten");
  oldHooks(s, "github-delete-guard", "arbeitsweg-sperre");
  assert.equal(await inHarness.write(file), null, "die alte Arbeitsweg-Sperre läuft hier noch");
  assert.equal(await inHarness.bash("python umbau.py"), null);
  write(file, "vom Skript\n");
  assert.equal(await inHarness.stop(), null, "und am Ende meldet sich nur eine");
  // Die alten Hooks stehen in den Einstellungen des Harness-Ordners; in einer Sitzung, die im Projekt begonnen hat, laufen sie nicht.
  const inProject = hooked(s, { env: { CLAUDE_PROJECT_DIR: s.dir } });
  assert.match(await inProject.write(file) ?? "", NO_CARD);
});

test("Die Prüfung des Arbeitsspeichers läuft weiter, auch wenn der alte Harness noch mitsteuert: Der alte hat keine", async (t) => {
  const s = project(t, { untergrenzeGb: 64 });
  const heavy = "ollama run riesig";
  const before = await s.tool("Bash", { command: heavy });
  oldHooks(s, "arbeitsweg-sperre");
  const after = await hooked(s, { env: { CLAUDE_PROJECT_DIR: s.harness } }).tool("Bash", { command: heavy });
  assert.ok(before, "die Probe löst die Prüfung aus");
  // Der freie Speicher schwankt zwischen zwei Messungen.
  const [a, b] = [before, after].map((answer) => JSON.stringify(answer).replace(/[\d,.]+ GB/gu, "… GB"));
  assert.equal(b, a);
});
