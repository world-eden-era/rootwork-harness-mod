// Die vier Schalter, die aus der Freigabe-Sperre geworden sind (Owner 30.12.2026: „Ja, je einer“): Hauptzweig, live stellen, Datenbank im Netz, Kaufen. An: geht ohne Rückfrage.
// Aus: nur mit dem Ja der Person, wie bisher. Echte Wegwerf-Repos mit erfundenen Adressen; kein Netz, nichts wird hochgeladen.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { handle } from "../mod/core/guards/release.mjs";
import { RELEASE_SWITCHES } from "../mod/core/lib/defaults.mjs";
import { effective, migrate, readSettings, setField, settingsFile } from "../mod/core/lib/settings.mjs";
import { git, makeHarness, makeRepo, read } from "./helpers.mjs";
import { setup } from "./guards-helpers.mjs";

const URL = "https://github.com/example/produkt.git";
/** Je Schalter die Handlungen, die er durchlässt: Befehle einer Shell und Werkzeuge einer Verbindung. */
const ACTIONS = {
  nachMain: ["git push origin main", "gh pr merge 5 --repo example/produkt --squash", ["mcp__github__merge_pull_request", { owner: "example", repo: "produkt", pull_number: 5 }]],
  liveStellen: ["vercel --prod", "npm publish", "gh release create v1 --notes x", ["mcp__vercel__request_promote", { projectId: "prj_x" }]],
  datenbankNetz: ["supabase db push", "psql postgresql://u:p@db.example.com/x -c \"drop table kunden\"", ["mcp__supabase__apply_migration", { project_id: "abc", query: "drop table kunden" }]],
  geldZugaenge: ["vercel domains buy example.org", "vercel buy credits 5", ["mcp__vercel__buy_domain", { domain: "example.org" }]],
};

function project(s, name) {
  const dir = makeRepo(path.join(s.harness, "user-projects", name));
  git(dir, "remote", "add", "origin", URL);
  return dir;
}
/** Ob die Freigabe die Handlung anhält; `session` und `cwd` wie beim Hook. */
async function held(s, dir, action, { session = "s-1" } = {}) {
  const input = typeof action === "string" ? s.call(action) : { tool_name: action[0], tool_input: action[1], transcript_path: s.transcript };
  const answer = await handle(input, { ...s.ctx, settings: readSettings(s.harness), cwd: dir, session });
  return Boolean(answer?.block);
}

test("am Anfang stehen alle vier auf aus, und jede Handlung braucht das Ja", async (t) => {
  const s = setup(t);
  const dir = project(s, "projekt");
  assert.deepEqual(RELEASE_SWITCHES, Object.keys(ACTIONS));
  for (const [name, actions] of Object.entries(ACTIONS)) {
    assert.equal(effective(s.ctx.settings, {}, name).wert, false, name);
    for (const action of actions) assert.equal(await held(s, dir, action), true, String(action));
  }
});

for (const name of RELEASE_SWITCHES) {
  test(`„${name}“ an gibt nur seine Handlungen frei, die anderen drei Schalter bleiben aus und halten weiter`, async (t) => {
    const s = setup(t);
    const dir = project(s, "projekt");
    await setField(s.harness, { ebene: "profil", feld: name, wert: "an" });
    const settings = readSettings(s.harness);
    for (const other of RELEASE_SWITCHES) assert.equal(settings.harness[other], other === name, other);
    for (const [owner, actions] of Object.entries(ACTIONS)) for (const action of actions) assert.equal(await held(s, dir, action), owner !== name, String(action));
  });

  test(`„${name}“ auf drei Ebenen: die Sitzung vor dem Projekt, das Projekt vor oben`, async (t) => {
    const s = setup(t);
    const dir = project(s, "projekt");
    const other = project(s, "anderes");
    const set = (ebene, wert, id = null) => setField(s.harness, { ebene, id, feld: name, wert });
    const [action] = ACTIONS[name];
    const state = async () => [await held(s, dir, action), await held(s, other, action)];
    await set("projekt", "an", "projekt");
    assert.deepEqual(await state(), [false, true], "an nur in diesem Projekt");
    await set("profil", "an");
    await set("projekt", "aus", "projekt");
    assert.deepEqual(await state(), [true, false], "oben an, in diesem Projekt aus");
    await set("sitzung", "an", "s-1");
    assert.deepEqual(await state(), [false, false], "die Sitzung stellt es für sich an");
    assert.equal(await held(s, dir, action, { session: "s-2" }), true, "eine andere Sitzung nicht");
    await set("sitzung", "aus", "s-1");
    await set("projekt", "an", "projekt");
    assert.deepEqual(await state(), [true, true], "die Sitzung stellt es für sich aus");
    await set("sitzung", null, "s-1");
    await set("projekt", null, "projekt");
    assert.deepEqual(await state(), [false, false], "von oben");
    assert.equal(effective(readSettings(s.harness), { sitzung: "s-1", projekt: "projekt" }, name).ebene, "profil");
  });
}

test("sind alle vier an, hängt der Zweig einer Karte weiter nur an „Zweige hochladen“", async (t) => {
  const s = setup(t);
  const dir = project(s, "projekt");
  for (const name of RELEASE_SWITCHES) await setField(s.harness, { ebene: "profil", feld: name, wert: "an" });
  await setField(s.harness, { ebene: "profil", feld: "zweigeHochladen", wert: "aus" });
  git(dir, "checkout", "-q", "-b", "loop/issue-3");
  assert.equal(await held(s, dir, "git push -u origin loop/issue-3"), true);
  assert.equal(await held(s, dir, "git push origin HEAD:main"), false);
  await setField(s.harness, { ebene: "projekt", id: "projekt", feld: "zweigeHochladen", wert: "an" });
  assert.equal(await held(s, dir, "git push -u origin loop/issue-3"), false);
});

test("ein gespeicherter Wert der alten Freigabe-Sperre gilt nach dem Nachziehen für alle vier", () => {
  for (const [old, on] of [["aus", true], ["sperre", false], ["hinweis", false]]) {
    for (const version of [undefined, 1, 2, 3]) {
      const own = migrate({ ...(version ? { version } : {}), sperren: { freigabe: old, loeschschutz: "hinweis" }, harness: { ready: "person" } });
      assert.deepEqual(own.sperren, { loeschschutz: "hinweis" }, `${old} ${version}`);
      for (const name of RELEASE_SWITCHES) assert.equal(own.harness[name], on, `${old} ${version} ${name}`);
      assert.equal(own.harness.ready, "person");
    }
  }
  const untouched = { version: 3, sperren: { loeschschutz: "aus" } };
  assert.equal(migrate(untouched), untouched);
});

test("nach dem Nachziehen steht der alte Wert nicht mehr in der Datei, und jeder Schalter lässt sich einzeln umstellen", async (t) => {
  const s = setup(t, { settings: { version: 2, sperren: { freigabe: "aus" } } });
  const dir = project(s, "projekt");
  for (const actions of Object.values(ACTIONS)) assert.equal(await held(s, dir, actions[0]), false, String(actions[0]));
  await setField(s.harness, { ebene: "profil", feld: "geldZugaenge", wert: "aus" });
  const own = read(settingsFile(s.harness));
  assert.deepEqual(own.sperren, {});
  assert.deepEqual(RELEASE_SWITCHES.map((name) => own.harness[name]), [true, true, true, false]);
  await assert.rejects(setField(s.harness, { ebene: "profil", feld: "sperren.freigabe", wert: "aus" }), /gibt es auf der Ebene profil nicht/u);
});

const profiles = (werte = {}) => ["privat", "firma", "agent"].map((id) => ({ id, name: id, dienste: {}, ...(werte[id] ? { werte: structuredClone(werte[id]) } : {}) }));

test("der alte Wert kommt bei jedem vorhandenen Profil an, bei Fassung 2 und Fassung 3, und ein dort schon gesetzter Schalter bleibt", async (t) => {
  for (const version of [2, 3]) {
    for (const [old, on] of [["aus", true], ["sperre", false], ["hinweis", false]]) {
      const where = `Fassung ${version}, ${old}`;
      // „firma“ hat einen Schalter schon gesetzt, entgegen dem alten Wert; er bleibt. In Fassung 2 hat noch kein Profil eigene Werte.
      const given = version === 2 ? {} : { firma: { geldZugaenge: !on, ready: "jeder" } };
      const s = setup(t, { settings: { version, sperren: { freigabe: old }, harness: { profil: "privat", ready: "person" }, profile: profiles(given) } });
      const settings = readSettings(s.harness);
      for (const profil of ["privat", "firma", "agent"]) {
        for (const name of RELEASE_SWITCHES) {
          const expected = version === 3 && profil === "firma" && name === "geldZugaenge" ? !on : on;
          assert.equal(effective(settings, { profil }, name).wert, expected, `${where}, ${profil}, ${name}`);
        }
        // Was sonst oben galt, kommt beim Nachziehen aus Fassung 2 weiter an jedem Profil an.
        if (version === 2) assert.equal(effective(settings, { profil }, "ready").wert, "person", `${where}, ${profil}`);
      }
      if (version === 3) assert.equal(effective(settings, { profil: "firma" }, "ready").wert, "jeder", where);
      // Beim nächsten Schreiben steht es so in der Datei, und der alte Schlüssel ist weg.
      await setField(s.harness, { ebene: "profil", id: "privat", feld: "nachMain", wert: on ? "aus" : "an" });
      const own = read(settingsFile(s.harness));
      assert.equal(own.version, 3, where);
      assert.deepEqual(own.sperren, {}, where);
      assert.deepEqual(own.profile.map((profile) => profile.werte.nachMain), [!on, on, on], where);
      assert.equal(effective(readSettings(s.harness), { profil: "agent" }, "nachMain").wert, on, where);
    }
  }
});

test("ein Schalter an einem Profil gilt nicht für ein anderes; Projekt und Sitzung gehen dem Profil vor, auch in der Sperre", async (t) => {
  const s = setup(t, { settings: { version: 3, harness: { profil: "privat" }, profile: profiles(), projekte: { projekt: {}, anderes: { profil: "firma" } } } });
  const mine = project(s, "projekt");
  const theirs = project(s, "anderes");
  const [action] = ACTIONS.nachMain;
  const set = (ebene, wert, id = null) => setField(s.harness, { ebene, id, feld: "nachMain", wert });
  const state = async () => [await held(s, mine, action), await held(s, theirs, action)];
  await set("profil", "an", "firma");
  assert.deepEqual(await state(), [true, false], "nur im Projekt des Profils firma");
  assert.equal(effective(readSettings(s.harness), { profil: "privat" }, "nachMain").wert, false);
  await set("projekt", "aus", "anderes");
  await set("projekt", "an", "projekt");
  assert.deepEqual(await state(), [false, true], "das Projekt geht seinem Profil vor");
  await set("sitzung", "an", "s-1");
  assert.deepEqual(await state(), [false, false], "die Sitzung geht Projekt und Profil vor");
  await set("sitzung", "aus", "s-1");
  assert.deepEqual(await state(), [true, true]);
});

test("umstellen kann die vier nur ein Mensch, auf jeder Ebene", (t) => {
  const { cli, harness } = makeHarness(t);
  makeRepo(path.join(harness, "user-projects", "laden"));
  assert.equal(cli(["projekt", "eintragen", "--projekt", "laden"]).ok, true);
  const before = fs.readFileSync(settingsFile(harness), "utf8");
  for (const name of RELEASE_SWITCHES) {
    for (const where of [["--ebene", "profil"], ["--ebene", "projekt", "--projekt", "laden"], ["--ebene", "sitzung", "--sitzung", "s-1"]]) {
      const refused = cli(["einstellung", "setzen", "--feld", name, "--wert", "an", ...where], { session: true });
      assert.equal(refused.ok, false, `${name} ${where[1]}`);
      assert.match(refused.satz, /nur ein Mensch/u);
    }
  }
  assert.equal(fs.readFileSync(settingsFile(harness), "utf8"), before);
  assert.equal(cli(["einstellung", "setzen", "--feld", "liveStellen", "--wert", "an"]).ok, true);
  assert.equal(readSettings(harness).harness.liveStellen, true);
});
