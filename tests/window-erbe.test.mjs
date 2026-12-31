// Das Fenster zeigt, was gilt, und rechnet es selbst aus (mod/hooks/erbe.ts), weil jede Zeichnung sonst einen Befehl bräuchte. Hier gehen dieselben Fälle durch beide Rechnungen: durch die des
// Fensters, gefüttert mit dem echten „fenster lokal“, und durch die des Kerns (lib/settings.mjs). Laufen sie auseinander, zeigt das Fenster Werte, die nicht gelten.
import assert from "node:assert/strict";
import test from "node:test";
import { RELEASE_SWITCHES, TYPES } from "../mod/core/lib/defaults.mjs";
import { effective, effectiveAgent, FOLGT_AUTO, routerOn, withDefaults } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { makeHarness } from "./helpers.mjs";

// Das Fenster ist TypeScript; Node liest es ab Fassung 22.18 ohne Übersetzung.
const skip = process.features.typescript ? false : "Dieses Node liest kein TypeScript.";
const fenster = skip ? null : await import("../mod/hooks/erbe.ts");

test("Fenster und Kern kennen dasselbe, was dem Auto-Modus folgt", { skip }, () => assert.deepEqual(fenster.FOLGT_AUTO, FOLGT_AUTO));

const FIELDS = ["arbeitsweg", "profil", "ready", "readyAus", "zweigeHochladen", "kartenInRootwork", ...RELEASE_SWITCHES, "modelRouter", "autoModus", "fragenSelbst", "archivierenSelbst"];
const SETTINGS = {
  version: 3,
  harness: { arbeitsweg: "erweitert", profil: "privat", ready: "person" },
  // Jedes Profil mit eigenen Werten: Wer aus dem falschen liest, fällt auf.
  profile: [
    { id: "privat", name: "Privat", dienste: {}, werte: { arbeitsweg: "einfach", liveStellen: true, modelRouter: true, agenten: { bauer: { leicht: "claude-sonnet" } } } },
    { id: "firma", name: "Firma", dienste: {}, werte: { arbeitsweg: "erweitert", ready: "person", zweigeHochladen: true, nachMain: true, datenbankNetz: true, autoModus: true, fragenSelbst: false, agenten: { orchestrator: { aufwand: "low" }, bauer: { modell: "claude-haiku", schwer: "claude-opus" }, tester: { modell: "claude-sonnet" } } } },
  ],
  projekte: {
    alpha: { arbeitsweg: "software", profil: "firma", modelRouter: false, ready: "jeder", readyAus: ["Backlog"], nachMain: false, agenten: { bauer: { modell: "claude-opus", leicht: "claude-haiku" }, pruefer: { modell: "claude-opus" } } },
    beta: { autoModus: true, archivierenSelbst: false, zweigeHochladen: true, kartenInRootwork: true, geldZugaenge: true, agenten: { bauer: { aufwand: "low", schwer: "claude-haiku" } } },
  },
  sitzungen: {
    "nur-weg": { arbeitsweg: "software" },
    "in-beta": { projekt: "beta", agenten: { orchestrator: { modell: "claude-haiku" }, bauer: { schwer: "claude-sonnet" } } },
    "in-alpha": { projekt: "alpha", autoModus: false, fragenSelbst: true, profil: "privat", datenbankNetz: false, geldZugaenge: true },
  },
};

// Mit und ohne Profil, das ohne eigene Wahl gilt: Ohne eines ist `harness` die oberste Ebene.
for (const [name, given] of [["mit Standardprofil", SETTINGS], ["ohne Standardprofil", { ...SETTINGS, harness: { ...SETTINGS.harness, profil: null } }]]) test(`Fenster und Kern rechnen jeden geltenden Wert gleich, ${name}: jedes Profil, jedes Projekt, jede Sitzung, auch eine ohne Projekt`, { skip }, async (t) => {
  const { harness, cli } = makeHarness(t, { settings: given });
  for (const [id, projekt] of [["nur-weg", null], ["in-beta", "beta"], ["in-alpha", "alpha"], ["ohne-alles", null]]) await store.update(harness, id, (record) => { record.projekt = projekt; });
  const settings = withDefaults(given);
  let cases = 0;
  for (const own of ["neu", "nur-weg", "in-beta"]) {
    const { daten: lokal, ok, satz } = cli(["fenster", "lokal", "--sitzung", own]);
    assert.equal(ok, true, satz);
    const targets = [
      [{ ebene: "profil", projekt: "alpha", sitzung: "in-beta" }, {}],
      ...["privat", "firma"].map((profil) => [{ ebene: "profil", projekt: "alpha", sitzung: "in-beta", profil }, { profil }]),
      ...["alpha", "beta", "gibt-es-nicht"].map((projekt) => [{ ebene: "projekt", projekt, sitzung: "in-beta" }, { projekt }]),
      // Das Projekt, das im Fenster zuletzt gewählt war, zählt bei einer Sitzung nicht: Sie erbt von ihrem eigenen oder, ohne Projekt, vom Profil.
      ...[own, "nur-weg", "in-beta", "in-alpha", "ohne-alles", "gibt-es-nicht"].map((sitzung) => [{ ebene: "sitzung", projekt: "alpha", sitzung }, { sitzung }]),
    ];
    for (const [ziel, target] of targets) {
      const where = `${own}: ${ziel.ebene} ${target.sitzung ?? target.projekt ?? target.profil ?? ""}`;
      for (const field of FIELDS) {
        const { wert, ebene } = effective(settings, target, field);
        // Was ohne Wahl dem Auto-Modus folgt, rechnet das Fenster mit `mitAuto`.
        const lies = (level) => level[field];
        const seen = FOLGT_AUTO[field] ? fenster.mitAuto(lokal, ziel, lies, FOLGT_AUTO[field]) : fenster.geltend(lokal, ziel, lies);
        assert.deepEqual([seen.wert, seen.ebene], [wert, ebene], `${where}, ${field}`);
        cases += 1;
      }
      for (const type of TYPES) {
        for (const schwere of type === "bauer" ? [null, "leicht", "schwer"] : [null]) {
          const seen = fenster.geltendAgent(lokal, ziel, type, schwere);
          assert.deepEqual({ modell: seen.modell.wert, aufwand: seen.aufwand.wert }, effectiveAgent(settings, target, type, schwere), `${where}, ${type} ${schwere ?? ""}`);
          cases += 1;
        }
      }
      assert.equal(fenster.softwareWeg(lokal, ziel), effective(settings, target, "arbeitsweg").wert === "software", `${where}, Software-Weg`);
    }
  }
  assert.ok(cases > 300);
});

test("Freigabe-Schalter: ein Schalter an einem Profil gilt nicht für ein anderes; Projekt und Sitzung gehen dem Profil vor, in Kern und Fenster", { skip }, async (t) => {
  const { harness, cli } = makeHarness(t, { settings: SETTINGS });
  await store.update(harness, "in-alpha", (record) => { record.projekt = "alpha"; });
  const { daten: lokal } = cli(["fenster", "lokal", "--sitzung", "in-alpha"]);
  const settings = withDefaults(SETTINGS);
  const same = (ziel, target, name, wert, ebene) => {
    const core = effective(settings, target, name);
    const seen = fenster.geltend(lokal, ziel, (level) => level[name]);
    assert.deepEqual([[core.wert, core.ebene], [seen.wert, seen.ebene]], [[wert, ebene], [wert, ebene]], `${ziel.ebene} ${ziel.profil ?? ziel.projekt ?? ""} ${name}`);
  };
  const at = (ebene, teil = {}) => ({ ebene, projekt: "", sitzung: "", ...teil });
  // „nachMain“ steht nur am Profil firma, „liveStellen“ nur am Profil privat.
  same(at("profil", { profil: "firma" }), { profil: "firma" }, "nachMain", true, "profil");
  same(at("profil", { profil: "privat" }), { profil: "privat" }, "nachMain", false, "profil");
  same(at("profil", { profil: "privat" }), { profil: "privat" }, "liveStellen", true, "profil");
  same(at("profil", { profil: "firma" }), { profil: "firma" }, "liveStellen", false, "profil");
  // Das Projekt alpha hat das Profil firma und stellt „nachMain“ selbst aus.
  same(at("projekt", { projekt: "alpha" }), { projekt: "alpha" }, "nachMain", false, "projekt");
  same(at("projekt", { projekt: "alpha" }), { projekt: "alpha" }, "datenbankNetz", true, "profil");
  // Die Sitzung stellt selbst ein, und sie wählt das Profil privat.
  same(at("sitzung", { sitzung: "in-alpha" }), { sitzung: "in-alpha" }, "datenbankNetz", false, "sitzung");
  same(at("sitzung", { sitzung: "in-alpha" }), { sitzung: "in-alpha" }, "geldZugaenge", true, "sitzung");
  same(at("sitzung", { sitzung: "in-alpha" }), { sitzung: "in-alpha" }, "liveStellen", true, "profil");
  same(at("sitzung", { sitzung: "in-alpha" }), { sitzung: "in-alpha" }, "nachMain", false, "projekt");
});

test("ohne gewähltes Projekt nimmt das Fenster das der Sitzung und sonst keines, nie das erstbeste", { skip }, (t) => {
  const { cli } = makeHarness(t, { settings: SETTINGS });
  const lokal = (id) => cli(["fenster", "lokal", "--sitzung", id]).daten;
  const wahl = (ebene, teil = {}) => ({ ebene, projekt: "", sitzung: "", profil: "", ...teil });
  assert.deepEqual(fenster.zielDerWahl(lokal("neu"), wahl("projekt")), { ebene: "projekt", projekt: "", sitzung: "neu", profil: "privat" });
  // Auf der Ebene Profil steht zuerst das Profil, das in dieser Sitzung gilt, sonst das gewählte.
  assert.equal(fenster.zielDerWahl(lokal("in-alpha"), wahl("profil")).profil, "privat");
  assert.equal(fenster.zielDerWahl(lokal("in-alpha"), wahl("profil", { profil: "firma" })).profil, "firma");
  assert.equal(fenster.boardProjekt(lokal("neu"), fenster.zielDerWahl(lokal("neu"), wahl("projekt"))), null);
  assert.equal(fenster.zielDerWahl(lokal("in-beta"), wahl("projekt")).projekt, "beta");
  assert.equal(fenster.zielDerWahl(lokal("in-beta"), wahl("projekt", { projekt: "alpha" })).projekt, "alpha");
  // Ein Projekt, das inzwischen ausgetragen ist, und eine Sitzung, die es nicht mehr gibt, sind keine Wahl mehr.
  assert.deepEqual(fenster.zielDerWahl(lokal("in-beta"), wahl("sitzung", { projekt: "weg", sitzung: "weg" })), { ebene: "sitzung", projekt: "beta", sitzung: "in-beta", profil: "privat" });
});

test("Das Fenster hält ein Profil für dieselben Sitzungen fest wie der Befehl: nur für laufende, nie für eine beendete", { skip }, (t) => {
  const { cli, hook } = makeHarness(t, { settings: { ...SETTINGS, harness: {}, projekte: {}, sitzungen: {} } });
  for (const id of ["beendet", "laeuft"]) {
    hook({ hook_event_name: "SessionStart", source: "startup", session_id: id });
    assert.equal(cli(["einstellung", "setzen", "--feld", "profil", "--wert", "privat", "--ebene", "sitzung", "--sitzung", id]).ok, true);
  }
  hook({ hook_event_name: "SessionEnd", session_id: "beendet" });
  const places = () => fenster.profilGiltFuer(cli(["fenster", "lokal", "--sitzung", "fenster"]).daten, "privat");
  assert.equal(places().length, 1, places().join(", "));
  assert.equal(cli(["profil", "loeschen", "privat"]).code, "PROFIL_GEWAEHLT");
  hook({ hook_event_name: "SessionEnd", session_id: "laeuft" });
  assert.deepEqual(places(), []);
  assert.equal(cli(["profil", "loeschen", "privat"]).ok, true);
});

test("Der mitgelieferte Wert des Model Routers ist im Fenster derselbe wie im Kern", { skip }, () => {
  const settings = withDefaults({});
  for (const weg of ["direkt", "einfach", "erweitert", "software", null]) assert.equal(fenster.routerMitgeliefert(weg), routerOn(settings, {}, weg), String(weg));
});
