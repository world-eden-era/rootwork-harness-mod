// Der Model Router: an bestimmt die Schwere der Karte das Modell des Bauers, aus gilt nur, was Sitzung, Projekt und Profil eingestellt haben. Ohne eigene Wahl gilt der mitgelieferte Wert des Weges.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { WAYS } from "../mod/core/lib/defaults.mjs";
import { routerOn, withDefaults } from "../mod/core/lib/settings.mjs";
import { handle } from "../mod/core/models/pre-tool.mjs";
import { ROUTER_SENTENCE, workRules } from "../mod/core/rules/text.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { makeHarness } from "./helpers.mjs";

const NO_HARNESS = path.resolve("harness");
/** Die Sitzung s-1 auf einem Weg; `profil`, `projekt` und `sitzung` stellen den Schalter auf der jeweiligen Ebene. */
function ctx(weg, { profil, projekt, sitzung, eigen = {}, harness = NO_HARNESS } = {}) {
  const switched = (wert) => (wert === undefined ? {} : { modelRouter: wert });
  const settings = withDefaults({ version: 3, harness: switched(profil), projekte: { alpha: switched(projekt) }, sitzungen: { "s-1": { arbeitsweg: weg, ...switched(sitzung), ...eigen } } });
  return { harness, settings, session: "s-1", project: "alpha" };
}
const bauer = (where, note) => {
  const { model, effort } = handle({ tool_name: "Agent", tool_input: { prompt: `Baue.\nAgententyp: Bauer${note}` } }, where).updatedInput;
  return `${model} ${effort}`;
};
const all = (where) => [" (leicht)", "", " (schwer)"].map((note) => bauer(where, note));
const AN = ["haiku xhigh", "sonnet xhigh", "opus xhigh"];
const AUS = ["sonnet xhigh", "sonnet xhigh", "sonnet xhigh"];

test("Auf allen vier Wegen: an wählt die Schwere das Modell, aus gilt das Modell des Bauers", () => {
  for (const weg of WAYS) {
    assert.deepEqual(all(ctx(weg, { sitzung: true })), AN, `${weg}, an`);
    assert.deepEqual(all(ctx(weg, { sitzung: false })), AUS, `${weg}, aus`);
  }
});

test("Ohne eigene Wahl gilt der Wert des Weges: an auf den Wegen von super-board, sonst aus", () => {
  assert.deepEqual(WAYS.map((weg) => [weg, routerOn(ctx(weg).settings, { sitzung: "s-1", projekt: "alpha" }, weg)]), [["direkt", false], ["einfach", false], ["erweitert", true], ["software", true]]);
  for (const weg of ["direkt", "einfach"]) assert.deepEqual(all(ctx(weg)), AUS, weg);
  for (const weg of ["erweitert", "software"]) assert.deepEqual(all(ctx(weg)), AN, weg);
});

test("Profil, Projekt, Sitzung: die genauere Ebene geht vor", () => {
  assert.deepEqual(all(ctx("einfach", { profil: true })), AN, "nur das Profil ist an");
  assert.deepEqual(all(ctx("einfach", { profil: true, projekt: false })), AUS, "das Projekt stellt ihn aus");
  assert.deepEqual(all(ctx("einfach", { profil: true, projekt: false, sitzung: true })), AN, "die Sitzung stellt ihn wieder an");
});

test("Aus: Modell und Aufwand der Sitzung gelten auch für eine schwere Karte", () => {
  const eigen = { agenten: { bauer: { modell: "claude-haiku", aufwand: "low" } } };
  assert.equal(bauer(ctx("erweitert", { sitzung: false, eigen }), " (schwer)"), "haiku low");
  assert.equal(bauer(ctx("erweitert", { sitzung: true, eigen }), " (schwer)"), "opus low", "an wählt der Router nur das Modell, der Aufwand bleibt der eingestellte");
});

test("Das Etikett an der Karte bestimmt den Weg und damit den mitgelieferten Wert", async (t) => {
  const h = makeHarness(t);
  const labelled = (label) => store.update(h.harness, "s-1", (record) => {
    record.karten = [{ nummer: 7, projekt: "alpha", repo: "o/alpha", agent: null }];
    record.stand = { nummer: 7, projekt: "alpha", karte: { labels: [label] } };
  });
  await labelled("weg:einfach");
  assert.deepEqual(all(ctx("erweitert", { harness: h.harness })), AUS);
  await labelled("weg:software");
  assert.deepEqual(all(ctx("einfach", { harness: h.harness })), AN);
});

test("Der Satz zum Einstufen steht nur dort, wo der Router an ist und kein super-board einstuft", () => {
  const says = (where) => workRules(where).includes(ROUTER_SENTENCE);
  for (const weg of ["direkt", "einfach"]) assert.deepEqual([says(ctx(weg, { sitzung: true })), says(ctx(weg, { sitzung: false })), says(ctx(weg))], [true, false, false], weg);
  // Auf den Wegen mit Board: Mit sichtbaren Sitzungen (mitgeliefert) stuft der Orchestrator ein, bei einem Lauf von super-board und ohne Bedienung nicht.
  for (const weg of ["erweitert", "software"]) {
    const run = { eigen: { subagenten: true } };
    assert.deepEqual([says(ctx(weg, { sitzung: true })), says(ctx(weg)), says(ctx(weg, { sitzung: false }))], [true, true, false], weg);
    assert.deepEqual([says(ctx(weg, { sitzung: true, ...run })), says(ctx(weg, run))], [false, false], weg);
    assert.equal(says({ ...ctx(weg), env: { CLAUDE_CODE_SESSION_ATTENDED: "0" } }), false, weg);
  }
  for (const weg of WAYS) assert.doesNotMatch(workRules(ctx(weg, { sitzung: true })), /\{router\}/u);
});

test("Befehl: ohne Wahl sagt der Harness, was mitgeliefert ist; umstellen kann nur ein Mensch", (t) => {
  const h = makeHarness(t);
  assert.match(h.cli(["einstellung", "zeigen", "--feld", "modelRouter"]).satz, /^modelRouter: nicht gewählt, also an auf dem erweiterten und dem Software-Weg und sonst aus/u);
  const refused = h.cli(["einstellung", "setzen", "--feld", "modelRouter", "--wert", "aus", "--ebene", "sitzung", "--sitzung", "s-1"], { session: true });
  assert.equal(refused.ok, false);
  assert.match(refused.satz, /stellt nur ein Mensch um/u);
  assert.match(h.cli(["einstellung", "setzen", "--feld", "modelRouter", "--wert", "aus"]).satz, /modelRouter ist jetzt aus\./u);
  assert.match(h.cli(["einstellung", "setzen", "--feld", "modelRouter", "--von-oben"]).satz, /modelRouter ist jetzt nicht gewählt/u);
});
