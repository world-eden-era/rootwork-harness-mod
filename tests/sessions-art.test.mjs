// Wofür eine Sitzung da ist (neues Projekt, bestehendes Projekt, Recherche, direkt), welches Projekt für sie gilt und welche Rolle sie hat.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { effectiveAgent, readSettings } from "../mod/core/lib/settings.mjs";
import { asks, kindOf } from "../mod/core/sessions/kind.mjs";
import { roleOf } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { local, PARTS } from "../mod/core/window/commands.mjs";
import { setup } from "./cards-helpers.mjs";
import { write } from "./helpers.mjs";

const said = (s, text) => write(path.join(s.base, "start.jsonl"), `${JSON.stringify({ type: "user", message: { content: text } })}\n`);

test("Art und Projekt gelten für die Sitzung, auch wenn sie im Ordner des Harness läuft", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "erweitert" }, projekte: { alpha: { arbeitsweg: "software" } } } });
  const home = (args = {}) => s.ctx({ cwd: s.harness, args });
  assert.equal(home().project, null);
  assert.deepEqual(kindOf(home()), { art: null, projekt: null });
  const set = await s.run(["sitzung", "art", "bestehend", "--projekt", "alpha"], { cwd: s.harness });
  assert.match(set.satz, /Bestehendes Projekt.*alpha/u);
  assert.deepEqual(kindOf(home()), { art: "bestehend", projekt: "alpha" });
  assert.equal(home().project, "alpha", "Kartenbefehle und Einstellungen meinen jetzt dieses Projekt");
  assert.equal(home({ projekt: "beta" }).project, "beta", "ein genanntes Projekt geht vor");
  assert.match((await s.run(["einstellung", "zeigen", "--feld", "arbeitsweg", "--sitzung", "s-1"], { cwd: s.harness })).satz, /software/u);
});

test("Direkt stellt nur diese Sitzung auf den direkten Weg; eine andere Art nimmt ihn wieder weg", async (t) => {
  const s = setup(t);
  // Damit wählt die Sitzung selbst zu bauen und abzuhaken; das sagt nur der Mensch.
  await assert.rejects(s.run(["sitzung", "art", "direkt", "--projekt", "alpha"]), { code: "ART_NICHT_GEWAEHLT" });
  await s.say("Direkt");
  await s.run(["sitzung", "art", "direkt", "--projekt", "alpha"]);
  assert.equal(readSettings(s.harness).sitzungen["s-1"].arbeitsweg, "direkt");
  assert.equal(readSettings(s.harness).harness.arbeitsweg, "erweitert");
  await s.run(["sitzung", "art", "recherche"]);
  assert.equal(readSettings(s.harness).sitzungen["s-1"].arbeitsweg, null);
  assert.equal(kindOf(s.ctx()).art, "recherche");
});

test("Unbekannte Art und unbekanntes Projekt werden abgelehnt; ein neues Projekt darf es noch nicht geben", async (t) => {
  const s = setup(t);
  await assert.rejects(s.run(["sitzung", "art", "irgendwas"]), /Es gibt: neu, bestehend, recherche, direkt/u);
  await assert.rejects(s.run(["sitzung", "art", "bestehend", "--projekt", "gibtesnicht"]), /„gibtesnicht“.*Es gibt: alpha/u);
  await assert.rejects(s.run(["sitzung", "art", "bestehend"], { cwd: s.harness }), /welches Projekt/u);
  await s.run(["sitzung", "art", "neu", "--projekt", "gamma"], { cwd: s.harness });
  assert.deepEqual(kindOf(s.ctx()), { art: "neu", projekt: "gamma" });
});

test("Gefragt wird einmal und nur ein Mensch: nicht in Untersitzungen, nicht ohne Bedienung, nicht mit abgeschalteter Frage", async (t) => {
  const s = setup(t);
  await store.update(s.harness, "s-1", () => {});
  const record = () => store.read(s.harness, "s-1");
  assert.equal(asks(s.ctx(), record()), true);
  assert.equal(asks(s.ctx(), { ...record(), transcript: said(s, "Bau Karte 3.\n\nAgententyp: Bauer") }), false);
  assert.equal(asks(s.ctx(), { ...record(), agentType: "rootwork-harness:tester" }), false);
  assert.equal(asks(s.ctx(), { ...record(), bedient: false }), false);
  await s.run(["einstellung", "setzen", "--feld", "startfrage", "--wert", "aus"]);
  assert.equal(asks(s.ctx(), record()), false);
  await s.run(["einstellung", "setzen", "--feld", "startfrage", "--wert", "an"]);
  await s.run(["sitzung", "art", "recherche"]);
  assert.equal(asks(s.ctx(), record()), false);
});

test("Rolle: der echte Typ gewinnt; eine Sitzung des Menschen ist auf dem Board-Weg Orchestrator, sonst einfach die Sitzung", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "einfach" } } } });
  const transcript = said(s, "Agententyp: Prüfer");
  assert.equal(store.typeOf({ typ: "tester", agentType: "rootwork-harness:bauer" }), "bauer", "was sie von sich sagt, überdeckt den echten Typ nicht");
  assert.equal(store.typeOf({ typ: "tester", transcript }), "pruefer");
  assert.equal(store.typeOf({ typ: "tester" }), "tester");
  assert.equal(store.typeOf(null), null);
  assert.equal(roleOf(s.ctx(), { id: "s-1", projekt: "alpha" }), "sitzung");
  assert.equal(roleOf(s.ctx({ cwd: s.harness }), { id: "s-9", projekt: null }), "orchestrator");
  assert.equal(roleOf(s.ctx(), { id: "s-1", projekt: "alpha", agentType: "rootwork-harness:tester" }), "tester");
});

test("Wer als Bauer gestartet ist, kann sich an der Karte nicht als Prüfer ausgeben", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await store.update(s.harness, "s-1", (record) => { record.agentType = "rootwork-harness:bauer"; });
  await assert.rejects(s.run(["karte", "notiz", "1", "fertig", "--typ", "pruefer"]), /als Bauer gestartet, nicht als Prüfer/u);
  await store.update(s.harness, "s-1", (record) => { delete record.agentType; record.auftrag = "Agententyp: Sitzung"; });
  await assert.rejects(s.run(["karte", "beginnen", "1", "--typ", "bauer"]), /als Sitzung gestartet, nicht als Bauer/u);
});

test("Eine Zeile, die der Harness selbst gesetzt hat, ist nur eine Vorgabe", (t) => {
  const s = setup(t);
  const transcript = said(s, "Sieh dir das an.\n\nAgententyp: Bauer (vom Harness gesetzt)");
  assert.equal(store.typeOf({ transcript }), "bauer");
  assert.equal(store.typeOf({ typ: "tester", transcript }), "tester");
});

test("Das Fenster bekommt die Startfrage und die Rolle", async (t) => {
  const s = setup(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  await store.update(s.harness, "s-1", () => {});
  let data = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.deepEqual(data.start, { fragen: true, art: null, projekt: null, projekte: ["alpha"] });
  assert.equal(data.sitzungen[0].agententyp, "sitzung");
  await s.run(["sitzung", "art", "bestehend", "--projekt", "alpha"]);
  data = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.deepEqual(data.start, { fragen: false, art: "bestehend", projekt: "alpha", projekte: ["alpha"] });
});

test("Das Modell des Bauers richtet sich nach der Schwere der Karte", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: {} } } });
  const at = { projekt: "alpha" };
  assert.deepEqual(["leicht", null, "schwer"].map((schwere) => effectiveAgent(readSettings(s.harness), at, "bauer", schwere).modell), ["claude-haiku", "claude-sonnet", "claude-opus"]);
  await s.run(["einstellung", "setzen", "--feld", "agenten.bauer.schwer", "--wert", "claude-sonnet", "--projekt", "alpha"]);
  assert.equal(effectiveAgent(readSettings(s.harness), at, "bauer", "schwer").modell, "claude-sonnet");
  assert.equal(effectiveAgent(readSettings(s.harness), at, "tester", "schwer").modell, "claude-haiku", "nur der Bauer hat diese Stufen");
});
