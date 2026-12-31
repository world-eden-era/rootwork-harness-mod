// Die feste Antwortform: ganz am Anfang jeder Sitzung, nach jedem Zusammenfassen und in jedem Auftrag an eine eigene Sitzung, in Stichpunkten bei jeder Nachricht; alles hinter dem Schalter „Antwortform“.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { setField } from "../mod/core/lib/settings.mjs";
import { ruleCount, rules } from "../mod/core/rules/text.mjs";
import { BLOCK, EACH, FORM, makeHarness, POINTS, read, source } from "./helpers.mjs";

/** Wie viel Claude von einem einzelnen Text eines Hooks ganz liest (https://code.claude.com/docs/en/hooks). */
const CAP = 10_000;
const HOOKS = read(path.join(source, "hooks", "hooks.json")).hooks;

function setup(t) {
  const h = makeHarness(t, { settings: { startfrage: false } });
  const dir = path.join(h.harness, "user-projects", "app");
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  /** Alle Aufrufe, die hooks.json für dieses Ereignis bestellt, wie Claude sie startet; je Antwort ihr Text. */
  const texts = (input, cwd = dir) => HOOKS[input.hook_event_name].flatMap((entry) => entry.hooks).map(({ command }) => {
    const args = command.split(/\/core\/hook\.mjs"/u)[1].trim().split(" ").filter(Boolean);
    const ran = spawnSync(process.execPath, [path.join(h.plugin, "core", "hook.mjs"), ...args], { cwd, input: JSON.stringify({ session_id: "s-1", cwd, ...input }), encoding: "utf8", env: h.env });
    return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput?.additionalContext ?? "" : "";
  }).filter(Boolean);
  const start = (source_ = "startup") => texts({ hook_event_name: "SessionStart", source: source_ });
  const say = () => texts({ hook_event_name: "UserPromptSubmit", prompt: "Weiter" }).join("\n\n");
  const agent = (agent_type, extra = {}) => texts({ hook_event_name: "SubagentStart", agent_id: "a-1", agent_type, ...extra });
  const order = (given, tool_name = "mcp__ccd_session__start_session") => h.hook({ hook_event_name: "PreToolUse", tool_name, tool_input: given }, { cwd: dir })?.hookSpecificOutput?.updatedInput?.prompt ?? given.prompt;
  const set = (ebene, wert) => setField(h.harness, { ebene, id: { projekt: "app", sitzung: "s-1" }[ebene], feld: "antwortform", wert });
  return { ...h, dir, start, say, agent, order, set };
}

test("Die Regeldatei: jede Regel hat ein Stichwort, die Stichpunkte sind genau diese, dazu je ein Beispiel für Frage, Bericht und Entscheidung", () => {
  const marked = [...FORM.matchAll(/^- \*\*(.+?)\*\* \S/gmu)].map(([, words]) => `- ${words}`);
  assert.equal(marked.length, ruleCount(FORM), "keine Regel ohne Stichwort und Erklärung");
  assert.equal(POINTS, ["# Antwortform in Stichpunkten", ...marked].join("\n"));
  assert.ok(POINTS.length < FORM.length / 3, "die Stichpunkte sind kurz");
  for (const example of [/^Frage „.+“:\r?\n\r?\n> /mu, /^> Bericht: /mu, /^> Entscheidung: /mu, /^> Geprüft gegen: /mu, /^> Ich empfehle.+weil /mu]) assert.match(FORM, example);
  assert.ok(FORM.length < CAP);
});

test("Am Anfang der Sitzung und nach dem Zusammenfassen kommt die ganze Form als eigener Text, der unter der Grenze bleibt", (t) => {
  const s = setup(t);
  for (const kind of ["startup", "resume", "clear", "compact"]) {
    const said = s.start(kind);
    assert.equal(said.filter((text) => text === FORM).length, 1, kind);
    assert.ok(said.every((text) => text.length < CAP), kind);
    assert.equal(said.length, 2, `${kind}: die Form kommt nicht noch einmal in einem anderen Text mit`);
  }
});

test("Bei jeder Nachricht kommen nach dem Regelblock nur die Stichpunkte", (t) => {
  const s = setup(t);
  s.start();
  s.say();
  assert.equal(s.say(), EACH);
  assert.equal(EACH, `${BLOCK}\n\n${POINTS}`);
  assert.doesNotMatch(EACH, /## Beispiele/u);
});

test("Ein Agent, der arbeitet, bekommt die ganze Form beim Start und nach dem Zusammenfassen; wer nur liest, nicht", (t) => {
  const s = setup(t);
  for (const kind of ["rootwork-harness:bauer", "rootwork-harness:pruefer", "general-purpose", "workflow-subagent"]) {
    const said = s.agent(kind);
    assert.equal(said.filter((text) => text === FORM).length, 1, kind);
    assert.ok(said.every((text) => text.length < CAP), kind);
  }
  assert.ok(s.start("compact").length);
  const again = s.agent("rootwork-harness:bauer", { hook_event_name: "SessionStart", source: "compact" });
  assert.equal(again.filter((text) => text === FORM).length, 1);
  for (const kind of ["Explore", "Plan", "web-fetch"]) assert.ok(!s.agent(kind).join("").includes("Antwortform"), kind);
});

test("Der Auftrag an eine eigene Sitzung trägt die ganze Form, und zwar einmal", (t) => {
  const s = setup(t);
  const task = "Teste die Anmeldung.\nAgententyp: Tester\nKarte: #3";
  for (const extra of [{}, { context: "fork" }, { target: "cloud" }]) assert.equal(s.order({ prompt: task, ...extra }), `${task}\n\n${FORM}`);
  // Ohne Typzeile setzt der Harness sie ein; die Form steht danach.
  assert.match(s.order({ prompt: "Baue die Anmeldung." }), /^Baue die Anmeldung\.\n\nAgententyp: Bauer \(vom Harness gesetzt\)\n\n# Antwortform/u);
  assert.equal(s.order({ prompt: `${task}\n\n${FORM}` }), `${task}\n\n${FORM}`);
  // Ohne Auftrag gibt es nichts zu ergänzen; ein Agent bekommt die Form erst beim Start.
  assert.equal(s.order({ title: "Anmeldung" }), undefined);
  assert.equal(s.order({ subagent_type: "rootwork-harness:tester", prompt: task }, "Agent"), task);
});

test("Schalter „Antwortform“ auf Profil, Projekt und Sitzung: Der unterste gesetzte Wert gilt, an und aus, und wieder zurück nach oben", async (t) => {
  const s = setup(t);
  s.start();
  s.say();
  const task = "Teste.\nAgententyp: Tester\nKarte: #3";
  const check = (on, where) => {
    assert.equal(s.start("compact").includes(FORM), on, `${where}: Anfang und Zusammenfassung`);
    assert.equal(s.say().includes(POINTS), on, `${where}: jede Nachricht`);
    assert.equal(s.say().includes("Antwortform"), on, `${where}: kein Rest`);
    assert.equal(s.agent("rootwork-harness:bauer").includes(FORM), on, `${where}: Agent`);
    assert.equal(s.order({ prompt: task }), on ? `${task}\n\n${FORM}` : task, `${where}: Auftrag an eine Sitzung`);
  };
  check(true, "mitgeliefert");
  for (const [ebene, wert, on] of [["profil", false, false], ["projekt", true, true], ["sitzung", false, false], ["sitzung", null, true], ["projekt", null, false], ["sitzung", true, true], ["sitzung", null, false], ["profil", null, true], ["projekt", false, false]]) {
    await s.set(ebene, wert);
    check(on, `${ebene} ${wert}`);
  }
  assert.ok(s.say().startsWith(BLOCK), "die Regeln für die Arbeit bleiben");
});

test("Nur ein Mensch stellt die Antwortform um", (t) => {
  const s = setup(t);
  assert.equal(s.cli(["einstellung", "setzen", "--feld", "antwortform", "--wert", "nein"], { session: true }).code, "NUR_PERSON");
  assert.equal(s.cli(["einstellung", "setzen", "--feld", "antwortform", "--wert", "nein"]).ok, true);
  assert.equal(s.start().includes(FORM), false);
});

test("Keine Regel steht in zwei Dateien", () => {
  const files = ["core/rules", "core/software/zusatz", "agents", "skills"]
    .flatMap((dir) => fs.readdirSync(path.join(source, dir), { recursive: true }).map(String).filter((file) => file.endsWith(".md")).map((file) => `${dir}/${file.replaceAll("\\", "/")}`));
  assert.ok(files.length > 15, `nur ${files.length} Texte gefunden`);
  const text = (file) => fs.readFileSync(path.join(source, file), "utf8");
  const others = files.filter((file) => file !== "core/rules/antwortform.md");
  // Kein Satz der Form steht woanders, und woran man eine Regel zum Reden erkennt, auch nicht in anderen Worten.
  const sentences = rules("antwortform.md").split(/\r?\n/u).filter((line) => line.startsWith("- ")).flatMap((line) => line.slice(2).replaceAll("**", "").split(/(?<=[.!?:;])\s/u)).filter((sentence) => sentence.length > 20);
  const marks = [/einfache[ms]? Deutsch/iu, /ganzen? Sätzen?/iu, /Geprüft gegen/iu, /aus der Erinnerung/iu, /Listen (?:haben|höchstens)|Listenpunkte/iu, /als Nächstes/iu, /offenen? Punkte/iu, /Textbrocken/iu, /Vorrede/iu];
  for (const file of others) {
    for (const sentence of sentences) assert.ok(!text(file).includes(sentence), `${file}: ${sentence}`);
    for (const mark of marks) assert.doesNotMatch(text(file), mark, file);
  }
  // Auch unter den übrigen Regeltexten steht jede Regel nur einmal.
  const lines = others.filter((file) => file.startsWith("core/rules/")).flatMap((file) => text(file).split(/\r?\n/u).filter((line) => line.startsWith("- ")));
  assert.equal(new Set(lines).size, lines.length);
});
