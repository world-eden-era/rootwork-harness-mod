import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { titelBauen } from "../mod/core/importer/text.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { bauen, seitenDatei, stand } from "../mod/core/roadmap/index.mjs";
import { BLOCK_ANFANG, BLOCK_ENDE, blockEinsetzen, PROJEKT_WAHL, projektFehler } from "../mod/core/roadmap/page.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { beispiel, fakeGitHub, mit, PROJEKTDATEI } from "./importer-helpers.mjs";

const VORLAGE = `<!DOCTYPE html>\n<html><head><meta charset="utf-8"></head><body><div id="root"></div>\n${BLOCK_ANFANG}{}${BLOCK_ENDE}\n<script>/* Seite */</script></body></html>\n`;
const block = (seite) => {
  const a = seite.indexOf(BLOCK_ANFANG) + BLOCK_ANFANG.length;
  return JSON.parse(seite.slice(a, seite.indexOf(BLOCK_ENDE, a)));
};

/** Ein Projekt aus der Datei und ein importiertes, das nur auf „GitHub“ liegt. */
function harness(t, settings = {}) {
  const h = beispiel(t, { settings: { projekte: { zweit: { importiert: "2026-12-01" } }, roadmap: { adresse: "https://claude.ai/artifact/ausgedacht", vorlage: "vorlage.html" }, ...settings } });
  write(path.join(h.harness, "vorlage.html"), VORLAGE);
  const dir = path.join(h.harness, "user-projects", "zweit");
  makeRepo(dir);
  git(dir, "remote", "add", "origin", "https://github.com/test/zweit.git");
  // Die alte Projektdatei eines importierten Projekts wird nicht mehr gelesen.
  write(path.join(dir, "docs", "roadmap", "projekt.json"), { ...PROJEKTDATEI, ID: "zweit", TITEL: "Alte Datei" });

  const github = fakeGitHub({ repo: "test/zweit" });
  // Jedes Repo hat seine eigenen Karten; das nicht importierte Projekt hat auf „GitHub“ zuerst keine.
  const beispielGitHub = fakeGitHub();
  const zweitGh = github.gh;
  github.gh = (args, options) => (/"n":"beispiel"|"I-beispiel-/u.test(options?.input ?? "") ? beispielGitHub.gh : zweitGh)(args, options);
  github.boards.push({ id: "P1", number: 1, title: "Zweites Projekt", readme: "## Problem\n\nZu wenig Platz.\n\n## Goal\n\nEin Raum.\n" });
  github.milestones.push({ number: 1, title: "Einzug", dueOn: "2027-05-01T00:00:00Z" });
  const phase = github.add({ titel: "Räume", labels: ["projektphase"], text: "**Beginn:** 2027-01-01\n**Ende:** 2027-04-30" });
  const karte = github.add({ titel: "✨ [feature] raum: Angebote holen", text: "- [x] Liste\n- [ ] Anrufen", status: "Building" });
  const abnahme = github.add({ titel: "Abnahme Projektphase: Räume", labels: ["abnahme"] });
  github.add({ titel: "Ohne Phase" });
  const verworfen = github.add({ titel: "Verworfen" });
  Object.assign(verworfen, { state: "CLOSED", stateReason: "NOT_PLANNED" });
  for (const child of [karte, abnahme]) child.parent = phase.number;
  abnahme.milestone = "Einzug";
  return { ...h, github, beispielGitHub };
}

test("Die Seite zeigt importierte Projekte aus GitHub und die übrigen aus ihrer Datei mit Hinweis", async (t) => {
  const h = harness(t);
  const result = await bauen(mit(h, h.github, {}));
  assert.deepEqual(result.bericht.map((z) => [z.projekt, z.quelle, z.stand]), [["zweit", "GitHub", "gelesen"], ["beispiel", "Projektdatei", "gelesen"]]);
  assert.equal(result.adresse, "https://claude.ai/artifact/ausgedacht");
  const seite = fs.readFileSync(result.datei, "utf8");
  const daten = block(seite);
  assert.deepEqual(Object.keys(daten), ["HARNESS", "GELESEN", "PERSONEN", "PROJEKTE"]);
  const [beispielProjekt, zweit] = ["beispiel", "zweit"].map((id) => daten.PROJEKTE.find((p) => p.ID === id));
  assert.equal(beispielProjekt.TITEL, "Beispielprojekt (noch nicht importiert)");
  assert.equal(zweit.TITEL, "Zweites Projekt");

  // Dieselben Abschnitte wie heute, und beide halten den Vertrag der Seite ein.
  for (const projekt of [beispielProjekt, zweit]) {
    assert.deepEqual(projektFehler(projekt), []);
    for (const feld of ["BESCHREIBUNG", "PROJEKTPHASEN", "KARTEN", "FRAGEN"]) assert.ok(Array.isArray(projekt[feld]), feld);
  }
  assert.deepEqual(zweit.BESCHREIBUNG.map((b) => b.text), ["Zu wenig Platz.", "Noch nicht beschrieben.", "Ein Raum.", "Noch nicht beschrieben."]);
  assert.deepEqual(zweit.PROJEKTPHASEN.map((p) => [p.name, p.beginn, p.ende, p.meilenstein ?? null]), [["Räume", "2027-01-01", "2027-04-30", "Einzug"], ["Ohne Projektphase", zweit.PROJEKTPHASEN[1].beginn, zweit.PROJEKTPHASEN[1].ende, null]]);
  assert.deepEqual(zweit.MEILENSTEINE, [{ id: "m1", name: "Einzug", datum: "2027-05-01" }]);
  assert.deepEqual(zweit.KARTEN.map((k) => [k.titel, k.spalte, k.phase]), [["✨ [feature] raum: Angebote holen", "Building", "p1"], ["Ohne Phase", "Backlog", "ohne-phase"]]);
  assert.equal(zweit.KARTEN[0].stand, "1 von 2 Punkten erledigt");
  assert.equal((seite.match(/<script data-projekt-wahl>/gu) ?? []).length, 1);
  assert.deepEqual(stand(mit(h, h.github, {})).karten, 5);
});

test("Stehen die Karten eines Projekts schon auf GitHub, kommen sie von dort, auch ohne Import; aus der Projektdatei kommt nur, was GitHub nicht kennt", async (t) => {
  const h = harness(t);
  // Wie bei Oasis am 25.12.2026: Die Datei kennt zwei Karten, auf GitHub stehen inzwischen drei.
  const dort = (nummer, mehr) => ({ issue: nummer, url: `https://github.com/test/beispiel/issues/${nummer}`, spalte: "Backlog", ...mehr });
  write(path.join(h.dir, "docs", "roadmap", "projekt.json"), {
    ...PROJEKTDATEI,
    PROJEKTPHASEN: [...PROJEKTDATEI.PROJEKTPHASEN, { id: "p4", name: "Betrieb", beginn: "2027-03-02", ende: "2027-04-01" }, { id: "raeume", name: "Räume", beginn: "2027-01-01", ende: "2027-02-01" }],
    KARTEN: [dort(1, { titel: "Alter Titel", phase: "a", stand: "alt", fragen: ["f1"] }), dort(2, { titel: "Fenster", phase: "p4" }), dort(99, { titel: "Gelöscht", phase: "a" }), ...PROJEKTDATEI.KARTEN.slice(1)],
    FRAGEN: [{ id: "f1", frage: "Welche Farbe?" }], BELEGE: [{ aussage: "Zwei Karten", ergebnis: "2" }], ANSICHTEN: [{ id: "bild", titel: "Bild", code: "bild.js" }],
  });
  write(path.join(h.dir, "docs", "roadmap", "bild.js"), "ansicht({})");
  h.beispielGitHub.board({ readme: "## Problem\n\nVon GitHub.\n" });
  h.beispielGitHub.add({ titel: "Wände", text: "- [x] Erste\n- [ ] Zweite", status: "Building" });
  h.beispielGitHub.add({ titel: "Fenster" });
  h.beispielGitHub.add({ titel: "✨ Kostenplan aufstellen", status: "Ready" });
  h.beispielGitHub.add({ titel: "Räume", labels: ["projektphase"], text: "**Beginn:** 2027-01-05\n**Ende:** 2027-02-05" });
  const result = await bauen(mit(h, h.github, {}));
  assert.deepEqual(result.bericht.find((z) => z.projekt === "beispiel"), { projekt: "beispiel", stand: "gelesen", quelle: "GitHub", karten: 4 });
  const seite = fs.readFileSync(result.datei, "utf8");
  const projekt = block(seite).PROJEKTE.find((p) => p.ID === "beispiel");
  assert.deepEqual(projektFehler(projekt), []);
  assert.equal(projekt.TITEL, "Beispielprojekt", "kein „noch nicht importiert“");
  assert.deepEqual(projekt.KARTEN.map((k) => [k.issue ?? null, k.titel, k.spalte, k.phase]), [
    [1, "Wände", "Building", "a"], [2, "Fenster", "Backlog", "datei-p4"], [3, "✨ Kostenplan aufstellen", "Ready", "ohne-phase"], [null, "Geschichten einlesen", "Backlog", "b"],
  ]);
  assert.deepEqual([projekt.KARTEN[0].stand, projekt.KARTEN[0].fragen], ["1 von 2 Punkten erledigt", ["f1"]]);
  assert.deepEqual(projekt.PROJEKTPHASEN.map((p) => [p.id, p.name]), [["p4", "Räume"], ["a", "Grundlagen"], ["b", "Ausbau"], ["datei-p4", "Betrieb"], ["ohne-phase", "Ohne Projektphase"]]);
  assert.deepEqual(projekt.BESCHREIBUNG.map((b) => b.text), ["Von GitHub.", "Ausgedachtes Intent", "Ausgedachtes Goal", "Ausgedachtes Scope"]);
  assert.deepEqual([projekt.FRAGEN.length, projekt.BELEGE.length, projekt.ANSICHTEN.length], [1, 1, 1]);
  assert.match(seite, /__RW_ANSICHTEN__/u);

  // Ist GitHub nicht zu erreichen, steht das im Bericht, auch wenn die Projektdatei einspringt; sie kennt weniger Karten.
  const ohneNetz = mit(h, h.github, {});
  ohneNetz.gh = async () => { throw new HarnessError("GitHub nimmt gerade keine weiteren Anfragen an.", "GRENZE"); };
  assert.deepEqual((await bauen(ohneNetz)).bericht.find((z) => z.projekt === "beispiel"),
    { projekt: "beispiel", stand: "nicht erreichbar", quelle: "Projektdatei", grund: "GitHub nimmt gerade keine weiteren Anfragen an.", karten: 5 });

  // Ohne Übergangszeit steht nur da, was GitHub weiß.
  const nur = harness(t, { roadmap: { uebergang: false } });
  nur.beispielGitHub.add({ titel: "Wände" });
  const allein = block(fs.readFileSync((await bauen(mit(nur, nur.github, {}))).datei, "utf8")).PROJEKTE.find((p) => p.ID === "beispiel");
  assert.deepEqual([allein.KARTEN.length, allein.PROJEKTPHASEN.map((p) => p.id)], [1, ["ohne-phase"]]);
});

test("Eine Karte der Projektdatei fehlt nur, wenn sie unter ihrem Titel schon auf GitHub steht, nicht wenn er in einem anderen steckt", async (t) => {
  const h = harness(t);
  const lang = "Ein sehr langer Titel, den der Import kürzt, weil er sonst nicht auf eine Karte passt";
  const karte = (titel) => ({ titel, phase: "a", spalte: "Backlog", stand: "offen" });
  write(path.join(h.dir, "docs", "roadmap", "projekt.json"), { ...PROJEKTDATEI, KARTEN: ["Dach", "Test", "Zaun", "Zaun", "Keller", lang].map(karte) });
  h.beispielGitHub.board({});
  for (const titel of ["Dachrinne reinigen", "Testlauf der Pumpe", "Zaun", "✨ [feature] import: Keller", titelBauen(lang)]) h.beispielGitHub.add({ titel });
  const projekt = block(fs.readFileSync((await bauen(mit(h, h.github, {}))).datei, "utf8")).PROJEKTE.find((p) => p.ID === "beispiel");
  // Zwei gleichnamige sind zwei Karten: Eine steht schon dort, die andere noch nicht.
  assert.deepEqual(projekt.KARTEN.filter((k) => !k.issue).map((k) => k.titel), ["Dach", "Test", "Zaun"]);
  assert.equal(projekt.KARTEN.length, 8);
});

test("Zuständige stehen mit ihrem Namen auf der Seite, nicht als frühere Person; zwei Boards mit gleichem Namen bleiben zu unterscheiden", async (t) => {
  const h = harness(t);
  const [karte, abnahme] = ["✨ [feature] raum: Angebote holen", "Abnahme Projektphase: Räume"].map((titel) => [...h.github.issues.values()].find((issue) => issue.title === titel));
  karte.assignees = ["zoe", "anna"];
  abnahme.assignees = ["anna"];
  h.github.boards[0].title = "Beispielprojekt (noch nicht importiert)";
  const { PERSONEN, PROJEKTE } = block(fs.readFileSync((await bauen(mit(h, h.github, {}))).datei, "utf8"));
  assert.deepEqual(PERSONEN, [{ id: "anna", name: "anna", admin: false }, { id: "zoe", name: "zoe", admin: false }]);
  const zweit = PROJEKTE.find((p) => p.ID === "zweit");
  assert.deepEqual(zweit.KARTEN.map((entry) => entry.besitzer).filter(Boolean), [["zoe", "anna"]]);
  assert.deepEqual(zweit.PROJEKTPHASEN.map((phase) => phase.abnahme?.besitzer).filter(Boolean), [["anna"]]);
  assert.deepEqual(projektFehler(zweit), []);
  assert.deepEqual(PROJEKTE.map((p) => p.TITEL).toSorted(), ["Beispielprojekt (noch nicht importiert) (beispiel)", "Beispielprojekt (noch nicht importiert) (zweit)"]);
});

test("Auch ein Projekt mit mehr als tausend Karten steht ganz auf der Seite; bricht GitHub mittendrin ab, steht der Grund da", async (t) => {
  const h = harness(t);
  for (let n = h.github.issues.length; n < 1040; n += 1) h.github.add({ titel: `Karte ${n + 1}` });
  const karten = async (ctx) => { const result = await bauen(ctx); return [result.bericht.find((z) => z.projekt === "zweit"), block(fs.readFileSync(result.datei, "utf8")).PROJEKTE.find((p) => p.ID === "zweit")]; };
  const [zeile, projekt] = await karten(mit(h, h.github, {}));
  assert.equal(zeile.stand, "gelesen");
  assert.ok(projekt.KARTEN.some((k) => k.issue === 1040), `Die letzte Karte fehlt, gelesen sind ${projekt.KARTEN.length}`);

  // Sagt GitHub „es gibt mehr“, ohne zu sagen wo, fehlte sonst still ein Teil, oder das Lesen hörte nie auf.
  const ctx = mit(h, h.github, {});
  const whole = ctx.gh;
  ctx.gh = async (...args) => { const answer = JSON.parse(await whole(...args)); answer.data.repository.issues.pageInfo = { hasNextPage: true, endCursor: "100" }; return JSON.stringify(answer); };
  const [stuck] = await karten(ctx);
  assert.equal(stuck.stand, "nicht erreichbar");
  assert.match(stuck.grund, /GitHub liefert nur \d+ Karten von test\/zweit und dann nichts weiter/u);
});

test("Ein nicht erreichbares GitHub ist nicht leer, und die übrigen Projekte stehen trotzdem da", async (t) => {
  const h = harness(t);
  const ctx = mit(h, h.github, {});
  ctx.gh = async () => { throw new HarnessError("GitHub ist gerade nicht erreichbar.", "KEIN_NETZ"); };
  const result = await bauen(ctx);
  assert.deepEqual(result.bericht.find((z) => z.projekt === "zweit"), { projekt: "zweit", stand: "nicht erreichbar", quelle: "GitHub", grund: "GitHub ist gerade nicht erreichbar.", karten: 0 });
  assert.equal(block(fs.readFileSync(result.datei, "utf8")).PROJEKTE.find((p) => p.ID === "zweit").TITEL, "zweit (GitHub nicht erreichbar)");
});

test("Ohne Übergangszeit steht beim nicht importierten Projekt nur der Hinweis", async (t) => {
  const h = harness(t, { roadmap: { uebergang: false } });
  const result = await bauen(mit(h, h.github, {}));
  const projekt = block(fs.readFileSync(result.datei, "utf8")).PROJEKTE.find((p) => p.ID === "beispiel");
  assert.equal(projekt.TITEL, "Beispielprojekt (noch nicht importiert)");
  assert.deepEqual([projekt.KARTEN, projekt.PROJEKTPHASEN], [[], []]);
});

test("Gibt es nichts zu zeigen, bleibt die alte Seite", async (t) => {
  const h = harness(t);
  const ctx = mit(h, h.github, {});
  await bauen(ctx);
  const alt = fs.readFileSync(seitenDatei(h.harness), "utf8");
  fs.rmSync(path.join(h.harness, "user-projects", "beispiel"), { recursive: true, force: true });
  ctx.gh = async () => { throw new HarnessError("GitHub ist gerade nicht erreichbar.", "KEIN_NETZ"); };
  await assert.rejects(bauen(ctx), { code: "NICHTS_ZU_BAUEN" });
  assert.equal(fs.readFileSync(seitenDatei(h.harness), "utf8"), alt);
});

test("Der Datenblock wird ersetzt, eine alte Projektwahl auch, und Text bleibt Text", () => {
  const alt = `${VORLAGE.replace("<script>/* Seite */</script>", "<script data-projekt-wahl>alt();</script>")}`;
  const titel = "</script><script>alert(1) <!-- x";
  const seite = blockEinsetzen(alt, { PROJEKTE: [{ TITEL: titel }] });
  assert.equal((seite.match(/<script data-projekt-wahl>/gu) ?? []).length, 1);
  assert.ok(!seite.includes("alt();"));
  assert.ok(seite.includes("waehle(teile[0], teile[1])"));
  assert.equal(block(seite).PROJEKTE[0].TITEL, titel);
  assert.ok(!seite.includes("</script><script>alert(1)"));
  assert.ok(!seite.includes("<!-- x"));
});

test("Die Adresse #Projekt/Nummer öffnet das Projekt und die Karte mit dieser Nummer auf GitHub, nicht die mit diesem Platz, und nur einmal", () => {
  const klicks = [];
  const listeners = {};
  const knopf = { querySelector: () => ({ textContent: "Alpha" }), click: () => klicks.push("Projekt") };
  const feld = { focus: () => klicks.push("Fokus"), dispatchEvent: (event) => klicks.push(event.key) };
  const document = {
    getElementById: () => ({ textContent: JSON.stringify({ PROJEKTE: [{ ID: "alpha", TITEL: "Alpha", KARTEN: [{ issue: 3 }, { issue: 12 }] }] }) }),
    querySelectorAll: () => [knopf],
    querySelector: (selector) => (selector === '[data-kanban-card="alpha:karte-2"]' ? feld : klicks.includes("Enter") && selector.includes("dialog") ? {} : null),
  };
  const sandbox = { window: {}, document, location: { hash: "#alpha/12" }, addEventListener: (name, run) => { listeners[name] = run; }, setTimeout, Date, KeyboardEvent: class { constructor(type, init) { Object.assign(this, init); } } };
  vm.runInNewContext(PROJEKT_WAHL.replace(/^<script[^>]*>|<\/script>$/gu, ""), sandbox);
  listeners.DOMContentLoaded();
  listeners.hashchange();
  assert.deepEqual(klicks, ["Projekt", "Fokus", "Enter"]);
});

test("Unterscheiden sich zwei Projekte nur in Punkt und Bindestrich, öffnet die Adresse das genannte; sonst zählt die vereinfachte Kennung", () => {
  const PROJEKTE = [{ ID: "wee-org", TITEL: "Mit Strich", KARTEN: [] }, { ID: "wee.org", TITEL: "Mit Punkt", KARTEN: [] }, { ID: "mein_projekt", TITEL: "Mein Projekt", KARTEN: [] }];
  const opened = (hash) => {
    const klicks = [];
    const listeners = {};
    const document = { getElementById: () => ({ textContent: JSON.stringify({ PROJEKTE }) }), querySelectorAll: () => PROJEKTE.map(({ TITEL }) => ({ querySelector: () => ({ textContent: TITEL }), click: () => klicks.push(TITEL) })), querySelector: () => null };
    vm.runInNewContext(PROJEKT_WAHL.replace(/^<script[^>]*>|<\/script>$/gu, ""), { window: {}, document, location: { hash }, addEventListener: (name, run) => { listeners[name] = run; }, setTimeout, Date, decodeURIComponent });
    listeners.DOMContentLoaded();
    return klicks;
  };
  assert.deepEqual(["#wee.org", "#wee-org", "#WEE.org", "#Mein-Projekt", "#", "#gibtesnicht"].map(opened), [["Mit Punkt"], ["Mit Strich"], ["Mit Punkt"], ["Mein Projekt"], [], []]);
});

test("Nimmt die Seite den ersten Tastendruck noch nicht an, wird gedrückt, bis die Karte offen ist, und dann nie wieder", async () => {
  let tasten = 0;
  const feld = { focus: () => {}, dispatchEvent: () => { tasten += 1; } };
  const document = {
    getElementById: () => ({ textContent: JSON.stringify({ PROJEKTE: [{ ID: "alpha", TITEL: "Alpha", KARTEN: [{ issue: 3 }] }] }) }),
    querySelectorAll: () => [{ querySelector: () => ({ textContent: "Alpha" }), click: () => {} }],
    querySelector: (selector) => (selector.startsWith("[data-kanban-card") ? feld : tasten >= 3 ? {} : null),
  };
  const listeners = {};
  const sandbox = { window: {}, document, location: { hash: "#alpha/3" }, addEventListener: (name, run) => { listeners[name] = run; }, setTimeout: (run) => setTimeout(run, 1), Date, KeyboardEvent: class {} };
  vm.runInNewContext(PROJEKT_WAHL.replace(/^<script[^>]*>|<\/script>$/gu, ""), sandbox);
  listeners.DOMContentLoaded();
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.equal(tasten, 3);
});

test("Der Befehl baut die Seite, nennt Datei und Adresse und kennt ihren Stand", (t) => {
  const h = beispiel(t, { settings: { roadmap: { adresse: "https://claude.ai/artifact/ausgedacht" } } });
  assert.equal(h.cli(["roadmap", "stand"]).daten.gebaut, null);
  const gebaut = h.cli(["roadmap", "bauen"], { session: true });
  assert.equal(gebaut.ok, true, gebaut.satz);
  assert.match(gebaut.satz, /Veröffentlicht ist damit nichts; die geteilte Seite \(https:\/\/claude\.ai\/artifact\/ausgedacht\) bleibt, wie sie ist/u);
  assert.doesNotMatch(gebaut.satz, /Veröffentliche/u);
  assert.ok(fs.existsSync(gebaut.daten.datei));
  assert.equal(h.cli(["roadmap", "stand"]).daten.projekte, 1);
});

test("Fehlt die eingestellte Vorlage, sagt der Befehl, was zu tun ist", (t) => {
  const h = beispiel(t, { settings: { roadmap: { vorlage: "gibt-es-nicht.html" } } });
  const nein = h.cli(["roadmap", "bauen"]);
  assert.equal(nein.ok, false);
  assert.match(nein.satz, /Vorlage der Roadmap-Seite fehlt/u);
});
