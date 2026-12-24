// Gleichnamige Aufgaben (Fehler 71) und was unter einer Aufgabe steht (Fehler 103): nichts verschwindet, und ein zweiter Lauf legt nichts doppelt an.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { write } from "./helpers.mjs";
import { fakeGitHub, harnessImport, leererHarness, paket, projekt } from "./importer-helpers.mjs";

const LISTE = "# Offen\n\n## Website\n\n- [ ] Testen\n- [ ] Impressum\n\n## App\n\n- [ ] Testen\n- [ ] Testen\n";

function mitListe(t, text = LISTE) {
  const h = leererHarness(t);
  const dir = projekt(h, "shop");
  write(path.join(dir, "TODO.md"), text);
  return { h, dir, github: fakeGitHub({ repo: "test/shop" }), notiz: path.join(h.harness, "runtime", "harness", "import", "shop.json") };
}
const anlegen = (h, github) => harnessImport(h, github, ["ausfuehren", "--projekt", "shop"]);
const vorschau = (h, github) => harnessImport(h, github, ["vorschau", "--projekt", "shop"]);
const woher = (issue) => /^- \*\*Where:\*\* (.+)$/mu.exec(issue.body)[1];

test("Gleichnamige Aufgaben werden alle angelegt, und jede Karte nennt ihre Herkunft", async (t) => {
  const { h, github, notiz } = mitListe(t);
  const vorher = await vorschau(h, github);
  assert.deepEqual(vorher.daten.karten.map((k) => k.titel), ["Testen", "Impressum", "Testen", "Testen"]);
  assert.ok(vorher.daten.hinweise.some((satz) => /heißt wie eine andere Karte .* Das betrifft 2 Einträge, zum Beispiel „Testen \(TODO\.md, Offen › App\)“/u.test(satz)), vorher.daten.hinweise.join("\n"));

  assert.equal((await anlegen(h, github)).ok, true);
  assert.deepEqual(github.issues.map((i) => [i.title.split(": ")[1], woher(i)]), [
    ["Testen", "Import aus `TODO.md`, Abschnitt „Offen › Website“"], ["Impressum", "Import aus `TODO.md`, Abschnitt „Offen › Website“"],
    ["Testen", "Import aus `TODO.md`, Abschnitt „Offen › App“"], ["Testen", "Import aus `TODO.md`, Abschnitt „Offen › App“"],
  ]);
  assert.equal(new Set(github.issues.map((i) => /quelle=(.+) herkunft/u.exec(i.body)[1])).size, 4);

  // Weder mit der Notiz des ersten Laufs noch ohne sie (anderer Rechner) entsteht etwas doppelt.
  for (const ohneNotiz of [false, true]) {
    if (ohneNotiz) fs.rmSync(notiz);
    const wieder = await anlegen(h, github);
    assert.equal(wieder.ok, true, wieder.satz);
    assert.deepEqual([wieder.daten.angelegt.karten, wieder.daten.ergaenzt, github.issues.length], [0, 0, 4]);
  }
});

test("Karten mit dem alten Schlüssel gehören der Aufgabe aus ihrem Abschnitt; nur die fehlende kommt dazu", async (t) => {
  const { h, github } = mitListe(t, "## Website\n\n- [ ] Testen\n\n## App\n\n- [ ] Testen\n");
  github.board();
  // So sah die Karte einer früheren Fassung aus: Schlüssel aus Datei und Titel, der Abschnitt als Stand.
  github.add({ titel: "✨ [feature] import: Testen", status: "Building", text: "## Context\n- **Where:** Import aus `TODO.md`\n- **Stand in der Quelle:** App\n\n<!-- rootwork-importer:quelle=aufgabe:TODO.md:testen herkunft=shop -->\n" });
  const answer = await anlegen(h, github);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(github.issues.length, 2);
  assert.match(woher(github.issues[1]), /Website/u);
  assert.match(github.issues[0].body, /quelle=aufgabe:TODO\.md:app:testen/u);
  assert.equal(github.issues[0].status, "Building");
  assert.equal((await anlegen(h, github)).daten.angelegt.karten, 0);
});

test("Eine Aufgabe, die wie ein Arbeitspaket heißt, bleibt eine eigene Karte", async (t) => {
  const { h, dir, github } = mitListe(t, "- [ ] Kasse bauen\n");
  paket(path.join(dir, "docs", "packages", "kasse"), { titel: "Kasse bauen" });
  paket(path.join(dir, "docs", "packages", "kasse-zwei"), { titel: "Kasse bauen" });
  assert.equal((await anlegen(h, github)).ok, true);
  assert.deepEqual(github.issues.map(woher), ["Import aus `docs/packages/kasse`", "Import aus `docs/packages/kasse-zwei`", "Import aus `TODO.md`"]);
});

test("Eine umbenannte Überschrift macht aus einer Karte keine zweite, eine neue gleichnamige Aufgabe schon", async (t) => {
  const { h, dir, github } = mitListe(t, "## Website\n\n- [ ] Testen\n");
  await anlegen(h, github);
  write(path.join(dir, "TODO.md"), "## Internetseite\n\n- [ ] Testen\n");
  assert.equal((await anlegen(h, github)).daten.angelegt.karten, 0);
  assert.equal(github.issues.length, 1);
  // Die alte ist erledigt und geschlossen, unter „App“ steht eine neue: Die geht nicht in der alten auf.
  github.issues[0].state = "CLOSED";
  write(path.join(dir, "TODO.md"), "## App\n\n- [ ] Testen\n");
  assert.equal((await anlegen(h, github)).daten.angelegt.karten, 1);
  assert.equal(github.issues.length, 2);
});

test("Notizen unter einer Aufgabe stehen in der Karte, Zeilen ohne Haken nennt die Vorschau", async (t) => {
  const { h, github } = mitListe(t, [
    "# Offen", "", "Diese Liste führt Anna.", "", "- [ ] Impressum ergänzen", "  Wichtig: bis 5. Januar, Anschrift Musterweg 1", "  - [x] Anschrift prüfen", "  - Punkt ohne Haken darunter", "", "  ```", "  ## Muster", "  - [ ] kein Schritt", "  ```", "",
    "- Punkt ohne Haken", "1. [ ] Kasse prüfen", "+ [ ] Logo", "  mehr dazu", "",
  ].join("\n"));
  const { daten } = await vorschau(h, github);
  assert.deepEqual(daten.karten.map((k) => [k.titel, k.planpunkte]), [["Impressum ergänzen", 1], ["Kasse prüfen", 0], ["Logo", 0]]);
  assert.deepEqual(daten.hinweise.filter((satz) => /Zeilen einer Aufgabenliste/u.test(satz)), ["Zeilen einer Aufgabenliste, die zu keiner Aufgabe mit Haken gehören, kommen nicht mit. Das betrifft 2 Einträge, zum Beispiel „Diese Liste führt Anna. (TODO.md)“."]);

  assert.equal((await anlegen(h, github)).ok, true);
  const [impressum, , logo] = github.issues;
  assert.match(impressum.body, /- \*\*Notizen:\*\*\n\n {2}> Wichtig: bis 5\. Januar, Anschrift Musterweg 1\n {2}> - Punkt ohne Haken darunter\n {2}>\n {2}> ```\n {2}> ## Muster\n {2}> - \[ \] kein Schritt\n {2}> ```\n/u);
  assert.match(impressum.body, /## Acceptance Criteria\n- \[x\] Anschrift prüfen\n\n/u);
  assert.match(logo.body, /- \*\*Notizen:\*\* mehr dazu\n/u);
});
