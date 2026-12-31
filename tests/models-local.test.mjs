// Der Lauf mit einem lokalen Modell (Frage 31). Ollama ist ein eigener Server, claude ein Ersatzskript, das festhält, wie es gestartet wurde.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { handle } from "../mod/core/hook.mjs";
import { localEndpoint } from "../mod/core/models/ollama.mjs";
import { makeHarness, read, write } from "./helpers.mjs";

// Das Ersatz-claude: schreibt Aufruf, Auftrag und Umgebung in seinen Arbeitsordner und antwortet wie `claude -p --output-format stream-json`.
const FAKE_CLAUDE = `
import fs from "node:fs";
let input = "";
for await (const chunk of process.stdin) input += chunk;
const kept = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(ANTHROPIC|CLAUDE|ROOTWORK_HARNESS)/.test(name)));
fs.writeFileSync("gestartet.json", JSON.stringify({ args: process.argv.slice(2), input, env: kept }));
if (input.includes("kaputt")) { console.error("model failed to load"); process.exit(1); }
console.log(JSON.stringify({ type: "system", subtype: "init" }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "Fertig gebaut.", permission_denials: input.includes("Bash") ? [{ tool_name: "Bash" }] : [] }));
`;

async function setup(t, { bytes = 5, models = ["qwen:4b"] } = {}) {
  const server = http.createServer((request, response) => response.end(JSON.stringify({ models: models.map((name) => ({ name, size: bytes })) })));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const h = makeHarness(t, { settings: { untergrenzeGb: 1, speicher: { sitzungGb: 0 }, harness: { subagenten: true, agenten: { bauer: { modell: "ollama:qwen:4b" } } } } });
  write(path.join(h.plugin, "agents", "bauer.md"), "---\nname: bauer\n---\n\nDu bist der Bauer.\n");
  Object.assign(h.env, {
    OLLAMA_HOST: `127.0.0.1:${server.address().port}`, ROOTWORK_CLAUDE: write(path.join(h.base, "claude.mjs"), FAKE_CLAUDE),
    // Was die rufende Sitzung mitbrächte und der Lauf nicht bekommen darf.
    CLAUDE_CODE_OAUTH_TOKEN: "test-wert", ANTHROPIC_API_KEY: "test-wert", CLAUDECODE: "1",
  });
  const agent = (input = {}, { permissionMode = "acceptEdits" } = {}) => handle(
    { hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "s-1", cwd: h.harness, permission_mode: permissionMode, tool_input: { subagent_type: "rootwork-harness:bauer", prompt: "Baue X.", ...input } },
    { env: h.env, root: h.plugin },
  );
  return { h, agent };
}

const runId = (text) => /Lauf ([0-9a-f]{8})/u.exec(text)[1];
const reason = (answer) => answer.hookSpecificOutput.permissionDecisionReason;

test("Lokales Modell: statt des Agenten läuft claude gegen Ollama im Hintergrund, und „modell warten“ gibt das Ergebnis", async (t) => {
  const { h, agent } = await setup(t);
  const answer = await agent();
  assert.equal(answer.hookSpecificOutput.permissionDecision, "deny");
  assert.match(reason(answer), /lokalen Modell qwen:4b im Hintergrund gestartet \(Bauer.*nicht noch einmal/u);
  const id = runId(reason(answer));

  const waited = h.cli(["modell", "warten", "--lauf", id]);
  assert.equal(waited.satz, "Der Lauf mit qwen:4b ist fertig.");
  assert.equal(waited.daten.ergebnis, "Fertig gebaut.");

  const started = read(path.join(h.harness, "gestartet.json"));
  assert.equal(started.input, "Baue X.");
  assert.deepEqual(started.args.slice(0, 5), ["-p", "--model", "qwen:4b", "--permission-mode", "acceptEdits"]);
  assert.equal(started.args[started.args.indexOf("--append-system-prompt") + 1], "Du bist der Bauer.");
  assert.equal(started.env.ANTHROPIC_BASE_URL, `http://${h.env.OLLAMA_HOST}`);
  assert.equal(started.env.ANTHROPIC_AUTH_TOKEN, "ollama");
  assert.equal(started.env.ANTHROPIC_API_KEY, "");
  assert.equal(started.env.ANTHROPIC_DEFAULT_SONNET_MODEL, "qwen:4b");
  assert.equal(started.env.ROOTWORK_HARNESS_LOKAL, "1");
  assert.equal(started.env.CLAUDE_CODE_OAUTH_TOKEN, undefined, "keine Anmeldung bei Claude geht an Ollama");
  assert.equal(started.env.CLAUDECODE, undefined);
  assert.equal(started.env.CLAUDE_CONFIG_DIR, h.env.CLAUDE_CONFIG_DIR);

  const folder = path.join(h.harness, "runtime", "harness", "lokal", id);
  assert.equal(read(path.join(folder, "einstellungen.json")).env.ANTHROPIC_BASE_URL, started.env.ANTHROPIC_BASE_URL);
  assert.equal(fs.existsSync(path.join(folder, "ausgabe.jsonl")), false, "der Mitschnitt bleibt nur bei einem Fehler");
});

test("Lokales Modell: die Rechte der rufenden Sitzung werden nie mehr, und Abgelehntes wird genannt", async (t) => {
  const { h, agent } = await setup(t);
  const id = runId(reason(await agent({ prompt: "Nutze Bash." }, { permissionMode: "default" })));
  const waited = h.cli(["modell", "warten", "--lauf", id]);
  assert.match(waited.satz, /Nicht erlaubt war ihm: Bash/u);
  assert.equal(read(path.join(h.harness, "gestartet.json")).args[4], "manual");
});

test("Lokales Modell: ein gescheiterter Lauf sagt, woran", async (t) => {
  const { h, agent } = await setup(t);
  const id = runId(reason(await agent({ prompt: "Mach es kaputt." })));
  const waited = h.cli(["modell", "warten", "--lauf", id]);
  assert.equal(waited.ok, false);
  assert.match(waited.satz, /model failed to load/u);
  assert.equal(h.cli(["modell", "warten", "--lauf", "00000000"]).satz, "Den Lauf „00000000“ gibt es nicht.");
});

test("Lokales Modell: geht der Lauf nicht, läuft der Agent mit Claude und erfährt den Grund", async (t) => {
  const big = await setup(t, { bytes: 1e15 });
  const tooBig = await big.agent();
  assert.equal(tooBig.hookSpecificOutput.updatedInput.model, "sonnet");
  assert.match(tooBig.hookSpecificOutput.additionalContext, /reicht der freie Arbeitsspeicher nicht.*läuft der Agent mit sonnet/u);
  assert.equal(fs.existsSync(path.join(big.h.harness, "runtime", "harness", "lokal")), false);

  const gone = await setup(t, { models: ["anderes:1b"] });
  assert.match((await gone.agent()).hookSpecificOutput.additionalContext, /qwen:4b ist in Ollama nicht installiert/u);
  gone.h.env.OLLAMA_HOST = "127.0.0.1:1";
  assert.match((await gone.agent()).hookSpecificOutput.additionalContext, /Ollama läuft auf diesem Rechner nicht/u);
  gone.h.env.OLLAMA_HOST = "ollama.example.com";
  assert.match((await gone.agent()).hookSpecificOutput.additionalContext, /zeigt nicht auf diesen Rechner/u);
  assert.match((await gone.agent({ isolation: "worktree" })).hookSpecificOutput.additionalContext, /keine eigene Arbeitskopie/u);
});

test("Im lokalen Lauf setzt der Harness nichts ein; eine Untersitzung läuft mit Claude", async (t) => {
  const { h, agent } = await setup(t);
  const session = await handle({ hook_event_name: "PreToolUse", tool_name: "mcp__ccd_session__start_session", session_id: "s-1", cwd: h.harness, tool_input: { prompt: "Baue Y." } }, { env: h.env, root: h.plugin });
  assert.equal(session.hookSpecificOutput.updatedInput.model, "sonnet");
  assert.match(session.hookSpecificOutput.additionalContext, /Sitzung in der App kann kein lokales Modell/u);
  h.env.ROOTWORK_HARNESS_LOKAL = "1";
  assert.equal(await agent(), null);
});

test("Nur eine Adresse auf diesem Rechner gilt", () => {
  for (const [host, expected] of [["", "http://127.0.0.1:11434"], ["0.0.0.0:8000", "http://127.0.0.1:8000"], ["localhost", "http://localhost:11434"], ["http://[::1]:5", "http://[::1]:5"], [":7", "http://127.0.0.1:7"]]) assert.equal(localEndpoint({ OLLAMA_HOST: host }), expected, host);
  for (const host of ["10.0.0.2", "ollama.example.com", "https://127.0.0.1.example.com", "http://"]) assert.equal(localEndpoint({ OLLAMA_HOST: host }), null, host);
});
