// Ob eine Karte gut genug ist, um danach zu arbeiten (Fehler 137): nicht nur, ob Auftrag und Plan dastehen, sondern ob sich danach arbeiten und prüfen lässt.
import assert from "node:assert/strict";
import test from "node:test";
import { quality } from "../mod/core/cards/quality.mjs";
import { buildText } from "../mod/core/cards/text.mjs";
import { setup } from "./cards-helpers.mjs";

const card = (plan, more = {}) => buildText({ problem: "Die Liste der Mitglieder ist unsortiert.", intent: "Man findet einen Eintrag schnell wieder.", goal: "Die Liste steht nach Nachnamen.", scope: "Nur die Seite der Mitglieder.", plan, ...more });

test("Eine gute Karte hat nichts zu beanstanden", () => {
  assert.deepEqual(quality(card(["Die Liste steht nach Nachnamen", "Ein neuer Eintrag steht nach dem Speichern an der richtigen Stelle"])), { fehler: [], hinweise: [] });
});

test("Platzhalter und Ein-Wort-Schritte sind kein Plan, nach dem jemand prüfen kann", () => {
  const { fehler } = quality(card(["Liste sortieren", "Testen", "TODO: Suche", "Kopf, Fuß, Rand usw."]));
  assert.equal(fehler.length, 3);
  assert.match(fehler.join("\n"), /Schritt 2 „Testen“/u);
  assert.match(fehler.join("\n"), /Schritt 3/u);
  assert.match(fehler.join("\n"), /Schritt 4/u);
});

test("Unterpunkte machen aus einem knappen Schritt einen prüfbaren", () => {
  const text = card(["Testen"]).replace("- [ ] Testen", "- [ ] Testen\n  - [ ] Die Liste zeigt Anna vor Berta");
  assert.deepEqual(quality(text).fehler, []);
});

test("Auftrag: fehlende und inhaltsleere Punkte werden genannt", () => {
  const { fehler } = quality(card(["Die Liste steht nach Nachnamen"], { problem: "kaputt", scope: "TBD" }));
  assert.match(fehler.join("\n"), /Problem „kaputt“/u);
  assert.match(fehler.join("\n"), /Scope „TBD“/u);
  assert.match(quality("## Acceptance Criteria\n- [ ] Die Liste steht nach Nachnamen\n").fehler.join("\n"), /Auftrag/u);
  assert.match(quality(card([])).fehler.join("\n"), /kein Plan/u);
});

test("Unmessbare Wörter und zu viele Schritte sind ein Hinweis, kein Halt", () => {
  const soft = quality(card(["Die Seite soll moderner aussehen", "Die Seite lädt schneller als in 2 Sekunden"]), { board: true });
  assert.deepEqual(soft.fehler, []);
  assert.match(soft.hinweise.join("\n"), /Schritt 1 .*moderner/u);
  assert.doesNotMatch(soft.hinweise.join("\n"), /Schritt 2/u);
  const many = card(Array.from({ length: 7 }, (_, index) => `Seite ${index + 1} zeigt die Liste`));
  assert.match(quality(many, { board: true }).hinweise.join("\n"), /7 Schritte/u);
  assert.deepEqual(quality(many).hinweise, []);
});

test("Auf einem Board muss lesbar dastehen, worauf die Karte wartet", () => {
  const good = card(["Die Liste steht nach Nachnamen"]);
  assert.deepEqual(quality(good, { board: true }).fehler, []);
  assert.deepEqual(quality(good.replace("- None.", "- #12 — liefert die Daten"), { board: true }).fehler, []);
  assert.match(quality(good.replace("- None.", ""), { board: true }).fehler.join("\n"), /Blocked by/u);
  assert.match(quality(good.replace(/## Blocked by[\s\S]*$/u, ""), { board: true }).fehler.join("\n"), /Blocked by/u);
  assert.match(quality(good.replace("- None.", "- None, aber #26 zuerst"), { board: true }).fehler.join("\n"), /Blocked by/u);
  // Ohne Board wartet niemand auf diese Zeile.
  assert.deepEqual(quality(good.replace("- None.", "")).fehler, []);
});

test("Eine Karte mit Verweis auf die Spec braucht ihren Auftrag nicht noch einmal", () => {
  assert.deepEqual(quality("## Auftrag\n\nSpec mit ## Auftrag: #4\n\n## Acceptance Criteria\n- [ ] Die Liste steht nach Nachnamen\n").fehler, []);
});

test("karte liste nennt je Karte, was an Auftrag und Plan nicht reicht", async (t) => {
  const { github, run } = setup(t);
  github.add({ titel: "Gut", spalte: "Ready", body: card(["Die Liste steht nach Nachnamen"]) });
  github.add({ titel: "Schwach", spalte: "Ready", body: card(["Testen"]) });
  const listed = await run(["karte", "liste", "--spalte", "Ready"]);
  assert.match(listed.text, /#1 Gut .*Güte: reicht/u);
  assert.match(listed.text, /#2 Schwach .*Güte: Schritt 1 „Testen“/u);
});

test("Eine neue Karte nennt beim Anlegen gleich, was an ihr noch nicht reicht; Reihenfolge und Art gehen mit", async (t) => {
  const { github, run, karte } = setup(t);
  assert.match((await run(karte([], ["Testen"]))).satz, /Schritt 1 „Testen“/u);
  assert.doesNotMatch((await run(karte())).satz, /Schritt/u);
  await run(karte(["--nach", "1,#2", "--art", "bug"]));
  assert.match(github.issues.get(3).body, /## Blocked by\n- #1 — .+\n- #2 — .+/u);
  assert.ok(github.issues.get(3).labels.includes("bug"));
  await assert.rejects(run(karte(["--nach", "morgen"])), /Nummern/u);
  await assert.rejects(run(karte(["--art", "egal"])), /bug, feature, qa/u);
});
