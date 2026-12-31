// Einen Firmenrechner einrichten: vom leeren Rechner bis zur eingeschalteten Aufgabe, über dieselben Befehle wie der Rootwork-Installer.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { uninstall } from "../mod/core/update/install.mjs";
import { containsSecret, SECRETS } from "./accounts-helpers.mjs";
import { git, read, write } from "./helpers.mjs";
import { ACCOUNT, AGENT, boardConfig, LIMITS_URL, makeRunner, READ_TOKEN, SET_UP, statuses, windows } from "./runner-helpers.mjs";

const skip = !windows && "braucht Windows PowerShell";
const ALL = ["profil", "projekt", "projekt-programme", "board-konfig", "voraussetzungen", "pruefung", "host-datei", "aufgabe", "anmeldung-gh", "anmeldung-claude", "lesetoken"];
const openIds = (result) => result.daten.offen.map(({ id }) => id);

test("Ein leerer Firmenrechner wird Schritt für Schritt fertig, und eingeschaltet wird nur auf eigenen Befehl", { skip }, async (t) => {
  const r = makeRunner(t, { loggedIn: false, token: false });

  // Noch niemand angemeldet: Das Projekt kann nicht geholt werden, der Befehl hat trotzdem seine Arbeit getan.
  const first = await r.harness(SET_UP);
  assert.equal(first.ok, true);
  assert.equal(first.daten.ergebnis, "nicht_angemeldet");
  assert.deepEqual(first.daten.schritte.map(({ id }) => id), ALL);
  assert.equal(statuses(first).projekt, "wartet");
  assert.equal(statuses(first)["anmeldung-gh"], "offen");
  assert.equal(statuses(first)["host-datei"], "uebersprungen");
  assert.ok(["anmeldung-gh", "anmeldung-claude", "lesetoken"].every((id) => openIds(first).includes(id)));
  for (const point of first.daten.offen) assert.deepEqual(Object.keys(point), ["id", "wer", "was", "befehl", "adresse", "grund"]);
  assert.equal(r.task(), null);
  assert.equal(fs.existsSync(r.project), false);
  assert.deepEqual(first.daten.pfade, {
    harness: r.h.harness, hostDatei: path.join(r.runnerDir, "shop.json"), projekt: r.project, lesetokenDatei: r.tokenFile, ghDir: r.at(".accounts", "agent", "gh"), claudeDir: r.at(".accounts", "agent", "claude"),
  });

  // Der Agent ist angemeldet, das Lesetoken fehlt noch.
  r.login();
  const second = await r.harness(SET_UP);
  assert.equal(second.daten.ergebnis, "offen");
  assert.deepEqual(statuses(second), {
    profil: "ok", projekt: "neu", "projekt-programme": "ok", "board-konfig": "ok", voraussetzungen: "ok", pruefung: "ok", "host-datei": "neu", aufgabe: "neu", "anmeldung-gh": "angemeldet", "anmeldung-claude": "angemeldet", lesetoken: "offen",
  });
  assert.deepEqual(r.world.notes, ["klone acme/shop …"]);
  assert.equal(git(r.project, "rev-parse", "--abbrev-ref", "HEAD").trim(), "main");
  const task = r.task();
  assert.equal(task.Settings.Enabled, false);
  assert.equal(second.daten.aufgabe, "ausgeschaltet");
  assert.deepEqual(read(second.daten.pfade.hostDatei), { version: 1, board: "shop", projekt: "shop", zweig: "main", grenzenUrl: LIMITS_URL, konten: { [ACCOUNT]: "agent" } });
  const settings = read(r.at(".rootwork-harness", "settings.json"));
  assert.equal(settings.board.agentenkonto, AGENT);
  assert.ok(settings.projekte.shop);
  assert.deepEqual(read(path.join(r.project, ".claude", "super-board", "agentenkonten.json")).konten, [AGENT]);

  // Einschalten geht erst, wenn nichts mehr fehlt.
  const early = await r.ask(["runner", "einschalten", "--board", "shop"]);
  assert.equal(early.code, "NICHT_BEREIT");
  assert.match(early.satz, /Lesetoken/u);
  assert.equal(r.task().Settings.Enabled, false);

  write(r.tokenFile, `${READ_TOKEN}\n`);
  const third = await r.harness(SET_UP);
  assert.deepEqual(openIds(third), ["rootwork-eintrag", "einschalten"]);
  assert.deepEqual([statuses(third).projekt, statuses(third)["host-datei"], statuses(third).aufgabe], ["vorhanden", "vorhanden", "vorhanden"]);
  assert.equal(r.task().Settings.Enabled, false, "auch der dritte Aufruf schaltet nichts ein");

  const session = await r.ask(["runner", "einschalten", "--board", "shop"], { session: true });
  assert.equal(session.code, "NUR_PERSON");
  assert.match(session.satz, /runner einschalten --board shop/u);
  assert.equal(r.task().Settings.Enabled, false);

  const on = await r.harness(["runner", "einschalten", "--board", "shop"]);
  assert.match(on.satz, /eingeschaltet/u);
  // „Zweige hochladen“ ist mitgeliefert an: Beim Einschalten gibt es daran nichts zu erlauben und nichts einzutragen.
  assert.doesNotMatch(on.satz, /Zweig hochladen/u);
  assert.equal(r.task().Settings.Enabled, true);
  const project = read(r.at(".rootwork-harness", "settings.json")).projekte.shop;
  assert.deepEqual([project.zweigeHochladen ?? null, project.arbeitsweg ?? null, project.laufart], [null, null, "claude-p"], "der erweiterte Weg des Harness passt schon und bleibt");

  const last = await r.harness(SET_UP);
  assert.deepEqual([last.daten.ergebnis, last.daten.offen, last.daten.aufgabe], ["fertig", [], "eingeschaltet"]);
  assert.equal(r.task().Settings.Enabled, true, "ein weiteres Einrichten schaltet nichts aus");

  // Kein Zugang ist irgendwo aufgetaucht.
  for (const text of [r.written(), ...[first, second, third, on, last].map((result) => JSON.stringify(result))]) { assert.equal(containsSecret(text), false); assert.equal(text.includes(READ_TOKEN), false); }
  assert.equal(git(r.project, "status", "--porcelain").trim(), "", "das Projekt bleibt sauber");
});

test("Die geplante Aufgabe startet verborgen, nie doppelt, im Takt des Boards und nur für diesen Harness", { skip }, async (t) => {
  const r = makeRunner(t, { name: "Härness Büro" });
  await r.harness(SET_UP);
  const task = r.task();
  assert.match(task.TaskName, /^RootworkRunner-[0-9a-f]{8}-shop$/u);
  const script = path.join(r.runnerDir, "shop.aufgabe.ps1");
  assert.deepEqual(task.Actions, [{ Execute: "powershell.exe", Arguments: `-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${script}"`, WorkingDirectory: r.h.harness }]
    .map(({ Execute, Arguments, WorkingDirectory }) => ({ WorkingDirectory, Arguments, Execute })).map((entry) => ({ ...task.Actions[0], ...entry })));
  assert.equal(task.Triggers[0].Repetition.Interval, "PT4M");
  assert.deepEqual([task.Settings.MultipleInstances, task.Settings.ExecutionTimeLimit, task.Settings.Battery], ["IgnoreNew", "PT0S", false]);
  assert.deepEqual([task.Principal.LogonType, task.Principal.RunLevel], ["Interactive", "Limited"]);
  assert.match(fs.readFileSync(script, "utf8"), /cli\.mjs' runner lauf --board shop/u);

  // Zeigt eine vorhandene Aufgabe woandershin, wird sie gerichtet und bleibt eingeschaltet.
  await r.harness(["runner", "einschalten", "--board", "shop"]);
  const moved = r.task();
  moved.Actions[0].WorkingDirectory = "C:\\anderswo";
  write(r.planner, moved);
  const again = await r.harness(SET_UP);
  assert.equal(statuses(again).aufgabe, "repariert");
  assert.equal(r.task().Actions[0].WorkingDirectory, r.h.harness);
  assert.equal(r.task().Settings.Enabled, true);

  // Ein anderer Harness mit demselben Board bekommt einen anderen Namen.
  const other = makeRunner(t);
  await other.harness(SET_UP);
  assert.notEqual(other.task().TaskName, task.TaskName);
});

test("Den Harness zu entfernen, nimmt vorher die geplanten Aufgaben weg und hält an, solange ein Agent arbeitet", { skip }, async (t) => {
  const r = makeRunner(t);
  await r.harness(SET_UP);
  await r.harness(["runner", "einschalten", "--board", "shop"]);
  const record = write(r.at(".rootwork-harness", "install.json"), { schema: 1 });
  const away = () => uninstall({ harness: r.h.harness, env: r.env, runner: r.outer });

  r.world.alive = [555];
  write(path.join(r.runnerDir, "lauf.lock"), { board: "shop", pid: 555, seit: "2026-12-24T09:50:00Z" });
  await assert.rejects(away(), (error) => error.code === "LAEUFT" && /arbeitet gerade am Board shop.*Der Harness ist noch da/u.test(error.message));
  assert.ok(r.task() && fs.existsSync(record), "Bis dahin bleibt alles, wie es ist");

  r.world.alive = [];
  const gone = await away();
  assert.equal(gone.daten.entfernt, true, gone.satz);
  assert.match(gone.satz, /Der Agent für das Board shop ist von diesem Rechner entfernt/u);
  assert.equal(r.task(), null);
  assert.equal(fs.existsSync(path.join(r.runnerDir, "shop.json")), false);
  assert.equal(fs.existsSync(record), false);
});

test("Ausschalten und Entfernen nehmen nur weg, was der Runner angelegt hat", { skip }, async (t) => {
  const r = makeRunner(t);
  await r.harness(SET_UP);
  await r.harness(["runner", "einschalten", "--board", "shop"]);

  const on = await r.harness(["runner", "stand", "--board", "shop"]);
  assert.deepEqual([on.daten.aufgabe, on.daten.laeuft, on.daten.bereit], ["eingeschaltet", false, true]);
  const off = await r.harness(["runner", "ausschalten", "--board", "shop"], { session: true });
  assert.equal(off.daten.aufgabe, "ausgeschaltet");
  assert.equal(r.task().Settings.Enabled, false);

  // Solange ein Lauf arbeitet, bleibt alles stehen.
  r.world.alive = [555];
  write(path.join(r.runnerDir, "lauf.lock"), { board: "shop", pid: 555, seit: "2026-12-24T09:50:00Z" });
  assert.equal((await r.ask(["runner", "entfernen", "--board", "shop"])).code, "LAEUFT");
  assert.ok(r.task());
  r.world.alive = [];

  const gone = await r.harness(["runner", "entfernen", "--board", "shop"]);
  assert.equal(gone.daten.entfernt, true);
  assert.equal(r.task(), null);
  assert.deepEqual(fs.readdirSync(r.runnerDir), []);
  assert.ok(fs.existsSync(path.join(r.project, "README.md")));
  assert.ok(fs.existsSync(r.tokenFile));
  assert.equal((await r.ask(["runner", "stand", "--board", "shop"])).code, "NICHT_EINGERICHTET");
  assert.equal((await r.harness(["runner", "entfernen", "--board", "shop"])).daten.entfernt, false);
  assert.deepEqual((await r.harness(["runner", "stand"])).daten.boards, []);
});

test("Ein falsches GitHub-Konto beim Agenten ist eine offene Anmeldung, und mit ihm wird nichts geholt", { skip }, async (t) => {
  const r = makeRunner(t, { settings: { board: { agentenkonto: AGENT } } });
  r.login("ein-mensch");
  const result = await r.harness(SET_UP);
  assert.equal(result.daten.ergebnis, "nicht_angemeldet");
  assert.equal(statuses(result)["anmeldung-gh"], "offen");
  const point = result.daten.offen.find(({ id }) => id === "anmeldung-gh");
  assert.match(point.grund, /ein-mensch/u);
  assert.match(point.befehl, /konto login github --konto agent --ersetzen --erwartet-login shop-agent$/u);
  assert.equal(fs.existsSync(r.project), false);
});

test("Gilt im Harness das Profil eines Menschen, bekommt das Projekt eines für den Agenten; eine eigene Wahl am Projekt bleibt", { skip }, async (t) => {
  const person = { id: "person", name: "Person", dienste: { github: { konto: "person" }, claude: { konto: "person" }, vercel: { konto: "person" } } };
  const r = makeRunner(t, { settings: { profile: [person], harness: { profil: "person" } } });
  const result = await r.harness(SET_UP);
  assert.equal(statuses(result).profil, "ok");
  const settings = read(r.at(".rootwork-harness", "settings.json"));
  const chosen = settings.profile.find(({ id }) => id === settings.projekte.shop.profil);
  assert.deepEqual(chosen.dienste, { github: { konto: "agent" }, claude: { konto: "agent" } });
  assert.equal(settings.harness.profil, "person");
  await r.harness(SET_UP);
  assert.equal(read(r.at(".rootwork-harness", "settings.json")).profile.length, 2, "ein zweiter Aufruf legt kein weiteres an");

  settings.projekte.shop.profil = "person";
  write(r.at(".rootwork-harness", "settings.json"), settings);
  const refused = await r.ask(SET_UP);
  assert.equal(refused.ok, false);
  assert.equal(statuses(refused).profil, "fehler");
  assert.match(refused.satz, /„Person“/u);
  assert.equal(read(r.at(".rootwork-harness", "settings.json")).projekte.shop.profil, "person");
});

test("Was schon da ist und nicht passt, wird genannt und nie angefasst", { skip }, async (t) => {
  await t.test("ein fremder Ordner am Platz des Projekts", async (t2) => {
    const r = makeRunner(t2);
    write(path.join(r.project, "notizen.txt"), "wichtig");
    const result = await r.ask(SET_UP);
    assert.deepEqual([result.ok, result.daten.ergebnis, statuses(result).projekt], [false, "fehler", "fehler"]);
    assert.deepEqual(fs.readdirSync(r.project), ["notizen.txt"]);
    assert.equal(r.task(), null);
  });
  await t.test("ein Klon eines anderen Repos", async (t2) => {
    const r = makeRunner(t2);
    fs.mkdirSync(r.project, { recursive: true });
    git(r.project, "init", "-q");
    git(r.project, "remote", "add", "origin", "https://github.com/acme/anderes.git");
    write(path.join(r.project, "a.txt"), "a");
    const result = await r.ask(SET_UP);
    assert.equal(statuses(result).projekt, "fehler");
    assert.match(result.satz, /acme\/anderes/u);
    assert.equal(statuses(result)["board-konfig"], "uebersprungen");
  });
  await t.test("ein Klon über ssh gilt als derselbe", async (t2) => {
    const r = makeRunner(t2);
    await r.harness(SET_UP);
    git(r.project, "remote", "set-url", "origin", "git@github.com:Acme/Shop.git");
    assert.equal(statuses(await r.harness(SET_UP)).projekt, "vorhanden");
  });
  await t.test("eine andere Einrichtung desselben Boards", async (t2) => {
    const r = makeRunner(t2);
    await r.harness(SET_UP);
    const before = fs.readFileSync(path.join(r.runnerDir, "shop.json"), "utf8");
    const result = await r.ask(SET_UP.map((word) => (word === LIMITS_URL ? "https://woanders.invalid/x" : word)));
    assert.equal(statuses(result)["host-datei"], "fehler");
    assert.match(result.satz, /runner entfernen --board shop/u);
    assert.equal(fs.readFileSync(path.join(r.runnerDir, "shop.json"), "utf8"), before);
  });
  await t.test("eine kaputte Host-Datei", async (t2) => {
    const r = makeRunner(t2);
    write(path.join(r.runnerDir, "shop.json"), "{ halb");
    const result = await r.ask(SET_UP);
    assert.equal(statuses(result)["host-datei"], "fehler");
    assert.equal(fs.readFileSync(path.join(r.runnerDir, "shop.json"), "utf8"), "{ halb");
    assert.equal(r.task(), null);
  });
  await t.test("ein ausdrückliches Nein zum Hochladen", async (t2) => {
    const r = makeRunner(t2);
    await r.harness(SET_UP);
    const file = r.at(".rootwork-harness", "settings.json");
    const settings = read(file);
    settings.projekte.shop.zweigeHochladen = false;
    write(file, settings);
    const result = await r.ask(["runner", "einschalten", "--board", "shop"]);
    assert.equal(result.code, "PROJEKT_ANDERS");
    assert.match(result.satz, /--feld zweigeHochladen --wert ja --projekt shop/u);
    assert.equal(read(file).projekte.shop.zweigeHochladen, false);
    assert.equal(r.task().Settings.Enabled, false);
  });
  await t.test("eine ausdrücklich gewählte Laufart mit Sitzung", async (t2) => {
    const r = makeRunner(t2);
    await r.harness(SET_UP);
    const file = r.at(".rootwork-harness", "settings.json");
    const settings = read(file);
    settings.projekte.shop.laufart = "workflow";
    write(file, settings);
    const result = await r.ask(["runner", "einschalten", "--board", "shop"]);
    assert.equal(result.code, "PROJEKT_ANDERS");
    assert.match(result.satz, /--feld laufart --wert claude-p --projekt shop/u);
    assert.equal(r.task().Settings.Enabled, false);
  });
});

test("Auf dem einfachen Weg arbeitet kein Agent ein Board ab: Einschalten stellt nur das Projekt um, und nur, wenn dort nichts gewählt ist", { skip }, async (t) => {
  const r = makeRunner(t, { settings: { harness: { arbeitsweg: "einfach" } } });
  await r.harness(SET_UP);
  const file = r.at(".rootwork-harness", "settings.json");
  const settings = read(file);
  settings.projekte.shop.arbeitsweg = "einfach";
  write(file, settings);
  const refused = await r.ask(["runner", "einschalten", "--board", "shop"]);
  assert.deepEqual([refused.code, r.task().Settings.Enabled], ["PROJEKT_ANDERS", false]);
  assert.notEqual(read(file).projekte.shop.zweigeHochladen, true, "ein verweigertes Einschalten erlaubt auch sonst nichts");
  delete settings.projekte.shop.arbeitsweg;
  write(file, settings);
  assert.match((await r.harness(["runner", "einschalten", "--board", "shop"])).satz, /gilt ab jetzt der Software-Weg/u);
  const now = read(file);
  assert.deepEqual([now.projekte.shop.arbeitsweg, now.harness.arbeitsweg], ["software", "einfach"]);
});

test("Ein zweites Konto aus Rootwork kommt zur Host-Datei dazu", { skip }, async (t) => {
  const r = makeRunner(t);
  await r.harness(SET_UP);
  const result = await r.harness(SET_UP.map((word) => (word === ACCOUNT ? "Zweites Abo" : word)));
  assert.equal(statuses(result)["host-datei"], "ergaenzt");
  assert.deepEqual(read(path.join(r.runnerDir, "shop.json")).konten, { [ACCOUNT]: "agent", "Zweites Abo": "agent" });
});

test("Fehlt im Repo die Board-Datei, ist das offen; liegt sie später auf GitHub, holt der nächste Aufruf sie", { skip }, async (t) => {
  const r = makeRunner(t, { board: null });
  const first = await r.harness(SET_UP);
  assert.deepEqual([first.daten.ergebnis, statuses(first)["board-konfig"], statuses(first).aufgabe], ["offen", "offen", "wartet"]);
  assert.equal(first.daten.offen.find(({ id }) => id === "board-konfig").wer, "Projekt");
  assert.equal(r.task(), null);

  write(path.join(r.origin, ".claude", "super-board", "configs", "shop.json"), boardConfig());
  r.push("Board");
  const second = await r.harness(SET_UP);
  assert.deepEqual([statuses(second)["board-konfig"], statuses(second).aufgabe], ["ok", "neu"]);
});

test("Eine Board-Datei, mit der kein Lauf ohne Sitzung geht, ist ein Fehler mit Grund", { skip }, async (t) => {
  for (const [extra, said, file] of [
    [{ max_dispatches: 0 }, /max_dispatches muss eine ganze Zahl über 0 sein/u],
    [{ max_dispatches: undefined }, /max_dispatches .*es fehlt/u],
    [{ max_workers: 0 }, /max_workers/u],
    [{ human_approves_merge: false }, /wegen vercel\.json von selbst live/u, ["vercel.json", "{}"]],
    [{ human_approves_merge: false, base_branch: undefined }, /wegen \.github\/workflows\/live\/seite\.yml/u, [".github/workflows/live/seite.yml", "on:\n  push:\n    branches: [main]\n"]],
  ]) {
    await t.test(String(said), async (t2) => {
      const r = makeRunner(t2, { board: boardConfig(extra) });
      if (file) { write(path.join(r.origin, file[0]), file[1]); r.push("Dienst"); }
      const result = await r.ask(SET_UP);
      assert.equal(statuses(result)["board-konfig"], "fehler");
      assert.match(result.satz, said);
      assert.equal((await r.ask(["runner", "einschalten", "--board", "shop"])).ok, false);
    });
  }
});

test("Fehlt super-board im Repo, richtet der Runner dort nichts Uneingechecktes ein", { skip }, async (t) => {
  const r = makeRunner(t, { programs: ["VERSION", "run"] });
  const result = await r.harness(SET_UP);
  assert.equal(statuses(result)["projekt-programme"], "offen");
  assert.match(result.daten.offen.find(({ id }) => id === "projekt-programme").grund, /super-board-stop\.sh/u);
  assert.equal(git(r.project, "status", "--porcelain").trim(), "");
});

test("Scheitert das Holen, bleibt kein halbes Projekt liegen", { skip }, async (t) => {
  const r = makeRunner(t);
  const result = await r.ask(SET_UP.map((word) => (word === "main" ? "gibt-es-nicht" : word)));
  assert.equal(statuses(result).projekt, "fehler");
  assert.match(result.satz, /den Zweig gibt-es-nicht muss es geben/u);
  assert.deepEqual(fs.readdirSync(r.at("user-projects")), []);
});

test("Der Zugang zum Klonen ist nur der des Agenten", { skip }, async (t) => {
  const r = makeRunner(t);
  await r.harness(SET_UP, { extra: { GH_TOKEN: SECRETS.gh, GITHUB_TOKEN: SECRETS.gh, ANTHROPIC_API_KEY: SECRETS.claude, SHOP_API_KEY: "fremd", GIT_ASKPASS: "C:\\fremd.exe" } });
  const { env } = r.world.calls.find(({ program, args }) => program === "git" && args[0] === "clone");
  assert.equal(containsSecret(JSON.stringify(env)), false);
  assert.deepEqual([env.SHOP_API_KEY, env.GIT_ASKPASS], [undefined, undefined]);
  assert.equal(env.GH_CONFIG_DIR, r.at(".accounts", "agent", "gh"));
  assert.deepEqual([env.GIT_TERMINAL_PROMPT, env.GCM_INTERACTIVE], ["0", "never"]);
  assert.deepEqual([env.GIT_CONFIG_KEY_1, env.GIT_CONFIG_VALUE_0, env.GIT_CONFIG_VALUE_1], ["credential.helper", "", "!gh auth git-credential"]);
});

test("Falsche Angaben halten an, bevor etwas geschieht", async (t) => {
  const r = makeRunner(t);
  for (const [name, wrong, code] of [
    ["shop", "Shop", "BOARD_FORM"], ["shop", "../x", "BOARD_FORM"], ["acme/shop", "shop", "REPO_FORM"], ["acme/shop", "acme/..", "REPO_FORM"], ["acme/shop", "acme/shop.git", "REPO_FORM"],
    ["main", "a..b", "ZWEIG_FORM"], ["main", "-x", "ZWEIG_FORM"], [LIMITS_URL, "http://rootwork.invalid/x", "ADRESSE_FORM"], [LIMITS_URL, "https://a:b@rootwork.invalid/x", "ADRESSE_FORM"], [ACCOUNT, "a\"b", "KONTO_FORM"],
  ]) assert.equal((await r.ask(SET_UP.map((word) => (word === name ? wrong : word)))).code, code, wrong);
  assert.equal((await r.ask(["runner", "einrichten", "--board", "shop"])).code, "REPO_FORM");
  assert.equal(r.world.calls.length, 0);
  assert.equal(fs.existsSync(r.runnerDir), false);
});

test("Über die Kommandozeile: Ausgang 0, auch wenn noch etwas offen ist, und Ausgang 1 bei einem Fehler", (t) => {
  // Hier ist nichts ersetzt. Ohne Anmeldung endet das Einrichten, bevor es etwas holt oder eine Aufgabe anlegt.
  const { h } = makeRunner(t, { loggedIn: false, token: false });
  const waiting = h.cli(SET_UP);
  assert.deepEqual([waiting.ok, waiting.ausgang, waiting.daten.ergebnis, statuses(waiting).aufgabe], [true, 0, "nicht_angemeldet", windows ? "uebersprungen" : "nicht-windows"]);
  assert.deepEqual(waiting.daten.schritte.map(({ id }) => id), ALL);
  for (const { befehl } of waiting.daten.offen.filter((point) => point.befehl)) assert.match(befehl, /^node ".+\/\.rootwork-harness\/plugin\/rootwork-harness\/core\/cli\.mjs" /u);
  const wrong = h.cli(SET_UP.slice(0, 4));
  assert.deepEqual([wrong.ok, wrong.ausgang], [false, 1]);
  assert.deepEqual([h.cli(["runner", "einschalten", "--board", "shop"], { session: true }).code, h.cli(["runner", "lauf", "--board", "shop"], { session: true }).code], ["NUR_PERSON", "NUR_PERSON"]);
  assert.deepEqual(h.cli(["runner", "stand"]).daten.boards, []);
});

test("Auf dem Mac sagt der Befehl klar, dass es dort noch nicht geht", async (t) => {
  const r = makeRunner(t);
  r.world.platform = "darwin";
  const result = await r.harness(SET_UP);
  assert.equal(result.daten.ergebnis, "offen");
  assert.deepEqual([statuses(result).aufgabe, statuses(result).voraussetzungen, result.daten.aufgabe], ["nicht-windows", "nicht-windows", "nicht-windows"]);
  assert.match(result.daten.offen.find(({ id }) => id === "aufgabe-cron").grund, /bisher nur unter Windows/u);
  const on = await r.ask(["runner", "einschalten", "--board", "shop"]);
  assert.deepEqual([on.ok, on.code], [false, "NUR_WINDOWS"]);
});
