// Aktualisieren mit einem claude, das die neue Fassung nicht annimmt: ein Fehler mit Grund, bis es sie wirklich benutzt.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { installer, pluginOf } from "./install-helpers.mjs";
import { write } from "./helpers.mjs";
import { claudeKnows, claudeRefuses, copyText, eingerichtet, installed, jetzt, record, release, stand, state } from "./update-helpers.mjs";

test("Lehnt Claude die neue Fassung ab, ist das ein Fehler mit Grund, bis Claude sie wirklich benutzt", (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.2", "export const neu = 2;\n");
  claudeRefuses(box, { update: "Plugin-Stand gesperrt", uninstall: "Plugin-Stand gesperrt", install: "Plugin-Stand gesperrt" });
  const refused = jetzt(box);
  assert.equal(refused.ok, false, refused.satz);
  assert.equal(refused.code, "CLAUDE_NICHT_UEBERNOMMEN");
  assert.match(refused.satz, /Plugin-Stand gesperrt/u);
  assert.equal(installed(box), "1.0.0-alpha.2", "Die Dateien liegen schon");
  const after = stand(box);
  assert.match(after.satz, /Plugin-Stand gesperrt/u);
  assert.equal(/neueste Version/u.test(after.satz), false, after.satz);
  assert.equal(after.daten.geprueft, null);
  assert.match(jetzt(box).satz, /Plugin-Stand gesperrt/u, "Auch wenn nichts Neues mehr zu holen ist");

  claudeRefuses(box);
  const healed = jetzt(box);
  assert.equal(healed.ok, true, healed.satz);
  assert.equal(claudeKnows(box).installed[0].version, "1.0.0-alpha.2");
  assert.equal(copyText(box, "core/lib/neu.mjs"), "export const neu = 2;\n");
  assert.match(stand(box).satz, /neueste Version/u);
});

test("Auch der direkte Aufruf der Einrichtung meldet es als Fehler, wenn Claude ablehnt; klappt er danach, ist der alte Fehler weg", (t) => {
  const box = eingerichtet(t);
  const refusal = { update: "Plugin-Stand gesperrt", uninstall: "Plugin-Stand gesperrt", install: "Plugin-Stand gesperrt" };
  release(box, "1.0.0-alpha.2", "export const neu = 2;\n");
  claudeRefuses(box, refusal);
  const refused = installer(box, ["update"]);
  assert.deepEqual([refused.ok, refused.code], [false, "CLAUDE_NICHT_UEBERNOMMEN"], refused.satz);
  assert.match(refused.satz, /Die Dateien von Version 1\.0\.0-alpha\.2 liegen an ihrem Platz\..*Plugin-Stand gesperrt.*install --target/u);
  assert.deepEqual([installed(box), record(box).version], ["1.0.0-alpha.2", "1.0.0-alpha.2"], "Die Dateien liegen schon");
  assert.equal(jetzt(box).ok, false);
  assert.match(state(box).fehler, /Plugin-Stand gesperrt/u);
  write(path.join(box.harness, ".rootwork-harness", "install.json"), { ...record(box), claudeFehler: { firma: "Plugin-Stand gesperrt" } });

  // Der Befehl, den der Satz nennt, behebt es, sobald Claude wieder annimmt.
  claudeRefuses(box);
  const healed = installer(box, ["install"], { script: path.join(pluginOf(box.harness), "core", "update", "install.mjs") });
  assert.equal(healed.ok, true, healed.satz);
  assert.equal(claudeKnows(box).installed[0].version, "1.0.0-alpha.2");
  assert.equal(state(box).fehler ?? null, null);
  assert.equal(stand(box).daten.fehler, null);
  assert.equal(record(box).claudeFehler, undefined);

  // Beim Einrichten zählt jeder Ordner, in dem Claude den Harness schon kennt, auch einer, der diesmal nicht genannt ist.
  const second = path.join(box.base, "zweites-claude");
  assert.equal(installer(box, ["install", "--claude-ordner", second]).ok, true);
  release(box, "1.0.0-alpha.3", "export const neu = 3;\n");
  claudeRefuses(box, refusal, second);
  const again = installer(box, ["install"]);
  assert.equal(again.ok, false, again.satz);
  assert.ok(again.satz.includes(second) && again.satz.includes("Plugin-Stand gesperrt"), again.satz);
});
