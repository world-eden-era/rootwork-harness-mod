// Auto-Modus: Was darunter nicht eigens gewählt ist, darf der Orchestrator selbst. Eine Frage aus Blocked geht nur mit der Antwort an der Karte weiter, und „Alles anhalten“ geht vor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { effective, readSettings, setField } from "../mod/core/lib/settings.mjs";
import { roleText } from "../mod/core/rules/text.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup } from "./cards-helpers.mjs";
import { said } from "./guards-helpers.mjs";
import { hooked } from "./hook-helpers.mjs";

const fails = (promise, code, text = /./u) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, text); return true; });
const ANSWER = ["--frage", "Welche Farbe bekommt der Knopf?", "--moeglichkeiten", "blau oder grün", "--antwort", "blau", "--grund", "Alle anderen Knöpfe sind blau."];

/** Karte 1 auf dem erweiterten Weg (dort zieht ohne Auto-Modus nur der Mensch), in `spalte`. */
async function card(t, spalte = "Backlog", options = {}) {
  const s = setup(t, options);
  await s.run(s.karte());
  const issue = () => s.github.issues.get(1);
  const to = (column) => { issue().spalte = column; };
  to(spalte);
  const set = (ebene, feld, wert) => setField(s.harness, { ebene, id: { projekt: "alpha", sitzung: "s-1" }[ebene], feld, wert });
  const comments = () => issue().comments.map((id) => s.github.comments.get(id).body).join("\n");
  return { ...s, issue, to, set, comments };
}

test("Den Schalter „Auto-Modus“ stellt nur ein Mensch, und er gilt auf den drei Ebenen", async (t) => {
  const s = await card(t);
  await fails(s.run(["einstellung", "setzen", "--feld", "autoModus", "--wert", "an"]), "NUR_PERSON");
  const ready = () => s.run(["karte", "ready", "1"]);
  await fails(ready(), "NUR_PERSON");
  for (const [ebene, wert, on] of [["profil", true, true], ["projekt", false, false], ["sitzung", true, true], ["sitzung", null, false], ["projekt", null, true], ["profil", null, false]]) {
    await s.set(ebene, "autoModus", wert);
    s.to("Backlog");
    if (on) assert.equal((await ready()).ok, true, `${ebene}=${wert}`);
    else await fails(ready(), "NUR_PERSON");
  }
});

test("Was von Hand gewählt ist, gilt auch bei Auto-Modus an", async (t) => {
  const s = await card(t);
  await s.set("profil", "autoModus", true);
  const now = (feld) => { const { wert, folgt = false } = effective(readSettings(s.harness), { sitzung: "s-1", projekt: "alpha" }, feld); return [wert, folgt]; };
  assert.deepEqual(["ready", "fragenSelbst", "archivierenSelbst"].map(now), [["jeder", true], [true, true], [true, true]]);
  await s.set("profil", "ready", "person");
  await s.set("projekt", "fragenSelbst", false);
  await s.set("sitzung", "archivierenSelbst", false);
  assert.deepEqual(["ready", "fragenSelbst", "archivierenSelbst"].map(now), [["person", false], [false, false], [false, false]]);
  await fails(s.run(["karte", "ready", "1"]), "NUR_PERSON");
  const shown = await s.run(["einstellung", "zeigen", "--feld", "fragenSelbst"]);
  assert.match(shown.satz, /fragenSelbst: aus \(eingestellt für das Projekt alpha\)/u);
  await s.set("projekt", "fragenSelbst", null);
  assert.match((await s.run(["einstellung", "zeigen", "--feld", "fragenSelbst"])).satz, /fragenSelbst: an \(folgt dem Auto-Modus, eingestellt /u);
});

test("Fragen selbst beantworten: Aus Blocked geht die Karte nur mit der Antwort an ihr weiter, auch nach der letzten Runde mit Befund", async (t) => {
  const s = await card(t, "QA", { settings: { board: { runden: 1 } } });
  await s.set("profil", "autoModus", true);
  await s.run(["karte", "zurueck", "1", "--typ", "tester", "--befund", "Der Knopf hat keine Farbe."]);
  assert.equal(s.issue().spalte, "Blocked");

  await fails(s.run(["karte", "ready", "1"]), "ANTWORT_FEHLT", /--frage .* --antwort /u);
  await fails(s.run(["karte", "spalte", "1", "Backlog"]), "ANTWORT_FEHLT");
  await fails(s.run(["karte", "ready", "1", "--antwort", "blau"]), "ANTWORT_UNVOLLSTAENDIG", /--frage, --moeglichkeiten, --grund/u);
  await fails(s.run(["karte", "ready", "1", ...ANSWER, "--wort", "Mach alle Knöpfe blau.", "--datum", "30.12.2026"]), "WORT_UNBELEGT");
  const { bash } = hooked(s);
  const { field, id } = s.github.boards[0];
  const drag = `gh project item-edit --id IT_1 --project-id ${id} --field-id ${field.id} --single-select-option-id ${field.options.find((entry) => entry.name === "Ready").id}`;
  assert.match(await bash(drag) ?? "", /harness karte ready 1 --frage/u);
  assert.equal(s.issue().spalte, "Blocked");
  assert.doesNotMatch(s.comments(), /Entscheidung des Agenten/u);

  assert.equal((await s.run(["karte", "ready", "1", ...ANSWER])).ok, true);
  assert.equal(s.issue().spalte, "Ready");
  assert.match(s.comments(), /<!-- harness-notiz sitzung=s-1[^>]* entscheidung=agent -->\n## Entscheidung des Agenten\n\n- Frage: Welche Farbe bekommt der Knopf\?\n- Möglichkeiten: blau oder grün\n- Antwort: blau\n- Abgeleitet: Sitzung s-1 am \d\d\.\d\d\.\d{4}, \d\d:\d\d, ohne Wort des Owners selbst entschieden; Grund: Alle anderen Knöpfe sind blau\./u);

  // Stützt sich die Antwort auf Worte des Owners, müssen sie in einem Gespräch stehen.
  await s.say(said("Mach alle Knöpfe blau."));
  s.to("Blocked");
  assert.equal((await s.run(["karte", "ready", "1", ...ANSWER, "--wort", "Mach alle Knöpfe blau.", "--datum", "30.12.2026"])).ok, true);
  assert.match(s.comments(), /- Wort des Owners: „Mach alle Knöpfe blau\.“ \(30\.12\.2026\)\n- Abgeleitet: Sitzung s-1 am .+, aus diesen Worten; Grund: /u);
});

test("Fragen selbst beantworten aus: Die Frage bleibt beim Menschen, auch wenn der Auto-Modus sonst an ist", async (t) => {
  const s = await card(t, "Blocked");
  await fails(s.run(["karte", "ready", "1", ...ANSWER]), "NUR_PERSON");
  await s.set("profil", "autoModus", true);
  await s.set("sitzung", "fragenSelbst", false);
  await fails(s.run(["karte", "ready", "1", ...ANSWER]), "NUR_PERSON", /beantwortet hier der Mensch/u);
  // Weder der freie Zug nach Ready noch der Umweg über das Backlog.
  await fails(s.run(["karte", "ready", "1"]), "NUR_PERSON");
  await fails(s.run(["karte", "spalte", "1", "Backlog"]), "BLOCKIERT");
  assert.equal(s.issue().spalte, "Blocked");
  assert.equal((await s.run(["karte", "ready", "1"], { mensch: true })).ok, true);
});

test("Angehalten geht dem Auto-Modus vor: keine Karte nach Ready und keine aus Blocked", async (t) => {
  const s = await card(t);
  await s.set("profil", "autoModus", true);
  await store.update(s.harness, "s-1", (record) => { record.angehalten = Date.now(); });
  await fails(s.run(["karte", "ready", "1"]), "ANGEHALTEN");
  s.to("Blocked");
  await fails(s.run(["karte", "ready", "1", ...ANSWER]), "ANGEHALTEN");
  assert.equal(s.issue().spalte, "Blocked");
  assert.doesNotMatch(s.comments(), /Entscheidung des Agenten/u);
});

test("Auto-Modus an, Hauptzweig aus: Nach main geht nichts ohne Ja", async (t) => {
  const s = await card(t);
  await s.set("profil", "autoModus", true);
  assert.equal(effective(readSettings(s.harness), { sitzung: "s-1", projekt: "alpha" }, "nachMain").wert, false);
  assert.match(await hooked(s).bash("git push origin main") ?? "", /main/u);
});

test("Die Rolle Orchestrator nennt, was er gerade selbst darf", async (t) => {
  const s = await card(t);
  const text = () => roleText("orchestrator", s.ctx());
  assert.match(text(), /Nach Ready ziehen: auf dem erweiterten und dem Software-Weg tut das nur der Mensch.*Fragen aus Blocked: sie gehen an den Menschen\. Fertige Sitzungen archivieren: erst fragen\./u);
  await s.set("profil", "autoModus", true);
  assert.match(text(), /Nach Ready ziehen: der Orchestrator zieht selbst\. Fragen aus Blocked: der Orchestrator beantwortet sie selbst.*archivieren: ohne Rückfrage\./u);
});
