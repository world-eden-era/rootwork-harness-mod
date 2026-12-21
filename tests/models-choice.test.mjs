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
  assert.deepEqual(agent({ prompt: "Prüfe das.\n\nAgententyp: Prüfer" }).updatedInput, { prompt: "Prüfe das.\n\nAgententyp: Prüfer", model: "haiku", effort: "xhigh" });
  assert.equal(agent({ subagent_type: "general-purpose", prompt: "suche" }), null);
  assert.equal(agent({ subagent_type: "fork", prompt: "Agententyp: Bauer" }), null);
  assert.equal(agent({ subagent_type: "rootwork-harness:bauer", model: "sonnet", effort: "xhigh" }), null, "steht schon richtig da");
});

test("Untersitzung: ohne Zeile wird sie ergänzt, die Rückfrage und ein Vorschlag bleiben unberührt", () => {
  assert.equal(child({ initiation: "offer", title: "Neu" }), null);
  assert.equal(child({ initiation: "user_asked", proposal_id: "task_1" }), null);
  const answer = child({ initiation: "user_asked", title: "Bau", prompt: "Baue X.\n" });
  assert.deepEqual(answer.updatedInput, { initiation: "user_asked", title: "Bau", prompt: "Baue X.\n\nAgententyp: Bauer", model: "sonnet", effort: "xhigh" });
  assert.match(answer.hint, /Bauer.*sonnet.*xhigh.*nach dem Start um/u);
  const fork = child({ context: "fork", prompt: "Weiter." });
  assert.deepEqual(fork.updatedInput, { context: "fork", prompt: "Weiter.\n\nAgententyp: Bauer" });
  assert.equal(fork.hint, undefined);
});

test("Einstellungen: „aus“ setzt nichts ein, die Zeile wird trotzdem ergänzt; ein lokales Modell kann in der Sitzung nicht laufen", () => {
  const off = { ...defaults(), modellEinsetzen: "aus" };
  assert.equal(agent({ subagent_type: "rootwork-harness:bauer" }, off), null);
  assert.deepEqual(child({ prompt: "Baue." }, off).updatedInput, { prompt: "Baue.\n\nAgententyp: Bauer" });
  const local = defaults();
  local.harness.agenten.planer.modell = "ollama:qwen:4b";
  const answer = agent({ subagent_type: "rootwork-harness:planer" }, local);
  assert.equal(answer.updatedInput.model, "opus");
  assert.match(answer.hint, /Planer ist das lokale Modell ollama:qwen:4b eingestellt.*mit opus/u);
});

test("Der Hook gibt die geänderte Eingabe an Claude zurück", (t) => {
  const h = makeHarness(t);
  const answer = h.hook({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: { subagent_type: "rootwork-harness:tester", prompt: "teste" } });
  assert.deepEqual(answer.hookSpecificOutput.updatedInput, { subagent_type: "rootwork-harness:tester", prompt: "teste", model: "haiku", effort: "medium" });
  assert.equal(answer.hookSpecificOutput.permissionDecision, undefined, "der Harness genehmigt den Aufruf nicht mit");
});
