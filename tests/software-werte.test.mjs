// Die Werte, nach denen super-board arbeitet, stehen je Ebene in den Einstellungen und kommen beim Start in die Board-Datei des Laufs; ohne eigene Wahl bleibt sie, wie sie ist. Die Wache für das
// Volumen ist das unveränderte Skript aus 3.3.0. Nie das Netz, nie ein echtes GitHub.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sendBack } from "../mod/core/cards/index.mjs";
import { handle as hook } from "../mod/core/hook.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import { handle } from "../mod/core/models/workflow.mjs";
import { boardForRun, checkBoard } from "../mod/core/runner/board.mjs";
import { commands as settingsCommands } from "../mod/core/settings/commands.mjs";
import { check } from "../mod/core/software/launch.mjs";
import { boardValues } from "../mod/core/software/local.mjs";
import { handle as preTool } from "../mod/core/software/pre-tool.mjs";
import { bashProgram } from "../mod/core/software/super-board.mjs";
import { read, write } from "./helpers.mjs";
import { FIXTURES, setupSoftware } from "./software-helpers.mjs";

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
const SHARED = `${CONFIGS}/demo.json`;
const STANDING = `${CONFIGS}/rootwork-lokal.json`;
const KEYS = ["usage_pause_pct", "truth_gate", "truth_threshold"];
const RUN_SH = "bash .claude/bin/super-board-run.sh";
const USAGE_SH = `bash .claude/bin/super-board-usage.sh check --config ${STANDING}`;

/** Ein Projekt mit super-board und drei Karten mit Code in Ready. */
async function ready(t, { board = {} } = {}) {
  const s = setupSoftware(t, { settings: { board: { agentenkonto: "my-agent", gleichzeitig: 10, ...board } }, github: { board: true }, session: "s-1" });
  await s.run("einrichten");
  for (const number of [1, 2, 3]) s.github.add({ titel: `Karte ${number}`, body: BODY, spalte: "Ready", labels: ["weg:software"] });
  await setField(s.h.harness, { ebene: "projekt", id: "demo", feld: "zweigeHochladen", wert: true });
  return s;
}

const contextOf = (s, session = "s-1") => Object.assign(s.ctx(s.dir), { session, project: "demo" });
const set = (s, ebene, feld, wert) => setField(s.h.harness, { ebene, ...(ebene === "profil" ? {} : { id: ebene === "projekt" ? "demo" : "s-1" }), feld, wert });
const launch = (s, session) => handle(
  { tool_name: "Workflow", tool_input: { scriptPath: ".claude/workflows/super-board-wave.js", args: { configPath: SHARED, cards: [{ number: 1, status: "Ready", title: "Karte 1", lane: "build", labels: [] }] } } },
  contextOf(s, session),
  { check: (c, a) => check(c, a, { free: async () => 64 }) },
);
/** Die Board-Datei, die ein Ablauf bekommt, der die geteilte Datei nennt. */
async function started(s, session) {
  const answer = await launch(s, session);
  assert.equal(answer.block, undefined, answer.block);
  return read(path.join(s.dir, answer.updatedInput.args.configPath));
}
/** Die Board-Datei, die ein Ablauf mit der Kopie dieses Rechners bekommt, so wie super-board ihn startet. */
async function startedLocal(s) {
  await launch(s);
  const answer = await handle({ tool_name: "Workflow", tool_input: { scriptPath: ".claude/workflows/super-board-wave.js", args: { configPath: STANDING, cards: [{ number: 2, status: "Ready", title: "Karte 2", lane: "build", labels: [] }] } } }, contextOf(s), { check: async () => ({}) });
  return read(path.join(s.dir, answer.updatedInput.args.configPath));
}

/** Der Aufruf, wie er nach dem Hook läuft, und die Board-Datei, die er nennt. */
async function viaShell(s, command, session) {
  const answer = await preTool({ tool_name: "Bash", tool_input: { command } }, contextOf(s, session));
  const next = answer?.updatedInput.command ?? command;
  const slug = /super-board-run\.sh ([\w.-]+)/u.exec(next)?.[1];
  const file = slug ? `${CONFIGS}/${slug}.json` : /--config (\S+)/u.exec(next)?.[1];
  return { command: next, answer, config: file ? read(path.join(s.dir, file)) : null };
}

const LEVELS = [
  { feld: "volumenGrenze", key: "usage_pause_pct", werte: ["80", "60", "40"], in: (value) => Number(value) },
  { feld: "gegenpruefung", key: "truth_gate", werte: ["off", "always", "non-trivial"], in: (value) => value },
  { feld: "pruefSchwelle", key: "truth_threshold", werte: ["90", "50", "0"], in: (value) => Number(value) },
];

for (const { feld, key, werte, in: stored } of LEVELS) {
  test(`${feld}: Profil, Projekt, Sitzung und wieder zurück stehen als ${key} in der Board-Datei des Laufs`, async (t) => {
    const s = await ready(t);
    const [profile, project, session] = werte;
    const now = async () => (await started(s))[key];
    assert.equal(await now(), undefined);
    await set(s, "profil", feld, profile);
    assert.equal(await now(), stored(profile));
    await set(s, "projekt", feld, project);
    assert.equal(await now(), stored(project));
    await set(s, "sitzung", feld, session);
    assert.equal(await now(), stored(session));
    assert.equal((await started(s, "s-2"))[key], stored(project), "eine andere Sitzung bekommt den Wert des Projekts");
    await set(s, "sitzung", feld, null);
    assert.equal(await now(), stored(project));
    await set(s, "projekt", feld, null);
    assert.equal(await now(), stored(profile));
    await set(s, "profil", feld, null);
    assert.equal(await now(), undefined);
  });
}

test("laufart: Profil, Projekt, Sitzung und zurück stehen als worker_backend in der Board-Datei; claude-p hält den Ablauf an und startet den Läufer mit ihr", async (t) => {
  const s = await ready(t);
  const now = async () => (await viaShell(s, `${RUN_SH} demo`)).config.worker_backend;
  const stopped = async () => (await launch(s)).block;
  assert.equal(await now(), "workflow");
  assert.equal(await stopped(), undefined);
  await set(s, "profil", "laufart", "claude-p");
  assert.equal(await now(), "claude-p");
  assert.match(await stopped(), /Laufart steht hier auf claude-p.*super-board-run\.sh/su);
  await set(s, "projekt", "laufart", "workflow");
  assert.equal(await now(), "workflow");
  await set(s, "sitzung", "laufart", "claude-p");
  assert.equal(await now(), "claude-p");
  assert.equal((await viaShell(s, `${RUN_SH} demo`, "s-2")).config.worker_backend, "workflow");
  await set(s, "sitzung", "laufart", null);
  assert.equal(await now(), "workflow");
  await set(s, "projekt", "laufart", null);
  assert.equal(await now(), "claude-p");
  await set(s, "profil", "laufart", null);
  assert.equal(await now(), "workflow");
  assert.equal(await stopped(), undefined);
});

test("Ohne eigene Wahl steht in der Board-Datei des Laufs dasselbe wie in der dieses Rechners, bis auf rebuild_cap", async (t) => {
  const s = await ready(t);
  const shared = read(path.join(s.dir, SHARED));
  for (const key of [...KEYS, "rebuild_cap"]) assert.equal(shared[key], undefined, key);
  const copy = await startedLocal(s);
  const standing = read(path.join(s.dir, STANDING));
  assert.deepEqual(copy, { ...standing, rebuild_cap: 3 });
  for (const key of KEYS) assert.equal(key in copy, false, key);
  assert.equal(copy.worker_backend, shared.worker_backend);
  assert.equal(copy.model_tier, shared.model_tier);

  // Ein Wert, den jemand in die geteilte Datei geschrieben hat, bleibt, solange niemand etwas anderes wählt.
  write(path.join(s.dir, SHARED), { ...shared, truth_gate: "always", rebuild_cap: 9 });
  const own = await started(s);
  assert.equal(own.truth_gate, "always");
  assert.equal(own.rebuild_cap, 3, "die Runden bis zur Rückfrage gelten auch für super-board");
  await set(s, "projekt", "gegenpruefung", "off");
  assert.equal((await started(s)).truth_gate, "off");
  assert.equal(read(path.join(s.dir, SHARED)).truth_gate, "always", "die geteilte Datei bleibt, wie sie ist");
});

for (const rounds of [1, 2, 4]) {
  test(`board.runden ${rounds}: Der Harness hält bei Runde ${rounds} an, und super-board bekommt rebuild_cap ${rounds}`, async (t) => {
    const s = await ready(t, { board: { runden: rounds } });
    const cap = (await started(s)).rebuild_cap;
    const issue = s.github.issues.get(2);
    let answer = { spalte: null, runde: 0 };
    while (answer.spalte !== "Blocked" && answer.runde < 10) {
      issue.spalte = "Review";
      answer = await sendBack(contextOf(s), { projekt: "demo", nummer: 2, befund: "Die Liste bleibt unsortiert.", typ: "tester" });
    }
    assert.deepEqual([answer.runde, cap], [rounds, rounds]);
  });
}

test("Die Wache für das Volumen aus super-board pausiert bei der Grenze dieser Sitzung; ohne eigene Wahl bleibt ihr Aufruf, wie er ist", async (t) => {
  const s = await ready(t);
  assert.equal((await viaShell(s, USAGE_SH)).answer, null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rootwork-volumen-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const snapshot = path.join(dir, "usage.json");
  const now = Math.floor(Date.now() / 1000);
  write(snapshot, { recorded_at: now, rate_limits: { five_hour: { used_percentage: 70, resets_at: now + 3600 } } });
  const script = path.join(FIXTURES, "super-board-usage.sh").replaceAll("\\", "/");
  const guard = (command) => spawnSync(bashProgram(process.env), ["-c", command.replace("bash .claude/bin/super-board-usage.sh", `bash '${script}'`)], { cwd: s.dir, encoding: "utf8", env: { ...process.env, SB_USAGE_FILE: snapshot.replaceAll("\\", "/") } });

  assert.equal(guard(USAGE_SH).status, 0, "mit 95 läuft es bei 70 weiter");
  await set(s, "sitzung", "volumenGrenze", "60");
  const limited = await viaShell(s, USAGE_SH);
  assert.match(limited.command, /--config \.claude\/super-board\/configs\/rootwork-lokal-sitzung-s-1\.json$/u);
  const result = guard(limited.command);
  assert.equal(result.status, 10, result.stderr);
  assert.match(result.stdout, /"state":"pause".*threshold 60%/u);
  // Derselbe Aufruf noch einmal ändert nichts mehr.
  assert.equal((await viaShell(s, limited.command)).answer, null);
});

test("Der Läufer ohne Sitzung bekommt auch ohne genannten Namen die Datei der Sitzung, mit der Regel zum Zusammenführen; andere Befehle bleiben unberührt", async (t) => {
  const s = await ready(t);
  await set(s, "sitzung", "laufart", "claude-p");
  for (const command of [RUN_SH, `nohup ${RUN_SH} demo > run.log 2>&1 &`, `${RUN_SH} 2>&1`]) {
    const { command: next, config } = await viaShell(s, command);
    assert.match(next, /super-board-run\.sh rootwork-lokal-sitzung-s-1/u, command);
    assert.equal(config.worker_backend, "claude-p");
    assert.equal(config.rebuild_cap, 3);
    assert.equal(config.merge_policy.default, "human");
    assert.equal(next.replace(" rootwork-lokal-sitzung-s-1", "").replace("run.sh demo", "run.sh"), command.replace("run.sh demo", "run.sh"), "sonst bleibt der Befehl gleich");
  }
  // Dieses Projekt geht von main aus live; dann startet super-board-run.sh nur, wenn ein Mensch zusammenführt.
  await set(s, "sitzung", "nachMain", true);
  assert.equal((await viaShell(s, RUN_SH)).config.merge_policy.default, "human");
  for (const command of ["cat .claude/bin/super-board-run.sh", "bash -n .claude/bin/super-board-run.sh", "pgrep -f 'super-board-run.sh'", `${RUN_SH} --help`]) {
    assert.equal(await preTool({ tool_name: "Bash", tool_input: { command } }, contextOf(s)), null, command);
  }

  const answer = await hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: RUN_SH }, cwd: s.dir, session_id: "s-1" }, { env: s.ctx().env });
  assert.equal(answer.hookSpecificOutput.updatedInput.command, `${RUN_SH} rootwork-lokal-sitzung-s-1`, "der Hook ist angeschlossen");
});

test("Eine Wahl für Profil oder Projekt steht gleich in der Datei dieses Rechners, eine für die Sitzung erst beim Start; der Agent ohne Sitzung rechnet mit ihr", async (t) => {
  const s = await ready(t);
  const choose = async (args) => (await settingsCommands.setzen.run(Object.assign(contextOf(s), { person: true }), args)).satz;
  const standing = () => read(path.join(s.dir, STANDING));

  await choose({ feld: "volumenGrenze", wert: "70", ebene: "projekt", projekt: "demo" });
  assert.equal(standing().usage_pause_pct, 70);
  await choose({ feld: "volumenGrenze", "von-oben": true, ebene: "projekt", projekt: "demo" });
  assert.equal("usage_pause_pct" in standing(), false);
  await choose({ feld: "volumenGrenze", wert: "55", ebene: "sitzung", sitzung: "s-1" });
  assert.equal("usage_pause_pct" in standing(), false);
  await choose({ feld: "board.runden", wert: "5" });
  assert.equal(standing().rebuild_cap, 5);
  assert.match(await choose({ feld: "pruefSchwelle", "von-oben": true, ebene: "sitzung", sitzung: "s-1" }), /wie in der Board-Datei, sonst 70/u);

  await set(s, "projekt", "laufart", "claude-p");
  const ctx = s.ctx(s.dir);
  const values = boardValues(ctx.settings, { projekt: "demo" });
  const found = checkBoard(s.dir, "demo", { werte: values });
  assert.equal(found.probleme.some((entry) => entry.startsWith("worker_backend")), false, found.probleme.join(" "));
  assert.ok(checkBoard(s.dir, "demo").probleme.some((entry) => entry.startsWith("worker_backend")));
  const slug = boardForRun(s.dir, "demo", found.config, "my-agent", false, values);
  const copy = read(path.join(s.dir, CONFIGS, `${slug}.json`));
  assert.deepEqual([copy.worker_backend, copy.rebuild_cap], ["claude-p", 5]);
});
