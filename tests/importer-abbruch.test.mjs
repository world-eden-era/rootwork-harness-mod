// Abbruch, Teilfehler und zweiter Lauf (Fehler 72, 104, 121) und was dem Software-Weg nach dem Import fehlt (Fehler 27). Alles läuft über die Befehle, ersetzt ist nur gh.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ausfuehren } from "../mod/core/importer/run.mjs";
import { ziel } from "../mod/core/importer/target.mjs";
import { SETTINGS_VERSION } from "../mod/core/lib/defaults.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { pathToFileURL } from "node:url";
import { repo, write } from "./helpers.mjs";
import { beispiel, fakeGitHub, harnessImport, leererHarness, mit, projekt } from "./importer-helpers.mjs";

const anlegen = (h, github, name = "beispiel") => harnessImport(h, github, ["ausfuehren", "--projekt", name]);
const notizVon = (h, name = "beispiel") => path.join(h.harness, "runtime", "harness", "import", `${name}.json`);
const offline = () => new HarnessError("GitHub ist nicht erreichbar.", "KEIN_NETZ");
/** Was an einer Karte zählt, damit sie „so ist, wie sie sein soll“. */
const zustand = (github) => github.issues.map((i) => [i.title, i.state, i.stateReason, i.status, i.parent, i.milestone, [...i.labels].sort().join()]).sort((a, b) => a[0].localeCompare(b[0]));
/** Dasselbe ohne die Nummern, die sich nach einem Abbruch unterscheiden dürfen: Die Phase zählt mit ihrem Titel. */
const mitPhase = (github) => zustand(github).map(([titel, ...rest]) => [titel, ...rest.map((wert, index) => (index === 3 && wert ? github.issues[wert - 1].title : wert))]);

function mitListe(t, text, settings = {}) {
  const h = leererHarness(t, settings);
  write(path.join(projekt(h, "shop"), "TODO.md"), text);
  return { h, github: fakeGitHub({ repo: "test/shop" }) };
}

test("Eine angelegte Karte, die das Board nicht nahm, bekommt im nächsten Lauf Spalte und Abschluss", async (t) => {
  const { h, github } = mitListe(t, "- [x] Logo tauschen\n- [ ] Impressum\n");
  // GitHub legt die erste Karte an und nimmt sie dann nicht auf das Board.
  let mal = 0;
  github.stoerung = (aufruf) => { if (aufruf === "addProjectV2ItemById" && (mal += 1) <= 2) throw new HarnessError("GitHub hat einen Fehler gemeldet: Something went wrong.", "GH_FEHLER"); };
  const erster = await anlegen(h, github, "shop");
  assert.deepEqual([erster.ok, erster.code], [false, "IMPORT_UNVOLLSTAENDIG"], erster.satz);
  assert.deepEqual(erster.daten.fehlt, [{ titel: "Logo tauschen", fehlt: ["spalte"] }]);
  assert.equal(github.issues.length, 2, "die Karte gibt es, ihre Nummer zählt");
  assert.equal(erster.daten.angelegt.karten, 2);

  github.stoerung = null;
  const zweiter = await anlegen(h, github, "shop");
  assert.equal(zweiter.ok, true, zweiter.satz);
  assert.deepEqual([zweiter.daten.angelegt.karten, zweiter.daten.ergaenzt, github.issues.length], [0, 1, 2]);
  assert.deepEqual(github.issues.map((i) => [i.state, i.status]), [["CLOSED", "Done"], ["OPEN", "Backlog"]]);
});

test("Eine halbe Karte wird auch ohne Notiz fertig, was ein Mensch danach geändert hat, bleibt", async (t) => {
  const { h, github } = mitListe(t, "- [x] Logo tauschen\n- [x] Farben wählen\n- [ ] Impressum\n");
  github.stoerung = (aufruf) => { if (aufruf === "addProjectV2ItemById") throw offline(); };
  assert.equal((await anlegen(h, github, "shop")).ok, false);
  github.stoerung = null;
  // Der nächste Lauf kommt von einem anderen Rechner: Die Notiz fehlt dort, es zählt, was auf GitHub zu sehen ist.
  fs.rmSync(notizVon(h, "shop"));
  assert.equal((await anlegen(h, github, "shop")).ok, true);
  assert.deepEqual(github.issues.map((i) => [i.state, i.status]), [["CLOSED", "Done"], ["CLOSED", "Done"], ["OPEN", "Backlog"]]);

  Object.assign(github.issues[0], { state: "OPEN", stateReason: "REOPENED", status: "Building" });
  Object.assign(github.issues[2], { status: "Review", body: "Von Hand neu geschrieben.", lastEditedAt: "2026-12-24T12:00:00Z" });
  const danach = await anlegen(h, github, "shop");
  assert.equal(danach.ok, true, danach.satz);
  assert.deepEqual([github.issues[0].state, github.issues[0].status, github.issues[2].status, github.issues[2].body], ["OPEN", "Building", "Review", "Von Hand neu geschrieben."]);
  assert.equal(github.issues.length, 3);
});

test("Nach einem Abbruch an jeder Stelle steht am Ende dasselbe wie ohne Abbruch", async (t) => {
  const heil = beispiel(t);
  const soll = fakeGitHub();
  assert.equal((await anlegen(heil, soll)).ok, true);
  const schreibt = soll.calls.filter((args) => args[1] !== "graphql").length;
  assert.ok(schreibt > 20);

  for (const stelle of ["issue create", "addProjectV2ItemById", "updateProjectV2ItemFieldValue", "setIssueFieldValue", "addSubIssue", "issue edit", "issue close", "label create"]) {
    const h = beispiel(t);
    const github = fakeGitHub();
    let mal = -1;
    // Zwei Aufrufe dieser Art scheitern, dann kommen drei durch, und wieder von vorn.
    github.stoerung = (aufruf) => { if (aufruf.startsWith(stelle) && (mal += 1) % 5 < 2) throw offline(); };
    let laeufe = 0;
    for (let answer = null; !answer?.ok; laeufe += 1) {
      assert.ok(laeufe < 30, `${stelle}: wird nicht fertig: ${answer?.satz}`);
      answer = await anlegen(h, github);
      if (!answer.ok) assert.equal(answer.code, "IMPORT_UNVOLLSTAENDIG", answer.satz);
    }
    assert.ok(laeufe > 1, stelle);
    assert.deepEqual(mitPhase(github), mitPhase(soll), stelle);
  }
});

test("Ohne Anmeldung endet der Import mit einem Fehler und nennt den Befehl zum Weitermachen", async (t) => {
  const h = beispiel(t);
  const github = fakeGitHub();
  github.stoerung = (aufruf) => { if (aufruf === "issue create" && github.issues.length === 3) throw new HarnessError("Du bist bei GitHub nicht angemeldet.", "NICHT_ANGEMELDET"); };
  const answer = await anlegen(h, github);
  assert.equal(answer.ok, false);
  assert.notEqual(answer.code, undefined);
  assert.match(answer.satz, /Der Import von beispiel ist noch nicht fertig\. Fertig sind 1 von 6 Karten, 2 von 2 Projektphasen, 0 von 2 Abnahmen; 7 Einträge fehlen noch oder sind unvollständig\. Der Grund: Du bist bei GitHub nicht angemeldet\./u);
  assert.match(answer.satz, /import ausfuehren --projekt beispiel/u);
  assert.deepEqual([answer.daten.unterbrochen, answer.daten.angelegt.karten], ["Du bist bei GitHub nicht angemeldet.", 1]);

  const stand = await harnessImport(h, github, ["stand", "--projekt", "beispiel"]);
  assert.match(stand.satz, /unterbrochen und noch nicht fertig \(1 von 6 Karten\)\. Der Grund: Du bist bei GitHub nicht angemeldet\..*import ausfuehren --projekt beispiel/u);
  assert.equal(stand.daten.importiert, null);

  github.stoerung = null;
  const fertig = await anlegen(h, github);
  assert.equal(fertig.ok, true, fertig.satz);
  assert.equal(fertig.daten.weiter, null);
  const danach = await harnessImport(h, github, ["stand", "--projekt", "beispiel"]);
  assert.equal(danach.daten.unterbrochen, null);
  assert.match(danach.satz, /importiert am \d{4}-\d{2}-\d{2}/u);
});

test("Auf der Befehlszeile hat ein abgebrochener Import den Ausgang 1", async (t) => {
  const { h } = mitListe(t, "- [ ] Eins\n- [ ] Zwei\n");
  // Node unter dem Namen gh, davor der Ersatz: So läuft der ganze Weg vom Programm bis zum Ausgang.
  const bin = path.join(h.base, "bin");
  fs.mkdirSync(bin);
  if (process.platform === "win32") { try { fs.linkSync(process.execPath, path.join(bin, "gh.exe")); } catch { fs.copyFileSync(process.execPath, path.join(bin, "gh.exe")); } } else fs.symlinkSync(process.execPath, path.join(bin, "gh"));
  const PATH = Object.keys(h.env).find((key) => key.toUpperCase() === "PATH");
  Object.assign(h.env, { [PATH]: `${bin}${path.delimiter}${h.env[PATH]}`, NODE_OPTIONS: `--import=${pathToFileURL(path.join(repo, "tests", "fixtures", "gh-ersatz.mjs")).href}` });
  const answer = h.cli(["import", "ausfuehren", "--projekt", "shop"]);
  assert.deepEqual([answer.ausgang, answer.ok, answer.code], [1, false, "IMPORT_UNVOLLSTAENDIG"], answer.satz);
  assert.match(answer.satz, /Fertig sind 0 von 2 Karten.*GitHub ist nicht angemeldet\./u);
  assert.equal(answer.daten.unterbrochen, "GitHub ist nicht angemeldet. Melde dein Konto an.");
});

test("Ein unerwarteter Fehler und ein Fehler an einer einzelnen Karte melden keinen Erfolg", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Eins\n- [ ] Zwei\n- [ ] Drei\n");
  github.stoerung = (aufruf) => { if (aufruf === "issue create" && github.issues.length === 1) throw new TypeError("kaputt"); };
  const unerwartet = await anlegen(h, github, "shop");
  assert.deepEqual([unerwartet.ok, unerwartet.daten.angelegt.karten], [false, 1]);
  assert.match(unerwartet.satz, /1 von 3 Karten/u);

  // Nur die Karte „Zwei“ will GitHub nicht: Die anderen entstehen, der Lauf bleibt ein Fehler.
  let zwei = true;
  github.stoerung = (aufruf) => { if (aufruf === "issue create" && zwei) { zwei = false; throw new HarnessError("GitHub lehnt diese Karte ab.", "GH_FEHLER"); } };
  const einzeln = await anlegen(h, github, "shop");
  assert.equal(einzeln.ok, false);
  assert.deepEqual(einzeln.daten.fehler, [{ titel: "Zwei", grund: "GitHub lehnt diese Karte ab." }]);
  assert.deepEqual(github.issues.map((i) => i.title.split(": ")[1]), ["Eins", "Drei"]);
  assert.equal((await anlegen(h, github, "shop")).ok, true);
  assert.equal(github.issues.length, 3);
});

test("Bei mehr als tausend Karten liest der Import alle und legt nichts doppelt an", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum ergänzen\n- [ ] Neue Aufgabe\n");
  github.board();
  for (let n = 1; n <= 1150; n += 1) github.add({ titel: `Karte ${n}`, status: "Backlog" });
  github.add({ titel: "✨ [feature] import: Impressum ergänzen", status: "Building", text: "<!-- rootwork-importer:quelle=aufgabe:TODO.md:impressum ergänzen herkunft=shop -->" });
  const vorschau = await harnessImport(h, github, ["vorschau", "--projekt", "shop"]);
  assert.deepEqual(vorschau.daten.karten.slice(0, 2).map((k) => [k.titel, k.status]), [["Impressum ergänzen", "schonDa"], ["Neue Aufgabe", "neu"]]);
  const answer = await anlegen(h, github, "shop");
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(answer.daten.angelegt.karten, 1);
  assert.equal(github.issues.length, 1152);
  assert.equal((await anlegen(h, github, "shop")).daten.angelegt.karten, 0);
});

test("Bricht das Lesen der Karten ab, legt der Import nichts an", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum\n");
  github.board();
  for (let n = 1; n <= 250; n += 1) github.add({ titel: `Karte ${n}`, status: "Backlog" });
  let seiten = 0;
  github.stoerung = (aufruf) => { if (aufruf === "abfrage" && (seiten += 1) === 3) throw offline(); };
  const answer = await anlegen(h, github, "shop");
  assert.deepEqual([answer.ok, answer.code, github.issues.length], [false, "KEIN_NETZ", 250]);
  assert.match(answer.satz, /GitHub ist nicht erreichbar\. In diesem Lauf ist keine Karte entstanden\..*import ausfuehren --projekt shop/u);
});

test("Eine gelöschte Karte entsteht neu, und die Vorschau sagt es", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum\n");
  await anlegen(h, github, "shop");
  github.issues[0].weg = true;
  const vorschau = await harnessImport(h, github, ["vorschau", "--projekt", "shop"]);
  assert.ok(vorschau.daten.hinweise.some((satz) => /gibt es auf GitHub nicht mehr; sie wird neu angelegt\. Das betrifft „Impressum \(Karte 1\)“/u.test(satz)), vorschau.daten.hinweise.join("\n"));
  assert.equal((await anlegen(h, github, "shop")).daten.angelegt.karten, 1);
});

test("Die Sperre eines abgebrochenen Laufs hält den nächsten nicht auf", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum\n");
  const sperren = [];
  github.stoerung = (aufruf) => {
    if (aufruf !== "issue create" || sperren.length) return;
    const dir = path.dirname(notizVon(h));
    sperren.push(...fs.readdirSync(dir).filter((name) => fs.statSync(path.join(dir, name)).isDirectory()).map((name) => path.join(dir, name)));
  };
  assert.equal((await anlegen(h, github, "shop")).ok, true);
  assert.equal(sperren.length, 1);
  assert.equal(fs.existsSync(sperren[0]), false);
  // Der vorige Lauf wurde vor einer Minute beendet, ohne aufzuräumen.
  fs.mkdirSync(sperren[0]);
  const alt = new Date(Date.now() - 60_000);
  fs.utimesSync(sperren[0], alt, alt);
  assert.equal((await anlegen(h, github, "shop")).ok, true);
});

test("Reicht die Zeit des Fensters nicht, hört der Import von selbst auf, und der nächste Lauf macht weiter", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Eins\n- [ ] Zwei\n- [ ] Drei\n");
  // Die Frist kommt sonst aus dem Fenster (fristen.langSek); hier ist sie nach der ersten Karte vorbei.
  let ende = Infinity;
  github.stoerung = (aufruf) => { if (aufruf === "issue create") ende = 0; };
  const ctx = mit(h, github, { projekt: "shop" });
  const result = await ausfuehren(ctx, ziel(ctx, { projekt: "shop" }), { ende: { valueOf: () => ende } });
  assert.match(result.unterbrochen, /Die Zeit, die das Fenster einem Befehl gibt, reicht nicht/u);
  assert.deepEqual([result.fertig.karten, github.issues.length], [[1, 3], 1]);
  assert.equal((await anlegen(h, github, "shop")).ok, true);
  assert.equal(github.issues.length, 3);
});

test("Der direkte Weg der Sitzung hält den Import eines Menschen nicht auf", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum\n", { version: SETTINGS_VERSION, sitzungen: { "s-1": { arbeitsweg: "direkt" } } });
  const answer = await harnessImport(h, github, ["ausfuehren", "--projekt", "shop", "--sitzung", "s-1"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(github.issues.length, 1);
});

test("Fehlt dem Board eine Spalte, hält der Import an, bevor die erste Karte entsteht", async (t) => {
  const { h } = mitListe(t, "- [x] Logo\n- [ ] Impressum\n");
  const github = fakeGitHub({ repo: "test/shop", spalten: ["Backlog", "Fertig"] });
  github.board();
  const answer = await anlegen(h, github, "shop");
  assert.deepEqual([answer.ok, answer.code, github.issues.length], [false, "SPALTE_FEHLT", 0]);
  assert.match(answer.satz, /fehlt die Spalte Done/u);
});

test("Gilt der Software-Weg und lässt sich super-board nicht laden, ist der Import trotzdem fertig und nennt den Befehl", async (t) => {
  const h = leererHarness(t, { harness: { arbeitsweg: "software" } });
  const dir = projekt(h, "shop");
  write(path.join(dir, "TODO.md"), "- [ ] Impressum\n");
  const github = fakeGitHub({ repo: "test/shop" });
  const answer = await anlegen(h, github, "shop");
  assert.equal(answer.ok, true, answer.satz);
  assert.match(answer.satz, /Für shop gilt „Software-Weg“\. Dieser Weg braucht super-board, und es ist noch nicht eingerichtet: .*kein Netz im Test.*harness software einrichten --projekt shop/u);
  assert.equal(answer.daten.softwareWeg.weg, "software");
  assert.match(answer.daten.softwareWeg.fehlt, /kein Netz im Test/u);
  assert.equal(fs.existsSync(path.join(dir, ".claude", "super-board")), false);
});

test("Auf dem einfachen Weg sagt der Import nichts von super-board", async (t) => {
  const { h, github } = mitListe(t, "- [ ] Impressum\n", { harness: { arbeitsweg: "einfach" } });
  const answer = await anlegen(h, github, "shop");
  assert.equal(answer.daten.softwareWeg, null);
  assert.doesNotMatch(answer.satz, /super-board/u);
});

const VEREIN = {
  name: "Verein", lists: [{ id: "l1", name: "Offen" }, { id: "l2", name: "Fertig" }],
  cards: ["Flyer drucken", "Kuchen backen", "Halle mieten", "Musik bestellen", "Kasse zählen", "Danke sagen"].map((name, pos) => ({ id: `c${pos}`, name, idList: name === "Halle mieten" ? "l2" : "l1", pos })),
};
/** Ein Projekt ohne eigene Quellen und daneben ein Export aus Trello. */
function mitTrello(t) {
  const h = leererHarness(t);
  const dir = projekt(h, "trello");
  return { h, dir, github: fakeGitHub({ repo: "test/trello" }), datei: write(path.join(h.base, "ablage", "verein.json"), VEREIN) };
}
const zurWahl = async (h, github) => (await harnessImport(h, github, ["quellen"])).daten.quellen;
const standVon = (h, github) => harnessImport(h, github, ["stand", "--projekt", "trello"]);

test("Ein abgebrochener Trello-Import macht ohne Pfad mit seiner Datei weiter; fehlt sie, hält er an", async (t) => {
  const { h, github, datei } = mitTrello(t);
  // Der Lauf wird hart beendet: Es bleibt die Notiz, die in diesem Augenblick da war.
  let notiz = null;
  github.stoerung = (aufruf) => { if (aufruf === "addProjectV2ItemById" && github.issues.length === 3) { notiz ??= fs.readFileSync(notizVon(h, "trello")); throw offline(); } };
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "trello", "--pfad", datei])).ok, false);
  fs.writeFileSync(notizVon(h, "trello"), notiz);
  github.stoerung = null;

  assert.deepEqual((await zurWahl(h, github)).map((q) => [q.id, q.name, q.karten.length]), [["trello", "trello", 6]]);
  const vorschau = await harnessImport(h, github, ["vorschau", "--projekt", "trello"]);
  assert.match(vorschau.satz, /Ein früherer Import ist nicht fertig geworden; hier geht er weiter\. Gelesen aus .*verein\.json/u);
  assert.deepEqual([vorschau.daten.pfad, vorschau.daten.karten.length], [datei, 6]);

  fs.renameSync(datei, `${datei}.weg`);
  for (const befehl of ["vorschau", "ausfuehren"]) {
    const ohne = await harnessImport(h, github, [befehl, "--projekt", "trello"]);
    assert.deepEqual([ohne.ok, ohne.code, github.issues.length], [false, "QUELLE_FEHLT", 3], ohne.satz);
    assert.ok(ohne.satz.includes(datei), ohne.satz);
  }
  assert.match((await standVon(h, github)).satz, /unterbrochen und noch nicht fertig/u);
  assert.deepEqual((await zurWahl(h, github)).map((q) => [q.id, q.hinweise.some((satz) => satz.includes(datei))]), [["trello", true]]);

  fs.renameSync(`${datei}.weg`, datei);
  const zweiter = await anlegen(h, github, "trello");
  assert.equal(zweiter.ok, true, zweiter.satz);
  assert.match(zweiter.satz, /Damit ist der unterbrochene Import aus .*verein\.json fertig\./u);
  assert.equal(github.issues.length, 6);
  assert.deepEqual([github.issues[2].title.split(": ")[1], github.issues[2].state, github.issues[2].status], ["Halle mieten", "CLOSED", "Done"]);
  assert.match((await standVon(h, github)).satz, /importiert am/u);
  assert.deepEqual(await zurWahl(h, github), []);
});

test("Solange Karten der abgebrochenen Quelle fehlen, macht auch eine andere Quelle den Import nicht fertig", async (t) => {
  const { h, dir, github, datei } = mitTrello(t);
  github.stoerung = (aufruf) => { if (aufruf === "issue create" && github.issues.length === 3) throw offline(); };
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "trello", "--pfad", datei])).ok, false);
  github.stoerung = null;

  const liste = write(path.join(dir, "TODO.md"), "- [ ] Impressum\n");
  const andere = await harnessImport(h, github, ["ausfuehren", "--projekt", "trello", "--pfad", liste]);
  assert.deepEqual([andere.ok, andere.code, andere.daten.fertig.karten], [false, "IMPORT_UNVOLLSTAENDIG", [1, 1]], andere.satz);
  assert.match(andere.satz, /ein früherer Import aus .*verein\.json aber noch nicht\..*--pfad .*verein\.json/u);
  assert.equal((await standVon(h, github)).daten.importiert, null);

  // Ein neuer Export desselben Boards liegt woanders und heißt anders: Es sind dieselben Karten, danach fehlt keine mehr.
  fs.rmSync(datei);
  const neu = write(path.join(h.base, "neu", "verein (1).json"), VEREIN);
  const fertig = await harnessImport(h, github, ["ausfuehren", "--projekt", "trello", "--pfad", neu]);
  assert.equal(fertig.ok, true, fertig.satz);
  assert.equal(github.issues.length, 7);
  assert.equal((await standVon(h, github)).daten.unterbrochen, null);
});

test("Bricht der Import schon beim Anlegen des Boards ab, bleibt das Projekt zur Wahl, auch wenn es woanders liegt", async (t) => {
  const h = leererHarness(t);
  const anderswo = path.join(h.base, "anderswo", "trello");
  fs.mkdirSync(path.dirname(anderswo));
  fs.renameSync(projekt(h, "trello"), anderswo);
  const datei = write(path.join(h.base, "ablage", "verein.json"), VEREIN);
  const github = fakeGitHub({ repo: "test/trello" });
  assert.equal((await harnessImport(h, github, ["vorschau", "--pfad", anderswo])).ok, true);
  // Eingetragen wird das Projekt beim ersten Import; der zweite, aus Trello, kommt nicht einmal bis zum Board.
  github.stoerung = (aufruf) => { if (aufruf === "project create") throw offline(); };
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--pfad", anderswo])).ok, false);
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "trello", "--pfad", datei])).ok, false);
  github.stoerung = null;
  assert.deepEqual((await zurWahl(h, github)).map((q) => [q.id, q.karten.length]), [["trello", 6]]);
  assert.equal((await anlegen(h, github, "trello")).daten.angelegt.karten, 6);
});
