// Was super-board beim Zusammenführen tut, richtet sich beim Start nach dem Schalter „nachMain“ der Sitzung und des Projekts. Entschieden wird mit der unveränderten Regel aus 3.3.0
// (super-board-merge-policy.py), auf die das Prüfgate hört: Nennt sie einen Grund, wartet die Zusammenführung auf den Menschen. Nie das Netz, nie ein echtes GitHub.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { needsYes, releaseActions } from "../mod/core/guards/release.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import { handle } from "../mod/core/models/workflow.mjs";
import { boardForRun, checkBoard } from "../mod/core/runner/board.mjs";
import { check } from "../mod/core/software/launch.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { FIXTURES, setupSoftware, text } from "./software-helpers.mjs";

const BODY = `## Auftrag

**Problem:** Die Liste ist unsortiert.
**Intent:** Man findet einen Eintrag schnell.
**Goal:** Die Liste steht nach Namen sortiert da.
**Scope:** Nur die Liste der Mitglieder.

## Acceptance Criteria

- [ ] Die Liste steht von A bis Z

## Blocked by

- None.
`;
const CONFIGS = ".claude/super-board/configs";
const cards = (...numbers) => numbers.map((number) => ({ number, status: "Ready", title: `Karte ${number}`, lane: "build", labels: [] }));
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** Ein Projekt, das von main aus live geht (es hat einen Workflow beim Hochladen auf main), mit super-board und Karten mit Code in Ready. */
async function ready(t) {
  const s = setupSoftware(t, { settings: { harness: { subagenten: true }, board: { agentenkonto: "my-agent", gleichzeitig: 10 } }, github: { board: true }, session: "s-1" });
  await s.run("einrichten");
  for (const number of [1, 2, 3]) s.github.add({ titel: `Karte ${number}`, body: BODY, spalte: "Ready", labels: ["weg:software"] });
  await setField(s.h.harness, { ebene: "projekt", id: "demo", feld: "zweigeHochladen", wert: true });
  return s;
}

/** Der Start eines Laufs, wie ihn der Orchestrator aufruft: { args, path, config, script, hint }. */
async function start(s, list, { session = "s-1", input } = {}) {
  const ctx = Object.assign(s.ctx(s.dir), { session, project: "demo" });
  const tool_input = input ?? { scriptPath: ".claude/workflows/super-board-wave.js", args: { configPath: `${CONFIGS}/demo.json`, cards: list } };
  const answer = await handle({ tool_name: "Workflow", tool_input }, ctx, { check: (c, a) => check(c, a, { free: async () => 64 }) });
  assert.equal(answer.block, undefined, answer.block);
  const args = answer.updatedInput.args;
  return { args, path: args.configPath, config: read(path.join(s.dir, args.configPath)), script: answer.updatedInput.script, hint: answer.hint };
}

const set = (s, ebene, id, wert) => setField(s.h.harness, { ebene, ...(id ? { id } : {}), feld: "nachMain", wert });

/** Was die Regel von super-board zu einem Pull Request sagt: { human: Gründe zu warten, needs_you: Schritte von Hand }. */
function policy(t, config, { files = [["src/liste.mjs", 5]], labels = [], added = "const a = 1;" } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rootwork-regel-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  write(path.join(dir, "config.json"), config);
  write(path.join(dir, "meta.json"), { labels: labels.map((name) => ({ name })), files: files.map(([file, lines]) => ({ path: file, additions: lines, deletions: 0 })), body: "" });
  write(path.join(dir, "diff.txt"), `+${added}\n`);
  const python = process.platform === "win32" ? "python" : "python3";
  const result = spawnSync(python, ["-I", path.join(FIXTURES, "super-board-merge-policy.py"), "--config", path.join(dir, "config.json"), "--meta", path.join(dir, "meta.json"), "--diff", path.join(dir, "diff.txt")], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  const plan = JSON.parse(result.stdout);
  return { human: plan.human.map((entry) => entry.category), needs: plan.needs_you };
}

const BIG = { files: [["src/liste.mjs", 5000]] };
const SENSITIVE = [
  ["groß", BIG],
  ["Anmeldung", { files: [["src/auth/anmelden.mjs", 5]], labels: ["auth"] }],
  ["Bezahlung", { files: [["src/billing/preis.mjs", 5]], added: "stripe.paymentIntents.create()" }],
  ["Tabellen", { labels: ["schema"], added: "DROP TABLE mitglieder;" }],
];

test("Aus: Jede Zusammenführung wartet. An: auch große Änderungen, Anmeldung, Bezahlung und Tabellen gehen ohne Rückfrage, obwohl das Projekt von main aus live geht", async (t) => {
  const s = await ready(t);
  const board = () => [text(s.dir, `${CONFIGS}/demo.json`), text(s.dir, ".claude/workflows/super-board-wave.js")];
  const before = board();

  const off = await start(s, cards(1));
  assert.equal(off.path, `${CONFIGS}/rootwork-lokal-sitzung-s-1.json`);
  assert.match(off.hint, /steht aus: Jede Zusammenführung wartet/u);
  assert.deepEqual(policy(t, off.config).human, ["default"], "selbst die kleinste Änderung wartet");

  await set(s, "profil", null, true);
  const on = await start(s, cards(1));
  assert.match(on.hint, /steht an: .*ohne Rückfrage/u);
  assert.equal(on.config.human_approves_merge, false);
  assert.equal(on.config.merge_policy.allow_auto_on_production, true);
  // Ohne die Kopie hielte super-board bei jedem dieser Fälle an.
  const ohne = { ...on.config, merge_policy: { default: "auto" } };
  for (const [name, pull] of [["klein", {}], ...SENSITIVE]) {
    assert.deepEqual(policy(t, on.config, pull), { human: [], needs: [] }, name);
    if (name !== "klein") assert.notDeepEqual(policy(t, ohne, pull).human, [], name);
  }
  // Was die Arbeit absichert, bleibt: dieselben Prüfbefehle, und eine Änderung an einer Datenbank wartet weiter.
  const own = read(path.join(s.dir, `${CONFIGS}/demo.json`));
  assert.deepEqual([on.config.verify_commands, on.config.migrations], [own.verify_commands, own.migrations]);
  assert.ok(on.config.verify_commands.length);
  assert.notDeepEqual(policy(t, on.config, { files: [["supabase/migrations/1_neu.sql", 3]] }).needs, []);

  assert.deepEqual(board(), before, "die Dateien des Projekts bleiben, wie sie sind");
  assert.equal(git(s.dir, "status", "--porcelain", "--untracked-files=all").includes("rootwork-lokal"), false);
  await s.run("entfernen");
  assert.equal(fs.existsSync(path.join(s.dir, on.path)), false);
});

test("Profil an, Projekt aus, Sitzung an: Es gilt die nächste Ebene, und zwei Sitzungen kommen sich nicht in die Quere", async (t) => {
  const s = await ready(t);
  await set(s, "profil", null, true);
  await set(s, "projekt", "demo", false);
  await set(s, "sitzung", "s-1", true);
  const own = await start(s, cards(1));
  const other = await start(s, cards(2), { session: "s-2" });
  assert.notEqual(own.path, other.path);
  assert.deepEqual(policy(t, own.config, BIG).human, []);
  assert.ok(policy(t, other.config, BIG).human.includes("default"), "die andere Sitzung folgt dem Projekt");
  assert.deepEqual(read(path.join(s.dir, own.path)), own.config, "der zweite Start ändert die Datei der ersten Sitzung nicht");
});

test("Auch bei „an“ kommt nur zum Prüfer, was getestet ist, und nur nach bestandener Prüfung führt er zusammen", async (t) => {
  const s = await ready(t);
  const list = cards(1, 2, 3);
  const run = async (launch) => {
    const asked = [];
    const agent = async (prompt, options = {}) => {
      const label = options.label ?? "";
      asked.push({ label, prompt });
      if (label.startsWith("preflight")) return { verdicts: list.map((card) => ({ number: card.number, verdict: "proceed", detail: "" })) };
      if (label.startsWith("classify")) return { kind: "feature", status: "ok" };
      if (label === "qa:#1") return { status: "bounced", column: "Ready", detail: "Test rot" };
      if (label === "build:#3") return { status: "failed", column: "Building", detail: "bricht ab" };
      return { status: "advanced", column: "Review", detail: "ok" };
    };
    const parallel = (thunks) => Promise.all(thunks.map((thunk) => thunk()));
    const pipeline = (items, ...stages) => Promise.all(items.map(async (item, index) => { let value = item; for (const stage of stages) value = await stage(value, item, index); return value; }));
    await new AsyncFunction("agent", "parallel", "pipeline", "phase", "log", "args", launch.script.replace(/export\s+const\s+meta/u, "const meta"))(agent, parallel, pipeline, () => {}, () => {}, launch.args);
    return asked;
  };
  const reviews = (asked) => asked.filter((entry) => entry.label.startsWith("review:"));

  await set(s, "profil", null, true);
  const on = await run(await start(s, list));
  assert.deepEqual(reviews(on).map((entry) => entry.label), ["review:#2"], "ohne bestandenen Test oder fertigen Bau gibt es keinen Prüfer");
  assert.match(reviews(on)[0].prompt, /Ist deine Prüfung bestanden, führst du ohne Rückfrage zusammen.*Ohne bestandene Prüfung führst du nichts zusammen/su);
  assert.doesNotMatch(reviews(on)[0].prompt, /Du führst nicht zusammen|\{zusammenfuehren\}/u);
  assert.ok(on.filter((entry) => !entry.label.startsWith("review:")).every((entry) => !/super-board-merge-gate|führst du ohne Rückfrage/u.test(entry.prompt)), "kein anderer Agent wird zum Zusammenführen geschickt");

  await set(s, "profil", null, false);
  const off = await run(await start(s, list));
  assert.match(reviews(off)[0].prompt, /Du führst nicht zusammen/u);
  assert.doesNotMatch(reviews(off)[0].prompt, /führst du ohne Rückfrage/u);
});

test("Während eines Laufs umgestellt: „aus“ hält die Sperre beim nächsten Zusammenführen; auch ein fortgesetzter Lauf bekommt die Datei dazu", async (t) => {
  const s = await ready(t);
  await set(s, "sitzung", "s-1", true);
  const first = await start(s, cards(1));
  const gate = () => releaseActions(`bash .claude/bin/super-board-merge-gate.sh --config ${first.path} --pr 5`, s.dir, s.h.env);
  const held = async () => needsYes(Object.assign(s.ctx(s.dir), { session: "s-1" }), await gate()).map((action) => action.kind);
  assert.deepEqual(await held(), [], "an: das Prüfgate läuft ohne Rückfrage");
  await set(s, "sitzung", "s-1", false);
  assert.deepEqual(await held(), ["merge"]);

  const persisted = path.join(s.h.harness, "fortgesetzt.js");
  fs.writeFileSync(persisted, first.script);
  const again = await start(s, cards(1), { input: { scriptPath: persisted, resumeFromRunId: "wf_abc123", args: { configPath: `${CONFIGS}/demo.json`, cards: cards(1) } } });
  assert.equal(again.path, first.path, "derselbe Name, damit fertige Agenten nicht neu anfangen");
  assert.equal(again.script, undefined);
  assert.equal(again.config.merge_policy.default, "human");
});

test("Der Lauf im Hintergrund folgt dem Schalter; geht das Projekt von main aus live, wartet er, weil super-board sonst nicht startet", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rootwork-lauf-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  makeRepo(dir);
  const config = { worker_backend: "claude-p", max_dispatches: 12, no_progress_cycles: 30, base_branch: "main", human_approves_merge: false, merge_policy: { default: "human" }, notifications: { bot_identity: "bot" } };
  write(path.join(dir, CONFIGS, "shop.json"), config);
  const copy = () => read(path.join(dir, CONFIGS, "rootwork-lokal-lauf.json"));

  assert.equal(boardForRun(dir, "shop", config, "bot", false), "shop", "aus: wie heute");
  assert.equal(boardForRun(dir, "shop", config, "bot", true), "rootwork-lokal-lauf");
  assert.deepEqual([copy().merge_policy.default, copy().merge_policy.auto_max_lines, copy().human_approves_merge], ["auto", 0, false]);
  assert.match(checkBoard(dir, "shop", { direkt: true }).hinweise.join(" "), /ohne Rückfrage zusammengeführt/u);
  assert.match(checkBoard(dir, "shop").hinweise.join(" "), /warten dort auf einen Menschen/u);

  write(path.join(dir, "vercel.json"), {});
  const careful = { ...config, human_approves_merge: true };
  write(path.join(dir, CONFIGS, "shop.json"), careful);
  assert.equal(boardForRun(dir, "shop", careful, "bot", true), "shop");
  assert.match(checkBoard(dir, "shop", { direkt: true }).hinweise.join(" "), /warten fertige Karten trotzdem.*vercel\.json/u);
});

test("Steht der Ordner auf einem Auftragszweig, bauen die Karten von ihm, und der Prüfer führt ohne Rückfrage dorthin zusammen, auch wenn der Schalter für main aus ist", async (t) => {
  const s = await ready(t);
  git(s.dir, "checkout", "-q", "-b", "auftrag/karte-9");
  const run = await start(s, cards(1));
  assert.equal(run.config.base_branch, "auftrag/karte-9");
  assert.deepEqual(policy(t, run.config).human, []);
  assert.match(run.hint, /Der Ordner steht auf auftrag\/karte-9: .*in diesen Auftragszweig zusammen/u);
  assert.match(run.script, /geht in den Auftragszweig, nicht nach main/u);
  assert.equal(read(path.join(s.dir, `${CONFIGS}/demo.json`)).base_branch, "main", "die Datei des Projekts bleibt");
});
