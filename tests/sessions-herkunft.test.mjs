// Eine Sitzung, die aus einer anderen entstanden ist (Seitenchat, Abzweigung), übernimmt deren Projekt und Art; dort entfällt die Startfrage.
// Gemessen über den echten Hook (hook.mjs). Die Protokolle sind so aufgebaut, wie Claude sie schreibt (sessions/kind.mjs, originOf).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readSettings } from "../mod/core/lib/settings.mjs";
import { kindOf, originOf, setKind } from "../mod/core/sessions/kind.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards } from "./cards-helpers.mjs";
import { source, write } from "./helpers.mjs";

const context = (answer) => answer?.hookSpecificOutput?.additionalContext ?? "";
const ASKED = /was für eine Sitzung|AskUserQuestion/u;

const line = (sessionId, extra = {}) => JSON.stringify({ type: "user", sessionId, message: { role: "user", content: "Hallo" }, ...extra });
/** Zeilen ohne Kennung stehen auch dazwischen. */
const lines = (...entries) => [JSON.stringify({ type: "file-history-snapshot" }), ...entries, ""].join("\n");

function setup(t, options) {
  const s = cards(t, options);
  fs.cpSync(path.join(source, "agents"), path.join(s.plugin, "agents"), { recursive: true });
  fs.mkdirSync(path.join(s.harness, "user-projects", "beta", ".git"), { recursive: true });
  const transcript = (name, ...entries) => write(path.join(s.base, `${name}.jsonl`), lines(...entries));
  const event = (name, extra) => context(s.hook({ hook_event_name: name, ...extra }, { cwd: s.harness }));
  /** Wie die App einen Seitenchat öffnet: eine Kopie mit der Kennung der Vorlage, dann „resume“. */
  const fork = (id, from, source = "resume") => {
    const file = transcript(id, line(from), line(from));
    return { file, said: event("SessionStart", { session_id: id, source, transcript_path: file }) };
  };
  const say = (id, file, prompt = "Und jetzt?") => event("UserPromptSubmit", { session_id: id, prompt, transcript_path: file });
  const choose = (id, art, projekt) => setKind(Object.assign(s.ctx({ cwd: s.harness, sitzung: id }), { person: true }), { art, projekt });
  const chosen = (id) => kindOf({ settings: readSettings(s.harness) }, id);
  return { ...s, transcript, event, fork, say, choose, chosen };
}

test("Die Vorlage steht im Protokoll: bei einer Kopie ihre Kennung am Anfang, bei /branch in forkedFrom; sonst nirgends", (t) => {
  const s = setup(t);
  const of = (name, ...entries) => originOf(s.transcript(name, ...entries), "kind");
  assert.equal(of("kopie", line("vater"), line("vater")), "vater", "beim Start stehen nur die kopierten Zeilen da");
  assert.equal(of("weiter", line("vater"), line("kind"), line("kind")), "vater");
  assert.equal(of("enkel", line("opa"), line("vater"), line("kind")), "vater", "die Vorlage ist die letzte vor den eigenen Zeilen");
  assert.equal(of("branch", line("kind", { forkedFrom: { sessionId: "vater" } })), "vater");
  assert.equal(of("eigene", line("kind"), line("kind")), null);
  // Fremde Kennungen nach eigenen Zeilen oder mitten im Inhalt machen keine Herkunft.
  assert.equal(of("spaeter", line("kind"), line("fremd")), null);
  assert.equal(of("inhalt", line("kind", { message: { role: "user", content: '{"sessionId":"fremd"}' } })), null);
  assert.equal(of("leer"), null);
  assert.equal(originOf(path.join(s.base, "gibtesnicht.jsonl"), "kind"), null);
});

test("Ein Seitenchat hat Projekt und Art seiner Ausgangssitzung, und die Frage kommt nicht", async (t) => {
  const s = setup(t);
  await s.choose("vater", "bestehend", "beta");
  const { file, said } = s.fork("kind", "vater");
  assert.match(said, /Für diese Sitzung ist gewählt: „Bestehendes Projekt“, beta\./u);
  assert.doesNotMatch(said, ASKED);
  assert.deepEqual(s.chosen("kind"), { art: "bestehend", projekt: "beta" });
  assert.equal(store.read(s.harness, "kind").projekt, "beta");
  assert.doesNotMatch(s.say("kind", file), ASKED);
  // Auch die Kopie einer Kopie, und jede Art.
  await s.choose("sucher", "recherche");
  assert.doesNotMatch(s.fork("s-kind", "sucher").said, ASKED);
  assert.deepEqual(s.chosen("s-kind"), { art: "recherche", projekt: null });
  assert.doesNotMatch(s.fork("enkel", "kind").said, ASKED);
  assert.deepEqual(s.chosen("enkel"), { art: "bestehend", projekt: "beta" });
});

test("Eine neu geöffnete Sitzung wird weiter genau einmal gefragt", async (t) => {
  const s = setup(t);
  await s.choose("vater", "bestehend", "beta");
  const file = path.join(s.base, "neu.jsonl");
  assert.doesNotMatch(s.event("SessionStart", { session_id: "neu", source: "startup", transcript_path: file }), ASKED);
  assert.match(s.say("neu", file, "Hallo"), /Noch bevor du etwas anderes tust.*AskUserQuestion/u);
  assert.doesNotMatch(s.say("neu", file), /AskUserQuestion/u);
  assert.deepEqual(s.chosen("neu"), { art: null, projekt: null });
});

test("Lässt sich die Herkunft nicht feststellen, bleibt alles wie heute", async (t) => {
  const s = setup(t);
  await s.choose("vater", "bestehend", "beta");
  // `claude --fork-session`: beim Start noch kein Protokoll, später nur eigene Kennungen.
  const file = path.join(s.base, "ab.jsonl");
  s.event("SessionStart", { session_id: "ab", source: "fork", transcript_path: file });
  assert.match(s.say("ab", file, "Hallo"), /AskUserQuestion/u);
  assert.deepEqual(s.chosen("ab"), { art: null, projekt: null });
  // Eine Vorlage, für die selbst nichts gewählt ist: Es gibt nichts zu übernehmen, und es entsteht kein Eintrag.
  const { file: copy, said } = s.fork("waise", "unbekannt");
  assert.deepEqual(s.chosen("waise"), { art: null, projekt: null });
  assert.doesNotMatch(said, /Für diese Sitzung ist gewählt/u);
  assert.match(s.say("waise", copy), /Noch bevor du etwas anderes tust|Es fehlt noch die Antwort/u);
});

test("Was in der entstandenen Sitzung selbst gewählt wird, gilt; die Ausgangssitzung ändert sich nicht", async (t) => {
  const s = setup(t);
  await s.choose("vater", "bestehend", "beta");
  const { file } = s.fork("kind", "vater");
  await s.choose("kind", "bestehend", "alpha");
  assert.deepEqual(s.chosen("vater"), { art: "bestehend", projekt: "beta" });
  // Ein späterer Start derselben Sitzung übernimmt nicht noch einmal.
  s.event("SessionStart", { session_id: "kind", source: "resume", transcript_path: file });
  assert.deepEqual(s.chosen("kind"), { art: "bestehend", projekt: "alpha" });
  s.event("SessionStart", { session_id: "kind", source: "compact", transcript_path: file });
  assert.deepEqual(s.chosen("kind"), { art: "bestehend", projekt: "alpha" });
});

test("Der direkte Weg wird nicht mit übernommen", async (t) => {
  const s = setup(t);
  await s.choose("vater", "direkt", "alpha");
  const { said } = s.fork("kind", "vater");
  assert.doesNotMatch(said, ASKED);
  assert.doesNotMatch(said, /der direkte Weg/u);
  assert.deepEqual(s.chosen("kind"), { art: "bestehend", projekt: "alpha" });
  assert.equal(readSettings(s.harness).sitzungen.kind.arbeitsweg ?? null, null);
  assert.equal(readSettings(s.harness).sitzungen.vater.arbeitsweg, "direkt");
});

test("Die Konten des übernommenen Projekts gelten schon beim Start", async (t) => {
  const s = setup(t, { settings: { profile: [{ id: "p", name: "Beta-Profil", dienste: {} }], projekte: { beta: { profil: "p" } } } });
  await s.choose("vater", "bestehend", "beta");
  assert.match(s.fork("kind", "vater").said, /Zugangs-Profil dieser Sitzung: Beta-Profil\./u);
});
