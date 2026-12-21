// Die Datenschutz-Sperre: geschützte Quellen liest nur die Anmeldung der Firma, die Liste ändert keine Sitzung, niemand gibt sich selbst als Firma aus.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { handle } from "../mod/core/privacy/guard.mjs";
import { makeHarness, write } from "./helpers.mjs";

const source = (extra = {}) => ({ name: "Datenbank", art: "werkzeug", muster: "__execute_sql$", erklaerung: "Kundendaten", ...extra });
const list = (quellen = [source()], firmenAnmeldung = {}) => ({ quellen, firmenAnmeldung });

function setup(t, content = list()) {
  const h = makeHarness(t);
  const file = path.join(h.harness, ".rootwork-datenschutz.json");
  if (content) write(file, content);
  const check = async (call, env = {}) => (await handle({ hook_event_name: "PreToolUse", cwd: h.harness, ...call }, { harness: h.harness, env }))?.block ?? null;
  return { h, file, check };
}
const bash = (command) => ({ tool_name: "Bash", tool_input: { command } });
const sql = (tool_input = {}) => ({ tool_name: "mcp__db__execute_sql", tool_input });

test("ohne Liste ist nichts geschützt", async (t) => {
  const { check } = setup(t, null);
  assert.equal(await check(sql()), null);
  assert.equal(await check(bash("echo {} > .rootwork-datenschutz.json")), null);
});

test("eine Quelle sperrt jeden außer der Anmeldung der Firma, und die Meldung nennt den Auftrag", async (t) => {
  const { h, check } = setup(t, list([source()], { konto: "firma", domains: ["firma.invalid"] }));
  const blocked = await check(sql());
  assert.match(blocked, /geschützte Quelle „Datenbank“/u);
  assert.match(blocked, /harness lesen auftrag --quelle "Datenbank"/u);
  assert.equal(await check(bash("git status")), null);
  assert.equal(await check(sql(), { ROOTWORK_SITZUNG_FIRMENANMELDUNG: "1" }), null);
  assert.equal(await check(sql(), { CLAUDE_CODE_USER_EMAIL: "person@firma.invalid" }), null);
  assert.notEqual(await check(sql(), { CLAUDE_CODE_USER_EMAIL: "person@privat.invalid" }), null);
  assert.equal(await check(sql(), { CLAUDE_CONFIG_DIR: path.join(h.harness, ".accounts", "firma", "claude") }), null);
  assert.notEqual(await check(sql(), { CLAUDE_CONFIG_DIR: path.join(h.base, "anderes"), ROOTWORK_SITZUNG_FIRMENANMELDUNG: "1" }), null, "mit eigenem Anmeldeordner zählt nur er");
});

test("Befehle und Pfade: getroffen wird gesperrt, der Auftrag selbst bleibt frei", async (t) => {
  const { check } = setup(t, list([source({ art: "befehl", muster: "datenbank" }), source({ name: "Ablage", art: "pfad", muster: "[\\\\/]kundenablage[\\\\/]" })]));
  assert.notEqual(await check(bash("psql datenbank")), null);
  assert.equal(await check(bash('harness lesen auftrag --quelle "datenbank" --auftrag-datei a.txt')), null);
  assert.equal(await check({ tool_name: "PowerShell", tool_input: { command: '& "C:\\h\\bin\\harness.cmd" lesen auftrag --quelle datenbank' } }), null);
  assert.notEqual(await check(bash("harness lesen auftrag --quelle datenbank && psql datenbank")), null);
  assert.notEqual(await check({ tool_name: "Read", tool_input: { file_path: "kundenablage/liste.csv" } }), null);
  assert.notEqual(await check({ tool_name: "Grep", tool_input: { pattern: "x", path: "kundenablage" } }), null);
});

test("die Liste ändert keine Sitzung, auch nicht als Firma; Lesen bleibt frei", async (t) => {
  const { file, check } = setup(t);
  const firm = { ROOTWORK_SITZUNG_FIRMENANMELDUNG: "1" };
  assert.equal(await check(bash("cat .rootwork-datenschutz.json"), firm), null);
  for (const call of [bash("echo {} > .rootwork-datenschutz.json"), bash("rm .rootwork-datenschutz.json"), bash("ls | xargs rm .rootwork-*"), { tool_name: "Write", tool_input: { file_path: file } }, { tool_name: "Edit", tool_input: { file_path: path.join(path.dirname(file), ".ROOTWORK-Datenschutz.json.") } }]) {
    const reason = await check(call, firm);
    if (call.tool_name === "Edit" && process.platform !== "win32") continue;
    assert.match(String(reason), /ändert keine Sitzung/u, JSON.stringify(call.tool_input));
  }
});

test("Projekte: frei ist nur ein Aufruf, der sicher ein anderes Projekt nennt", async (t) => {
  const { check } = setup(t, list([source({ projekte: ["a".repeat(20)] })]));
  assert.equal(await check(sql({ project_id: "b".repeat(20) })), null);
  assert.notEqual(await check(sql({ project_id: "a".repeat(20) })), null);
  assert.notEqual(await check(sql()), null);
});

test("wer einem gestarteten claude den Schalter oder die Adresse gibt, wird angehalten", async (t) => {
  const { check } = setup(t, list([source()], { domains: ["firma.invalid"] }));
  assert.match(await check(bash("ROOTWORK_SITZUNG_FIRMENANMELDUNG=1 claude -p x")), /ohne eigenen Anmeldeordner/u);
  assert.match(await check(bash("CLAUDE_CODE_USER_EMAIL=person@firma.invalid claude -p x")), /ohne eigenen Anmeldeordner/u);
  assert.equal(await check(bash("claude --version")), null);
  assert.equal(await check(bash("CLAUDE_CONFIG_DIR=/tmp/c ROOTWORK_SITZUNG_FIRMENANMELDUNG=1 claude -p x")), null);
  assert.equal(await check(bash("grep ROOTWORK_SITZUNG_FIRMENANMELDUNG=1 .claude/notiz.md")), null);
});

test("eine kaputte Liste: erst die zuletzt gültige, ohne sie sind MCP-Aufrufe gesperrt", async (t) => {
  const { h, file, check } = setup(t);
  assert.notEqual(await check(sql()), null);
  fs.writeFileSync(file, "{ kaputt");
  const cached = await check(sql());
  assert.match(cached, /zuletzt gültige Liste/u);
  assert.equal(await check(bash("git status")), null);
  fs.rmSync(path.join(h.harness, "runtime"), { recursive: true, force: true });
  assert.match(await check({ tool_name: "mcp__anderes__tun", tool_input: {} }), /keine zuletzt gültige/u);
  assert.equal(await check(bash("git status")), null);
});

test("über den Hook des Plugins: die Sperre hält, der Stufe „hinweis“ folgt nur ein Hinweis", (t) => {
  const h = makeHarness(t);
  write(path.join(h.harness, ".rootwork-datenschutz.json"), list());
  const call = { hook_event_name: "PreToolUse", tool_name: "mcp__db__execute_sql", tool_input: {} };
  assert.equal(h.hook(call).hookSpecificOutput.permissionDecision, "deny");
  write(path.join(h.harness, ".rootwork-harness", "settings.json"), { sperren: { datenschutz: "hinweis" } });
  const hint = h.hook(call).hookSpecificOutput;
  assert.equal(hint.permissionDecision, undefined);
  assert.match(hint.additionalContext, /geschützte Quelle/u);
});
