// Die zwei Aufrufe des Fensters: „fenster lokal“ und „fenster karten“. Die anderen Bereiche sind hier ersetzt.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { cards, commands, hasBoard, local, showForeign, uploadSentence } from "../mod/core/window/commands.mjs";
import { withDefaults } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { makeHarness, makeRepo, tempDir } from "./helpers.mjs";

const ctx = (extra = {}) => ({ session: "s-1", project: "shop", settings: withDefaults({ projekte: { shop: {}, blog: {} } }), ...extra });
const gone = () => Promise.reject(Object.assign(new Error("Cannot find module"), { code: "ERR_MODULE_NOT_FOUND" }));

test("fenster lokal setzt die Angaben der Teile zusammen", async () => {
  const daten = await local(ctx(), {
    speicher: ["Arbeitsspeicher", async () => ({ freeGb: 7, totalGb: 32 })],
    sitzungen: ["Sitzungen", async () => ({ alle: [{ id: "s-1", projekt: "shop" }, { sitzung: "abcdefgh-2", projekt: "blog", typ: "bauer" }], eigene: { typ: "planer", karte: { nummer: 4, titel: "Kasse" } } })],
    profile: ["Zugangs-Profile", async () => ({ profile: [{ id: "privat", name: "Privat", dienste: {} }], zugaenge: [{ id: "github", name: "GitHub", konten: ["a"] }], angemeldet: [{ slug: "a", dienste: ["GitHub (anna)", "Anderes"] }] })],
    selbstpruefung: ["Selbstprüfung", async () => [{ id: "profil", stufe: "fehler", satz: "Kein Profil gewählt.", tun: null }]],
    umstellung: ["Umstellung", async () => ({ alterHarnessAktiv: true, befehl: "node cli.mjs umstellung einschalten" })],
  });
  assert.deepEqual(daten.speicher, { freeGb: 7, totalGb: 32 });
  assert.deepEqual(daten.projekte.map((row) => row.id), ["shop", "blog"]);
  assert.deepEqual(daten.sitzungen.map((row) => [row.id, row.name, row.agententyp]), [["s-1", "Diese Sitzung", "planer"], ["abcdefgh-2", "Sitzung abcdefgh", "bauer"]]);
  assert.equal(daten.karte.nummer, 4);
  assert.equal(daten.profile[0].name, "Privat");
  assert.equal(daten.zugaenge[0].id, "github");
  assert.deepEqual(daten.anmeldungen, [{ konto: "a", dienste: [{ id: "github", text: "GitHub (anna)" }, { id: null, text: "Anderes" }] }]);
  assert.deepEqual(daten.selbstpruefung.map((punkt) => punkt.id), ["profil"]);
  assert.equal(daten.quellen, null);
  assert.equal(daten.alterHarness, true);
  assert.equal(daten.umstellen, "node cli.mjs umstellung einschalten");
  assert.equal(daten.werte.untergrenzeGb, 4);
  assert.deepEqual(daten.meldungen, []);
});

test("ein fehlender oder kaputter Teil wird zu einem Satz, der Rest kommt trotzdem", async () => {
  const daten = await local(ctx(), {
    repo: ["Git-Stand", gone],
    hinweise: ["Hinweise", gone],
    modelle: ["Modelle", async () => { throw new Error("Ollama antwortet nicht."); }],
    speicher: ["Arbeitsspeicher", async () => ({ freeGb: 2, totalGb: 8 })],
  });
  assert.deepEqual(daten.meldungen, ["In dieser Fassung des Harness fehlt noch: Git-Stand, Hinweise.", "Modelle ließ sich nicht lesen: Ollama antwortet nicht."]);
  assert.equal(daten.speicher.freeGb, 2);
  assert.equal(daten.repo, null);
  assert.deepEqual(daten.modelle, []);
});

test("fenster karten nimmt die Liste des Kartenteils und sagt, wenn er fehlt", async (t) => {
  const real = ctx({ harness: tempDir(t), cwd: "." });
  const liste = { karten: [{ nummer: 1, projekt: "shop", plan: [], kommentare: [{ sitzung: "Kasse", zeit: "2026-12-01", text: "Lang" }], eltern: { text: "Lang" } }], meldungen: ["Kein Board."], unlesbar: ["bau"] };
  const daten = JSON.parse(JSON.stringify(await cards(real, async () => liste)));
  assert.deepEqual(daten, { karten: [{ nummer: 1, projekt: "shop", plan: [], kommentare: [{ sitzung: "Kasse", zeit: "2026-12-01", text: "" }] }], meldungen: ["Kein Board."], unlesbar: ["bau"] });
  await assert.rejects(cards(real, gone), /fehlt in dieser Fassung/u);
});

test("fenster karten zeigt an der Karte den Weg der Sitzung, die daran arbeitet; ein Etikett geht vor", async (t) => {
  const harness = tempDir(t);
  const settings = withDefaults({ harness: { arbeitsweg: "einfach" }, projekte: { shop: {} }, sitzungen: { "s-1": { arbeitsweg: "software" }, "s-2": { arbeitsweg: "erweitert" } } });
  await store.update(harness, "s-1", (record) => store.openCard(record, { projekt: "shop", repo: "konto/shop", nummer: 1, titel: "Eins", agent: null }));
  await store.update(harness, "s-2", (record) => store.openCard(record, { projekt: "shop", repo: "konto/shop", nummer: 2, titel: "Zwei", agent: null }));
  const card = (nummer, labels = []) => ({ nummer, projekt: "shop", repo: "Konto/shop", labels, eltern: null, weg: "einfach", danach: "einfach", kommentare: [] });
  const { karten } = await cards(ctx({ harness, settings, cwd: harness }), async () => ({ karten: [card(1), card(2), card(3), card(1, ["weg:einfach"])], meldungen: [] }));
  assert.deepEqual(karten.map((k) => [k.weg, k.danach]), [["software", "software"], ["erweitert", "erweitert"], ["einfach", "einfach"], ["einfach", "einfach"]]);
  // Hat der Mensch die Sitzung auf „Direkt“ gestellt, sagt das Etikett nur noch, wie die Karte getestet und geprüft wird.
  settings.sitzungen["s-1"].arbeitsweg = "direkt";
  const direkt = await cards(ctx({ harness, settings, cwd: harness }), async () => ({ karten: [card(1), card(1, ["weg:software"])], meldungen: [] }));
  assert.deepEqual(direkt.karten.map((k) => [k.weg, k.danach]), [["direkt", "einfach"], ["direkt", "software"]]);
});

test("andere Sitzungen heißen nach ihrem Titel in der App, sonst nach ihrer Karte oder ihrem Auftrag, und nennen ihren Beginn", async (t) => {
  const { harness, cli } = makeHarness(t, { settings: { projekte: { shop: {} } } });
  for (const id of ["shop", "blog"]) fs.mkdirSync(path.join(harness, "user-projects", id), { recursive: true });
  const protokoll = (id, ...lines) => { const file = path.join(harness, "runtime", `${id}.jsonl`); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n")); return file; };
  const say = (text) => ({ type: "user", message: { content: text } });
  const add = (id, transcript, card) => store.update(harness, id, (record) => { record.projekt = "shop"; record.transcript = transcript; if (card) { store.openCard(record, card); record.typ = card.typ; } });
  await add("titel-1", protokoll("titel-1", { type: "custom-title", customTitle: "Alter Titel" }, say("Hallo"), { type: "custom-title", customTitle: "Kasse umbauen" }), { projekt: "shop", nummer: 7, titel: "Kasse", agent: null, typ: "bauer" });
  await add("auftrag-1", protokoll("auftrag-1", say("<hinweis>\nBitte die Anfahrt neu schreiben, und zwar mit allen Haltestellen, die es im Umkreis gibt, samt Fahrplan")));
  await add("karte-1", null, { projekt: "shop", nummer: 9, titel: "Versand", agent: null });
  const { daten } = cli(["fenster", "lokal", "--sitzung", "s-9"]);
  const rows = Object.fromEntries(daten.sitzungen.map((row) => [row.id, row]));
  assert.deepEqual([rows["titel-1"].name, rows["titel-1"].karte, rows["titel-1"].projekt, rows["titel-1"].agententyp], ["Kasse umbauen", 7, "shop", "bauer"]);
  assert.ok(Math.abs(Date.now() - rows["titel-1"].seit) < 120000);
  assert.match(rows["auftrag-1"].name, /^Bitte die Anfahrt neu schreiben.{10,}…$/u);
  assert.ok(rows["auftrag-1"].name.length <= 60);
  assert.equal(rows["karte-1"].name, "#9 Versand");
  assert.deepEqual(daten.nichtEingetragen.map((row) => row.id), ["blog"]);
  // Zuerst steht, woran zuletzt gearbeitet wurde, nicht das Alphabet.
  assert.deepEqual(daten.start.projekte, ["shop", "blog"]);
});

test("die eigene Karte kommt mit Titel, Projekt, Adresse und dem Weg, der nur für diese Sitzung gewählt ist", async (t) => {
  const { harness, cli } = makeHarness(t, { settings: { harness: { arbeitsweg: "einfach" }, projekte: { shop: {} }, sitzungen: { "s-1": { arbeitsweg: "software", projekt: "shop" } } } });
  const card = { nummer: 5, titel: "Kasse", projekt: "shop", repo: "konto/shop", labels: [], eltern: null, weg: "einfach", danach: "einfach", adresse: { rootwork: "", roadmap: "" } };
  await store.update(harness, "s-1", (record) => { store.openCard(record, { projekt: "shop", repo: "konto/shop", nummer: 5, titel: "Kasse", agent: null }); record.stand = { projekt: "shop", nummer: 5, zeit: Date.now(), karte: card }; });
  const { daten } = cli(["fenster", "lokal", "--sitzung", "s-1"]);
  assert.deepEqual(daten.karte, { nummer: 5, titel: "Kasse", projekt: "shop", weg: "software", adresse: { rootwork: "", roadmap: "" } });
});

test("fenster lokal nennt zu jeder Zahl unter den Einstellungen ihren erlaubten Bereich", (t) => {
  const { cli } = makeHarness(t);
  const { grenzen } = cli(["fenster", "lokal"]).daten;
  assert.deepEqual(grenzen["hinweise.dateien"], { von: 1, bis: 1000 });
  assert.deepEqual(grenzen["board.gleichzeitig"], { von: 1, bis: 20 });
  assert.equal(grenzen.arbeitsweg, undefined);
});

test("fenster ordner zeigt den Ordner mit den Funden, bei mehreren den darüber, und ohne Fund nichts", async () => {
  const user = path.join("u", ".claude");
  const hints = (...folders) => async () => [{ art: "ungesichert" }, { art: "fremdmaterial", funde: folders.map((name) => ({ ordner: path.join(user, name) })) }];
  const opened = [];
  const open = async (folder) => opened.push(folder);
  assert.equal((await showForeign(ctx(), hints("rules"), open)).satz, `Ordner geöffnet: ${path.join(user, "rules")}`);
  await showForeign(ctx(), hints("rules", "skills"), open);
  assert.deepEqual(opened, [path.join(user, "rules"), user]);
  assert.equal((await showForeign(ctx(), async () => [], open)).satz, "Im Benutzerordner liegt kein Fremdmaterial.");
  assert.equal(opened.length, 2);
  assert.equal(commands.ordner.person, true);
});

test("fenster board: mit Board ja, ohne Board oder ohne Repo nein, sonst der Satz", async () => {
  const github = (boardOf, repoOf = async () => "konto/repo") => async () => ({ repoOf, boardOf: async () => boardOf });
  const fails = (code) => async () => { throw Object.assign(new Error(code), { code }); };
  assert.equal(await hasBoard(ctx(), github({ id: "B" })), true);
  assert.equal(await hasBoard(ctx(), github(null)), false);
  assert.equal(await hasBoard(ctx(), github(null, fails("KEIN_REPO"))), false);
  await assert.rejects(hasBoard(ctx(), github(null, fails("KEIN_NETZ"))), /KEIN_NETZ/u);
  await assert.rejects(hasBoard(ctx(), gone), /fehlt in dieser Fassung/u);
});

// Gegen den echten Befehl „software stand“ (GitHub ersetzt), damit ein geänderter Wortlaut hier auffällt.
test("fenster zweige: nur der Satz zu den Prüfläufen, mit und ohne Ablauf auf GitHub", async (t) => {
  const harness = tempDir(t);
  const shop = path.join(harness, "user-projects", "shop");
  makeRepo(shop);
  const real = ctx({ harness, env: {}, gh: async () => "konto\n" });
  assert.equal(await uploadSentence(real), "Beim Hochladen startet in diesem Projekt auf GitHub nichts von selbst.");
  fs.mkdirSync(path.join(shop, ".github", "workflows"), { recursive: true });
  fs.writeFileSync(path.join(shop, ".github", "workflows", "ci.yml"), "on: push\njobs: {}\n");
  assert.equal(await uploadSentence(real), "Beim Hochladen starten in diesem Projekt von selbst Prüfläufe auf GitHub (ci.yml).");
  assert.equal(await uploadSentence(real, async () => ({ satz: "Anders formuliert." })), "Anders formuliert.");
});

test("der Befehl läuft im eingerichteten Harness wie aus dem Fenster", (t) => {
  const { cli } = makeHarness(t);
  const result = cli(["fenster", "lokal", "--sitzung", "s-9"]);
  assert.equal(result.daten.quellen, null);
  assert.equal(Array.isArray(cli(["fenster", "lokal", "--mit-import"]).daten.quellen), true);
  assert.equal(result.ok, true, result.satz);
  assert.equal(result.daten.sitzungen[0].id, "s-9");
  assert.equal(result.daten.werte.harness.arbeitsweg, "erweitert");
});
