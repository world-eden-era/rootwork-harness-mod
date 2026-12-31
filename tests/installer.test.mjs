// Der Installer (Fenster für Windows) aus tools/installer: Er liegt im Harness, startet ohne Kopplungscode und kann Installieren, Aktualisieren, Reparieren und Deinstallieren.
// Geprüft wird die gebaute Datei mod/installer/Rootwork-Installer.exe im Prüfmodus (--auto), nur in Wegwerf-Ordnern mit Wegwerf-Profil. gh und claude sind nachgebaut, node und git echt,
// die Einrichtung ist die echte install.mjs aus einer Kopie des Repos. Kein Netz, kein echtes Konto, nichts im Benutzerprofil.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkInstaller, findCsc, installerPaths } from "../scripts/build-installer.mjs";
import { fingerprint } from "../mod/core/update/place.mjs";
import { pluginOf, sandbox } from "./install-helpers.mjs";
import { repo, write } from "./helpers.mjs";

const csc = findCsc();
const nur = { skip: csc ? false : "nur mit dem C#-Compiler von Windows", timeout: 600_000 };

// Ein Programm, das sich nach seinem Dateinamen als gh oder claude verhält.
const ERSATZ = `
using System; using System.IO;
class Ersatz {
  static void Kopiere(string von, string nach) {
    Directory.CreateDirectory(nach);
    foreach (string d in Directory.GetFiles(von)) File.Copy(d, Path.Combine(nach, Path.GetFileName(d)), true);
    foreach (string o in Directory.GetDirectories(von)) Kopiere(o, Path.Combine(nach, Path.GetFileName(o)));
  }
  static int Main(string[] a) {
    string name = Path.GetFileNameWithoutExtension(System.Reflection.Assembly.GetExecutingAssembly().Location).ToLowerInvariant();
    if (name == "claude") { if (a.Length > 0 && a[0] == "--version") { Console.WriteLine("999.0.0 (Claude Code)"); return 0; } return 1; }
    if (a.Length > 0 && a[0] == "--version") { Console.WriteLine("gh version 999.0.0 (2026-01-01)"); return 0; }
    if (a.Length > 1 && a[0] == "repo" && a[1] == "clone") { Kopiere(Environment.GetEnvironmentVariable("RW_TEST_QUELLE"), a[3]); return 0; }
    if (a.Length > 1 && a[0] == "repo" && a[1] == "view") { Console.WriteLine("{\\"name\\":\\"rootwork-harness-mod\\"}"); return 0; }
    if (a.Length > 1 && a[0] == "api" && a[1] == "user") { Console.WriteLine("{\\"login\\":\\"erfunden\\",\\"id\\":1,\\"name\\":\\"Erfunden\\"}"); return 0; }
    if (a.Length > 1 && a[0] == "auth" && a[1] == "token") { Console.WriteLine("gho_erfunden"); return 0; }
    return 0;
  }
}
`;

/** Wegwerf-Ort: Harness und Quelle im Temp-Ordner des Wegwerf-Profils (nur dort entfernt der Prüfmodus etwas), Ersatzprogramme vorn im Suchpfad. */
function ort(t) {
  const box = sandbox(t);
  const bin = path.join(box.base, "bin");
  const quelltext = write(path.join(bin, "ersatz.cs"), ERSATZ);
  const gebaut = spawnSync(csc, ["-nologo", "-target:exe", `-out:${path.join(bin, "gh.exe")}`, quelltext], { encoding: "utf8" });
  assert.equal(gebaut.status, 0, gebaut.stdout + gebaut.stderr);
  fs.copyFileSync(path.join(bin, "gh.exe"), path.join(bin, "claude.exe"));
  const git = spawnSync("where", ["git"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0];
  const suchpfad = [bin, path.dirname(process.execPath), path.dirname(git), path.join(process.env.SystemRoot, "System32"), process.env.SystemRoot].join(path.delimiter);
  const env = Object.fromEntries(Object.entries(box.env).filter(([name]) => name.toUpperCase() !== "PATH"));
  // Ohne erreichbare Adresse: Die Frage nach der neuesten Fassung von Claude Code bleibt auf diesem Rechner.
  const quellen = write(path.join(box.base, "quellen.json"), JSON.stringify({ claudeBasis: "http://127.0.0.1:9/" }));
  Object.assign(env, { PATH: suchpfad, RW_TEST_QUELLE: box.source, RW_INSTALLER_QUELLEN: quellen, RW_INSTALLER_REGISTRY: `Software\\RootworkInstallerProbe\\umbau-${process.pid}` });
  const harness = path.join(env.TEMP, "harness");
  write(path.join(harness, ".accounts", "person", "gh", "hosts.yml"), "github.com:\n    oauth_token: gho_erfunden\n    user: erfunden\n");
  const datei = path.join(box.base, "laden", "Rootwork-Installer.exe");
  fs.mkdirSync(path.dirname(datei));
  fs.copyFileSync(installerPaths(repo).exe, datei);
  const lauf = (exe, args, zusatz = {}) => {
    const ran = spawnSync(exe, args, { env: { ...env, ...zusatz }, encoding: "utf8", timeout: 300_000, windowsHide: true });
    return { status: ran.status, text: `${ran.stdout}${ran.stderr}` };
  };
  return { ...box, env, harness, datei, lauf, drin: path.join(pluginOf(harness), "installer", "Rootwork-Installer.exe") };
}

const lies = (file) => fs.readFileSync(file, "utf8");
const warte = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Ein Lauf aus dem Harness heraus: Die Datei dort startet eine Kopie im Temp-Ordner und endet sofort. Fertig ist der Lauf, wenn sich die Kopie löschen lässt. */
function ausDemHarness(s, zusatz) {
  const ran = s.lauf(s.drin, ["--auto"], zusatz);
  assert.equal(ran.status, 0, ran.text);
  const bis = Date.now() + 300_000;
  for (const name of fs.readdirSync(s.env.TEMP).filter((entry) => entry.startsWith("rootwork-installer-lauf-"))) {
    for (;;) {
      try { fs.rmSync(path.join(s.env.TEMP, name), { recursive: true, force: true }); break; }
      catch (error) { if (Date.now() > bis) throw error; warte(500); }
    }
  }
  const protokolle = path.join(s.harness, "runtime", "installer");
  if (!fs.existsSync(protokolle)) return ran.text;
  return ran.text + fs.readdirSync(protokolle).filter((name) => name.endsWith(".log")).sort().map((name) => lies(path.join(protokolle, name))).join("");
}
const version = (harness) => JSON.parse(lies(path.join(pluginOf(harness), ".claude-plugin", "plugin.json"))).version;

test("Die gebaute Datei passt zu den Quellen und trägt die Fassung des Harness", () => {
  assert.deepEqual(checkInstaller(repo), []);
});

test("Ohne Angaben und ohne Kopplungscode: Installieren, dann aus dem Harness heraus Aktualisieren, Reparieren und Deinstallieren", nur, (t) => {
  const s = ort(t);
  const leer = s.lauf(s.datei, ["--selbsttest", "--harness", s.harness]);
  assert.equal(leer.status, 0, leer.text);
  assert.match(leer.text, /Vorwahl installieren, Harness gefunden nein, Reparieren nicht möglich, Deinstallieren nicht möglich/u);

  // Installieren
  const neu = s.lauf(s.datei, ["--auto", "--harness", s.harness]);
  // Ohne Claude-Anmeldung endet der Lauf mit „nicht alles ist installiert“; der Harness steht trotzdem.
  assert.match(neu.text, /\[harness-installieren\] Fertig/u);
  assert.doesNotMatch(neu.text, /koppel/iu);
  assert.ok(fs.existsSync(path.join(s.harness, ".rootwork-harness", "install.json")), neu.text);
  assert.ok(fs.existsSync(s.drin), "der Installer liegt im Harness");
  const drinnen = s.lauf(s.drin, ["--selbsttest"]);
  assert.match(drinnen.text, /Vorwahl aktualisieren, Harness gefunden ja .*Reparieren möglich, Deinstallieren möglich/u);
  assert.ok(drinnen.text.includes(`Ohne Rootwork: Ordner ${s.harness}`), drinnen.text);

  // Was dem Menschen gehört
  const eigenes = write(path.join(s.harness, "user-projects", "alpha", "notiz.txt"), "bleibt");
  const einstellungen = path.join(s.harness, ".rootwork-harness", "settings.json");
  const vorher = { einstellungen: lies(einstellungen), anmeldung: lies(path.join(s.harness, ".accounts", "person", "gh", "hosts.yml")) };
  const unberuehrt = () => {
    assert.equal(lies(eigenes), "bleibt");
    assert.equal(lies(path.join(s.harness, ".accounts", "person", "gh", "hosts.yml")), vorher.anmeldung);
  };

  // Aktualisieren: aus dem Harness heraus, der dabei getauscht wird
  const manifest = path.join(s.source, "mod", ".claude-plugin", "plugin.json");
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(lies(manifest)), version: "999.0.0" }));
  const auf = ausDemHarness(s);
  assert.equal(version(s.harness), "999.0.0", auf);
  assert.equal(lies(einstellungen), vorher.einstellungen);
  unberuehrt();

  // Reparieren: geänderte, fehlende und überzählige Dateien, dazu eine unlesbare Liste der Einrichtung
  const plugin = pluginOf(s.harness);
  fs.appendFileSync(path.join(plugin, "core", "cli.mjs"), "\nkaputt(\n");
  fs.rmSync(path.join(plugin, "core", "hook.mjs"));
  write(path.join(plugin, "core", "fremd.mjs"), "x");
  fs.writeFileSync(path.join(s.harness, ".rootwork-harness", "install.json"), "{");
  const heil = ausDemHarness(s, { RW_INSTALLER_WEG: "reparieren" });
  assert.match(heil, /repariert/u);
  assert.equal(fingerprint(plugin), fingerprint(path.join(s.source, "mod")), heil);
  assert.ok(JSON.parse(lies(path.join(s.harness, ".rootwork-harness", "install.json"))), heil);
  assert.equal(fs.readdirSync(path.join(s.harness, "runtime", "installer", "vor-reparatur")).length, 1, "die unlesbare Datei ist nur zur Seite gelegt");
  assert.equal(lies(einstellungen), vorher.einstellungen);
  unberuehrt();

  // Deinstallieren: Projekte und Anmeldungen bleiben
  const weg = ausDemHarness(s, { RW_INSTALLER_WEG: "deinstallieren", RW_INSTALLER_DEINSTALLIEREN: "ja" });
  assert.ok(!fs.existsSync(path.join(s.harness, ".rootwork-harness", "plugin")), weg);
  unberuehrt();
});
