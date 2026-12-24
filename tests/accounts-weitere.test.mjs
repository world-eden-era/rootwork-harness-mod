// Register, Programmsuche, Git, Jahres-Zugang von Claude und Google: je ein kurzer Fall. Alle Anmeldungen und Antworten sind ausgedacht.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { programmFinden } from "../mod/core/accounts/commands.mjs";
import { ausAltemHarness } from "../mod/core/accounts/alter-harness.mjs";
import { belegPruefen, kontoUmgebung } from "../mod/core/accounts/env.mjs";
import { gitconfigErzeugen } from "../mod/core/accounts/git.mjs";
import { googleAnmelden } from "../mod/core/accounts/google-anmeldung.mjs";
import { liesRegister, registerProbleme } from "../mod/core/accounts/register.mjs";
import { validateList } from "../mod/core/privacy/list.mjs";
import { git, makeHarness, read, tempDir, write } from "./helpers.mjs";
import { logins, SECRETS } from "./accounts-helpers.mjs";

test("das Register ist gültig und enthält weder ein Geheimnis noch einen Pfad dieses Rechners", () => {
  const register = liesRegister();
  assert.deepEqual(registerProbleme(register), []);
  const text = JSON.stringify(register);
  assert.equal(/gh[opsu]_[A-Za-z0-9]{20}|sk-ant-|sbp_[a-f0-9]{20}|[A-Za-z]:\\\\Users/u.test(text), false);
});

test("Unter macOS liegt die Anmeldung von Claude im Schlüsselbund: Der Harness erkennt sie am Konto im Ordner, und bei der Übernahme sagt er, dass sie neu nötig ist", (t) => {
  const { harness, base } = makeHarness(t);
  const place = (root, content) => { const dir = path.join(root, ".accounts", "person", "claude"); write(path.join(dir, ".claude.json"), content); return dir; };
  const found = (dir) => belegPruefen("claude", dir).angemeldet;
  const old = place(path.join(base, "alt"), { userID: "x", oauthAccount: { accountUuid: "erfunden" } });
  const nobody = place(path.join(base, "leer"), { userID: "x" });
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  t.after(() => Object.defineProperty(process, "platform", platform));
  Object.defineProperty(process, "platform", { ...platform, value: "linux" });
  assert.equal(found(old), false, "anderswo liegt sie als Datei im Ordner");
  Object.defineProperty(process, "platform", { ...platform, value: "darwin" });
  assert.equal(found(old), true);
  assert.equal(found(nobody), false, "ohne Konto ist niemand angemeldet");
  const [row] = ausAltemHarness(harness, path.join(base, "alt")).flatMap((report) => report.ergebnisse).filter((entry) => entry.cli === "claude");
  assert.equal(row.status, "offen");
  assert.match(row.grund, /Schlüsselbund.*hier neu anmelden: harness konto run --konto person --anmelden -- claude auth login/u);
  assert.equal(found(path.join(harness, ".accounts", "person", "claude")), false, "nichts kopiert, also hier noch nicht angemeldet");
});

test("Programmsuche: unter Windows gilt die .cmd, nicht die endungslose Datei daneben", (t) => {
  const bin = tempDir(t);
  for (const name of ["vercel", "vercel.cmd", "nur-skript"]) write(path.join(bin, name), "x");
  const env = { PATH: bin };
  assert.deepEqual(programmFinden("vercel", env, "win32"), { datei: path.join(bin, "vercel.cmd"), ueberShell: true });
  assert.equal(programmFinden("nur-skript", env, "win32"), null);
  assert.deepEqual(programmFinden(path.join(bin, "vercel"), env, "linux"), { datei: path.join(bin, "vercel"), ueberShell: false }, "anderswo zählt die endungslose Datei");
});

test("Git: ohne Identität keine Datei; binden nimmt die Konten-Ordner aus Git aus", (t) => {
  assert.throws(() => gitconfigErzeugen({}), { code: "GIT_IDENTITAET" });
  const text = gitconfigErzeugen({ name: "Probe", email: "probe@example.com" });
  assert.match(text, /email = "probe@example\.com"[\s\S]*\[credential\]/u);
  const h = makeHarness(t);
  git(h.harness, "init", "-q");
  logins(h.harness, "person", { gh: "probe-konto" });
  write(path.join(h.harness, ".accounts", "accounts.json"), { schemaVersion: 1, konten: { person: { git: { name: "Probe", email: "probe@example.com" } } }, standard: "person" });
  const bound = h.cli(["konto", "bind"]);
  assert.equal(bound.ok, true, bound.satz);
  assert.equal(git(h.harness, "status", "--porcelain", "--untracked-files=all", "--", ".accounts").toString().trim(), "");
  assert.ok(fs.existsSync(path.join(h.harness, ".accounts", "person", "git", "gitconfig")));
});

test("der Jahres-Zugang geht nur an claude ohne Bedienung, ein geerbter Wert fliegt raus", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "firma", { claude: true });
  const { datei, variable } = liesRegister().clis.claude.tokendatei;
  write(path.join(h.harness, ".accounts", "firma", "claude", datei), `${variable}=${SECRETS.claude}\n`);
  const inherited = { [variable]: "geerbt" };
  assert.equal(kontoUmgebung(h.harness, "firma", { fuer: "kind", basis: inherited, modus: "strikt" })[variable], undefined);
  assert.equal(kontoUmgebung(h.harness, "firma", { fuer: "kind", basis: inherited, modus: "strikt", tokenFuer: ["claude"] })[variable], SECRETS.claude);

  // Ein claude, das nur sagt, ob es den Zugang bekommen hat.
  const bin = path.join(h.base, "bin");
  if (process.platform === "win32") write(path.join(bin, "claude.cmd"), `@if defined ${variable} (echo DA) else (echo FEHLT)\r\n`);
  else { write(path.join(bin, "claude"), `#!/bin/sh\n[ -n "$${variable}" ] && echo DA || echo FEHLT\n`); fs.chmodSync(path.join(bin, "claude"), 0o755); }
  const key = Object.keys(h.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  const env = { ...h.env, [key]: `${bin}${path.delimiter}${h.env[key]}`, [variable]: "geerbt" };
  const start = (...args) => spawnSync(process.execPath, [path.join(h.plugin, "core", "cli.mjs"), "konto", "run", "--konto", "firma", "--", "claude", ...args], { cwd: h.harness, env, encoding: "utf8" });
  assert.equal(start("-p", "x").stdout.trim(), "DA");
  assert.equal(start("mcp", "list").stdout.trim(), "FEHLT");
});

test("Google: die Anmeldung legt die Datei des Connectors ab; ein anderes Konto wird nicht gespeichert", async (t) => {
  const folder = tempDir(t);
  write(path.join(folder, "client.json"), { installed: { client_id: "id.apps.example", client_secret: "ausgedacht-geheim" } });
  const google = async (url) => ({
    ok: true, status: 200,
    text: async () => JSON.stringify(String(url).includes("token") ? { access_token: "zugang-ausgedacht", refresh_token: "erneuern-ausgedacht", scope: "openid", expires_in: 3600 } : { email: "probe@example.com" }),
    json: async () => (String(url).includes("token") ? { access_token: "zugang-ausgedacht", refresh_token: "erneuern-ausgedacht", scope: "openid", expires_in: 3600 } : { email: "probe@example.com" }),
  });
  const printed = [];
  // Der Browser: öffnet die kurze Adresse, folgt zur Zustimmung und ruft mit deren state zurück.
  const browser = async (start) => {
    const first = await fetch(start, { redirect: "manual" });
    const consent = new URL(first.headers.get("location"));
    const back = new URL(consent.searchParams.get("redirect_uri"));
    back.searchParams.set("state", consent.searchParams.get("state"));
    back.searchParams.set("code", "code-ausgedacht");
    await (await fetch(back)).text();
  };
  const login = (extra = {}) => googleAnmelden({ ordner: folder, rechte: ["openid"], fetch: google, oeffnen: (url) => { browser(url); }, melde: (note) => printed.push(note.adresse), ...extra });
  await assert.rejects(login({ adresse: "andere@example.com" }), /erwartet wird andere@example\.com/u);
  assert.deepEqual(fs.readdirSync(folder), ["client.json"]);
  const done = await login();
  assert.equal(done.adresse, "probe@example.com");
  assert.equal(read(done.datei).refresh_token, "erneuern-ausgedacht");
  assert.equal(/ausgedacht/u.test(printed.join(" ") + JSON.stringify(done)), false);
});

test("Google: bind --mcp trägt den Connector mit Pfaden im Konten-Ordner ein; google-konten ohne Anmeldung sagt „keine“", (t) => {
  const h = makeHarness(t);
  const folder = path.join(h.harness, ".accounts", "person", "google-workspace");
  write(path.join(folder, "client.json"), { installed: { client_id: "id.apps.example", client_secret: "ausgedacht-geheim" } });
  write(path.join(h.harness, ".accounts", "accounts.json"), { schemaVersion: 1, konten: { person: { benutzt: ["workspace-mcp"] } }, standard: "person" });
  const none = h.cli(["konto", "google-konten", "--konto", "person"]);
  assert.equal(none.ok, true, none.satz);
  assert.match(none.satz, /keine/u);
  const bound = h.cli(["konto", "bind", "--mcp"]);
  assert.equal(bound.ok, true, bound.satz);
  const config = fs.readFileSync(path.join(h.harness, ".mcp.json"), "utf8");
  assert.ok(config.includes(JSON.stringify(folder).slice(1, -1)), "die Pfade zeigen in den Konten-Ordner");
  assert.equal(config.includes("ausgedacht-geheim"), false);
});

test("Quellenliste: ein Fehler macht die ganze Datei ungültig; Schlüssel-Namen werden abgelehnt, ohne den Wert zu nennen", () => {
  const source = { name: "Datenbank", art: "werkzeug", muster: "sql", erklaerung: "Daten" };
  assert.equal(validateList({ quellen: [source] }).problems.length, 0);
  const broken = validateList({ quellen: [source, { name: "x", art: "unsinn", muster: "(" }], apiKey: "wert-ausgedacht" });
  assert.equal(broken.list, null);
  assert.ok(broken.problems.length >= 3, "alle Gründe auf einmal");
  assert.equal(broken.problems.join(" ").includes("wert-ausgedacht"), false);
});
