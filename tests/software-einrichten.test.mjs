// super-board in einem ausgedachten Projekt: einrichten mit und ohne Board, mit und ohne Code, zweiter Lauf, entfernen.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { bashProgram } from "../mod/core/software/super-board.mjs";
import { git, read, write } from "./helpers.mjs";
import { files, FIXTURES, getSh, LONG_FILE, setupSoftware as setUp, text } from "./software-helpers.mjs";

const CONFIG = ".claude/super-board/configs/demo.json";
const LOCAL = ".claude/super-board/configs/rootwork-lokal.json";

test("Einrichten setzt Korrekturen, Zusatz-Skills, Lesebefehl und ponytail; ein zweiter Lauf ändert nichts", async (t) => {
  const { dir, run, loads } = setUp(t, { settings: { board: { agentenkonto: "my-agent" }, harness: { agenten: { bauer: { modell: "claude-opus" } }, zweigeHochladen: false } } });

  const first = await run("einrichten");
  assert.match(first.satz, /^super-board 3\.3\.0 ist im Projekt demo eingerichtet\./u);
  assert.doesNotMatch(first.satz, /Nicht korrigiert|onboard/u);
  assert.match(first.satz, /noch kein Board.*„Board einrichten“/u);
  assert.match(first.satz, /Ohne dein Ja zu „Zweige hochladen“ beginnt \/super-board run keine Karte auf dem Software-Weg, auch keine einzelne\. Bis fünf Karten baut \/implement-spec/u);
  assert.doesNotMatch(first.satz, /sechs Karten/u);
  assert.match(first.satz, /Prüfläufe auf GitHub \(check\.yml\)/u);
  assert.match(first.satz, /Prüfbefehle des Projekts: npm run test\./u);
  assert.doesNotMatch(first.satz, /nur ein Rechner/u);

  // Die Modelle setzt der Harness beim Start des Ablaufs ein (core/models/workflow.mjs); in der Datei von super-board stehen nur die technischen Korrekturen.
  const wave = text(dir, ".claude/workflows/super-board-wave.js");
  assert.match(wave, /mark the PR ready: gh pr ready/u);
  const models = (source) => source.split("\n").filter((line) => /model|effort|opus|sonnet|haiku/iu.test(line));
  assert.deepEqual(models(wave), models(fs.readFileSync(path.join(FIXTURES, "super-board-wave.js"), "utf8")));
  assert.match(text(dir, ".claude/bin/super-board-card.sh"), /assignees\(first:10\)/u);
  assert.match(text(dir, ".claude/bin/super-board-run.sh"), /claim lost on/u);
  assert.match(text(dir, ".claude/bin/super-board-preflight.sh"), /--slurpfile targets_f/u);
  assert.match(text(dir, ".claude/bin/super-board-approval.py"), /def is_agent_account/u);
  assert.match(text(dir, ".claude/hooks/guard-worktree-path.py"), /os\.path\.normpath\(top\)/u);
  assert.ok(fs.existsSync(path.join(dir, ".claude/bin/rootwork-shortcuts.mjs")));
  const settings = read(path.join(dir, ".claude", "settings.json"));
  assert.equal(settings.enabledPlugins["ponytail@ponytail"], true);
  assert.equal(settings.env.PONYTAIL_DEFAULT_MODE, "full");
  assert.equal(settings.env.PYTHONUTF8, "1");
  assert.deepEqual(read(path.join(dir, ".claude/super-board/agentenkonten.json")).konten, ["my-agent"]);

  // Die Zusatz-Skills in festen Fassungen, mit ihren Lizenzen; was nicht dazugehört, bleibt weg.
  for (const name of ["implement", "tdd", "code-review", "grilling", "verification-before-completion", "testing-strategy"]) assert.ok(fs.existsSync(path.join(dir, `.claude/skills/${name}/SKILL.md`)), name);
  assert.equal(text(dir, LONG_FILE), "tief\n");
  assert.ok(!fs.existsSync(path.join(dir, ".claude/skills/anderes")));
  assert.equal(text(dir, ".claude/super-board/lizenzen/acme-zwei.txt"), "MIT zwei\n");

  const before = files(dir);
  const second = await run("einrichten");
  assert.match(second.satz, /es hat sich nichts geändert/u);
  assert.deepEqual(files(dir), before);
  assert.equal(loads.length, 3);

  const status = await run("stand");
  assert.doesNotMatch(status.satz, /Nicht gesetzt|Zusatz-Skills/u);

  // Solange die neuen Dateien nicht eingecheckt sind, hält super-board jeden Lauf an; das steht nicht nur einmal nach dem Einrichten da.
  assert.match(status.satz, /\d+ Dateien der Einrichtung sind noch nicht eingecheckt; so lange beginnt super-board keinen Lauf\./u);
  assert.ok(status.daten.ungesichert > 10, String(status.daten.ungesichert));
  fs.writeFileSync(path.join(dir, "eigenes.txt"), "Arbeit des Projekts\n");
  git(dir, "add", "-A", ":!eigenes.txt");
  git(dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "super-board", "--no-verify");
  assert.equal((await run("stand")).daten.ungesichert, 0, "Arbeit des Projekts zählt nicht mit");
});

test("Mit einem Board schreibt der Harness die Board-Datei selbst: Jede Zusammenführung wartet auf den Menschen", async (t) => {
  const { dir, run, github } = setUp(t, { settings: { board: { agentenkonto: "my-agent", gleichzeitig: 2 } }, github: { board: true } });
  github.labels.add("bug");
  const original = files(dir);
  const first = await run("einrichten");
  assert.doesNotMatch(first.satz, /noch kein Board|onboard/u);
  assert.match(first.satz, /Board „Board 1“ \(1\)/u);
  assert.match(first.satz, /einchecken/u);

  const config = read(path.join(dir, CONFIG));
  assert.deepEqual(config.project, { owner: "acme", title: "Board 1", number: 1 });
  assert.equal(config.worker_backend, "workflow");
  assert.equal(config.host, "claude");
  assert.equal(config.repo.remote, "https://github.com/acme/demo");
  assert.equal(config.base_branch, "main");
  assert.deepEqual(config.columns, ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"]);
  assert.equal(config.human_approves_merge, false);
  assert.equal(config.merge_policy.default, "human");
  assert.equal(config.merge_policy.allow_auto_on_production, false);
  assert.deepEqual(config.migrations.allowed_envs, []);
  assert.deepEqual(config.verify_commands, ["npm run test"]);
  assert.equal(config.notifications.bot_identity, "my-agent");
  assert.equal(config.paths.project_md, null);
  assert.ok(!("variant" in config));
  assert.ok(!("max_workers" in config));
  // Wie viele Karten zugleich laufen, gilt je Rechner und steht in der Kopie, die nicht versioniert wird.
  assert.equal(text(dir, ".claude/super-board/active"), "rootwork-lokal");
  assert.equal(read(path.join(dir, LOCAL)).max_workers, 2);
  assert.match(text(dir, ".gitignore"), /^\.claude\/super-board\/inflight\/$/mu);
  assert.match(text(dir, ".gitignore"), /^\.claude\/super-board\/active$/mu);
  // Den Halt nach einem Lesefehler legt super-board hier ab; der nächste Lauf verlangt einen sauberen Ordner.
  const halt = path.join(dir, ".claude/super-board/github-halt.json");
  write(halt, { version: 1 });
  const status = git(dir, "status", "--porcelain", "--untracked-files=all");
  fs.rmSync(halt);
  assert.match(status, /configs\/demo\.json/u);
  assert.doesNotMatch(status, /rootwork-lokal|super-board\/active|agentenkonten|github-halt/u);

  // Nur fehlende Etiketten kommen dazu, vorhandene behalten Farbe und Text.
  const made = github.calls.filter((call) => call.startsWith("label create"));
  assert.deepEqual(made.map((call) => call.split(" ")[2]).sort(), ["bug", "feature", "qa"]);
  assert.ok(made.every((call) => !call.includes("--force")));

  // Danach legen /to-spec und /to-tickets ihre Karten mit dem Befehl des Harness an, im Format von super-board.
  const tracker = text(dir, "docs/agents/issue-tracker.md");
  assert.match(tracker, /harness karte anlegen/u);
  assert.match(tracker, /--unter/u);
  assert.match(tracker, /## Ticket format\n\nTitel, Kontext, Kriterien\./u);
  assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md")));

  const before = files(dir);
  assert.match((await run("einrichten")).satz, /es hat sich nichts geändert/u);
  assert.deepEqual(files(dir), before);

  await run("entfernen");
  assert.deepEqual(files(dir), original);
  assert.ok(!fs.existsSync(path.join(dir, "docs")));
});

test("Ohne Code: dieselbe Einrichtung, geprüft wird auf liegen gebliebene Konfliktzeichen", async (t) => {
  const { dir, run } = setUp(t, { code: false, github: { board: true } });
  const first = await run("einrichten");
  assert.match(first.satz, /nennt noch keine Prüfbefehle/u);
  const [command, ...more] = read(path.join(dir, CONFIG)).verify_commands;
  assert.equal(more.length, 0);
  const check = () => spawnSync(bashProgram(process.env), ["-c", command], { cwd: dir }).status;
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "super-board");
  assert.equal(check(), 0);
  write(path.join(dir, "README.md"), "<<<<<<< HEAD\neins\n=======\nzwei\n>>>>>>> anderer\n");
  assert.notEqual(check(), 0);
});

test("Fehlt Repo, Board oder Spalte, sagt das Einrichten genau das und schreibt keine Board-Datei", async (t) => {
  const without = setUp(t, { remote: false });
  assert.match((await without.run("einrichten")).satz, /noch kein Repo auf GitHub/u);
  const columns = setUp(t, { github: { board: true, columns: ["Todo", "Ready", "Done"] } });
  assert.match((await columns.run("einrichten")).satz, /fehlen die Spalten Backlog, Building, QA, Review, Blocked/u);
  const several = setUp(t, { github: { board: true } });
  several.github.boards.push({ ...structuredClone(several.github.boards[0]), id: "PVT_2", number: 2, title: "Zweites" });
  assert.match((await several.run("einrichten")).satz, /mehrere Boards: 1 \(„Board 1“\), 2 \(„Zweites“\)/u);
  const offline = setUp(t, { github: { board: true } });
  offline.github.offline = true;
  assert.match((await offline.run("einrichten")).satz, /nicht erreichbar/u);
  for (const { dir } of [without, columns, several, offline]) assert.ok(!fs.existsSync(path.join(dir, ".claude/super-board/configs")));
});

test("Eine Board-Datei aus /super-board onboard bleibt; dieser Rechner bekommt sein Agentenkonto und seine Zahl in der Kopie", async (t) => {
  const { dir, run, h } = setUp(t, { settings: { board: { agentenkonto: "my-agent" } } });
  const original = files(dir);
  await run("einrichten");
  const config = write(path.join(dir, CONFIG), { verify_commands: ["make test"], notifications: { channel: "session", bot_identity: "other-agent" } });
  write(path.join(dir, ".claude/super-board/active"), "demo");
  const onboarded = fs.readFileSync(config, "utf8");

  const again = await run("einrichten");
  assert.match(again.satz, /nachgezogen/u);
  assert.match(again.satz, /Prüfbefehle des Projekts: make test\./u);
  assert.equal(text(dir, ".claude/super-board/active"), "rootwork-lokal");
  const local = () => read(path.join(dir, LOCAL));
  assert.equal(local().notifications.bot_identity, "my-agent");
  assert.equal(local().max_workers, 3);
  assert.equal(read(config).notifications.bot_identity, "other-agent");
  assert.deepEqual(read(config).collect.sources, ["ponytail-debt"]);

  // super-board senkt die Zahl nach einer Grenze von GitHub selbst; hoch stellt sie nur der Mensch.
  write(path.join(dir, LOCAL), { ...local(), max_workers: 1 });
  await run("einrichten");
  assert.equal(local().max_workers, 1);
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "board.gleichzeitig", "--wert", "4"]).ok, true);
  await run("einrichten");
  assert.equal(local().max_workers, 4);

  await run("entfernen");
  assert.deepEqual(files(dir), { ...original, [CONFIG]: onboarded, ".claude/super-board/active": "demo" });
  assert.doesNotMatch(fs.readFileSync(path.join(dir, ".git/info/exclude"), "utf8"), /rootwork-lokal|agentenkonten|github-halt/u);
  assert.match((await run("entfernen")).satz, /nichts angelegt/u);
});

test("Was Python neben den Skripten von super-board ablegt, ist keine ungesicherte Arbeit; ein früher eingerichtetes Projekt bekommt das beim Nachziehen, und Entfernen räumt es weg", async (t) => {
  const { dir, run } = setUp(t);
  const status = () => git(dir, "status", "--porcelain", "--untracked-files=all");
  const exclude = path.join(dir, ".git/info/exclude");
  const LINE = "/.claude/bin/__pycache__/";
  const before = status(); const ignore = fs.existsSync(path.join(dir, ".gitignore")) && text(dir, ".gitignore");
  await run("einrichten");
  write(path.join(dir, ".claude/bin/__pycache__/super-board-github-read.cpython-312.pyc"), "kompiliert");
  assert.doesNotMatch(status(), /__pycache__/u);
  assert.doesNotMatch(ignore === false ? "" : text(dir, ".gitignore"), /__pycache__/u, "Die geteilte .gitignore bleibt, wie sie ist");

  // So steht ein Projekt da, das eine frühere Fassung eingerichtet hat.
  fs.writeFileSync(exclude, fs.readFileSync(exclude, "utf8").replace(`${LINE}\n`, ""));
  assert.match(status(), /__pycache__/u);
  assert.match((await run("einrichten")).satz, /es hat sich nichts geändert/u);
  assert.doesNotMatch(status(), /__pycache__/u);

  assert.doesNotMatch((await run("entfernen")).satz, /behalten/u);
  assert.equal(status(), before);
  assert.equal(fs.readFileSync(exclude, "utf8").includes(LINE), false);
});

test("Eine seit dem Einrichten geänderte Datei bleibt beim Entfernen stehen; ein eigener Zusatz-Skill wird nie ersetzt", async (t) => {
  const { dir, run } = setUp(t);
  write(path.join(dir, ".claude/skills/tdd/SKILL.md"), "eigener\n");
  const first = await run("einrichten");
  assert.match(first.satz, /nur ein Rechner je Board/u);
  assert.equal(text(dir, ".claude/skills/tdd/SKILL.md"), "eigener\n");
  write(path.join(dir, ".claude/bin/rootwork-shortcuts.mjs"), "// angepasst\n");
  const removed = await run("entfernen");
  assert.deepEqual(removed.daten.behalten, [".claude/bin/rootwork-shortcuts.mjs"]);
  assert.ok(!fs.existsSync(path.join(dir, ".claude/workflows")));
  assert.equal(text(dir, ".claude/skills/tdd/SKILL.md"), "eigener\n");
  assert.deepEqual(read(path.join(dir, ".claude/settings.json")), { permissions: { allow: ["Glob"] } });
});

test("Ist das Agentenkonto das eigene Konto, wird nichts eingerichtet", async (t) => {
  const { dir, run, loads } = setUp(t, { settings: { board: { agentenkonto: "Person" } } });
  const before = files(dir);
  await assert.rejects(run("einrichten"), { code: "AGENTENKONTO_GLEICH" });
  assert.deepEqual(files(dir), before);
  assert.equal(loads.length, 0);
});

test("Eine vorhandene Einrichtung wird nicht überschrieben, nur was ihr fehlt, kommt dazu; ein eigener Skill gleichen Namens bleibt", async (t) => {
  const { dir, run } = setUp(t);
  write(path.join(dir, ".claude/skills/visual/SKILL.md"), "eigener\n");
  await assert.rejects(run("einrichten"), { code: "SKILL_VORHANDEN" });
  fs.rmSync(path.join(dir, ".claude/skills"), { recursive: true });

  write(path.join(dir, ".claude/skills/super-board/VERSION"), "3.1.2\n");
  fs.copyFileSync(path.join(FIXTURES, "guard-worktree-path.py"), write(path.join(dir, ".claude/hooks/guard-worktree-path.py"), ""));
  const before = files(dir);
  const inGit = () => git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").sort();
  const gitBefore = inGit();
  const status = await run("stand");
  assert.match(status.satz, /Nicht gesetzt sind:/u);
  assert.match(status.satz, /Zusatz-Skills fehlen: .*testing-strategy/u);
  const result = await run("einrichten");
  assert.match(result.satz, /schon eingerichtet \(Fassung 3\.1\.2\)/u);
  assert.match(result.satz, /Nachgeholt sind die Zusatz-Skills .*testing-strategy.*, nur auf diesem Rechner/u);
  assert.deepEqual(inGit(), gitBefore, "in der Versionsgeschichte des Projekts taucht nichts Neues auf");
  const after = files(dir);
  for (const [name, content] of Object.entries(before)) assert.equal(after[name], content, name);
  assert.deepEqual(Object.keys(after).filter((name) => !(name in before) && !/^\.claude\/(?:skills|super-board\/lizenzen)\//u.test(name)), []);
  await run("entfernen");
  assert.deepEqual(files(dir), before);
});

test("Bricht get.sh ab oder stimmt eine Prüfsumme nicht, bleibt das Projekt, wie es war", async (t) => {
  const broken = setUp(t, { script: getSh("exit 3") });
  const before = files(broken.dir);
  await assert.rejects(broken.run("einrichten"), { code: "GET_SH" });
  assert.deepEqual(files(broken.dir), before);
  assert.ok(!fs.existsSync(path.join(broken.dir, ".claude/bin")));

  const wrong = setUp(t, { sha: "0".repeat(64) });
  await assert.rejects(wrong.run("einrichten"), { code: "PRUEFSUMME" });
  assert.ok(!fs.existsSync(path.join(wrong.dir, ".claude/bin")));
});

test("Der Harness-Ordner selbst wird nie eingerichtet", async (t) => {
  const { run } = setUp(t);
  await assert.rejects(run("einrichten", {}), { code: "PROJEKT_FEHLT" });
});
