// Stillstand, Auftragszweig, „Zweige hochladen“ und die Uhr nach einem Neustart: gemessen über den echten Hook (hook.mjs) mit dem Ersatz-GitHub und Wegwerf-Repos; nichts wird hochgeladen.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { handle as release } from "../mod/core/guards/release.mjs";
import { effective, readSettings, setField } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards } from "./cards-helpers.mjs";
import { protocol, said } from "./guards-helpers.mjs";
import { git, write } from "./helpers.mjs";

function setup(t, settings = {}) {
  const s = cards(t, { settings: { startfrage: false, ...settings } });
  const hook = (id, input) => {
    const env = { ...s.env, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: id, CLAUDE_CODE_HOST_SESSION_ID: `local_${id}` };
    const ran = spawnSync(process.execPath, [path.join(s.plugin, "core", "hook.mjs")], { cwd: s.dir, input: JSON.stringify({ session_id: id, cwd: s.dir, ...input }), encoding: "utf8", env });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout ? JSON.parse(ran.stdout) : null;
  };
  const call = (id, tool_name, tool_input) => hook(id, { hook_event_name: "PreToolUse", tool_name, tool_input })?.hookSpecificOutput ?? null;
  /** Warum der Aufruf nicht geht, sonst "". */
  const why = (...args) => { const out = call(...args); return out?.permissionDecision === "deny" ? out.permissionDecisionReason : ""; };
  const begin = (id, source = "startup") => hook(id, { hook_event_name: "SessionStart", source })?.hookSpecificOutput?.additionalContext ?? "";
  const say = (id, prompt) => hook(id, { hook_event_name: "UserPromptSubmit", prompt });
  const set = (ebene, feld, wert) => setField(s.harness, { ebene, id: { projekt: "alpha", sitzung: "o1" }[ebene], feld, wert });
  return { ...s, hook, call, why, begin, say, set };
}

/** Ein Orchestrator „o1“ mit einer Rollensitzung „r1“, die an Karte 1 arbeitet. */
async function leading(t, settings) {
  const s = setup(t, settings);
  await s.run(s.karte());
  await s.frei();
  s.begin("o1");
  s.say("o1", "Arbeite das Board ab.");
  const order = { title: "Auftrag", prompt: "Agententyp: Bauer\nKarte: #1\nBau." };
  const sent = s.call("o1", "mcp__ccd_session__start_session", order).updatedInput.prompt;
  s.begin("r1");
  s.say("r1", sent);
  assert.equal((await s.run(["karte", "beginnen", "1"], { sitzung: "r1" })).ok, true);
  return s;
}

test("„Minuten ohne Fortschritt“ (30) und „Anstöße“ (3): je auf Profil, Projekt und Sitzung, nur der Mensch stellt sie", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const value = async (feld) => (await s.run(["einstellung", "zeigen", "--feld", feld], { sitzung: "o1" })).satz;
  for (const [feld, mitgeliefert, werte, zuViel] of [["stillMinuten", 30, [45, 60, 10], 1441], ["anstoesse", 3, [4, 5, 1], 21]]) {
    const is = async (wert, where) => assert.match(await value(feld), new RegExp(`\\b${wert}\\b`, "u"), where);
    await is(mitgeliefert, feld);
    for (const [ebene, wert] of [["profil", werte[0]], ["projekt", werte[1]], ["sitzung", werte[2]]]) {
      await s.set(ebene, feld, wert);
      await is(wert, `${feld} ${ebene}`);
    }
    await assert.rejects(async () => s.set("sitzung", feld, zuViel));
    assert.equal(s.cli(["einstellung", "setzen", "--feld", feld, "--wert", "2"], { session: true }).code, "NUR_PERSON", feld);
  }
  // Dieselbe Zahl gilt für die Anzeige: Ab ihr ist die Sitzung still.
  assert.equal(store.quietLimit(readSettings(s.harness), { id: "o1", projekt: "alpha" }), 10 * 60000);
});

test("Wer „live.stillMinuten“ gestellt hatte, behält die Zahl als „Minuten ohne Fortschritt“", (t) => {
  const s = setup(t, { live: { stillMinuten: 90 }, profile: [{ id: "firma", name: "Firma", dienste: {}, werte: { ready: "person" } }] });
  const settings = readSettings(s.harness);
  for (const target of [{}, { profil: "firma" }]) assert.equal(effective(settings, target, "stillMinuten").wert, 90);
  assert.equal(settings.live.stillMinuten, undefined);
});

test("In den Auftragszweig zusammenführen und ihn hochladen geht ohne Rückfrage, nach main nur mit dem Schalter", async (t) => {
  const s = setup(t, { projekte: { alpha: { arbeitsweg: "erweitert" } } });
  await s.run(s.karte());
  await s.frei();
  s.begin("o1");
  s.say("o1", "Arbeite das Board ab.");
  git(s.dir, "checkout", "-q", "-b", "auftrag/karte-1");
  git(s.dir, "checkout", "-q", "-b", "karte-2");
  write(path.join(s.dir, "liste.txt"), "sortiert\n");
  git(s.dir, "add", "-A");
  git(s.dir, "commit", "-q", "-m", "Liste sortiert");
  git(s.dir, "checkout", "-q", "auftrag/karte-1");

  for (const command of ["git merge --no-ff karte-2", "git push -u origin auftrag/karte-1", "git push -u origin karte-2"]) assert.equal(s.why("o1", "Bash", { command }), "", command);
  assert.notEqual(s.why("o1", "Bash", { command: "git push origin auftrag/karte-1:main" }), "");

  const transcript = path.join(s.base, "o1.jsonl");
  protocol(transcript, said("Arbeite das Board ab."));
  const main = () => release({ tool_name: "Bash", tool_input: { command: "git push origin auftrag/karte-1:main" }, transcript_path: transcript }, s.ctx({ sitzung: "o1" }));
  assert.match((await main())?.block ?? "", /main/u);
  await s.set("profil", "nachMain", true);
  assert.equal(await main(), null);
});

test("Den geprüften Pull Request darf der Orchestrator mit dem Schalter selbst zusammenführen, ohne ihn nicht", async (t) => {
  const s = setup(t, { projekte: { alpha: { arbeitsweg: "software" } } });
  await s.run(s.karte());
  await s.frei();
  s.begin("o1");
  s.say("o1", "Arbeite das Board ab.");
  const merge = () => s.why("o1", "Bash", { command: "gh pr merge 5 --squash" });
  assert.match(merge(), /main/u);
  await s.set("profil", "nachMain", true);
  assert.equal(merge(), "");
});

test("„Zweige hochladen“ ist mitgeliefert an; wer es ausstellt, behält aus, und main bleibt davon unberührt", async (t) => {
  const s = setup(t);
  s.begin("o1");
  const transcript = path.join(s.base, "o1.jsonl");
  protocol(transcript, said("Schau dir den Stand an."));
  const push = (refs) => release({ tool_name: "Bash", tool_input: { command: `git push -u origin ${refs}` }, transcript_path: transcript }, s.ctx({ sitzung: "o1" }));
  git(s.dir, "branch", "karte-2");
  git(s.dir, "branch", "auftrag/karte-1");
  for (const branch of ["karte-2", "auftrag/karte-1"]) assert.equal(await push(branch), null, branch);
  assert.notEqual(await push("karte-2:main"), null, "main braucht weiter seinen Schalter");

  await s.set("profil", "zweigeHochladen", false);
  for (const branch of ["karte-2", "auftrag/karte-1"]) assert.match((await push(branch))?.block ?? "", /„Zweige hochladen“ aus ist/u, branch);
  assert.equal(effective(readSettings(s.harness), {}, "zweigeHochladen").wert, false);
});

test("Nach einem Neustart sagt der Harness dem Orchestrator mit offenen Karten, dass er die Uhr neu stellt; angehalten nicht", async (t) => {
  const s = await leading(t);
  const HINT = /Stell deine Uhr neu \(ScheduleWakeup, in 15 Minuten\)/u;
  assert.match(s.begin("o1", "resume"), HINT);
  assert.doesNotMatch(s.begin("o1", "compact"), HINT, "nach einer Zusammenfassung läuft derselbe Prozess weiter");
  assert.doesNotMatch(s.begin("r1", "resume"), HINT, "eine Rollensitzung hat keine Uhr");
  assert.doesNotMatch(s.begin("x1", "resume"), HINT, "eine gewöhnliche Sitzung auch nicht");

  s.say("o1", "Alles anhalten!");
  assert.doesNotMatch(s.begin("o1", "resume"), HINT);
  s.say("o1", "Mach weiter");
  assert.match(s.begin("o1", "resume"), HINT);

  // Ist die Karte abgeschlossen, gibt es nichts mehr zu wecken.
  await store.update(s.harness, "r1", (record) => { for (const card of store.cardsOf(record)) store.closeCard(record, card); });
  assert.doesNotMatch(s.begin("o1", "resume"), HINT);
});

test("„Live“ bekommt beim Orchestrator die Zeit des nächsten Weckrufs, sonst „keiner gestellt“", async (t) => {
  const s = await leading(t);
  const uhr = async (sitzung) => (await s.run(["fenster", "lokal"], { sitzung, mensch: false })).daten.uhr;
  assert.deepEqual(await uhr("o1"), { weckruf: null });
  const before = Date.now();
  assert.equal(s.why("o1", "ScheduleWakeup", { delaySeconds: 900, prompt: "Takt", reason: "Uhr" }), "");
  const { weckruf } = await uhr("o1");
  assert.ok(weckruf >= before + 900000 && weckruf <= Date.now() + 900000, String(weckruf));
  s.why("o1", "ScheduleWakeup", { stop: true });
  assert.deepEqual(await uhr("o1"), { weckruf: null });
  // Der Weckruf gehört zum Prozess: Nach dem Neustart steht keiner mehr.
  s.why("o1", "ScheduleWakeup", { delaySeconds: 900, prompt: "Takt", reason: "Uhr" });
  s.begin("o1", "resume");
  assert.deepEqual(await uhr("o1"), { weckruf: null });
  assert.equal(await uhr("r1"), null, "bei einer Rollensitzung steht nichts");
});

test("Ein ausgefallener Weckruf: Der Orchestrator wird angestoßen, nicht doppelt, höchstens so oft wie „Anstöße“, und angehalten nie", async (t) => {
  const s = await leading(t);
  /** Der Mod ruft es mit der Kennung seiner eigenen Sitzung, auch in der des Orchestrators selbst. */
  const wecken = async (sitzung = "o1") => (await s.run(["sitzung", "wecken"], { sitzung, mensch: false })).daten.faellig;
  const uhr = async () => (await s.run(["fenster", "lokal"], { sitzung: "o1", mensch: false })).daten.uhr;
  const spaeter = (change) => store.update(s.harness, "o1", change, { selbst: false });
  const verpasst = () => spaeter((record) => { record.weckruf = Date.now() - 20 * 60_000; record.benutzt = record.weckruf; if (record.angestossen) record.angestossen = { ...record.angestossen, weckruf: record.weckruf, zeit: 0 }; });
  s.why("o1", "ScheduleWakeup", { delaySeconds: 900, prompt: "Takt", reason: "Uhr" });
  assert.deepEqual(await wecken(), [], "die Zeit ist noch nicht da");

  await verpasst();
  assert.ok((await uhr()).ausgefallen, "im Fenster steht es");
  const [first, ...rest] = await wecken();
  assert.deepEqual([first.sitzung, first.app, rest.length], ["o1", "local_o1", 0]);
  assert.match(first.satz, /Weckruf ist ausgefallen/u);
  assert.deepEqual(await wecken(), [], "nicht gleich noch einmal");

  await s.set("projekt", "anstoesse", 1);
  await spaeter((record) => { record.angestossen.zeit = 0; });
  assert.deepEqual(await wecken(), [], "die Zahl der Anstöße ist erreicht");

  await s.set("projekt", "anstoesse", 3);
  s.say("o1", "Alles anhalten!");
  await verpasst();
  assert.deepEqual(await wecken(), []);
});

test("Hält der Mensch den Orchestrator an, startet auch seine Rollensitzung nichts Neues", async (t) => {
  const s = await leading(t);
  s.say("o1", "Alles anhalten!");
  assert.match(s.why("r1", "mcp__ccd_session__start_session", { title: "x", prompt: "y" }), /Angehalten/u);
  s.say("o1", "Mach weiter, bitte.");
  assert.doesNotMatch(s.why("r1", "mcp__ccd_session__start_session", { title: "x", prompt: "y" }), /Angehalten/u);
});

test("Mit Model Router geht eine weitere Karte nur an eine Bauer-Sitzung derselben Stufe; gibt es eine passende, nennt der Harness sie", async (t) => {
  const s = await leading(t);
  const send = (karte, stufe = "") => s.why("o1", "SendMessage", { to: "local_r1", message: `Agententyp: Bauer${stufe}\nKarte: #${karte}\nBau.` });
  await s.set("sitzung", "modelRouter", true);
  assert.equal(send(2), "", "gleiche Stufe geht an dieselbe Sitzung");
  assert.match(send(2, " (schwer)"), /Stufe schwer, diese Sitzung läuft mit der Stufe mittel\. Starte für sie eine Bauer-Sitzung/u);
  assert.equal(send(1, " (schwer)"), "", "ein Befund zur selben Karte geht immer");

  const sent = s.call("o1", "mcp__ccd_session__start_session", { title: "Schwer", prompt: "Agententyp: Bauer (schwer)\nKarte: #3\nBau." }).updatedInput.prompt;
  s.begin("r2");
  s.say("r2", sent);
  assert.match(send(2, " (schwer)"), /Schick sie an eine Bauer-Sitzung ihrer Stufe: local_r2\./u);
  await s.set("sitzung", "modelRouter", false);
  assert.equal(send(2, " (schwer)"), "");
});
