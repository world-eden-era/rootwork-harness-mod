// Git-Stand der eigenen Sitzung, Erinnerung an ungesicherte Arbeit und Fremdmaterial im Benutzerordner.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { defaults } from "../mod/core/lib/defaults.mjs";
import { foreignMaterial, memoryNotes } from "../mod/core/repo/foreign.mjs";
import { handle as sessionStart } from "../mod/core/repo/session-start.mjs";
import { age } from "../mod/core/repo/stop.mjs";
import { parseStatus, repoState } from "../mod/core/repo/state.mjs";
import { git, makeHarness, makeRepo, tempDir, write } from "./helpers.mjs";

const project = (h) => makeRepo(path.join(h.harness, "user-projects", "app"));
const files = (dir, count) => { for (let i = 1; i <= count; i += 1) write(path.join(dir, `datei-${String(i).padStart(2, "0")}.txt`), "x\n"); };

test("git status: Zweig, geänderte, umbenannte, strittige und neue Dateien", () => {
  const raw = ["# branch.oid abc", "# branch.head main", "1 .M N... 100644 100644 100644 a b mit leerzeichen.txt", "2 R. N... 100644 100644 100644 a b R100 neu.txt", "alt.txt",
    "u UU N... 100644 100644 100644 100644 a b c streit.txt", "? ö.txt", ""].join("\0");
  assert.deepEqual(parseStatus(raw), { branch: "main", files: ["mit leerzeichen.txt", "neu.txt", "streit.txt", "ö.txt"] });
});

test("Stand: nur die eigene Arbeitskopie, mit Namen und dem Rest als Zahl", async (t) => {
  const main = makeRepo(path.join(tempDir(t), "app"));
  assert.deepEqual(await repoState(main, defaults()), { name: "app", zweig: "main", ungesichert: 0, namen: [], weitere: 0, minuten: null, erinnern: false });
  const copy = path.join(tempDir(t), "kopie");
  git(main, "worktree", "add", "-q", "-b", "neben", copy);
  files(path.join(copy, "unter"), 5);
  const own = await repoState(path.join(copy, "unter"), defaults());
  assert.equal(own.name, "app");
  assert.equal(own.zweig, "neben");
  assert.equal(own.ungesichert, 5);
  assert.deepEqual(own.namen, ["unter/datei-01.txt", "unter/datei-02.txt", "unter/datei-03.txt"]);
  assert.equal(own.weitere, 2);
  assert.equal((await repoState(main, defaults())).ungesichert, 0, "die Arbeit der anderen Kopie zählt nicht");
  assert.equal(await repoState(tempDir(t), defaults()), null);
});

test("Erinnerung: genau ab der eingestellten Zahl, mit Dateinamen, je Sitzung nicht gleich noch einmal", (t) => {
  const h = makeHarness(t);
  const dir = project(h);
  const stop = (session = "s-1") => h.hook({ hook_event_name: "Stop", session_id: session }, { cwd: dir })?.systemMessage ?? null;
  const from = defaults().hinweise.dateien;
  files(dir, from - 1);
  assert.equal(stop(), null);
  files(dir, from);
  const text = stop();
  assert.match(text, /^Noch nicht gesichert in app \(Zweig main\): \d+ Dateien – datei-01\.txt, datei-02\.txt, datei-03\.txt und \d+ weitere\. Die letzte Sicherung ist weniger als eine Minute her\.$/u);
  assert.ok(text.includes(`: ${from} Dateien`), text);
  assert.equal(stop(), null);
  assert.ok(stop("s-2"));
});

test("Erinnerung: auch bei wenigen Dateien, wenn die letzte Sicherung lange her ist", (t) => {
  const h = makeHarness(t);
  const dir = project(h);
  process.env.GIT_COMMITTER_DATE = new Date(Date.now() - 3 * 3600000).toISOString();
  try { git(dir, "commit", "-q", "--amend", "--no-edit"); } finally { delete process.env.GIT_COMMITTER_DATE; }
  files(dir, 1);
  assert.match(h.hook({ hook_event_name: "Stop" }, { cwd: dir }).systemMessage, /1 Datei – datei-01\.txt\. Die letzte Sicherung ist 3 Stunden her\./u);
});

test("Alter der letzten Sicherung in Worten", () => {
  assert.deepEqual([0, 1, 45, 90, 600, 4320].map(age), ["weniger als eine Minute", "eine Minute", "45 Minuten", "eine Stunde", "10 Stunden", "3 Tage"]);
});

test("Fremdmaterial: Regeln und fremde Skills im Benutzerordner, eigene bleiben unerwähnt, nichts wird gelöscht", (t) => {
  const h = makeHarness(t);
  const ctx = { harness: h.harness, env: h.env, settings: defaults(), cwd: h.harness };
  assert.deepEqual(foreignMaterial(ctx), []);
  assert.equal(sessionStart({}, ctx), null);
  // Die Skills von claude.ai legt Claude selbst dorthin; die sind nicht fremd (am 25.12.2026 stand darum dauernd „1 Hinweis“ in der Leiste).
  const synced = path.join(h.home, ".claude", "skills", "synced");
  write(path.join(synced, "konto", "docx", "SKILL.md"), "x\n");
  assert.deepEqual(foreignMaterial(ctx), []);
  const own = write(path.join(synced, "SKILL.md"), "x\n");
  assert.equal(foreignMaterial(ctx).length, 1, "ein Skill, der nur so heißt, zählt");
  fs.rmSync(own);
  const rule = write(path.join(h.home, ".claude", "rules", "alt", "regel.md"), "# alt\n");
  write(path.join(h.home, ".claude", "skills", "fremd", "SKILL.md"), "x\n");
  write(path.join(h.home, ".claude", "skills", "meiner", "SKILL.md"), "x\n");
  write(path.join(h.harness, ".claude", "state", "pollution-warn.json"), { eigeneSkills: ["meiner"] });
  const found = foreignMaterial(ctx);
  assert.deepEqual(found, [
    { satz: "~/.claude/rules: 1 Regeldatei (1 KB)", ordner: path.join(h.home, ".claude", "rules") },
    { satz: "~/.claude/skills: fremde Skills fremd", ordner: path.join(h.home, ".claude", "skills") },
  ]);
  assert.match(sessionStart({}, ctx).context, /Sag es dem Menschen; gelöscht wird nichts/u);
  assert.ok(fs.existsSync(rule));
});

test("Dasselbe Fremdmaterial meldet sich nicht bei jedem Start, nur was dazukommt; „so lassen“ nimmt es auch aus den Hinweisen, und nichts wird gelöscht", (t) => {
  const h = makeHarness(t);
  const ctx = { harness: h.harness, env: h.env, settings: defaults(), cwd: h.harness };
  const memory = path.join(h.home, ".claude", "projects", h.harness.replace(/[^A-Za-z0-9]/gu, "-"), "memory");
  const skill = (name) => write(path.join(h.home, ".claude", "skills", name, "SKILL.md"), "x\n");
  const start = () => h.hook({ hook_event_name: "SessionStart", source: "startup" })?.hookSpecificOutput?.additionalContext ?? "";
  skill("erster");
  write(path.join(memory, "MEMORY.md"), "- [Weg](weg.md) — nie ohne geheim ein merge\n");
  write(path.join(memory, "weg.md"), "nichts\n");
  const first = start();
  assert.match(first, /fremde Skills erster/u);
  assert.match(first, /MEMORY\.md Zeile 1: Git-Weg/u);
  assert.match(first, /fenster ordner/u, "ein Weg: den Ordner öffnen");
  assert.match(first, /harness repo so-lassen/u, "der andere: so lassen");
  assert.doesNotMatch(start(), /fremde Skills|Gedächtnis/u, "Beim nächsten Start ist es nicht mehr neu");

  // Eine neue Zeile davor verschiebt die Nummern; gemeldet wird trotzdem nur die neue.
  write(path.join(memory, "MEMORY.md"), "- [Modell](modell.md) — nimm haiku\n- [Weg](weg.md) — nie ohne geheim ein merge\n");
  write(path.join(memory, "modell.md"), "nichts\n");
  skill("zweiter");
  const second = start();
  assert.match(second, /fremde Skills zweiter/u);
  assert.doesNotMatch(second, /erster|Git-Weg/u);
  assert.match(second, /Zeile 1: Modell/u);

  const shown = h.cli(["repo", "hinweise"]);
  assert.deepEqual(shown.daten.hinweise.map((entry) => entry.art), ["fremdmaterial"], "Auf Nachfrage steht alles noch da");
  assert.match(shown.text, /Den Ordner öffnen: .*fenster ordner[^]*So lassen, bis etwas dazukommt: .*repo so-lassen/u);
  const left = h.cli(["repo", "so-lassen"]);
  assert.equal(left.ok, true, left.satz);
  assert.match(left.satz, /^4 Funde bleiben/u);
  assert.equal(h.cli(["repo", "hinweise"]).satz, "Keine Hinweise.");
  assert.equal(sessionStart({}, ctx), null);
  assert.ok(fs.existsSync(path.join(h.home, ".claude", "skills", "erster", "SKILL.md")), "Gelöscht wird nichts");
  assert.doesNotMatch(fs.readFileSync(path.join(h.harness, "runtime", "harness", "repo-hinweise.json"), "utf8"), /geheim/u, "Gemerkt wird nie der Inhalt");

  skill("dritter");
  assert.match(sessionStart({}, ctx).context, /fremde Skills dritter/u);
  assert.equal(h.cli(["repo", "hinweise"]).daten.hinweise[0].grund, "1 Fund im Benutzerordner");
});

test("Gedächtnis: Einträge zu Modell oder Git und tote Verweise werden gemeldet, ohne ihren Inhalt", (t) => {
  const h = makeHarness(t);
  const ctx = { harness: h.harness, env: h.env, settings: defaults(), cwd: h.harness };
  const memory = path.join(h.home, ".claude", "projects", h.harness.replace(/[^A-Za-z0-9]/gu, "-"), "memory");
  write(path.join(memory, "MEMORY.md"), "- [Weg](weg.md) — nie ohne geheim ein merge\n- [Fort](fort.md) — nichts\n");
  write(path.join(memory, "weg.md"), "Nutze haiku und geheim.\n");
  const notes = memoryNotes(ctx);
  assert.deepEqual(notes, ["MEMORY.md Zeile 1: Git-Weg", "MEMORY.md Zeile 2: fort.md fehlt", "weg.md: Modell"]);
  assert.doesNotMatch(sessionStart({}, ctx).context, /geheim/u);
});

test("Befehle: Stand, Hinweise und der Auftrag zum Sichern; keiner ändert etwas", (t) => {
  const h = makeHarness(t);
  const dir = project(h);
  assert.equal(h.cli(["repo", "stand"]).daten, null);
  assert.equal(h.cli(["repo", "hinweise"], { cwd: dir }).satz, "Keine Hinweise.");
  files(dir, 4);
  write(path.join(h.home, ".claude", "agents", "a.md"), "x\n");
  assert.equal(h.cli(["repo", "stand"], { cwd: dir }).satz, "app, Zweig main: 4 Dateien nicht gesichert.");
  const notices = h.cli(["repo", "hinweise"], { cwd: dir });
  assert.equal(notices.satz, "2 Hinweise.");
  assert.deepEqual(notices.daten.hinweise.map((entry) => entry.grund), ["4 Dateien nicht gesichert", "1 Fund im Benutzerordner"]);
  assert.equal(notices.daten.hinweise[1].funde[0].ordner, path.join(h.home, ".claude", "agents"));
  assert.match(h.cli(["repo", "sichern"], { cwd: dir }).daten.auftrag, /nur die Dateien, die zu dieser Sitzung gehören.*Lade nichts hoch\./u);
  assert.equal(git(dir, "status", "--porcelain").split("\n").length, 4);
});
