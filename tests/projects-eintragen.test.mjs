// Projekte und Claude-Konten, die nach dem Einrichten dazukommen oder wieder gehen: Plugin und Git-Schutz kommen mit dem Eintragen und gehen mit dem Austragen. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { command, installer, pluginOf } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { claudeKnows, claudeRefuses, eingerichtet, record, sessionStart, until } from "./update-helpers.mjs";

const HOOKS = ["post-checkout", "pre-push"];
const projekt = (box, name) => path.join(box.harness, "user-projects", name);
/** Die Hooks des Harness, die in diesem Ordner liegen. */
const hooks = (dir) => HOOKS.filter((name) => { try { return fs.readFileSync(path.join(dir, name), "utf8").includes("# rootwork-harness"); } catch { return false; } });
const hooksOf = (repo) => hooks(path.join(repo, ".git", "hooks"));
const enabled = (dir) => { try { return Object.values(read(path.join(dir, ".claude", "settings.local.json")).enabledPlugins ?? {}).includes(true); } catch { return false; } };
const registered = (box) => Object.keys(read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte ?? {}).sort();
/** Im Harness wird heute nicht mehr nachgesehen: So läuft neben dem Test kein Hintergrundprozess für die Fassung. */
const quiet = (box) => write(path.join(box.harness, "runtime", "harness", "update.json"), { versucht: new Date().toISOString() });

test("Ein später eingetragenes Projekt bekommt mit dem Eintragen auch den Git-Schutz, in jeder Arbeitskopie", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS, "So kommt ein Projekt beim Einrichten herein");
  const beta = makeRepo(projekt(box, "beta"));
  const answer = command(box, ["projekt", "eintragen", "--projekt", "beta"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(hooksOf(beta), HOOKS);
  assert.equal(enabled(beta), true);
  // Der Hook zeigt auf das eingerichtete Plugin und wirkt: Eine neue Arbeitskopie bekommt das Plugin.
  assert.ok(fs.readFileSync(path.join(beta, ".git", "hooks", "pre-push"), "utf8").includes(pluginOf(box.harness).replaceAll("\\", "/")));
  git(beta, "worktree", "add", "-q", "--detach", path.join(box.base, "beta-kopie"));
  assert.equal(enabled(path.join(box.base, "beta-kopie")), true);

  // Hook-Ordner je Arbeitskopie: Auch eine Arbeitskopie, die es schon gab, ist geschützt.
  const gamma = makeRepo(projekt(box, "gamma"));
  git(gamma, "config", "core.hooksPath", ".githooks");
  git(gamma, "worktree", "add", "-q", "--detach", path.join(box.base, "gamma-kopie"));
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "gamma"]).ok, true);
  assert.deepEqual([hooks(path.join(gamma, ".githooks")), hooks(path.join(box.base, "gamma-kopie", ".githooks"))], [HOOKS, HOOKS]);
  assert.equal(git(gamma, "status", "--porcelain"), "");
});

test("Eine Arbeitskopie im Ordner eines anderen Harness gehört dorthin: Hier wird sie weder eingerichtet noch angemahnt", (t) => {
  const box = eingerichtet(t);
  const repo = makeRepo(projekt(box, "alpha"));
  const alt = path.join(box.base, "harness-alt");
  write(path.join(alt, ".rootwork-harness.json"), {});
  const copy = path.join(alt, ".claude", "worktrees", "karte-1");
  git(repo, "worktree", "add", "-q", "--detach", copy);
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "alpha"]).ok, true);
  assert.equal(enabled(repo), true);
  assert.equal(enabled(copy), false);
  assert.doesNotMatch(command(box, ["rechner", "pruefen"]).satz, /karte-1/u);
});

test("Der Import trägt ein Projekt mit Git-Schutz ein; was nicht ging, steht im Satz", async (t) => {
  const box = eingerichtet(t);
  const dir = makeRepo(projekt(box, "importiert"));
  // Genau dieser Aufruf steht in core/importer/index.mjs.
  const { registerProject } = await import(pathToFileURL(path.join(pluginOf(box.harness), "core", "projects", "commands.mjs")).href);
  await registerProject({ harness: box.harness, cwd: box.harness, env: box.env, pluginRoot: pluginOf(box.harness) }, "importiert", dir);
  assert.deepEqual(hooksOf(dir), HOOKS);
  assert.deepEqual(registered(box), ["importiert"]);

  const eigen = makeRepo(projekt(box, "eigene-hooks"));
  write(path.join(eigen, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 0\n");
  const answer = command(box, ["projekt", "eintragen", "--projekt", "eigene-hooks"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.match(answer.satz, /eigene.*pre-push|pre-push.*eigene/u);
  assert.equal(fs.readFileSync(path.join(eigen, ".git", "hooks", "pre-push"), "utf8"), "#!/bin/sh\nexit 0\n");
});

test("Liegt ein Projekt jetzt unter user-projects, gilt sein früherer Ordner nicht weiter", (t) => {
  const box = eingerichtet(t);
  const frueher = makeRepo(path.join(box.base, "daneben", "umzug"));
  const eintrag = () => read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte.umzug;
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "umzug", "--ordner", frueher]).ok, true);
  assert.equal(eintrag().ordner, frueher);
  assert.equal(command(box, ["einstellung", "setzen", "--projekt", "umzug", "--feld", "zweigeHochladen", "--wert", "ja"]).ok, true);
  const jetzt = makeRepo(projekt(box, "umzug"));
  const answer = command(box, ["projekt", "eintragen", "--projekt", "umzug"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(eintrag(), { zweigeHochladen: true }, "Der alte Ordner ist weg, die übrigen Einstellungen bleiben");
  assert.equal(command(box, ["projekt", "liste"]).daten.projekte.find((row) => row.id === "umzug").ordner, jetzt);
  assert.deepEqual(hooksOf(jetzt), HOOKS);
});

test("Ein Ordner ohne eigenes Git wird eingetragen, ohne das Repo des Harness anzufassen", (t) => {
  const box = eingerichtet(t, { vorher: (b) => { fs.mkdirSync(b.harness, { recursive: true }); makeRepo(b.harness); } });
  const kopie = path.join(box.base, "harness-kopie");
  git(box.harness, "worktree", "add", "-q", "--detach", kopie);
  assert.equal(enabled(kopie), true);
  fs.mkdirSync(projekt(box, "notizen"), { recursive: true });
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "notizen"]).ok, true);
  assert.equal(enabled(projekt(box, "notizen")), true);
  assert.equal(command(box, ["projekt", "austragen", "--projekt", "notizen"]).ok, true);
  assert.equal(enabled(projekt(box, "notizen")), false);
  assert.deepEqual([enabled(box.harness), enabled(kopie), hooksOf(box.harness)], [true, true, HOOKS], "Der Harness selbst bleibt geschützt");
});

/** Welche Projekte der Start als neu eingetragen nennt. */
const added = (text) => /(?:ein neues Projekt|neue Projekte) \(([^)]*)\)/u.exec(text)?.[1] ?? "";

test("Ein neues Repo unter user-projects wird beim nächsten Start eingetragen und genannt, danach nicht mehr", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  assert.equal(added(sessionStart(box)), "", "Bekanntes wird nicht genannt");
  const beta = makeRepo(projekt(box, "beta"));
  fs.mkdirSync(projekt(box, "nur-ein-ordner"));
  // Eine Arbeitskopie eines Projekts ist kein eigenes Projekt, auch wenn sie hier liegt.
  git(projekt(box, "alpha"), "worktree", "add", "-q", "--detach", projekt(box, "alpha-karte-1"));
  const text = sessionStart(box);
  assert.equal(added(text), "„beta“");
  assert.match(text, /harness projekt austragen --projekt beta/u);
  assert.equal(text.includes("alpha-karte-1"), false, "auch die Startfrage bietet die Arbeitskopie nicht als Projekt an");
  assert.deepEqual(registered(box), ["alpha", "beta"]);
  assert.deepEqual([hooksOf(beta), enabled(beta)], [HOOKS, true]);
  assert.equal(added(sessionStart(box)), "");
});

test("Ein eingetragenes Projekt, das neu geklont wurde, bekommt Plugin und Git-Schutz beim nächsten Start wieder", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  fs.rmSync(projekt(box, "alpha"), { recursive: true, force: true, maxRetries: 5 });
  assert.equal(sessionStart(box).includes("alpha"), false, "Ein fehlender Ordner ist kein Fehler");
  makeRepo(projekt(box, "alpha"));
  sessionStart(box);
  assert.deepEqual([hooksOf(projekt(box, "alpha")), enabled(projekt(box, "alpha"))], [HOOKS, true]);
  // Auch der Befehl holt beides nach.
  fs.rmSync(path.join(projekt(box, "alpha"), ".git", "hooks", "pre-push"));
  assert.equal(command(box, ["projekt", "nachziehen"]).ok, true);
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS);
});

test("Austragen nimmt den Git-Schutz aus Repo und Arbeitskopien mit; das Projekt kommt nicht von selbst zurück", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  const beta = makeRepo(projekt(box, "beta"));
  const kopie = path.join(box.base, "beta-kopie");
  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "beta"]).ok, true);
  git(beta, "worktree", "add", "-q", "--detach", kopie);
  write(path.join(beta, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 0\n");
  const answer = command(box, ["projekt", "austragen", "--projekt", "beta"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual([hooksOf(beta), enabled(beta), enabled(kopie)], [[], false, false]);
  assert.equal(fs.existsSync(path.join(beta, ".git", "hooks", "pre-commit")), true, "Fremdes bleibt");
  assert.deepEqual(hooksOf(projekt(box, "alpha")), HOOKS, "Andere Projekte bleiben geschützt");

  assert.equal(sessionStart(box).includes("beta"), false, "auch die Startfrage bietet es nicht mehr an");
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(installer(box, ["update"]).ok, true);
  assert.equal(command(box, ["projekt", "nachziehen"]).ok, true);
  git(beta, "worktree", "add", "-q", "--detach", path.join(box.base, "beta-kopie-2"));
  assert.deepEqual(registered(box), ["alpha"]);
  assert.deepEqual([hooksOf(beta), enabled(beta), enabled(kopie), enabled(path.join(box.base, "beta-kopie-2"))], [[], false, false, false]);

  assert.equal(command(box, ["projekt", "eintragen", "--projekt", "beta"]).ok, true);
  assert.deepEqual([registered(box), hooksOf(beta), enabled(beta), enabled(kopie)], [["alpha", "beta"], HOOKS, true, true]);
});

test("Git-Schutz, den ein früheres Austragen liegen ließ, wird beim nächsten Start weggenommen", (t) => {
  const box = eingerichtet(t, { vorher: (b) => makeRepo(projekt(b, "alpha")) });
  quiet(box);
  const settings = path.join(box.harness, ".rootwork-harness", "settings.json");
  const { alpha: _gone, ...rest } = read(settings).projekte;
  write(settings, { ...read(settings), projekte: rest });
  // Der Hook, den die alte Fassung liegen ließ, schaltet in einer neuen Arbeitskopie nichts mehr ein.
  git(projekt(box, "alpha"), "worktree", "add", "-q", "--detach", path.join(box.base, "alpha-kopie"));
  assert.equal(enabled(path.join(box.base, "alpha-kopie")), false);
  sessionStart(box);
  assert.deepEqual([hooksOf(projekt(box, "alpha")), registered(box)], [[], []]);
});

test("Lässt sich ein neues Repo nicht eintragen, sagt der Start den Grund, und die anderen kommen trotzdem", (t) => {
  const box = eingerichtet(t);
  quiet(box);
  const kaputt = makeRepo(projekt(box, "a-kaputt"));
  write(path.join(kaputt, ".claude", "settings.local.json"), "{ das ist kein JSON");
  makeRepo(projekt(box, "b-gut"));
  const text = sessionStart(box);
  assert.match(text, /a-kaputt/u);
  assert.match(text, /lässt sich nicht lesen/u);
  assert.match(text, /b-gut/u);
  assert.deepEqual(registered(box), ["b-gut"], "Ein halb eingetragenes Projekt bleibt nicht stehen");
});

// ---- Claude-Konten -------------------------------------------------------------------------------------------------------------------

const kontoOrdner = (box, name) => path.join(box.harness, ".accounts", name, "claude");
/** Legt den Nachweis einer Claude-Anmeldung an, wie ihn das Verzeichnis der Dienste erwartet; der Inhalt ist ausgedacht. */
const angemeldet = (box, name) => {
  const [datei] = read(path.join(pluginOf(box.harness), "core", "accounts", "register.json")).clis.claude.beleg.dateien;
  return write(path.join(kontoOrdner(box, name), datei), { ausgedacht: true });
};
const traegt = (box, name) => claudeKnows(box, kontoOrdner(box, name)).installed.length === 1;

test("Ein später angemeldetes Claude-Konto bekommt das Plugin beim nächsten Start einer Sitzung", async (t) => {
  const box = eingerichtet(t);
  quiet(box);
  fs.mkdirSync(kontoOrdner(box, "ohne-anmeldung"), { recursive: true });
  angemeldet(box, "zweites");
  sessionStart(box);
  await until(box, () => traegt(box, "zweites") && record(box).claude.some((dir) => dir.includes("zweites")));
  assert.equal(traegt(box, "ohne-anmeldung"), false, "Erst wenn jemand angemeldet ist");
  const calls = claudeKnows(box, kontoOrdner(box, "zweites")).calls.length;
  sessionStart(box);
  await until(box, () => true);
  assert.equal(claudeKnows(box, kontoOrdner(box, "zweites")).calls.length, calls, "Beim nächsten Start ist nichts mehr zu tun");
});

test("Gleich nach dem Anmelden trägt der Harness das Plugin im neuen Claude-Konto ein", { skip: process.platform !== "win32" && "das Ersatzprogramm ist eine .cmd-Datei" }, (t) => {
  const box = eingerichtet(t);
  const [datei] = read(path.join(pluginOf(box.harness), "core", "accounts", "register.json")).clis.claude.beleg.dateien;
  // Ein claude, das nur anmeldet: Es legt den Nachweis in den Ordner, den ihm der Harness nennt.
  const programme = path.join(box.base, "programme");
  write(path.join(programme, "anmelden.mjs"), `import fs from "node:fs"; import path from "node:path"; fs.mkdirSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, ${JSON.stringify(datei)}), "{\\"ausgedacht\\":true}");`);
  write(path.join(programme, "claude.cmd"), `@"${process.execPath}" "%~dp0anmelden.mjs" %*\r\n`);
  const PATH = `${programme};${box.env.PATH ?? box.env.Path}`;
  const { Path: _alt, ...env } = box.env;
  command(box, ["konto", "anlegen", "Zweites Konto"]);
  const login = () => spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "cli.mjs"), "konto", "run", "--konto", "zweites-konto", "--anmelden", "--", "claude", "auth", "login"], { cwd: box.harness, env: { ...env, PATH }, encoding: "utf8" });
  claudeRefuses(box, { install: "Plugin-Stand gesperrt" }, kontoOrdner(box, "zweites-konto"));
  const refused = login();
  assert.equal(refused.status, 0, "Die Anmeldung selbst hat geklappt");
  assert.match(refused.stdout, /zweites-konto.*ohne den Harness.*Plugin-Stand gesperrt/u);
  claudeRefuses(box, {}, kontoOrdner(box, "zweites-konto"));
  assert.equal(login().stdout.trim(), "");
  assert.equal(traegt(box, "zweites-konto"), true);
  assert.ok(record(box).claude.some((dir) => dir.includes("zweites-konto")));
});

test("Nimmt Claude das Plugin in einem neuen Konto nicht an, sagt es der nächste Start, bis es klappt", async (t) => {
  const box = eingerichtet(t);
  quiet(box);
  angemeldet(box, "zweites");
  claudeRefuses(box, { install: "Plugin-Stand gesperrt" }, kontoOrdner(box, "zweites"));
  sessionStart(box);
  await until(box, () => record(box).claudeFehler);
  const text = sessionStart(box);
  assert.match(text, /zweites/u);
  assert.match(text, /Plugin-Stand gesperrt/u);
  claudeRefuses(box, {}, kontoOrdner(box, "zweites"));
  await until(box, () => true);
  sessionStart(box);
  await until(box, () => traegt(box, "zweites") && !record(box).claudeFehler);
  assert.equal(sessionStart(box).includes("Plugin-Stand gesperrt"), false);
});
