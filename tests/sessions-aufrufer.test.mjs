// Die Aufrufer anderer Teile: das Fenster (current, list, listInWork) und der Import (createCard, board). Dazu der Bereich „sitzung“,
// die Hooks am Anfang und Ende einer Sitzung und der Agententyp.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { kartenTeil } from "../mod/core/importer/cards.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import { cards, local, PARTS } from "../mod/core/window/commands.mjs";
import { current, list, typeOf } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { belege, setup } from "./cards-helpers.mjs";
import { read, write } from "./helpers.mjs";

const prompt = (file, text) => write(file, `${JSON.stringify({ type: "user", isMeta: true, message: { content: "meta" } })}\n${JSON.stringify({ type: "user", message: { content: [{ type: "text", text }] } })}\n`);

test("current liefert die ganze Karte mit Plan, Typ und karte; höchstens einen Takt alt", async (t) => {
  const s = setup(t);
  assert.equal(await current(s.ctx()), null);
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"]);
  const card = await current(s.ctx());
  assert.equal(card.nummer, 1);
  assert.deepEqual(card.plan.map((step) => step.stand), ["laeuft", "offen"]);
  assert.equal(card.goal, "Sortiert nach Name.");
  assert.deepEqual([card.typ, card.karte.nummer, card.karte.titel], ["bauer", 1, "Liste sortieren"]);
  const calls = s.github.calls.length;
  await current(s.ctx());
  assert.equal(s.github.calls.length, calls, "innerhalb eines Takts ohne Netz");
  await s.run(["karte", "haken", "1", "1", ...belege()]);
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

test("Agententyp: als Agent gestartet geht vor der Zeile im Startauftrag; ein fremder Agent folgt der Zeile", (t) => {
  const s = setup(t);
  const transcript = path.join(s.base, "t.jsonl");
  prompt(transcript, "Agententyp: Prüfer");
  assert.equal(typeOf({ agentType: "rootwork-harness:bauer", transcript }), "bauer");
  assert.equal(typeOf({ agentType: "code-reviewer", transcript }), "pruefer");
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

test("Fenster: eigene Karte und Sitzungen aus sessions, Karten aus listInWork", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"]);
  await s.run(["karte", "beginnen", "1", "--typ", "tester"], { sitzung: "s-2" });
  const data = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.deepEqual(data.meldungen, []);
  assert.deepEqual(data.karte, { nummer: 1, titel: "Liste sortieren", projekt: "alpha", weg: "erweitert", adresse: { rootwork: "", roadmap: "" } });
  assert.equal(data.sitzungen[0].agententyp, "bauer");
  assert.equal(data.sitzungen[1].agententyp, "tester");
  assert.equal(data.sitzungen[1].name, "#1 Liste sortieren");
  const found = await cards(s.ctx());
  assert.deepEqual(found.meldungen, []);
  const [card] = found.karten;
  for (const key of ["nummer", "titel", "projekt", "weg", "agententyp", "plan", "kommentare", "zuletzt", "adresse"]) assert.ok(key in card, key);
  assert.deepEqual(card.adresse, { rootwork: "", roadmap: "" });
});

test("Fenster: mit Rootwork und Roadmap führen die Adressen zur Karte; ohne angebundenes Board gibt es keinen Link nach Rootwork", async (t) => {
  const s = setup(t, { settings: { harness: { profil: "p", kartenInRootwork: true }, profile: [{ id: "p", name: "P", dienste: { rootwork: { adresse: "https://rootwork.example/" } } }], roadmap: { adresse: "https://claude.ai/artifact/abc" } } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  const [card] = (await cards(s.ctx())).karten;
  assert.deepEqual(card.adresse, { rootwork: "https://rootwork.example/#/projects?karte=acme/alpha/1", roadmap: "https://claude.ai/artifact/abc#alpha/1" });
  // Die Adresse im Profil allein genügt nicht: Rootwork kennt nur Karten angebundener Boards und sagte sonst „Diese Karte gibt es nicht mehr“.
  await setField(s.harness, { ebene: "projekt", id: "alpha", feld: "kartenInRootwork", wert: false });
  assert.equal((await cards(s.ctx())).karten[0].adresse.rootwork, "");
});

test("Fenster: ein Projekt ohne Zugang meldet sich, die anderen kommen trotzdem", async (t) => {
  const s = setup(t, { settings: { projekte: { beta: {} } } });
  await s.run(s.karte());
  await s.frei();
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
  assert.deepEqual(found.unlesbar, [{ projekt: "beta", nummer: null }]);
  // Fehlt nur die Karte einer Sitzung, gilt nicht das ganze Projekt als ungelesen: Sonst blieben fertige Karten im Fenster stehen.
  await store.update(s.harness, "s-2", (record) => { record.karten = [{ projekt: "alpha", repo: "acme/alpha", nummer: 99 }]; });
  assert.deepEqual((await cards(s.ctx())).unlesbar.filter((entry) => entry.projekt === "alpha"), [{ projekt: "alpha", nummer: 99 }]);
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
