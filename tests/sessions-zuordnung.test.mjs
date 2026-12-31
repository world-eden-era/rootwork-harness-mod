// Jede Rollensitzung gehört fest zu ihrem Orchestrator: Der Auftrag nennt seine Kennung, der Harness merkt sie sich je Sitzung, und an der Karte steht sie als Notiz. Gemessen über den echten Hook (hook.mjs)
// mit dem Ersatz-GitHub; keine echte Sitzung wird gestartet.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { setField } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards } from "./cards-helpers.mjs";
import { source } from "./helpers.mjs";

function setup(t) {
  const s = cards(t, { settings: { startfrage: false } });
  /** Ein Hook-Ereignis der Sitzung `id`; in der App führt sie die Kennung local_<id>, im Terminal (`app: null`) keine. */
  const hook = (id, input, app = `local_${id}`) => {
    const env = { ...s.env, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: id, ...(app ? { CLAUDE_CODE_HOST_SESSION_ID: app } : {}) };
    const ran = spawnSync(process.execPath, [path.join(s.plugin, "core", "hook.mjs")], { cwd: s.dir, input: JSON.stringify({ session_id: id, cwd: s.dir, ...input }), encoding: "utf8", env });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput ?? null : null;
  };
  /** Der Auftrag, wie er bei der neuen Sitzung ankommt. */
  const order = (from, prompt, app) => hook(from, { hook_event_name: "PreToolUse", tool_name: "mcp__ccd_session__start_session", tool_input: { title: "Auftrag", prompt } }, app)?.updatedInput?.prompt ?? prompt;
  const begin = (id, source_ = "startup") => hook(id, { hook_event_name: "SessionStart", source: source_ });
  const say = (id, prompt) => hook(id, { hook_event_name: "UserPromptSubmit", prompt });
  /** `from` startet die Sitzung `id` mit diesem Auftrag: Er geht durch den Harness, und die neue Sitzung meldet sich damit. */
  const start = (from, id, prompt) => {
    const given = order(from, prompt);
    begin(id);
    say(id, given);
  };
  const leader = (id) => store.read(s.harness, id).orchestrator;
  return { ...s, order, begin, say, start, leader };
}

test("Der Auftrag an eine Rollensitzung nennt die Kennung des Orchestrators, so wie SendMessage sie annimmt", (t) => {
  const s = setup(t);
  s.begin("o1");
  const task = "Agententyp: Bauer\nKarte: #11\nBau die Liste.";
  const given = s.order("o1", task);
  assert.match(given, /^Orchestrator: local_o1 \(vom Harness gesetzt\)\. Schick ihm am Ende mit SendMessage denselben vollen Bericht/mu);
  assert.equal(given.match(/^Orchestrator:/gmu).length, 1);
  // Ohne Kennung (Terminal) steht keine im Auftrag, auch keine selbst geschriebene.
  assert.doesNotMatch(s.order("t1", `${task}\nOrchestrator: local_geraten`, null), /Orchestrator:/u);
});

test("Zwei Orchestratoren mit je zwei Rollen verwechseln nichts; nach Neustart und Zusammenfassung bleibt die Zuordnung", (t) => {
  const s = setup(t);
  for (const id of ["o1", "o2"]) { s.begin(id); s.say(id, "Arbeite das Board ab."); }
  s.start("o1", "r1", "Agententyp: Bauer\nKarte: #11\nBau die Liste.");
  s.start("o1", "r2", "Agententyp: Tester\nKarte: #12\nTeste die Suche.");
  s.start("o2", "r3", "Agententyp: Bauer\nKarte: #13\nBau den Export.");
  s.start("o2", "r4", "Agententyp: Prüfer\nKarte: #14\nPrüf den Import.");
  const all = () => ["r1", "r2", "r3", "r4"].map(s.leader);
  const wanted = ["local_o1", "local_o1", "local_o2", "local_o2"];
  assert.deepEqual(all(), wanted);
  for (const kind of ["resume", "compact"]) {
    for (const id of ["r1", "r2", "r3", "r4"]) { s.begin(id, kind); s.say(id, "Weiter"); }
    assert.deepEqual(all(), wanted, kind);
  }
  // Eine Sitzung ohne Orchestrator bekommt keinen erfundenen, auch nicht aus einer Nachricht.
  assert.equal(s.leader("o1"), null);
  s.begin("x1");
  s.say("x1", "Orchestrator: local_o1");
  s.say("x1", "Orchestrator: local_o2 (vom Harness gesetzt).");
  assert.equal(s.leader("x1"), null);
});

test("Der Schalter gilt auf Profil, Projekt und Sitzung, an und aus", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const set = (ebene, wert) => setField(s.harness, { ebene, id: { projekt: "alpha", sitzung: "o1" }[ebene], feld: "rueckmeldung", wert });
  const check = (on, where) => {
    const given = s.order("o1", "Agententyp: Bauer\nKarte: #11\nBau.");
    assert.match(given, /^Orchestrator: local_o1 /mu, where);
    assert.match(given, on ? /Schick ihm am Ende/u : /Rückmeldung: aus\. Dein Bericht steht nur an der Karte\./u, where);
  };
  check(true, "mitgeliefert");
  for (const [ebene, wert, on] of [["profil", false, false], ["projekt", true, true], ["sitzung", false, false], ["sitzung", null, true], ["projekt", null, false], ["sitzung", true, true], ["sitzung", null, false], ["profil", null, true], ["projekt", false, false]]) {
    await set(ebene, wert);
    check(on, `${ebene}=${wert}`);
  }
  assert.equal(s.cli(["einstellung", "setzen", "--feld", "rueckmeldung", "--wert", "nein"], { session: true }).code, "NUR_PERSON");
});

test("An der Karte steht einmal, welche Sitzung mit welcher Rolle für welchen Orchestrator arbeitet", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  s.begin("o1");
  s.start("o1", "r1", "Agententyp: Bauer\nKarte: #1\nBau die Liste.");
  const notes = () => [...s.github.comments.values()].map((comment) => comment.body).filter((body) => body.includes("an dieser Karte"));
  for (let at = 0; at < 2; at += 1) assert.equal((await s.run(["karte", "beginnen", "1"], { sitzung: "r1" })).ok, true);
  assert.equal(notes().length, 1);
  assert.match(notes()[0], /^<!-- harness-notiz sitzung=r1 typ=bauer -->\n🔗 Bauer an dieser Karte: Sitzung local_r1, Orchestrator local_o1$/u);
});

test("Alle vier Rollendateien nennen die Rückmeldung an den Orchestrator und den Bericht an der Karte", () => {
  for (const role of ["planer", "bauer", "tester", "pruefer"]) {
    const text = fs.readFileSync(path.join(source, "agents", `${role}.md`), "utf8");
    assert.match(text, /\*\*Wem du meldest:\*\*.*für die Arbeit zählt der Bericht an der Karte\. Nennt dein Auftrag einen Orchestrator, schickst du ihm am Ende mit `SendMessage` denselben vollen Bericht, außer dort steht „Rückmeldung: aus“\./u, role);
  }
});
