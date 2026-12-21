// Die zwei Aufrufe des Fensters: „fenster lokal“ und „fenster karten“. Die anderen Bereiche sind hier ersetzt.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { cards, commands, hasBoard, local, showForeign, uploadSentence } from "../mod/core/window/commands.mjs";
import { withDefaults } from "../mod/core/lib/settings.mjs";
import { makeHarness, makeRepo, tempDir } from "./helpers.mjs";

const ctx = (extra = {}) => ({ session: "s-1", project: "shop", settings: withDefaults({ projekte: { shop: {}, blog: {} } }), ...extra });
const gone = () => Promise.reject(Object.assign(new Error("Cannot find module"), { code: "ERR_MODULE_NOT_FOUND" }));

test("fenster lokal setzt die Angaben der Teile zusammen", async () => {
  const daten = await local(ctx(), {
    speicher: ["Arbeitsspeicher", async () => ({ freeGb: 7, totalGb: 32 })],
    sitzungen: ["Sitzungen", async () => ({ alle: [{ id: "s-1", projekt: "shop" }, { sitzung: "abcdefgh-2", projekt: "blog", typ: "bauer" }], eigene: { typ: "planer", karte: { nummer: 4, titel: "Kasse" } } })],
    profile: ["Zugangs-Profile", async () => ({ profile: [{ id: "privat", name: "Privat", dienste: {} }], zugaenge: [{ id: "github", name: "GitHub", konten: ["a"] }] })],
    umstellung: ["Umstellung", async () => ({ alterHarnessAktiv: true, befehl: "node cli.mjs umstellung einschalten" })],
  });
  assert.deepEqual(daten.speicher, { freeGb: 7, totalGb: 32 });
  assert.deepEqual(daten.projekte.map((row) => row.id), ["shop", "blog"]);
  assert.deepEqual(daten.sitzungen.map((row) => [row.id, row.name, row.agententyp]), [["s-1", "Diese Sitzung", "planer"], ["abcdefgh-2", "Sitzung abcdefgh", "bauer"]]);
  assert.equal(daten.karte.nummer, 4);
  assert.equal(daten.profile[0].name, "Privat");
  assert.equal(daten.zugaenge[0].id, "github");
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

test("fenster karten nimmt die Liste des Kartenteils und sagt, wenn er fehlt", async () => {
  assert.deepEqual(await cards(ctx(), async () => [{ nummer: 1 }]), { karten: [{ nummer: 1 }], meldungen: [] });
  assert.deepEqual((await cards(ctx(), async () => ({ karten: [], meldungen: ["Kein Board."] }))).meldungen, ["Kein Board."]);
  await assert.rejects(cards(ctx(), gone), /fehlt in dieser Fassung/u);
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
  assert.equal(result.daten.werte.harness.arbeitsweg, "allgemein");
});
