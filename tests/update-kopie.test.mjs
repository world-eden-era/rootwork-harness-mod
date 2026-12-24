// Aktualisieren und die Kopie, die Claude selbst führt: Sie hat danach immer den Inhalt der Fassung im Harness.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { installer } from "./install-helpers.mjs";
import { read, write } from "./helpers.mjs";
import { claudeKnows, claudeRefuses, copyText, eingerichtet, jetzt, release } from "./update-helpers.mjs";

test("Scheitert nur das schlichte Erneuern, hilft das saubere Neu-Eintragen", (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.2", "export const neu = 2;\n");
  claudeRefuses(box, { update: "Plugin-Stand gesperrt" });
  const done = jetzt(box);
  assert.equal(done.ok, true, done.satz);
  assert.equal(copyText(box, "core/lib/neu.mjs"), "export const neu = 2;\n");
  assert.equal(claudeKnows(box).installed.length, 1);
  assert.equal(Object.values(read(path.join(box.harness, ".claude", "settings.local.json")).enabledPlugins)[0], true);
});

test("Eine geänderte Fassung mit gleicher Nummer kommt bei Claude an, aus der Quelle geholt und aus einem Ordner eingesetzt", (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.1", "export const neu = \"repariert\";\n");
  const done = jetzt(box);
  assert.equal(done.ok, true, done.satz);
  assert.equal(done.daten.aktualisiert, true);
  assert.equal(copyText(box, "core/lib/neu.mjs"), "export const neu = \"repariert\";\n");

  release(box, "1.0.0-alpha.1", "export const neu = \"noch einmal\";\n");
  const placed = installer(box, ["install"]);
  assert.equal(placed.ok, true, placed.satz);
  assert.equal(copyText(box, "core/lib/neu.mjs"), "export const neu = \"noch einmal\";\n");
  const calls = claudeKnows(box).calls.length;
  assert.equal(installer(box, ["install"]).daten.geaendert, false, "Ein zweiter Lauf ändert nichts");
  assert.equal(claudeKnows(box).calls.length, calls);
});

test("Führt Claude noch eine alte Kopie, obwohl die Dateien stimmen, zieht das nächste Aktualisieren sie nach", (t) => {
  const box = eingerichtet(t);
  write(path.join(claudeKnows(box).installed[0].installPath, "core", "lib", "neu.mjs"), "export const neu = \"alt\";\n");
  assert.equal(jetzt(box).ok, true);
  assert.equal(copyText(box, "core/lib/neu.mjs"), "export const neu = true;\n");
});
