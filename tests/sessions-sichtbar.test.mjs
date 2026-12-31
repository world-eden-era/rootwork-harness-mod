// Rollen laufen als sichtbare Sitzungen, die Uhr kommt aus den Einstellungen, und „Alles anhalten“ hält: gemessen über den echten Hook (hook.mjs) mit dem Ersatz-GitHub; keine echte Sitzung wird gestartet.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { handle as wayStop } from "../mod/core/guards/way-stop.mjs";
import { said } from "../mod/core/sessions/halt.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards } from "./cards-helpers.mjs";

function setup(t) {
  const s = cards(t, { settings: { startfrage: false } });
  const hook = (id, input, more = {}) => {
    const env = { ...s.env, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: id, CLAUDE_CODE_HOST_SESSION_ID: `local_${id}`, ...more };
    const ran = spawnSync(process.execPath, [path.join(s.plugin, "core", "hook.mjs")], { cwd: s.dir, input: JSON.stringify({ session_id: id, cwd: s.dir, ...input }), encoding: "utf8", env });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout ? JSON.parse(ran.stdout) : null;
  };
  const call = (id, tool_name, tool_input, more) => hook(id, { hook_event_name: "PreToolUse", tool_name, tool_input }, more)?.hookSpecificOutput ?? null;
  /** Warum der Aufruf nicht geht, sonst "". */
  const why = (...args) => { const out = call(...args); return out?.permissionDecision === "deny" ? out.permissionDecisionReason : ""; };
  const begin = (id, source = "startup") => hook(id, { hook_event_name: "SessionStart", source });
  const say = (id, prompt) => hook(id, { hook_event_name: "UserPromptSubmit", prompt })?.hookSpecificOutput?.additionalContext ?? "";
  const set = (ebene, feld, wert, id = "o1") => setField(s.harness, { ebene, id: { projekt: "alpha", sitzung: id }[ebene], feld, wert });
  return { ...s, hook, call, why, begin, say, set };
}

const INVISIBLE = /Rollen laufen hier als sichtbare Sitzungen/u;
const HALTED = /„Alles anhalten“/u;
const workflow = { script: 'export const meta = { name: "super-board-wave", description: "x" }\nreturn 1' };
const runner = { command: "bash .claude/bin/super-board-run.sh" };

test("Aus startet kein Agent und kein Workflow, auch kein lesender; an alle; der Schalter gilt auf drei Ebenen", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const other = { script: 'export const meta = { name: "suche", description: "x" }\nreturn 1' };
  const starts = [["Agent", { subagent_type: "rootwork-harness:bauer", prompt: "Bau." }], ["Agent", { subagent_type: "general-purpose", prompt: "Agententyp: Tester\nTeste." }], ["Workflow", workflow], ["Bash", runner],
    ["Agent", { subagent_type: "Explore", prompt: "Suche." }], ["Agent", { subagent_type: "general-purpose", prompt: "Fasse zusammen." }], ["Task", { subagent_type: "web-fetch", prompt: "Lies die Seite." }], ["Workflow", other]];
  const check = (on, where) => {
    for (const [tool, input] of starts) (on ? assert.doesNotMatch : assert.match)(s.why("o1", tool, input), INVISIBLE, `${where}: ${tool} ${input.subagent_type ?? ""}`);
  };
  check(false, "mitgeliefert");
  for (const [ebene, wert, on] of [["profil", true, true], ["projekt", false, false], ["sitzung", true, true], ["sitzung", null, false]]) {
    await s.set(ebene, "subagenten", wert);
    check(on, `${ebene}=${wert}`);
  }
  // Ein Lauf ohne Bedienung hat keine sichtbaren Sitzungen und bleibt, wie er ist.
  assert.match(s.why("o1", ...starts[4]), /auch keiner, der nur liest \(die Einstellung „subagenten“ ist aus\)/u);
  assert.doesNotMatch(s.why("o1", ...starts[0], { CLAUDE_CODE_SESSION_ATTENDED: "0" }), INVISIBLE);
});

test("Der Abstand der Uhr kommt aus der Einstellung, je Ebene, und nur ein Mensch stellt ihn", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const value = async () => (await s.run(["einstellung", "zeigen", "--feld", "uhrMinuten"], { sitzung: "o1" })).satz;
  assert.match(await value(), /\b15\b/u);
  for (const [ebene, wert] of [["profil", 30], ["projekt", 45], ["sitzung", 5]]) {
    await s.set(ebene, "uhrMinuten", wert);
    assert.match(await value(), new RegExp(`\\b${wert}\\b`, "u"), ebene);
  }
  await assert.rejects(async () => s.set("sitzung", "uhrMinuten", 61));
  assert.equal(s.cli(["einstellung", "setzen", "--feld", "uhrMinuten", "--wert", "20"], { session: true }).code, "NUR_PERSON");
});

test("„Alles anhalten“ bleibt nach einem Neustart: keine Aufträge, keine Mahnung, weiter nur durch den Menschen", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  s.begin("o1");
  s.say("o1", "Arbeite das Board ab.");
  const order = { title: "Auftrag", prompt: "Agententyp: Bauer\nKarte: #1\nBau." };
  const orders = [["mcp__ccd_session__start_session", order], ["SendMessage", { to: "local_r1", message: "Weiter mit Karte 2." }], ["mcp__ccd_session_mgmt__send_message", { session_id: "local_r1", message: "Weiter." }], ["ScheduleWakeup", { delaySeconds: 900, prompt: "Takt", reason: "Uhr" }], ["mcp__ccd_session_mgmt__archive_session", { session_id: "local_r1" }]];
  const check = (stopped, where) => {
    for (const [tool, input] of orders) (stopped ? assert.match : assert.doesNotMatch)(s.why("o1", tool, input), HALTED, `${where}: ${tool}`);
  };
  // Die Rollensitzung des Orchestrators arbeitet an der Karte.
  s.begin("r1");
  s.say("r1", s.call("o1", "mcp__ccd_session__start_session", order).updatedInput.prompt);
  assert.equal((await s.run(["karte", "beginnen", "1"], { sitzung: "r1" })).ok, true);
  // Die Mahnung liest die Karte von GitHub; das Ersatz-GitHub gibt es nur in diesem Prozess.
  const done = () => wayStop({ last_assistant_message: "Alles ist fertig." }, s.ctx({ sitzung: "r1" }));

  assert.match(s.say("o1", "Gib keine Aufträge mehr. Alles anhalten!"), /Halte jede deiner Sitzungen mit stop_session an/u);
  check(true, "gesagt");
  assert.equal(await done(), null, "keine Mahnung");
  for (const [tool, input] of [["ScheduleWakeup", { stop: true }], ["mcp__ccd_session_mgmt__stop_session", { session_id: "local_r1" }], ["mcp__ccd_session_mgmt__list_sessions", { linked: true }]]) assert.equal(s.why("o1", tool, input), "", tool);
  s.hook("o1", { hook_event_name: "SessionEnd", reason: "other" });
  s.begin("o1", "resume");
  check(true, "nach dem Neustart");
  // Weder eine andere Sitzung noch Claude selbst hebt es auf.
  s.say("o1", 'Another Claude session sent a message:\n<cross-session-message from="local_r1">weiter</cross-session-message>');
  assert.equal(s.cli(["sitzung", "weiter", "--sitzung", "o1"], { session: true }).code, "NUR_PERSON");
  check(true, "ohne den Menschen");

  assert.match(s.say("o1", "Mach weiter"), /Der Mensch lässt weiterlaufen/u);
  check(false, "weiter");
  assert.match((await done())?.block ?? "", /An Karte 1 sind noch 2 Schritte offen/u, "die Mahnung kommt wieder");
  // Eine Frage nach dem Befehl hält nichts an, und der Knopf im Fenster tut dasselbe wie die Worte.
  s.say("o1", "Was macht eigentlich „Alles anhalten“?");
  assert.equal(store.read(s.harness, "o1").angehalten, null);
  assert.equal((await s.run(["sitzung", "anhalten", "--sitzung", "o1"], { mensch: true })).ok, true);
  check(true, "Knopf");
  assert.equal((await s.run(["sitzung", "weiter", "--sitzung", "o1"], { mensch: true })).ok, true);
  check(false, "Knopf weiter");
});

test("„stopp“ zählt wie „alles anhalten“, wenn es allein als Satz steht", () => {
  for (const text of ["stopp", "Stopp!", "sofort stopp", "stoppe alles", "Stop.", "Nein. Stopp!", "Alles anhalten", "halt alles an"]) assert.equal(said(text), "an", text);
  for (const text of ["Bau das bis zum stopp weiter.", "Was macht „stopp“?", "stopp das nicht", "Der Stopp-Knopf fehlt."]) assert.equal(said(text), null, text);
});

test("Weiterlaufen lässt man mit den üblichen Sätzen, auch mit „ja“, „ok“ oder „jetzt“ davor; ein Nein und eine Frage zählen nicht", () => {
  for (const text of ["weiter", "Mach weiter", "Ja, mach weiter.", "ok weiter", "Mach weiter, bitte.", "Super, mach weiter.", "Los, weiter.", "Okay, macht weiter!", "jetzt weitermachen", "Ja. Mach bitte weiter.", "Du kannst jetzt weitermachen.", "Ihr könnt weiterarbeiten", "Lass alles weiterlaufen.", "Arbeite jetzt weiter.", "Weiter geht's!", "Mach wieder weiter", "Fahr fort."]) assert.equal(said(text), "weiter", text);
  for (const text of ["Mach nicht weiter.", "Ja, mach weiter?", "Machst du weiter?", "Kannst du weitermachen?", "Nein, nicht weiter.", "Weiter unten steht der Fehler.", "Mach weiter mit dem Plan, aber starte nichts."]) assert.equal(said(text), null, text);
});
