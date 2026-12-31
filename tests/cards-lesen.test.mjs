// Für die Arbeit zählt nur die Karte: ihr Inhalt beim Start und nach einer Zusammenfassung, die Sperre „Karte lesen“, wenn er nicht ankam, ihr Schalter auf drei Ebenen und eine Karte aus einer Datei.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { handle as guard } from "../mod/core/guards/card-read.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import { cardText, handle as present } from "../mod/core/rules/card.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { belege, setup as cards } from "./cards-helpers.mjs";
import { git, source, write } from "./helpers.mjs";

async function setup(t) {
  const s = cards(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  const open = () => store.read(s.harness, "s-1")?.karteFehlt;
  const call = async (tool_name, tool_input) => (await guard({ tool_name, tool_input }, s.ctx()))?.block ?? "";
  const bash = (command) => call("Bash", { command });
  const edit = () => call("Write", { file_path: path.join(s.dir, "neu.txt"), content: "x" });
  /** Der Inhalt kam nicht an: Der Start lief ohne Netz. */
  const lost = async () => {
    s.github.offline = true;
    const said = await present({ source: "startup" }, s.ctx());
    s.github.offline = false;
    return said.context;
  };
  return { ...s, open, call, bash, edit, lost };
}

test("Beim Start und nach einer Zusammenfassung legt der Harness den Inhalt der Karte vor: Auftrag, offene Schritte, Entscheidungen, letzte Notizen", async (t) => {
  const s = await setup(t);
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  await s.run(["karte", "notiz", "1", "Wort des Owners: „Sortier nach dem Namen.“ (30.12.2026)"]);
  for (let n = 1; n <= 4; n += 1) await s.run(["karte", "notiz", "1", `Stand Nummer ${n}`]);
  for (const source of ["startup", "resume", "compact"]) {
    const said = (await present({ source }, s.ctx())).context;
    assert.match(said, /^Karte 1: Liste sortieren\./u);
    assert.match(said, /Auftrag:\n\*\*Problem:\*\* Die Liste ist unsortiert\./u);
    assert.match(said, /\*\*Scope:\*\* Nur die Liste\./u);
    assert.match(said, /Offene Schritte:\n\[ \] 2\. Zweiter Schritt\n/u);
    assert.doesNotMatch(said, /Erster Schritt\n\[/u);
    assert.match(said, /Entscheidungen:\n— \d\d\.\d\d\.2026: Wort des Owners: „Sortier nach dem Namen\.“/u);
    assert.match(said, /Letzte Notizen:\n— .*Stand Nummer 2\n— .*Stand Nummer 3\n— .*Stand Nummer 4/u);
    assert.doesNotMatch(said, /Stand Nummer 1|<!--/u);
    assert.match(said, /„harness karte zeigen 1 --projekt alpha“\.$/u);
    assert.equal(s.open(), undefined);
  }
  assert.equal(await s.edit(), "");
});

test("Auch eine große Karte bleibt unter Claudes Grenze; alte Entscheidungen gehen nicht verloren, und eine Unterkarte zeigt den Auftrag darüber", async (t) => {
  const s = await setup(t);
  s.github.comment(1, "## Entscheidung\n\nWort des Owners: „Nur die Liste.“ (01.12.2026)");
  for (let n = 1; n <= 30; n += 1) s.github.comment(1, `Notiz ${n} ${"lang ".repeat(400)}`);
  s.github.issues.get(1).body = `## Auftrag\n\n${"Sehr viel Text. ".repeat(800)}\n\n## Acceptance Criteria\n${Array.from({ length: 80 }, (_, n) => `- [ ] Schritt ${n} ${"x ".repeat(30)}`).join("\n")}\n`;
  const said = (await present({ source: "compact" }, s.ctx())).context;
  assert.ok(said.length < 9500, `${said.length} Zeichen`);
  assert.match(said, /„Nur die Liste\.“/u);
  assert.match(said, /… \(gekürzt\)/u);
  assert.match(said, /harness karte zeigen 1 --projekt alpha“\.$/u);
  const below = cardText({ titel: "Teil", offen: true, text: "## Acceptance Criteria\n- [ ] a\n", eltern: { nummer: 7, text: "## Auftrag\n\nAlles sortieren.\n" } }, [], { nummer: 8, projekt: "alpha" });
  assert.match(below, /Auftrag der Auftragskarte 7:\nAlles sortieren\./u);
});

test("Ohne Karte sagt der Harness nichts und hält nie an", async (t) => {
  const s = cards(t);
  assert.equal(await present({ source: "startup" }, s.ctx()), null);
  assert.equal(await guard({ tool_name: "Write", tool_input: { file_path: path.join(s.dir, "neu.txt") } }, s.ctx()), null);
});

test("Ohne Netz: Lesen und Nachrichten gehen, die erste Änderung hält der Harness einmal an und nennt den Befehl", async (t) => {
  const s = await setup(t);
  assert.match(await s.lost(), /ließ sich gerade nicht lesen\. Lies sie mit „harness karte zeigen 1 --projekt alpha“, bevor du etwas änderst oder eine Sitzung startest\./u);
  for (const free of ["ls", "git status", "git log --oneline", "grep -r 'a > b' .", "harness karte zeigen 1", "harness karte liste"]) assert.equal(await s.bash(free), "", free);
  assert.equal(await s.call("Read", { file_path: path.join(s.dir, "README.md") }), "");
  assert.equal(await s.call("SendMessage", { to: "local_x", message: "Stand?" }), "");
  assert.equal(await s.call("mcp__ccd_session_mgmt__send_message", { session_id: "local_x", message: "Stand?" }), "");
  assert.equal(await s.call("Write", { file_path: path.join(s.base, "außerhalb.txt"), content: "x" }), "");
  assert.match(await s.edit(), /^Angehalten: Der Inhalt von Karte 1 ist bei dir nicht angekommen\..*„harness karte zeigen 1 --projekt alpha“/u);
  assert.equal(await s.edit(), "", "nur einmal");
});

test("Ebenso hält er eine neue Sitzung, einen Commit, einen Befehl, der schreibt, und eine Änderung an der Karte an", async (t) => {
  const s = await setup(t);
  write(path.join(s.dir, "neu.txt"), "x\n");
  git(s.dir, "add", "neu.txt");
  const changes = {
    Sitzung: () => s.call("mcp__ccd_session__start_session", { prompt: "Bau das" }),
    Commit: () => s.bash("git commit -m Stand"),
    Umleitung: () => s.bash("echo x > liste.txt"),
    Löschen: () => s.bash("rm README.md"),
    Haken: () => s.bash("harness karte haken 1 1"),
    Hochladen: () => s.bash("git push origin main"),
  };
  for (const [name, change] of Object.entries(changes)) {
    await s.lost();
    assert.match(await change(), /Karte 1 ist bei dir nicht angekommen/u, name);
  }
});

test("Wer die Karte selbst liest, wird nicht angehalten; auch ein späterer Start mit Netz hebt es auf", async (t) => {
  const s = await setup(t);
  await s.lost();
  await s.run(["karte", "zeigen", "1"]);
  assert.equal(s.open(), undefined);
  assert.equal(await s.edit(), "");
  await s.lost();
  await present({ source: "compact" }, s.ctx());
  assert.equal(await s.edit(), "");
});

test("„Karte lesen“ ist mitgeliefert an und gilt auf Profil, Projekt und Sitzung; die nähere Ebene geht vor", async (t) => {
  const s = await setup(t);
  const set = (ebene, wert) => setField(s.harness, { ebene, id: { projekt: "alpha", sitzung: "s-1" }[ebene], feld: "karteLesen", wert });
  const stops = async () => { await s.lost(); return Boolean(await s.edit()); };
  assert.equal(await stops(), true, "mitgeliefert");
  await set("profil", false);
  assert.equal(await stops(), false, "Profil aus");
  await set("projekt", true);
  assert.equal(await stops(), true, "Projekt an");
  await set("sitzung", false);
  assert.equal(await stops(), false, "Sitzung aus");
  await set("profil", true);
  await set("projekt", false);
  await set("sitzung", true);
  assert.equal(await stops(), true, "Sitzung an");
});

test("Der Hook-Aufruf „hook.mjs karte“ ist beim Start angemeldet und meldet ohne Netz, dass die Karte fehlt", async (t) => {
  const s = await setup(t);
  const hooks = JSON.parse(fs.readFileSync(path.join(source, "hooks", "hooks.json"), "utf8")).hooks.SessionStart[0].hooks;
  assert.ok(hooks.some((entry) => entry.command.endsWith("hook.mjs\" karte")));
  const env = { ...s.env, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "s-1" };
  const run = (input, args = []) => {
    const ran = spawnSync(process.execPath, [path.join(s.plugin, "core", "hook.mjs"), ...args], { cwd: s.dir, input: JSON.stringify({ session_id: "s-1", cwd: s.dir, ...input }), encoding: "utf8", env });
    return ran.stdout ? JSON.parse(ran.stdout).hookSpecificOutput : null;
  };
  assert.match(run({ hook_event_name: "SessionStart", source: "compact" }, ["karte"]).additionalContext, /ließ sich gerade nicht lesen/u);
  assert.equal(run({ hook_event_name: "SessionStart", source: "compact", agent_id: "a-1" }, ["karte"]), null, "ein Agent bekommt ihn nicht");
  const denied = run({ hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(s.dir, "neu.txt"), content: "x" } });
  assert.match(denied.permissionDecisionReason, /Karte 1 ist bei dir nicht angekommen/u);
});

test("Kommt der Text einer Karte aus einer Datei, verlangt der Harness Problem, Intent, Goal, Scope und den Plan", async (t) => {
  const s = cards(t);
  const file = path.join(s.base, "karte.md");
  const lines = ["**Problem:** Die Liste ist unsortiert.", "**Intent:** Man findet Einträge.", "**Goal:** Sortiert nach Name.", "**Scope:** Nur die Liste."];
  const make = (order, plan = "- [ ] Sortieren") => { write(file, `## Auftrag\n\n${order.join("\n")}\n\n## Acceptance Criteria\n\n${plan}\n`); return s.run(["karte", "anlegen", "--titel", "Liste sortieren", "--datei", file]); };
  for (const [index, name] of ["Problem", "Intent", "Goal", "Scope"].entries()) await assert.rejects(make(lines.filter((_, at) => at !== index)), new RegExp(`Dem Text fehlt: ${name}\\.`, "u"));
  await assert.rejects(make(lines.slice(0, 1)), /Dem Text fehlt: Intent, Goal, Scope\./u);
  await assert.rejects(make(lines, ""), /Dem Text fehlt: der Plan als Checkliste\./u);
  assert.equal(s.github.issues.size, 0);
  assert.equal((await make(lines)).ok, true);
});
