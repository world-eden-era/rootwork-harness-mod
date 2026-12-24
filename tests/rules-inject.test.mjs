// Regelblock, Regeln für Tester und Prüfer und das, was eine Sitzung beim Start bekommt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readSettings, setField } from "../mod/core/lib/settings.mjs";
import { handle as sessionStart } from "../mod/core/rules/session-start.mjs";
import { ruleCount, rules } from "../mod/core/rules/text.mjs";
import { makeHarness, write } from "./helpers.mjs";

const context = (answer) => answer?.hookSpecificOutput?.additionalContext ?? "";
const software = (h) => setField(h.harness, { ebene: "projekt", id: "app", feld: "arbeitsweg", wert: "software" });
const project = (h) => { const dir = path.join(h.harness, "user-projects", "app"); fs.mkdirSync(path.join(dir, ".git"), { recursive: true }); return dir; };
const session = (h, extra = {}) => ({ harness: h.harness, cwd: h.harness, env: h.env, settings: readSettings(h.harness), session: "s-1", project: null, ...extra });

test("Regelblock: höchstens 15 Regeln, je eine Zeile, ohne Zitate und ohne Fundnummern", () => {
  const block = rules("block.md");
  assert.equal(ruleCount(block), 15);
  const lines = block.split(/\r?\n/u).filter(Boolean);
  assert.ok(lines.every((line) => line.startsWith("- ") || line.startsWith("# ")), "jede Regel steht in einer Zeile");
  assert.doesNotMatch(block, /\[Owner|Anlass|Stichpunkt|\bF\d{2,}\b/u);
  for (const needed of [/super-board/u, /direkt .*einfach .*erweitert .*software/u, /Geprüft gegen:/u]) assert.match(block, needed);
});

test("Bei jeder Nachricht kommt der Block; ist der Sitzung schon alles gesagt, kommt nichts dazu", (t) => {
  const h = makeHarness(t, { settings: { startfrage: false } });
  h.hook({ hook_event_name: "SessionStart", source: "startup" });
  assert.ok(context(h.hook({ hook_event_name: "UserPromptSubmit", prompt: "Hallo" })).startsWith(rules("block.md")));
  assert.equal(context(h.hook({ hook_event_name: "UserPromptSubmit", prompt: "Weiter" })), rules("block.md"));
});

test("Agenten bekommen den Block mit dem geltenden Weg; wo super-board arbeitet, dazu die Regeln für Tester und Prüfer, auch als Agent eines Workflows", async (t) => {
  const h = makeHarness(t);
  const dir = project(h);
  const start = (cwd) => context(h.hook({ hook_event_name: "SubagentStart", agent_id: "a-1", agent_type: "workflow-subagent" }, { cwd }));
  assert.equal(start(dir), `${rules("block.md")}\n\nHier gilt der erweiterte Weg (eingestellt für den ganzen Harness). Projekt: app.\n\n${rules("checkers.md")}`);
  await setField(h.harness, { ebene: "harness", feld: "arbeitsweg", wert: "einfach" });
  await software(h);
  assert.equal(start(dir), `${rules("block.md")}\n\nHier gilt der Software-Weg (eingestellt für das Projekt app). Projekt: app.\n\n${rules("checkers.md")}`);
  assert.doesNotMatch(start(h.harness), /testest oder prüfst/u, "der Harness selbst ist auf dem einfachen Weg");
  await setField(h.harness, { ebene: "harness", feld: "arbeitsweg", wert: "software" });
  assert.ok(start(h.harness).endsWith(rules("checkers.md")), "steht der ganze Harness auf Software, gelten sie auch in seinem Ordner");
});

test("Start: der geltende Weg in einem Satz, mit seiner Herkunft", async (t) => {
  const h = makeHarness(t);
  assert.match((await sessionStart({}, session(h))).context, /^Hier gilt der erweiterte Weg \(eingestellt für den ganzen Harness\)/u);
  await software(h);
  assert.match((await sessionStart({}, session(h, { project: "app" }))).context, /^Hier gilt der Software-Weg \(eingestellt für das Projekt app\)/u);
  await setField(h.harness, { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: "direkt" });
  assert.match((await sessionStart({}, session(h, { project: "app" }))).context, /^Hier gilt der direkte Weg \(eingestellt für diese Sitzung\): du erledigst die Arbeit an einer Karte, die es schon gibt/u);
  await setField(h.harness, { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: "einfach" });
  assert.match((await sessionStart({}, session(h, { project: "app" }))).context, /^Hier gilt der einfache Weg /u);
});

test("Start: die Rollentabelle des Harness, wenn es sie gibt", async (t) => {
  const h = makeHarness(t);
  assert.doesNotMatch((await sessionStart({}, session(h))).context, /Rollen der Sitzungen/u);
  write(path.join(h.harness, "docs", "08-sessions-rollen.md"), [
    "# Rollen", "", "| Session-Titel | Rolle | seit |", "|---|---|---|",
    "| **Orchestrator** (diese Sitzung) | `hält den Stand` | seit 01.12.2026 |", `| Bau | ${"baut sehr viel ".repeat(20)}| 02.12.2026 |`, "",
  ].join("\n"));
  const text = (await sessionStart({}, session(h))).context;
  assert.match(text, /\n- Orchestrator: hält den Stand \(seit 01\.12\.2026\)\n/u);
  assert.match(text, /- Bau: (baut sehr viel )+.* … \(seit 02\.12\.2026\)/u);
  assert.doesNotMatch(text, /Session-Titel/u);
});

test("Start: die Kopfzeile der Rollentabelle ist nie eine Sitzung, wie sie auch heißt", async (t) => {
  const h = makeHarness(t);
  const file = path.join(h.harness, "docs", "08-sessions-rollen.md");
  for (const [head, rule] of [["| Sitzung | Rolle | seit |", "|---|---|---|"], ["| Wer | Was | Wann |", "| :-- | :-: | --: |"], ["| Name | Aufgabe | Beginn", "| - | - | -"]]) {
    write(file, ["# Rollen", "", head, rule, "| Bau --- Haupthaus | baut | 02.12.2026 |", "| Prüfung | prüft | 03.12.2026 |", ""].join("\n"));
    const text = (await sessionStart({}, session(h))).context;
    assert.deepEqual(text.split("\n").filter((line) => line.startsWith("- ")), ["- Bau --- Haupthaus: baut (seit 02.12.2026)", "- Prüfung: prüft (seit 03.12.2026)"]);
  }
});

test("Start: ein zu langer Block wird einmal beim Start gemeldet und nicht gekürzt", async (t) => {
  const h = makeHarness(t, { settings: { startfrage: false } });
  assert.doesNotMatch((await sessionStart({ source: "startup" }, session(h))).context, /Regelblock hat/u);
  await setField(h.harness, { ebene: "harness", feld: "regeln.hoechstens", wert: "10" });
  assert.match((await sessionStart({ source: "startup" }, session(h))).context, /Der Regelblock hat 15 Regeln, eingestellt sind höchstens 10/u);
  assert.doesNotMatch((await sessionStart({ source: "compact" }, session(h))).context, /Regelblock hat/u);
  assert.ok(context(h.hook({ hook_event_name: "UserPromptSubmit" })).startsWith(rules("block.md")));
});

test("Start: ein Lauf ohne Bedienung im Software-Weg bekommt die Prüfregeln, eine bediente Sitzung nicht", async (t) => {
  const h = makeHarness(t);
  await setField(h.harness, { ebene: "harness", feld: "arbeitsweg", wert: "einfach" });
  await software(h);
  const start = async (attended, project) => (await sessionStart({}, session(h, { project, env: { ...h.env, CLAUDE_CODE_SESSION_ATTENDED: attended } }))).context;
  assert.ok((await start("0", "app")).includes(rules("checkers.md")));
  assert.ok(!(await start("1", "app")).includes(rules("checkers.md")));
  assert.ok(!(await start("0", null)).includes(rules("checkers.md")));
});
