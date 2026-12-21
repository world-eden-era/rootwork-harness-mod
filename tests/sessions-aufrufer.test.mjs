// Die Aufrufer anderer Teile: die Arbeitsweg-Sperre (current), das Fenster (current, list, listInWork) und der Import (createCard, board). Dazu der Bereich „sitzung“,
// die Hooks am Anfang und Ende einer Sitzung und der Agententyp.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { handle as way } from "../mod/core/guards/way.mjs";
import { kartenTeil } from "../mod/core/importer/cards.mjs";
import { cards, local, PARTS } from "../mod/core/window/commands.mjs";
import { current, list, typeOf } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup } from "./cards-helpers.mjs";
import { read, write } from "./helpers.mjs";

const prompt = (file, text) => write(file, `${JSON.stringify({ type: "user", isMeta: true, message: { content: "meta" } })}\n${JSON.stringify({ type: "user", message: { content: [{ type: "text", text }] } })}\n`);

test("current liefert die ganze Karte mit Plan, Typ und karte; höchstens einen Takt alt", async (t) => {
  const s = setup(t);
  assert.equal(await current(s.ctx()), null);
  await s.run(s.karte());
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"]);
  const card = await current(s.ctx());
  assert.equal(card.nummer, 1);
  assert.deepEqual(card.plan.map((step) => step.stand), ["laeuft", "offen"]);
  assert.equal(card.goal, "Sortiert nach Name.");
  assert.deepEqual([card.typ, card.karte.nummer, card.karte.titel], ["bauer", 1, "Liste sortieren"]);
  const calls = s.github.calls.length;
  await current(s.ctx());
  assert.equal(s.github.calls.length, calls, "innerhalb eines Takts ohne Netz");
  await s.run(["karte", "haken", "1", "1"]);
  assert.equal((await current(s.ctx())).plan[0].stand, "erledigt", "nach einem eigenen Schreiben frisch gelesen");
});

test("ohne gemeldete Karte raten Zweig und Startauftrag", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  const { git } = await import("./helpers.mjs");
  git(s.dir, "switch", "-q", "-c", "issue-1-liste");
  assert.equal((await current(s.ctx({ sitzung: "s-zweig" }))).nummer, 1);
  git(s.dir, "switch", "-q", "main");
  const transcript = path.join(s.base, "t.jsonl");
  prompt(transcript, "Bitte Karte 1 bauen.\n\nAgententyp: Bauer");
  await store.update(s.harness, "s-prompt", (record) => { record.transcript = transcript; });
  const found = await current(s.ctx({ sitzung: "s-prompt" }));
  assert.deepEqual([found.nummer, found.typ], [1, "bauer"]);
  prompt(transcript, "Karte 1 und Karte 2 ansehen.");
  await store.update(s.harness, "s-zwei", (record) => { record.transcript = transcript; });
  assert.equal(await current(s.ctx({ sitzung: "s-zwei" })), null, "zwei Nummern: nicht raten");
});

test("Agententyp: gesagt, als Agent gestartet, Zeile im Startauftrag, sonst Orchestrator", (t) => {
  const s = setup(t);
  const transcript = path.join(s.base, "t.jsonl");
  prompt(transcript, "Agententyp: Prüfer");
  assert.equal(typeOf({ typ: "tester", agentType: "rootwork-harness:bauer" }), "tester");
  assert.equal(typeOf({ agentType: "rootwork-harness:bauer", transcript }), "bauer");
  assert.equal(typeOf({ agentType: "code-reviewer", transcript }), "pruefer");
  assert.equal(typeOf(null), "orchestrator");
});

test("Sitzung am Anfang merken, als benutzt markieren, Altes wegräumen; am Ende gilt „läuft“ nicht mehr", async (t) => {
  const s = setup(t, { settings: { sitzungenTage: 30, sitzungen: { "s-1": { ready: "jeder" }, alt: { ready: "person", benutzt: "2026-01-01" } } } });
  await store.update(s.harness, "uralt", () => {});
  fs.utimesSync(store.fileOf(s.harness, "uralt"), new Date(0), new Date(0));
  const uralt = read(store.fileOf(s.harness, "uralt"));
  write(store.fileOf(s.harness, "uralt"), { ...uralt, benutzt: 1 });
  const first = s.hook({ hook_event_name: "SessionStart", transcript_path: path.join(s.base, "keins.jsonl") }, { cwd: s.dir });
  assert.doesNotMatch(JSON.stringify(first), /arbeitet an Karte/u);
  assert.equal(store.read(s.harness, "s-1").projekt, "alpha");
  assert.equal(store.read(s.harness, "uralt"), null);
  const settings = read(path.join(s.harness, ".rootwork-harness", "settings.json"));
  assert.equal(settings.sitzungen.alt, undefined);
  assert.match(settings.sitzungen["s-1"].benutzt, /^\d{4}-\d{2}-\d{2}$/u);
  assert.equal(settings.sitzungen["s-1"].ready, "jeder");

  await s.run(s.karte());
  await s.run(["karte", "beginnen", "1"]);
  const again = s.hook({ hook_event_name: "SessionStart" }, { cwd: s.dir });
  assert.match(JSON.stringify(again), /Diese Sitzung arbeitet an Karte 1: Liste sortieren/u);
  assert.equal(list(s.ctx()).length, 1);
  assert.equal((await s.run(["sitzung", "liste"])).daten.sitzungen[0].name, "Orchestrator: #1 Liste sortieren");
  assert.match((await s.run(["sitzung", "aktiv"])).satz, /Karte 1: Liste sortieren\. Noch 2 von 2/u);
  s.hook({ hook_event_name: "SessionEnd" }, { cwd: s.dir });
  assert.equal(list(s.ctx()).length, 0);
  const card = (await s.run(["karte", "zeigen", "1"])).daten.karte;
  assert.deepEqual(card.plan.map((step) => step.stand), ["offen", "offen"]);
});

test("Arbeitsweg-Sperre: beim Abschließen offene Schritte, beim Arbeiten fehlende Punkte", async (t) => {
  const s = setup(t, { settings: { sperren: { arbeitsweg: "sperre" } } });
  s.github.add({ body: "## Auftrag\nBau das.\n\n## Acceptance Criteria\n- [ ] a\n- [x] b\n", zustaendige: ["ich"], spalte: "Ready" });
  const ctx = s.ctx();
  const closing = { tool_input: { command: "gh issue close 1" } };
  assert.match((await way(closing, ctx)).block, /keiner/u);
  await s.run(["karte", "beginnen", "1"]);
  assert.match((await way(closing, s.ctx())).block, /An der Karte 1 ist noch ein Planpunkt offen/u);
  assert.match((await way({ tool_input: { command: "node core/cli.mjs karte abschliessen 1" } }, s.ctx())).block, /Planpunkt/u);
  const hint = await way({ tool_input: { file_path: path.join(s.dir, "x.txt") } }, s.ctx());
  assert.match(hint.hint, /fehlt noch: Problem, Intent, Goal und Scope/u);
});

test("Fenster: eigene Karte und Sitzungen aus sessions, Karten aus listInWork", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"]);
  await s.run(["karte", "beginnen", "1", "--typ", "tester"], { sitzung: "s-2" });
  const data = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.deepEqual(data.meldungen, []);
  assert.deepEqual(data.karte, { nummer: 1, titel: "Liste sortieren" });
  assert.equal(data.sitzungen[0].agententyp, "bauer");
  assert.equal(data.sitzungen[1].agententyp, "tester");
  assert.equal(data.sitzungen[1].name, "Tester: #1 Liste sortieren");
  const found = await cards(s.ctx());
  assert.deepEqual(found.meldungen, []);
  const [card] = found.karten;
  for (const key of ["nummer", "titel", "projekt", "weg", "agententyp", "plan", "kommentare", "zuletzt", "adresse"]) assert.ok(key in card, key);
  assert.deepEqual(card.adresse, { rootwork: "", roadmap: "" });
});

test("Fenster: mit Rootwork und Roadmap führen die Adressen zur Karte", async (t) => {
  const s = setup(t, { settings: { harness: { profil: "p" }, profile: [{ id: "p", name: "P", dienste: { rootwork: { adresse: "https://rootwork.example/" } } }], roadmap: { adresse: "https://claude.ai/artifact/abc" } } });
  await s.run(s.karte());
  await s.run(["karte", "beginnen", "1"]);
  const [card] = (await cards(s.ctx())).karten;
  assert.deepEqual(card.adresse, { rootwork: "https://rootwork.example/#/projects?karte=acme/alpha/1", roadmap: "https://claude.ai/artifact/abc#alpha/1" });
});

test("Fenster: ein Projekt ohne Zugang meldet sich, die anderen kommen trotzdem", async (t) => {
  const s = setup(t, { settings: { projekte: { beta: {} } } });
  await s.run(s.karte());
  await s.run(["karte", "beginnen", "1"]);
  const beta = path.join(s.harness, "user-projects", "beta");
  const { git, makeRepo } = await import("./helpers.mjs");
  makeRepo(beta);
  git(beta, "remote", "add", "origin", "https://github.com/acme/beta.git");
  const ctx = s.ctx();
  const real = ctx.gh;
  ctx.gh = async (args, options) => {
    if (options?.input?.includes('"n":"beta"')) throw Object.assign(new Error("GitHub ist nicht angemeldet. Melde dein Konto an."), { code: "NICHT_ANGEMELDET" });
    return real(args, options);
  };
  const found = await cards(ctx);
  assert.equal(found.karten.length, 1);
  assert.deepEqual(found.meldungen, ["Die Karten von beta lassen sich nicht lesen: GitHub ist nicht angemeldet. Melde dein Konto an."]);
});

test("Import: createCard und das Board aus core/cards", async (t) => {
  const s = setup(t, { github: { board: false } });
  const teil = await kartenTeil(s.ctx());
  await teil.board("alpha");
  assert.equal(s.github.boards.length, 1);
  const nummer = await teil.createCard({ projekt: "alpha", titel: "✨ [feature] import: Eins", text: "## Auftrag\nAus TODO.md übernommen.\n\n## Acceptance Criteria\n- [x] fertig\n", spalte: "Done" });
  assert.equal(nummer, 1);
  const issue = s.github.issues.get(1);
  assert.equal(issue.titel, "✨ [feature] import: Eins");
  assert.equal(issue.spalte, "Done");
});
