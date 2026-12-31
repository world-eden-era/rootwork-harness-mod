// Die vier Wege öffnen den mitgelieferten Installer. Hier steht statt seiner ein Skript, das seine Angaben aufschreibt: Der echte Installer startet in keinem Test.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { write } from "./helpers.mjs";
import { command } from "./install-helpers.mjs";
import { automatisch, eingerichtet, installed, release, sessionStart, state, until } from "./update-helpers.mjs";

/** Setzt den Ersatz für den Installer ein; gibt zurück, wie oft und womit er aufgerufen wurde. */
function ersatz(box) {
  const log = path.join(box.home, "installer.log");
  box.env.ROOTWORK_INSTALLER = write(path.join(box.home, "installer.mjs"), `import fs from "node:fs";\nfs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`);
  return () => { try { return fs.readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)); } catch { return []; } };
}
const oeffnen = (box, ...words) => command(box, ["aktualisierung", "installer", ...words]);

test("Jeder der vier Wege öffnet den Installer mit dem Harness und dem Weg; ohne Weg sagt der Befehl, welche es gibt", async (t) => {
  const box = eingerichtet(t);
  const rufe = ersatz(box);
  const wege = ["aktualisieren", "reparieren", "neu", "deinstallieren"];
  for (const weg of wege) {
    assert.equal(oeffnen(box, weg).ok, true);
    await until(box, () => rufe().length === wege.indexOf(weg) + 1);
  }
  assert.deepEqual(rufe(), wege.map((weg) => ["--harness", box.harness, "--weg", weg]));
  assert.match(oeffnen(box).satz, /aktualisieren, reparieren, neu, deinstallieren/u);
});

test("Liegt kein Installer bei, aktualisiert der Harness selbst, und die anderen Wege sagen, dass er fehlt", (t) => {
  const box = eingerichtet(t);
  release(box, "1.0.0-alpha.2");
  assert.match(oeffnen(box, "reparieren").satz, /fehlt/u);
  assert.equal(oeffnen(box, "aktualisieren").ok, true);
  assert.equal(installed(box), "1.0.0-alpha.2");
});

test("Mit automatischem Update geht beim Start einer Sitzung der Installer auf, und nichts wird still eingesetzt; ohne Menschen davor bleibt es beim Einsetzen", async (t) => {
  const box = eingerichtet(t);
  const rufe = ersatz(box);
  release(box, "1.0.0-alpha.2");
  automatisch(box);
  sessionStart(box);
  await until(box, () => rufe().length === 1);
  assert.deepEqual(rufe(), [["--harness", box.harness, "--weg", "aktualisieren"]]);
  assert.equal(installed(box), "1.0.0-alpha.1");
  assert.equal(state(box).neuer, true);
  sessionStart(box);
  assert.equal(rufe().length, 1, "Höchstens einmal am Tag");

  write(path.join(box.harness, "runtime", "harness", "update.json"), { ...state(box), versucht: new Date(Date.now() - 2 * 86400000).toISOString() });
  sessionStart(box, { env: { CLAUDE_CODE_SESSION_ATTENDED: "0" } });
  await until(box, () => installed(box) === "1.0.0-alpha.2");
  assert.equal(rufe().length, 1);
});
