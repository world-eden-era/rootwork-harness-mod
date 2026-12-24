// Aktualisieren beim Start einer Sitzung: der Hinweis, das Einsetzen im Hintergrund, und was der nächste Start sagt, wenn es nicht geklappt hat.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { write } from "./helpers.mjs";
import { automatisch, claudeRefuses, eingerichtet, installed, longAgo, ohneQuelle, release, sessionStart, state, stateFile, until } from "./update-helpers.mjs";

test("Beim Start einer Sitzung: ohne „automatisch“ nur ein Hinweis, mit „automatisch“ wird eingesetzt", async (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.2");
  sessionStart(box);
  await until(box, () => state(box).geprueft);
  assert.equal(state(box).neuer, true);
  assert.equal(installed(box), "1.0.0-alpha.1");
  assert.match(sessionStart(box), /neuere Fassung \(1\.0\.0-alpha\.2/u);
  assert.equal(state(box).versucht, state(box).geprueft, "Höchstens einmal am Tag");

  automatisch(box);
  longAgo(box);
  sessionStart(box);
  await until(box, () => installed(box) === "1.0.0-alpha.2" && state(box).aktualisiert);
});

test("Scheitert die automatische Aktualisierung, sagt es jeder Start mit dem Grund, bis sie klappt", async (t) => {
  const box = eingerichtet(t);
  automatisch(box);
  release(box, "1.0.0-alpha.2");
  const zurueck = ohneQuelle(box);
  sessionStart(box);
  await until(box, () => state(box).fehler);
  const text = sessionStart(box);
  assert.match(text, /automatische Aktualisierung/u);
  assert.match(text, /nicht holen/u);
  assert.match(text, /harness aktualisierung jetzt/u);
  assert.match(sessionStart(box), /automatische Aktualisierung/u, "Auch der übernächste Start");
  assert.equal(installed(box), "1.0.0-alpha.1");

  // Nach einem Fehlschlag wird schon nach einer Stunde wieder nachgesehen, nicht erst nach einem Tag.
  zurueck();
  write(stateFile(box), { ...state(box), versucht: new Date(Date.now() - 61 * 60000).toISOString() });
  sessionStart(box);
  await until(box, () => installed(box) === "1.0.0-alpha.2" && state(box).aktualisiert);
  assert.equal(/automatische Aktualisierung/u.test(sessionStart(box)), false);
});

test("Auch ein Fehlschlag vor dem Holen, ein abgebrochener Versuch und ein ablehnendes Claude werden beim Start gesagt", async (t) => {
  const box = eingerichtet(t);
  automatisch(box);
  // Vor dem Holen: Der Nebenordner für die neue Fassung lässt sich nicht anlegen, weil die Sperre selbst nicht geht.
  const locks = path.join(box.harness, "runtime", "harness", "locks");
  fs.rmSync(locks, { recursive: true, force: true });
  write(locks, "keine Sperren möglich");
  sessionStart(box);
  await until(box, () => state(box).fehler);
  assert.match(sessionStart(box), /automatische Aktualisierung/u);
  fs.rmSync(locks);

  // Abgebrochen: Der Hintergrundprozess hat angefangen und nie ein Ergebnis geschrieben.
  write(stateFile(box), { versucht: new Date(Date.now() - 30 * 60000).toISOString(), begonnen: true });
  assert.match(sessionStart(box), /automatische Aktualisierung.*nicht zu Ende/u);
  await until(box, () => state(box).geprueft);

  release(box, "1.0.0-alpha.2");
  claudeRefuses(box, { update: "Plugin-Stand gesperrt", uninstall: "Plugin-Stand gesperrt" });
  longAgo(box);
  sessionStart(box);
  await until(box, () => state(box).fehler);
  assert.match(sessionStart(box), /Plugin-Stand gesperrt/u);
});
