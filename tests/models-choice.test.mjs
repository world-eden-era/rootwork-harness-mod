// Die Modelle zur Wahl und das Einsetzen von Modell und Aufwand vor dem Start eines Agenten oder einer Untersitzung. Ollama ist ersetzt: ein eigener Server oder ein eigener Modellordner.
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { defaults } from "../mod/core/lib/defaults.mjs";
import { models } from "../mod/core/models/catalog.mjs";
import { installedModels } from "../mod/core/models/ollama.mjs";
import { handle } from "../mod/core/models/pre-tool.mjs";
import { makeHarness, tempDir, write } from "./helpers.mjs";

const NO_SERVER = "127.0.0.1:1";
const ctx = (settings = defaults()) => ({ harness: path.resolve("harness"), settings, session: "s-1", project: null });
const agent = (input, settings) => handle({ tool_name: "Agent", tool_input: input }, ctx(settings));
const child = (input, settings) => handle({ tool_name: "mcp__ccd_session__start_session", tool_input: input }, ctx(settings));

test("Ollama läuft: seine Schnittstelle nennt die Modelle", async (t) => {
  const server = http.createServer((request, response) => response.end(JSON.stringify(request.url === "/api/tags" ? { models: [{ name: "z:1b", size: 5 }, { name: "a:4b", size: 7 }] } : {})));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  assert.deepEqual(await installedModels({ OLLAMA_HOST: `0.0.0.0:${server.address().port}` }), [{ name: "a:4b", bytes: 7 }, { name: "z:1b", bytes: 5 }]);
});

test("Ollama läuft nicht: die Modelle kommen aus seinem Ordner, ohne es zu starten", async (t) => {
  const folder = tempDir(t);
  const manifest = { config: { size: 1 }, layers: [{ size: 2 }, { size: 3 }] };
  write(path.join(folder, "manifests", "registry.ollama.ai", "library", "qwen", "4b"), manifest);
  write(path.join(folder, "manifests", "registry.ollama.ai", "jemand", "klein", "latest"), manifest);
  assert.deepEqual(await installedModels({ OLLAMA_HOST: NO_SERVER, OLLAMA_MODELS: folder }), [{ name: "jemand/klein:latest", bytes: 6 }, { name: "qwen:4b", bytes: 6 }]);
});

test("Zur Wahl: drei Claude-Modelle und die lokalen; ohne lokales steht der Grund da", async (t) => {
  const folder = tempDir(t);
  const none = await models(defaults(), { OLLAMA_HOST: NO_SERVER, OLLAMA_MODELS: folder });
  assert.deepEqual(none.modelle.map((entry) => entry.wert), ["claude-opus", "claude-sonnet", "claude-haiku", "ollama"]);
  assert.match(none.modelle[3].grund, /ollama\.com/u);
  assert.deepEqual(none.modelle[3].typen, []);
  assert.deepEqual(Object.keys(none.gesperrt), ["orchestrator", "pruefer"]);
  write(path.join(folder, "manifests", "registry.ollama.ai", "library", "qwen", "4b"), { layers: [] });
  const one = await models(defaults(), { OLLAMA_HOST: NO_SERVER, OLLAMA_MODELS: folder });
  assert.deepEqual(one.modelle[3], { wert: "ollama:qwen:4b", name: "Lokal (Ollama): qwen:4b", mitAufwand: false, typen: ["planer", "bauer", "tester"] });
});

test("Befehl: modell liste", (t) => {
  const h = makeHarness(t);
  Object.assign(h.env, { OLLAMA_HOST: NO_SERVER, OLLAMA_MODELS: tempDir(t) });
  const answer = h.cli(["modell", "liste"]);
  assert.equal(answer.satz, "Zur Wahl stehen drei Claude-Modelle und kein lokales Modell.");
  assert.equal(answer.daten.modelle.length, 4);
});

test("Agent: der Typ des Plugins oder die Zeile „Agententyp“ setzt Modell und Aufwand, auch gegen die Angabe der Sitzung", () => {
  assert.deepEqual(agent({ subagent_type: "rootwork-harness:bauer", prompt: "bau", model: "opus" }).updatedInput, { subagent_type: "rootwork-harness:bauer", prompt: "bau", model: "sonnet", effort: "xhigh" });
  assert.deepEqual(agent({ prompt: "Sieh das an.\n\nAgententyp: Prüfer" }).updatedInput, { prompt: "Sieh das an.\n\nAgententyp: Prüfer", subagent_type: "rootwork-harness:pruefer", model: "haiku", effort: "xhigh" }, "die Zeile bringt auch die Rolle mit");
  assert.equal(agent({ subagent_type: "fork", prompt: "Agententyp: Bauer" }), null);
  assert.equal(agent({ subagent_type: "rootwork-harness:bauer", model: "sonnet", effort: "xhigh" }), null, "steht schon richtig da");
});

test("Allgemeine Agenten: Modell und Aufwand nach dem, was zuerst verlangt ist; Explore, Plan und fremde bleiben unberührt", () => {
  const values = (input) => { const next = agent(input)?.updatedInput; return next ? [next.model, next.effort, next.subagent_type] : null; };
  assert.deepEqual(values({ subagent_type: "general-purpose", description: "Prüfe den Text", prompt: "Lies die Seite." }), ["haiku", "xhigh", "general-purpose"]);
  assert.deepEqual(values({ description: "Formular ausprobieren", prompt: "Klick es an." }), ["haiku", "medium", undefined]);
  assert.deepEqual(values({ description: "Vorhaben planen", prompt: "Karten schneiden." }), ["opus", "medium", undefined]);
  assert.deepEqual(values({ subagent_type: "claude", description: "Seite", prompt: "Baue die Seite und prüfe sie danach." }), ["sonnet", "xhigh", "claude"]);
  assert.deepEqual(values({ subagent_type: "general-purpose", description: "Quellen suchen", prompt: "Finde drei Quellen." }), ["sonnet", "xhigh", "general-purpose"], "alles andere läuft wie der Bauer");
  // Ein zusammengesetztes Hauptwort am Anfang sagt, worum es geht, nicht, was zu tun ist.
  for (const description of ["Prüfungsformular für die Seite bauen", "Testdaten für die Liste anlegen", "Suchfeld in die Liste einbauen", "Lesezeichen in die Seite einbauen"]) {
    assert.deepEqual(values({ subagent_type: "general-purpose", description, prompt: "Los." }), ["sonnet", "xhigh", "general-purpose"], description);
  }
  for (const description of ["Prüfung der Seite", "Texte prüfen", "Review des Textes"]) assert.equal(values({ subagent_type: "general-purpose", description, prompt: "Los." })[0], "haiku", description);
  for (const subagent_type of ["Explore", "Plan", "web-fetch", "anderes-plugin:pruefer"]) assert.equal(agent({ subagent_type, prompt: "Prüfe das." }), null, subagent_type);
});

test("Der Bauer nach der Schwere der Karte: „Bauer (leicht)“ und „Bauer (schwer)“", () => {
  const model = (line) => agent({ prompt: `Baue.\n${line}` }).updatedInput.model;
  assert.deepEqual(["Agententyp: Bauer (leicht)", "Agententyp: Bauer", "Agententyp: Bauer (schwer)"].map(model), ["haiku", "sonnet", "opus"]);
});

test("Ersetzt der Harness ein Modell, das die Sitzung genannt hat, sagt er es und nennt den Weg für einen anderen Wunsch des Menschen", () => {
  assert.match(agent({ subagent_type: "rootwork-harness:pruefer", model: "opus", prompt: "prüfe" }).hint, /haiku.*statt opus.*einstellung setzen --feld agenten\.pruefer\.modell/u);
  assert.equal(agent({ subagent_type: "rootwork-harness:pruefer", prompt: "prüfe" }).hint, undefined);
});

test("Untersitzung: Die ergänzte Zeile passt zum Auftrag; wer nur liest, ist kein Bauer", () => {
  const line = (input) => child({ initiation: "user_asked", ...input }).updatedInput;
  assert.match(line({ title: "Texte prüfen", prompt: "Sieh dir die Seite an." }).prompt, /Agententyp: Prüfer \(vom Harness gesetzt\)$/u);
  assert.equal(line({ title: "Texte prüfen", prompt: "Sieh dir die Seite an." }).model, "haiku");
  assert.match(line({ title: "Anmeldung testen", prompt: "Probier es." }).prompt, /Agententyp: Tester/u);
  const reads = line({ title: "Anbieter recherchieren", prompt: "Vergleiche drei Anbieter.", model: "opus" });
  assert.match(reads.prompt, /Agententyp: Sitzung \(vom Harness gesetzt\)$/u);
  assert.equal(reads.model, "opus", "für eine lesende Sitzung gibt es kein eingestelltes Modell; es bleibt das genannte");
});

test("Untersitzung: ohne Zeile wird sie ergänzt, die Rückfrage und ein Vorschlag bleiben unberührt", () => {
  assert.equal(child({ initiation: "offer", title: "Neu" }), null);
  assert.equal(child({ initiation: "user_asked", proposal_id: "task_1" }), null);
  const answer = child({ initiation: "user_asked", title: "Bau", prompt: "Baue X.\n" });
  assert.deepEqual(answer.updatedInput, { initiation: "user_asked", title: "Bau", prompt: "Baue X.\n\nAgententyp: Bauer (vom Harness gesetzt)", model: "sonnet", effort: "xhigh" });
  assert.match(answer.hint, /Bauer.*sonnet.*xhigh.*nach dem Start um/u);
  const fork = child({ context: "fork", prompt: "Weiter." });
  assert.deepEqual(fork.updatedInput, { context: "fork", prompt: "Weiter.\n\nAgententyp: Bauer (vom Harness gesetzt)" });
  assert.equal(fork.hint, undefined);
});

test("Einstellungen: „aus“ setzt nichts ein, die Zeile wird trotzdem ergänzt", () => {
  const off = { ...defaults(), modellEinsetzen: "aus" };
  assert.equal(agent({ subagent_type: "rootwork-harness:bauer" }, off), null);
  assert.deepEqual(child({ prompt: "Baue." }, off).updatedInput, { prompt: "Baue.\n\nAgententyp: Bauer (vom Harness gesetzt)" });
});

test("Der Hook gibt die geänderte Eingabe an Claude zurück", (t) => {
  const h = makeHarness(t, { settings: { harness: { subagenten: true } } });
  const answer = h.hook({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: { subagent_type: "rootwork-harness:tester", prompt: "teste" } });
  assert.deepEqual(answer.hookSpecificOutput.updatedInput, { subagent_type: "rootwork-harness:tester", prompt: "teste", model: "haiku", effort: "medium" });
  assert.equal(answer.hookSpecificOutput.permissionDecision, undefined, "der Harness genehmigt den Aufruf nicht mit");
});

test("Die Zeile „Projekt: …“ im Auftrag gibt einem Agenten aus dem Harness-Ordner die Werte seines Projekts", async () => {
  const settings = defaults();
  settings.projekte.Alpha = { agenten: { bauer: { modell: "claude-opus", aufwand: "low" } } };
  const given = async (prompt) => (await agent({ prompt }, settings)).updatedInput;
  assert.deepEqual((({ model, effort }) => [model, effort])(await given("Agententyp: Bauer\nProjekt: alpha\nBau die Seite.")), ["opus", "low"]);
  assert.equal((await given("Agententyp: Bauer\nProjekt: gibtesnicht\nBau die Seite.")).model, "sonnet");
});
