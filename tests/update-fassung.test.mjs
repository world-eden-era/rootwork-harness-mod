// Aktualisieren aus einem örtlichen Ersatz für das Repo auf GitHub: auf Knopfdruck, beim Start einer Sitzung, mit einer kaputten neuen Fassung und mit einem claude, das sie nicht annimmt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { readSettings } from "../mod/core/lib/settings.mjs";
import { compareVersions, gitEnvironment } from "../mod/core/update/latest.mjs";
import { logins } from "./accounts-helpers.mjs";
import { command, fakeGh, installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { makeRepo, read, write } from "./helpers.mjs";
import { claudeKnows, claudeRefuses, copyText, eingerichtet, installed, longAgo, manifest, record, release, sessionStart, state, stateFile, until } from "./update-helpers.mjs";

const stand = (box) => command(box, ["aktualisierung", "stand"]);
const jetzt = (box) => command(box, ["aktualisierung", "jetzt"]);
const automatisch = (box) => assert.equal(command(box, ["einstellung", "setzen", "--feld", "aktualisierung", "--wert", "automatisch"]).ok, true);
/** Die Quelle ist weg, als wäre GitHub nicht zu erreichen; der Aufruf bringt sie zurück. */
function ohneQuelle(box) {
  fs.renameSync(box.source, `${box.source}-weg`);
  return () => fs.renameSync(`${box.source}-weg`, box.source);
}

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

test("Der ganze Weg von einer Fassung zur nächsten, aus einem Ordner und aus der Quelle: Dateien, Claude, Sicherung, Einstellungen", (t) => {
  // Mit Mensch und Agent angemeldet: Sonst nennt die Selbstprüfung zu Recht die fehlende Anmeldung.
  const box = eingerichtet(t, { vorher: (b) => {
    makeRepo(path.join(b.harness, "user-projects", "alpha"));
    logins(b.harness, "person", { gh: "probe-konto" });
    logins(b.harness, "agent", { gh: "agent-konto" });
    write(b.env.ROOTWORK_GH, fakeGh({ "probe-konto": { id: 11, name: "Erika Muster" }, "agent-konto": { id: 77, name: "Der Agent" } }));
  } });
  assert.equal(command(box, ["einstellung", "setzen", "--feld", "arbeitsweg", "--wert", "software"]).ok, true);
  const settings = () => fs.readFileSync(path.join(box.harness, ".rootwork-harness", "settings.json"), "utf8");
  const before = settings();
  const check = (version, previous, content) => {
    assert.equal(installed(box), version);
    assert.equal(fs.readFileSync(path.join(pluginOf(box.harness), "core", "lib", "neu.mjs"), "utf8"), content);
    assert.equal(read(manifest(path.join(box.harness, ".rootwork-harness", "plugin-vorher"))).version, previous, "Die alte Fassung liegt als Sicherung daneben");
    assert.deepEqual(claudeKnows(box).installed.map((row) => row.version), [version], "Claude führt genau diese Fassung");
    assert.equal(copyText(box, "core/lib/neu.mjs"), content);
    assert.equal(settings(), before, "Die Einstellungen sind unverändert");
    assert.match(fs.readFileSync(path.join(box.harness, "user-projects", "alpha", ".git", "hooks", "pre-push"), "utf8"), /# rootwork-harness pre-push/u);
    assert.equal(read(path.join(box.harness, ".rootwork-harness", "install.json")).version, version);
    const checked = installer(box, ["doctor"]);
    assert.equal(checked.ok, true, checked.satz);
  };

  release(box, "1.0.0-alpha.2", "export const neu = 2;\n");
  const fromFolder = installer(box, ["install"]);
  assert.equal(fromFolder.ok, true, fromFolder.satz);
  check("1.0.0-alpha.2", "1.0.0-alpha.1", "export const neu = 2;\n");

  release(box, "1.0.0-alpha.3", "export const neu = 3;\n");
  const fromSource = jetzt(box);
  assert.equal(fromSource.ok, true, fromSource.satz);
  assert.match(fromSource.satz, /1\.0\.0-alpha\.3 \(vorher 1\.0\.0-alpha\.2\)/u);
  check("1.0.0-alpha.3", "1.0.0-alpha.2", "export const neu = 3;\n");
});
