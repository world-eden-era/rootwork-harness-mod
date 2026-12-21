// Zugangs-Profile: anlegen, ändern, wechseln. Ein Wechsel ändert die Umgebung; die Anmeldungen bleiben, und kein Befehl gibt einen Wert aus.
import assert from "node:assert/strict";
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
  assert.deepEqual(saved[0], { id: "buero-firma", name: "Büro Firma", dienste: { github: { konto: "firma" }, claude: { konto: "firma" }, rootwork: { adresse: "https://rootwork.example" } } });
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
  assert.match(refused.satz, /beim ganzen Harness/u);
  assert.equal(h.cli(["profil", "loeschen", "buero-firma"]).ok, true);
  assert.deepEqual(h.cli(["profil", "liste"]).daten.profile.map((profile) => profile.name), ["Zuhause"]);
  assert.ok(fs.existsSync(path.join(ghDir(h, "firma"), "hosts.yml")), "Anmeldungen bleiben");
  assert.equal(h.cli(["profil", "dienst", "privat", "shopify", "--konto", "privat"]).code, "NICHT_WAEHLBAR");
  assert.equal(h.cli(["profil", "dienst", "privat", "rootwork", "--konto", "privat"]).code, "AUFRUF");
  assert.equal(h.cli(["profil", "dienst", "privat", "rootwork", "--adresse", "https://name:geheim@x.example"]).code, "ADRESSE");
});
