// „karte liste --spalte“ und „karte ergaenzen“ gegen das Ersatz-GitHub: beide Kartenformen, nichts Vorhandenes geändert, nur der Zuständige.
import assert from "node:assert/strict";
import { test } from "node:test";
import { quality } from "../mod/core/cards/quality.mjs";
import { checklist, fromOwner, points } from "../mod/core/cards/text.mjs";
import { setup } from "./cards-helpers.mjs";

const fails = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); return true; });

/** Jede alte Zeile steht noch in derselben Reihenfolge im neuen Text, mit ihrem Zeilenende. */
function onlyAdded(before, after) {
  const lines = after.split("\n");
  let at = 0;
  for (const line of before.split("\n")) {
    at = lines.indexOf(line, at) + 1;
    assert.ok(at > 0, `die Zeile fehlt oder wurde geändert: ${JSON.stringify(line)}`);
  }
}

const POINTS = ["--problem", "Die Suche findet nichts.", "--intent", "Man findet Einträge.", "--goal", "Treffer für jeden Namen.", "--scope", "Nur die Suche."];
const ALL = { problem: "Die Suche findet nichts.", intent: "Man findet Einträge.", goal: "Treffer für jeden Namen.", scope: "Nur die Suche." };

// Ein Ticket von super-board ohne den Abschnitt „Auftrag“ und ohne Plan.
const TICKET = ["## Problem", "Die Suche ist kaputt.", "", "## Context", "- **Where:** Kopfzeile", "", "## Fix", "Index neu bauen.", "", "## Risk", "🟡 **Medium**", "", "## Blocked by", "- None.", "", "<!-- rootwork-importer:quelle=alt herkunft=x -->", ""].join("\n");

// Eine Karte, die in Rootwork angelegt wurde: eigene Abschnitte, Windows-Zeilenenden.
const ROOTWORK = ["<!-- rootwork-karte:1 -->", "", "## Beschreibung", "Alte Karte.", "", "## Problem", "Die Suche findet nichts.", "", "## Hook", "Eigener Abschnitt.", "", "## Personenblock", "Die Daten stehen nur in Rootwork.", ""].join("\r\n");

test("ergaenzen an einer Karte des Harness trägt nur Fehlendes nach und ändert keine Zeile", async (t) => {
  const s = setup(t);
  s.github.add({ body: TICKET, spalte: "Backlog" });
  const made = await s.run(["karte", "ergaenzen", "1", ...POINTS, "--zitat", "Mach die Suche heil.", "--", "Index bauen", "Treffer prüfen"]);
  assert.deepEqual(made.daten.dazu, ["Intent", "Goal", "Scope", "Wortlaut", "2 Schritte"]);
  assert.match(made.satz, /Schon da und unverändert: Problem\./u);
  const body = s.github.issues.get(1).body;
  onlyAdded(TICKET, body);
  assert.match(body, /^## Auftrag\n\*\*Intent:\*\* Man findet Einträge\./u);
  assert.deepEqual(points(body), { ...ALL, problem: "Die Suche ist kaputt." });
  assert.deepEqual(checklist(body).map((step) => step.text), ["Index bauen", "Treffer prüfen"]);
  assert.ok(body.indexOf("## Acceptance Criteria") < body.indexOf("## Risk"));
  assert.ok(body.indexOf("> Mach die Suche heil.") < body.indexOf("## Problem"));

  // Der Stand ist schon vollständig: Ein zweiter Aufruf schreibt nichts mehr.
  const writes = s.github.calls.filter((call) => call.startsWith("issue edit")).length;
  const again = await s.run(["karte", "ergaenzen", "1", "--intent", "Anders.", "--", "Noch ein Schritt"]);
  assert.match(again.satz, /nichts geändert\. Schon da und unverändert: Intent, Plan\./u);
  assert.equal(s.github.calls.filter((call) => call.startsWith("issue edit")).length, writes);
});

test("ergaenzen ersetzt einen Punkt, der zu wenig sagt; einen brauchbaren lässt es stehen", async (t) => {
  for (const nl of ["\n", "\r\n"]) {
    const s = setup(t, { settings: { harness: { arbeitsweg: "software" } } });
    s.github.add({ body: ["## Auftrag", "**Problem:** Die Suche ist kaputt.", "", "**Intent:** TODO", "", "**Goal:** Treffer für jeden Namen.", "", "**Scope:** Suche", "", "## Acceptance Criteria", "- [ ] Drei Treffer erscheinen", "", "## Blocked by", "- None.", ""].join(nl), spalte: "Backlog" });
    const before = s.github.issues.get(1).body;
    assert.equal(quality(before).fehler.length, 2);
    const short = await s.run(["karte", "ergaenzen", "1", "--scope", "Liste"]);
    assert.match(short.satz, /nichts geändert\. „Liste“ sagt zu wenig für Scope: Schreib einen Satz/u);
    const made = await s.run(["karte", "ergaenzen", "1", "--problem", "Etwas anderes ist es.", "--intent", "Man findet Einträge.", "--scope", "Nur die Suche."]);
    assert.match(made.satz, /^Nachgetragen an Karte 1: Intent, Scope\. Schon da und unverändert: Problem\.$/u);
    const body = s.github.issues.get(1).body;
    assert.equal(body, before.replace("TODO", "Man findet Einträge.").replace("**Scope:** Suche", "**Scope:** Nur die Suche."));
    assert.deepEqual(quality(body).fehler, []);
  }
  // Eine Karte aus Rootwork hat je Punkt einen Abschnitt.
  const s = setup(t);
  s.github.add({ body: ROOTWORK.replace("Die Suche findet nichts.", "Suche"), spalte: "Backlog" });
  await s.run(["karte", "ergaenzen", "1", "--problem", "Die Suche findet nichts."]);
  assert.equal(s.github.issues.get(1).body, ROOTWORK);
});

test("Eine Datei oder ein Ordner genügt als Scope", () => {
  const card = (scope) => ["## Auftrag", "**Problem:** Die Suche ist kaputt.", "**Intent:** Man findet Einträge.", "**Goal:** Drei Treffer erscheinen.", `**Scope:** ${scope}`, "", "## Acceptance Criteria", "- [ ] Drei Treffer erscheinen", ""].join("\n");
  for (const scope of ["src/x.mjs", "`suche.html`", "docs/"]) assert.deepEqual(quality(card(scope)).fehler, [], scope);
  for (const scope of ["Suche", "TODO"]) assert.equal(quality(card(scope)).fehler.length, 1, scope);
});

test("Ein Agent macht durch das Nachtragen keine Karte zum Auftrag des Owners; ein Mensch schon", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  s.github.add({ body: TICKET, spalte: "Backlog" });
  s.github.add({ body: TICKET, spalte: "Backlog" });
  await s.run(["karte", "ergaenzen", "1", ...POINTS, "--zitat", "Bitte.", "--", "Schritt"]);
  assert.equal(fromOwner(s.github.issues.get(1).body), false);
  await fails(s.run(["karte", "ready", "1"]), "HERKUNFT");
  await s.run(["karte", "ergaenzen", "2", ...POINTS, "--zitat", "Mach die Suche heil."], { mensch: true });
  assert.equal(fromOwner(s.github.issues.get(2).body), true);
  s.github.add({ body: TICKET, spalte: "Backlog" });
  await s.say("Mach die Suche heil.");
  await s.run(["karte", "ergaenzen", "3", ...POINTS, "--zitat", "Mach die Suche heil.", "--", "Schritt"]);
  assert.equal(fromOwner(s.github.issues.get(3).body), true, "der Wortlaut steht in seiner Sitzung");
});

test("ergaenzen an einer Karte aus Rootwork füllt ihre Abschnitte und behält Zeilenenden und eigene Teile", async (t) => {
  const s = setup(t);
  s.github.add({ body: ROOTWORK, spalte: "Backlog" });
  const made = await s.run(["karte", "ergaenzen", "1", ...POINTS, "--zitat", "Bitte reparieren.", "--", "Index bauen"]);
  assert.deepEqual(made.daten.dazu, ["Intent", "Goal", "Scope", "Wortlaut", "1 Schritt"]);
  const body = s.github.issues.get(1).body;
  onlyAdded(ROOTWORK, body);
  assert.ok(body.startsWith("<!-- rootwork-karte:1 -->"));
  assert.equal(body.split("\n").filter((line, at, all) => at < all.length - 1 && !line.endsWith("\r")).length, 0, "überall Windows-Zeilenenden");
  assert.deepEqual(points(body), ALL);
  assert.deepEqual(checklist(body).map((step) => step.text), ["Index bauen"]);
  const order = ["## Problem", "## Intent", "## Goal", "## Scope", "## Hook", "## Auftrag", "## Checkliste", "## Personenblock"].map((heading) => body.indexOf(heading));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(order.every((at) => at >= 0));
});

test("Eine importierte Karte mit Platzhaltern bekommt die Punkte, die Platzhalter bleiben stehen", async (t) => {
  const s = setup(t);
  const imported = ["## Auftrag", "Aus plan.md übernommen; die Quelle nennt keinen Auftrag.", "", "## Problem", "Aus plan.md übernommen; die Quelle nennt kein Problem.", "", "## Acceptance Criteria", "Noch kein Plan in der Quelle.", ""].join("\n");
  s.github.add({ body: imported, spalte: "Backlog" });
  const made = await s.run(["karte", "ergaenzen", "1", ...POINTS, "--", "Erster Schritt"]);
  const body = s.github.issues.get(1).body;
  onlyAdded(imported, body);
  assert.deepEqual(points(body), ALL);
  assert.equal(checklist(body).length, 1);
  assert.equal(fromOwner(body), false);
  assert.deepEqual(made.daten.fehlt, { inSpec: false, punkte: [], wortlaut: true, plan: false });
});

test("ergaenzen lässt fremde Karten in Ruhe und schreibt nicht in einen offenen Codeblock", async (t) => {
  const s = setup(t);
  s.github.add({ body: TICKET, zustaendige: ["wer-anders"] });
  s.github.add({ body: "Notiz\n\n```\noffen" });
  await fails(s.run(["karte", "ergaenzen", "1", ...POINTS]), "FREMDE_KARTE");
  await fails(s.run(["karte", "ergaenzen", "2", "--", "Schritt"]), "TEXT_UNKLAR");
  await fails(s.run(["karte", "ergaenzen", "2"]), "TEXT_FEHLT");
  assert.equal(s.github.issues.get(1).body, TICKET);
  assert.equal(s.github.calls.filter((call) => call.startsWith("issue edit")).length, 0);
});

test("Überschreibt jemand anderes gleichzeitig, liest ergaenzen neu und schreibt noch einmal", async (t) => {
  const s = setup(t);
  s.github.add({ body: TICKET });
  s.github.afterWrite = (issue) => { s.github.afterWrite = null; issue.body = `${TICKET}Von woanders.\n`; };
  const made = await s.run(["karte", "ergaenzen", "1", "--", "Schritt"]);
  assert.equal(made.daten.versuche, 2);
  assert.match(s.github.issues.get(1).body, /- \[ \] Schritt[\s\S]*Von woanders\./u);
  s.github.afterWrite = (issue) => { issue.body = TICKET; };
  await fails(s.run(["karte", "ergaenzen", "1", "--intent", "Man findet Einträge."]), "TEXT_WEG");
});

test("liste --spalte zeigt die offenen Karten der Spalte mit Zuständigen, Auftrag und Plan", async (t) => {
  const s = setup(t);
  await s.run(s.karte(["--spalte", "Ready"]), { mensch: true });
  s.github.add({ titel: "Alte Karte", body: TICKET, spalte: "Ready" });
  s.github.add({ titel: "Ticket zur Spec", body: "## Auftrag\nSpec mit ## Auftrag: #9\n", spalte: "Ready", zustaendige: ["ich", "du"] });
  s.github.add({ titel: "Zu", body: TICKET, spalte: "Ready", offen: false });
  s.github.add({ titel: "Im Bau", body: TICKET, spalte: "Building" });
  const found = await s.run(["karte", "liste", "--spalte", "ready", "--projekt", "alpha"]);
  assert.equal(found.satz, "3 offene Karten in Ready.");
  assert.equal(found.text, [
    "#1 Liste sortieren · Weg: erweitert · zuständig: niemand · Auftrag: ohne Wortlaut des Menschen · Plan: 2 Schritte · Güte: reicht",
    "#2 Alte Karte · Weg: erweitert · zuständig: niemand · Auftrag: es fehlt Intent, Goal, Scope · Plan: fehlt · Güte: reicht nicht",
    "#3 Ticket zur Spec · Weg: erweitert · zuständig: ich, du · Auftrag: in der Spec · Plan: fehlt · Güte: Der Abschnitt „## Blocked by“ fehlt oder ist nicht zu lesen: Es gehört „- None.“ hinein oder je Zeile „- #12 — warum“. Sonst beginnt super-board die Karte nie.",
  ].join("\n"));
  assert.equal(found.daten.abgeschnitten, false);
  // Eine Unterkarte gilt als beauftragt, wenn es ihre Auftragskarte ist; darunter zu hängen allein reicht nicht.
  const ofParent = async (labels) => { const over = s.github.add({ titel: "Oben", body: "x", labels }); const under = s.github.add({ titel: "Unten", body: "x", eltern: over, spalte: "Ready" }); return (await s.run(["karte", "liste", "--spalte", "Ready"])).daten.karten.find((card) => card.nummer === under).beauftragt; };
  assert.deepEqual([await ofParent([]), await ofParent(["herkunft:owner"])], [false, true]);
  // „da“ heißt: Der Mensch hat sie beauftragt. Problem, Intent, Goal und Scope schreibt eine Sitzung auch selbst.
  const own = s.github.issues.get(1);
  const before = own.body;
  own.body = before.replace("## Auftrag\n", "## Auftrag\n\n**Wortlaut:** Sortier die Liste nach Namen.\n");
  assert.notEqual(own.body, before);
  assert.match((await s.run(["karte", "liste", "--spalte", "ready", "--projekt", "alpha"])).text, /^#1 .* Auftrag: da · /u);
  own.body = before;
  const spec = await s.run(["karte", "ergaenzen", "3", "--intent", "Egal.", "--", "Schritt"]);
  assert.equal(spec.satz, "Nachgetragen an Karte 3: 1 Schritt. Der Auftrag dieser Karte steht in der Spec, dort gehört er hin.");
  // Worauf eine Karte wartet, lässt sich nachtragen; was schon dasteht, bleibt.
  assert.match((await s.run(["karte", "ergaenzen", "3", "--nach", "1"])).satz, /^Nachgetragen an Karte 3: Reihenfolge\./u);
  assert.match(s.github.issues.get(3).body, /## Blocked by\n- #1 — muss vorher fertig sein\s*$/u);
  assert.match((await s.run(["karte", "ergaenzen", "3", "--nach", "keine"])).satz, /Schon da und unverändert: Reihenfolge\./u);
  await s.run(["karte", "ergaenzen", "1", "--nach", "keine"]);
  assert.match(s.github.issues.get(1).body, /## Blocked by\n- None\.\s*$/u);
  assert.equal((await s.run(["karte", "liste", "--spalte", "QA"])).text, "Keine offene Karte in QA.");
  await fails(s.run(["karte", "liste", "--spalte", "Irgendwo"]), "SPALTE_UNBEKANNT");
  await fails(s.run(["karte", "liste", "--spalte"]), "SCHALTER_WERT");
});

test("liste --spalte liest mehrere Seiten und sagt, wenn sie abschneidet; ohne die Spalte am Board ist das kein „leer“", async (t) => {
  const s = setup(t);
  for (let i = 0; i < 201; i += 1) s.github.add({ titel: `Karte ${i + 1}`, spalte: "Ready" });
  const found = await s.run(["karte", "liste", "--spalte", "Ready"]);
  assert.equal(found.daten.karten.length, 200);
  assert.equal(found.daten.abgeschnitten, true);
  assert.match(found.satz, /abgeschnitten/u);
  const few = setup(t, { github: { columns: ["Todo", "Done"] } });
  await fails(few.run(["karte", "liste", "--spalte", "Ready"]), "SPALTE_FEHLT");
  const none = setup(t, { github: { board: false } });
  await fails(none.run(["karte", "liste", "--spalte", "Ready"]), "BOARD_FEHLT");
});
