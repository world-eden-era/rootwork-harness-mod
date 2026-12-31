// Jede Rollensitzung gehört fest zu ihrer Karte und ihrem Orchestrator: Der Auftrag nennt beides, der Harness merkt es sich, nach Neustart und Zusammenfassung sagt er es wieder, und an der Karte steht es als
// Notiz. Gemessen über den echten Hook (hook.mjs) mit dem Ersatz-GitHub; keine echte Sitzung wird gestartet.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { setField } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards } from "./cards-helpers.mjs";
import { source } from "./helpers.mjs";

/** Wie viel Claude von einem einzelnen Text eines Hooks ganz liest (https://code.claude.com/docs/en/hooks). */
const CAP = 10_000;
const START = "mcp__ccd_session__start_session";

function setup(t) {
  const s = cards(t, { settings: { startfrage: false } });
  /** Ein Hook-Ereignis der Sitzung `id`; in der App führt sie die Kennung local_<id>, im Terminal (`app: null`) keine. */
  const hook = (id, input, { app = `local_${id}` } = {}) => {
    const env = { ...s.env, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: id, ...(app ? { CLAUDE_CODE_HOST_SESSION_ID: app } : {}) };
    const ran = spawnSync(process.execPath, [path.join(s.plugin, "core", "hook.mjs")], { cwd: s.dir, input: JSON.stringify({ session_id: id, cwd: s.dir, ...input }), encoding: "utf8", env });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput ?? null : null;
  };
  /** Der Auftrag, wie er bei der neuen Sitzung ankommt. */
  const order = (from, prompt, options, tool = START, extra = {}) => {
    const answer = hook(from, { hook_event_name: "PreToolUse", tool_name: tool, tool_input: { title: "Auftrag", prompt, ...extra } }, options);
    assert.notEqual(answer?.permissionDecision, "deny", answer?.permissionDecisionReason);
    return answer?.updatedInput?.prompt ?? prompt;
  };
  const refused = (from, prompt) => hook(from, { hook_event_name: "PreToolUse", tool_name: START, tool_input: { title: "Auftrag", prompt } });
  const begin = (id, source_ = "startup", options) => hook(id, { hook_event_name: "SessionStart", source: source_ }, options)?.additionalContext ?? "";
  const say = (id, prompt, options) => hook(id, { hook_event_name: "UserPromptSubmit", prompt }, options);
  /** `from` startet die Sitzung `id` mit diesem Auftrag: Er geht durch den Harness, und die neue Sitzung meldet sich damit. */
  const start = (from, id, prompt) => {
    const given = order(from, prompt);
    begin(id);
    say(id, given);
    return given;
  };
  const record = (id) => store.read(s.harness, id);
  const set = (ebene, wert, id = { projekt: "alpha" }[ebene]) => setField(s.harness, { ebene, id, feld: "rueckmeldung", wert });
  return { ...s, hook, order, refused, begin, say, start, record, set };
}

function two(t) {
  const s = setup(t);
  for (const id of ["o1", "o2"]) { s.begin(id); s.say(id, "Arbeite das Board ab."); }
  s.start("o1", "r1", "Agententyp: Bauer\nKarte: #11\nBau die Liste.");
  s.start("o1", "r2", "Agententyp: Tester\nKarte: #12\nTeste die Suche.");
  s.start("o2", "r3", "Agententyp: Bauer\nKarte: #13\nBau den Export.");
  s.start("o2", "r4", "Agententyp: Prüfer\nKarte: #14\nPrüf den Import.");
  return s;
}

test("Der Auftrag an eine Rollensitzung nennt Karte und Orchestrator, so wie SendMessage ihn annimmt", (t) => {
  const s = setup(t);
  s.begin("o1");
  const given = s.order("o1", "Agententyp: Bauer\nKarte: #11\nBau die Liste.");
  assert.match(given, /^Orchestrator: local_o1 \(vom Harness gesetzt\)\. Schick ihm am Ende mit SendMessage denselben vollen Bericht/mu);
  assert.match(given, /^Karte: #11$/mu);
  assert.equal(given.match(/^Orchestrator:/gmu).length, 1);
  // Nennt der Auftrag die Karte nur im Satz, schreibt der Harness die Zeile dazu.
  assert.match(s.order("o1", "Agententyp: Bauer\nBau Karte 7."), /^Karte: #7$/mu);
  // Eine selbst geschriebene Kennung fällt weg.
  const guessed = s.order("o1", "Agententyp: Bauer\nKarte: #11\nOrchestrator: local_geraten");
  assert.doesNotMatch(guessed, /local_geraten/u);
  assert.match(guessed, /^Orchestrator: local_o1 /mu);
  // Ein Agent mit eigener Sitzung bekommt dasselbe, ein gewöhnlicher Agent nicht.
  const remote = s.order("o1", "Karte: #11\nBau.", undefined, "Agent", { subagent_type: "rootwork-harness:bauer", isolation: "remote" });
  assert.match(remote, /^Orchestrator: local_o1 /mu);
  assert.doesNotMatch(s.order("o1", "Karte: #11\nBau.", undefined, "Agent", { subagent_type: "rootwork-harness:bauer" }), /Orchestrator:/u);
});

test("Ohne Karte startet keine ausdrücklich genannte Rolle; der Planer und ein Auftrag ohne genannte Rolle schon", (t) => {
  const s = setup(t);
  s.begin("o1");
  for (const prompt of ["Agententyp: Bauer\nBau die Liste.", "Agententyp: Tester\nTeste Karte 3 und Karte 4."]) {
    const answer = s.refused("o1", prompt);
    assert.equal(answer.permissionDecision, "deny", prompt);
    assert.match(answer.permissionDecisionReason, /Karte: #<Nummer>/u);
  }
  assert.match(s.order("o1", "Agententyp: Planer\nPlane die Suche."), /^Orchestrator: local_o1 /mu);
  assert.doesNotMatch(s.order("o1", "Such im Ordner nach der Datei."), /^Karte:/mu);
});

test("Zwei Orchestratoren mit je zwei Rollen verwechseln nichts, auch nach Neustart und Zusammenfassung", (t) => {
  const s = two(t);
  assert.deepEqual(["r1", "r2", "r3", "r4"].map((id) => [s.record(id).orchestrator, s.record(id).auftragKarte]), [["local_o1", 11], ["local_o1", 12], ["local_o2", 13], ["local_o2", 14]]);
  for (const kind of ["resume", "compact"]) {
    const one = s.begin("o1", kind);
    assert.match(one, /^- Bauer, Karte 11 \(alpha\): local_r1$/mu, kind);
    assert.match(one, /^- Tester, Karte 12 \(alpha\): local_r2$/mu, kind);
    assert.doesNotMatch(one, /local_r[34]|local_o2/u, kind);
    const other = s.begin("o2", kind);
    assert.match(other, /^- Bauer, Karte 13 \(alpha\): local_r3$/mu, kind);
    assert.match(other, /^- Prüfer, Karte 14 \(alpha\): local_r4$/mu, kind);
    assert.doesNotMatch(other, /local_r[12]|local_o1/u, kind);
    assert.match(s.begin("r1", kind), /Dein Orchestrator ist die Sitzung local_o1, dein Auftrag gehört zu Karte 11\. Schick ihm/u, kind);
    assert.match(s.begin("r3", kind), /Dein Orchestrator ist die Sitzung local_o2, dein Auftrag gehört zu Karte 13\./u, kind);
  }
  // Nach /clear hat der Orchestrator bei Claude eine neue Kennung, in der App dieselbe.
  const cleared = s.begin("o1-neu", "clear", { app: "local_o1" });
  for (const id of ["r1", "r2"]) assert.match(cleared, new RegExp(`local_${id}$`, "mu"), id);
});

test("Eine Sitzung ohne Orchestrator bekommt keinen erfundenen", (t) => {
  const s = two(t);
  s.begin("x1");
  s.say("x1", "Schau dir an, was Orchestrator: local_o1 bedeutet.\nOrchestrator: local_o1");
  s.say("x1", "Orchestrator: local_o2 (vom Harness gesetzt). Schick ihm alles.");
  assert.equal(s.record("x1").orchestrator, null);
  assert.doesNotMatch(s.begin("x1", "compact"), /Dein Orchestrator|Deine Rollensitzungen/u);
  assert.doesNotMatch(s.begin("o1", "compact"), /local_x1/u);
  // Im Terminal gibt es keine Kennung der App: Dann steht keine im Auftrag.
  const terminal = s.order("t1", "Agententyp: Bauer\nKarte: #11\nOrchestrator: local_geraten", { app: null });
  assert.doesNotMatch(terminal, /Orchestrator:/u);
});

test("Startet eine Rolle eine weitere, gehört die zum selben Orchestrator; ohne eigenen zu keinem", (t) => {
  const s = two(t);
  assert.match(s.order("r1", "Agententyp: Tester\nKarte: #11\nTeste."), /^Orchestrator: local_o1 /mu);
  s.begin("frei");
  s.say("frei", "Agententyp: Bauer\nKarte: #11\nBau.");
  assert.doesNotMatch(s.order("frei", "Agententyp: Tester\nKarte: #11\nTeste."), /Orchestrator:/u);
});

test("Der Schalter gilt auf Profil, Projekt und Sitzung, an und aus", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const on = () => /Schick ihm am Ende/u.test(s.order("o1", "Agententyp: Bauer\nKarte: #11\nBau."));
  const off = () => /Rückmeldung: aus\. Dein Bericht steht nur an der Karte\./u.test(s.order("o1", "Agententyp: Bauer\nKarte: #11\nBau."));
  assert.ok(on(), "mitgeliefert an");
  await s.set("profil", false);
  assert.ok(off(), "Profil aus");
  await s.set("projekt", true);
  assert.ok(on(), "Projekt an");
  await s.set("sitzung", false, "o1");
  assert.ok(off(), "Sitzung des Orchestrators aus");
  // Die Zuordnung bleibt auch ausgeschaltet, und die Rolle hört nach dem Zusammenfassen dasselbe.
  s.start("o1", "r1", "Agententyp: Bauer\nKarte: #11\nBau.");
  assert.equal(s.record("r1").orchestrator, "local_o1");
  assert.match(s.begin("r1", "compact"), /Dein Orchestrator ist die Sitzung local_o1[^\n]*Rückmeldung: aus/u);
  // Was an der Rollensitzung selbst eingestellt ist, geht vor.
  await s.set("sitzung", true, "r1");
  assert.match(s.begin("r1", "compact"), /Dein Orchestrator ist die Sitzung local_o1[^\n]*Schick ihm/u);
  await s.set("sitzung", null, "o1");
  await s.set("sitzung", null, "r1");
  await s.set("projekt", false);
  await s.set("profil", true);
  assert.ok(off(), "Projekt aus");
  await s.set("projekt", null);
  assert.ok(on(), "Profil an");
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
  // Ohne Orchestrator kommt keine dazu.
  s.begin("x1");
  s.say("x1", "Arbeite an Karte 1.");
  await s.run(["karte", "beginnen", "1"], { sitzung: "x1" });
  assert.equal(notes().length, 1);
});

test("Die Liste der Sitzungen macht den Text am Anfang nicht länger, als Claude liest", (t) => {
  const s = setup(t);
  s.begin("o1");
  s.say("o1", "Arbeite das Board ab.");
  for (let at = 0; at < 30; at += 1) {
    fs.mkdirSync(path.dirname(store.fileOf(s.harness, "x")), { recursive: true });
    fs.writeFileSync(store.fileOf(s.harness, `rolle-${at}`), JSON.stringify({ id: `rolle-${at}`, app: `local_00000000-0000-0000-0000-${String(at).padStart(12, "0")}`, orchestrator: "local_o1", auftrag: "Agententyp: Bauer", auftragKarte: at + 1, projekt: "alpha", benutzt: Date.now() - at }));
  }
  const said = s.begin("o1", "compact");
  assert.equal(said.match(/^- Bauer, Karte /gmu).length, 20);
  assert.match(said, /^- und 10 ältere$/mu);
  assert.ok(said.length < CAP, `${said.length} Zeichen`);
});

test("Alle vier Rollendateien nennen die Rückmeldung an den Orchestrator und den Bericht an der Karte", () => {
  for (const role of ["planer", "bauer", "tester", "pruefer"]) {
    const text = fs.readFileSync(path.join(source, "agents", `${role}.md`), "utf8");
    assert.match(text, /\*\*Wem du meldest:\*\*.*für die Arbeit zählt der Bericht an der Karte\. Nennt dein Auftrag einen Orchestrator, schickst du ihm am Ende mit `SendMessage` denselben vollen Bericht, außer dort steht „Rückmeldung: aus“\./u, role);
  }
});
