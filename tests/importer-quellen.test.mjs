// Was die Quellen hergeben und was die Vorschau dazu sagt (Fehler 103) und dass Abgeschlossenes abgeschlossen ankommt (Fehler 105). Alles läuft über die Befehle, ersetzt ist nur gh.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { write } from "./helpers.mjs";
import { beispiel, fakeGitHub, harnessImport, leererHarness, paket, PROJEKTDATEI, projekt } from "./importer-helpers.mjs";

function shop(t, settings = {}) {
  const h = leererHarness(t, settings);
  return { h, dir: projekt(h, "shop"), github: fakeGitHub({ repo: "test/shop" }) };
}
const vorschau = (h, github, ...mehr) => harnessImport(h, github, ["vorschau", "--projekt", "shop", ...mehr]);
const anlegen = (h, github, ...mehr) => harnessImport(h, github, ["ausfuehren", "--projekt", "shop", ...mehr]);
const pakete = (dir) => path.join(dir, "docs", "packages");
const hinweis = (daten, muster) => { const hit = daten.hinweise.filter((satz) => muster.test(satz)); assert.equal(hit.length, 1, `${muster} in:\n${daten.hinweise.join("\n")}`); return hit[0]; };

const TRELLO = {
  name: "Verein", desc: "Unser Board",
  lists: [{ id: "l1", name: "In Arbeit" }, { id: "l2", name: "Ablage" }, { id: "l3", name: "Fertig" }],
  members: [{ id: "p1", fullName: "Anna Beispiel", username: "anna" }],
  customFields: [{ id: "f1", name: "Aufwand", type: "number" }, { id: "f2", name: "Art", type: "list", options: [{ id: "o1", value: { text: "Druck" } }] }],
  checklists: [
    { id: "x1", idCard: "c1", name: "Vorher", pos: 1, checkItems: [{ name: "Text schreiben", state: "complete", pos: 1 }, { name: "Druckerei fragen", state: "incomplete", pos: 2, due: "2027-01-03T10:00:00Z" }] },
    { id: "x2", idCard: "c1", name: "Nachher", pos: 2, checkItems: [{ name: "Verteilen", state: "incomplete", pos: 1 }] },
  ],
  cards: [
    {
      id: "c1", name: "Flyer drucken", idList: "l1", pos: 1, desc: "Bitte @anna fragen.", due: "2027-01-05T10:00:00Z", start: "2027-01-02T00:00:00Z", labels: [{ name: "Dringend", color: "red" }, { name: "", color: "blue" }], idMembers: ["p1"],
      attachments: [{ name: "Entwurf.pdf", url: "https://trello.example/entwurf.pdf" }], badges: { comments: 3 }, customFieldItems: [{ idCustomField: "f1", value: { number: "4" } }, { idCustomField: "f2", idValue: "o1" }], cover: { idAttachment: "a1" },
    },
    { id: "c2", name: "Saal mieten", idList: "l2", pos: 2, dueComplete: true, due: "2026-12-01T10:00:00Z" },
    { id: "c3", name: "Kuchen", idList: "l2", pos: 3 },
    { id: "c4", name: "Altes Plakat", idList: "l3", pos: 4, closed: true },
    { id: "c5", name: "Verworfen", idList: "l1", pos: 5, closed: true },
    { id: "c6", name: "Vorlage", idList: "l1", pos: 6, isTemplate: true },
  ],
  actions: [
    { type: "updateCard", date: "2026-12-03T10:00:00Z", data: { card: { id: "c1" } } },
    { type: "commentCard", date: "2026-12-02T10:00:00Z", memberCreator: { fullName: "Anna Beispiel" }, data: { card: { id: "c1" }, text: "Passt so.\n- [ ] kein Schritt" } },
    { type: "commentCard", date: "2026-12-01T10:00:00Z", memberCreator: { fullName: "Bea Muster" }, data: { card: { id: "c1" }, text: "Mit Logo?" } },
  ],
};

test("Aus Trello kommen Frist, Etiketten, Personen, Felder, Dateien und Kommentare in die Karte", async (t) => {
  const { h, github } = shop(t);
  const datei = write(path.join(h.base, "ablage", "verein.json"), TRELLO);
  assert.equal((await anlegen(h, github, "--pfad", datei)).ok, true);
  assert.deepEqual(github.issues.map((i) => [i.title.split(": ")[1], i.status, i.state]), [["Flyer drucken", "Building", "OPEN"], ["Saal mieten", "Done", "CLOSED"], ["Kuchen", "Backlog", "OPEN"], ["Altes Plakat", "Done", "CLOSED"]]);
  const text = github.issues[0].body;
  for (const zeile of [
    "- **Fällig:** 2027-01-05", "- **Beginn:** 2027-01-02", "- **Etiketten in Trello:** Dringend, blue", "- **Zuständig in Trello:** Anna Beispiel", "- **Aufwand:** 4", "- **Art:** Druck",
    "- **Dateien in Trello:** [Entwurf.pdf](https://trello.example/entwurf.pdf)", "  > 2026-12-01, Bea Muster: Mit Logo?", "  > 2026-12-02, Anna Beispiel: Passt so.", "  > - [ ] kein Schritt",
    "- [x] Vorher: Text schreiben", "- [ ] Vorher: Druckerei fragen · bis 2027-01-03", "- [ ] Nachher: Verteilen",
  ]) assert.ok(text.split("\n").includes(zeile), `„${zeile}“ fehlt in:\n${text}`);
  assert.doesNotMatch(text, /@anna/u, "ein Name aus Trello ruft niemanden auf GitHub");
  assert.match(github.issues[1].body, /- \*\*Fällig:\*\* 2026-12-01 \(erledigt\)/u);
});

test("Die Vorschau sagt, was aus Trello nicht oder nicht sicher mitkommt", async (t) => {
  const { h, github } = shop(t, { import: { pauseSek: 0, trelloListen: { "In Arbeit": "Gibt es nicht" } } });
  const datei = write(path.join(h.base, "ablage", "verein.json"), TRELLO);
  const { satz, daten, text } = await vorschau(h, github, "--pfad", datei);
  assert.match(satz, /\d+ Hinweise sagen, was nicht oder nicht sicher mitkommt/u);
  assert.match(hinweis(daten, /Kommentare fehlen schon im Export/u), /„Flyer drucken“/u);
  assert.match(hinweis(daten, /welche Spalte gemeint ist/u), /„Ablage“/u);
  assert.match(hinweis(daten, /nur als Name im Kartentext/u), /„Anna Beispiel“/u);
  assert.match(hinweis(daten, /Dateien bleiben bei Trello/u), /„Entwurf\.pdf“/u);
  assert.match(hinweis(daten, /Titelbild, Aufkleber/u), /„Flyer drucken“/u);
  assert.match(hinweis(daten, /als erledigt markiert, liegt aber nicht/u), /„Saal mieten“/u);
  assert.match(hinweis(daten, /archivierte Karten/u), /„Verworfen“/u);
  assert.match(hinweis(daten, /Kartenvorlagen/u), /„Vorlage“/u);
  assert.match(hinweis(daten, /Beschreibung des Trello-Boards/u), /„Unser Board“/u);
  assert.match(hinweis(daten, /import\.trelloListen steht eine Spalte/u), /„In Arbeit = Gibt es nicht“/u);
  hinweis(daten, /Der Verlauf aus Trello/u);
  assert.match(text, /^Hinweise:$/mu);
  assert.equal(github.issues.length, 0);
});

test("Unvollständige Pakete werden Karten, was keins ist, nennt die Vorschau", async (t) => {
  const { h, dir, github } = shop(t);
  write(path.join(pakete(dir), "ohne-datei", "NOTIZ.md"), "Nur eine Notiz.\n");
  write(path.join(pakete(dir), "frei.md"), "# Freier Text\n\nOhne Aufbau.\n");
  write(path.join(pakete(dir), "nur-auftrag", "OWNER.md"), "# Auftrag\n\n## Original request\n\nBau den Zaun.\n");
  write(path.join(pakete(dir), "kurz.md"), "# Karte: Tor streichen\n\n**Problem:** Es rostet.\n");
  paket(path.join(pakete(dir), "leer"), { titel: "Ohne Auftrag", auftrag: null, gates: "", problem: "" });
  write(path.join(pakete(dir), "leer", "messung.csv"), "1;2\n");

  const { daten } = await vorschau(h, github);
  assert.deepEqual(daten.karten.map((k) => k.titel).sort(), ["Nur auftrag", "Ohne Auftrag", "Tor streichen"]);
  assert.match(hinweis(daten, /weder PACKAGE\.md noch KARTE\.md noch ein Auftrag/u), /„docs\/packages\/ohne-datei“/u);
  assert.match(hinweis(daten, /nicht wie ein Arbeitspaket aufgebaut/u), /„docs\/packages\/frei\.md“/u);
  assert.match(hinweis(daten, /fehlt die PACKAGE\.md/u), /„nur-auftrag“/u);
  assert.match(hinweis(daten, /Weitere Dateien im Ordner eines Arbeitspakets/u), /„leer\/messung\.csv“/u);

  assert.equal((await anlegen(h, github)).ok, true);
  assert.match(github.issues.find((i) => i.title.endsWith("Nur auftrag")).body, /Bau den Zaun\./u);
});

test("Eine kaputte Projektdatei und eine Liste ohne Haken verschwinden nicht still", async (t) => {
  const { h, dir, github } = shop(t);
  write(path.join(dir, "docs", "roadmap", "projekt.json"), "{ kaputt");
  write(path.join(dir, "TODO.md"), "# Offen\n\n- Punkt ohne Haken\n");
  const { satz, daten } = await vorschau(h, github);
  assert.match(satz, /^shop: 0 Karten/u);
  assert.match(hinweis(daten, /Projektdatei der Roadmap/u), /nicht lesbar/u);
  assert.match(hinweis(daten, /keine Aufgabe mit Haken/u), /„TODO\.md“/u);
});

test("Fragen, Belege und eigene Ansichten der Projektdatei nennt die Vorschau", async (t) => {
  const h = beispiel(t, { datei: { ...PROJEKTDATEI, FRAGEN: [{ frage: "Wer zahlt den Druck?" }] } });
  const { daten } = await harnessImport(h, fakeGitHub(), ["vorschau", "--projekt", "beispiel"]);
  assert.match(hinweis(daten, /Fragen, Belege und eigene Ansichten/u), /1 Fragen, zuerst „Wer zahlt den Druck\?“/u);
});

test("Abgeschlossene Pakete kommen abgeschlossen an, auch wenn die Roadmap sie offen führt", async (t) => {
  const h = beispiel(t);
  // Das Paket hinter der Karte „Geschichten einlesen“ ist geschlossen, in der Roadmap steht sie noch im Backlog.
  paket(path.join(pakete(h.dir), "geschichten"), { titel: "Geschichten einlesen", gates: "- [x] G1: Alle Geschichten sind gelesen.", zusatz: "## Abschluss\n\nStatus: geschlossen\n" });
  const github = fakeGitHub();
  const vorher = await harnessImport(h, github, ["vorschau", "--projekt", "beispiel"]);
  assert.match(hinweis(vorher.daten, /Arbeitspaket ist abgeschlossen, die Roadmap führt es noch als offen/u), /„Geschichten einlesen“/u);
  assert.equal(vorher.daten.karten.find((k) => k.titel === "Geschichten einlesen").hinweis, "Kommt abgeschlossen.");
  assert.equal((await harnessImport(h, github, ["ausfuehren", "--projekt", "beispiel"])).ok, true);
  const karte = (titel) => { const i = github.issues.find((issue) => issue.title.endsWith(titel)); return [i.state, i.stateReason, i.status]; };
  for (const titel of ["Geschichten einlesen", "Altes Vorhaben", "Logo tauschen", "Zielgruppen beschreiben"]) assert.deepEqual(karte(titel), ["CLOSED", "COMPLETED", "Done"], titel);
  for (const titel of ["Kostenplan aufstellen", "Impressum ergänzen"]) assert.equal(karte(titel)[0], "OPEN", titel);
});

test("Was ein Paket über seinen Abschluss sagt, entscheidet; Unklares sagt die Vorschau", async (t) => {
  const { h, dir, github } = shop(t);
  const faelle = {
    "Status: geschlossen": "zu", "**Fulfillment:** erfüllt am 3. Dezember": "zu", "Status: fertig": "zu", "Status: verworfen, siehe anderes Paket": "verworfen",
    "Status: offen": "offen", "Status: in Arbeit": "offen", "Status: fertig gebaut, Abnahme offen": "unklar", "Status: geschlossen, Nachweis fehlt": "zuUnklar", "": "offen",
  };
  Object.keys(faelle).forEach((zeile, index) => paket(path.join(pakete(dir), `p${index}`), { titel: `Paket ${"abcdefghi"[index]}`, gates: "- [x] G1: Gebaut.\n- [ ] G2: Geprüft.", zusatz: `## Abschluss\n\n${zeile}\n` }));
  const { daten } = await vorschau(h, github);
  assert.match(hinweis(daten, /nicht eindeutig darin; die Karte kommt offen/u), /Das betrifft „Paket g“/u);
  assert.match(daten.karten.find((k) => k.titel === "Paket g").hinweis, /nicht eindeutig darin/u);
  assert.match(hinweis(daten, /sagt aber auch etwas anderes; die Karte kommt abgeschlossen/u), /Das betrifft „Paket h: geschlossen, Nachweis fehlt“/u);
  assert.match(hinweis(daten, /hat noch offene Punkte; die Karte kommt abgeschlossen/u), /Das betrifft 4 Einträge/u);
  assert.equal((await anlegen(h, github)).ok, true);
  const erwartet = { zu: ["CLOSED", "COMPLETED", "Done"], zuUnklar: ["CLOSED", "COMPLETED", "Done"], verworfen: ["CLOSED", "NOT_PLANNED", "Done"], offen: ["OPEN", null, "Backlog"], unklar: ["OPEN", null, "Backlog"] };
  Object.entries(faelle).forEach(([zeile, soll], index) => { const i = github.issues.find((issue) => issue.title.endsWith(`Paket ${"abcdefghi"[index]}`)); assert.deepEqual([i.state, i.stateReason, i.status], erwartet[soll], zeile); });
});

test("Ist import.erledigte aus, kommt Erledigtes nicht mit, und die Vorschau sagt es", async (t) => {
  const { h, dir, github } = shop(t, { import: { pauseSek: 0, erledigte: false } });
  write(path.join(dir, "TODO.md"), "- [x] Logo tauschen\n- [ ] Impressum\n");
  const { daten } = await vorschau(h, github);
  assert.deepEqual(daten.karten.map((k) => k.titel), ["Impressum"]);
  assert.match(hinweis(daten, /import\.erledigte aus ist/u), /„Logo tauschen“/u);
  assert.equal((await anlegen(h, github)).ok, true);
  assert.deepEqual(github.issues.map((i) => i.title.split(": ")[1]), ["Impressum"]);
});

test("Ein sehr langer Text wird gekürzt und angelegt, und die Vorschau sagt es", async (t) => {
  const { h, dir, github } = shop(t);
  paket(path.join(pakete(dir), "lang"), { titel: "Langes Paket", auftrag: "Zeile mit Text.\n".repeat(6000) });
  assert.match(hinweis((await vorschau(h, github)).daten, /länger, als GitHub erlaubt/u), /„Langes Paket“/u);
  assert.equal((await anlegen(h, github)).ok, true);
  assert.ok(github.issues[0].body.length <= 65536);
  assert.match(github.issues[0].body, /gekürzt, vollständig in der Quelle/u);
  assert.equal((await anlegen(h, github)).daten.ergaenzt, 0);
});

test("Den Abschluss eines Pakets erkennt der Import auch als Listenpunkt und in einer Tabelle", async (t) => {
  const { h, dir, github } = shop(t);
  const faelle = [
    ["- **Status:** geschlossen", "zu"], ["* Status: **erledigt**", "zu"], ["1. Fulfillment: erfüllt am 3. Dezember", "zu"],
    ["| Status | geschlossen |\n| --- | --- |\n| Datum | 3. Dezember |", "zu"], ["| Feld | Wert |\n|---|---|\n| **Status:** | **geschlossen** |", "zu"],
    ["| Paket | Status |\n|---|---|\n| Halle | verworfen |", "verworfen"], ["| Status | geschlossen |", "zu"], ["- Status: fertig gebaut, Abnahme offen", "unklar"], ["| Feld | Wert |\n|---|---|\n| Status | wird gerade geklärt |", "unklar"],
    // Hier geht es nicht um den Stand des Pakets: ein Schritt, eine Erklärung der Wörter, eine Liste mehrerer Dinge und ein Beispiel.
    ["- [ ] Status: geschlossen setzen", "offen"], ["| Status | Bedeutung |\n|---|---|\n| geschlossen | alles da |\n| offen | fehlt noch |", "offen"],
    ["| Teil | Status |\n|---|---|\n| Tor | geschlossen |\n| Zaun | offen |", "offen"], ["```\n- Status: geschlossen\n| Status | geschlossen |\n```", "offen"],
  ];
  const name = (index) => `Paket ${"abcdefghijklm"[index]}`;
  faelle.forEach(([zeilen], index) => paket(path.join(pakete(dir), `p${index}`), { titel: name(index), zusatz: `## Abschluss\n\n${zeilen}\n` }));
  const { daten } = await vorschau(h, github);
  assert.deepEqual(daten.karten.filter((k) => /nicht eindeutig darin/u.test(k.hinweis ?? "")).map((k) => k.titel), [name(7), name(8)]);
  assert.equal((await anlegen(h, github)).ok, true);
  const erwartet = { zu: ["CLOSED", "COMPLETED", "Done"], verworfen: ["CLOSED", "NOT_PLANNED", "Done"], offen: ["OPEN", null, "Backlog"], unklar: ["OPEN", null, "Backlog"] };
  faelle.forEach(([zeilen, soll], index) => { const i = github.issues.find((issue) => issue.title.endsWith(name(index))); assert.deepEqual([i.state, i.stateReason, i.status], erwartet[soll], zeilen); });
});

test("Wird ein Titel gekürzt, steht der volle Titel in der Karte, und die Vorschau sagt es", async (t) => {
  const { h, dir, github } = shop(t);
  const lang = "Die Anmeldung für das Sommerfest so umbauen, dass auch Großeltern ohne E-Mail-Adresse mitmachen können";
  paket(path.join(pakete(dir), "anmeldung"), { titel: lang });
  paket(path.join(pakete(dir), "kurz"), { titel: "Kurzer Titel" });
  assert.match(hinweis((await vorschau(h, github)).daten, /Titel ist länger/u), /Das betrifft „Die Anmeldung/u);
  assert.equal((await anlegen(h, github)).ok, true);
  const [gekuerzt, kurz] = ["…", "Kurzer Titel"].map((ende) => github.issues.find((i) => i.title.endsWith(ende)));
  assert.ok([...gekuerzt.title].length <= 70);
  assert.ok(gekuerzt.body.split("\n").includes(`**Voller Titel:** ${lang}`), gekuerzt.body);
  assert.doesNotMatch(kurz.body, /Voller Titel/u);
  assert.deepEqual([(await anlegen(h, github)).daten.ergaenzt, github.issues.length], [0, 2]);
});

/** Was GitHub in einem Text als Namen oder als Verweis auf eine Karte dieses Repos liest: nicht in Code, Adressen und Kommentaren, und nur, wenn kein Buchstabe davor steht. */
const rufe = (body) => [...body.replace(/^```[\s\S]*?^```/gmu, "").replace(/`[^`\n]+`|https?:\/\/[^\s)]+|<!--.*?-->/gu, "").matchAll(/(?<![A-Za-z0-9]|[A-Za-z0-9]_)(?:@[a-z0-9][\w-]*|(?:#|GH-)\d+\b)/giu)].map(([hit]) => hit).filter((hit) => hit !== "#336699");

test("Namen und Nummern aus den Quellen rufen auf GitHub niemanden und zeigen auf keine fremde Karte", async (t) => {
  const { h, dir, github } = shop(t);
  write(path.join(dir, "TODO.md"), [
    "# Runde #3 mit @ben", "", "- [ ] Rechnung #7 an @octocat schicken", "  Frag @octocat, siehe #1 und GH-4 (#5). Kursiv: _@gina_.", "  Bleibt: anna@example.com, anna_@example.com, test/shop#12, https://example.com/@anna/#8, `npm i @types/node` und Farbe #336699.", "  - [ ] @bea fragen wegen #2", "",
  ].join("\n"));
  paket(path.join(pakete(dir), "zaun"), { titel: "Zaun bauen", problem: "Laut @carl fehlt er seit #9.", auftrag: "Sprich mit @dora über #10.", gates: "- [ ] G1: @emil hat #11 gesehen." });
  paket(path.join(pakete(dir), "tor"), { titel: "Tor bauen", auftrag: "## So\n\nnpm i @types/node" });
  const trello = write(path.join(h.base, "ablage", "verein.json"), { ...TRELLO, cards: [{ ...TRELLO.cards[0], desc: "Bitte @anna fragen, wie in #1." }] });
  assert.equal((await anlegen(h, github)).ok, true);
  assert.equal((await anlegen(h, github, "--pfad", trello)).ok, true);
  for (const issue of github.issues) assert.deepEqual(rufe(issue.body), [], issue.body);

  // Lesbar bleibt alles, und was niemanden ruft, bleibt Zeichen für Zeichen, wie es war.
  const karte = (ende) => github.issues.find((i) => i.title.endsWith(ende));
  const rechnung = karte("Rechnung #7 an @octocat schicken").body;
  assert.match(rechnung.replaceAll("\u2060", ""), /Frag @octocat, siehe #1 und GH-4 \(#5\)\./u);
  for (const bleibt of ["anna@example.com", "anna_@example.com", "test/shop#12", "https://example.com/@anna/#8", "`npm i @types/node`", "#336699"]) assert.ok(rechnung.includes(bleibt), `${bleibt} fehlt in:\n${rechnung}`);
  assert.ok(karte("Tor bauen").body.includes("```\n## So\n\nnpm i @types/node\n```"), karte("Tor bauen").body);
});

test("Auch Projektphasen und die Beschreibung des Projekts rufen niemanden und behalten ihren Namen", async (t) => {
  const datei = structuredClone(PROJEKTDATEI);
  datei.PROJEKTPHASEN[0].name = "Runde #1 mit @ben";
  datei.BESCHREIBUNG[0].text = "Frag @octocat, siehe #2.";
  const h = beispiel(t, { datei });
  const github = fakeGitHub();
  for (const laeufe of [1, 2]) {
    const answer = await harnessImport(h, github, ["ausfuehren", "--projekt", "beispiel"]);
    assert.deepEqual([answer.ok, github.issues.length], [true, 10], `${laeufe}: ${answer.satz}`);
  }
  for (const text of [...github.issues.map((i) => i.body), github.boards[0].readme]) assert.deepEqual(rufe(text), [], text);
  assert.equal(github.issues[0].title, "Runde #1 mit @ben");
});

test("Karten eines früheren Imports, in denen Namen und Nummern noch unverändert stehen, werden wiedererkannt", async (t) => {
  const { h, dir, github } = shop(t);
  write(path.join(dir, "TODO.md"), "## Runde #3 mit @ben\n\n- [ ] Rechnung #7 an @octocat\n  Frag @octocat, siehe #1.\n\n## Runde #4\n\n- [ ] Rechnung #7 an @octocat\n");
  await anlegen(h, github);
  const notiz = path.join(h.harness, "runtime", "harness", "import", "shop.json");
  for (const ohneNotiz of [false, true]) {
    if (ohneNotiz) fs.rmSync(notiz);
    for (const issue of github.issues) Object.assign(issue, { body: issue.body.replaceAll("\u2060", ""), lastEditedAt: null });
    const wieder = await anlegen(h, github);
    assert.deepEqual([wieder.ok, wieder.daten.angelegt.karten, wieder.daten.ergaenzt, github.issues.length], [true, 0, 2, 2], wieder.satz);
    for (const issue of github.issues) assert.deepEqual(rufe(issue.body), [], issue.body);
  }
});
