// Ein Ablauf (Werkzeug „Workflow“) bekommt eine Hülle: Jeder seiner Agenten läuft mit dem Modell und dem Aufwand seines Agententyps, auch die Bauer, Tester und Prüfer von super-board.
// Geprüft wird der Weg über den Hook; die Skripte laufen danach wirklich, nur `agent` ist ersetzt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { makeHarness, makeRepo, repo, write } from "./helpers.mjs";

/** Ein Ablauf läuft nur mit dem Schalter „subagenten“; ohne ihn hält die Sperre ihn an (sessions-sichtbar.test.mjs). */
const allowed = (t, settings = {}) => makeHarness(t, { settings: { ...settings, harness: { subagenten: true } } });
const AsyncFunction = (async () => {}).constructor;
/** Führt ein Skript aus wie das Werkzeug; liefert { ergebnis, agenten: [{ prompt, ...options }] }. */
async function play(script, { args, answer = () => "fertig" } = {}) {
  const agenten = [];
  const agent = async (prompt, options = {}) => { agenten.push({ prompt, ...options }); return answer(options, prompt); };
  const parallel = (thunks) => Promise.all(thunks.map((thunk) => thunk()));
  const pipeline = (items, ...stages) => Promise.all(items.map(async (item, index) => { let value = item; for (const stage of stages) value = await stage(value, item, index); return value; }));
  const body = script.replace(/export\s+const\s+meta/u, "const meta");
  const ergebnis = await new AsyncFunction("agent", "parallel", "pipeline", "phase", "log", "args", body)(agent, parallel, pipeline, () => {}, () => {}, args);
  return { ergebnis, agenten };
}

const start = (h, tool_input, where = {}) => h.hook({ hook_event_name: "PreToolUse", tool_name: "Workflow", tool_input }, where);
const wrapped = (h, input, where) => start(h, input, where)?.hookSpecificOutput?.updatedInput;
const META = "export const meta = { name: 'probe', description: 'Eine Probe' }\n";
const values = ({ model, effort, agentType }) => ({ model, effort, agentType });

test("Ein Ablauf: Jeder Agent läuft mit den Werten seines Typs, erkannt am Namen, an der Zeile, an der Bezeichnung oder am Auftrag", async (t) => {
  const h = allowed(t);
  const script = `${META}phase('Bau')
await agent('Baue die Seite.')
await agent('Sieh dir das an.', { label: 'pruefen:seite', model: 'opus' })
await agent('Agententyp: Tester\\nKlick alles an.', { agentType: 'general-purpose' })
await agent('Schneide das Vorhaben.', { agentType: 'rootwork-harness:planer' })
await agent('Finde die Datei.', { agentType: 'Explore' })
return 'zu Ende'
`;
  const next = wrapped(h, { script });
  const { ergebnis, agenten } = await play(next.script);
  assert.equal(ergebnis, "zu Ende");
  assert.deepEqual(agenten.map(values), [
    { model: "sonnet", effort: "xhigh", agentType: undefined },
    { model: "haiku", effort: "xhigh", agentType: undefined },
    { model: "haiku", effort: "medium", agentType: "rootwork-harness:tester" },
    { model: "opus", effort: "medium", agentType: "rootwork-harness:planer" },
    { model: undefined, effort: undefined, agentType: "Explore" },
  ]);
  assert.match(start(h, { script }).hookSpecificOutput.additionalContext, /Bauer.*sonnet.*xhigh/u, "die Sitzung erfährt, was gilt");
});

test("super-board: Bauer nach Schwere der Karte, Tester und Prüfer mit ihren Werten; die Datei des Projekts bleibt, wie sie ist", async (t) => {
  const h = makeHarness(t, { settings: { harness: { subagenten: true } } });
  const dir = makeRepo(path.join(h.harness, "user-projects", "alpha"));
  const original = fs.readFileSync(path.join(repo, "tests", "fixtures", "super-board-3.3.0", "super-board-wave.js"), "utf8");
  const file = write(path.join(dir, ".claude", "workflows", "super-board-wave.js"), original);
  const { readSettings } = await import("../mod/core/lib/settings.mjs");
  const { handle } = await import("../mod/core/models/workflow.mjs");
  const cards = [1, 2, 3].map((number) => ({ number, status: "Ready", title: `Karte ${number}`, lane: "build", labels: [] }));
  const args = { configPath: ".claude/super-board/configs/alpha.json", cards };
  const answer = await handle({ tool_name: "Workflow", tool_input: { scriptPath: ".claude/workflows/super-board-wave.js", args } },
    { harness: h.harness, cwd: dir, env: h.env, settings: readSettings(h.harness), session: "s-1", project: "alpha", pluginRoot: h.plugin }, { check: async () => ({ extra: { 1: { bauer: "Zusatz Bauer", vorpruefung: "sind ohne Code." }, 3: { vorpruefung: "sind ohne Code." } } }) });
  const given = answer.updatedInput;
  assert.equal(given.scriptPath, undefined);
  assert.deepEqual(given.args, args);
  const weight = { 1: "low", 2: "medium", 3: "high" };
  const { agenten, ergebnis } = await play(given.script, { args, answer: ({ label }) => {
    const number = Number(/#(\d+)/u.exec(label)[1]);
    if (label.startsWith("preflight")) return { verdicts: cards.map((card) => ({ number: card.number, verdict: "proceed", detail: "" })) };
    if (label.startsWith("classify")) return { kind: "feature", status: "ok", complexity: weight[number] };
    return { status: "advanced", column: "QA", detail: "ok" };
  } });
  const of = (label) => values(agenten.find((entry) => entry.label === label));
  assert.deepEqual(["build:#1", "build:#2", "build:#3"].map((label) => of(label).model), ["haiku", "sonnet", "opus"]);
  assert.deepEqual(of("build:#3"), { model: "opus", effort: "xhigh", agentType: "rootwork-harness:bauer" });
  assert.deepEqual(of("qa:#2"), { model: "haiku", effort: "medium", agentType: "rootwork-harness:tester" });
  assert.deepEqual(of("review:#1"), { model: "haiku", effort: "xhigh", agentType: "rootwork-harness:pruefer" });
  assert.deepEqual(of("classify:#1"), { model: "haiku", effort: undefined, agentType: undefined }, "die kurzen Helfer von super-board bleiben, wie sie sind");
  assert.ok(agenten.filter((entry) => /^(?:build|qa|review)/u.test(entry.label)).every((entry) => entry.prompt.includes(dir.replaceAll("\\", "/"))), "jeder erfährt den Ordner des Projekts");
  assert.match(agenten.find((entry) => entry.label === "qa:#2").prompt, /^Karte #2, Rolle tester\.$/mu, "daran erkennt der Harness, wer an welcher Karte arbeitet");
  const told = (label) => agenten.find((entry) => entry.label.startsWith(label)).prompt;
  assert.match(told("preflight"), /Die Karten #1, #3 sind ohne Code\.$/u, "die Vorprüfung erfährt, für welche Karten der Zusatz gilt");
  assert.match(told("build:#1"), /Zusatz Bauer$/u);
  assert.doesNotMatch(told("build:#2") + told("classify:#1"), /Zusatz|ohne Code/u);
  assert.equal(ergebnis.cards.length, 3);
  assert.equal(fs.readFileSync(file, "utf8"), original);
});

test("Model Router aus: super-board stuft keine Schwere ein, und jeder Bauer läuft mit dem eingestellten Modell", async (t) => {
  const h = makeHarness(t, { settings: { harness: { subagenten: true } } });
  const dir = makeRepo(path.join(h.harness, "user-projects", "alpha"));
  write(path.join(dir, ".claude", "workflows", "super-board-wave.js"), fs.readFileSync(path.join(repo, "tests", "fixtures", "super-board-3.3.0", "super-board-wave.js"), "utf8"));
  const { readSettings, setField } = await import("../mod/core/lib/settings.mjs");
  const { handle } = await import("../mod/core/models/workflow.mjs");
  await setField(h.harness, { ebene: "sitzung", id: "s-1", feld: "modelRouter", wert: false });
  const cards = [1, 2].map((number) => ({ number, status: "Ready", title: `Karte ${number}`, lane: "build", labels: [] }));
  const args = { configPath: ".claude/super-board/configs/alpha.json", cards };
  const answer = await handle({ tool_name: "Workflow", tool_input: { scriptPath: ".claude/workflows/super-board-wave.js", args } },
    { harness: h.harness, cwd: dir, env: h.env, settings: readSettings(h.harness), session: "s-1", project: "alpha", pluginRoot: h.plugin }, { check: async () => ({ extra: {} }) });
  assert.doesNotMatch(answer.hint, /leichte Karten|Model Router/u);
  const asked = [];
  const { agenten } = await play(answer.updatedInput.script, { args, answer: (options) => {
    const { label } = options;
    if (label.startsWith("preflight")) return { verdicts: cards.map((card) => ({ number: card.number, verdict: "proceed", detail: "" })) };
    if (label.startsWith("classify")) { asked.push(options.schema); return { kind: "feature", status: "ok", complexity: "high" }; }
    return { status: "advanced", column: "QA", detail: "ok" };
  } });
  assert.deepEqual(asked.map((schema) => [Object.keys(schema.properties), schema.required]), [[["kind", "status"], ["kind"]], [["kind", "status"], ["kind"]]]);
  assert.ok(agenten.filter((entry) => entry.label.startsWith("classify")).every((entry) => /Die Schwere der Karte stufst du nicht ein/u.test(entry.prompt)));
  assert.deepEqual(agenten.filter((entry) => entry.label.startsWith("build")).map(values), Array(2).fill({ model: "sonnet", effort: "xhigh", agentType: "rootwork-harness:bauer" }));
});

test("Ein eigener Ablauf: „Bauer (schwer)“ zählt nur mit Model Router; ein Lauf von super-board hat ihn auch auf dem einfachen Weg", async (t) => {
  const h = makeHarness(t, { settings: { version: 3, harness: { arbeitsweg: "einfach", subagenten: true } } });
  h.hook({ hook_event_name: "SessionStart" });
  const script = `${META}return agent('Agententyp: Bauer (schwer)\\nBaue X.')\n`;
  const model = async () => (await play(wrapped(h, { script }).script)).agenten[0].model;
  assert.equal(await model(), "sonnet", "auf dem einfachen Weg ohne Wahl aus");
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "modelRouter", "--wert", "an", "--sitzung", "s-1"]).ok, true);
  assert.equal(await model(), "opus");
  h.cli(["einstellung", "setzen", "--feld", "modelRouter", "--von-oben", "--sitzung", "s-1"]);
  const board = `export const meta = { name: 'super-board-wave', description: 'x' }\nreturn agent('Stufe ein.', { label: 'classify:#1', schema: { properties: { kind: {}, complexity: {} }, required: ['kind', 'complexity'] } })\n`;
  const { handle } = await import("../mod/core/models/workflow.mjs");
  const { readSettings } = await import("../mod/core/lib/settings.mjs");
  const answer = await handle({ tool_name: "Workflow", tool_input: { script: board } },
    { harness: h.harness, cwd: h.harness, env: h.env, settings: readSettings(h.harness), session: "s-1", project: null, pluginRoot: h.plugin }, { check: async () => ({ extra: {} }) });
  const { agenten } = await play(answer.updatedInput.script);
  assert.deepEqual(Object.keys(agenten[0].schema.properties), ["kind", "complexity"]);
});

test("Eine spätere Wahl gilt beim nächsten Lauf, ohne super-board neu einzurichten", async (t) => {
  const h = allowed(t);
  h.hook({ hook_event_name: "SessionStart" });
  const script = `${META}return agent('Prüfe die Seite.')\n`;
  assert.equal((await play(wrapped(h, { script }).script)).agenten[0].model, "haiku");
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "agenten.pruefer.modell", "--wert", "claude-opus", "--sitzung", "s-1"]).ok, true);
  assert.equal((await play(wrapped(h, { script }).script)).agenten[0].model, "opus");
});

test("Die Hülle kommt nur einmal, und ein fortgesetzter Lauf behält die Werte, mit denen er begonnen hat", async (t) => {
  const h = allowed(t);
  h.hook({ hook_event_name: "SessionStart" });
  const first = wrapped(h, { script: `${META}return agent('Baue X.')\n` }).script;
  assert.equal(start(h, { script: first, resumeFromRunId: "wf_abc123" }), null);
  h.cli(["einstellung", "setzen", "--feld", "agenten.bauer.modell", "--wert", "claude-opus", "--sitzung", "s-1"]);
  const again = wrapped(h, { script: first }).script;
  assert.equal(again.split("rootwork-harness: Modell und Aufwand").length, 2, "eine Hülle, nicht zwei");
  assert.equal((await play(again)).agenten[0].model, "opus");
});

test("Der Kopf des Skripts darf aussehen, wie er will; Zeilennummern bleiben gleich", async (t) => {
  const h = allowed(t);
  const script = "// Vorwort { mit Klammer\r\n/* noch eins } */\r\nexport const meta = {\r\n  name: 'a}b', // } im Kommentar\r\n  description: \"c{d\\\"e\",\r\n  phases: [{ title: `x}` }],\r\n};\r\nconst x = await agent('Teste das.')\r\nreturn x\r\n";
  const next = wrapped(h, { script }).script;
  assert.equal((await play(next)).agenten[0].effort, "medium");
  assert.equal(next.split("\n").findIndex((line) => line.includes("Teste das.")), script.split("\n").findIndex((line) => line.includes("Teste das.")));
});

test("Ein gespeicherter Ablauf mit Namen wird gelesen; ein unbekannter läuft unverändert, und die Sitzung erfährt es", async (t) => {
  const h = allowed(t);
  const dir = makeRepo(path.join(h.harness, "user-projects", "alpha"));
  write(path.join(dir, ".claude", "workflows", "aufraeumen.js"), `${META}return agent('Baue X.')\n`);
  assert.equal((await play(wrapped(h, { name: "aufraeumen" }, { cwd: dir }).script)).agenten[0].model, "sonnet");
  const unknown = start(h, { name: "anderer" }, { cwd: dir });
  assert.equal(unknown.hookSpecificOutput.updatedInput, undefined);
  assert.match(unknown.hookSpecificOutput.additionalContext, /nicht/u);
});

test("Einstellung „aus“: Der Harness setzt in Abläufen nichts ein", (t) => {
  const h = allowed(t, { modellEinsetzen: "aus" });
  assert.equal(start(h, { script: `${META}return agent('Baue X.')\n` }), null);
});
