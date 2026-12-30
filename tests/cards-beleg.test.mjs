// Ein Schritt wird nur mit Beleg abgehakt: was wo gesehen wurde, auf allen vier Wegen, und der Beleg steht an der Karte unter seinem Schritt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { tickStep } from "../mod/core/cards/index.mjs";
import { checklist, proofsAt } from "../mod/core/cards/text.mjs";
import { belege, setup } from "./cards-helpers.mjs";
import { source } from "./helpers.mjs";

const fails = (promise, code, message = /./u) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, message); return true; });
const PLAN = "## Auftrag\n\nx\n\n## Acceptance Criteria\n- [ ] Erster Schritt\n- [ ] Zweiter Schritt\n\n## Risk\n🟢 klein\n";
const bodyOf = (s, nummer = 1) => s.github.issues.get(nummer).body;
const done = (s, nummer = 1) => checklist(bodyOf(s, nummer)).map((step) => step.done);
/** Die Belege unter jedem Schritt der Karte. */
const proofs = (s, nummer = 1) => checklist(bodyOf(s, nummer)).map((step) => proofsAt(bodyOf(s, nummer), step.zeile));
const writes = (s) => s.github.calls.filter((call) => call.startsWith("issue edit")).length;
const haken = (...words) => ["karte", "haken", "1", ...words];
const card = (s, body = PLAN, labels = []) => s.github.add({ body, labels });

for (const weg of ["direkt", "einfach", "erweitert", "software"]) {
  test(`Weg ${weg}: ohne Beleg bleibt der Schritt offen und die Meldung sagt, was fehlt; mit Beleg steht er unter dem Schritt`, async (t) => {
    const s = setup(t);
    card(s, PLAN, [`weg:${weg}`]);
    await fails(s.run(haken("1")), "BELEG_FEHLT", /beim Schritt „1“ was du gesehen hast und wo du es gesehen hast\..*harness karte haken 1 <Schritt> -- "<was du gesehen hast>" "<wo du es gesehen hast>"/u);
    await fails(s.run(haken("1", "--", "Liste steht sortiert")), "BELEG_FEHLT", /beim Schritt „1“ wo du es gesehen hast\./u);
    await fails(s.run(haken("1", "--", "", "in der App")), "BELEG_FEHLT", /beim Schritt „1“ was du gesehen hast\./u);
    await fails(s.run(haken("1", "--", "-", " ")), "BELEG_FEHLT");
    assert.equal(bodyOf(s), PLAN);
    assert.equal(writes(s), 0);

    await s.run(haken("1", "--", "Liste steht sortiert", "in der App, Reiter Karten"));
    assert.equal(bodyOf(s), PLAN.replace("- [ ] Erster Schritt", "- [x] Erster Schritt\n  ↳ Beleg: Liste steht sortiert · Wo: in der App, Reiter Karten"));
    const shown = await s.run(["karte", "zeigen", "1"]);
    assert.match(shown.text, /\[x\] 1\. Erster Schritt\n {4}↳ Beleg: Liste steht sortiert · Wo: in der App, Reiter Karten\n\[ \] 2\. Zweiter Schritt/u);
    assert.deepEqual(shown.daten.karte.plan.map((step) => step.text), ["Erster Schritt", "Zweiter Schritt"], "der Beleg gehört nicht zum Text des Schritts");
  });
}

test("mehrere Schritte auf einmal: jeder hat seinen Beleg, und fehlt einer, bleiben alle offen", async (t) => {
  const s = setup(t);
  card(s);
  await fails(s.run(haken("1", "2", "--", "eins gesehen", "dort eins")), "BELEG_FEHLT", /beim Schritt „2“ was du gesehen hast und wo du es gesehen hast/u);
  await fails(s.run(haken("1", "2", "--", "eins gesehen", "dort eins", "zwei gesehen")), "BELEG_FEHLT", /beim Schritt „2“ wo du es gesehen hast/u);
  assert.deepEqual(done(s), [false, false]);
  // In der Reihenfolge der genannten Schritte, nicht der Karte.
  const made = await s.run(haken("Zweiter Schritt", "1", "--", "zwei gesehen", "dort zwei", "eins gesehen", "dort eins"));
  assert.match(made.satz, /2 Schritte\. Alle Schritte sind erledigt/u);
  assert.deepEqual(proofs(s), [["↳ Beleg: eins gesehen · Wo: dort eins"], ["↳ Beleg: zwei gesehen · Wo: dort zwei"]]);
  assert.equal(writes(s), 1);
});

test("ein Beleg ohne Anführungszeichen landet nicht als Bruchstück an der Karte", async (t) => {
  const s = setup(t);
  card(s);
  await fails(s.run(haken("1", "--", "Liste", "steht", "sortiert", "in", "der", "App")), "BELEG_UNKLAR", /6 Angaben, zu einem Schritt gehören 2/u);
  await fails(s.run(haken("1", "--", "gesehen", "dort", "--typ", "bauer")), "BELEG_UNKLAR");
  assert.equal(bodyOf(s), PLAN);
});

test("auch wer im Code abhakt, braucht den Beleg", async (t) => {
  const s = setup(t);
  card(s);
  await assert.rejects(tickStep(s.ctx(), { nummer: 1, schritt: 1 }), { code: "BELEG_FEHLT" });
  assert.equal(bodyOf(s), PLAN);
});

test("ein schon abgehakter Schritt bleibt abgehakt und unverändert, und die Meldung sagt das", async (t) => {
  const s = setup(t);
  const old = PLAN.replace("- [ ] Erster", "- [x] Erster");
  card(s, old);
  const again = await s.run(haken("1", ...belege()));
  assert.match(again.satz, /nichts geändert\. Schon abgehakt war „Erster Schritt“/u);
  assert.equal(bodyOf(s), old);
  const both = await s.run(haken("1", "2", "--", "eins gesehen", "dort eins", "zwei gesehen", "dort zwei"));
  assert.match(both.satz, /Abgehakt an Karte 1: 1 Schritt\. Alle Schritte sind erledigt\. Schon abgehakt war „Erster Schritt“/u);
  assert.deepEqual(proofs(s), [[], ["↳ Beleg: zwei gesehen · Wo: dort zwei"]]);
});

test("eine alte Karte mit Haken ohne Beleg schließt wie bisher nach Test und Prüfung", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  card(s, PLAN.replaceAll("- [ ]", "- [x]"));
  await s.run(["karte", "bericht", "1", "--getestet", "Liste geöffnet."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Liste geöffnet, Namen stehen der Reihe nach."]);
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false);
});

test("Windows-Zeilenenden bleiben, und ein Kommentarzeichen im Beleg versteckt den Rest der Karte nicht", async (t) => {
  const s = setup(t);
  card(s, PLAN.replaceAll("\n", "\r\n"));
  await s.run(haken("1", "--", "im Text steht <!-- offen", "in der\nDatei"));
  assert.equal(bodyOf(s), PLAN.replace("- [ ] Erster Schritt", "- [x] Erster Schritt\n  ↳ Beleg: im Text steht <! -- offen · Wo: in der Datei").replaceAll("\n", "\r\n"));
});

test("setzt jemand dazwischen den Haken ohne Beleg oder wirft die Änderung weg, kommt der Beleg beim nächsten Versuch", async (t) => {
  const s = setup(t);
  card(s);
  let count = 0;
  s.github.afterWrite = (issue) => { count += 1; if (count === 1) issue.body = PLAN.replace("- [ ] Erster", "- [x] Erster"); };
  assert.equal((await s.run(haken("1", ...belege()))).daten.versuche, 2);
  assert.deepEqual(proofs(s)[0], ["↳ Beleg: Liste steht sortiert · Wo: in der App, Reiter Karten"]);
});

test("Unterpunkte kommen hinter den Beleg; er bleibt bei seinem Schritt", async (t) => {
  const s = setup(t);
  card(s);
  await s.run(haken("1", "2", "--", "eins gesehen", "dort eins", "zwei gesehen", "dort zwei"));
  await s.run(["karte", "unterpunkte", "1", "--unter", "1", "--", "Unter dem ersten"]);
  await s.run(["karte", "unterpunkte", "1", "--", "Ganz unten"]);
  assert.deepEqual(checklist(bodyOf(s)).map((step) => step.text), ["Erster Schritt", "Unter dem ersten", "Zweiter Schritt", "Ganz unten"]);
  assert.deepEqual(proofs(s), [["↳ Beleg: eins gesehen · Wo: dort eins"], [], ["↳ Beleg: zwei gesehen · Wo: dort zwei"], []]);
  await s.run(haken("Unter dem ersten", "--", "drei gesehen", "dort drei"));
  assert.match(bodyOf(s), /\n {2}- \[x\] Unter dem ersten\n {4}↳ Beleg: drei gesehen · Wo: dort drei\n- \[x\] Zweiter Schritt\n {2}↳ Beleg: zwei gesehen/u);
});

test("Skills und Rollentexte nennen den Befehl mit Beleg", () => {
  for (const file of ["agents/bauer.md", "core/software/zusatz/bauer.md", "skills/arbeitsweg/SKILL.md"]) {
    const named = fs.readFileSync(path.join(source, file), "utf8").match(/harness karte haken[^`]*/gu);
    assert.deepEqual(named, ['harness karte haken <Nummer> <Schritt> -- "<was du gesehen hast>" "<wo>"'], file);
  }
});
