// Aktualisieren aus einem örtlichen Ersatz für das Repo auf GitHub: auf Knopfdruck, mit einer kaputten neuen Fassung, und wann „neueste Version“ stimmt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { readSettings } from "../mod/core/lib/settings.mjs";
import { compareVersions, gitEnvironment } from "../mod/core/update/latest.mjs";
import { installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { read, write } from "./helpers.mjs";
import { eingerichtet, installed, jetzt, manifest, ohneQuelle, release, stand } from "./update-helpers.mjs";

test("Versionen werden nach ihrer Vorabkennung geordnet", () => {
  assert.equal(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.1"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0-rc.3"), 1);
  assert.equal(compareVersions("1.0.0-beta.1", "1.0.0-rc.1"), -1);
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
  assert.equal(compareVersions("neu", "1.0.0"), null);
});

test("Für git gilt nur die Anmeldung des Harness: ein fremdes Token aus der Umgebung kommt nicht mit", async (t) => {
  const box = sandbox(t);
  write(path.join(box.harness, ".accounts", "person", "gh", "hosts.yml"), "github.com:\n    user: ersatz\n    oauth_token: ersatz-ohne-wert\n");
  const env = { ...box.env, GH_TOKEN: "fremdes-token", GITHUB_TOKEN: "fremdes-token" };
  const made = await gitEnvironment({ harness: box.harness, env, settings: readSettings(box.harness), session: null, project: null }, box.source);
  assert.deepEqual([made.env.GH_TOKEN, made.env.GITHUB_TOKEN], [undefined, undefined]);
  assert.ok(made.env.GH_CONFIG_DIR.startsWith(box.harness), made.env.GH_CONFIG_DIR);
  // Auch wenn sich die Konten nicht lesen lassen, gilt das fremde Token nicht still.
  write(path.join(box.harness, ".accounts", "accounts.json"), "{ kaputt");
  const broken = await gitEnvironment({ harness: box.harness, env, settings: readSettings(box.harness), session: null, project: null }, box.source);
  assert.deepEqual([broken.env.GH_TOKEN, broken.env.GITHUB_TOKEN], [undefined, undefined]);
});

test("Auf Knopfdruck: neue Fassung holen, die vorige behalten; eine kaputte bleibt draußen", (t) => {
  const box = eingerichtet(t);
  assert.equal(jetzt(box).daten.aktualisiert, false);

  release(box, "1.0.0-alpha.2");
  const done = jetzt(box);
  assert.equal(done.ok, true, done.satz);
  assert.equal(done.daten.aktualisiert, true);
  assert.equal(installed(box), "1.0.0-alpha.2");
  assert.ok(fs.existsSync(path.join(pluginOf(box.harness), "core", "lib", "neu.mjs")));
  assert.equal(read(manifest(path.join(box.harness, ".rootwork-harness", "plugin-vorher"))).version, "1.0.0-alpha.1");
  assert.equal(read(path.join(box.harness, ".rootwork-harness", "install.json")).version, "1.0.0-alpha.2");
  const after = stand(box).daten;
  assert.deepEqual([after.installiert, after.neuer, after.fehler], ["1.0.0-alpha.2", false, null]);
  assert.ok(after.aktualisiert);
  assert.deepEqual(fs.readdirSync(path.join(box.harness, "runtime", "harness")).filter((name) => name.startsWith("update-")), [], "Der Nebenordner ist weg");

  release(box, "1.0.0-alpha.3", "das ist kein JavaScript {\n");
  const broken = jetzt(box);
  assert.equal(broken.ok, false);
  assert.equal(broken.code, "FASSUNG_KAPUTT");
  assert.equal(installed(box), "1.0.0-alpha.2");
  assert.match(stand(box).satz, /neu\.mjs/u);
});

test("„Du hast die neueste Version“ steht nur da, wenn erfolgreich nachgesehen wurde, mit dem Zeitpunkt", (t) => {
  const box = eingerichtet(t);
  const before = stand(box);
  assert.match(before.satz, /noch nicht nachgesehen/iu);
  assert.equal(/neueste Version/u.test(before.satz), false, before.satz);
  assert.equal(before.daten.geprueft, null);

  assert.match(jetzt(box).satz, /neueste Version/u);
  const after = stand(box);
  assert.match(after.satz, /neueste Version \(nachgesehen am \d/u);
  assert.equal(new Date(after.daten.geprueft).toISOString(), after.daten.geprueft);

  const zurueck = ohneQuelle(box);
  assert.equal(jetzt(box).ok, false);
  const failed = stand(box);
  assert.equal(/neueste Version/u.test(failed.satz), false, failed.satz);
  assert.match(failed.satz, /nicht holen: Git meldet .*quelle/u, "der Grund, nicht der letzte Rat von Git");
  assert.equal(failed.daten.geprueft, null);
  zurueck();

  // Eine Fassung, die auf anderem Weg dazukam, hat noch niemand mit der Quelle verglichen.
  assert.equal(jetzt(box).ok, true);
  release(box, "1.0.0-alpha.2");
  assert.equal(installer(box, ["install"]).ok, true);
  assert.match(stand(box).satz, /1\.0\.0-alpha\.2.*noch nicht nachgesehen/iu);
  assert.equal(stand(box).daten.geprueft, null);
});

test("Eine Versionsnummer, die sich nicht einordnen lässt, gilt nie als „neueste“; eine ältere Quelle wird so genannt", (t) => {
  const box = eingerichtet(t, { version: "1.0.0-alpha.3" });
  release(box, "1.1.0-dev.1");
  const strange = jetzt(box);
  assert.equal(strange.ok, false, strange.satz);
  assert.match(strange.satz, /1\.1\.0-dev\.1/u);
  assert.equal(/neueste Version/u.test(stand(box).satz), false);
  assert.equal(installed(box), "1.0.0-alpha.3");

  release(box, "1.0.0-alpha.2");
  const older = jetzt(box);
  assert.equal(older.ok, true, older.satz);
  assert.match(older.satz, /1\.0\.0-alpha\.3.*neuer als.*1\.0\.0-alpha\.2/u);
  assert.equal(installed(box), "1.0.0-alpha.3");
});
