import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { commands } from "../mod/core/importer/commands.mjs";
import { einsortieren, planen, stand, ziel } from "../mod/core/importer/index.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { beispiel, fakeGitHub, harnessImport, leererHarness, mit, projekt } from "./importer-helpers.mjs";
import { read, write } from "./helpers.mjs";

const lauf = async (ctx, args = { projekt: "beispiel" }) => (await commands.ausfuehren.run(ctx, args)).daten;
const karte = (github, titel) => github.issues.find((i) => i.title.endsWith(titel));
const stateDatei = (h) => path.join(h.harness, "runtime", "harness", "import", "beispiel.json");

test("Die Vorschau liest Projektdatei, Arbeitspakete und Aufgabenliste und legt nichts an", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub();
  const answer = await commands.vorschau.run(mit(h, github), { projekt: "beispiel" });
  const { daten } = answer;
  assert.equal(daten.name, "Beispielprojekt");
  assert.deepEqual(daten.phasen, ["Grundlagen", "Ausbau"]);
  assert.deepEqual(daten.karten.map((k) => [k.titel, k.phase, k.planpunkte, k.status]), [
    ["Zielgruppen beschreiben", "Grundlagen", 0, "neu"],
    ["Kostenplan aufstellen", "Grundlagen", 2, "neu"],
    ["Geschichten einlesen", "Ausbau", 2, "neu"],
    ["Altes Vorhaben", null, 1, "neu"],
    ["Impressum ergänzen", null, 2, "neu"],
    ["Logo tauschen", null, 0, "neu"],
  ]);
  assert.deepEqual(daten.ausgelassen, []);
  assert.match(answer.satz, /6 Karten, davon 6 neu und 0 schon da, in 2 Projektphasen/u);
  assert.equal(github.issues.length, 0);
});

test("Der Import legt Projektphasen, Karten, Abnahmen und Meilenstein an und verdoppelt beim zweiten Lauf nichts", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub();
  const ctx = mit(h, github);
  const erster = await lauf(ctx);
  assert.deepEqual(erster.angelegt, { karten: 6, phasen: 2, abnahmen: 2 });
  assert.deepEqual(erster.fehler, []);
  assert.equal(erster.unterbrochen, null);
  assert.equal(github.issues.length, 10);

  const grundlagen = karte(github, "Grundlagen");
  assert.equal(grundlagen.title, "Grundlagen");
  assert.deepEqual(grundlagen.labels, ["projektphase"]);
  assert.deepEqual(grundlagen.dates, { "Start date": "2027-01-04", "Target date": "2027-02-01" });
  const abnahme = karte(github, "Abnahme Projektphase: Grundlagen");
  assert.equal(grundlagen.subs.at(-1), abnahme.number);
  assert.equal(abnahme.milestone, "Start");
  assert.equal(github.milestones[0].dueOn, "2027-02-01T12:00:00Z");

  const erledigt = karte(github, "Zielgruppen beschreiben");
  assert.equal(erledigt.title, "✨ [feature] import: Zielgruppen beschreiben");
  assert.equal(erledigt.state, "CLOSED");
  assert.equal(erledigt.parent, grundlagen.number);
  const paket = karte(github, "Geschichten einlesen");
  assert.match(paket.body, /## Auftrag[\s\S]*\*\*Problem:\*\* Es fehlt etwas\.[\s\S]*Lies die Geschichten ein\./u);
  assert.match(paket.body, /## Acceptance Criteria\n- \[x\] Ordner steht\.\n- \[ \] Alle Geschichten sind gelesen\./u);
  assert.equal(paket.parent, karte(github, "Ausbau").number);
  assert.deepEqual(erster.ohnePhase.map((k) => k.titel), ["Impressum ergänzen"]);

  assert.match(github.boards[0].readme, /## Problem\n\nAusgedachtes Problem/u);
  assert.equal(github.boards[0].title, "Beispielprojekt");
  assert.match(read(path.join(h.harness, ".rootwork-harness", "settings.json")).projekte.beispiel.importiert, /^\d{4}-\d{2}-\d{2}$/u);

  const zweiter = await lauf(ctx);
  assert.deepEqual([zweiter.angelegt, zweiter.ergaenzt], [{ karten: 0, phasen: 0, abnahmen: 0 }, 0]);
  assert.equal(github.issues.length, 10);

  // Auch ohne die Notiz des ersten Laufs werden die Karten erkannt.
  fs.rmSync(stateDatei(h));
  const dritter = await lauf(ctx);
  assert.deepEqual([dritter.angelegt, dritter.ergaenzt], [{ karten: 0, phasen: 0, abnahmen: 0 }, 0]);
  assert.equal(dritter.schonDa, 10 - 2 - 2);
  assert.equal(github.issues.length, 10);
});

test("Eine Karte, die schon auf GitHub liegt, wird nicht neu angelegt, sondern unter ihre Projektphase gehängt", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub({ org: false });
  github.add({ titel: "✨ [feature] shop: Kostenplan aufstellen" });
  github.add({ titel: "Etwas ganz anderes" });
  const ctx = mit(h, github);
  const vorschau = (await commands.vorschau.run(ctx, { projekt: "beispiel" })).daten;
  assert.deepEqual(vorschau.karten.filter((k) => k.status === "schonDa").map((k) => k.titel), ["Kostenplan aufstellen", "Etwas ganz anderes"]);
  const result = await lauf(ctx);
  assert.equal(result.angelegt.karten, 5);
  assert.equal(github.issues[0].parent, karte(github, "Grundlagen").number);
  // Ohne Datumsfelder stehen die Daten im Text der Projektphase.
  assert.match(karte(github, "Grundlagen").body, /\*\*Beginn:\*\* 2027-01-04\n\*\*Ende:\*\* 2027-02-01/u);
});

test("Wenn GitHub mittendrin abbricht, macht der nächste Lauf dort weiter", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub();
  github.stoerung = (aufruf) => { if (aufruf === "issue create" && github.issues.length === 3) throw new HarnessError("GitHub nimmt gerade keine weiteren Anfragen an.", "GRENZE"); };
  const ctx = mit(h, github);
  const erster = await lauf(ctx);
  assert.match(erster.unterbrochen, /keine weiteren Anfragen/u);
  assert.equal(read(path.join(h.harness, ".rootwork-harness", "settings.json")).projekte.beispiel.importiert, undefined);
  github.stoerung = null;
  const zweiter = await lauf(ctx);
  assert.equal(zweiter.unterbrochen, null);
  assert.equal(github.issues.length, 10);
  assert.equal(new Set(github.issues.map((i) => i.title)).size, 10);
});

test("Ohne Repo auf GitHub wird nichts angelegt und kein Repo erzeugt", async (t) => {
  const h = beispiel(t, { remote: false });
  const github = fakeGitHub();
  await assert.rejects(lauf(mit(h, github)), { code: "REPO_FEHLT" });
  assert.equal(github.calls.length, 0);
  assert.equal(github.issues.length, 0);
});

test("Ein Projekt ohne Angabe oder mit einer Datei ohne Projekt wird abgelehnt", (t) => {
  const h = beispiel(t);
  const ctx = mit(h, fakeGitHub(), {});
  assert.throws(() => ziel(ctx, {}), { code: "PROJEKT_FEHLT" });
  assert.throws(() => ziel(ctx, { pfad: path.join(h.dir, "TODO.md") }), { code: "PROJEKT_FEHLT" });
});

test("Ein Trello-Export wird mit Listen, Checklisten und archivierten Karten gelesen", async (t) => {
  const h = beispiel(t);
  const file = write(path.join(h.base, "trello.json"), {
    name: "Ausgedachtes Board",
    lists: [{ id: "l1", name: "Doing" }, { id: "l2", name: "Fertig" }, { id: "l3", name: "Irgendwann" }],
    cards: [
      { id: "c1", name: "Flyer gestalten", desc: "Ein Flyer für das Fest.", idList: "l1", pos: 1 },
      { id: "c2", name: "Saal gebucht", idList: "l2", pos: 2 },
      { id: "c3", name: "Alte Idee", idList: "l3", pos: 3, closed: true },
      { id: "c4", name: "Sponsoren fragen", idList: "l3", pos: 4 },
    ],
    checklists: [{ idCard: "c1", pos: 1, checkItems: [{ name: "Entwurf", state: "complete", pos: 1 }, { name: "Druck", state: "incomplete", pos: 2 }] }],
  });
  const plan = await planen(mit(h, fakeGitHub()), { id: "beispiel", ordner: h.dir, quelle: file, eigenerPfad: true });
  assert.deepEqual(plan.karten.map((k) => [k.titel, k.spalte, k.erledigt, k.plan.length]), [["Flyer gestalten", "Building", false, 2], ["Saal gebucht", "Done", true, 0], ["Sponsoren fragen", "Backlog", false, 0]]);
  assert.equal(plan.karten[2].kontext, "Trello-Liste „Irgendwann“");
  assert.deepEqual(plan.ausgelassen.map((a) => a.titel), ["Alte Idee"]);
});

test("Ein eigener Ordner mit Markdown-Dateien wird als Paket oder Aufgabenliste gelesen", async (t) => {
  const h = beispiel(t);
  const dir = path.join(h.base, "notizen");
  write(path.join(dir, "07-verein-gruenden.md"), "# Verein\n\n## Auftrag\n\nGründe den Verein.\n\n## Abnahme\n\n- [ ] Satzung steht\n");
  write(path.join(dir, "liste.md"), "- [ ] Konto eröffnen\n- [ ] Logo\n");
  write(path.join(dir, "leer.md"), "Nur Text.\n");
  const ctx = mit(h, fakeGitHub(), {});
  const target = ziel(ctx, { pfad: dir });
  assert.equal(target.id, "notizen");
  const plan = await planen(ctx, target, { online: false });
  assert.deepEqual(plan.karten.map((k) => [k.titel, k.auftrag, k.plan.length]), [["Verein gruenden", "Gründe den Verein.", 1], ["Konto eröffnen", null, 0], ["Logo", null, 0]]);
  assert.deepEqual(plan.ausgelassen.map((a) => a.titel), ["leer.md"]);
});

test("Zur Wahl stehen die Ordner, die noch nicht importiert sind, mit ihrer Vorschau aus den Dateien", async (t) => {
  const h = beispiel(t, { settings: { projekte: { fertig: { importiert: "2026-12-01" } } } });
  fs.mkdirSync(path.join(h.harness, "user-projects", "leer"));
  fs.mkdirSync(path.join(h.harness, "user-projects", "fertig"));
  const github = fakeGitHub();
  const { daten } = await commands.quellen.run(mit(h, github, {}), {});
  assert.deepEqual(daten.quellen.map((q) => [q.id, q.karten.length]), [["beispiel", 6], ["leer", 0]]);
  assert.equal(github.calls.length, 0);
});

test("Einsortieren hängt eine Karte unter ihre Projektphase, die Abnahme bleibt unten", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub();
  const ctx = mit(h, github);
  const result = await lauf(ctx);
  const [{ nummer }] = result.ohnePhase;
  assert.deepEqual((await stand(ctx, "beispiel")).ohnePhase.map((k) => k.nummer), [nummer]);
  await assert.rejects(einsortieren(ctx, "beispiel", [nummer], "Gibt es nicht"), /Vorhanden: Grundlagen, Ausbau/u);
  await einsortieren(ctx, "beispiel", [nummer], "grundlagen");
  const grundlagen = karte(github, "Grundlagen");
  assert.equal(grundlagen.subs.at(-2), nummer);
  assert.equal(grundlagen.subs.at(-1), karte(github, "Abnahme Projektphase: Grundlagen").number);
  assert.deepEqual((await stand(ctx, "beispiel")).ohnePhase, []);
});

test("Anlegen darf nur ein Mensch; die Vorschau darf auch eine Sitzung", (t) => {
  const h = beispiel(t);
  const nein = h.cli(["import", "ausfuehren", "--projekt", "beispiel"], { session: true });
  assert.equal(nein.ok, false);
  assert.match(nein.satz, /nur ein Mensch/u);
});

test("Der Satz zum Einsortieren stimmt überall: Er verspricht nichts, und im Terminal steht darunter, was du sagen kannst", async (t) => {
  const h = beispiel(t);
  const mitPhasen = await harnessImport(h, fakeGitHub(), ["ausfuehren", "--projekt", "beispiel"]);
  assert.match(mitPhasen.satz, /1 Karte hat noch keine Projektphase\./u);
  assert.doesNotMatch(mitPhasen.satz, /Claude|sortiert/u);
  // `text` druckt nur das Terminal; im Fenster geht der Auftrag von selbst an die Sitzung (mod/tests/harness.test.ts).
  assert.match(mitPhasen.text, /^Einsortieren kann sie Claude: Sag in einer Sitzung „Sortiere die Karten von beispiel ein\.“$/mu);
  assert.equal(mitPhasen.daten.phasen, 2);

  const ohne = leererHarness(t);
  write(path.join(projekt(ohne, "shop"), "TODO.md"), "- [ ] Impressum\n- [ ] Logo\n");
  const answer = await harnessImport(ohne, fakeGitHub({ repo: "test/shop" }), ["ausfuehren", "--projekt", "shop"]);
  assert.match(answer.satz, /2 Karten haben keine Projektphase, denn das Projekt hat noch keine\. Auf der Roadmap stehen sie unter „Ohne Projektphase“\./u);
  assert.doesNotMatch(`${answer.satz} ${answer.text}`, /Claude/u);
  assert.equal(answer.daten.phasen, 0);
});
