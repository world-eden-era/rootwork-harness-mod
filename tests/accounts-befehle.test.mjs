// `harness konto …`: Stand, Anlegen, ein Befehl unter einem Konto, Anmeldung per Gerätecode und eigene Dienste. Kein Befehl gibt je einen Wert aus.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { anmeldungen, anmelden } from "../mod/core/accounts/anmeldung.mjs";
import { verbotenerBefehl } from "../mod/core/accounts/commands.mjs";
import { makeHarness, read } from "./helpers.mjs";
import { cliAsync, containsSecret, fakeGithub, logins, SECRETS } from "./accounts-helpers.mjs";

const run = (h, args) => spawnSync(process.execPath, [path.join(h.plugin, "core", "cli.mjs"), ...args], { cwd: h.harness, encoding: "utf8", env: h.env });

test("kein Befehl gibt je einen Wert aus", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto", claude: true, supabase: true, vercel: true });
  const calls = [
    ["konto", "status"], ["konto", "check"], ["konto", "check", "--strikt"], ["konto", "env", "--shell", "json"], ["konto", "env", "--shell", "sh"],
    ["konto", "env", "--shell", "ps1", "--fuer", "settings"], ["konto", "uebernehmen", "--dry-run"], ["konto", "audit"], ["konto", "bind", "--dry-run"],
    ["konto", "bind"], ["konto", "anlegen", "person", "--erwartet", "gh=probe-konto"], ["konto", "login", "supabase"], ["konto", "login", "claude"], ["profil", "liste"],
  ];
  for (const args of calls) {
    for (const extra of [["--json"], []]) {
      const ran = run(h, [...args, ...extra]);
      assert.equal(containsSecret(`${ran.stdout}${ran.stderr}`), false, `${args.join(" ")} gibt einen Wert aus`);
      assert.notEqual(ran.stdout + ran.stderr, "", args.join(" "));
    }
  }
  assert.equal(containsSecret(fs.readFileSync(path.join(h.harness, ".claude", "settings.local.json"), "utf8")), false, "auch die Sitzungs-Einstellung trägt nur Pfade");
});

test("status nennt je Konto, wo die Anmeldung liegt und ob sie da ist", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto" });
  const status = h.cli(["konto", "status"]);
  assert.equal(status.ok, true, status.satz);
  const gh = status.daten.konten.person.clis.find((entry) => entry.cli === "gh");
  assert.equal(gh.angemeldet, true);
  assert.equal(gh.ordner, path.join(h.harness, ".accounts", "person", "gh"));
  assert.equal(status.daten.konten.person.clis.find((entry) => entry.cli === "claude").angemeldet, false);
});

test("run startet nur mit Anmeldung, bindet an die Ordner des Kontos und reicht den Ausgang durch", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "firma", { gh: "firmen-konto", supabase: true });
  const script = "process.stdout.write(process.env.GH_CONFIG_DIR ?? '-');process.exit(3)";
  const ran = run(h, ["konto", "run", "--konto", "firma", "--ohne-beleg", "--", process.execPath, "-e", script]);
  assert.equal(ran.status, 3);
  assert.equal(ran.stdout.trim(), path.join(h.harness, ".accounts", "firma", "gh"));
  const without = run(h, ["konto", "run", "--konto", "leer", "--", "gh", "api", "user"]);
  assert.equal(without.status, 1);
  assert.match(without.stderr, /fehlt die Anmeldung für gh/u);
  assert.match(run(h, ["konto", "run", "--konto", "firma", "--", "gh", "auth", "login"]).stderr, /Windows-Tresor/u);
  assert.equal(verbotenerBefehl("supabase.cmd", ["login"]) !== null, true);
  assert.equal(verbotenerBefehl("gh", ["auth", "status"]), null);
});

test("Anmelden wartet nicht: Adresse und Code kommen sofort, das Token steht danach nur in hosts.yml", async (t) => {
  const h = makeHarness(t);
  const github = await fakeGithub(t);
  const first = await cliAsync(h, ["konto", "login", "github", "--konto", "person", "--github-url", github, "--api-url", github]);
  assert.equal(first.ok, true, first.satz);
  assert.equal(first.daten.code, "ABCD-1234");
  assert.equal(first.daten.adresse, `${github}/login/device`);
  assert.equal(containsSecret(first.stdout), false);
  const again = await cliAsync(h, ["konto", "login", "github", "--konto", "person", "--github-url", github, "--api-url", github]);
  assert.equal(again.daten.code, "ABCD-1234", "eine wartende Anmeldung wird nicht doppelt gestartet");
  let done = null;
  for (let waited = 0; waited < 20_000 && done?.stand !== "fertig"; waited += 200) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    [done] = anmeldungen(h.harness);
  }
  assert.equal(done.stand, "fertig", done.satz);
  assert.equal(done.name, "probe-konto");
  assert.match(fs.readFileSync(path.join(h.harness, ".accounts", "person", "gh", "hosts.yml"), "utf8"), new RegExp(SECRETS.gh, "u"));
  assert.equal(read(path.join(h.harness, ".accounts", "accounts.json")).konten.person.erwartet.gh, "probe-konto");
  assert.equal(containsSecret(JSON.stringify(h.cli(["konto", "status"]))), false);
  const foreign = h.cli(["konto", "login", "github", "--github-url", "https://fremd.invalid"]);
  assert.equal(foreign.code, "ADRESSE");
});

test("ist im Browser ein anderes Konto angemeldet als erwartet, wird nichts gespeichert", async (t) => {
  const h = makeHarness(t);
  const folder = path.join(h.harness, ".accounts", "person", "gh");
  const github = await fakeGithub(t, { login: "fremdes-konto" });
  await anmelden({ harness: h.harness, dienst: "github", konto: "person", ordner: folder, art: "geraetecode", githubUrl: github, apiUrl: github, erwartetLogin: "probe-konto" }, { schlafen: async () => {} });
  const [state] = anmeldungen(h.harness);
  assert.equal(state.stand, "fehler");
  assert.match(state.satz, /erwartet wird probe-konto/u);
  assert.equal(fs.existsSync(path.join(folder, "hosts.yml")), false);
});

test("Claude-verwaltete und nicht wählbare Dienste werden erklärt statt angemeldet", (t) => {
  const h = makeHarness(t);
  assert.match(h.cli(["konto", "login", "canva"]).satz, /verwaltet Claude selbst/u);
  const shopify = h.cli(["konto", "login", "shopify"]);
  assert.equal(shopify.code, "NICHT_WAEHLBAR");
  assert.match(shopify.satz, /nicht je Konto/u);
  assert.equal(h.cli(["konto", "login", "gibtesnicht"]).code, "DIENST_UNBEKANNT");
});

test("ein fehlender Dienst wird ins Register des Harness eingetragen und dann gebunden", (t) => {
  const h = makeHarness(t);
  const added = h.cli(["konto", "dienst-eintragen", "figma", "--name", "Figma", "--ordner-variable", "FIGMA_HOME", "--beleg", "auth.json"]);
  assert.equal(added.ok, true, added.satz);
  const own = read(path.join(h.harness, ".rootwork-harness", "register.json"));
  assert.equal(own.clis.figma.env.FIGMA_HOME, "{ordner}");
  logins(h.harness, "person", {});
  fs.mkdirSync(path.join(h.harness, ".accounts", "person", "figma"), { recursive: true });
  fs.writeFileSync(path.join(h.harness, ".accounts", "person", "figma", "auth.json"), "{}");
  const env = h.cli(["konto", "env", "--shell", "json"]);
  assert.equal(env.daten.gesetzt.FIGMA_HOME, path.join(h.harness, ".accounts", "person", "figma"));
  assert.equal(h.cli(["konto", "dienst-eintragen", "figma", "--name", "Figma", "--claude"]).code, "DIENST_DOPPELT");
  assert.equal(h.cli(["konto", "dienst-eintragen", "boese", "--name", "Böse", "--ordner-variable", "PATH", "--beleg", "a"]).code, "VARIABLE_GESPERRT");
  assert.equal(h.cli(["konto", "dienst-eintragen", "github", "--name", "Fremd", "--claude"]).code, "DIENST_DOPPELT");
});
