// Wer sich als Orchestrator einträgt („harness karte beginnen <Nummer> --typ orchestrator“), bleibt es auf jedem Weg (Owner: „DU BIST ORCHESTRATOR DU ARBIETEST NICHT“, „DAS IST IMMER SO“).
// Gemessen über den echten Hook (hook.mjs), mit dem Ersatz-GitHub aus cards-helpers.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { readCard } from "../mod/core/cards/index.mjs";
import { setField } from "../mod/core/lib/settings.mjs";
import { current, list } from "../mod/core/sessions/index.mjs";
import * as store from "../mod/core/sessions/store.mjs";
import { setup as cards, superBoard } from "./cards-helpers.mjs";
import { asSaid, source } from "./helpers.mjs";

const plain = (value) => value.replaceAll("\r\n", "\n");
const role = (type) => asSaid(plain(fs.readFileSync(path.join(source, "agents", `${type}.md`), "utf8")).split("---\n").slice(2).join("---\n").trim());
const has = (long, part) => plain(long).includes(plain(part));
const text = (answer) => answer?.hookSpecificOutput?.additionalContext ?? "";
/** Sätze, die der Sitzung sagen, sie solle die Arbeit selbst tun. */
const SELBST = /Du erledigst die Arbeit selbst|du erledigst die Arbeit an einer Karte|arbeitest sie ab|Erledige Karte/u;

function setup(t) {
  const s = cards(t, { settings: { startfrage: false } });
  fs.cpSync(path.join(source, "agents"), path.join(s.plugin, "agents"), { recursive: true });
  superBoard(s.dir);
  const at = (event) => (extra = {}) => text(s.hook({ hook_event_name: event, ...extra }, { cwd: s.dir }));
  const start = at("SessionStart");
  const wrote = s.say;
  return {
    ...s, wrote, start: (begin = "startup", extra = {}) => start({ source: begin, ...extra }), say: at("UserPromptSubmit"), end: at("SessionEnd"),
    /** Die Karte 1, angelegt und freigegeben, bevor der Weg der Sitzung feststeht. */
    async ready() {
      await s.run(s.karte());
      await s.frei();
    },
    /** Was an der Karte steht: im Statuskommentar auf GitHub und so, wie das Fenster die Karte zeigt. */
    async onCard(session = "s-1") {
      const card = await readCard(s.ctx({ sitzung: session }), { projekt: "alpha", nummer: 1 });
      return { status: s.github.statusComments(1).at(-1).body, fenster: card.agententyp };
    },
  };
}

const way = (s, weg) => setField(s.harness, weg === "direkt" ? { ebene: "sitzung", id: "s-1", feld: "arbeitsweg", wert: weg } : { ebene: "profil", feld: "arbeitsweg", wert: weg });

for (const weg of ["direkt", "einfach", "erweitert", "software"]) {
  test(`Weg ${weg}: Wer sich als Orchestrator einträgt, bleibt es, auch nach dem Zusammenfassen, dem Neustart und dem Ende der Karte`, async (t) => {
    const s = setup(t);
    await s.ready();
    await way(s, weg);
    s.start();
    s.say({ prompt: "Hallo" });
    await s.run(["karte", "beginnen", "1", "--typ", "orchestrator"]);
    const after = s.say({ prompt: "Weiter" });
    assert.doesNotMatch(after, SELBST);
    if (weg === "direkt" || weg === "einfach") assert.match(after, /deine Rolle ist Orchestrator statt Sitzung\./u);

    const card = await s.onCard();
    assert.match(card.status, /\*\*Orchestrator\*\* · läuft/u, "an der Karte auf GitHub");
    assert.equal(card.fenster, "orchestrator", "an der Karte im Fenster");

    const still = async (when) => {
      for (const said of [s.start("compact"), s.start("resume")]) {
        assert.ok(has(said, role("orchestrator")), `${when}: der Text des Orchestrators`);
        assert.doesNotMatch(said, SELBST, when);
      }
      assert.equal(list(s.ctx())[0].typ, "orchestrator", when);
    };
    await still("an der Karte");
    assert.equal((await current(s.ctx())).typ, "orchestrator");
    s.end();
    await still("nach dem Neustart");
    await store.update(s.harness, "s-1", (record) => store.closeCard(record, { projekt: "alpha", repo: "acme/alpha", nummer: 1 }));
    await still("nach dem Ende der Karte");
    assert.doesNotMatch(s.say({ prompt: "Weiter" }), /deine Rolle ist/u);
  });
}

test("Ohne Eintrag bleibt alles wie bisher: auf dem einfachen Weg ist die Sitzung eine Sitzung, auf dem Board Orchestrator", async (t) => {
  const s = setup(t);
  await s.ready();
  await way(s, "einfach");
  s.start();
  s.say({ prompt: "Hallo" });
  await s.run(["karte", "beginnen", "1"]);
  const said = s.start("compact");
  assert.match(said, /Du bist die Sitzung des Menschen: Du erledigst die Arbeit selbst/u);
  assert.match(said, /du klärst mit dem Menschen den Auftrag/u);
  assert.equal((await s.onCard()).fenster, null);
  await way(s, "erweitert");
  assert.ok(has(s.start("compact"), role("orchestrator")), "das Board macht sie zum Orchestrator");
  await way(s, "einfach");
  assert.match(s.start("compact"), /Du erledigst die Arbeit selbst/u, "und das bleibt nicht stehen");
});

test("Ohne Eintrag steht an einer Karte mit dem Etikett weg:einfach im Fenster keine Rolle, auch wenn der Harness ein Board führt", async (t) => {
  const s = setup(t);
  await s.ready();
  s.github.issues.get(1).labels = ["weg:einfach"];
  s.start();
  s.say({ prompt: "Hallo" });
  await s.run(["karte", "beginnen", "1"]);
  assert.equal((await s.onCard()).fenster, null);
  // Erst das Lesen der Karte merkt sich ihr Etikett für die Rolle.
  await current(s.ctx());
  assert.equal(list(s.ctx())[0].typ, "sitzung");
});

test("Eingetragen bleibt eingetragen: Nennt der Orchestrator an einer anderen Karte einen anderen Typ, steht der dort, seine Rolle bleibt", async (t) => {
  const s = setup(t);
  await s.ready();
  await way(s, "einfach");
  await s.run(s.karte(), { mensch: true });
  await s.frei(2);
  s.start();
  s.say({ prompt: "Hallo" });
  await s.run(["karte", "beginnen", "1", "--typ", "orchestrator"]);
  await s.run(["karte", "beginnen", "2", "--typ", "planer"]);
  assert.match(s.github.statusComments(2).at(-1).body, /\*\*Planer\*\*/u);
  for (const said of [s.start("compact"), s.start("resume")]) assert.ok(has(said, role("orchestrator")) && !has(said, role("planer")));
  await s.run(["karte", "beginnen", "2"]);
  assert.equal(store.read(s.harness, "s-1").karten[0].typ, "orchestrator");
  assert.match(s.github.statusComments(2).at(-1).body, /\*\*Orchestrator\*\*/u);
});

test("Eine Untersitzung, der der Harness eine Rolle nur eingesetzt hat, trägt sich ein und hört danach nicht mehr, ihre Rolle sei bloß eingesetzt", async (t) => {
  const s = setup(t);
  await s.ready();
  await way(s, "einfach");
  s.start();
  assert.match(s.say({ prompt: "Los.\n\nAgententyp: Bauer (vom Harness gesetzt)" }), /hat der Harness nur eingesetzt/u);
  await s.run(["karte", "beginnen", "1", "--typ", "orchestrator"]);
  const said = s.start("compact");
  assert.ok(has(said, role("orchestrator")) && !/hat der Harness nur eingesetzt/u.test(said));
});

test("Nur die Sitzung trägt sich ein, nicht einer ihrer Agenten", async (t) => {
  const s = setup(t);
  await s.ready();
  await way(s, "einfach");
  s.start();
  s.say({ prompt: "Hallo" });
  await s.run(["karte", "beginnen", "1", "--typ", "orchestrator"], { agent: "a1" });
  assert.match(s.start("compact"), /Du erledigst die Arbeit selbst/u);
});

test("Wählt der Mensch für die Sitzung eines Orchestrators „Direkt“, sagt der Harness ihr nicht, sie solle die Karte selbst erledigen", async (t) => {
  const s = setup(t);
  await s.ready();
  await way(s, "einfach");
  s.start();
  await s.run(["karte", "beginnen", "1", "--typ", "orchestrator"]);
  s.say({ prompt: "Weiter" });
  await s.wrote("Direkt");
  const chosen = await s.run(["sitzung", "art", "direkt", "--projekt", "alpha", "--karte", "1"]);
  assert.equal(chosen.ok, true, chosen.satz);
  assert.doesNotMatch(`${chosen.satz}\n${chosen.text ?? ""}`, SELBST);
  assert.doesNotMatch(s.say({ prompt: "Weiter" }), SELBST);
});
