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

/** Eine Sitzung, die an einer Karte arbeitet und sich dort so genannt hat. */
const an = (typ) => ({ karten: [{ nummer: 1, agent: null, typ }] });

test("Rolle: der echte Typ gewinnt; eine Sitzung des Menschen ist auf dem Board-Weg Orchestrator, sonst einfach die Sitzung", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "einfach" } } } });
  const transcript = said(s, "Agententyp: Prüfer");
  assert.equal(store.typeOf({ ...an("tester"), agentType: "rootwork-harness:bauer" }), "bauer", "was sie von sich sagt, überdeckt den echten Typ nicht");
  assert.equal(store.typeOf({ ...an("tester"), transcript }), "pruefer");
  assert.equal(store.typeOf(an("tester")), "tester");
  assert.equal(store.typeOf({ typ: "pruefer", karten: [{ nummer: 1, agent: "a-1", typ: "pruefer" }] }), null, "was ein Agent ist oder sie früher an einer Karte war, macht die Sitzung des Menschen nicht dazu");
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
  assert.equal(store.typeOf({ ...an("tester"), transcript }), "tester");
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

test("Wer nur steuert, behält die Karten seiner Agenten: Das Fenster nennt sie, auch wenn die Agenten längst fertig sind", async (t) => {
  const s = setup(t);
  for (const titel of ["Liste", "Suche"]) s.github.add({ titel, body: "- [ ] Schritt", spalte: "Building", zustaendige: ["ich"] });
  await s.run(["karte", "beginnen", "1"], { agent: "a-1", typ: "rootwork-harness:pruefer" });
  const karten = async () => (await local(s.ctx(), { sitzungen: PARTS.sitzungen })).kartenDerSitzung.map((k) => [k.projekt, k.nummer, k.laeuft]);
  assert.deepEqual(await karten(), [["alpha", 1, true]]);
  await store.update(s.harness, "s-1", (record) => store.leave(record, "a-1"));
  await s.run(["karte", "beginnen", "2"]);
  assert.deepEqual(await karten(), [["alpha", 2, true], ["alpha", 1, false]]);
  const data = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.ok(data.kartenDerSitzung.every((k) => typeof k.titel === "string" && k.adresse), JSON.stringify(data.kartenDerSitzung));

  // Wie bei Oasis am 25.12.2026: Von den Agenten blieb nur der Statuskommentar; der Titel kommt aus dem, was die Roadmap zuletzt las.
  write(path.join(s.harness, "runtime", "harness", "roadmap", "projekte", "alpha.json"), JSON.stringify({ projekt: { KARTEN: [{ issue: 71, titel: "Roadmap-Ansicht" }] } }));
  await store.update(s.harness, "s-1", (record) => { for (const key of ["karten", "frueher", "fertig"]) delete record[key]; record.typ = "pruefer"; record.status = { "acme/alpha#70": "A", "acme/alpha#71": "B" }; });
  const alt = await local(s.ctx(), { sitzungen: PARTS.sitzungen });
  assert.deepEqual(alt.kartenDerSitzung.map((k) => [k.projekt, k.nummer, k.titel, k.laeuft]), [["alpha", 71, "Roadmap-Ansicht", false], ["alpha", 70, null, false]]);
  assert.notEqual(alt.sitzungen[0].agententyp, "pruefer");
  // Heißt das Repo anders als sein Projekt, sagt das gelesene Board, wohin die Karte gehört. Kennt es niemand, steht sie nicht da: Sonst ginge die gleiche Nummer eines anderen Projekts auf.
  write(path.join(s.harness, "runtime", "harness", "karten", "alpha.json"), JSON.stringify({ repo: "acme/laden" }));
  await store.update(s.harness, "s-1", (record) => { record.projekt = "alpha"; record.status = { "acme/fremd#71": "A", "Acme/Laden#71": "B" }; });
  assert.deepEqual(await karten(), [["alpha", 71, false]]);
  // Zog das Repo um, ist es dieselbe Karte. Öffnet Rootwork die Karten des Harness, steht auch eine ohne Projekt da.
  await store.update(s.harness, "s-1", (record) => { record.status = { "frueher/alpha#71": "A", "acme/alpha#71": "B" }; });
  assert.deepEqual(await karten(), [["alpha", 71, false]]);
  const dort = setup(t, { settings: { harness: { profil: "p", kartenInRootwork: true }, profile: [{ id: "p", name: "p", dienste: { rootwork: { adresse: "https://rootwork.test" } } }] } });
  await store.update(dort.harness, "s-1", (record) => { record.status = { "acme/ordner#3": "A" }; });
  assert.deepEqual((await local(dort.ctx(), { sitzungen: PARTS.sitzungen })).kartenDerSitzung.map((k) => [k.projekt, k.adresse.rootwork]), [[null, "https://rootwork.test/#/projects?karte=acme/ordner/3"]]);
  // Gleiche Nummer aus zwei Repos ohne Projekt: zwei Karten.
  await store.update(dort.harness, "s-1", (record) => { record.status = { "acme/ordner#3": "A", "acme/anderes#3": "B" }; });
  assert.equal((await local(dort.ctx(), { sitzungen: PARTS.sitzungen })).kartenDerSitzung.length, 2);
});

test("Das Modell des Bauers richtet sich nach der Schwere der Karte", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: {} } } });
  const at = { projekt: "alpha" };
  assert.deepEqual(["leicht", null, "schwer"].map((schwere) => effectiveAgent(readSettings(s.harness), at, "bauer", schwere).modell), ["claude-haiku", "claude-sonnet", "claude-opus"]);
  await s.run(["einstellung", "setzen", "--feld", "agenten.bauer.schwer", "--wert", "claude-sonnet", "--projekt", "alpha"]);
  assert.equal(effectiveAgent(readSettings(s.harness), at, "bauer", "schwer").modell, "claude-sonnet");
  assert.equal(effectiveAgent(readSettings(s.harness), at, "tester", "schwer").modell, "claude-haiku", "nur der Bauer hat diese Stufen");
});
