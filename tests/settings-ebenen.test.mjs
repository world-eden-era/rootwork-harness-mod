// Die oberste Ebene der Einstellungen ist das Zugangs-Profil (Owner 30.12.2026: „Es sind drei Ebenen: Profil → Projekt → Sitzung“). Was oben eingestellt ist, gilt für alles darunter, bis es weiter
// unten anders eingestellt ist; ein anderes Profil bleibt davon unberührt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { defaults, LEVEL_FIELDS, TYPES } from "../mod/core/lib/defaults.mjs";
import { effective, effectiveAgent, FOLGT_AUTO, readOwn, readSettings, setField, settingsFile, updateOwn } from "../mod/core/lib/settings.mjs";
import { makeHarness, read, tempDir, write } from "./helpers.mjs";

const PROFILE = [{ id: "privat", name: "Privat", dienste: {} }, { id: "firma", name: "Firma", dienste: {} }];
const FIELDS = Object.keys(LEVEL_FIELDS).flatMap((name) => (name.includes("<typ>") ? TYPES.map((type) => name.replace("<typ>", type)) : [name])).concat("agenten.bauer.leicht", "agenten.bauer.schwer");
const get = (object, dotted) => dotted.split(".").reduce((at, key) => at?.[key], object);
const all = (settings, target) => Object.fromEntries([...new Set(FIELDS)].map((field) => [field, effective(settings, target, field).wert]));

test("Ein Wert im Profil gilt für alle Projekte und Sitzungen dieses Profils, bis er dort anders gesetzt ist; ein anderes Profil bleibt unberührt", async (t) => {
  const harness = tempDir(t);
  write(settingsFile(harness), { version: 3, harness: { profil: "privat" }, profile: PROFILE, projekte: { app: {}, web: { profil: "firma" }, shop: { profil: "firma" } }, sitzungen: { s1: { projekt: "web" }, s2: { projekt: "app" }, s3: { projekt: "app", profil: "firma" } } });
  const before = readSettings(harness);
  let settings = await setField(harness, { ebene: "profil", id: "firma", feld: "arbeitsweg", wert: "software" });
  settings = await setField(harness, { ebene: "profil", id: "firma", feld: "agenten.bauer.aufwand", wert: "low" });
  const way = (target) => effective(settings, target, "arbeitsweg").wert;
  for (const target of [{ projekt: "web" }, { projekt: "shop" }, { sitzung: "s1" }, { sitzung: "s3" }, { profil: "firma" }]) {
    assert.equal(way(target), "software", JSON.stringify(target));
    assert.equal(effectiveAgent(settings, target, "bauer").aufwand, "low", JSON.stringify(target));
  }
  for (const target of [{}, { projekt: "app" }, { sitzung: "s2" }, { profil: "privat" }]) assert.deepEqual(all(settings, target), all(before, target), JSON.stringify(target));
  assert.deepEqual(effective(settings, { sitzung: "s1" }, "arbeitsweg"), { wert: "software", ebene: "profil", id: "firma", name: "Firma" });
  // Weiter unten anders eingestellt: Dort gilt das, überall sonst weiter das Profil.
  await setField(harness, { ebene: "projekt", id: "web", feld: "arbeitsweg", wert: "einfach" });
  settings = await setField(harness, { ebene: "sitzung", id: "s3", feld: "arbeitsweg", wert: "direkt" });
  assert.deepEqual([way({ projekt: "web" }), way({ sitzung: "s1" }), way({ sitzung: "s3" }), way({ projekt: "shop" })], ["einfach", "einfach", "direkt", "software"]);
  // Was für alle Profile gilt, steht an keinem Profil.
  settings = await setField(harness, { ebene: "profil", id: "firma", feld: "untergrenzeGb", wert: "6" });
  assert.equal(settings.untergrenzeGb, 6);
  assert.equal(readOwn(harness).profile[1].werte.untergrenzeGb, undefined);
  await assert.rejects(setField(harness, { ebene: "profil", id: "nie", feld: "arbeitsweg", wert: "einfach" }), /Dieses Zugangs-Profil gibt es nicht/u);
});

test("Nachziehen: eine vorhandene settings.json liefert für jedes vorhandene Profil dieselben Werte wie vorher, und kein eingestellter Wert geht verloren", async (t) => {
  for (const version of [undefined, 2]) {
    const harness = tempDir(t);
    const old = {
      ...(version ? { version } : {}),
      harness: { arbeitsweg: version ? "einfach" : "direkt", profil: "privat", ready: "jeder", readyAus: ["Backlog"], zweigeHochladen: true, kartenInRootwork: true, agenten: { bauer: { modell: "claude-opus", aufwand: "low", leicht: "claude-haiku", schwer: "claude-sonnet" }, pruefer: { aufwand: "max" } } },
      profile: PROFILE,
      projekte: { app: { ready: "person" }, web: { profil: "firma", arbeitsweg: "software" } },
      sitzungen: { s1: { projekt: "web", agenten: { tester: { modell: "claude-opus" } } }, s2: { projekt: "app", profil: "firma" } },
      untergrenzeGb: 7,
    };
    write(settingsFile(harness), old);
    // So rechnete die alte Kette: Sitzung, Projekt, dann die eine oberste Ebene für alle, dahinter die Vorgabe.
    const top = { ...old.harness, arbeitsweg: "einfach" };
    const before = (target, field) => {
      const session = old.sitzungen[target.sitzung];
      const project = old.projekte[target.projekt ?? session?.projekt];
      // Was dem Auto-Modus folgt, gilt ohne Wahl so, als wäre er aus.
      return get(session, field) ?? get(project, field) ?? get(top, field) ?? get(defaults().harness, field) ?? FOLGT_AUTO[field]?.[1] ?? null;
    };
    const targets = [{}, { projekt: "app" }, { projekt: "web" }, { sitzung: "s1" }, { sitzung: "s2" }, { sitzung: "ohne" }];
    const same = (settings, label) => {
      for (const target of targets) for (const profil of [undefined, "privat", "firma"]) for (const field of new Set(FIELDS)) {
        // „profil“ sagt, welches Profil gilt; ein genanntes Profil ändert daran nichts.
        if (field === "profil" && profil) continue;
        assert.deepEqual(effective(settings, { ...target, ...(profil ? { profil } : {}) }, field).wert, before(target, field), `${label}: ${JSON.stringify(target)} ${profil ?? ""} ${field}`);
      }
      assert.equal(settings.untergrenzeGb, 7);
    };
    same(readSettings(harness), `Fassung ${version ?? 1}, gelesen`);
    // Beim nächsten Schreiben steht es so in der Datei: an jedem Profil, das es schon gab.
    await updateOwn(harness, () => {});
    const file = read(settingsFile(harness));
    assert.equal(file.version, 3);
    for (const profile of file.profile) assert.deepEqual([profile.werte.arbeitsweg, profile.werte.ready, profile.werte.agenten.bauer.schwer, profile.werte.profil], ["einfach", "jeder", "claude-sonnet", undefined], profile.id);
    same(readSettings(harness), `Fassung ${version ?? 1}, geschrieben`);
  }
});

test("Ohne Profil gilt die oberste Ebene wie bisher; die ersten Profile übernehmen ihre Werte, ein später angelegtes beginnt mit den Vorgaben", async (t) => {
  const harness = tempDir(t);
  let settings = await setField(harness, { ebene: "profil", feld: "arbeitsweg", wert: "software" });
  assert.deepEqual(effective(settings, {}, "arbeitsweg"), { wert: "software", ebene: "profil", id: null });
  const add = (id) => updateOwn(harness, (own) => { own.profile = [...(own.profile ?? []), { id, name: id, dienste: {} }]; });
  settings = await add("erstes");
  assert.equal(effective(settings, { profil: "erstes" }, "arbeitsweg").wert, "software");
  settings = await add("zweites");
  assert.equal(effective(settings, { profil: "zweites" }, "arbeitsweg").wert, defaults().harness.arbeitsweg);
  assert.equal(effective(settings, { profil: "erstes" }, "arbeitsweg").wert, "software");
});

test("Der Befehl stellt das Profil ein, das gilt oder genannt ist, und nennt die Ebenen Profil, Projekt, Sitzung", (t) => {
  const h = makeHarness(t, { settings: { version: 3, harness: { profil: "privat" }, profile: PROFILE, projekte: { app: {}, web: { profil: "firma" } } } });
  for (const id of ["app", "web"]) fs.mkdirSync(path.join(h.harness, "user-projects", id, ".git"), { recursive: true });
  const put = (...args) => h.cli(["einstellung", "setzen", ...args]);
  const show = (...args) => h.cli(["einstellung", "zeigen", "--feld", "arbeitsweg", ...args]).satz;
  assert.equal(put("--feld", "arbeitsweg", "--wert", "einfach", "--profil", "firma").satz, "Gespeichert für das Profil Firma: arbeitsweg ist jetzt einfach.");
  assert.equal(show("--projekt", "web"), "arbeitsweg: einfach (eingestellt für das Profil Firma)");
  assert.equal(show("--projekt", "app"), "arbeitsweg: erweitert (eingestellt für das Profil Privat)");
  assert.equal(put("--feld", "ready", "--wert", "jeder").satz, "Gespeichert für das Profil Privat: ready ist jetzt jeder.");
  assert.equal(h.cli(["einstellung", "zeigen", "--feld", "ready", "--projekt", "web"]).satz, "ready: weg (nicht gewählt, folgt dem Auto-Modus: aus)");
  assert.equal(put("--feld", "untergrenzeGb", "--wert", "6").satz, "Gespeichert für alle Profile: untergrenzeGb ist jetzt 6.");
  assert.equal(put("--feld", "arbeitsweg", "--wert", "einfach", "--profil", "nie").code, "PROFIL_UNBEKANNT");
  assert.equal(put("--feld", "arbeitsweg", "--wert", "einfach", "--ebene", "harness").satz, "Die Ebene „harness“ gibt es nicht. Es gibt: profil, projekt, sitzung.");
  assert.match(h.cli(["einstellung", "setzen", "--feld", "arbeitsweg", "--von-oben", "--projekt", "web"]).satz, /^Gespeichert für das Projekt web: arbeitsweg kommt jetzt von oben\. Es gilt einfach \(eingestellt für das Profil Firma\)\.$/u);
});
