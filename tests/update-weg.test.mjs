// Der ganze Weg von einer Fassung zur nächsten in einem Harness, in dem Mensch und Agent angemeldet sind und ein Projekt liegt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { logins } from "./accounts-helpers.mjs";
import { command, fakeGh, installer, pluginOf } from "./install-helpers.mjs";
import { makeRepo, read, write } from "./helpers.mjs";
import { claudeKnows, copyText, eingerichtet, installed, jetzt, manifest, release } from "./update-helpers.mjs";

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
