// Zugangs-Profile: anlegen, ändern, wechseln. Ein Wechsel ändert die Umgebung; die Anmeldungen bleiben, und kein Befehl gibt einen Wert aus.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { context } from "../mod/core/cli.mjs";
import { environment, state } from "../mod/core/profiles/index.mjs";
import { handle } from "../mod/core/profiles/session-start.mjs";
import { makeHarness, read, write } from "./helpers.mjs";
import { containsSecret, logins } from "./accounts-helpers.mjs";

/** Zwei Konten mit Anmeldungen und zwei Profile, angelegt über den Befehl. */
function twoProfiles(t) {
  const h = makeHarness(t);
  logins(h.harness, "firma", { gh: "firmen-konto", claude: true, supabase: true });
  logins(h.harness, "privat", { gh: "privat-konto" });
  write(path.join(h.harness, ".accounts", "accounts.json"), { schemaVersion: 1, konten: { firma: { git: { name: "Firma", email: "git@example.com" } }, privat: {} }, standard: "privat" });
  assert.equal(h.cli(["profil", "anlegen", "Büro Firma"]).daten.id, "buero-firma");
  assert.equal(h.cli(["profil", "anlegen", "Privat"]).ok, true);
  for (const args of [["buero-firma", "github", "--konto", "firma"], ["buero-firma", "claude", "--konto", "firma"], ["buero-firma", "rootwork", "--adresse", "https://rootwork.example"], ["privat", "github", "--konto", "privat"]]) {
    const done = h.cli(["profil", "dienst", ...args]);
    assert.equal(done.ok, true, done.satz);
  }
  return h;
}
// Die Module kommen aus dem Quellordner; ohne Installation zeigt ihnen die Entwickler-Angabe den Harness.
const dev = (h, extra = {}) => context({ cwd: h.harness, env: { ...h.env, ROOTWORK_HARNESS_DEV: "1", ...extra } });
const choose = (h, id) => h.cli(["einstellung", "setzen", "--feld", "profil", "--wert", id]);
const ghDir = (h, account) => path.join(h.harness, ".accounts", account, "gh");

test("Profile stehen in den Einstellungen; die Anzeige nennt Konto und Zustand", (t) => {
  const h = twoProfiles(t);
  const saved = read(path.join(h.harness, ".rootwork-harness", "settings.json")).profile;
  assert.deepEqual(saved[0], { id: "buero-firma", name: "Büro Firma", dienste: { github: { konto: "firma" }, claude: { konto: "firma" }, rootwork: { adresse: "https://rootwork.example" } }, selbstBenannt: true });
  const shown = state(dev(h));
  assert.equal(shown.profile[0].dienste.github.zustand, "angemeldet");
  assert.equal(shown.profile[0].dienste.rootwork.konto, "https://rootwork.example");
  assert.equal(shown.profile[1].dienste.github.konto, "privat");
  const github = shown.zugaenge.find((service) => service.id === "github");
  assert.deepEqual(github.konten, ["privat", "firma"]);
  assert.deepEqual(github.namen, { firma: "firmen-konto", privat: "privat-konto" });
  assert.equal(shown.zugaenge.find((service) => service.id === "canva").anmelden, "claude");
  assert.ok(shown.nichtWaehlbar.some((service) => service.id === "shopify" && service.grund));
  assert.equal(containsSecret(JSON.stringify(shown)), false);
});

test("Name und E-Mail für Git sind keine Anmeldung bei GitHub; dazu gehört die von gh", (t) => {
  const h = twoProfiles(t);
  const identity = "[user]\n\tname = Probe\n\temail = probe@example.com\n";
  for (const account of ["firma", "leer"]) write(path.join(h.harness, ".accounts", account, "git", "gitconfig"), identity);
  h.cli(["profil", "anlegen", "Leer"]);
  h.cli(["profil", "dienst", "leer", "github", "--konto", "leer"]);
  const github = (id) => h.cli(["fenster", "lokal"]).daten.profile.find((profile) => profile.id === id).dienste.github;
  assert.equal(github("leer").zustand, "fehlt");
  assert.equal(github("buero-firma").zustand, "angemeldet");
  assert.equal(h.cli(["fenster", "lokal"]).daten.anmeldungen.some((entry) => entry.konto === "leer"), false);
  // Neue Git-Angaben räumen auch den Grund einer gescheiterten Anmeldung nicht weg.
  const failed = { dienst: "github", konto: "leer", stand: "fehler", satz: "Die Anmeldung wurde im Browser abgelehnt.", seit: "2026-01-01T00:00:00.000Z" };
  write(path.join(h.harness, "runtime", "harness", "anmeldungen", "github-leer.json"), failed);
  assert.equal(github("leer").grund, failed.satz);
});

test("ein Profilwechsel ändert die Umgebung für den nächsten Befehl und die nächste Sitzung", async (t) => {
  const h = twoProfiles(t);
  assert.equal(choose(h, "buero-firma").ok, true);
  let ctx = dev(h);
  assert.equal(environment(ctx).GH_CONFIG_DIR, ghDir(h, "firma"));
  assert.equal(environment(ctx).CLAUDE_CONFIG_DIR, path.join(h.harness, ".accounts", "firma", "claude"));
  assert.match(environment(ctx).GIT_CONFIG_GLOBAL, /firma[\\/]git[\\/]gitconfig$/u);
  assert.equal(containsSecret(JSON.stringify(environment(ctx))), false, "nie ein Token, nur Pfade");

  const file = path.join(h.base, "session-env.sh");
  ctx = { ...dev(h, { CLAUDE_ENV_FILE: file }), oldHarness: false };
  const answer = await handle({ hook_event_name: "SessionStart" }, ctx);
  const written = fs.readFileSync(file, "utf8");
  assert.ok(written.includes(`export GH_CONFIG_DIR='${ghDir(h, "firma")}'`));
  assert.equal(/CLAUDE_CONFIG_DIR/u.test(written), false, "eine Sitzung bekommt nie ein anderes Claude-Konto");
  assert.match(written, /^export PYTHONUTF8=1$/mu);
  assert.match(answer.context, /Büro Firma/u);
  assert.match(answer.context, /Konto firma: GitHub \(firmen-konto\)/u);
  assert.equal(containsSecret(written + answer.context), false);

  // Derselbe Weg über den Hook des Plugins, wie ihn die App aufruft.
  const hooked = path.join(h.base, "hooked-env.sh");
  h.env.CLAUDE_ENV_FILE = hooked;
  assert.match(h.hook({ hook_event_name: "SessionStart", source: "startup" }).hookSpecificOutput.additionalContext, /Büro Firma/u);
  assert.ok(fs.readFileSync(hooked, "utf8").includes(ghDir(h, "firma")));

  assert.equal(choose(h, "privat").ok, true);
  assert.equal(environment(dev(h)).GH_CONFIG_DIR, ghDir(h, "privat"));
  const run = h.cli(["konto", "env", "--konto", "firma", "--shell", "json"]);
  assert.equal(run.daten.konto, "firma", "die Anmeldungen bleiben, nur die Wahl ändert sich");
});

test("PowerShell bekommt die Pfade der Konten vor den Befehl, und zwar die vom Start der Sitzung", (t) => {
  const h = twoProfiles(t);
  choose(h, "buero-firma");
  const powershell = (command) => h.hook({ hook_event_name: "PreToolUse", tool_name: "PowerShell", tool_input: { command, description: "x" }, session_id: "s1" })?.hookSpecificOutput;
  assert.equal(powershell("gh auth status"), undefined, "vor dem Start der Sitzung ist nichts bekannt");
  h.hook({ hook_event_name: "SessionStart", source: "startup", session_id: "s1" });
  const first = powershell("gh auth status").updatedInput;
  assert.ok(first.command.includes(`$env:GH_CONFIG_DIR = '${ghDir(h, "firma")}'; `));
  assert.ok(first.command.endsWith("; gh auth status"));
  assert.equal(first.description, "x");
  assert.equal(/CLAUDE_CONFIG_DIR/u.test(first.command), false);
  choose(h, "privat");
  assert.ok(powershell("gh auth status").updatedInput.command.includes(ghDir(h, "firma")), "ein Wechsel gilt wie in Bash ab dem nächsten Start");
  h.hook({ hook_event_name: "SessionStart", source: "resume", session_id: "s1" });
  assert.ok(powershell("gh auth status").updatedInput.command.includes(ghDir(h, "privat")));
  assert.match(powershell("param($x) gh").additionalContext, /gilt das Zugangs-Profil nicht/u);
  assert.equal(h.hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "s1" }), null);
});

// Ausgedachte Zugänge, wie sie eine Anwendung in die Umgebung legt; „behalten“ ist einer von einem Dienst, den das Profil nicht nennt.
const FOREIGN = { GH_TOKEN: "fremd-1", GITHUB_TOKEN: "fremd-2", ANTHROPIC_API_KEY: "fremd-3", CLAUDE_CODE_OAUTH_TOKEN: "fremd-4", SUPABASE_ACCESS_TOKEN: "fremd-5", VERCEL_TOKEN: "behalten" };

test("ein fremder Schlüssel aus der Umgebung schlägt das gewählte Konto nicht, weder in Bash noch in PowerShell noch in eigenen Programmen", (t) => {
  const h = twoProfiles(t);
  h.cli(["profil", "dienst", "buero-firma", "supabase", "--konto", "firma"]);
  choose(h, "buero-firma");
  Object.assign(h.env, FOREIGN);
  const names = Object.keys(FOREIGN);
  const left = (shown) => names.filter((name) => shown.includes(FOREIGN[name]));

  h.env.CLAUDE_ENV_FILE = path.join(h.base, "bash-env.sh").replaceAll("\\", "/");
  h.hook({ hook_event_name: "SessionStart", source: "startup", session_id: "s1" });
  const bash = spawnSync("bash", ["-c", `. "$CLAUDE_ENV_FILE"; env; echo "ordner=$GH_CONFIG_DIR"`], { env: h.env, encoding: "utf8" });
  assert.deepEqual(left(bash.stdout), ["VERCEL_TOKEN"], bash.stderr);
  assert.ok(bash.stdout.includes(`ordner=${ghDir(h, "firma")}`));

  const show = names.map((name) => `"${name}=$env:${name}"`).join("; ");
  const { command } = h.hook({ hook_event_name: "PreToolUse", tool_name: "PowerShell", tool_input: { command: show }, session_id: "s1" }).hookSpecificOutput.updatedInput;
  if (process.platform === "win32") assert.deepEqual(left(spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { env: h.env, encoding: "utf8" }).stdout), ["VERCEL_TOKEN"]);
  else assert.ok(command.startsWith("$env:GH_TOKEN = $null; "));

  assert.deepEqual(left(JSON.stringify(environment(dev(h)))), ["VERCEL_TOKEN"]);
  // Wer einen davon wirklich braucht, stellt ihn ausdrücklich ein.
  assert.equal(h.cli(["einstellung", "setzen", "--feld", "konten.behalte", "--wert", "ANTHROPIC_API_KEY"]).ok, true);
  assert.deepEqual(left(JSON.stringify(environment(dev(h)))), ["ANTHROPIC_API_KEY", "VERCEL_TOKEN"]);
});

test("nennt das Profil nur einen Dienst ohne Ordner in der Sitzung, fällt der fremde Schlüssel in PowerShell trotzdem weg", (t) => {
  const h = twoProfiles(t);
  h.cli(["profil", "anlegen", "Nur Vercel"]);
  h.cli(["profil", "dienst", "nur-vercel", "vercel", "--konto", "firma"]);
  choose(h, "nur-vercel");
  h.hook({ hook_event_name: "SessionStart", source: "startup", session_id: "s1" });
  const { command } = h.hook({ hook_event_name: "PreToolUse", tool_name: "PowerShell", tool_input: { command: "vercel ls" }, session_id: "s1" }).hookSpecificOutput.updatedInput;
  assert.equal(command, "$env:VERCEL_TOKEN = $null; vercel ls");
});

test("fehlt im Profil eine Anmeldung, sagt es der Sitzungsstart; neben dem alten Harness nur die Konten", async (t) => {
  const h = twoProfiles(t);
  h.cli(["profil", "dienst", "privat", "vercel", "--konto", "privat"]);
  choose(h, "privat");
  const file = path.join(h.base, "session-env.sh");
  const ctx = { ...dev(h, { CLAUDE_ENV_FILE: file }), oldHarness: false };
  const answer = await handle({ hook_event_name: "SessionStart" }, ctx);
  assert.match(answer.context, /vercel \(privat\) nicht angemeldet/u);
  assert.match(answer.context, /harness konto login vercel --profil privat/u);
  assert.equal(await handle({ hook_event_name: "SessionStart" }, { ...ctx, oldHarness: true }), null);
});

test("umbenennen und löschen: nur ein nicht gewähltes Profil wird gelöscht", (t) => {
  const h = twoProfiles(t);
  choose(h, "privat");
  assert.equal(h.cli(["profil", "umbenennen", "privat", "Zuhause"]).ok, true);
  const refused = h.cli(["profil", "loeschen", "privat"]);
  assert.equal(refused.code, "PROFIL_GEWAEHLT");
  assert.match(refused.satz, /auf der Ebene Profil für alles ohne eigene Wahl/u);
  assert.equal(h.cli(["profil", "loeschen", "buero-firma"]).ok, true);
  assert.deepEqual(h.cli(["profil", "liste"]).daten.profile.map((profile) => profile.name), ["Zuhause"]);
  assert.ok(fs.existsSync(path.join(ghDir(h, "firma"), "hosts.yml")), "Anmeldungen bleiben");
  assert.equal(h.cli(["profil", "dienst", "privat", "shopify", "--konto", "privat"]).code, "NICHT_WAEHLBAR");
  assert.equal(h.cli(["profil", "dienst", "privat", "rootwork", "--konto", "privat"]).code, "AUFRUF");
  assert.equal(h.cli(["profil", "dienst", "privat", "rootwork", "--adresse", "https://name:geheim@x.example"]).code, "ADRESSE");
});

test("eine beendete oder verschwundene Sitzung hält kein Profil fest; eine laufende schon", (t) => {
  const h = twoProfiles(t);
  const record = (id) => path.join(h.harness, "runtime", "harness", "sessions", `${id}.json`);
  for (const id of ["beendet", "still", "laeuft"]) {
    h.hook({ hook_event_name: "SessionStart", source: "startup", session_id: id });
    assert.equal(h.cli(["einstellung", "setzen", "--feld", "profil", "--wert", "privat", "--ebene", "sitzung", "--sitzung", id]).ok, true);
  }
  h.hook({ hook_event_name: "SessionEnd", session_id: "beendet" });
  write(record("still"), { ...read(record("still")), benutzt: Date.now() - 31 * 60_000 });
  const refused = h.cli(["profil", "loeschen", "privat"]);
  assert.equal(refused.code, "PROFIL_GEWAEHLT");
  assert.match(refused.satz, /in der laufenden Sitzung laeuft\./u);
  assert.equal(/beendet|still/u.test(refused.satz), false);
  h.hook({ hook_event_name: "SessionEnd", session_id: "laeuft" });
  const done = h.cli(["profil", "loeschen", "privat"]);
  assert.equal(done.ok, true, done.satz);
  const saved = read(path.join(h.harness, ".rootwork-harness", "settings.json"));
  assert.deepEqual(Object.values(saved.sitzungen).filter((entry) => entry.profil), [], "ihre alte Wahl ist weg");
});

test("zwei Profile heißen nie gleich, auch nicht nach Löschen und Neuanlegen", (t) => {
  const h = makeHarness(t);
  const add = (name) => h.cli(["profil", "anlegen", name]).daten;
  const names = () => h.cli(["profil", "liste"]).daten.profile.map((profile) => profile.name);
  for (const name of ["Profil 1", "Profil 2", "Profil 3"]) add(name);
  h.cli(["profil", "loeschen", "profil-1"]);
  // Das Fenster nennt ein neues Profil nach der Anzahl: zwei sind da, also „Profil 3“, und das gibt es schon.
  assert.deepEqual(add("Profil 3"), { id: "profil-4", name: "Profil 4" });
  assert.deepEqual(names(), ["Profil 2", "Profil 3", "Profil 4"]);
  assert.equal(add("Firma").name, "Firma");
  assert.equal(add("firma ").name, "firma 2");
  assert.equal(h.cli(["profil", "umbenennen", "profil-2", "FIRMA"]).code, "PROFIL_NAME_DOPPELT");
  assert.equal(h.cli(["profil", "umbenennen", "firma", "FIRMA"]).ok, true, "das eigene Profil darf seinen Namen anders schreiben");
  assert.deepEqual(names(), ["Profil 2", "Profil 3", "Profil 4", "FIRMA", "firma 2"]);
});
