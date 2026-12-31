// Jeder Befehl des Bereichs „karte“ gegen das Ersatz-GitHub.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { checklist, points, saysNothing } from "../mod/core/cards/text.mjs";
import { switchesOf } from "../mod/core/lib/switches.mjs";
import { current } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { belege, setup } from "./cards-helpers.mjs";
import { git, makeRepo } from "./helpers.mjs";

const fails = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); return true; });
const EINFACH = { settings: { harness: { arbeitsweg: "einfach" } } };
const bau = { agent: "a-bau", typ: "bauer" };
const test1 = { agent: "a-test", typ: "tester" };
const pruef = { agent: "a-pruef", typ: "pruefer" };
const spalte = (s, nummer) => s.github.issues.get(nummer).spalte;

test("anlegen schreibt das Ticketformat mit Auftrag, trägt mich ein und stellt die Karte ins Backlog", async (t) => {
  const s = setup(t, EINFACH);
  const made = await s.run(s.karte(["--zitat", "Sortier bitte die Liste."]));
  assert.equal(made.daten.nummer, 1);
  const issue = s.github.issues.get(1);
  assert.deepEqual(issue.labels, ["weg:einfach"]);
  assert.deepEqual(issue.zustaendige, ["ich"]);
  assert.equal(issue.spalte, "Backlog");
  assert.match(issue.body, /^## Auftrag\n\*\*Problem:\*\* Die Liste ist unsortiert\./u);
  assert.match(issue.body, /> Sortier bitte die Liste\./u);
  assert.deepEqual(checklist(issue.body).map((step) => step.text), ["Erster Schritt", "Zweiter Schritt"]);
  assert.deepEqual(points(issue.body), { problem: "Die Liste ist unsortiert.", intent: "Man findet Einträge.", goal: "Sortiert nach Name.", scope: "Nur die Liste." });
});

test("anlegen ohne die vier Punkte oder Schritte nennt, was fehlt", async (t) => {
  const s = setup(t);
  await assert.rejects(s.run(["karte", "anlegen", "--titel", "Kurz", "--problem", "x"]), /--intent, --goal, --scope, die Schritte/u);
  assert.equal(s.github.issues.size, 0);
});

test("auf den Wegen von super-board ohne Zuständigen; ohne Board geht nur der einfache Weg", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "software" } } });
  await s.run(s.karte());
  assert.deepEqual(s.github.issues.get(1).zustaendige, []);
  const ohne = setup(t, { github: { board: false } });
  await fails(ohne.run(ohne.karte()), "BOARD_FEHLT");
  assert.equal(ohne.github.issues.size, 0);
  const einfach = setup(t, { github: { board: false }, ...EINFACH });
  await einfach.run(einfach.karte());
  assert.equal(einfach.github.issues.size, 1);
  assert.equal((await einfach.run(["karte", "spalte", "1", "QA"])).daten.spalte, null);
});

test("beginnen, haken, zeigen und liste; der Statuskommentar bleibt einer und wird geändert", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  assert.equal((await s.run(["karte", "liste"])).daten.karten.length, 0, "Backlog ist nicht in Arbeit");
  await s.frei();
  const begun = await s.run(["karte", "beginnen", "#1", "--typ", "bauer"]);
  assert.equal(begun.daten.spalte, "Building");
  assert.equal(s.github.statusComments(1).length, 1);
  assert.match(s.github.statusComments(1)[0].body, /typ=bauer stand=laeuft schritt=1 -->\n⏳ \*\*Bauer\*\* · läuft · Schritt 1: Erster Schritt/u);

  const before = s.github.issues.get(1).body.replace(/\n/gu, "\r\n");
  s.github.issues.get(1).body = before;
  const ticked = await s.run(["karte", "haken", "1", "Erster Schritt", ...belege()]);
  assert.equal(ticked.daten.offen, 1);
  assert.equal(
    s.github.issues.get(1).body,
    before.replace("- [ ] Erster Schritt", "- [x] Erster Schritt\r\n  ↳ Beleg: Liste steht sortiert · Wo: in der App, Reiter Karten"),
    "Haken und Beleg, sonst nichts",
  );
  assert.equal(s.github.statusComments(1).length, 1);
  assert.match(s.github.statusComments(1)[0].body, /schritt=2/u);

  const shown = await s.run(["karte", "zeigen", "1"]);
  assert.match(shown.text, /\[x\] 1\. Erster Schritt\n {4}↳ Beleg: Liste steht sortiert · Wo: in der App, Reiter Karten\n\[>\] 2\. Zweiter Schritt/u);
  const listed = await s.run(["karte", "liste"]);
  assert.equal(listed.daten.karten.length, 1);
  const [card] = listed.daten.karten;
  assert.equal(card.agententyp, "bauer");
  assert.equal(card.projekt, "alpha");
  assert.deepEqual(card.plan.map((step) => step.stand), ["erledigt", "laeuft"]);
  assert.ok(card.zuletzt > 0);
});

test("haken --fehlgeschlagen zeigt den Schritt als fehlgeschlagen", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  await s.run(["karte", "haken", "1", "2", "--fehlgeschlagen", "Der Test ist rot."]);
  const card = (await s.run(["karte", "zeigen", "1"])).daten.karte;
  assert.deepEqual(card.plan.map((step) => step.stand), ["offen", "fehlgeschlagen"]);
  assert.equal(s.github.statusComments(1).length, 1);
});

test("zwei gleichzeitige Haken an derselben Karte bleiben beide stehen", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await Promise.all([s.run(["karte", "haken", "1", "1", ...belege()]), s.run(["karte", "haken", "1", "2", ...belege()], { sitzung: "s-2" })]);
  assert.deepEqual(checklist(s.github.issues.get(1).body).map((step) => step.done), [true, true]);
});

test("ein importierter Schritt lässt sich mit seinem abgetippten Text abhaken; das unsichtbare Zeichen hinter @ und # tippt niemand mit", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  const issue = s.github.issues.get(1);
  issue.body = issue.body.replace("- [ ] Erster Schritt", "- [ ] @\u2060bea fragen wegen #\u20602");
  assert.match(issue.body, /\u2060/u);
  assert.match((await s.run(["karte", "haken", "1", "@bea fragen wegen #2", ...belege()])).satz, /Abgehakt an Karte 1/u);
  assert.equal(checklist(s.github.issues.get(1).body)[0].done, true);
});

test("ein anders geschriebener Projektname meint das eingetragene Projekt", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  assert.equal((await s.run(["karte", "zeigen", "1", "--projekt", "ALPHA"])).daten.karte.projekt, "alpha");
});

test("mehrere Schritte hakt ein Befehl in einem Zug ab; gibt es einen davon nicht, bleibt alles, wie es war", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  const done = () => checklist(s.github.issues.get(1).body).map((step) => step.done);
  await fails(s.run(["karte", "haken", "1", "1", "9", ...belege(2)]), "SCHRITT_UNBEKANNT");
  assert.deepEqual(done(), [false, false]);
  const before = s.github.calls.length;
  assert.match((await s.run(["karte", "haken", "1", "1", "2", ...belege(2)])).satz, /2 Schritte\. Alle Schritte sind erledigt/u);
  assert.deepEqual(done(), [true, true]);
  const calls = s.github.calls.slice(before);
  assert.equal(calls.filter((call) => call.startsWith("issue edit")).length, 1);
  assert.ok(calls.length <= 4, calls.join(" | "));
});

test("schreibt jemand dazwischen, wird der Haken wiederholt; nach drei Mal meldet er sich", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  const original = s.github.issues.get(1).body;
  let writes = 0;
  s.github.afterWrite = (issue) => { writes += 1; if (writes === 1) issue.body = `${original}\nFremder Satz\n`; };
  const ticked = await s.run(["karte", "haken", "1", "1", ...belege()]);
  assert.equal(ticked.daten.versuche, 2);
  assert.match(s.github.issues.get(1).body, /- \[x\] Erster Schritt[\s\S]*Fremder Satz/u);
  s.github.afterWrite = (issue) => { issue.body = original; };
  await fails(s.run(["karte", "haken", "1", "2", ...belege()]), "HAKEN_WEG");
});

test("eine Nummer meint nur den Schritt an dieser Stelle; auch nach einer fremden Änderung bleibt es derselbe Schritt", async (t) => {
  const s = setup(t);
  await s.run(s.karte([], ["Gleicher Text", "Gleicher Text", "7"]));
  const done = () => checklist(s.github.issues.get(1).body).map((step) => step.done);
  await fails(s.run(["karte", "haken", "1", "7", ...belege()]), "SCHRITT_UNBEKANNT");
  assert.deepEqual(done(), [false, false, false], "ein Schritt, der „7“ heißt, ist nicht Schritt 7");
  // Beim ersten Schreiben kommt jemand dazwischen: Der zweite Versuch meint noch den zweiten Schritt.
  const original = s.github.issues.get(1).body;
  let writes = 0;
  s.github.afterWrite = (issue) => { writes += 1; if (writes === 1) issue.body = `${original}\nFremder Satz\n`; };
  assert.equal((await s.run(["karte", "haken", "1", "2", ...belege()])).daten.versuche, 2);
  assert.deepEqual(done(), [false, true, false]);
  // Fällt der Schritt dabei weg, wird kein anderer abgehakt.
  s.github.afterWrite = (issue) => { issue.body = original.replace("- [ ] 7", "- [ ] Neu"); };
  await fails(s.run(["karte", "haken", "1", "3", ...belege()]), "SCHRITT_UNBEKANNT", /nicht mehr eindeutig/u);
});

test("nur der Zuständige hakt ab und beginnt", async (t) => {
  const s = setup(t);
  s.github.add({ body: "## Auftrag\n\nx\n\n## Acceptance Criteria\n- [ ] a\n", zustaendige: ["anna"], spalte: "Ready" });
  await fails(s.run(["karte", "haken", "1", "1", ...belege()]), "FREMDE_KARTE");
  await fails(s.run(["karte", "beginnen", "1"]), "FREMDE_KARTE");
  assert.equal(spalte(s, 1), "Ready");
});

test("bei mehr als 20 Kommentaren findet der Befehl den eigenen Statuskommentar und liste liest ihn nach", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  const id = s.github.statusComments(1)[0].id;
  for (let i = 0; i < 25; i += 1) s.github.comment(1, `Kommentar ${i}`);
  const card = (await s.run(["karte", "liste"])).daten.karten[0];
  assert.equal(card.plan[0].stand, "laeuft");
  assert.ok(card.zuletzt > 0);
  assert.equal(card.kommentare.length, 20);
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  assert.equal(s.github.statusComments(1).length, 1);
  assert.equal(s.github.statusComments(1)[0].id, id);
  // Ohne den Merker auf dem Rechner (anderer Rechner, gelöschte Datei) sucht er in allen Kommentaren.
  const other = await s.ctx();
  (await import("../mod/core/sessions/store.mjs")).remove(other.harness, "s-1");
  await (await import("../mod/core/cards/index.mjs")).setStatus(other, { nummer: 1, stand: "wartet" });
  assert.equal(s.github.statusComments(1).length, 1);
});

test("notiz und bericht schreiben Kommentare mit Kennung", async (t) => {
  const s = setup(t, EINFACH);
  await s.run(s.karte());
  await s.run(["karte", "notiz", "1", "Bitte", "ansehen"]);
  await fails(s.run(["karte", "bericht", "1", "--geprueft", "Sieht gut aus."]), "OFFEN");
  await fails(s.run(["karte", "bericht", "1", "--getestet", "a", "--geprueft", "b"]), "ZWEI_BERICHTE");
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await s.run(["karte", "bericht", "1", "--getestet", "Liste geöffnet."]);
  await s.run(["karte", "bericht", "1", "--getan", "Sortiert.", "--geprueft", "Liste geöffnet, Namen stehen der Reihe nach.", "--typ", "pruefer"]);
  const bodies = s.github.issues.get(1).comments.map((id) => s.github.comments.get(id).body);
  assert.match(bodies[0], /^<!-- harness-notiz sitzung=s-1 typ=sitzung -->\nBitte ansehen$/u);
  assert.match(bodies[1], /^<!-- harness-bericht sitzung=s-1 typ=sitzung test=ja pruefung=nein -->\n\[qa\] \[report\] ✅ fertig/u);
  assert.match(bodies[2], /^<!-- harness-bericht sitzung=s-1 typ=pruefer pruefung=ja -->\n\[reviewer\] \[report\] ✅ fertig/u);
  assert.match(bodies[2], /✅ Geprüft: Liste geöffnet/u);
});

test("ready: nach Herkunft, nur aus den erlaubten Spalten und auf „nur du“ nur für Menschen", async (t) => {
  const s = setup(t, { settings: { harness: { ready: "herkunft" } } });
  await s.say("Sortier bitte die Liste nach Name.");
  s.github.add({ body: "## Problem\nx\n", spalte: "Backlog" });
  await fails(s.run(["karte", "ready", "1"]), "HERKUNFT");
  await s.run(["karte", "ready", "1"], { mensch: true });
  assert.equal(spalte(s, 1), "Ready");
  await s.run(s.karte(["--zitat", "Sortier bitte die Liste"]));
  await s.run(["karte", "ready", "2"]);
  assert.equal(spalte(s, 2), "Ready");
  s.github.issues.get(2).spalte = "Review";
  await fails(s.run(["karte", "ready", "2"]), "READY_AUS");
  const nur = setup(t, { settings: { harness: { ready: "person" } } });
  await nur.run(nur.karte());
  await fails(nur.run(["karte", "spalte", "1", "Ready"]), "NUR_PERSON");
  const alle = setup(t, { settings: { harness: { ready: "jeder" } } });
  alle.github.add({ body: "x", spalte: "Blocked" });
  await alle.run(["karte", "ready", "1"]);
  assert.equal(spalte(alle, 1), "Ready");
});

test("anlegen --spalte Ready läuft über dieselbe Regel; Blocked braucht einen Grund", async (t) => {
  const s = setup(t, EINFACH);
  await s.say("Sortier bitte die Liste.");
  assert.equal((await s.run(s.karte(["--spalte", "Ready", "--zitat", "Das hat er nie gesagt."]))).daten.spalte, "Backlog");
  assert.equal(spalte(s, 1), "Backlog");
  s.github.issues.clear();
  await s.run(s.karte(["--spalte", "Ready", "--zitat", "Sortier bitte die Liste."]));
  assert.equal(spalte(s, 1), "Ready");
  await fails(s.run(["karte", "spalte", "1", "Blocked"]), "GRUND_FEHLT");
  await s.run(["karte", "spalte", "1", "Blocked", "--grund", "Es fehlt die Entscheidung."]);
  assert.equal(spalte(s, 1), "Blocked");
  assert.match([...s.github.comments.values()].at(-1).body, /## Blockade\n\nEs fehlt die Entscheidung\./u);
  await fails(s.run(["karte", "beginnen", "1"]), "BLOCKIERT");
});

test("eigene Spaltennamen gelten beim Verschieben und in der Liste", async (t) => {
  const s = setup(t, { settings: { board: { spalten: { Building: "In Arbeit" } } }, github: { columns: ["Backlog", "Ready", "In Arbeit", "QA", "Review", "Blocked", "Done"] } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  assert.equal(spalte(s, 1), "In Arbeit");
  const card = (await s.run(["karte", "liste"])).daten.karten[0];
  assert.equal(card.spalte, "Building");
});

test("zurueck: mit Befund, nach Ready oder QA, nach drei Runden nach Blocked", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  s.github.issues.get(1).spalte = "Review";
  await fails(s.run(["karte", "zurueck", "1", "--befund", "x"]), "NUR_PRUEFER");
  await fails(s.run(["karte", "zurueck", "1", "--typ", "tester", "--befund", "x", "--wo", "test"]), "NUR_PRUEFER");
  await fails(s.run(["karte", "zurueck", "1", "--typ", "pruefer"]), "BEFUND_FEHLT");
  assert.equal((await s.run(["karte", "zurueck", "1", "--typ", "tester", "--befund", "Bleibt unsortiert."])).daten.spalte, "Ready");
  s.github.issues.get(1).spalte = "Review";
  assert.equal((await s.run(["karte", "zurueck", "1", "--typ", "pruefer", "--befund", "Test fehlt.", "--wo", "test"])).daten.spalte, "QA");
  // Zählung auch, wenn die Rückgaben nicht mehr unter den letzten 20 Kommentaren stehen.
  for (let i = 0; i < 25; i += 1) s.github.comment(1, `Kommentar ${i}`);
  const third = await s.run(["karte", "zurueck", "1", "--typ", "pruefer", "--befund", "Immer noch falsch."]);
  assert.deepEqual([third.daten.spalte, third.daten.runde], ["Blocked", 3]);
  assert.match(third.satz, /Frag jetzt den Owner/u);
  assert.equal(spalte(s, 1), "Blocked");
});

test("abschliessen auf dem erweiterten Weg: Bauer, Tester und Prüfer sind verschiedene Agenten, dann Done und geschlossen", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await fails(s.run(["karte", "beginnen", "1"], bau), "NUR_PERSON");
  await fails(s.run(["karte", "spalte", "1", "Building"], bau), "NUR_PERSON");
  await s.frei();
  await s.run(["karte", "beginnen", "1"], bau);
  await fails(s.run(["karte", "abschliessen", "1"]), "OFFEN");
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)], bau);
  await fails(s.run(["karte", "spalte", "1", "Done"]), "KEIN_TEST");
  await fails(s.run(["karte", "bericht", "1", "--getestet", "Selbst angesehen."], bau), "FALSCHER_TYP");
  await fails(s.run(["karte", "bericht", "1", "--getestet", "Selbst angesehen.", "--typ", "tester"], bau), "FALSCHER_TYP");
  await fails(s.run(["karte", "bericht", "1", "--geprueft", "Vor dem Test."], pruef), "KEIN_TEST");
  await s.run(["karte", "bericht", "1", "--getestet", "Liste geöffnet, der Reihe nach."], test1);
  await fails(s.run(["karte", "abschliessen", "1"]), "KEINE_PRUEFUNG");
  await fails(s.run(["karte", "bericht", "1", "--geprueft", "Noch einmal ich.", "--typ", "pruefer"], test1), "FALSCHER_TYP");
  await s.run(["karte", "bericht", "1", "--geprueft", "Liste der Reihe nach."], pruef);
  assert.match([...s.github.comments.values()].at(-1).body, /^<!-- harness-bericht sitzung=s-1 agent=a-pruef typ=pruefer pruefung=ja -->/u);
  // Eine Änderung nach der Prüfung macht sie ungültig.
  await s.run(["karte", "unterpunkte", "1", "--", "Noch etwas"], bau);
  await s.run(["karte", "haken", "1", "3", ...belege()], bau);
  await fails(s.run(["karte", "abschliessen", "1"], pruef), "KEIN_TEST");
  await s.run(["karte", "bericht", "1", "--getestet", "Alles drei."], test1);
  await s.run(["karte", "bericht", "1", "--geprueft", "Alles drei."], pruef);
  await s.run(["karte", "abschliessen", "1"], pruef);
  assert.equal(spalte(s, 1), "Done");
  assert.equal(s.github.issues.get(1).offen, false);
  assert.match(s.github.statusComments(1)[0].body, /stand=fertig/u);
  assert.equal((await s.run(["karte", "liste"])).daten.karten.length, 0);
});

test("ein Agent ohne festen Typ, der gearbeitet oder getestet hat, prüft dieselbe Karte nicht", async (t) => {
  const s = setup(t);
  const [eins, zwei] = [{ agent: "a-frei-1" }, { agent: "a-frei-2" }];
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--typ", "bauer"], eins);
  await s.run(["karte", "haken", "1", "1", "2", "--typ", "bauer", ...belege(2)], eins);
  await fails(s.run(["karte", "bericht", "1", "--getestet", "Selbst angesehen.", "--typ", "tester"], eins), "SELBST_GEPRUEFT");
  await s.run(["karte", "bericht", "1", "--getestet", "Liste geöffnet.", "--typ", "tester"], zwei);
  await fails(s.run(["karte", "bericht", "1", "--geprueft", "Noch einmal ich.", "--typ", "pruefer"], zwei), "SELBST_GEPRUEFT");
});

test("auf dem einfachen Weg testet und prüft die Sitzung selbst, in zwei Berichten", async (t) => {
  const s = setup(t, EINFACH);
  await s.run(s.karte([], ["Nur ein Schritt"]));
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  await fails(s.run(["karte", "bericht", "1", "--geprueft", "Ergebnis angesehen."]), "KEIN_TEST");
  await s.run(["karte", "bericht", "1", "--getestet", "Ergebnis geöffnet."]);
  await s.run(["karte", "bericht", "1", "--geprueft", "Ergebnis angesehen."]);
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false);
});

test("Offenes hält die Karte offen, bis ein neuer Bericht ohne Offenes dasteht; „nichts“ in jeder üblichen Form ist nichts Offenes", async (t) => {
  for (const said of ["nichts", "Keine offenen Punkte.", "Es steht nichts offen", "nichts, alles erledigt", "gar nichts", "es fehlt nichts", "-", "n/a"]) assert.equal(saysNothing(said), true, said);
  for (const said of ["Safari fehlt noch", "nichts unter Firefox getestet", "nichts erledigt", "alles offen", "alle Punkte offen", "alles erledigt außer dem Export", "keine Punkte geprüft", "noch 2"]) assert.equal(saysNothing(said), false, said);
  const s = setup(t, EINFACH);
  await s.run(s.karte([], ["Nur ein Schritt"]));
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  const report = (...args) => s.run(["karte", "bericht", "1", ...args]);
  await report("--getestet", "a gesehen");
  await report("--geprueft", "b gelesen");
  assert.match((await report("--getestet", "noch einmal", "--offen", "Der Export stürzt ab")).satz, /schließt die Karte erst nach einem neuen Bericht ohne Offenes/u);
  await fails(s.run(["karte", "abschliessen", "1"]), "KEIN_TEST", /Der Export stürzt ab/u);
  await report("--getestet", "Export geht", "--offen", "Keine offenen Punkte.");
  await fails(s.run(["karte", "abschliessen", "1"]), "KEINE_PRUEFUNG");
  await report("--geprueft", "b gelesen", "--offen", "Kontrast nicht gemessen");
  await fails(s.run(["karte", "abschliessen", "1"]), "KEINE_PRUEFUNG", /Kontrast nicht gemessen/u);
  await report("--geprueft", "Kontrast gemessen");
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false);
});

test("das Etikett an der Karte geht der Einstellung vor; einen Weg mit weniger Prüfung wählt nur der Mensch", async (t) => {
  const s = setup(t);
  await fails(s.run(s.karte(["--weg", "einfach"])), "WEG_NICHT_GEWAEHLT");
  await fails(s.run(s.karte(["--weg", "schnell"])), "WEG_UNBEKANNT");
  await fails(s.run(s.karte(["--weg", "direkt"])), "DIREKT_NEU");
  assert.equal(s.github.issues.size, 0);
  await s.say("Nimm dafür den einfachen Weg.");
  await s.run(s.karte(["--weg", "einfach"]));
  assert.deepEqual(s.github.issues.get(1).labels, ["weg:einfach"]);
  assert.equal((await s.run(["karte", "zeigen", "1"])).daten.karte.weg, "einfach");
  await s.run(["karte", "weg", "1", "software"]);
  assert.deepEqual(s.github.issues.get(1).labels, ["weg:software"]);
  for (const nothing of ["Kannst du das direkt hochladen?", "Soll das direkt oder einfach sein? Karte 1", "Karte 1 nicht direkt."]) { await s.say(nothing); await fails(s.run(["karte", "weg", "1", "direkt"]), "WEG_NICHT_GEWAEHLT"); }
  await s.say("Mach Karte 1 direkt.");
  await s.run(["karte", "weg", "1", "direkt"]);
  assert.deepEqual(s.github.issues.get(1).labels, ["weg:software", "weg:direkt"]);
  const card = (await s.run(["karte", "zeigen", "1"])).daten.karte;
  assert.deepEqual([card.weg, card.danach], ["direkt", "software"]);
});

test("Der Link auf die geteilte Roadmap nennt das Projekt so, wie die Seite es kennt, auch wenn es mit einem Umlaut beginnt", async (t) => {
  const s = setup(t, { settings: { roadmap: { adresse: "https://claude.ai/artifact/ausgedacht" } } });
  const dir = path.join(s.harness, "user-projects", "Übung");
  makeRepo(dir);
  git(dir, "remote", "add", "origin", "https://github.com/acme/alpha.git");
  const { daten } = await s.run(s.karte(), { cwd: dir });
  const card = (await s.run(["karte", "zeigen", String(daten.karte?.nummer ?? 1)], { cwd: dir })).daten.karte;
  assert.equal(card.adresse.roadmap, "https://claude.ai/artifact/ausgedacht#bung/1");
});

test("Unterkarten: jede mit eigenem Weg; getestet und geprüft wird nach der Auftragskarte, die sich zuletzt schließt", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.run(s.karte(["--unter", "1", "--weg", "direkt"], ["Teil A"]));
  await s.run(s.karte(["--unter", "1", "--weg", "software"], ["Teil B"]));
  assert.deepEqual([2, 3].map((nummer) => s.github.issues.get(nummer).eltern), [1, 1]);
  const part = (await s.run(["karte", "zeigen", "2"])).daten.karte;
  assert.deepEqual([part.weg, part.danach, part.eltern.nummer], ["direkt", "erweitert", 1]);
  await s.run(["karte", "haken", "1", "1", "2", ...belege(2)]);
  await fails(s.run(["karte", "abschliessen", "1"]), "UNTERKARTEN_OFFEN");
  await s.frei(2);
  await s.run(["karte", "beginnen", "2"], bau);
  await s.run(["karte", "haken", "2", "1", ...belege()], bau);
  await s.run(["karte", "bericht", "2", "--getestet", "Teil A da."], test1);
  await s.run(["karte", "bericht", "2", "--geprueft", "Teil A stimmt."], pruef);
  assert.match((await s.run(["karte", "abschliessen", "2"], pruef)).satz, /Unter Auftragskarte 1 sind noch 1 Karten offen/u);
  s.github.issues.get(3).offen = false;
  await s.run(["karte", "abschliessen", "1"]);
  assert.equal(s.github.issues.get(1).offen, false, "Test und Prüfung stehen an den Unterkarten");
});

test("ein Auftrag des Menschen im Chat gibt eine Karte auf dem einfachen Weg frei, ein Nein nicht", async (t) => {
  const s = setup(t, EINFACH);
  s.github.add({ body: "## Problem\nx\n", zustaendige: ["ich"], spalte: "Backlog", labels: ["weg:einfach"] });
  await fails(s.run(["karte", "beginnen", "1"]), "HERKUNFT");
  await s.say("Fang mit Karte 1 bitte nicht an.");
  await fails(s.run(["karte", "beginnen", "1"]), "HERKUNFT");
  await s.say("Fang mit Karte 1 bitte nicht an.", "Mach jetzt Karte 1.");
  assert.equal((await s.run(["karte", "beginnen", "1"])).daten.spalte, "Building");
});

test("mehrere Agenten einer Sitzung haben jeder seine Karte; mehr als erlaubt laufen nicht zugleich", async (t) => {
  const s = setup(t, { settings: { board: { gleichzeitig: 2 } } });
  for (const nummer of [1, 2, 3]) { await s.run(s.karte()); await s.frei(nummer); }
  await s.run(["karte", "beginnen", "1"], bau);
  await s.run(["karte", "beginnen", "2"], { agent: "a-bau-2", typ: "bauer" });
  await fails(s.run(["karte", "beginnen", "3"], { agent: "a-bau-3", typ: "bauer" }), "VOLL");
  assert.equal((await current(s.ctx(bau))).nummer, 1);
  assert.equal((await current(s.ctx({ agent: "a-bau-2", typ: "bauer" }))).nummer, 2);
  assert.equal((await s.run(["karte", "liste"])).daten.karten.length, 2);
  assert.equal(store.typeOf(store.read(s.harness, "s-1")), null, "der Typ eines Agenten gilt nicht für die Sitzung");
});

test("ohne Statuskommentar bleibt GitHub sauber, und die Liste zeigt den Stand trotzdem", async (t) => {
  const s = setup(t, { settings: { board: { statuskommentar: false } } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  await s.run(["karte", "haken", "1", "1", ...belege()]);
  assert.equal(s.github.statusComments(1).length, 0);
  assert.deepEqual((await s.run(["karte", "liste"])).daten.karten[0].plan.map((step) => step.stand), ["erledigt", "laeuft"]);
});

test("unterpunkte stehen unter ihrem Schritt; stand setzt den Statuskommentar", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  const made = await s.run(["karte", "unterpunkte", "1", "--unter", "1", "--", "Namen lesen", "Namen ordnen"]);
  assert.deepEqual([made.daten.gesamt, made.daten.offen], [4, 4]);
  assert.match(s.github.issues.get(1).body, /- \[ \] Erster Schritt\n {2}- \[ \] Namen lesen\n {2}- \[ \] Namen ordnen\n- \[ \] Zweiter Schritt/u);
  await s.run(["karte", "stand", "1", "wartet", "--text", "Auf den Owner"]);
  assert.match(s.github.statusComments(1)[0].body, /stand=wartet[\s\S]*Auf den Owner/u);
  await fails(s.run(["karte", "stand", "1", "schlaeft"]), "STAND_FEHLT");
});

test("ein vertippter Schalter wird gemeldet, statt still zu verschwinden; jeder benutzte Schalter steht in der Hilfe", async (t) => {
  const s = setup(t);
  await fails(s.run(["karte", "haken", "1", "1", "--projct", "alpha"]), "SCHALTER_UNBEKANNT");
  const { commands: karte } = await import("../mod/core/cards/commands.mjs");
  for (const [name, { hilfe, run }] of Object.entries(karte)) {
    const kinds = switchesOf(hilfe);
    for (const [, key] of String(run).matchAll(/\bargs\.([a-z]+)/gu)) if (!["rest"].includes(key)) assert.ok(key in kinds, `karte ${name}: --${key} fehlt in der Hilfe`);
  }
});

test("bei mehreren Boards fragt der Befehl, welches; die Wahl bleibt gemerkt", async (t) => {
  const s = setup(t);
  s.github.boards.push({ id: "PVT_9", number: 9, title: "Zweites", url: "u", linked: true, field: { id: "F_9", options: ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"].map((name, at) => ({ id: `z${at}`, name })) } });
  await fails(s.run(s.karte()), "BOARD_UNKLAR");
  assert.equal(s.github.issues.size, 0);
  await fails(s.run(["karte", "board"], { mensch: true }), "BOARD_UNKLAR");
  await s.run(["karte", "board", "--nummer", "9"], { mensch: true });
  await s.run(s.karte());
  assert.equal(s.github.issues.size, 1);
});

test("board: ein neues bekommt die sieben Spalten, ein vorhandenes bleibt, wie es ist; nur ein Mensch", async (t) => {
  const s = setup(t, { github: { board: false } });
  const made = await s.run(["karte", "board"], { mensch: true });
  assert.equal(made.daten.neu, true);
  assert.deepEqual(s.github.boards[0].field.options.map((o) => o.name), ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"]);
  assert.equal(s.github.boards[0].linked, true);
  const again = await s.run(["karte", "board"], { mensch: true });
  assert.equal(again.daten.neu, false);
  assert.equal(s.github.boards.length, 1);
  s.github.boards.push({ id: "PVT_9", number: 9, title: "Altes Board", url: "u", linked: false, field: { id: "F_9", options: [{ id: "a", name: "Todo" }] } });
  s.github.boards[0].linked = false;
  const old = await s.run(["karte", "board", "--nummer", "9"], { mensch: true });
  assert.deepEqual(old.daten.fehlt, ["Backlog", "Ready", "Building", "QA", "Review", "Blocked", "Done"]);
  assert.equal(s.github.boards[1].field.options.length, 1, "keine Spalte geändert");
  const cli = s.cli(["karte", "board", "--projekt", "alpha"], { session: true });
  assert.equal(cli.code, "NUR_PERSON");
});

test("ohne Repo auf GitHub sagt der Befehl das und legt keins an", async (t) => {
  const s = setup(t);
  const { git } = await import("./helpers.mjs");
  git(s.dir, "remote", "remove", "origin");
  await fails(s.run(["karte", "board"], { mensch: true }), "KEIN_REPO");
  assert.equal(s.github.calls.length, 0);
});

const DREI = ["Liste sortieren", "Liste filtern", "Liste drucken"];
const plan = (s, nummer) => checklist(s.github.issues.get(nummer).body).map((step) => [step.done, step.text]);
const auslagern = ["karte", "auslagern", "1", "--titel", "Liste filtern und drucken", "--", "Liste filtern", "Liste drucken"];

async function halbFertig(t) {
  const s = setup(t, EINFACH);
  await s.run(s.karte([], DREI));
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  await s.run(["karte", "unterpunkte", "1", "--unter", "2", "--", "Filter nach Name", "Filter nach Ort"]);
  await s.run(["karte", "haken", "1", "Liste sortieren", ...belege()]);
  await s.run(["karte", "haken", "1", "Filter nach Name", ...belege()]);
  await s.run(["karte", "notiz", "1", "Wort des Owners (31.12.2026): „erst sortieren“"]);
  return s;
}

test("auslagern: Offene Schritte ziehen samt Unterpunkten und den Worten des Owners auf eine neue Karte um; Abgehaktes bleibt, und beide Karten nennen einander", async (t) => {
  const s = await halbFertig(t);
  const done = await s.run(auslagern);
  assert.match(done.satz, /Karte 2 ist angelegt, 3 offene Schritte aus Karte 1 stehen jetzt dort\. An Karte 1 ist nichts mehr offen/u);
  assert.deepEqual(plan(s, 1), [[true, "Liste sortieren"], [true, "Filter nach Name"]]);
  assert.deepEqual(plan(s, 2), [[false, "Liste filtern"], [false, "Filter nach Ort"], [false, "Liste drucken"]]);
  const [alt, neu] = [1, 2].map((nummer) => s.github.issues.get(nummer).body);
  assert.match(alt, /## Ausgelagert\s+- #2 \(„Liste filtern und drucken“\): 3 offene Schritte/u);
  assert.match(neu, /Ausgelagert aus #1 \(„Liste sortieren“\)/u);
  assert.match(neu, /\*\*Problem:\*\* Die Liste ist unsortiert\./u);
  assert.match((await s.run(["karte", "zeigen", "2"])).text, /Wort des Owners \(31\.12\.2026\): „erst sortieren“/u);
});

test("auslagern geht nicht für Abgehaktes, nicht ohne etwas Fertiges und nicht für einen Bauer", async (t) => {
  const s = await halbFertig(t);
  await fails(s.run(["karte", "auslagern", "1", "--titel", "Rest", "--", "Liste sortieren"]), "ERLEDIGT");
  await fails(s.run(auslagern, bau), "NEUE_KARTE");
  await s.run(s.karte([], DREI));
  await fails(s.run(["karte", "auslagern", "2", "--titel", "Rest", "--", "1"]), "NICHTS_FERTIG");
  assert.equal(s.github.issues.size, 2);
});

test("auslagern bricht ab: Die neue Karte wird als „nicht geplant“ geschlossen, und an der alten bleibt jeder Schritt", async (t) => {
  const s = await halbFertig(t);
  const before = s.github.issues.get(1).body;
  const gh = s.github.gh;
  s.github.gh = async (args, options) => {
    if (args[0] === "issue" && args[1] === "edit" && args[2] === "1") throw new Error("keine Verbindung");
    return gh(args, options);
  };
  await fails(s.run(auslagern), "UMZUG_FEHLER");
  assert.equal(s.github.issues.get(2).offen, false);
  assert.equal(s.github.issues.get(1).body, before);
});
