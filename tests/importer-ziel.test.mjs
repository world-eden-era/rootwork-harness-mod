// Kein Projekt landet im falschen (Fehler 66): Name, Ordner und Quelle gehören zusammen, sonst hält der Import an und nennt beide Ordner.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { git, makeRepo, write } from "./helpers.mjs";
import { fakeGitHub, harnessImport, leererHarness, mit, projekt } from "./importer-helpers.mjs";

/** Der Satz nennt beide Ordner, und auf GitHub ist nichts entstanden. */
function falsch(answer, github, ...ordner) {
  assert.equal(answer.ok, false, answer.satz);
  assert.equal(answer.code, "ORDNER_FALSCH", answer.satz);
  for (const dir of ordner) assert.ok(answer.satz.includes(dir), `${dir} fehlt in: ${answer.satz}`);
  assert.equal(github.issues.length, 0);
}

test("Ein zweiter Import mit dem alten Ordner im Feld legt nichts in das neue Projekt", async (t) => {
  const h = leererHarness(t);
  const alt = projekt(h, "alt");
  const neu = projekt(h, "neu");
  write(path.join(alt, "TODO.md"), "- [ ] Aufgabe aus ALT\n");
  write(path.join(neu, "TODO.md"), "- [ ] Aufgabe aus NEU\n");
  const github = fakeGitHub({ repo: "test/neu" });
  // Genau diese beiden Schalter schickt das Fenster, wenn nach dem ersten Import nur das Projekt gewechselt wird.
  for (const befehl of ["vorschau", "ausfuehren"]) falsch(await harnessImport(h, github, [befehl, "--projekt", "neu", "--pfad", alt]), github, alt, neu);
  falsch(await harnessImport(h, github, ["ausfuehren", "--projekt", "neu", "--pfad", path.join(alt, "TODO.md")]), github, alt, neu);
  const richtig = await harnessImport(h, github, ["vorschau", "--projekt", "neu"]);
  assert.deepEqual(richtig.daten.karten.map((k) => k.titel), ["Aufgabe aus NEU"]);
});

test("Ein gleichnamiger Ordner woanders übernimmt nie den Ordner des ersten Projekts", async (t) => {
  const h = leererHarness(t);
  const erster = path.join(h.base, "eins", "shop");
  const zweiter = path.join(h.base, "zwei", "shop");
  for (const [dir, repo] of [[erster, "test/shop"], [zweiter, "test/shop-neu"]]) {
    makeRepo(dir);
    git(dir, "remote", "add", "origin", `https://github.com/${repo}.git`);
  }
  write(path.join(erster, "TODO.md"), "- [ ] Aus dem ersten\n");
  write(path.join(zweiter, "TODO.md"), "- [ ] Aus dem zweiten\n");
  const github = fakeGitHub({ repo: "test/shop" });
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--pfad", erster])).ok, true);
  assert.deepEqual(github.issues.map((i) => i.title), ["✨ [feature] import: Aus dem ersten"]);

  const anderes = fakeGitHub({ repo: "test/shop-neu" });
  falsch(await harnessImport(h, anderes, ["ausfuehren", "--pfad", zweiter]), anderes, erster, zweiter);
  assert.equal(path.resolve(mit(h, github).settings.projekte.shop.ordner), erster);
  // Derselbe Ordner darf wieder, auch mit dem Namen dazu.
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "shop", "--pfad", erster])).ok, true);
  assert.equal(github.issues.length, 1);
});

test("Dieselbe Datei kommt nicht in ein zweites Projekt, eine andere schon", async (t) => {
  const h = leererHarness(t);
  const alt = projekt(h, "alt");
  const neu = projekt(h, "neu");
  const export1 = write(path.join(h.base, "ablage", "trello.json"), { name: "Alt", lists: [{ id: "l", name: "Offen" }], cards: [{ id: "c1", name: "Karte aus ALT", idList: "l" }] });
  assert.equal((await harnessImport(h, fakeGitHub({ repo: "test/alt" }), ["ausfuehren", "--projekt", "alt", "--pfad", export1])).ok, true);
  const github = fakeGitHub({ repo: "test/neu" });
  falsch(await harnessImport(h, github, ["ausfuehren", "--projekt", "neu", "--pfad", export1]), github, alt, neu);
  // Unter demselben Dateinamen liegt später ein anderer Export: Der gehört niemandem.
  write(export1, { name: "Neu", lists: [{ id: "l", name: "Offen" }], cards: [{ id: "c9", name: "Karte aus NEU", idList: "l" }] });
  const vorschau = await harnessImport(h, github, ["vorschau", "--projekt", "neu", "--pfad", export1]);
  assert.match(vorschau.satz, /Gelesen aus .*trello\.json, die Karten kommen in das Projekt im Ordner .*neu\./u);
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "neu", "--pfad", export1])).ok, true);
  assert.deepEqual(github.issues.map((i) => i.title), ["✨ [feature] import: Karte aus NEU"]);
});

test("Ein Unterordner ist kein eigenes Projekt, mit seinem Projekt zusammen aber eine Quelle", async (t) => {
  const h = leererHarness(t);
  const dir = projekt(h, "verein");
  write(path.join(dir, "notizen", "liste.md"), "- [ ] Satzung schreiben\n");
  const github = fakeGitHub({ repo: "test/verein" });
  falsch(await harnessImport(h, github, ["vorschau", "--pfad", path.join(dir, "notizen")]), github, dir, path.join(dir, "notizen"));
  const mitProjekt = await harnessImport(h, github, ["vorschau", "--projekt", "verein", "--pfad", path.join(dir, "notizen")]);
  assert.deepEqual(mitProjekt.daten.karten.map((k) => k.titel), ["Satzung schreiben"]);
});

test("Liegt unter demselben Namen später ein anderes Repo, gelten die alten Kartennummern nicht", async (t) => {
  const h = leererHarness(t);
  const dir = projekt(h, "shop");
  write(path.join(dir, "TODO.md"), "- [ ] Testen\n");
  assert.equal((await harnessImport(h, fakeGitHub({ repo: "test/shop" }), ["ausfuehren", "--projekt", "shop"])).ok, true);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  write(path.join(projekt(h, "shop", { remote: "test/anderes" }), "TODO.md"), "- [ ] Testen\n");
  const github = fakeGitHub({ repo: "test/anderes" });
  github.add({ titel: "Etwas ganz anderes", status: "Backlog" });
  const answer = await harnessImport(h, github, ["ausfuehren", "--projekt", "shop"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(github.issues.map((i) => i.title), ["Etwas ganz anderes", "✨ [feature] import: Testen"]);
});
