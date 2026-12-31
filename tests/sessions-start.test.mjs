// Was eine Sitzung und ihre Agenten vom Harness erfahren: die Startfrage, ihre Rolle, den geltenden Weg, Änderungen in laufenden Sitzungen und neue Notizen.
// Gemessen über den echten Hook (hook.mjs); wo GitHub dazugehört, mit dem Ersatz aus cards-helpers.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readOwn, setField } from "../mod/core/lib/settings.mjs";
import { handle as message } from "../mod/core/rules/news.mjs";
import { handle as sessionStart } from "../mod/core/rules/session-start.mjs";
import { ROUTER_SENTENCE, roleText, rules } from "../mod/core/rules/text.mjs";
import { list } from "../mod/core/sessions/index.mjs";
import { asks, kindOf, setKind } from "../mod/core/sessions/kind.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards, superBoard } from "./cards-helpers.mjs";
import { protocol, said as spoken } from "./guards-helpers.mjs";
import { asSaid, BLOCK, EACH, source, unset, write } from "./helpers.mjs";

const text = (answer) => answer?.hookSpecificOutput?.additionalContext ?? "";
const plain = (value) => value.replaceAll("\r\n", "\n");
const role = (type) => asSaid(plain(fs.readFileSync(path.join(source, "agents", `${type}.md`), "utf8")).split("---\n").slice(2).join("---\n").trim());
const has = (long, part) => plain(long).includes(plain(part));
/** Ohne den Satz zum Model Router: Er fehlt auf dem einfachen Weg (dort ist der Router aus) und wo super-board die Agenten selbst startet (Schalter „subagenten“ an). */
const unrated = (words) => words.replace(` ${ROUTER_SENTENCE}`, "");

/** Der Harness aus cards-helpers.mjs mit den Agentendateien, einem zweiten Projekt und kurzen Namen für die Hooks. */
function setup(t, options) {
  const s = cards(t, options);
  fs.cpSync(path.join(source, "agents"), path.join(s.plugin, "agents"), { recursive: true });
  fs.mkdirSync(path.join(s.harness, "user-projects", "beta", ".git"), { recursive: true });
  const at = (event) => (extra = {}, cwd = s.harness) => text(s.hook({ hook_event_name: event, ...extra }, { cwd }));
  const start = at("SessionStart");
  return {
    ...s, start: (extra, cwd) => start({ source: "startup", ...extra }, cwd), say: at("UserPromptSubmit"), agent: at("SubagentStart"),
    /** Eine Wahl, die an der Sitzung vorbei gespeichert wird, wie es das Fenster tut: Claude hört davon erst mit der nächsten Nachricht. */
    choose: (art, projekt) => setKind(Object.assign(s.ctx({ cwd: s.harness }), { person: true }), { art, projekt }),
    /** Der Satz des Menschen im Protokoll dieser Sitzung. */
    sagt: (satz, id = "s-1") => store.update(s.harness, id, (record) => { record.transcript = protocol(path.join(s.base, `wort-${id}.jsonl`), spoken(satz)); }),
  };
}

// ---------- Die Startfrage ----------

test("Die erste Nachricht sagt Claude, dass er zuerst fragt; ab der zweiten nur noch, dass die Antwort fehlt; danach nichts mehr", async (t) => {
  const s = setup(t);
  // Beim Start weiß noch niemand, ob ein Mensch die erste Nachricht schreibt oder eine andere Sitzung.
  assert.doesNotMatch(s.start({}, s.dir), /was für eine Sitzung|AskUserQuestion/u);
  const said = s.say({ prompt: "Hallo" }, s.dir);
  assert.match(said, /Noch bevor du etwas anderes tust, frag den Menschen einmal mit AskUserQuestion/u);
  for (const name of ["Neues Projekt", "Bestehendes Projekt", "Recherche", "Direkt"]) assert.match(said, new RegExp(`^- ${name}: .+\\.\\r?$`, "mu"));
  assert.match(said, /Biete zuerst an: alpha \(Empfehlung: der Ordner dieser Sitzung\), beta\./u);
  assert.match(said, /harness sitzung art <neu\|bestehend\|recherche\|direkt> --projekt <Name>.*harness karte beginnen <Nummer>/u);
  assert.match(said, /Nennt die erste Nachricht Art oder Projekt schon wörtlich, speichere das, ohne zu fragen/u);
  assert.match(said, /Nach dem Arbeitsweg fragst du nie/u);
  for (const again of [s.say({ prompt: "Weiter" }, s.dir), s.start({ source: "compact" }, s.dir)]) {
    assert.match(again, /Es fehlt noch die Antwort, was für eine Sitzung das ist/u);
    assert.doesNotMatch(again, /AskUserQuestion/u);
  }
  await s.run(["sitzung", "art", "bestehend", "--projekt", "alpha"]);
  assert.doesNotMatch(s.say({ prompt: "Weiter" }, s.dir) + s.start({ source: "compact" }, s.dir), /was für eine Sitzung|AskUserQuestion/u);
});

test("Im Ordner des Harness stehen die zuletzt benutzten Projekte vorne", async (t) => {
  const s = setup(t);
  await store.update(s.harness, "s-frueher", (record) => { record.projekt = "beta"; });
  assert.match(s.say({ prompt: "Hallo" }), /Biete zuerst an: beta, alpha\./u);
});

test("Nicht gefragt wird in Untersitzungen, Agenten, Läufen ohne Bedienung und mit abgeschalteter Frage", async (t) => {
  const s = setup(t);
  assert.doesNotMatch(s.say({ prompt: "Prüf Karte 3.\n\nAgententyp: Prüfer" }), /AskUserQuestion/u);
  assert.doesNotMatch(s.say({ session_id: "s-2", prompt: "Sieh nach.\n\nAgententyp: Bauer (vom Harness gesetzt)" }), /AskUserQuestion/u);
  assert.doesNotMatch(s.agent({ agent_id: "a-1", agent_type: "general-purpose" }), /AskUserQuestion/u);
  assert.doesNotMatch(s.start({ session_id: "s-3", source: "compact", agent_id: "a-1", agent_type: "general-purpose" }), /AskUserQuestion/u);
  s.env.CLAUDE_CODE_SESSION_ATTENDED = "0";
  assert.doesNotMatch(s.start({ session_id: "s-4" }) + s.say({ session_id: "s-4", prompt: "Hallo" }), /AskUserQuestion/u);
  delete s.env.CLAUDE_CODE_SESSION_ATTENDED;
  await setField(s.harness, { ebene: "profil", feld: "startfrage", wert: false });
  assert.doesNotMatch(s.start({ session_id: "s-5" }) + s.say({ session_id: "s-5", prompt: "Hallo" }), /AskUserQuestion/u);
});

test("Arbeitet die Sitzung schon an einer Karte, wird sie still auf „bestehend“ mit dem Projekt der Karte gestellt", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "einfach" } } } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--projekt", "alpha"], { cwd: s.harness });
  assert.deepEqual(kindOf(s.ctx({ cwd: s.harness })), { art: "bestehend", projekt: "alpha" });
  // Eine Sitzung, die ihre Karte vor dieser Fassung begonnen hat: beim nächsten Start oder der nächsten Nachricht.
  for (const [id, tell] of [["s-alt", (extra) => s.start({ ...extra, source: "resume" })], ["s-alt2", (extra) => s.say({ ...extra, prompt: "Weiter" })]]) {
    await store.update(s.harness, id, (record) => { record.karten = store.read(s.harness, "s-1").karten; });
    assert.equal(asks(s.ctx({ cwd: s.harness, sitzung: id }), store.read(s.harness, id)), false);
    const said = tell({ session_id: id });
    assert.doesNotMatch(said, /AskUserQuestion/u);
    assert.match(said, /Hier gilt der einfache Weg \(eingestellt für das Projekt alpha\)/u, "die Einstellungen des Projekts gelten im selben Aufruf");
    assert.deepEqual(kindOf(s.ctx({ cwd: s.harness, sitzung: id })), { art: "bestehend", projekt: "alpha" });
  }
});

test("Eine Untersitzung im Ordner des Harness folgt dem Projekt der Karte, die sie beginnt", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "software" } } } });
  superBoard(s.dir);
  await s.run(s.karte());
  await s.frei();
  s.say({ session_id: "s-unter", prompt: "Bau Karte 1 in alpha.\n\nAgententyp: Bauer" });
  await s.run(["karte", "beginnen", "1", "--projekt", "alpha"], { cwd: s.harness, sitzung: "s-unter" });
  assert.deepEqual(kindOf(s.ctx({ cwd: s.harness, sitzung: "s-unter" })), { art: null, projekt: "alpha" });
  assert.match((await s.run(["einstellung", "zeigen", "--feld", "arbeitsweg"], { cwd: s.harness, sitzung: "s-unter" })).satz, /software \(eingestellt für das Projekt alpha\)/u);
});

test("Ist die Wahl woanders gespeichert (im Fenster), fragt Claude nicht mehr und erfährt sie mit der nächsten Nachricht, samt den Einstellungen des Projekts", async (t) => {
  const s = setup(t, { settings: { profile: [{ id: "kunde", name: "Kunde", dienste: {} }], projekte: { alpha: { arbeitsweg: "einfach", profil: "kunde", agenten: { bauer: { modell: "opus" } } } } } });
  s.start();
  s.say({ prompt: "Hallo" });
  await s.choose("bestehend", "alpha");
  const said = s.say({ prompt: "Weiter" });
  assert.match(said, /Für das Projekt alpha ist außerdem eingestellt: profil kunde, agenten\.bauer\.modell opus\. Die Konten seines Zugangs-Profils gelten erst, wenn die Sitzung neu startet\./u);
  assert.match(said, /Ab jetzt in dieser Sitzung: gewählt ist „Bestehendes Projekt“, alpha; es gilt der einfache Weg \(eingestellt für das Projekt alpha\), .+; deine Rolle ist Sitzung statt Orchestrator\./u);
  assert.ok(has(said, roleText("sitzung", unset)));
  assert.doesNotMatch(said, /was für eine Sitzung/u);
  assert.equal(s.say({ prompt: "Weiter" }), unrated(EACH), "einmal gesagt genügt");
});

test("„sitzung art direkt --karte“ beginnt gleich die Karte; geht das nicht, sagt der Fehler, was schon gespeichert ist", async (t) => {
  const s = setup(t);
  await s.run(s.karte());
  await s.frei();
  await s.sagt("Direkt, Karte 1");
  await assert.rejects(s.run(["sitzung", "art", "direkt", "--projekt", "alpha", "--karte", "7"]), /Gespeichert ist „Direkt: alpha“, die Karte ist aber nicht begonnen\. /u);
  const done = await s.run(["sitzung", "art", "direkt", "--projekt", "alpha", "--karte", "1"], { cwd: s.harness });
  assert.match(done.satz, /^Direkt: alpha\. Erledige Karte 1 mit allen Unterpunkten\./u);
  assert.equal(store.ownCard(store.read(s.harness, "s-1")).nummer, 1);
  assert.equal(readOwn(s.harness).sitzungen["s-1"].arbeitsweg, "direkt");
  await assert.rejects(s.run(["sitzung", "art", "bestehend", "--projekt", "alpha", "--karte", "1"]), /nur bei „direkt“/u);
  await assert.rejects(s.run(["sitzung", "art", "recherche", "--sitzung", "gibt-es-nicht"]), /Die Sitzung „gibt-es-nicht“ gibt es nicht/u);
});

test("Beantwortet Claude die Frage selbst, sagt ihm der Befehl gleich, was jetzt gilt; die nächste Nachricht wiederholt es nicht", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "einfach" } } } });
  s.start();
  s.say({ prompt: "Hallo" });
  const done = await s.run(["sitzung", "art", "bestehend", "--projekt", "alpha"], { cwd: s.harness });
  assert.match(done.text, /es gilt der einfache Weg \(eingestellt für das Projekt alpha\)/u);
  assert.ok(has(done.text, roleText("sitzung", unset)));
  assert.equal(s.say({ prompt: "Weiter" }), unrated(EACH));
  const other = await s.run(["sitzung", "art", "bestehend", "--projekt", "beta"]);
  assert.match(other.satz, /liegt aber im Ordner von alpha.*Wechsle in den Ordner von beta/u, "im Projektordner gelten dessen Einstellungen, das wird gesagt");
});

// ---------- Die Rolle ----------

test("Eine Sitzung des Menschen erfährt mit der ersten Nachricht und nach dem Zusammenfassen ihre Rolle: Orchestrator auf dem Board, sonst die Sitzung", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  assert.ok(!has(s.start(), role("orchestrator")), "beim Start ist die Rolle noch offen");
  for (const said of [s.say({ prompt: "Hallo" }), s.start({ source: "compact" })]) {
    assert.ok(has(said, role("orchestrator")));
    assert.doesNotMatch(said, /^name: orchestrator/mu, "ohne den Kopf der Datei");
  }
  await setField(s.harness, { ebene: "profil", feld: "arbeitsweg", wert: "einfach" });
  s.start({ session_id: "s-2" });
  for (const said of [s.say({ session_id: "s-2", prompt: "Hallo" }), s.start({ source: "compact" })]) assert.ok(has(said, roleText("sitzung", unset)));
  assert.match(roleText("sitzung", unset), /Karte zuerst.*einfachen Weg.*direkten Weg/su);
});

test("Ein Lauf ohne Bedienung ist kein Orchestrator: Er tut, was sein Auftrag sagt", (t) => {
  const s = setup(t);
  s.env.CLAUDE_CODE_SESSION_ATTENDED = "0";
  const said = s.start() + s.say({ prompt: "Hallo" });
  assert.ok(!has(said, role("orchestrator")) && !/deine Rolle/u.test(said));
  assert.ok(has(s.say({ session_id: "s-2", prompt: "Agententyp: Tester" }), role("tester")), "nennt der Auftrag eine Rolle, gilt sie");
});

test("Eine Untersitzung bekommt mit der ersten Nachricht den Text ihrer Rolle, auch nach dem Zusammenfassen", (t) => {
  const s = setup(t);
  assert.ok(!has(s.start(), role("orchestrator")), "eine falsche Rolle hört sie auch vorher nicht");
  const first = s.say({ prompt: "Prüf Karte 3.\n\nAgententyp: Prüfer" });
  assert.match(first, /deine Rolle ist Prüfer\./u);
  assert.ok(has(first, role("pruefer")));
  assert.equal(store.read(s.harness, "s-1").auftrag, "Agententyp: Prüfer", "gemerkt wird nur die Zeile, nicht der Auftrag");
  assert.equal(s.say({ prompt: "Weiter" }), EACH);
  const again = s.start({ source: "compact" });
  assert.ok(has(again, role("pruefer")));
  assert.ok(!has(again, role("orchestrator")));
});

test("Hat der Harness eine Rolle nur eingesetzt, nennt er sie und sagt dazu, dass der Auftrag zählt: Wer nur lesen soll, ändert nichts", (t) => {
  const s = setup(t);
  for (const [type, name] of [["bauer", "Bauer"], ["pruefer", "Prüfer"], ["tester", "Tester"]]) {
    const said = s.say({ session_id: `s-${type}`, prompt: `Sieh dir das an.\n\nAgententyp: ${name} (vom Harness gesetzt)` });
    assert.match(said, new RegExp(`In deinem Auftrag stand keine Rolle; „${name}“ hat der Harness nur eingesetzt.*Sollst du lesen, antworten oder prüfen, änderst du nichts.*Passt „${name}“, gilt:`, "su"));
    assert.ok(has(said, role(type)));
    if (type !== "bauer") assert.doesNotMatch(said, /„Bauer“/u, "eine zweite Rolle verwirrt nur");
  }
});

test("Eine Untersitzung, die nur lesen oder recherchieren soll, ist Helfer für genau diesen Auftrag: keine Startfrage, kein Orchestrator, auch nach dem Zusammenfassen", async (t) => {
  const s = setup(t);
  for (const [id, prompt] of [["s-lesen", "Lies die Datei README.md und nenn mir die Überschrift."], ["s-suche", "Recherchiere, welche Bibliotheken es dafür gibt."]]) {
    // Der Auftrag geht den echten Weg: Der Harness setzt die Rolle ein, wenn eine Sitzung die Untersitzung startet.
    const given = s.hook({ hook_event_name: "PreToolUse", tool_name: "mcp__ccd_session__start_session", tool_input: { prompt } }).hookSpecificOutput.updatedInput.prompt;
    const said = s.start({ session_id: id }) + s.say({ session_id: id, prompt: given }) + s.start({ session_id: id, source: "compact" });
    assert.match(said, /Du bist Helfer für genau einen Auftrag.*Ändere nichts, was dort nicht ausdrücklich verlangt ist/su);
    assert.match(said, /deine Rolle ist Helfer für diesen Auftrag\./u);
    assert.doesNotMatch(said, /was für eine Sitzung|AskUserQuestion/u);
    assert.ok(!has(said, role("orchestrator")) && !has(said, roleText("sitzung", unset)));
    assert.equal(store.read(s.harness, id).auftrag, "Agententyp: Sitzung (vom Harness gesetzt)");
    assert.equal(s.say({ session_id: id, prompt: "Weiter" }), EACH, "einmal gesagt genügt");
  }
});

test("Auf „Direkt“ hört eine Sitzung nur einen Weg: Sie erledigt auch eine Karte mit einem anderen Etikett selbst, und das Etikett sagt nur, wie getestet und geprüft wird", async (t) => {
  const s = setup(t);
  await s.run(s.karte(["--weg", "software"]));
  await s.frei();
  s.start();
  await s.sagt("Direkt");
  const chosen = await s.run(["sitzung", "art", "direkt", "--projekt", "alpha"], { cwd: s.harness });
  assert.match(chosen.text, /es gilt der direkte Weg.*Das gilt auch für eine Karte mit einem Etikett weg:…/u);
  const started = await s.run(["karte", "beginnen", "1", "--projekt", "alpha"], { cwd: s.harness });
  assert.match(started.satz, /\. Direkter Weg, getestet und geprüft nach: Software-Weg\./u);
  assert.match((await s.run(["karte", "zeigen", "1", "--projekt", "alpha"], { cwd: s.harness })).text, /^Weg: Direkter Weg, getestet und geprüft nach: Software-Weg$/mu, "wer nachsieht, liest dasselbe");
  const eingestellt = async () => (await s.run(["einstellung", "zeigen", "--feld", "arbeitsweg"], { cwd: s.harness })).satz;
  assert.doesNotMatch(await eingestellt(), /An Karte/u);
  const said = s.start({ source: "compact" });
  assert.match(said, /Hier gilt der direkte Weg .*Das gilt auch für eine Karte mit einem Etikett weg:…; das Etikett sagt dann nur, wie sie getestet und geprüft wird/u);
  assert.doesNotMatch(said, /gilt für sie das Etikett/u);
  // Ohne diese Wahl geht das Etikett vor, wie bisher; wer sie zurücknimmt, erfährt auch das.
  await setField(s.harness, { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: null });
  await store.update(s.harness, "s-1", (record) => { record.karten[0].weg = "software"; });
  assert.match(await eingestellt(), /erweitert \(eingestellt .*\)\. An Karte 1 gilt aber: Software-Weg \(Etikett\)$/u);
  assert.match(s.say({ prompt: "Weiter" }), /Trägt eine Karte ein Etikett weg:…, gilt für sie das Etikett/u);
  assert.match(s.start({ session_id: "s-2" }), /Trägt eine Karte ein Etikett weg:…, gilt für sie das Etikett/u);
});

test("Agenten erfahren Weg, Projekt und Karte; ein allgemeiner Agent wird zum Agenten seiner Rolle, einer, der nur liest, bekommt nur die Regeln dafür", async (t) => {
  const s = setup(t, { settings: { harness: { subagenten: true }, projekte: { alpha: { arbeitsweg: "software" } } } });
  superBoard(s.dir);
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--projekt", "alpha"], { cwd: s.harness });
  const place = "Hier gilt der Software-Weg (eingestellt für das Projekt alpha). Projekt: alpha. Karte der Sitzung: 1, Liste sortieren.";
  const own = s.agent({ agent_id: "a-1", agent_type: "rootwork-harness:bauer" });
  assert.ok(own.startsWith(unrated(BLOCK)) && own.includes(place) && own.includes(rules("checkers.md")));
  assert.ok(!has(own, role("bauer")));
  for (const kind of ["Explore", "Plan", "web-fetch"]) assert.equal(s.agent({ agent_id: "a-2", agent_type: kind }), `${rules("readers.md")}\n\n${place}`);

  // Der Agent des Harness bringt den Text seiner Rolle selbst mit; darum steht er nicht noch einmal im Auftrag.
  const launch = (subagent_type, prompt) => { const given = { subagent_type, prompt }; const next = s.hook({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: given })?.hookSpecificOutput?.updatedInput ?? given; return [next.subagent_type, next.prompt]; };
  const task = "Teste Karte 1.\nAgententyp: Tester";
  assert.deepEqual(launch("general-purpose", task), ["rootwork-harness:tester", task]);
  assert.deepEqual(launch("rootwork-harness:tester", task), ["rootwork-harness:tester", task]);
  assert.deepEqual(launch("Explore", "Sieh nach.\nAgententyp: Tester"), ["Explore", "Sieh nach.\nAgententyp: Tester"]);
  // Für die Rolle „Sitzung“ gibt es keinen eigenen Agenten: Dort kommt der Text in den Auftrag.
  const [kind, prompt] = launch("general-purpose", "Antworte.\nAgententyp: Sitzung");
  assert.equal(kind, "general-purpose");
  assert.ok(prompt.startsWith("Antworte.\nAgententyp: Sitzung\n\n") && has(prompt, roleText("sitzung", unset)), prompt);
});

test("Ein Agent, den ein Workflow startet, bekommt seine Rolle vor seinem ersten Werkzeug, und nur einmal", (t) => {
  const s = setup(t);
  const transcript = path.join(s.base, "p", "s-1.jsonl");
  const agent = (id, content) => write(path.join(s.base, "p", "s-1", "subagents", "workflows", "wf_1", `agent-${id}.jsonl`), `${JSON.stringify({ type: "user", isSidechain: true, message: { role: "user", content } })}\n`);
  agent("a1", "Prüf Karte 3.\nAgententyp: Prüfer");
  agent("a2", "Sieh nach.");
  agent("a3", `Agententyp: Prüfer\n\n${role("pruefer")}`);
  const use = (agent_id, agent_type = "workflow-subagent") => text(s.hook({ hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: "a.txt" }, transcript_path: transcript, agent_id, agent_type }));
  assert.ok(has(use("a1"), role("pruefer")));
  assert.equal(use("a1"), "");
  assert.equal(use("a2"), "");
  assert.equal(use("a3"), "", "steht der Text schon im Auftrag, kommt er nicht noch einmal");
});

test("Fasst Claude den Verlauf eines allgemeinen Agenten zusammen, bekommt der seine Rolle aus seinem Protokoll wieder", (t) => {
  const s = setup(t);
  const transcript = path.join(s.base, "p", "s-1.jsonl");
  write(path.join(s.base, "p", "s-1", "subagents", "workflows", "wf_1", "agent-a7.jsonl"), `${JSON.stringify({ type: "user", isSidechain: true, message: { role: "user", content: "Agententyp: Prüfer" } })}\n`);
  const said = s.start({ source: "compact", transcript_path: transcript, agent_id: "a7", agent_type: "workflow-subagent" });
  assert.ok(said.startsWith(BLOCK) && has(said, role("pruefer")));
  assert.ok(!has(said, role("orchestrator")));
});

// ---------- Änderungen in laufenden Sitzungen ----------

test("Ein umgestellter Weg kommt mit der nächsten Nachricht an, mit dem Text der neuen Rolle", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  s.start({}, s.dir);
  s.say({ prompt: "Hallo" }, s.dir);
  assert.equal(s.say({ prompt: "Weiter" }, s.dir), EACH);
  await setField(s.harness, { ebene: "projekt", id: "alpha", feld: "arbeitsweg", wert: "software" });
  const same = s.say({ prompt: "Weiter" }, s.dir);
  assert.match(same, /Ab jetzt in dieser Sitzung: es gilt der Software-Weg \(eingestellt für das Projekt alpha\), super-board baut den Code[^;]*\.$/mu);
  assert.doesNotMatch(same, /deine Rolle/u, "die Rolle ist gleich geblieben");
  await setField(s.harness, { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: "einfach" });
  const other = s.say({ prompt: "Weiter" }, s.dir);
  assert.match(other, /es gilt der einfache Weg \(eingestellt für diese Sitzung\), .*; deine Rolle ist Sitzung statt Orchestrator\./u);
  assert.ok(has(other, roleText("sitzung", unset)));
  assert.equal(s.say({ prompt: "Weiter" }, s.dir), unrated(EACH));
});

test("Eine Sitzung, die schon lief, als der Harness kam, erfährt mit der nächsten Nachricht alles", (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  const said = s.say({ prompt: "Hallo" });
  assert.match(said, /Hier gilt der erweiterte Weg/u);
  assert.ok(has(said, role("orchestrator")));
});

test("Ein neues Etikett an der eigenen Karte kommt mit der nächsten Nachricht an; ohne Netz bleibt, was zuletzt gesagt wurde", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  const say = async () => (await message({}, s.ctx()))?.context ?? "";
  assert.match(await say(), /Hier gilt der erweiterte Weg \(Etikett an Karte 1\)/u);
  assert.equal(await say(), "");
  await setField(s.harness, { ebene: "projekt", id: "alpha", feld: "arbeitsweg", wert: "software" });
  assert.match(await say(), /^Ab jetzt in dieser Sitzung: gewählt ist der Software-Weg \(eingestellt für das Projekt alpha\), an Karte 1 gilt aber weiter ihr Etikett weg:erweitert\.$/u);
  s.github.issues.get(1).labels = ["weg:einfach"];
  await store.update(s.harness, "s-1", (record) => { if (record.stand) record.stand.zeit = 0; });
  assert.match(await say(), /es gilt der einfache Weg \(Etikett an Karte 1\), .*; deine Rolle ist Sitzung statt Orchestrator\./u);
  assert.equal(list(s.ctx())[0].typ, "sitzung", "die Liste und das Fenster nennen dieselbe Rolle");
  await store.update(s.harness, "s-1", (record) => { delete record.stand; });
  s.github.offline = true;
  assert.equal(await say(), "", "nicht zu lesen heißt nicht: das Etikett ist weg");
  s.github.offline = false;
  await setKind(Object.assign(s.ctx(), { person: true }), { art: "direkt", projekt: "alpha" });
  assert.match(await say(), /gewählt ist „Direkt“, alpha; es gilt der direkte Weg \(eingestellt für diese Sitzung\)/u, "was der Mensch für diese Sitzung wählt, erledigt sie selbst");
});

test("Hängt GitHub, wartet eine Nachricht höchstens „fristen.karteSek“, und der Hook endet dann auch wirklich", async (t) => {
  const s = setup(t, { settings: { startfrage: false, fristen: { karteSek: 1 } } });
  await store.update(s.harness, "s-1", (record) => { record.karten = [{ projekt: "alpha", repo: "acme/alpha", nummer: 1, titel: "Liste", agent: null, typ: "orchestrator", seit: 1 }]; });
  const ctx = s.ctx();
  let asked = 0;
  ctx.gh = () => { asked += 1; return new Promise(() => {}); };
  let begin = Date.now();
  assert.match((await message({}, ctx)).context, /Hier gilt der erweiterte Weg/u);
  assert.equal(asked, 1);
  assert.ok(Date.now() - begin < 5000, `${Date.now() - begin} ms`);
  // Das Programm, auf das niemand mehr wartet, hält den Hook sonst offen; hier tut das eine Uhr von 20 Sekunden.
  const busy = write(path.join(s.base, "busy.cjs"), "setTimeout(() => {}, 20000);\n");
  s.env.NODE_OPTIONS = `--require "${busy.replaceAll("\\", "/")}"`;
  begin = Date.now();
  assert.ok(s.agent({ agent_id: "a-1", agent_type: "Explore" }).startsWith(rules("readers.md")));
  assert.ok(Date.now() - begin < 10000, `${Date.now() - begin} ms`);
});

// ---------- Notizen ----------

test("Beim Start steht da, dass andere etwas an die eigene Karte geschrieben haben: wie viel und von wem, nie der Inhalt, und nur einmal", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1"]);
  // Die Uhr des Ersatz-GitHub steht auf dem 21.12.2026.
  await store.update(s.harness, "s-1", (record) => { record.karten[0].seit = 1; });
  const start = async () => (await sessionStart({ source: "resume" }, s.ctx())).context;
  await s.run(["karte", "notiz", "1", "Meine eigene Notiz"]);
  assert.doesNotMatch(await start(), /neue Notiz/u);
  await s.run(["karte", "notiz", "1", "NUR-AUF-DER-KARTE", "--typ", "tester"], { sitzung: "s-2" });
  s.github.comment(1, "Bitte denk an den Rand.", "mensch");
  const said = await start();
  assert.match(said, /An Karte 1 stehen 2 neue Notizen von anderen, die letzte vom .+ \(mensch\)\. Lies sie, bevor du weitermachst: „harness karte zeigen 1“\./u);
  assert.doesNotMatch(said, /NUR-AUF-DER-KARTE|denk an den Rand/u);
  assert.doesNotMatch(await start(), /neue Notiz/u);
  await s.run(["karte", "notiz", "1", "Noch eine", "--typ", "tester"], { sitzung: "s-2" });
  assert.match(await start(), /An Karte 1 steht eine neue Notiz von anderen, die letzte vom .+ \(Tester\)/u);
});

test("Wer eine Karte beginnt, erfährt in der Antwort die Notizen, die schon daran stehen, höchstens „board.notizen“; der nächste Start wiederholt sie nicht", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  await s.run(s.karte());
  await s.frei();
  assert.doesNotMatch((await s.run(["karte", "beginnen", "1"], { sitzung: "s-9" })).text ?? "", /Notiz/u, "ohne Notizen steht da nichts");
  await s.run(["karte", "notiz", "1", "Der Farbwert ist blau, bitte nicht ändern.", "--typ", "tester"], { sitzung: "s-2" });
  s.github.comment(1, "Bitte denk an den Rand.", "mensch");
  const text = (await s.run(["karte", "beginnen", "1"])).text;
  assert.match(text, /^An Karte 1 stehen schon 2 Notizen, die neueste zuletzt:\n— Tester, .+: Der Farbwert ist blau, bitte nicht ändern\.\n— mensch, .+: Bitte denk an den Rand\.$/mu);
  await store.update(s.harness, "s-1", (record) => { record.karten[0].seit = Date.now(); });
  assert.doesNotMatch((await sessionStart({ source: "resume" }, s.ctx())).context, /neue Notiz/u);
  await s.run(["einstellung", "setzen", "--feld", "board.notizen", "--wert", "1"]);
  await s.sagt("Direkt", "s-3");
  const short = (await s.run(["sitzung", "art", "direkt", "--projekt", "alpha", "--karte", "1"], { sitzung: "s-3" })).text;
  assert.match(short, /An Karte 1 stehen schon mehrere Notizen; hier ist die neueste, die übrigen stehen unter https:\/\/github\.com\/acme\/alpha\/issues\/1:\n— mensch, /u);
  assert.doesNotMatch(short, /Farbwert/u);
});

test("Arbeiten zwei laufende Sitzungen an derselben Karte, erfährt es die zweite beim Beginnen und die erste mit ihrer nächsten Nachricht; angehalten wird keine", async (t) => {
  const s = setup(t, { settings: { startfrage: false } });
  await s.run(s.karte());
  await s.frei();
  const begin = (sitzung) => s.run(["karte", "beginnen", "1", "--projekt", "alpha", "--typ", "bauer"], { sitzung });
  const say = async (sitzung) => (await message({}, s.ctx({ sitzung })))?.context ?? "";
  const both = /An Karte 1 arbeitet noch eine andere laufende Sitzung: .+ \(Bauer, seit .+\)\. Gehört ihr nicht zum selben Auftrag, frag den Menschen, welche Sitzung weitermacht, bevor du etwas änderst/u;
  write(path.join(s.base, "bau1.jsonl"), `${JSON.stringify({ type: "custom-title", customTitle: "Liste bauen" })}\n`);
  await store.update(s.harness, "s-bau1", (record) => { record.transcript = path.join(s.base, "bau1.jsonl"); });
  assert.doesNotMatch((await begin("s-bau1")).text ?? "", /andere laufende Sitzung/u);
  await say("s-bau1");
  const second = await begin("s-bau2");
  assert.match(second.text, both);
  assert.match(second.text, /„Liste bauen“/u, "beim Titel, den der Mensch in der App sieht");
  assert.doesNotMatch(await say("s-bau2"), /andere laufende Sitzung/u, "das weiß sie schon");
  const told = await say("s-bau1");
  assert.match(told, both);
  assert.match(told, /: Sitzung s-bau2 \(/u);
  assert.doesNotMatch(await say("s-bau1"), /andere laufende Sitzung/u, "einmal gesagt genügt");
  const rows = (await s.run(["sitzung", "liste"], { sitzung: "s-bau2" })).text.split("\n");
  assert.deepEqual([...rows].sort(), ["Bauer: #1 Liste sortieren (Bauer, alpha), „Liste bauen“", "Bauer: #1 Liste sortieren (Bauer, alpha), diese Sitzung"].sort());
  // Ist die andere zu Ende, wird sie nicht mehr genannt; beginnt sie die Karte neu, schon.
  s.hook({ hook_event_name: "SessionEnd", session_id: "s-bau2" });
  assert.doesNotMatch(await say("s-bau1") + ((await begin("s-bau1")).text ?? ""), /andere laufende Sitzung/u);
  await begin("s-bau2");
  assert.match(await say("s-bau1"), both);
});

test("Ein Projekt in anderer Großschreibung ist dasselbe: Die Antwort nennt seine Einstellungen, und eine Karte wird unter seinem richtigen Namen begonnen", async (t) => {
  const s = setup(t, { settings: { projekte: { alpha: { arbeitsweg: "einfach", agenten: { bauer: { modell: "claude-haiku" } } } } } });
  s.start();
  s.say({ prompt: "Hallo" });
  const done = await s.run(["sitzung", "art", "bestehend", "--projekt", "ALPHA"], { cwd: s.harness });
  assert.match(done.satz, /^Bestehendes Projekt: alpha\./u);
  assert.match(done.text, /gewählt ist „Bestehendes Projekt“, alpha; es gilt der einfache Weg \(eingestellt für das Projekt alpha\)/u);
  assert.match(done.text, /Für das Projekt alpha ist außerdem eingestellt: agenten\.bauer\.modell claude-haiku/u);
  assert.equal(s.say({ prompt: "Weiter" }), unrated(EACH), "die nächste Nachricht hat nichts zu berichtigen");
  await s.run(s.karte());
  await s.frei();
  await s.run(["karte", "beginnen", "1", "--projekt", "Alpha"], { cwd: s.harness, sitzung: "s-2" });
  assert.equal(store.ownCard(store.read(s.harness, "s-2")).projekt, "alpha");
  assert.equal(kindOf(s.ctx({ cwd: s.harness, sitzung: "s-2" })).projekt, "alpha");
});

test("Eine Konzeptdatei im Projekt nennt der Harness nirgends, auch wenn die alte Einstellung dazu noch in der Datei steht", async (t) => {
  const s = setup(t, { settings: { startfrage: false, regeln: { konzept: ["PLAN.md"] } } });
  for (const file of [["PLAN.md"], ["KONZEPT.md"], ["docs", "konzept", "KONZEPT.md"]]) {
    write(path.join(s.dir, ...file), "# Konzept\n");
    write(path.join(s.harness, ...file), "# Konzept\n");
  }
  const said = [s.start({}, s.dir), s.say({ prompt: "Weiter" }, s.dir), s.start({ source: "compact" }, s.dir), s.start()];
  await s.choose("bestehend", "alpha");
  said.push(s.say({ prompt: "Weiter" }));
  for (const text of said) assert.doesNotMatch(text, /konzept|PLAN\.md/iu);
  assert.match(said.at(-1), /das Projekt ist alpha|alpha/u);
});
