// Die Einstellungen für alle Profile, wie das Fenster sie bekommt (felder.mjs): jedes Feld der Liste, mit dem echten Speicherweg gesetzt und zurückgesetzt.
import assert from "node:assert/strict";
import { test } from "node:test";

import { HARNESS_FIELDS, defaults } from "../mod/core/lib/defaults.mjs";
import { harnessFelder } from "../mod/core/lib/felder.mjs";
import { readOwn, readSettings, setField } from "../mod/core/lib/settings.mjs";
import { makeHarness } from "./helpers.mjs";

const ARTEN = ["jaNein", "werte", "zahl", "text", "texte", "liste", "farbe", "zuordnung", "daten"];
const felder = (harness) => harnessFelder(readSettings(harness), readOwn(harness));
const feld = (harness, name) => felder(harness).find((eintrag) => eintrag.feld === name);

test("die Liste für das Fenster nennt jedes Feld aus HARNESS_FIELDS außer regeln.konzept, mit Art, Erklärsatz und mitgeliefertem Wert", () => {
  const liste = harnessFelder(defaults());
  assert.deepEqual(liste.map((eintrag) => eintrag.feld), Object.keys(HARNESS_FIELDS).filter((name) => name !== "regeln.konzept"));
  for (const eintrag of liste) {
    assert.ok(ARTEN.includes(eintrag.art), `${eintrag.feld}: ${eintrag.art}`);
    assert.ok(eintrag.text.length > 0, eintrag.feld);
    assert.equal(typeof eintrag.wert, "string", eintrag.feld);
    assert.equal(eintrag.wert, eintrag.mitgeliefert, eintrag.feld);
    assert.equal(eintrag.eingestellt, false, eintrag.feld);
  }
});

test("jedes Feld nimmt seinen Wert in der Schreibweise des Fensters an und lässt sich zurücksetzen", async (t) => {
  const { harness } = makeHarness(t);
  for (const { feld: name, mitgeliefert } of harnessFelder(defaults())) {
    await setField(harness, { ebene: "profil", feld: name, wert: mitgeliefert });
    assert.equal(feld(harness, name).eingestellt, true, name);
    assert.equal(feld(harness, name).wert, mitgeliefert, name);
    await setField(harness, { ebene: "profil", feld: name, wert: null });
    assert.equal(feld(harness, name).eingestellt, false, name);
  }
});

test("„fenster lokal“ liefert die Felder mit dem, was in der Datei steht; ein falscher Wert nennt den Satz der Prüfung und ändert nichts", (t) => {
  const { cli } = makeHarness(t);
  const lies = () => cli(["fenster", "lokal"]).daten.felder.find((eintrag) => eintrag.feld === "hinweise.namen");
  const anfang = lies();
  assert.equal(anfang.eingestellt, false);
  assert.equal(cli(["einstellung", "setzen", "--feld", "hinweise.namen", "--wert", "7", "--ebene", "profil"]).ok, true);
  assert.deepEqual(lies(), { ...anfang, wert: "7", eingestellt: true });
  const falsch = cli(["einstellung", "setzen", "--feld", "hinweise.namen", "--wert", "99", "--ebene", "profil"]);
  assert.equal(falsch.ok, false);
  assert.equal(falsch.satz, "„99“ geht bei „hinweise.namen“ nicht. Möglich ist eine ganze Zahl von 1 bis 20.");
  assert.equal(lies().wert, "7");
  assert.equal(cli(["einstellung", "setzen", "--feld", "hinweise.namen", "--von-oben", "--ebene", "profil"]).ok, true);
  assert.deepEqual(lies(), anfang);
});
