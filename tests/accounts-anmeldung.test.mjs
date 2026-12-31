// Anmelden aus dem Fenster und für den Installer: Eine Anmeldung landet im Profil, sagt, dass sie noch wartet, und lässt den Grund stehen, wenn sie scheitert.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { anmelden } from "../mod/core/accounts/anmeldung.mjs";
import { googleAnmelden } from "../mod/core/accounts/google-anmeldung.mjs";
import { context } from "../mod/core/cli.mjs";
import { state } from "../mod/core/profiles/index.mjs";
import { cliAsync, containsSecret, fakeGithub, logins } from "./accounts-helpers.mjs";
import { makeHarness, read, write } from "./helpers.mjs";
import { fakeGh } from "./install-helpers.mjs";

const PENDING = "authorization_pending";
const dev = (h) => context({ cwd: h.harness, env: { ...h.env, ROOTWORK_HARNESS_DEV: "1" } });
const profile = (h, id) => state(dev(h)).profile.find((entry) => entry.id === id);
const urls = (address) => ["--github-url", address, "--api-url", address];

test("Anmelden in einem Profil ohne gewähltes Konto: das Konto steht danach im Profil", async (t) => {
  const h = makeHarness(t);
  const github = await fakeGithub(t, { interval: 1 });
  h.cli(["profil", "anlegen", "Firma"]);
  h.cli(["profil", "dienst", "firma", "github"]);
  assert.equal(profile(h, "firma").dienste.github.zustand, "fehlt");
  const first = await cliAsync(h, ["konto", "login", "github", "--profil", "firma", ...urls(github)]);
  assert.equal(first.ok, true, first.satz);
  const ended = await cliAsync(h, ["konto", "warten", "github", "--profil", "firma"]);
  assert.equal(ended.ok, true, ended.satz);
  assert.equal(ended.daten.stand, "fertig");
  assert.deepEqual(profile(h, "firma").dienste.github, { konto: "person", zustand: "angemeldet", anmelden: "harness", grund: null, wem: "probe-konto" });
  assert.equal(containsSecret(first.stdout + ended.stdout), false);
});

test("Eine spätere Anmeldung ist sofort angeschlossen: Umgebung der Sitzungen, Git-Angaben, Zugangs-Profil und Agentenkonto", async (t) => {
  const h = makeHarness(t);
  write(h.env.ROOTWORK_GH, fakeGh({ "probe-konto": { id: 11, name: "Erika Muster" }, "agent-konto": { id: 77, name: "Der Agent" } }));
  const login = async (account, name) => {
    const github = await fakeGithub(t, { interval: 1, login: name });
    assert.equal((await cliAsync(h, ["konto", "login", "github", "--konto", account, ...urls(github)])).ok, true);
    return cliAsync(h, ["konto", "warten", "github", "--konto", account]);
  };
  const ended = await login("person", "probe-konto");
  // Ob Firma oder privat, weiß der Harness hier nicht; die Frage kommt einmal mit der Meldung.
  assert.match(ended.satz, /^Angemeldet als probe-konto\. Ist das Zugangs-Profil „Person“ für die Firma oder privat\?/u);
  const block = read(path.join(h.harness, ".claude", "settings.local.json")).env;
  assert.equal(block.GH_CONFIG_DIR, path.join(h.harness, ".accounts", "person", "gh"));
  assert.match(fs.readFileSync(path.join(h.harness, ".accounts", "person", "git", "gitconfig"), "utf8"), /11\+probe-konto@users\.noreply\.github\.com/u);
  const settings = () => read(path.join(h.harness, ".rootwork-harness", "settings.json"));
  assert.equal(settings().harness.profil, "person");
  assert.deepEqual(settings().profile, [{ id: "person", name: "Person", dienste: { github: { konto: "person" } }, zweckOffen: true }]);

  assert.equal((await login("agent", "agent-konto")).ok, true);
  assert.equal(settings().board.agentenkonto, "agent-konto");
  assert.equal(settings().harness.profil, "person", "die Sitzungen bleiben beim Menschen");
  const checked = h.cli(["konto", "check"]);
  assert.deepEqual(checked.daten.befunde.filter((entry) => entry.stufe === "fehler"), []);
});

test("Fehlt nach der Anmeldung noch etwas, sagt der Satz es; angemeldet ist das Konto trotzdem", async (t) => {
  const h = makeHarness(t);
  const github = await fakeGithub(t, { interval: 1 });
  await cliAsync(h, ["konto", "login", "github", "--konto", "person", ...urls(github)]);
  const ended = await cliAsync(h, ["konto", "warten", "github", "--konto", "person"]);
  assert.deepEqual([ended.ok, ended.daten.stand], [true, "fertig"]);
  assert.match(ended.satz, /^Angemeldet als probe-konto\. Noch offen: Git hat für das Konto person noch keinen Eintrag für Name und E-Mail\./u);
});

test("Was ein Mensch im eigenen Terminal anmeldet, ist danach genauso angeschlossen", (t) => {
  const h = makeHarness(t);
  // Das Ersatzprogramm legt den Nachweis dorthin, wohin der Harness es schickt.
  const program = write(path.join(h.base, "bin", "vercel.mjs"), "import fs from 'node:fs'; import path from 'node:path'; const at = process.argv[process.argv.indexOf('--global-config') + 1]; fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'auth.json'), JSON.stringify({ token: 'ausgedacht' }));");
  write(path.join(h.base, "bin", "vercel.cmd"), `@"${process.execPath}" "${program}" %*\r\n`);
  fs.chmodSync(write(path.join(h.base, "bin", "vercel"), `#!/bin/sh\nexec "${process.execPath}" "${program}" "$@"\n`), 0o755);
  const key = Object.keys(h.env).find((name) => name.toUpperCase() === "PATH");
  h.env[key] = `${path.join(h.base, "bin")}${path.delimiter}${h.env[key]}`;
  const ran = spawnSync(process.execPath, [path.join(h.plugin, "core", "cli.mjs"), "konto", "run", "--konto", "person", "--anmelden", "--", "vercel", "login"], { cwd: h.harness, env: h.env, encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  assert.deepEqual(read(path.join(h.harness, ".rootwork-harness", "settings.json")).profile, [{ id: "person", name: "Person", dienste: { vercel: { konto: "person" } } }]);
});

test("Ein genanntes Konto kommt ins genannte Profil; eine Wahl, die inzwischen jemand getroffen hat, bleibt", async (t) => {
  const h = makeHarness(t);
  const github = await fakeGithub(t, { interval: 1, answers: [PENDING] });
  h.cli(["profil", "anlegen", "Firma"]);
  h.cli(["profil", "anlegen", "Privat"]);
  await cliAsync(h, ["konto", "login", "github", "--konto", "wee", "--profil", "firma", ...urls(github)]);
  // Ein zweiter Klick aus einem anderen Profil nimmt die wartende Anmeldung und trägt sie auch dort ein.
  const again = await cliAsync(h, ["konto", "login", "github", "--konto", "wee", "--profil", "privat", ...urls(github)]);
  assert.equal(again.daten.stand, "wartet");
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--konto", "wee"])).ok, true);
  assert.deepEqual([profile(h, "firma").dienste.github.konto, profile(h, "privat").dienste.github.konto], ["wee", "wee"]);

  const later = await fakeGithub(t, { interval: 1, answers: [PENDING, PENDING, PENDING, PENDING] });
  h.cli(["profil", "anlegen", "Dritte"]);
  h.cli(["konto", "anlegen", "anderes"]);
  await cliAsync(h, ["konto", "login", "github", "--profil", "dritte", ...urls(later)]);
  h.cli(["profil", "dienst", "dritte", "github", "--konto", "anderes"]);
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--konto", "wee"])).ok, true);
  assert.equal(profile(h, "dritte").dienste.github.konto, "anderes");
});

test("Meldet ein Mensch einen Dienst im Terminal an, steht das Konto schon im Profil", (t) => {
  const h = makeHarness(t);
  h.cli(["profil", "anlegen", "Firma"]);
  const answer = h.cli(["konto", "login", "vercel", "--profil", "firma"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(answer.daten.stand, "terminal");
  assert.match(answer.satz, /im Terminal/u);
  assert.deepEqual([profile(h, "firma").dienste.vercel.konto, profile(h, "firma").dienste.vercel.zustand], ["person", "fehlt"]);
  logins(h.harness, "person", { vercel: true });
  assert.equal(profile(h, "firma").dienste.vercel.zustand, "angemeldet");
});

test("Der Grund einer gescheiterten Anmeldung bleibt beim Dienst stehen, bis eine klappt", async (t) => {
  const h = makeHarness(t);
  h.cli(["profil", "anlegen", "Firma"]);
  h.cli(["profil", "dienst", "firma", "github"]);
  const refused = await fakeGithub(t, { interval: 1, answers: ["access_denied"] });
  await cliAsync(h, ["konto", "login", "github", "--profil", "firma", ...urls(refused)]);
  const ended = await cliAsync(h, ["konto", "warten", "github", "--profil", "firma"]);
  assert.deepEqual([ended.ok, ended.ausgang, ended.code], [false, 1, "ANMELDUNG"]);
  assert.match(ended.satz, /abgelehnt/u);
  assert.match(profile(h, "firma").dienste.github.grund, /im Browser abgelehnt/u);

  const slow = await fakeGithub(t, { interval: 1, answers: [PENDING, PENDING] });
  await cliAsync(h, ["konto", "login", "github", "--profil", "firma", ...urls(slow)]);
  assert.match(profile(h, "firma").dienste.github.grund, /im Browser abgelehnt/u, "auch während die nächste noch wartet");
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--profil", "firma"])).ok, true);
  assert.equal(profile(h, "firma").dienste.github.grund, null);
});

test("Der Grund steht nur bei dem Profil, für das die Anmeldung versucht wurde, nicht bei einem gesunden mit demselben Konto", async (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto" });
  for (const name of ["Gesund", "Zweites"]) h.cli(["profil", "anlegen", name]);
  h.cli(["profil", "dienst", "gesund", "github", "--konto", "person"]);
  h.cli(["profil", "dienst", "zweites", "github"]);
  const grund = (id) => profile(h, id).dienste.github.grund;
  const refused = await fakeGithub(t, { interval: 1, answers: ["access_denied"] });
  await cliAsync(h, ["konto", "login", "github", "--profil", "zweites", ...urls(refused)]);
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--profil", "zweites"])).ok, false);
  assert.match(grund("zweites"), /im Browser abgelehnt/u);
  assert.equal(grund("gesund"), null);
  assert.equal(h.cli(["profil", "liste"]).text.match(/letzte Anmeldung/gu).length, 1);
  // Auch die nächste, noch wartende Anmeldung für das gesunde Profil macht aus dem alten Grund nicht seinen.
  const slow = await fakeGithub(t, { interval: 1, answers: [PENDING, PENDING] });
  await cliAsync(h, ["konto", "login", "github", "--profil", "gesund", "--ersetzen", ...urls(slow)]);
  assert.equal(grund("gesund"), null);
  await cliAsync(h, ["konto", "warten", "github", "--profil", "gesund"]);

  // Ein Versuch ganz ohne Profil gehört dorthin, wo der Dienst fehlt.
  h.cli(["profil", "dienst", "zweites", "github", "--konto", "firma"]);
  for (const account of ["person", "firma"]) {
    const again = await fakeGithub(t, { interval: 1, answers: ["access_denied"] });
    await cliAsync(h, ["konto", "login", "github", "--konto", account, "--ersetzen", ...urls(again)]);
    await cliAsync(h, ["konto", "warten", "github", "--konto", account]);
  }
  assert.equal(grund("gesund"), null);
  assert.match(grund("zweites"), /im Browser abgelehnt/u);
});

test("Kommt eine Anmeldung nicht einmal bis zum Browser, bleibt auch dieser Grund stehen; eine spätere auf anderem Weg räumt ihn weg", async (t) => {
  const h = makeHarness(t);
  h.cli(["profil", "anlegen", "Firma"]);
  h.cli(["profil", "dienst", "firma", "google", "--konto", "person"]);
  // Ohne die Projektdatei kommt Google nie bis zum Browser.
  const answer = await cliAsync(h, ["konto", "login", "google", "--profil", "firma"]);
  assert.equal(answer.ok, false);
  assert.match(profile(h, "firma").dienste.google.grund, /Projektdatei/u);
  const later = new Date(Date.now() + 5000);
  const login = write(path.join(h.harness, ".accounts", "person", "google-workspace", "probe@example.org.json"), { scopes: [] });
  fs.utimesSync(login, later, later);
  assert.deepEqual([profile(h, "firma").dienste.google.zustand, profile(h, "firma").dienste.google.grund], ["angemeldet", null]);
});

test("Eine wartende Anmeldung sagt es in Satz und Daten; „warten“ endet erst mit dem Ergebnis", async (t) => {
  const h = makeHarness(t);
  const github = await fakeGithub(t, { interval: 1, answers: [PENDING, PENDING] });
  const first = await cliAsync(h, ["konto", "login", "github", "--konto", "person", ...urls(github)]);
  assert.equal(first.daten.stand, "wartet");
  assert.match(first.satz, /noch nicht angemeldet/iu);
  assert.ok(first.satz.includes(first.daten.adresse) && first.satz.includes(first.daten.code));
  assert.equal(first.daten.warten, "harness konto warten github --konto person");
  const started = Date.now();
  const ended = await cliAsync(h, ["konto", "warten", "github", "--konto", "person"]);
  assert.ok(Date.now() - started > 1000, "es wurde wirklich gewartet");
  assert.deepEqual([ended.ok, ended.daten.name], [true, "probe-konto"]);
  const none = await cliAsync(h, ["konto", "warten", "google", "--konto", "person"]);
  assert.deepEqual([none.ok, none.code], [false, "KEINE_ANMELDUNG"]);
});

test("Wird der Vorgang im Hintergrund beendet, endet das Warten mit einem Grund", async (t) => {
  const h = makeHarness(t);
  write(path.join(h.harness, "runtime", "harness", "anmeldungen", "github-person.json"), { dienst: "github", konto: "person", pid: 999999, stand: "wartet", bis: new Date(Date.now() + 600_000).toISOString() });
  const ended = await cliAsync(h, ["konto", "warten", "github", "--konto", "person"]);
  assert.deepEqual([ended.ok, ended.code], [false, "ANMELDUNG"]);
  assert.match(ended.satz, /nicht bestätigt/u);
});

const PROJEKT = { installed: { client_id: "probe.apps.example", client_secret: "probe-ohne-wert", token_uri: "https://oauth2.googleapis.com/token" } };

test("Google wartet mindestens 10 Minuten, und die Frist lässt sich verlängern", async (t) => {
  const h = makeHarness(t);
  const folder = path.join(h.harness, ".accounts", "person", "google-workspace");
  write(path.join(folder, "client.json"), PROJEKT);
  const file = path.join(h.harness, "runtime", "harness", "anmeldungen", "google-person.json");
  // Lehnt die Zustimmung ab, damit der Ablauf endet: Der `state` steht in der Weiterleitung.
  const refuse = async (address) => {
    const to = new URL((await fetch(address, { redirect: "manual" })).headers.get("location"));
    await fetch(`${to.searchParams.get("redirect_uri")}?state=${to.searchParams.get("state")}&error=access_denied`);
  };
  const minutes = async () => {
    let wait = null;
    await anmelden({ harness: h.harness, dienst: "google", konto: "person", ordner: folder, art: "google", google: { projektdatei: "client.json", rechte: ["openid"] } }, {
      oeffnen: (address) => { wait = (Date.parse(read(file).bis) - Date.now()) / 60_000; refuse(address); },
    });
    return wait;
  };
  const usual = await minutes();
  assert.ok(usual > 9.9, `mindestens 10 Minuten, nicht ${usual}`);
  assert.equal(read(file).stand, "fehler");
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "konten.anmeldefristMin", "--wert", "25"]).ok, true);
  assert.ok((await minutes()) > 24.9);
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "konten.anmeldefristMin", "--wert", "5"]).code, "WERT_FALSCH");
});

test("Eine wartende Google-Anmeldung zählt nur für die Adresse, für die sie begonnen hat", async (t) => {
  const h = makeHarness(t);
  const file = path.join(h.harness, "runtime", "harness", "anmeldungen", "google-person.json");
  // Dieser Testprozess steht für den Vorgang im Hintergrund, der noch wartet.
  const waiting = (verlangt) => write(file, { dienst: "google", konto: "person", pid: process.pid, stand: "wartet", adresse: "http://127.0.0.1:1/start/probe", bis: new Date(Date.now() + 600_000).toISOString(), seit: "2026-01-01T00:00:00.000Z", ...(verlangt ? { verlangt } : {}) });
  const login = (...args) => h.cli(["konto", "login", "google", "--konto", "person", ...args]);
  waiting("erste@example.org");
  for (const args of [["--google-adresse", "Erste@example.org"], []]) {
    const same = login(...args);
    assert.deepEqual([same.ok, same.daten.stand], [true, "wartet"], same.satz);
    assert.match(same.satz, /Der Browser ist schon offen/u);
    assert.equal("verlangt" in same.daten, false);
  }
  // Eine andere Adresse beginnt eine neue Anmeldung; ohne Projektdatei endet sie hier noch vor dem Browser.
  for (const begun of ["erste@example.org", null]) {
    waiting(begun);
    const other = login("--google-adresse", "zweite@example.org");
    assert.equal(other.ok, false, other.satz);
    assert.match(other.satz, /Projektdatei/u);
  }
});

test("Endet eine abgelöste Anmeldung später, bleibt der Stand der neuen stehen", async (t) => {
  const h = makeHarness(t);
  const folder = path.join(h.harness, ".accounts", "person", "gh");
  const file = path.join(h.harness, "runtime", "harness", "anmeldungen", "github-person.json");
  const newer = { dienst: "github", konto: "person", pid: process.pid, stand: "wartet", adresse: "https://example.org/neu", bis: new Date(Date.now() + 600_000).toISOString(), seit: "2026-02-01T00:00:00.000Z", profile: ["firma"] };
  write(file, newer);
  h.cli(["profil", "anlegen", "Firma"]);
  const refused = await fakeGithub(t, { interval: 1, answers: ["access_denied"] });
  await anmelden({ harness: h.harness, dienst: "github", konto: "person", ordner: folder, art: "geraetecode", githubUrl: refused, apiUrl: refused, seit: "2026-01-01T00:00:00.000Z" }, { schlafen: async () => {} });
  assert.deepEqual(read(file), newer);
});

test("Google gibt vor Ablauf der 10 Minuten nicht auf", async (t) => {
  const h = makeHarness(t);
  const folder = path.join(h.harness, ".accounts", "person", "google-workspace");
  write(path.join(folder, "client.json"), PROJEKT);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let ended = null;
  let opened;
  const open = new Promise((done) => { opened = done; });
  const run = googleAnmelden({ ordner: folder, rechte: ["openid"], oeffnen: opened }).catch((error) => { ended = error.message; });
  await open;
  t.mock.timers.tick(9 * 60_000);
  await new Promise((done) => setImmediate(done));
  assert.equal(ended, null);
  t.mock.timers.tick(61_000);
  await run;
  assert.match(ended, /innerhalb von 10 Minuten/u);
});

test("Läuft der Jahres-Zugang von Claude ab, führt „Anmelden“ zur Erneuerung", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { claude: true });
  h.cli(["profil", "anlegen", "Firma"]);
  h.cli(["profil", "dienst", "firma", "claude", "--konto", "person"]);
  const year = write(path.join(h.harness, ".accounts", "person", "claude", "token.env"), "CLAUDE_CODE_OAUTH_TOKEN=ersatz\n");
  assert.equal(/Jahres-Zugang/u.test(h.cli(["konto", "login", "claude", "--profil", "firma"]).satz), false, "ein frischer Zugang braucht nichts");
  const old = new Date(Date.now() - 350 * 86_400_000);
  fs.utimesSync(year, old, old);
  const answer = h.cli(["konto", "login", "claude", "--profil", "firma"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.match(answer.satz, /Jahres-Zugang.*läuft in 1[45] Tagen ab/u);
  assert.equal(answer.daten.stand, "terminal");
  assert.match(answer.daten.zeilen[0], /^node ".*cli\.mjs" konto login claude --konto person --jahr$/u, "der fertige Befehl für das eigene Terminal");
});

test("Ein weiteres Konto entsteht aus einem gewöhnlichen Namen, und ein Befehl legt es an und meldet es an", async (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "erstes-konto" });
  assert.deepEqual([h.cli(["konto", "anlegen", "Zweites GitHub"]).daten.konto, h.cli(["konto", "anlegen", "Zweites GitHub"]).daten.konto], ["zweites-github", "zweites-github"], "noch leer: dasselbe Konto");
  assert.equal(h.cli(["konto", "anlegen", "Büro & Söhne"]).daten.konto, "buero-soehne");
  assert.equal(h.cli(["konto", "anlegen", "CON"]).daten.konto, "con");
  assert.equal(h.cli(["konto", "anlegen", "???"]).daten.konto, "konto");
  assert.equal(h.cli(["konto", "status"]).daten.standard, "person", "ein leeres Konto stellt keine Sitzung um");

  const github = await fakeGithub(t, { interval: 1, login: "zweites-konto" });
  h.cli(["profil", "anlegen", "Firma"]);
  const first = await cliAsync(h, ["konto", "login", "github", "--neues-konto", "Kunde Nord", "--profil", "firma", ...urls(github)]);
  assert.equal(first.ok, true, first.satz);
  assert.equal(first.daten.konto, "kunde-nord");
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--konto", "Kunde Nord"])).daten.name, "zweites-konto");
  assert.equal(profile(h, "firma").dienste.github.konto, "kunde-nord");
  assert.equal(h.cli(["konto", "status"]).daten.standard, "person");
  assert.deepEqual(state(dev(h)).zugaenge.find((service) => service.id === "github").namen, { person: "erstes-konto", "kunde-nord": "zweites-konto" });

  // Ein Name, unter dem schon jemand angemeldet ist, wird nie überschrieben.
  for (const args of [["konto", "anlegen", "Person"], ["konto", "login", "github", "--neues-konto", "Kunde Nord"]]) {
    const refused = await cliAsync(h, args);
    assert.deepEqual([refused.ok, refused.code], [false, "KONTO_VORHANDEN"]);
    assert.match(refused.satz, /anderen Namen/u);
  }
  assert.equal(h.cli(["konto", "anlegen", "person", "--erwartet", "gh=erstes-konto"]).ok, true, "ergänzen geht weiter");
});

const days = (count) => new Date(Date.now() + count * 86_400_000 + 3_600_000);

test("Vor dem Ablauf warnt der Harness bei jedem Dienst, der ihn nennt, und schweigt, wo nichts steht", async (t) => {
  const h = makeHarness(t);
  const account = (...parts) => path.join(h.harness, ".accounts", "person", ...parts);
  logins(h.harness, "person", { gh: "probe-konto", claude: true, vercel: true });
  h.cli(["profil", "anlegen", "Firma"]);
  for (const service of ["github", "claude", "vercel", "google"]) h.cli(["profil", "dienst", "firma", service, "--konto", "person"]);
  h.cli(["einstellung", "setzen", "--feld", "profil", "--wert", "firma"]);
  const states = () => Object.fromEntries(Object.entries(profile(h, "firma").dienste).map(([id, value]) => [id, value.tage ?? value.zustand]));
  assert.deepEqual(states(), { github: "angemeldet", claude: "angemeldet", vercel: "angemeldet", google: "fehlt" });

  write(account("vercel", "auth.json"), { token: "ausgedacht", expiresAt: Math.floor(days(5).getTime() / 1000) });
  write(account("claude", ".credentials.json"), { claudeAiOauth: { accessToken: "ausgedacht", refreshToken: "ausgedacht", expiresAt: days(-1).getTime(), refreshTokenExpiresAt: days(3).getTime() } });
  assert.deepEqual(states(), { github: "angemeldet", claude: 3, vercel: 5, google: "fehlt" });
  const start = h.hook({ hook_event_name: "SessionStart", source: "startup" }).hookSpecificOutput.additionalContext;
  assert.match(start, /Anmeldung bei vercel \(person\) läuft in 5 Tagen ab\. Neu anmelden: harness konto login vercel --profil firma/u);
  assert.match(start, /Anmeldung bei claude \(person\) läuft in 3 Tagen ab/u);
  assert.equal(start.includes("ausgedacht"), false);

  // „konto check“ warnt vor denselben Abläufen, dazu vor dem des Jahres-Zugangs.
  const warned = () => h.cli(["konto", "check", "--konto", "person"]).daten.befunde.filter((entry) => ["ABLAUF", "CLAUDE_JAHRESZUGANG"].includes(entry.code));
  assert.deepEqual(warned().map((entry) => [entry.stufe, entry.text]), [
    ["warnung", "Konto person: die Anmeldung bei Claude läuft in 3 Tagen ab; neu anmelden: harness konto login claude --konto person"],
    ["warnung", "Konto person: die Anmeldung bei Vercel läuft in 5 Tagen ab; neu anmelden: harness konto login vercel --konto person"],
  ]);
  const year = write(account("claude", "token.env"), "CLAUDE_CODE_OAUTH_TOKEN=ausgedacht\n");
  fs.utimesSync(year, days(-364), days(-364));
  assert.match(warned().find((entry) => entry.code === "CLAUDE_JAHRESZUGANG")?.text ?? "", /Jahres-Zugang von Claude (?:läuft (?:heute|morgen) ab|ist abgelaufen).*konto login claude --konto person --jahr/u);
  fs.rmSync(year);

  // Ein Zugang, den sein Programm selbst verlängert, läuft nicht ab; ein abgelaufener heißt auch so; ein geleerter fehlt.
  write(account("vercel", "auth.json"), { token: "ausgedacht", refreshToken: "ausgedacht", expiresAt: Math.floor(days(-1).getTime() / 1000) });
  assert.equal(states().vercel, "angemeldet");
  write(account("vercel", "auth.json"), { token: "ausgedacht", expiresAt: Math.floor(days(-1).getTime() / 1000) });
  assert.match(h.hook({ hook_event_name: "SessionStart", source: "startup" }).hookSpecificOutput.additionalContext, /vercel \(person\) ist abgelaufen/u);
  write(account("vercel", "auth.json"), {});
  assert.equal(states().vercel, "fehlt");

  // GitHub nennt den Ablauf nur bei der Anmeldung: Er wird dort festgehalten, ohne den Zugang.
  const github = await fakeGithub(t, { interval: 1, extra: { expires_in: 20 * 86_400 } });
  await cliAsync(h, ["konto", "login", "github", "--konto", "person", ...urls(github)]);
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--konto", "person"])).ok, true);
  assert.equal(states().github, "angemeldet", "ein Zugang für 20 Tage warnt erst gegen Ende");
  const register = path.join(h.harness, ".accounts", "accounts.json");
  const saved = read(register);
  // 18 Tage später.
  Object.assign(saved.konten.person.ablauf.gh[0], { seit: days(-18).toISOString(), bis: days(2).toISOString() });
  write(register, saved);
  fs.utimesSync(account("gh", "hosts.yml"), days(-19), days(-19));
  assert.equal(states().github, 2);
  assert.equal(containsSecret(JSON.stringify(saved)), false);
  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(account("gh", "hosts.yml"), later, later);
  assert.equal(states().github, "angemeldet", "danach auf anderem Weg ersetzt: Die alte Frist sagt nichts mehr");
});
