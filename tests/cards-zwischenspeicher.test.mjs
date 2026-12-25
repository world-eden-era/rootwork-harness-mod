// Viele Projekte, viele Fenster: Das Fenster liest nicht jede Minute jedes Board neu, zeigt aber nie einen Stand, den der Harness selbst schon überholt hat.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { due, outdated, remember, remembered } from "../mod/core/cards/cache.mjs";
import { listInWork } from "../mod/core/cards/index.mjs";
import { someOf } from "../mod/core/lib/names.mjs";
import { pool } from "../mod/core/lib/pool.mjs";
import { cards } from "../mod/core/window/commands.mjs";
import { HarnessError } from "../mod/core/lib/result.mjs";
import { setup } from "./cards-helpers.mjs";

const SEKUNDE = 1000;

/** Ein Harness mit `alpha` (dem Projekt der Sitzung) und so vielen weiteren Projekten, deren Repo alle dasselbe Ersatz-GitHub ist. */
function viele(t, anzahl) {
  const namen = Array.from({ length: anzahl }, (_, i) => `p${i}`);
  const s = setup(t, { settings: { projekte: Object.fromEntries(namen.map((id) => [id, {}])) } });
  for (const id of namen) fs.cpSync(path.join(s.harness, "user-projects", "alpha", ".git"), path.join(s.harness, "user-projects", id, ".git"), { recursive: true });
  return s;
}
const boards = (s) => s.github.calls.filter((call) => call.startsWith("api graphql")).length;

test("Das Fenster liest fremde Projekte einmal je Takt, das eigene jedes Mal; ein zweites Fenster nimmt, was das erste gelesen hat", async (t) => {
  const s = viele(t, 3);
  s.github.add({ titel: "In Arbeit", spalte: "Building" });
  await listInWork(s.ctx(), { gemerkt: true });
  const erst = boards(s);
  assert.equal(erst, 8, "vier Projekte, je Board und Karten");
  assert.equal((await listInWork(s.ctx(), { gemerkt: true })).karten.length, 1);
  assert.equal(boards(s) - erst, 2, "nur das eigene Projekt");
  // „karte liste“ fragt einmal und liest darum alles.
  const vorher = boards(s);
  await listInWork(s.ctx());
  assert.equal(boards(s) - vorher, 8);
});

test("Schreibt der Harness an einem Projekt, gilt dessen gemerkter Stand nicht mehr, auch nicht der, der währenddessen gelesen wurde", async (t) => {
  const s = viele(t, 1);
  const ctx = s.ctx();
  const filter = "status:Building";
  remember(ctx, "p0", filter, Date.now(), { stand: { karten: [], meldungen: [] } });
  assert.ok(remembered(ctx, "p0", filter));
  assert.equal(remembered(ctx, "p0", "status:QA"), null, "eine andere Frage");
  const begonnen = Date.now() - 1;
  outdated(s.harness, "p0");
  assert.equal(remembered(ctx, "p0", filter), null);
  remember(ctx, "p0", filter, begonnen, { stand: { karten: [], meldungen: [] } });
  assert.equal(remembered(ctx, "p0", filter), null, "vor dem Schreiben gelesen");
  // Über den Befehl: Die neue Karte steht beim nächsten Blick da.
  await listInWork(ctx, { gemerkt: true });
  await s.run([...s.karte(), "--projekt", "p0"]);
  assert.ok(due(ctx, ["alpha", "p0"], filter).has("p0"));
});

test("Bei hundert Projekten verteilt sich das Lesen: höchstens ein Fünftel der Grenze von GitHub, und wer lange nicht dran war, kommt sofort", (t) => {
  const s = viele(t, 0);
  const projekte = Array.from({ length: 100 }, (_, i) => `p${i}`);
  const ctx = s.ctx();
  ctx.settings.projekte = Object.fromEntries(projekte.map((id) => [id, {}]));
  const alle = ["alpha", ...projekte];
  assert.equal(due(ctx, alle, "f").size, 101, "noch nie gelesen");
  let jetzt = Date.now();
  for (const id of projekte) remember(ctx, id, "f", jetzt, { stand: { karten: [], meldungen: [] } });
  let gelesen = 0;
  for (let minute = 1; minute <= 60; minute += 1) {
    jetzt += 60 * SEKUNDE;
    for (const id of due(ctx, alle, "f", jetzt)) { gelesen += 1; if (id !== "alpha") remember(ctx, id, "f", jetzt, { stand: { karten: [], meldungen: [] } }); }
  }
  assert.ok(gelesen * 1.4 < 1100, `${gelesen} Projekte in einer Stunde`);
  for (const id of projekte) assert.ok(jetzt - remembered(ctx, id, "f").zeit < 20 * 60 * SEKUNDE, id);
  assert.equal(due(ctx, alle, "f", jetzt + 24 * 3600 * SEKUNDE).size, 101, "nach einem Tag alle");
});

test("Lassen sich viele Projekte aus demselben Grund nicht lesen, steht es einmal da; ist GitHub nicht zu erreichen, wartet nicht jedes noch einmal darauf", async (t) => {
  const s = viele(t, 20);
  const ctx = s.ctx();
  ctx.gh = async () => { throw new HarnessError("Deinem GitHub-Konto fehlt dafür das Recht.", "KEIN_RECHT"); };
  const { meldungen, unlesbar } = await listInWork(ctx);
  assert.deepEqual(meldungen, ["Die Karten von alpha, p0, p1, p2, p3 und 16 weitere lassen sich nicht lesen: Deinem GitHub-Konto fehlt dafür das Recht."]);
  assert.equal(unlesbar.length, 21);
  let versuche = 0;
  ctx.gh = async () => { versuche += 1; throw new HarnessError("GitHub ist gerade nicht erreichbar.", "KEIN_NETZ"); };
  assert.equal((await listInWork(ctx)).meldungen.length, 1);
  assert.ok(versuche <= 8, `${versuche} Versuche`);
});

test("Das Fenster bekommt von einer Karte nur, was es zeigt: die Zahl der Kommentare, nicht ihre Texte und nicht den Text der Auftragskarte", async (t) => {
  const s = viele(t, 0);
  const eltern = s.github.add({ titel: "Auftrag", body: "x".repeat(5000) });
  const nummer = s.github.add({ titel: "In Arbeit", spalte: "Building", eltern });
  s.github.comment(nummer, "y".repeat(5000));
  const { karten } = await cards(s.ctx());
  assert.equal(karten[0].kommentare.length, 1);
  assert.ok(JSON.stringify(karten).length < 1000, JSON.stringify(karten));
});

test("Helfer: höchstens so viele zugleich, das Ergebnis in der Reihenfolge der Liste; ein Satz nennt die ersten und zählt den Rest", async () => {
  let jetzt = 0;
  let hoechstens = 0;
  const ergebnis = await pool([5, 1, 4, 2, 3], 2, async (n) => {
    hoechstens = Math.max(hoechstens, (jetzt += 1));
    await new Promise((resolve) => setTimeout(resolve, n));
    jetzt -= 1;
    return n * 10;
  });
  assert.deepEqual(ergebnis, [50, 10, 40, 20, 30]);
  assert.equal(hoechstens, 2);
  assert.deepEqual(await pool([], 2, () => 1), []);
  assert.equal(someOf(["a", "b"]), "a, b");
  assert.equal(someOf(["a", "b", "c"], 2), "a, b, c");
  assert.equal(someOf(["a", "b", "c", "d"], 2), "a, b und 2 weitere");
});
