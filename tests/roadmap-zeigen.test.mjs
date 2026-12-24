// „harness roadmap zeigen“: die Ansicht für das Browser-Fenster der App, beim gewünschten Projekt und bei der Karte, ohne Anmeldung.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { execute } from "../mod/core/cli.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { ansichtEinsetzen, BLOCK_ANFANG, BLOCK_ENDE } from "../mod/core/roadmap/page.mjs";
import { git, makeRepo } from "./helpers.mjs";
import { beispiel, fakeGitHub, mit } from "./importer-helpers.mjs";

const block = (seite) => {
  const a = seite.indexOf(BLOCK_ANFANG) + BLOCK_ANFANG.length;
  return JSON.parse(seite.slice(a, seite.indexOf(BLOCK_ENDE, a)));
};

/** Zwei importierte Projekte auf dem ausgedachten GitHub; `gelesen` sind die Repos, die ein Aufruf wirklich abgefragt hat. */
function harness(t) {
  const projekte = ["alpha", "beta"];
  const h = beispiel(t, { settings: { projekte: Object.fromEntries(projekte.map((id) => [id, { importiert: "2026-12-01" }])) } });
  const github = Object.fromEntries(projekte.map((id) => [id, fakeGitHub({ repo: `test/${id}` })]));
  for (const id of projekte) {
    const dir = path.join(h.harness, "user-projects", id);
    makeRepo(dir);
    git(dir, "remote", "add", "origin", `https://github.com/test/${id}.git`);
  }
  let gelesen = [];
  let netz = true;
  const gh = async (args, options) => {
    if (!netz) throw new HarnessError("GitHub ist gerade nicht erreichbar.", "KEIN_NETZ");
    const { n } = JSON.parse(options.input).variables;
    gelesen.push(n);
    return github[n].gh(args, options);
  };
  const { env: umgebung } = mit(h, { gh });
  const befehl = async (...args) => {
    gelesen = [];
    const result = await execute(["roadmap", ...args], { cwd: h.harness, env: umgebung, adapt: (ctx) => Object.assign(ctx, { gh }) });
    return { ...result, gelesen };
  };
  const seite = (result) => fs.readFileSync(fileURLToPath(result.daten.adresse), "utf8");
  return { ...h, github, befehl, zeigen: (...args) => befehl("zeigen", ...args), seite, trenne: () => { netz = false; } };
}

/** Führt das Skript am Kopf der Ansicht aus wie ein Browser, der kein sicheres Umfeld hat. */
function kopf(seite) {
  const code = /<meta charset="utf-8"><script data-ansicht>([\s\S]*?)<\/script>/u.exec(seite)?.[1];
  assert.ok(code, "das Skript steht direkt hinter dem Zeichensatz");
  const listeners = {};
  const oben = [];
  const sandbox = {
    location: { hash: "" }, addEventListener: (name, run) => { listeners[name] = run; }, crypto: { getRandomValues: (b) => b.fill(7) }, Uint8Array, Array,
    document: { createElement: () => ({ style: {} }), body: { style: {}, prepend: (e) => oben.push(e) } },
  };
  vm.runInNewContext(code, sandbox);
  listeners.DOMContentLoaded?.();
  return { ...sandbox, hinweis: oben[0]?.textContent };
}

test("Die Ansicht öffnet Projekt und Karte, braucht kein sicheres Umfeld und sagt, von wann sie ist", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  h.github.beta.add({ titel: "Räume", labels: ["projektphase"] });
  h.github.beta.add({ titel: "Zweite", text: "- [ ] Schritt" });
  const result = await h.zeigen("--projekt", "beta", "--karte", "2");
  assert.equal(result.ok, true);
  assert.match(result.daten.adresse, /^file:\/\/\/.*\/runtime\/harness\/roadmap\/ansicht\.html\?/u);
  assert.deepEqual([result.daten.projekt, result.daten.karte], ["beta", 2]);
  assert.ok(Math.abs(Date.now() - Date.parse(result.daten.stand)) < 60000);
  const seite = h.seite(result);
  assert.deepEqual(block(seite).PROJEKTE.map((p) => p.ID).sort(), ["alpha", "beispiel", "beta"]);
  const kopfteil = kopf(seite);
  assert.equal(kopfteil.location.hash, "#beta/2");
  assert.match(kopfteil.crypto.randomUUID(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
  assert.match(kopfteil.hinweis, /^Ansicht aus GitHub, Stand \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\. Änderungen hier werden nicht gespeichert\.$/u);
});

test("Beim zweiten Mal wird nur das gewünschte Projekt neu gelesen; die Adresse ist jedes Mal eine andere", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  h.github.beta.add({ titel: "Zweite" });
  const erste = await h.zeigen("--projekt", "alpha");
  assert.deepEqual([...erste.gelesen].sort(), ["alpha", "beta"]);
  h.github.alpha.add({ titel: "Neu dazu" });
  h.github.beta.add({ titel: "Noch nicht gelesen" });
  const zweite = await h.zeigen("--projekt", "alpha", "--karte", "2");
  assert.deepEqual(zweite.gelesen, ["alpha"]);
  assert.notEqual(zweite.daten.adresse, erste.daten.adresse);
  const titel = Object.fromEntries(block(h.seite(zweite)).PROJEKTE.map((p) => [p.ID, p.KARTEN.map((k) => k.titel)]));
  assert.deepEqual([titel.alpha, titel.beta], [["Erste", "Neu dazu"], ["Zweite"]]);
});

test("Ist GitHub nicht erreichbar, kommt der letzte Stand mit seinem Zeitpunkt; gibt es keinen, ein Satz", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  h.github.beta.add({ titel: "Zweite" });
  const vorher = await h.zeigen("--projekt", "alpha");
  h.trenne();
  const result = await h.zeigen("--projekt", "alpha", "--karte", "1");
  assert.equal(result.daten.stand, vorher.daten.stand);
  assert.match(result.satz, /GitHub ist gerade nicht erreichbar\..*Stand vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr/u);
  assert.equal(block(h.seite(result)).PROJEKTE.find((p) => p.ID === "alpha").KARTEN.length, 1);

  const neu = harness(t);
  neu.trenne();
  await assert.rejects(neu.zeigen("--projekt", "alpha"), (error) => error instanceof HarnessError && /nicht erreichbar.*noch keine ältere Ansicht/u.test(error.message));
});

test("Ohne Zwischenspeicher zeigt es ohne Netz die Seite, die „roadmap bauen“ zuletzt gebaut hat", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  h.github.beta.add({ titel: "Zweite" });
  await h.befehl("bauen");
  const ordner = path.join(h.harness, "runtime", "harness", "roadmap");
  fs.rmSync(path.join(ordner, "projekte"), { recursive: true, force: true });
  h.trenne();
  const result = await h.zeigen("--projekt", "beta", "--karte", "1");
  assert.deepEqual([result.daten.karte, result.daten.stand], [1, JSON.parse(fs.readFileSync(path.join(ordner, "stand.json"), "utf8")).gebaut]);
});

test("Ein Projekt oder eine Karte, die es nicht gibt, ist ein Satz und keine Seite", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  await assert.rejects(h.zeigen("--projekt", "gamma"), { code: "PROJEKT_UNBEKANNT" });
  await assert.rejects(h.zeigen("--projekt", "alpha", "--karte", "99"), (error) => error.code === "KARTE_UNBEKANNT" && /Karte 99 .*„alpha“/u.test(error.message));
  await assert.rejects(h.zeigen("--projekt", "alpha", "--karte", "zwölf"), { code: "KARTE_FALSCH" });
  await assert.rejects(h.zeigen("--karte", "1"), { code: "PROJEKT_FEHLT" });
  assert.equal(fs.existsSync(path.join(h.harness, "runtime", "harness", "roadmap", "ansicht.html")), false);
});

test("Ein noch nicht importiertes Projekt öffnet sich ohne die Karte, und der Satz sagt warum", async (t) => {
  const h = harness(t);
  h.github.alpha.add({ titel: "Erste" });
  const result = await h.zeigen("--projekt", "beispiel", "--karte", "7");
  assert.equal(result.daten.karte, null);
  assert.match(result.satz, /Karte 7 .*noch nicht importiert/u);
  const kopfteil = kopf(h.seite(result));
  assert.equal(kopfteil.location.hash, "#beispiel");
  assert.match(kopfteil.hinweis, /^Ansicht aus der Projektdatei, Stand /u);
});

test("Kein Wert kommt aus dem Skript am Kopf heraus", () => {
  const boese = "</script><script>alert(1)</script><!--";
  const seite = ansichtEinsetzen('<!doctype html><meta charset="utf-8"><title>x</title>', { ziel: boese, hinweis: boese });
  assert.equal((seite.match(/<script/gu) ?? []).length, 1);
  assert.ok(!seite.includes("<!--"));
  const kopfteil = kopf(seite);
  assert.deepEqual([kopfteil.location.hash, kopfteil.hinweis], [`#${boese}`, boese]);
});
