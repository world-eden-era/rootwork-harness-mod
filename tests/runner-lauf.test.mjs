// Ein Lauf ohne offene Sitzung: wann er startet, womit, wann er anhält und was er nie tut.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { terminateProcessTree } from "../mod/core/lib/watch/process-tree.mjs";
import { containsSecret, SECRETS } from "./accounts-helpers.mjs";
import { git, read, write } from "./helpers.mjs";
import { ACCOUNT, AGENT, boardConfig, EMAIL, limitEvent, limits, LIMITS_URL, makeRunner, READ_TOKEN, READY, SET_UP, until, windows } from "./runner-helpers.mjs";
import { setField } from "../mod/core/lib/settings.mjs";

const RUN = ["runner", "lauf", "--board", "shop"];
const WEEK = (used, extra = {}) => ({ code: 0, stdout: limitEvent({ rateLimitType: "seven_day", utilization: used, resetsAt: Date.parse("2026-12-28T06:00:00Z") / 1000, ...extra }) });
const asked = (r, program) => r.world.calls.filter((call) => call.program === program && call.args[0] !== "auth").length;

const VALUES = { worker_backend: "claude-p", usage_pause_pct: 95, truth_gate: "non-trivial", truth_threshold: 70, rebuild_cap: 3 };

function ready(t, options = {}) {
  const r = makeRunner(t, { settings: READY, ...options });
  r.prepared();
  return r;
}
/** Startet einen Lauf und wartet, bis super-board gestartet ist. */
async function started(r) {
  const result = r.ask(RUN);
  await Promise.race([until(() => r.world.runs.length, "der Start von super-board"), result.then((early) => assert.fail(`Der Lauf endete vorher: ${early.satz}`))]);
  return { result, child: r.world.runs[0] };
}
/** Ein Versuch, bei dem nichts starten darf. */
async function refused(r, code, said) {
  const result = await r.ask(RUN);
  assert.deepEqual([result.ok, result.code], [false, code], result.satz);
  if (said) assert.match(result.satz, said);
  assert.equal(r.world.runs.length, 0);
  assert.equal(fs.existsSync(path.join(r.runnerDir, "lauf.lock")), false, "die Sperre ist wieder weg");
  assert.equal(JSON.stringify(result).includes(READ_TOKEN), false);
  return result;
}

test("Ein Lauf holt die Grenzen, prüft Konto und Limit, startet super-board mit nur den Zugängen des Agenten und räumt auf", async (t) => {
  const r = ready(t);
  const pending = r.harness(RUN, { extra: { GH_TOKEN: SECRETS.gh, ANTHROPIC_API_KEY: SECRETS.claude, CLAUDE_CODE_OAUTH_TOKEN: SECRETS.claude, FIRMA_API_KEY: "fremd", FIRMA_TOKEN: "fremd" } });
  await until(() => r.world.runs.length, "der Start von super-board");
  const [child] = r.world.runs;

  const [{ url, options }] = r.world.fetched;
  assert.equal(url, `${LIMITS_URL}?board=shop`);
  assert.deepEqual([options.headers.authorization, options.redirect], [`Bearer ${READ_TOKEN}`, "manual"]);

  // Auf den Karten steht das Agentenkonto dieses Harness, nicht der Name aus der geteilten Datei; das Repo bleibt sauber.
  assert.deepEqual([child.script, child.slug], [".claude/bin/super-board-run.sh", "rootwork-lokal-lauf"]);
  const copy = read(path.join(r.project, ".claude", "super-board", "configs", "rootwork-lokal-lauf.json"));
  // Dazu die eingestellten Werte, die super-board aus der Datei liest.
  assert.deepEqual(copy, { ...boardConfig(), ...VALUES, notifications: { bot_identity: AGENT } });
  assert.equal(git(r.project, "status", "--porcelain"), "");

  const { env, cwd } = child.options;
  assert.equal(cwd, r.project);
  assert.equal(containsSecret(JSON.stringify(env)), false);
  assert.equal(JSON.stringify(env).includes(READ_TOKEN), false, "das Lesetoken bekommt nur Rootwork");
  assert.deepEqual([env.FIRMA_API_KEY, env.FIRMA_TOKEN], [undefined, undefined]);
  assert.deepEqual([env.GH_CONFIG_DIR, env.CLAUDE_CONFIG_DIR], [r.at(".accounts", "agent", "gh"), r.at(".accounts", "agent", "claude")]);
  assert.deepEqual([env.GIT_AUTHOR_NAME, env.GIT_COMMITTER_EMAIL, env.ANTHROPIC_MODEL], [AGENT, `77+${AGENT}@users.noreply.github.com`, "sonnet"]);

  // Während er arbeitet, startet kein zweiter.
  const lock = path.join(r.runnerDir, "lauf.lock");
  assert.equal(read(lock).pid, 1000);
  child.say("[10:00] dispatch lane=build card=7\n[10:09] dispatch lane=review card=7\n");
  child.finish();
  const result = await pending;
  assert.match(result.satz, /2 Aufträge wurden vergeben/u);
  assert.equal(fs.existsSync(lock), false);
  assert.ok(r.world.ticks[0].stopped);
  assert.match(fs.readFileSync(result.daten.protokoll, "utf8"), /dispatch lane=build/u);
  assert.deepEqual([r.state().letzterLauf.auftraege, r.state().letzterVersuch.ok], [2, true]);
  assert.equal(containsSecret(r.written()), false);
  assert.equal(r.written().includes(READ_TOKEN), false);
});

test("Steht in der Board-Datei schon alles, was gilt, startet das Board selbst; ein Lauf ohne Arbeit hinterlässt kein Protokoll", async (t) => {
  const r = ready(t, { board: boardConfig({ ...VALUES, notifications: { bot_identity: AGENT.toUpperCase() } }) });
  const { result, child } = await started(r);
  assert.equal(child.slug, "shop");
  child.finish();
  const { satz, daten } = await result;
  assert.match(satz, /nichts zu tun/u);
  assert.deepEqual([daten.auftraege, daten.protokoll], [0, null]);
  assert.deepEqual(fs.readdirSync(r.runnerDir).sort(), ["shop.json", "shop.zustand.json"]);
});

test("Fehlen die Grenzen aus Rootwork oder sind sie ungültig, startet nichts", async (t) => {
  const with_ = (extra, account) => () => ({ status: 200, body: limits(extra, account) });
  const other = (konten) => with_({ konten });
  const abo = limits().konten[ACCOUNT];
  for (const [name, answer, code, said] of [
    ["keine Grenzen für das Board", () => ({ status: 404 }), "GRENZEN_FEHLEN"],
    ["Lesetoken abgelehnt", () => ({ status: 401 }), "LESETOKEN_ABGELEHNT", /Installer/u],
    ["Lesetoken gesperrt", () => ({ status: 403 }), "LESETOKEN_ABGELEHNT"],
    ["Fehler bei Rootwork", () => ({ status: 500 }), "ROOTWORK", /HTTP 500/u],
    ["Umleitung an eine andere Adresse", () => ({ status: 302 }), "ROOTWORK", /HTTP 302/u],
    ["kein Netz", () => { throw new Error("getaddrinfo ENOTFOUND"); }, "ROOTWORK", /nicht erreichbar/u],
    ["kein JSON", () => ({ status: 200, body: "<html>" }), "ROOTWORK", /nicht lesbar/u],
    ["leer", () => ({ status: 200, body: null }), "GRENZEN_UNGUELTIG"],
    ["andere Fassung", with_({ version: 2 }), "GRENZEN_UNGUELTIG", /Fassung ist 2/u],
    ["kein Konto", other({}), "GRENZEN_UNGUELTIG", /kein Konto/u],
    ["keine Schwelle", with_({}, { wochenlimitHalt: undefined }), "GRENZEN_UNGUELTIG", /Schwelle/u],
    ["Schwelle 0", with_({}, { wochenlimitHalt: 0 }), "GRENZEN_UNGUELTIG"],
    ["Schwelle über 1", with_({}, { wochenlimitHalt: 80 }), "GRENZEN_UNGUELTIG"],
    ["Schwelle als Text", with_({}, { wochenlimitHalt: "0.8" }), "GRENZEN_UNGUELTIG"],
    ["unklar, ob aktiv", with_({}, { aktiv: "ja" }), "GRENZEN_UNGUELTIG", /aktiv/u],
    ["unbekannter Anbieter", with_({}, { anbieter: "anderer" }), "GRENZEN_UNGUELTIG", /Anbieter/u],
    ["Wahl ohne Liste", with_({ kontenwahl: "firmenrechner" }), "GRENZEN_UNGUELTIG", /Firmenrechner/u],
    ["ausgeschaltet", with_({}, { aktiv: false }), "KEIN_KONTO"],
    ["ein anderes gewählt", with_({ kontenwahl: "nutzerkonto", gewaehlteKonten: ["Anderes"] }), "KEIN_KONTO", /Nutzerkonto/u],
    ["ein Konto, das es hier nicht gibt", other({ Fremd: abo }), "KONTO_UNBEKANNT", /„Fremd“/u],
    ["ein lokales Modell", other({ [ACCOUNT]: { anbieter: "lokal", aktiv: true } }), "KONTO_LOKAL"],
    ["keine Anmeldung genannt", with_({}, { anmeldung: undefined }), "ANMELDUNG_UNBEKANNT"],
    ["über die Programmierschnittstelle", with_({ weg: "api" }), "WEG_API"],
  ]) {
    await t.test(name, async (t2) => {
      const r = ready(t2);
      r.world.answer = answer;
      await refused(r, code, said);
      assert.equal(asked(r, "claude"), 0, "Claude wird gar nicht erst gefragt");
      assert.equal(r.state().letzterVersuch.ok, false, "der Grund steht im Stand");
    });
  }
  await t.test("zwei aktive Konten auf diesem Rechner", async (t2) => {
    const r = makeRunner(t2, { settings: READY });
    r.prepared({ [ACCOUNT]: "agent", Zweites: "agent" });
    r.world.answer = other({ [ACCOUNT]: abo, Zweites: abo });
    await refused(r, "KONTO_MEHRDEUTIG");
  });
  await t.test("kein Lesetoken", async (t2) => {
    const r = ready(t2, { token: false });
    await refused(r, "LESETOKEN_FEHLT");
    assert.equal(r.world.fetched.length, 0);
  });
});

test("Ab der Schwelle aus Rootwork startet nichts, bis die Grenze zurückgesetzt ist oder jemand die Schwelle ändert", async (t) => {
  const r = ready(t);
  r.world.probe = () => WEEK(0.8);
  const first = await r.harness(RUN);
  assert.deepEqual([first.ok, first.daten.gestartet], [true, false]);
  assert.match(first.satz, /80 % verbraucht, Schluss ist bei 80 %/u);
  assert.equal(r.state().halt.bis, "2026-12-28T06:00:00.000Z");
  assert.equal(asked(r, "claude"), 1);

  const second = await r.harness(RUN);
  assert.match(second.satz, /Weiter geht es ab/u);
  assert.equal(asked(r, "claude"), 1, "bis dahin kostet das Nachsehen keine Anfrage");

  // Eine höhere Schwelle gilt sofort.
  r.world.answer = () => ({ status: 200, body: limits({}, { wochenlimitHalt: 0.9 }) });
  const { result, child } = await started(r);
  assert.equal(asked(r, "claude"), 2);
  assert.equal(r.state().halt, null);
  child.finish();
  await result;

  // Ist die Zeit um, wird neu gefragt.
  r.world.answer = () => ({ status: 200, body: limits() });
  r.world.now = new Date("2026-12-25T10:00:00Z");
  await r.harness(RUN);
  r.world.now = new Date("2026-12-28T06:00:01Z");
  r.world.probe = () => WEEK(0.01);
  r.world.runs.length = 0;
  const again = await started(r);
  again.child.finish();
  assert.equal((await again.result).ok, true);
});

test("Eine abgelehnte Anfrage hält immer an, eine Tagesgrenze unter dem Ende nicht", async (t) => {
  const r = ready(t);
  r.world.probe = () => WEEK(0.1, { status: "rejected", rateLimitType: "five_hour" });
  assert.match((await r.harness(RUN)).satz, /keine Anfragen mehr an, die Grenze ist erreicht/u);
  const other = ready(t);
  other.world.probe = () => WEEK(0.95, { rateLimitType: "five_hour" });
  const { result, child } = await started(other);
  child.finish();
  assert.equal((await result).ok, true);
});

test("Erreicht ein laufender Lauf die Schwelle, hält ihn das Stop-Skript an; hart beendet wird nichts, was rechtzeitig fertig wird", async (t) => {
  const r = ready(t);
  const { result, child } = await started(r);
  assert.equal(r.world.ticks[0].ms, 240000, "gefragt wird im Takt des Boards");
  await r.world.ticks[0].action();
  assert.equal(r.world.runs.length, 1, "unter der Schwelle geht es weiter");
  r.world.probe = () => WEEK(0.85);
  await r.world.ticks[0].action();
  const stop = r.world.runs[1];
  assert.deepEqual([stop.script, stop.slug], [".claude/bin/super-board-stop.sh", child.slug]);
  assert.equal(r.world.delays[0].ms, 10 * 60000);
  await r.world.ticks[0].action();
  assert.equal(r.world.runs.length, 2, "angehalten wird einmal");
  child.say("[10:00] dispatch lane=build card=7\n");
  child.finish();
  const done = await result;
  assert.match(done.satz, /^Angehalten: .*85 %/u);
  assert.ok(r.world.delays[0].stopped);
  assert.deepEqual(r.world.ended, []);
  assert.equal(r.state().halt.schwelle, 0.8);
});

test("Hält super-board nicht rechtzeitig an, beendet der Lauf nur, was er selbst gestartet hat", async (t) => {
  const r = ready(t, { settings: { ...READY, runner: { fristMinuten: 3 } } });
  const { result, child } = await started(r);
  r.world.probe = () => WEEK(0.99);
  await r.world.ticks[0].action();
  assert.equal(r.world.delays[0].ms, 3 * 60000);
  r.world.delays[0].action();
  const done = await result;
  assert.deepEqual(r.world.ended, [child]);
  assert.match(done.satz, /^Angehalten/u);
  assert.match(fs.readFileSync(done.daten.protokoll, "utf8"), /dauert zu lange, der Lauf wird beendet/u);
});

test("Fällt die Claude-Anmeldung während des Laufs aus, hält er an, statt jede Karte vergeblich anzufassen; ein Aussetzer allein genügt nicht", async (t) => {
  const r = ready(t);
  const { result, child } = await started(r);
  r.world.probe = () => ({ code: 1, stderr: "connection reset" });
  await r.world.ticks[0].action();
  assert.equal(r.world.runs.length, 1);
  r.world.probe = () => ({ code: 1, stdout: '{"error": "authentication_failed"}' });
  await r.world.ticks[0].action();
  assert.equal(r.world.runs.length, 2);
  child.finish();
  assert.match((await result).satz, /Claude-Anmeldung fehlt/u);
  assert.equal(r.state().halt.bis, null);
});

test("Mit einem falschen oder fehlenden Konto startet nichts", async (t) => {
  for (const [name, change, code, said] of [
    ["ein anderer bei GitHub", (r) => { r.world.github = { login: "ein-mensch", id: 5 }; }, "FALSCHES_GITHUB", /ein-mensch/u],
    ["GitHub abgelaufen", (r) => { r.world.github = null; }, "GITHUB"],
    ["niemand bei Claude", (r) => { r.world.claude = { loggedIn: false }; }, "CLAUDE_ANMELDUNG", /konto login claude --konto agent/u],
    ["ein anderes Abo", (r) => { r.world.claude = { loggedIn: true, email: "privat@example.invalid" }; }, "FALSCHES_CLAUDE", /agent@example\.invalid/u],
    ["ein Abo ohne Adresse", (r) => { r.world.claude = { loggedIn: true }; }, "FALSCHES_CLAUDE"],
    ["Claude antwortet nicht", (r) => { r.world.probe = () => ({ code: 1, stderr: "Credit balance is too low" }); }, "PROBE", /Credit balance/u],
  ]) await t.test(name, async (t2) => { const r = ready(t2); change(r); await refused(r, code, said); });
  await t.test("die Adresse in anderer Schreibweise ist dieselbe", async (t2) => {
    const r = ready(t2);
    r.world.claude.email = EMAIL.toUpperCase();
    const { result, child } = await started(r);
    child.finish();
    assert.equal((await result).ok, true);
  });
});

test("Stimmt am Projekt oder am Harness etwas nicht, startet nichts und der Grund steht da", async (t) => {
  // Die Board-Datei sagt claude-p; es gilt aber allein die Einstellung.
  await t.test("Laufart mit Sitzung", async (t2) => { await refused(ready(t2, { settings: { ...READY, projekte: { shop: { zweigeHochladen: true } } } }), "LAUFART", /--feld laufart --wert claude-p --projekt shop/u); });
  await t.test("Zweige hochladen nicht erlaubt", async (t2) => { await refused(ready(t2, { settings: { ...READY, projekte: { shop: { laufart: "claude-p", zweigeHochladen: false } } } }), "HOCHLADEN", /zweigeHochladen/u); });
  await t.test("kein Agentenkonto", async (t2) => { await refused(ready(t2, { settings: { ...READY, board: {} } }), "NICHT_BEREIT", /board\.agentenkonto/u); });
  await t.test("das Profil eines Menschen gilt", async (t2) => {
    await refused(ready(t2, { settings: { ...READY, profile: [{ id: "person", name: "Person", dienste: { github: { konto: "person" } } }], harness: { profil: "person" } } }), "NICHT_BEREIT", /„Person“/u);
  });
  await t.test("die Board-Datei ist weg", async (t2) => { const r = ready(t2); fs.rmSync(path.join(r.project, ".claude", "super-board", "configs", "shop.json")); await refused(r, "BOARD_DATEI_FEHLT"); });
  await t.test("das Projekt ist weg", async (t2) => { const r = ready(t2); fs.rmSync(r.project, { recursive: true, force: true }); await refused(r, "PROJEKT_FEHLT"); });
  await t.test("nicht eingerichtet", async (t2) => { const r = makeRunner(t2, { settings: READY }); await refused(r, "NICHT_EINGERICHTET"); assert.equal(fs.existsSync(r.runnerDir), false); });
  await t.test("eine Sitzung ruft den Lauf auf", async (t2) => {
    const r = ready(t2);
    const result = await r.ask(RUN, { session: true });
    assert.deepEqual([result.code, r.world.calls.length], ["NUR_PERSON", 0]);
  });
});

test("Auf einem Rechner arbeitet immer nur ein Agent", async (t) => {
  const RUNNER = '"C:\\Program Files\\Git\\bin\\bash.exe" .claude/bin/super-board-run.sh anderes';
  for (const [line, busy] of [
    [RUNNER, true], ["bash /c/x/.claude/bin/super-board-run.sh shop", true],
    ['"C:\\Users\\x\\claude.exe" -p "First operation: read. Run super-build for card 7 under super-board run 12"', true],
    ["/bin/sh /usr/bin/claude -p Run super-review for card 7 under super-board run 12", true],
    ['bash.exe -c "grep super-board-run.sh notizen.txt"', false], ["code.exe super-board-run.sh", false], ["C:\\Windows\\explorer.exe", false],
  ]) {
    await t.test(line, async (t2) => {
      const r = ready(t2);
      r.world.processes = `C:\\Windows\\explorer.exe\n${line}\r\n`;
      if (busy) {
        const result = await r.harness(RUN);
        assert.deepEqual([result.daten.gestartet, r.world.runs.length, r.world.fetched.length], [false, 0, 0]);
        assert.match(result.satz, /arbeitet schon ein Agent/u);
      } else { const { result, child } = await started(r); child.finish(); assert.equal((await result).ok, true); }
    });
  }
  await t.test("derselbe Lauf noch einmal", async (t2) => {
    const r = ready(t2);
    const { result, child } = await started(r);
    r.world.alive = [1000];
    r.outer.pid = 1001;
    const second = await r.harness(RUN);
    assert.deepEqual([second.ok, second.daten.gestartet], [true, false]);
    assert.equal(r.world.runs.length, 1);
    child.finish();
    await result;
  });
  await t.test("zwei Boards im selben Moment, bevor ein Prozess zu sehen ist", async (t2) => {
    const r = ready(t2);
    write(path.join(r.runnerDir, "zweites.json"), { ...read(path.join(r.runnerDir, "shop.json")), board: "zweites" });
    write(path.join(r.project, ".claude", "super-board", "configs", "zweites.json"), boardConfig());
    const { result, child } = await started(r);
    r.world.alive = [1000];
    r.outer.pid = 1001;
    let second = null;
    r.ask(["runner", "lauf", "--board", "zweites"]).then((answer) => { second = answer; });
    await until(() => second || r.world.runs.length > 1, "die Antwort des zweiten Laufs");
    assert.deepEqual([r.world.runs.length, second?.daten.gestartet], [1, false]);
    assert.match(second.satz, /Board shop/u);
    assert.deepEqual([(await r.harness(["runner", "stand", "--board", "zweites"])).daten.laeuft, (await r.harness(["runner", "stand", "--board", "shop"])).daten.laeuft], [false, true]);
    child.finish();
    await result;
  });
  for (const [name, lock, alive] of [
    ["eine Sperre von einem abgebrochenen Lauf", { board: "shop", pid: 555, seit: "2026-12-24T09:50:00Z" }, []],
    ["eine Sperre von vor dem Neustart, deren Nummer jetzt ein anderer hat", { board: "shop", pid: 555, seit: "2026-12-23T09:50:00Z" }, [555]],
    ["eine halb geschriebene Sperre", "{", []],
  ]) await t.test(`${name} hält nichts auf`, async (t2) => {
    const r = ready(t2);
    r.world.alive = alive;
    write(path.join(r.runnerDir, "lauf.lock"), lock);
    const { result, child } = await started(r);
    child.finish();
    assert.equal((await result).ok, true);
  });
});

test("Endet super-board mit einem Fehler, ist auch der Lauf ein Fehler und nennt das Protokoll", async (t) => {
  const r = ready(t);
  const { result, child } = await started(r);
  child.say("jq: error\n");
  child.finish(5);
  const failed = await result;
  assert.deepEqual([failed.ok, failed.code], [false, "SUPER_BOARD"]);
  assert.match(failed.satz, /Ausgang 5/u);
  assert.match(fs.readFileSync(failed.daten.protokoll, "utf8"), /jq: error/u);
  assert.match((await r.harness(["runner", "stand"])).satz, /shop/u);
});

test("Zwischen zwei Blicken kostet das Nachsehen höchstens eine Anfrage je Takt, und nur die neuesten Protokolle bleiben", async (t) => {
  const r = ready(t);
  for (let n = 10; n < 35; n += 1) write(path.join(r.runnerDir, `shop.lauf-2026-11-01-10-00-${n}.log`), "alt");
  write(path.join(r.runnerDir, "shop-zwei.lauf-2026-11-01-10-00-10.log"), "ein anderes Board");
  const once = async () => { r.world.runs.length = 0; const { result, child } = await started(r); child.say("] dispatch lane=build\n"); child.finish(); await result; };
  await once();
  r.world.now = new Date("2026-12-24T10:03:00Z");
  await once();
  assert.equal(asked(r, "claude"), 1);
  r.world.now = new Date("2026-12-24T10:05:00Z");
  await once();
  assert.equal(asked(r, "claude"), 2);
  const logs = fs.readdirSync(r.runnerDir).filter((name) => name.endsWith(".log"));
  assert.equal(logs.filter((name) => name.startsWith("shop.lauf-")).length, 20);
  assert.ok(logs.includes("shop.lauf-2026-12-24-10-05-00.log") && logs.includes("shop-zwei.lauf-2026-11-01-10-00-10.log"));
});

test("In der echten Git-Bash: Umgebung, Protokoll und das Stop-Skript wirken zusammen", { skip: !windows && "braucht die Git-Bash" }, async (t) => {
  const r = makeRunner(t, { settings: READY });
  // Ein kleines super-board: nennt, was es bekommt, und arbeitet, bis das Stop-Skript es bittet aufzuhören.
  write(path.join(r.origin, ".claude", "bin", "super-board-run.sh"), [
    "set -eu", 'echo "board=$1 autor=$GIT_AUTHOR_NAME ordner=$(basename "$PWD")"', 'echo "gh=$(cygpath -m "$GH_CONFIG_DIR")"', 'echo "fremd=${FIRMA_TOKEN:-keins}"', "command -v cygpath grep >/dev/null && echo werkzeuge=da",
    'echo "[10:00] dispatch lane=build card=7"', 'for i in $(seq 1 200); do [ -e ".claude/super-board/stop-$1" ] && { echo "sauber angehalten"; exit 0; }; sleep 0.1; done', "exit 9", "",
  ].join("\n"));
  write(path.join(r.origin, ".claude", "bin", "super-board-stop.sh"), 'mkdir -p .claude/super-board; touch ".claude/super-board/stop-$1"\n');
  write(path.join(r.origin, ".gitattributes"), "*.sh text eol=lf\n");
  r.push("kleines super-board");
  r.prepared();
  const children = [];
  t.after(() => { for (const child of children) if (child.exitCode === null) child.kill(); });
  r.outer.spawn = (file, args, options) => { const child = spawn(file, args, options); children.push(child); return child; };
  r.outer.end = (child) => { r.world.ended.push(child); return terminateProcessTree(child, { env: r.env }); };

  const pending = r.ask(RUN, { extra: { FIRMA_TOKEN: "fremd" } });
  const log = () => fs.readdirSync(r.runnerDir).filter((name) => name.includes(".lauf-") && name.endsWith(".log")).map((name) => fs.readFileSync(path.join(r.runnerDir, name), "utf8")).join("");
  await until(() => log().includes("dispatch"), "das Protokoll aus der Git-Bash");
  r.world.probe = () => WEEK(0.9);
  await r.world.ticks[0].action();
  const result = await pending;
  assert.match(result.satz, /^Angehalten/u, `${result.satz}\n${log()}`);
  const text = log();
  assert.match(text, /board=rootwork-lokal-lauf autor=shop-agent ordner=shop/u);
  assert.match(text, /gh=.*\.accounts\/agent\/gh/u);
  assert.match(text, /fremd=keins/u);
  assert.match(text, /werkzeuge=da/u);
  assert.match(text, /sauber angehalten/u);
  assert.deepEqual([result.daten.auftraege, result.daten.ausgang, r.world.ended.length], [1, 0, 0]);
});

test("Das Skript der geplanten Aufgabe ruft wirklich den Lauf auf und schreibt mit, was er sagt", { skip: !windows && "braucht Windows PowerShell" }, async (t) => {
  const r = makeRunner(t, { name: "Härness Büro" });
  await r.harness(SET_UP);
  const [action] = r.task().Actions;
  // Ohne Projekt endet der echte Lauf sofort, bevor er irgendetwas fragt oder startet.
  fs.rmSync(r.project, { recursive: true, force: true });
  const file = /-File "(.+)"$/u.exec(action.Arguments)[1];
  const ran = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { cwd: action.WorkingDirectory, env: r.env, encoding: "utf8" });
  assert.equal(ran.status, 1, ran.stderr);
  const output = fs.readFileSync(path.join(r.runnerDir, "shop.aufgabe.log"), "utf8");
  assert.match(output, /Das Projekt .*Härness Büro.* fehlt/u);
  assert.equal(r.state().letzterVersuch.ok, false);
  const { satz } = await r.harness(["runner", "stand", "--board", "shop"]);
  assert.match(satz, /Zuletzt nachgesehen/u);
});

test("Steht der Schalter für den Hauptzweig für das Projekt an, führt auch der Lauf im Hintergrund ohne Rückfrage zusammen", async (t) => {
  const r = ready(t);
  await setField(r.at(), { ebene: "projekt", id: "shop", feld: "nachMain", wert: true });
  const { result, child } = await started(r);
  assert.equal(child.slug, "rootwork-lokal-lauf");
  const copy = read(path.join(r.project, ".claude", "super-board", "configs", "rootwork-lokal-lauf.json"));
  assert.deepEqual([copy.merge_policy.default, copy.merge_policy.auto_max_lines, copy.human_approves_merge], ["auto", 0, false]);
  child.finish();
  await result;
});
