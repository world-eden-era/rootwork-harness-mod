// Vor einem Lauf von super-board: Was sonst nur als Bitte in einem Text stünde, hält den Start an. Dazu die Originale der Skills, der Kontenvergleich ohne Netz und das Umschalten auf den Weg.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { tickStep } from "../mod/core/cards/index.mjs";
import { startCard } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { commands, ensure } from "../mod/core/software/commands.mjs";
import { localLogin, sharedAccount } from "../mod/core/software/identity.mjs";
import { check } from "../mod/core/software/launch.mjs";
import { original } from "../mod/core/software/originals.mjs";
import { readSettings, setField } from "../mod/core/lib/settings.mjs";
import { logins } from "./accounts-helpers.mjs";
import { fakeGitHub } from "./cards-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { setupSoftware, text } from "./software-helpers.mjs";

const GOOD = (ready = "- None.") => `## Auftrag

**Problem:** Die Liste ist unsortiert.
**Intent:** Man findet einen Eintrag schnell.
**Goal:** Die Liste steht nach Namen sortiert da.
**Scope:** Nur die Liste der Mitglieder.

## Acceptance Criteria

- [ ] Die Liste steht von A bis Z
- [ ] Ein neuer Eintrag steht an seiner Stelle

## Blocked by

${ready}
`;
const ROOMY = { free: async () => 64 };
const cards = (...numbers) => numbers.map((number) => ({ number, status: "Ready", title: `Karte ${number}`, lane: "build", labels: [] }));

/** Ein Projekt mit eingerichtetem super-board und Karten in Ready. */
async function ready(t, { settings = {}, bodies = [GOOD(), GOOD(), GOOD()], ...rest } = {}) {
  const s = setupSoftware(t, { settings: { board: { agentenkonto: "my-agent" }, ...settings }, github: { board: true }, session: "s-1", ...rest });
  await s.run("einrichten");
  for (const [index, body] of bodies.entries()) s.github.add({ titel: `Karte ${index + 1}`, body, spalte: "Ready", labels: ["weg:erweitert"] });
  const ctx = s.ctx(s.dir);
  return { ...s, ctx, go: (list, more = ROOMY) => check(ctx, { args: { configPath: ".claude/super-board/configs/demo.json", cards: list }, dir: s.dir }, more) };
}

test("Ist alles da, läuft der Start weiter; der Auftrag darf auch als Text kommen", async (t) => {
  const s = await ready(t);
  assert.deepEqual(Object.keys((await s.go(cards(1, 2))).extra), ["1", "2"]);
  const asText = JSON.stringify({ configPath: "x", cards: cards(1) });
  assert.deepEqual(Object.keys((await check(s.ctx, { args: asText, dir: s.dir }, ROOMY)).extra), ["1"]);
  assert.equal(await check(s.ctx, { args: { cards: [] }, dir: s.dir }, ROOMY), null, "ohne Karten erklärt es das Skript von super-board selbst");
});

test("Mehr Karten als erlaubt: Der Satz nennt die, die jetzt laufen dürfen; eine schon laufende zählt mit", async (t) => {
  const s = await ready(t, { settings: { board: { agentenkonto: "my-agent", gleichzeitig: 2 } } });
  assert.match((await s.go(cards(1, 2, 3))).block, /hat 3 Karten\. Mehr als 2 Karten gleichzeitig sind nicht erlaubt .*Starte jetzt nur #1, #2, den Rest danach\./u);
  await store.update(s.h.harness, "s-9", (record) => store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 9, titel: "Andere", agent: null, typ: "bauer", seit: 1 }));
  assert.match((await s.go(cards(1, 2))).block, /und eine läuft schon \(acme\/demo#9\)\. Starte jetzt nur #1/u);
  await store.update(s.h.harness, "s-9", (record) => store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 8, titel: "Noch eine", agent: "a-2", typ: "bauer", seit: 1 }));
  assert.match((await s.go(cards(1))).block, /Warte, bis eine Karte fertig ist/u);
});

/** Ein zweites Projekt mit eigenem Repo, in dem super-board genauso eingerichtet ist; eine andere Sitzung arbeitet dort. */
function second(s, session = "s-2") {
  const dir = makeRepo(path.join(s.h.harness, "user-projects", "probe"));
  git(dir, "remote", "add", "origin", "https://github.com/acme/probe.git");
  fs.cpSync(path.join(s.dir, ".claude"), path.join(dir, ".claude"), { recursive: true });
  const github = fakeGitHub({ repo: "acme/probe", board: true });
  for (const titel of ["Eins", "Zwei", "Drei"]) github.add({ titel, body: GOOD(), spalte: "Ready", labels: ["weg:erweitert"] });
  const ctx = { ...s.ctx, project: "probe", session, gh: github.gh };
  return { dir, ctx, go: (list, more = ROOMY) => check(ctx, { args: { cards: list }, dir }, more) };
}
const limit = (gleichzeitig) => ({ settings: { board: { agentenkonto: "my-agent", gleichzeitig } } });

test("Karten eines gestarteten Laufs zählen vom Start an mit, auch in einem anderen Projekt und mit derselben Nummer", async (t) => {
  const s = await ready(t, limit(2));
  const other = second(s);
  assert.equal((await s.go(cards(1))).block, undefined);
  assert.match((await other.go(cards(1, 2))).block, /und eine läuft schon \(acme\/demo#1\)\. Starte jetzt nur #1/u);
  assert.equal((await other.go(cards(1))).block, undefined);
  const third = { ...s.ctx, session: "s-3" };
  assert.match((await check(third, { args: { cards: cards(3) }, dir: s.dir }, ROOMY)).block, /und 2 laufen schon \(acme\/demo#1, acme\/probe#1\)\. Warte, bis eine Karte fertig ist.* Ein abgebrochener Lauf zählt höchstens 30 Minuten mit\.$/u);
  // Auch ein Agent, der eine Karte ohne Lauf beginnt, kommt nicht daran vorbei; ein Mensch erfährt nur, was schon läuft.
  await assert.rejects(startCard({ ...third, agent: "a-3", env: { CLAUDE_CODE_SESSION_ID: "s-3" } }, { card: { projekt: "demo", nummer: 3 }, type: "bauer" }), { code: "VOLL" });
  assert.match((await startCard({ ...third, person: true }, { card: { projekt: "demo", nummer: 3 } })).hinweise.join(" "), /laufen schon 2 Karten/u);
});

test("Zwei Läufe, die im selben Augenblick starten, kommen nicht beide durch", async (t) => {
  const s = await ready(t, limit(1));
  const other = second(s);
  const answers = await Promise.all([s.go(cards(1)), other.go(cards(2))]);
  assert.equal(answers.filter((answer) => answer.block).length, 1, JSON.stringify(answers.map((answer) => answer.block ?? null)));
});

test("Ist ein Lauf zu Ende oder abgebrochen, zählen seine Karten nicht für immer weiter", async (t) => {
  const s = await ready(t, limit(1));
  const other = second(s);
  const blocked = async (label) => assert.match((await other.go(cards(2))).block ?? "", /eine läuft schon/u, label);
  const change = (action) => store.update(s.h.harness, "s-1", action);
  await s.go(cards(1));
  await blocked("läuft");
  // Auch die nächste Runde derselben Sitzung wartet; erst was auf dem Board vorbei ist, zählt nicht mehr.
  assert.match((await s.go(cards(2))).block, /eine läuft schon \(acme\/demo#1\)/u);
  s.github.issues.get(1).spalte = "Done";
  assert.equal((await s.go(cards(2))).block, undefined);
  await blocked("die nächste Runde");
  s.github.issues.get(1).spalte = "Ready";
  await change((record) => store.closeCard(record, { projekt: "demo", repo: "acme/demo", nummer: 2, titel: "Karte 2" }));
  assert.equal((await other.go(cards(2))).block, undefined, "abgeschlossen");
  await store.update(s.h.harness, "s-2", (record) => { delete record.lauf; });

  await s.go(cards(1));
  await blocked("neu gestartet");
  await change((record) => { record.ende = Date.now(); });
  assert.equal((await other.go(cards(2))).block, undefined, "Sitzung zu Ende");
  await store.update(s.h.harness, "s-2", (record) => { delete record.lauf; });

  // Die Sitzung ist noch offen, aber niemand arbeitet mehr an dem Lauf.
  await change((record) => { record.ende = null; record.lauf.zeit = Date.now() - 31 * 60000; });
  assert.equal((await other.go(cards(2))).block, undefined, "still");
  await store.update(s.h.harness, "s-2", (record) => { delete record.lauf; });
  await change((record) => store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 1, titel: "Karte 1", agent: "a-1", typ: "bauer", seit: 1 }));
  await blocked("ein Agent arbeitet noch daran");
});

test("Eine zweite Runde im selben Projekt: Was von der ersten noch läuft, zählt mit und gehört der Sitzung weiter", async (t) => {
  const s = await ready(t, limit(2));
  const one = s.github.issues.get(1);
  assert.equal((await s.go(cards(1, 2))).block, undefined);
  const second = () => s.go(cards(3));
  assert.match((await second()).block, /2 laufen schon/u, "noch kein Agent war da");
  for (const spalte of ["Building", "QA", "Review"]) { one.spalte = spalte; assert.match((await second()).block, /2 laufen schon/u, spalte); }
  s.github.offline = true;
  assert.match((await second()).block, /2 laufen schon/u, "nicht zu lesen heißt: läuft noch");
  s.github.offline = false;

  // Zurück in Ready ist sie erst, wenn ihr Agent schon da war; davor wartet sie noch auf ihn.
  one.spalte = "Ready";
  assert.match((await second()).block, /2 laufen schon/u);
  await store.update(s.h.harness, "s-1", (record) => { record.lauf.begonnen = [1]; });
  assert.equal((await second()).block, undefined);
  const record = () => store.read(s.h.harness, "s-1");
  assert.deepEqual([store.inRun(record(), { projekt: "demo", nummer: 2 }), store.inRun(record(), { projekt: "demo", nummer: 3 })].map(Boolean), [true, true], "ihre Agenten arbeiten weiter an Karte 2");

  // Sind alle vorbei, bleibt nur die neue Runde.
  for (const nummer of [2, 3]) s.github.issues.get(nummer).offen = false;
  assert.equal((await s.go(cards(1))).block, undefined);
  assert.deepEqual(store.runsOf(record()).map((lauf) => lauf.karten), [[1]]);
});

test("Nach einem Neustart gehört die Karte nur dem neuen Lauf; liegt sie danach wieder in Ready, ist der Platz frei", async (t) => {
  const s = await ready(t, limit(1));
  assert.equal((await s.go(cards(1))).block, undefined);
  await store.update(s.h.harness, "s-1", (record) => { record.lauf.gesehen = ["a-alt"]; });
  assert.equal((await s.go(cards(1))).block, undefined);
  const runs = () => store.runsOf(store.read(s.h.harness, "s-1"));
  assert.deepEqual(runs().map(({ karten, gesehen }) => [karten, gesehen]), [[[1], ["a-alt"]]], "die Agenten von davor zählen nicht als neue");
  await store.update(s.h.harness, "s-1", (record) => { record.lauf.begonnen = [1]; });
  assert.equal((await s.go(cards(2))).block, undefined, "Karte 1 ist zurück in Ready");
});

test("Viele kleine Runden und viele Neustarts verdrängen keine Karte, die noch läuft", async (t) => {
  const s = await ready(t, { ...limit(8), bodies: Array.from({ length: 9 }, () => GOOD()) });
  for (let nummer = 1; nummer <= 8; nummer += 1) assert.equal((await s.go(cards(nummer))).block, undefined);
  for (let mal = 0; mal < 7; mal += 1) assert.equal((await s.go(cards(8))).block, undefined);
  const record = store.read(s.h.harness, "s-1");
  for (let nummer = 1; nummer <= 8; nummer += 1) assert.ok(store.inRun(record, { projekt: "demo", nummer }), `Karte ${nummer}`);
  assert.match((await check({ ...s.ctx, session: "s-3" }, { args: { cards: cards(9) }, dir: s.dir }, ROOMY)).block, /8 laufen schon/u);
});

test("Eine fertige Karte hält niemanden auf, auch wenn an ihr noch ein Agent gemerkt ist: weder eine andere Sitzung noch einen einzelnen Agenten", async (t) => {
  const s = await ready(t, limit(1));
  assert.equal((await s.go(cards(1))).block, undefined);
  await store.update(s.h.harness, "s-1", (record) => store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 1, titel: "Karte 1", agent: "a-1", typ: "bauer", seit: Date.now() }));
  const begin = () => startCard({ ...s.ctx, agent: "a-9", agentType: "rootwork-harness:bauer" }, { card: { projekt: "demo", nummer: 2 } });
  const other = () => check({ ...s.ctx, session: "s-2" }, { args: { cards: cards(3) }, dir: s.dir }, ROOMY);
  await assert.rejects(begin(), { code: "VOLL" });
  assert.match((await other()).block, /eine läuft schon/u);
  s.github.issues.get(1).offen = false;
  assert.equal((await begin()).nummer, 2);
  s.github.issues.get(2).spalte = "Blocked";
  const seen = store.read(s.h.harness, "s-1").benutzt;
  assert.equal((await other()).block, undefined);
  assert.equal(store.read(s.h.harness, "s-1").benutzt, seen, "wer nur nachsieht, meldet die andere Sitzung nicht als benutzt");
});

test("Eine nach Ready zurückgegebene Karte belegt keinen Platz mehr, auch wenn die Sitzung ihres Bauers noch offen ist; gerade begonnene zählen", async (t) => {
  const s = await ready(t, limit(1));
  const begun = (seit) => store.update(s.h.harness, "s-9", (record) => { record.karten = []; store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 1, titel: "Karte 1", agent: null, typ: "bauer", seit }); });
  await begun(Date.now());
  assert.match((await s.go(cards(2))).block, /eine läuft schon/u, "sie kommt gleich nach Building");
  await begun(Date.now() - 5 * 60000);
  assert.equal((await s.go(cards(2))).block, undefined);
});

test("Ein Agent, der seit „stillMinuten“ nichts mehr geschrieben hat, belegt keinen Platz", async (t) => {
  const s = await ready(t, limit(1));
  const transcript = path.join(s.h.base, "protokoll", "s-9.jsonl");
  const log = path.join(transcript.replace(/\.jsonl$/u, ""), "subagents", "agent-a-1.jsonl");
  write(log, "{}\n");
  await store.update(s.h.harness, "s-9", (record) => { record.transcript = transcript; store.openCard(record, { projekt: "demo", repo: "acme/demo", nummer: 9, titel: "Andere", agent: "a-1", typ: "bauer", seit: 1 }); });
  assert.match((await s.go(cards(1))).block, /eine läuft schon/u);
  const old = Date.now() / 1000 - 31 * 60;
  fs.utimesSync(log, old, old);
  assert.equal((await s.go(cards(1))).block, undefined);
});

test("Startet dieselbe Sitzung in einem zweiten Projekt, zählt ihr erster Lauf weiter", async (t) => {
  const s = await ready(t, limit(2));
  const other = second(s, "s-1");
  await s.go(cards(1));
  assert.equal((await other.go(cards(1))).block, undefined);
  assert.match((await check({ ...s.ctx, session: "s-3" }, { args: { cards: cards(3) }, dir: s.dir }, ROOMY)).block, /2 laufen schon/u);
});

test("Lässt sich GitHub vor dem Start nicht lesen, zählen die Karten des Laufs trotzdem", async (t) => {
  const s = await ready(t, limit(1));
  const other = second(s);
  s.github.offline = true;
  assert.match((await s.go(cards(1))).hints[0], /konnte die Karten vor dem Lauf nicht prüfen/u);
  assert.match((await other.go(cards(2))).block, /eine läuft schon \(acme\/demo#1\)/u);
});

test("Agentenkonto und „Karten gleichzeitig“ kommen bei jedem Laufstart frisch in die Datei dieses Rechners", async (t) => {
  const s = await ready(t);
  const local = () => read(path.join(s.dir, ".claude/super-board/configs/rootwork-lokal.json"));
  assert.deepEqual([local().notifications.bot_identity, local().max_workers], ["my-agent", 3]);
  Object.assign(s.ctx.settings.board, { agentenkonto: "roboter", gleichzeitig: 5 });
  const answer = await s.go(cards(1));
  assert.deepEqual([local().notifications.bot_identity, local().max_workers], ["roboter", 5]);
  assert.deepEqual(read(path.join(s.dir, ".claude/super-board/agentenkonten.json")).konten, ["roboter"]);
  assert.match(answer.hints.join(" "), /super-board nimmt seine Karten jetzt als roboter statt als my-agent.*höchstens 5 Karten gleichzeitig statt 3/u);
  assert.equal((await s.go(cards(1))).hints, undefined, "gesagt wird es nur, wenn sich etwas geändert hat");
  assert.equal(git(s.dir, "status", "--porcelain", "--untracked-files=all").includes("rootwork-lokal"), false);
  // Auch ein Lauf, der noch nicht beginnen darf, trifft beim nächsten Versuch die richtigen Werte an.
  s.ctx.settings.board.gleichzeitig = 1;
  assert.ok((await s.go(cards(1, 2))).block);
  assert.equal(local().max_workers, 1);
});

test("Wer Agentenkonto oder „Karten gleichzeitig“ ändert, ändert es gleich in jedem eingerichteten Projekt; „software stand“ nennt beides", async (t) => {
  const s = await ready(t);
  const other = second(s);
  const plain = makeRepo(path.join(s.h.harness, "user-projects", "ohne"));
  for (const id of ["demo", "probe", "ohne"]) await setField(s.h.harness, { ebene: "projekt", id, feld: "zweigeHochladen", wert: true });
  const local = (dir) => read(path.join(dir, ".claude/super-board/configs/rootwork-lokal.json"));
  const set = (feld, wert) => s.h.cli(["einstellung", "setzen", "--feld", feld, "--wert", wert]);
  assert.match(set("board.gleichzeitig", "5").satz, /^Gespeichert für alle Profile: board\.gleichzeitig ist jetzt 5\. super-board rechnet damit ab sofort in: demo, probe\.$/u);
  assert.match(set("board.agentenkonto", "roboter").satz, /ab sofort in: demo, probe\.$/u);
  for (const dir of [s.dir, other.dir]) assert.deepEqual([local(dir).notifications.bot_identity, local(dir).max_workers], ["roboter", 5]);
  assert.ok(!fs.existsSync(path.join(plain, ".claude")), "wo super-board fehlt, entsteht nichts");
  // Auch die Runden bis zur Rückfrage liest super-board; eine Einstellung nur für den Harness geht es nichts an.
  assert.match(set("board.runden", "4").satz, /ab sofort in: demo, probe\.$/u);
  assert.equal(local(s.dir).rebuild_cap, 4);
  assert.doesNotMatch(set("board.notizen", "4").satz, /super-board/u);

  const stand = async () => (await commands.stand.run({ ...s.ctx, settings: readSettings(s.h.harness) }, { projekt: "demo" })).satz;
  assert.match(await stand(), /Auf diesem Rechner nimmt super-board seine Karten als roboter, höchstens 5 gleichzeitig\./u);
  // Nach einer Grenze von GitHub senkt super-board die Zahl selbst; auch das steht da.
  write(path.join(s.dir, ".claude/super-board/configs/rootwork-lokal.json"), { ...local(s.dir), max_workers: 2 });
  assert.match(await stand(), /höchstens 2 gleichzeitig \(eingestellt sind 5;/u);
});

test("Wer den Weg auf der Ebene Profil umstellt, liest, in welchen Projekten super-board fehlt", async (t) => {
  const s = await ready(t);
  for (const id of ["beta", "gamma", "delta", "fertig"]) makeRepo(path.join(s.h.harness, "user-projects", id));
  fs.cpSync(path.join(s.dir, ".claude"), path.join(s.h.harness, "user-projects", "fertig", ".claude"), { recursive: true });
  const way = (id, wert) => setField(s.h.harness, { ebene: "projekt", id, feld: "arbeitsweg", wert });
  // „beta“ und „gamma“ erben den Weg, „delta“ hat einen eigenen, den Ordner „weg“ gibt es nicht mehr.
  for (const id of ["demo", "beta", "gamma", "fertig", "weg"]) await setField(s.h.harness, { ebene: "projekt", id, feld: "zweigeHochladen", wert: false });
  await way("delta", "einfach");
  const choose = (wert) => s.h.cli(["einstellung", "setzen", "--feld", "arbeitsweg", "--wert", wert]).satz;
  for (const wert of ["software", "erweitert"]) assert.match(choose(wert), / Dieser Weg braucht super-board, und es fehlt noch in 2 Projekten: beta, gamma\. Ein Projekt nach dem anderen einrichten: harness software einrichten --projekt beta$/u);
  assert.doesNotMatch(choose("einfach"), /super-board/u);
  // Eingespielt, aber ohne Board ist auch nicht fertig.
  for (const id of ["beta", "gamma"]) await way(id, "einfach");
  fs.rmSync(path.join(s.dir, ".claude", "super-board", "configs"), { recursive: true });
  assert.match(choose("software"), /es fehlt noch in einem Projekt: demo\. Einrichten: harness software einrichten --projekt demo$/u);
  await way("demo", "einfach");
  assert.equal(choose("software"), "Gespeichert auf der Ebene Profil: arbeitsweg ist jetzt software.", "ist alles da, steht nichts dazu da");
});

test("Zu wenig freier Arbeitsspeicher: Es starten nur so viele Karten, wie hineinpassen", async (t) => {
  const s = await ready(t);
  assert.match((await s.go(cards(1, 2, 3), { free: async () => 6 })).block, /Frei sind 6 GB Arbeitsspeicher, je Karte rechnet der Harness mit 1 GB, und 4 GB sollen frei bleiben\. Starte jetzt nur #1, #2/u);
  assert.match((await s.go(cards(1), { free: async () => 4.2 })).block, /Warte, bis/u);
});

test("Eine schwache, eine einfache und eine Auftragskarte halten den Lauf an, jede mit ihrem Satz", async (t) => {
  const s = await ready(t, { bodies: [GOOD(), "## Auftrag\n\nMach mal\n\n## Acceptance Criteria\n- [ ] besser\n", GOOD(), GOOD()] });
  s.github.issues.get(3).labels = ["weg:einfach"];
  s.github.add({ titel: "Unterkarte", body: GOOD(), spalte: "Ready", eltern: 4 });
  const { block } = await s.go(cards(1, 2));
  assert.match(block, /^Angehalten: Nach Karte 2 kann noch niemand arbeiten: .*Der Planer trägt nach/u);
  assert.doesNotMatch(block, /Karte 1 /u);
  assert.match((await s.go(cards(3))).block, /Karte 3 trägt den einfachen Weg/u);
  assert.match((await s.go(cards(4))).block, /Karte 4 ist die Auftragskarte: Gebaut werden ihre Unterkarten/u);
  s.github.issues.get(1).spalte = "Backlog";
  assert.match((await s.go(cards(1))).block, /Karte 1 liegt nicht in Ready/u);
});

test("Ohne eingerichtetes super-board beginnt kein Lauf; ist GitHub weg, läuft er mit einem Hinweis", async (t) => {
  const s = await ready(t);
  s.github.offline = true;
  const answer = await s.go(cards(1));
  assert.equal(answer.block, undefined);
  assert.match(answer.hints[0], /konnte die Karten vor dem Lauf nicht prüfen/u);
  fs.rmSync(path.join(s.dir, ".claude", "super-board", "configs"), { recursive: true });
  assert.match((await s.go(cards(1))).block, /kennt das Board des Projekts demo noch nicht.*harness software einrichten --projekt demo/u);
});

test("Sind Mensch und Agenten dasselbe GitHub-Konto, beginnt kein Lauf; auf einem Rechner nur mit dem Agenten schon", async (t) => {
  const s = await ready(t);
  logins(s.h.harness, "person", { gh: "My-Agent" });
  const ctx = Object.assign(s.ctx, {});
  ctx.settings.profile.push({ id: "p", name: "P", dienste: { github: { konto: "person" } } });
  ctx.settings.harness.profil = "p";
  assert.equal(localLogin(ctx, "demo"), "My-Agent");
  assert.match((await s.go(cards(1))).block, /Das Agentenkonto my-agent ist dein eigenes GitHub-Konto/u);
  logins(s.h.harness, "agent", { gh: "my-agent" });
  assert.equal(sharedAccount(ctx, "my-agent", "my-agent"), null);
});

test("Eine Karte beginnt auf den Wegen von super-board nur mit brauchbarem Plan; auf dem einfachen Weg ist es ein Hinweis", async (t) => {
  const weak = "## Auftrag\n\nMach mal\n\n## Acceptance Criteria\n- [ ] besser\n";
  const s = await ready(t, { bodies: [weak, weak, GOOD()] });
  s.github.issues.get(2).labels = ["weg:einfach"];
  await assert.rejects(startCard(s.ctx, { card: { projekt: "demo", nummer: 1 } }), (error) => error.code === "PLAN_SCHWACH" && /Der Planer trägt nach/u.test(error.message));
  assert.equal(s.github.issues.get(1).spalte, "Ready");
  assert.deepEqual(s.github.issues.get(1).zustaendige, []);
  assert.match((await startCard(s.ctx, { card: { projekt: "demo", nummer: 2 } })).hinweise.join(" "), /Der Auftrag fehlt/u);
  // Fehlt super-board, beginnt keine Code-Karte; auf dem erweiterten Weg steht es nur dabei.
  fs.rmSync(path.join(s.dir, ".claude", "super-board", "configs"), { recursive: true });
  assert.match((await startCard(s.ctx, { card: { projekt: "demo", nummer: 3 } })).hinweise.join(" "), /harness software einrichten/u);
  s.github.add({ titel: "Code", body: GOOD(), spalte: "Ready", labels: ["weg:software"] });
  await assert.rejects(startCard(s.ctx, { card: { projekt: "demo", nummer: 4 } }), (error) => error.code === "SUPER_BOARD_FEHLT");
});

test("Beim Umschalten auf den Weg und nach einem Import richtet der Harness super-board ein; ein Fehler hält nichts auf", async (t) => {
  const s = setupSoftware(t, { settings: { board: { agentenkonto: "my-agent" } }, github: { board: true } });
  const first = await ensure(s.ctx(s.dir), "demo");
  assert.match(first.satz, /^super-board 3\.3\.0 ist im Projekt demo eingerichtet\./u);
  assert.equal(first.fehlt, null);
  assert.deepEqual(await ensure(s.ctx(s.dir), "demo"), { satz: "super-board ist dafür eingerichtet.", fehlt: null });
  const broken = setupSoftware(t, { sha: "0".repeat(64) });
  const answer = await ensure(broken.ctx(broken.dir), "demo");
  assert.match(answer.satz, /noch nicht eingerichtet: .*Prüfsumme.*harness software einrichten --projekt demo/u);
});

test("„software anleitung“ nennt das Original: erst das im Projekt, sonst eine Kopie der festen Fassung", async (t) => {
  const s = setupSoftware(t, { github: { board: true } });
  const outside = await original(s.ctx(), "/grilling");
  assert.equal(outside.ausProjekt, false);
  assert.match(fs.readFileSync(outside.datei, "utf8"), /name: grilling/u);
  assert.ok(outside.datei.startsWith(path.join(s.h.harness, "runtime")));
  const loads = s.loads.length;
  await original(s.ctx(), "grilling");
  assert.equal(s.loads.length, loads, "nur einmal geladen");
  write(path.join(s.dir, ".claude", "skills", "grilling", "SKILL.md"), "eigene Fassung\n");
  assert.deepEqual([(await original(s.ctx(s.dir), "grilling")).ausProjekt, text(s.dir, ".claude/skills/grilling/SKILL.md")], [true, "eigene Fassung\n"]);
  await assert.rejects(original(s.ctx(), "gibtesnicht"), (error) => error.code === "SKILL_UNBEKANNT");
  await assert.rejects(original(s.ctx(), "../x"), (error) => error.code === "SKILL_FEHLT");
});

test("Im Lauf hat jeder Agent seine Karte von selbst, obwohl sie für das Agentenkonto beansprucht ist, und gibt sie am Ende wieder frei", async (t) => {
  const s = await ready(t);
  const all = () => store.cardsOf(store.read(s.h.harness, "s-1")).map(({ nummer, agent, typ }) => [nummer, agent, typ]);
  for (const nummer of [1, 2]) s.github.issues.get(nummer).zustaendige = ["my-agent"];
  await assert.rejects(startCard({ ...s.ctx, agent: "a-1", agentType: "rootwork-harness:bauer" }, { card: { projekt: "demo", nummer: 1 } }), { code: "FREMDE_KARTE" }, "ohne Lauf bleibt sie fremd");
  assert.deepEqual(Object.keys((await s.go(cards(1, 2))).extra), ["1", "2"]);

  // Wie ihn die Hülle startet (models/workflow.mjs): Die erste Zeile nennt Karte und Rolle; gelesen wird sie beim ersten Werkzeug.
  const transcript = path.join(s.h.base, "protokoll", "s-1.jsonl");
  write(transcript, "");
  const log = (id, prompt) => write(path.join(transcript.replace(/\.jsonl$/u, ""), "subagents", "workflows", "wf_1", `agent-${id}.jsonl`), `${JSON.stringify({ type: "user", message: { role: "user", content: prompt } })}\n`);
  log("a-1", "Karte #1, Rolle bauer.\nYou are the build lane.");
  log("a-2", "Karte #2, Rolle tester.\nYou are the qa lane.");
  log("a-3", "Read GitHub issue #1 and classify it.");
  const event = (name, id, more = {}) => s.h.hook({ hook_event_name: name, session_id: "s-1", transcript_path: transcript, agent_id: id, agent_type: "workflow-subagent", ...more }, { cwd: s.dir });
  const read = (id) => event("PreToolUse", id, { tool_name: "Read", tool_input: { file_path: path.join(s.dir, "README.md") } });
  for (const id of ["a-1", "a-2", "a-3"]) read(id);
  assert.deepEqual(all().sort(), [[1, "a-1", "bauer"], [2, "a-2", "tester"]]);
  assert.deepEqual(store.read(s.h.harness, "s-1").lauf.begonnen?.toSorted(), [1, 2]);

  // Beginnen darf er trotzdem; Spalten und Kommentare schreibt im Lauf super-board selbst.
  const calls = s.github.calls.length;
  const begun = await startCard({ ...s.ctx, agent: "a-1", agentType: "rootwork-harness:bauer" }, { card: { projekt: "demo", nummer: 1 } });
  assert.deepEqual([begun.nummer, begun.spalte], [1, "Ready"]);
  assert.deepEqual(s.github.calls.slice(calls).filter((call) => /comment|edit|mutation/iu.test(JSON.stringify(call))), []);
  assert.equal((await tickStep({ ...s.ctx, agent: "a-1", agentType: "rootwork-harness:bauer" }, { projekt: "demo", nummer: 1, schritt: 1, belege: [{ was: "Liste steht sortiert", wo: "in der App" }] })).offen, 1);

  event("SubagentStop", "a-1");
  assert.deepEqual(all(), [[2, "a-2", "tester"]]);
});

test("Meldet sich ein Agent des ersten Laufs erst, wenn die Sitzung schon einen zweiten gestartet hat, bekommt er trotzdem seine Karte", async (t) => {
  const s = await ready(t);
  const other = second(s, "s-1");
  await s.go(cards(1));
  await other.go(cards(1));
  const transcript = path.join(s.h.base, "protokoll", "s-1.jsonl");
  write(transcript, "");
  const start = (id, dir) => {
    write(path.join(transcript.replace(/\.jsonl$/u, ""), "subagents", "workflows", "wf_1", `agent-${id}.jsonl`), `${JSON.stringify({ type: "user", message: { role: "user", content: "Karte #1, Rolle bauer.\nYou are the build lane." } })}\n`);
    s.h.hook({ hook_event_name: "PreToolUse", session_id: "s-1", transcript_path: transcript, agent_id: id, agent_type: "workflow-subagent", tool_name: "Read", tool_input: { file_path: path.join(dir, "README.md") } }, { cwd: dir });
  };
  start("a-spaet", s.dir);
  start("a-neu", other.dir);
  const runs = store.runsOf(store.read(s.h.harness, "s-1"));
  const mine = Object.fromEntries(store.cardsOf(store.read(s.h.harness, "s-1")).map((card) => [card.agent, card.projekt]));
  assert.deepEqual(mine, { "a-spaet": runs[1].projekt, "a-neu": runs[0].projekt });
});

test("Eine Karte außerhalb des Laufs bleibt fremd, auch wenn sie dasselbe Agentenkonto hat", async (t) => {
  const s = await ready(t);
  for (const nummer of [1, 3]) s.github.issues.get(nummer).zustaendige = ["my-agent"];
  await s.go(cards(1));
  await assert.rejects(startCard({ ...s.ctx, agent: "a-1", agentType: "rootwork-harness:bauer" }, { card: { projekt: "demo", nummer: 3 } }), { code: "FREMDE_KARTE" });
  await assert.rejects(tickStep({ ...s.ctx, agent: "a-1" }, { projekt: "demo", nummer: 3, schritt: 1, belege: [{ was: "Liste steht sortiert", wo: "in der App" }] }), { code: "FREMDE_KARTE" });
});

test("Karten ohne Code: keine Code-Kopie und kein Pull Request; Karten mit Code bekommen den Zusatz nicht", async (t) => {
  const s = await ready(t, { settings: { projekte: { demo: { zweigeHochladen: true } } } });
  s.github.issues.get(2).labels = ["weg:software"];
  const { extra } = await s.go(cards(1, 2));
  // Mit Code bekommt nur der Prüfer einen Satz: Im Lauf kann er keine eigenen Helfer starten (docs/testlauf-ohne-code.md).
  assert.deepEqual(Object.keys(extra[2]), ["pruefer"]);
  assert.match(extra[2].pruefer, /Adversarial mode/u);
  assert.deepEqual(Object.keys(extra[1]), ["bauer", "tester", "pruefer", "vorpruefung"]);
  assert.match(extra[1].bauer, /Keine Code-Kopie, kein Zweig, kein Pull Request/u);
  assert.match(extra[1].pruefer, /harness karte abschliessen/u);
  assert.match(extra[1].pruefer, /das entscheidet der Mensch\. Vorher fragen: Geld, Hochladen auf main, Veröffentlichen, Datenbank im Netz\.$/u);
});

test("Eine Karte auf dem Software-Weg startet nicht, solange ihr Zweig nicht hochgeladen werden darf; sonst läge sie danach in Blocked", async (t) => {
  const s = await ready(t, { settings: { projekte: { demo: { zweigeHochladen: false } } } });
  s.github.issues.get(2).labels = ["weg:software"];
  const { block } = await s.go(cards(1, 2));
  assert.match(block, /^Angehalten: Karte 2 läuft auf dem Software-Weg, und dort lädt jede Karte ihren eigenen Zweig hoch \(nie main\)/u);
  assert.match(block, /Erlauben kann es nur der Mensch.*zweigeHochladen.*--projekt demo/u);
  assert.deepEqual(Object.keys((await s.go(cards(1))).extra), ["1"], "ohne sie läuft der Rest");
});
