// Welche Sitzung noch läuft: Eine abgestürzte zählt nirgends mehr mit, eine arbeitende meldet sich von selbst. Fremde Prozesse werden nur angesehen.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { test } from "node:test";
import { listInWork } from "../mod/core/cards/index.mjs";
import { list, sharedWith } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { local, PARTS } from "../mod/core/window/commands.mjs";
import { setup } from "./cards-helpers.mjs";
import { write } from "./helpers.mjs";

const MINUTE = 60000;
/** Die Nummer eines Prozesses, den es nicht mehr gibt. */
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;
/** Stellt die letzte Meldung einer Sitzung zurück; store.update setzte sie sonst auf jetzt. */
const silent = (s, id, minutes) => write(store.fileOf(s.harness, id), { ...store.read(s.harness, id), benutzt: Date.now() - minutes * MINUTE });

async function working(t, settings = {}) {
  const s = setup(t, { settings: { board: { gleichzeitig: 1 }, ...settings } });
  await s.run(s.karte());
  await s.run(s.karte());
  await s.frei(1);
  await s.frei(2);
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"], { sitzung: "s-weg" });
  return s;
}
const plan = async (s) => (await s.run(["karte", "zeigen", "1"])).daten.karte.plan[0].stand;

test("Eine Sitzung, deren Prozess es nicht mehr gibt, läuft nicht mehr: nicht in der Liste, nicht bei der Höchstzahl, nicht an der Karte", async (t) => {
  const s = await working(t);
  await store.update(s.harness, "s-weg", (record) => { record.prozess = process.pid; });
  assert.deepEqual(list(s.ctx()).map((row) => row.id), ["s-weg"]);
  assert.equal(await plan(s), "laeuft");
  await assert.rejects(s.run(["karte", "beginnen", "2"], { agent: "a-1", typ: "bauer" }), /läuft schon eine Karte/u);
  await store.update(s.harness, "s-weg", (record) => { record.prozess = deadPid(); });
  assert.deepEqual(list(s.ctx()), []);
  assert.equal(await plan(s), "offen");
  s.github.issues.get(1).spalte = "Backlog";
  assert.deepEqual((await listInWork(s.ctx())).karten, [], "ihre Karte steht nicht mehr als Arbeit da");
  await s.run(["karte", "beginnen", "2"], { agent: "a-1", typ: "bauer" });
});

test("Auch wer sich länger als „stillMinuten“ nicht gemeldet hat, läuft nicht mehr; die Zahl ist einstellbar", async (t) => {
  const s = await working(t);
  silent(s, "s-weg", 31);
  assert.deepEqual(list(s.ctx()), []);
  assert.equal(await plan(s), "offen");
  await s.run(["einstellung", "setzen", "--feld", "stillMinuten", "--wert", "60", "--ebene", "profil"], { mensch: true });
  assert.equal(list(s.ctx()).length, 1);
  assert.equal(await plan(s), "laeuft");
});

test("Eine Sitzung, deren Prozess nachweislich noch läuft, bleibt auch nach langer Stille in Liste und Fenster; hat ein anderer Prozess nur ihre Nummer bekommen, nicht", async (t) => {
  const s = setup(t);
  const other = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  t.after(() => other.kill());
  s.env.CLAUDE_PID = String(other.pid);
  s.hook({ hook_event_name: "SessionStart", session_id: "s-ruhig" }, { cwd: s.dir });
  silent(s, "s-ruhig", 24 * 60);
  assert.deepEqual(list(s.ctx()).map((row) => row.id), ["s-ruhig"]);
  assert.ok((await local(s.ctx(), { sitzungen: PARTS.sitzungen })).sitzungen.some((row) => row.id === "s-ruhig"), "auch in der Auswahl des Fensters");
  assert.match((await s.run(["sitzung", "liste"])).satz, /^Eine Sitzung läuft/u);
  // Zuletzt gesehen, bevor es diesen Prozess gab: Es war ein anderer.
  write(store.fileOf(s.harness, "s-ruhig"), { ...store.read(s.harness, "s-ruhig"), prozessGesehen: Date.now() - 60 * MINUTE });
  assert.deepEqual(list(s.ctx()), []);
  // Abgestürzt vor zehn Minuten, und Windows hat die Nummer schon neu vergeben: Darauf wartet niemand eine halbe Stunde. Was sich eben noch gemeldet hat, wird nicht nachgesehen.
  for (const [minutes, running] of [[10, []], [1, ["s-ruhig"]]]) {
    silent(s, "s-ruhig", minutes);
    assert.deepEqual(list(s.ctx()).map((row) => row.id), running, `${minutes} Minuten still`);
  }
  // In einem Prozess läuft höchstens eine Sitzung: die, die sich zuletzt daraus gemeldet hat.
  s.hook({ hook_event_name: "SessionStart", session_id: "s-ruhig" }, { cwd: s.dir });
  s.hook({ hook_event_name: "SessionStart", session_id: "s-neu" }, { cwd: s.dir });
  silent(s, "s-ruhig", 40);
  silent(s, "s-neu", 40);
  assert.deepEqual(list(s.ctx()).map((row) => row.id), ["s-neu"]);
  await store.update(s.harness, "s-ruhig", (record) => { store.openCard(record, { projekt: "alpha", repo: "acme/alpha", nummer: 1, titel: "Liste", agent: null, typ: "bauer", seit: 1 }); });
  silent(s, "s-ruhig", 40);
  assert.deepEqual(sharedWith(s.ctx({ sitzung: "s-neu" }), [{ repo: "acme/alpha", nummer: 1 }]), [], "die Sitzung, die vorher in diesem Prozess lief, arbeitet nicht mehr an der Karte");
});

test("Eine Sitzung meldet sich bei jeder Nachricht und bei jedem Werkzeug, höchstens einmal je Takt; ihr Prozess wird gemerkt und nie beendet", async (t) => {
  const s = setup(t);
  const other = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  t.after(() => other.kill());
  s.env.CLAUDE_PID = String(other.pid);
  s.hook({ hook_event_name: "SessionStart" }, { cwd: s.dir });
  assert.equal(store.read(s.harness, "s-1").prozess, other.pid);
  for (const event of [{ hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: "a.txt" } }, { hook_event_name: "UserPromptSubmit", prompt: "Hallo" }]) {
    silent(s, "s-1", 40);
    s.hook(event, { cwd: s.dir });
    assert.ok(Date.now() - store.read(s.harness, "s-1").benutzt < MINUTE, event.hook_event_name);
  }
  const { benutzt } = store.read(s.harness, "s-1");
  s.hook({ hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: "a.txt" } }, { cwd: s.dir });
  assert.equal(store.read(s.harness, "s-1").benutzt, benutzt, "innerhalb eines Takts wird nichts geschrieben");
  assert.equal(other.exitCode, null);
  process.kill(other.pid, 0);
});

test("Fasst Claude einen Unteragenten zusammen, kommt ein Sitzungsstart mit dessen Kennung; der Merker der Sitzung bleibt, wie er ist", (t) => {
  const s = setup(t);
  s.hook({ hook_event_name: "SessionStart", transcript_path: "eins.jsonl" }, { cwd: s.dir });
  s.hook({ hook_event_name: "SessionStart", source: "compact", agent_id: "a-1", agent_type: "rootwork-harness:tester", transcript_path: "eins.jsonl" }, { cwd: s.harness });
  const record = store.read(s.harness, "s-1");
  assert.equal(record.agentType, undefined);
  assert.equal(record.projekt, "alpha");
});
