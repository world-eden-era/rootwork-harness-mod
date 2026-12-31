// Die Texte für die Agenten richten sich nach den vier Schaltern (Owner: „Die neuen Schalter gibt es, aber die Regeltexte sagen weiter ‚frag beim Hauptzweig‘, auch wenn du den Schalter anstellst.“).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { RELEASE_SWITCHES } from "../mod/core/lib/defaults.mjs";
import { readSettings, setField } from "../mod/core/lib/settings.mjs";
import { AUTO_SENTENCE, roleText, SWITCH_SENTENCE } from "../mod/core/rules/text.mjs";
import { makeHarness, source, write } from "./helpers.mjs";

/** Wie jeder Schalter heißt, solange gefragt wird (`ask`), und wie, wenn er an ist (`free`). */
const WORDS = {
  nachMain: { ask: "Hochladen auf main", free: "Hochladen auf main" },
  liveStellen: { ask: "Veröffentlichen", free: "Live stellen und Veröffentlichen" },
  datenbankNetz: { ask: "Datenbank im Netz", free: "Datenbank im Netz" },
  geldZugaenge: { ask: "Geld", free: "Kaufen" },
};
const ROLES = ["sitzung", "bauer", "orchestrator", "pruefer"];
const FREE = "Eingestellt, also immer ohne Rückfrage: ";

const context = (answer) => answer?.hookSpecificOutput?.additionalContext ?? "";
/** Die Regel zum Fragen, geteilt in das, wonach gefragt wird, und das, was ohne Rückfrage geht. */
function ruleParts(block) {
  const line = block.split(/\r?\n/u).find((entry) => entry.includes("frag nur bei"));
  assert.ok(line, block);
  const [asked, free = ""] = line.slice(line.indexOf("frag nur bei")).split(FREE);
  return { asked, free };
}
/** Dasselbe für den Text einer Rolle. */
const roleParts = (text) => ({ asked: /Vorher fragen: ([^.]*)\./u.exec(text)?.[1] ?? "", free: new RegExp(`${FREE}([^.]*)\\.`, "u").exec(text)?.[1] ?? "" });

function setup(t, settings = {}) {
  const h = makeHarness(t, { settings: { startfrage: false, ...settings } });
  const dir = path.join(h.harness, "user-projects", "app");
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const ctx = () => ({ harness: h.harness, cwd: dir, env: h.env, settings: readSettings(h.harness), session: "s-1", project: "app", pluginRoot: h.plugin });
  return {
    ...h, dir, ctx,
    say: () => context(h.hook({ hook_event_name: "UserPromptSubmit", prompt: "Weiter" }, { cwd: dir })),
    set: (ebene, feld, wert, id = ebene === "projekt" ? "app" : ebene === "sitzung" ? "s-1" : undefined) => setField(h.harness, { ebene, id, feld, wert }),
  };
}

for (const feld of RELEASE_SWITCHES) {
  test(`Schalter ${feld}: aus fragt, an geht ohne Rückfrage, in der Regel und in jeder ausgegebenen Rolle`, async (t) => {
    const s = setup(t);
    const { ask, free } = WORDS[feld];
    const check = (on) => {
      const rule = ruleParts(s.say());
      assert.equal(rule.asked.includes(ask), !on, `Regel, gefragt: ${rule.asked}`);
      assert.equal(rule.free.includes(free), on, `Regel, ohne Rückfrage: ${rule.free}`);
      for (const rolle of ROLES) {
        const text = roleText(rolle, s.ctx());
        assert.ok(!text.includes(SWITCH_SENTENCE), rolle);
        const parts = roleParts(text);
        assert.equal(parts.asked.includes(ask), !on, `${rolle}, gefragt: ${parts.asked}`);
        assert.equal(parts.free.includes(free), on, `${rolle}, ohne Rückfrage: ${parts.free}`);
        // Die drei anderen stehen weiter auf aus.
        for (const other of RELEASE_SWITCHES.filter((name) => name !== feld)) assert.ok(parts.asked.includes(WORDS[other].ask), `${rolle}: ${other}`);
      }
    };
    check(false);
    // Umgestellt mitten in der Sitzung: Schon die nächste Nachricht sagt es.
    await s.set("profil", feld, true);
    check(true);
    await s.set("profil", feld, false);
    check(false);
  });
}

test("Profil an, Projekt aus, Sitzung an: Der Text folgt dem untersten gesetzten Wert, und wieder zurück nach oben", async (t) => {
  const s = setup(t, { profile: [{ id: "privat", name: "Privat" }], harness: { profil: "privat" } });
  const free = () => ruleParts(s.say()).free.includes(WORDS.nachMain.free);
  const role = () => roleParts(roleText("sitzung", s.ctx())).free.includes(WORDS.nachMain.free);
  const steps = [["profil", true, true, "privat"], ["projekt", false, false], ["sitzung", true, true], ["sitzung", null, false], ["projekt", null, true]];
  for (const [ebene, wert, expected, id] of steps) {
    await s.set(ebene, "nachMain", wert, id);
    assert.equal(free(), expected, `${ebene} ${wert}: Regel`);
    assert.equal(role(), expected, `${ebene} ${wert}: Rolle`);
  }
});

test("Alles aus: Gefragt wird nach demselben wie bisher; alles an: Von den Schaltern bleibt keine Rückfrage", async (t) => {
  const s = setup(t);
  const off = ruleParts(s.say());
  assert.equal(off.asked, "frag nur bei Geld, Zugängen, Hochladen auf main, Veröffentlichen, Datenbank im Netz, Löschen auf GitHub, geschützten Daten, Schritten ohne Rückweg, der Wahl des Arbeitswegs oder einem unklaren Ziel.");
  assert.equal(off.free, "");
  for (const feld of RELEASE_SWITCHES) await s.set("profil", feld, true);
  const on = ruleParts(s.say());
  assert.equal(on.asked, "frag nur bei Zugängen, Löschen auf GitHub, geschützten Daten, Schritten ohne Rückweg, der Wahl des Arbeitswegs oder einem unklaren Ziel. ");
  assert.equal(on.free, "Kaufen, Hochladen auf main, Live stellen und Veröffentlichen, Datenbank im Netz.");
  assert.doesNotMatch(roleText("bauer", s.ctx()), /Vorher fragen/u);
});

test("Löschen auf GitHub folgt seiner eigenen Einstellung; nur „aus“ nimmt die Rückfrage weg", async (t) => {
  const s = setup(t);
  for (const [wert, free] of [["hinweis", false], ["aus", true], ["sperre", false]]) {
    await s.set("profil", "sperren.loeschschutz", wert);
    const rule = ruleParts(s.say());
    assert.equal(rule.asked.includes("Löschen auf GitHub"), !free, wert);
    assert.equal(rule.free.includes("Löschen auf GitHub"), free, wert);
  }
});

test("Beim Start der Sitzung und beim Start eines Agenten steht, was gilt", async (t) => {
  const s = setup(t);
  await setField(s.harness, { ebene: "profil", feld: "arbeitsweg", wert: "einfach" });
  await s.set("projekt", "nachMain", true);
  // Die Rolle kommt mit der ersten Nachricht: Vorher weiß der Harness nicht, wer schreibt.
  s.hook({ hook_event_name: "SessionStart", source: "startup" }, { cwd: s.dir });
  const start = s.say();
  assert.match(start, new RegExp(`Du bist die Sitzung des Menschen.*${FREE}Hochladen auf main\\.`, "su"));
  const agent = context(s.hook({ hook_event_name: "SubagentStart", agent_id: "a-1", agent_type: "workflow-subagent" }, { cwd: s.dir }));
  assert.ok(ruleParts(agent).free.includes("Hochladen auf main"), agent);
});

// ---------- Feste Texte ----------

const FIXED = ["agents", "skills", path.join("core", "rules"), path.join("core", "software", "zusatz")]
  .flatMap((dir) => fs.readdirSync(path.join(source, dir), { recursive: true }).map(String).filter((file) => file.endsWith(".md")).map((file) => path.join(dir, file)));
const sentences = (file) => fs.readFileSync(path.join(source, file), "utf8").replaceAll(SWITCH_SENTENCE, "").split(/(?<=[.!?:;])\s|\r?\n/u);
/** Sagt ein Satz, dass ein Mensch gefragt wird oder entscheidet, und nennt er eine Sache, die einen Schalter hat? */
const ASKS = /(?<![\p{L}-])(?:frag\p{L}*|Ja|Wort\p{L}*|Mensch\p{L}*)(?![\p{L}-])/u;
const SWITCHED = /(?<![\p{L}-])main(?![\p{L}-])|Hauptzweig|[Vv]eröffentlich|[Ll]ive|Datenbank|(?<![\p{L}])[Kk]auf|Geld|zusammenführ|zusammengeführt/u;
/** Keine Frage nach einem Schalter: hier entscheidet der Mensch, ob es überhaupt gewollt ist, oder super-board wartet (software/config.mjs). */
const OTHER = ["**Veröffentlichen:** Nur wenn der Mensch es will.", "in einem Lauf legt super-board sie mit seiner Bitte an den Menschen in Blocked."];

test("Kein Regeltext, Agent oder Skill verlangt fest eine Rückfrage zu etwas, das einen Schalter hat", () => {
  assert.ok(FIXED.length > 15, `nur ${FIXED.length} Texte gefunden`);
  const found = FIXED.flatMap((file) => sentences(file).filter((line) => ASKS.test(line) && SWITCHED.test(line) && !OTHER.some((known) => line.includes(known) || known.includes(line.trim().replace(/^- /u, "")))).map((line) => `${file}: ${line.trim()}`));
  // block.md nennt die Sachen nicht mehr selbst; was dort gefragt wird, setzt der Harness ein.
  assert.deepEqual(found, []);
});

test("Der Satz zu den Schaltern steht überall gleich, und wo er steht, wird er beim Ausgeben ersetzt", () => {
  const with_ = FIXED.filter((file) => fs.readFileSync(path.join(source, file), "utf8").includes(SWITCH_SENTENCE)).map((file) => file.replaceAll("\\", "/")).sort();
  assert.deepEqual(with_, [
    "agents/bauer.md", "agents/orchestrator.md", "agents/pruefer.md", "core/rules/sitzung.md", "core/software/zusatz/pruefer.md", "skills/arbeitsweg/SKILL.md",
    "skills/board-abarbeiten/SKILL.md", "skills/projekt-anlegen/SKILL.md", "skills/roadmap/SKILL.md", "skills/sichern/SKILL.md",
  ]);
});

test("Der Satz zum Auto-Modus steht in den Texten überall gleich, und kein Text sagt fest, wer nach Ready zieht", () => {
  const files = [...FIXED, path.join("core", "software", "files", "issue-tracker.md")];
  const text = (file) => fs.readFileSync(path.join(source, file), "utf8");
  assert.deepEqual(files.filter((file) => text(file).includes(AUTO_SENTENCE)).map((file) => file.replaceAll("\\", "/")).sort(), [
    "agents/orchestrator.md", "agents/planer.md", "core/software/files/issue-tracker.md", "skills/arbeitsweg/SKILL.md", "skills/board-abarbeiten/SKILL.md",
  ]);
  for (const file of files) assert.doesNotMatch(text(file), /zieht (?:sie )?der Mensch|der Mensch sie nach Ready|Blocked liegt, legst du dem Menschen/u, file);
});
