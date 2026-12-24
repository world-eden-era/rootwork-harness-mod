// „einstellung zeigen“ und „einstellung setzen“ nennen den Wert, der wirklich gilt, und speichern nichts für etwas, das es nicht gibt. Gemessen über den echten Aufruf (cli.mjs).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readOwn, setField } from "../mod/core/lib/settings.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { makeHarness } from "./helpers.mjs";

function setup(t, settings = {}) {
  const h = makeHarness(t, { settings: { version: 2, ...settings } });
  const folder = (id) => { const dir = path.join(h.harness, "user-projects", id); fs.mkdirSync(path.join(dir, ".git"), { recursive: true }); return dir; };
  folder("beta");
  return { ...h, dir: folder("alpha"), show: (feld, options, ...more) => h.cli(["einstellung", "zeigen", "--feld", feld, ...more], options), put: (...args) => h.cli(["einstellung", "setzen", ...args]) };
}

test("zeigen rechnet in einer Sitzung mit ihrer eigenen Wahl und nennt, wo der Wert eingestellt ist", async (t) => {
  const h = setup(t, { harness: { arbeitsweg: "erweitert" }, projekte: { alpha: { arbeitsweg: "software" } } });
  assert.equal(h.show("arbeitsweg", { session: true }).satz, "arbeitsweg: erweitert (eingestellt für den ganzen Harness)");
  assert.equal(h.show("arbeitsweg", { session: true, cwd: h.dir }).satz, "arbeitsweg: software (eingestellt für das Projekt alpha)");
  h.cli(["sitzung", "art", "bestehend", "--projekt", "alpha"], { session: true });
  assert.equal(h.show("arbeitsweg", { session: true }).satz, "arbeitsweg: software (eingestellt für das Projekt alpha)", "das gewählte Projekt zählt auch im Ordner des Harness");
  await setField(h.harness, { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: "einfach" });
  const own = h.show("arbeitsweg", { session: true });
  assert.equal(own.satz, "arbeitsweg: einfach (eingestellt für diese Sitzung)");
  assert.deepEqual([own.daten.einstellungen[0].ebene, own.daten.einstellungen[0].id], ["sitzung", "s-1"]);
  assert.match(h.show("arbeitsweg", { session: true }, "--projekt", "beta").satz, /einfach \(eingestellt für diese Sitzung\)/u, "auch für ein anderes Projekt geht die eigene Wahl vor");
  assert.match(h.cli(["einstellung", "zeigen"], { session: true }).text, /^arbeitsweg: einfach \(eingestellt für diese Sitzung\)$/mu);
  assert.equal(h.show("live.taktSekunden", { session: true }).satz, "live.taktSekunden: 60 (eingestellt für den ganzen Harness)");
  assert.equal(h.show("arbeitsweg", { cwd: h.dir }).satz, "arbeitsweg: software (eingestellt für das Projekt alpha)", "ein Mensch im Terminal sieht das Projekt seines Ordners");
});

test("zeigen für eine andere Sitzung rechnet mit deren Projekt, nicht mit dem Ordner des Aufrufs", async (t) => {
  const h = setup(t, { projekte: { alpha: { arbeitsweg: "software" }, beta: { arbeitsweg: "einfach" } } });
  h.hook({ hook_event_name: "SessionStart", session_id: "s-2" }, { cwd: path.join(h.harness, "user-projects", "beta") });
  assert.match(h.show("arbeitsweg", { session: true, cwd: h.dir }, "--sitzung", "s-2").satz, /einfach \(eingestellt für das Projekt beta\)/u);
});

test("„von oben“ nennt den Wert, der dann gilt, mit seiner Ebene; bei einer Sitzung mit ihrem Projekt gerechnet", async (t) => {
  const h = setup(t, { harness: { arbeitsweg: "erweitert" }, projekte: { alpha: { arbeitsweg: "software" } }, sitzungen: { "s-1": { projekt: "alpha", arbeitsweg: "einfach" } } });
  await store.update(h.harness, "s-1", () => {});
  const back = h.put("--feld", "arbeitsweg", "--von-oben", "--ebene", "sitzung", "--sitzung", "s-1");
  assert.equal(back.satz, "Gespeichert für die Sitzung s-1: arbeitsweg kommt jetzt von oben. Es gilt software (eingestellt für das Projekt alpha).");
  assert.deepEqual([back.daten.wert, back.daten.ebene, back.daten.id], ["software", "projekt", "alpha"]);
  // Eine Sitzung im Projektordner hat kein gewähltes Projekt; ihr Ordner zählt trotzdem.
  h.hook({ hook_event_name: "SessionStart", session_id: "s-2" }, { cwd: h.dir });
  assert.match(h.put("--feld", "arbeitsweg", "--von-oben", "--ebene", "sitzung", "--sitzung", "s-2").satz, /Es gilt software \(eingestellt für das Projekt alpha\)/u);
  // Gilt danach ein Weg, der super-board braucht, richtet der Befehl es ein oder sagt, woran es liegt.
  assert.match(h.put("--feld", "arbeitsweg", "--von-oben", "--projekt", "alpha").satz, /^Gespeichert für das Projekt alpha: arbeitsweg kommt jetzt von oben\. Es gilt erweitert \(eingestellt für den ganzen Harness\)\. Dieser Weg braucht super-board, und es ist noch nicht eingerichtet: .*harness software einrichten --projekt alpha$/u);
  assert.equal(h.put("--feld", "arbeitsweg", "--wert", "einfach", "--projekt", "alpha").satz, "Gespeichert für das Projekt alpha: arbeitsweg ist jetzt einfach.");
});

test("Für ein Projekt oder eine Sitzung, die es nicht gibt, wird nichts gespeichert", (t) => {
  const h = setup(t);
  const before = JSON.stringify(readOwn(h.harness));
  const project = h.put("--feld", "agenten.bauer.aufwand", "--wert", "low", "--projekt", "gibtesnicht");
  assert.equal(project.ok, false);
  assert.match(project.satz, /Das Projekt „gibtesnicht“ gibt es nicht\. Es gibt: alpha, beta\./u);
  assert.equal(h.show("arbeitsweg", {}, "--projekt", "gibtesnicht").ok, false, "auch beim Zeigen ist ein vertippter Name ein Fehler");
  h.hook({ hook_event_name: "SessionStart", session_id: "s-2" }, { cwd: h.dir });
  const session = h.put("--feld", "agenten.bauer.aufwand", "--wert", "low", "--sitzung", "nie-gesehen");
  assert.equal(session.ok, false);
  assert.match(session.satz, /Die Sitzung „nie-gesehen“ gibt es nicht\. Es gibt: s-2 \(alpha\)\./u);
  assert.equal(JSON.stringify(readOwn(h.harness)), before);
  assert.equal(h.put("--feld", "agenten.bauer.aufwand", "--wert", "low", "--sitzung", "s-2").ok, true);
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "agenten.bauer.aufwand", "--wert", "low", "--ebene", "sitzung"], { session: "s-neu" }).ok, true, "die eigene Sitzung kennt sich selbst");
});

test("Ein Projektname in anderer Schreibweise meint das vorhandene Projekt", (t) => {
  const h = setup(t, { projekte: { alpha: {} } });
  assert.match(h.put("--feld", "agenten.bauer.aufwand", "--wert", "low", "--projekt", "Alpha").satz, /für das Projekt alpha/u);
  assert.deepEqual(Object.keys(readOwn(h.harness).projekte), ["alpha"]);
});

test("Für ein ausgetragenes oder nie eingetragenes Projekt wird nichts gespeichert, sonst wäre es damit wieder eingetragen, ohne seine Sperren", async (t) => {
  const h = setup(t, { projekte: { alpha: {} } });
  const beta = path.join(h.harness, "user-projects", "beta");
  for (const answer of [h.put("--feld", "agenten.tester.aufwand", "--wert", "high", "--projekt", "beta"), h.cli(["einstellung", "setzen", "--ebene", "projekt", "--feld", "agenten.tester.aufwand", "--wert", "high"], { cwd: beta })]) {
    assert.deepEqual([answer.ok, answer.code], [false, "NICHT_EINGETRAGEN"], answer.satz);
    assert.match(answer.satz, /harness projekt eintragen --projekt beta/u);
  }
  assert.deepEqual(Object.keys(readOwn(h.harness).projekte), ["alpha"]);
});
