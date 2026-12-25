// Welche Umgebung ein Konto ergibt (nur Pfade, Token nur für den einen Aufruf) und wie vorhandene Anmeldungen umziehen, ohne sich neu anzumelden.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { kontoBindung, kontoUmgebung } from "../mod/core/accounts/env.mjs";
import { makeHarness, read, write } from "./helpers.mjs";
import { containsSecret, logins, SECRETS } from "./accounts-helpers.mjs";

test("uebergang bindet ein CLI erst mit Anmeldung, strikt immer; die Sitzung bekommt nie ein Token", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "firma", { gh: "firmen-konto", supabase: true, vercel: true });
  const session = kontoBindung(h.harness, "firma", { fuer: "settings" });
  assert.equal(session.gesetzt.GH_CONFIG_DIR, path.join(h.harness, ".accounts", "firma", "gh"));
  assert.equal(session.gesetzt.CLAUDE_CONFIG_DIR, undefined);
  assert.equal(containsSecret(JSON.stringify(session.gesetzt)), false);
  assert.equal(kontoBindung(h.harness, "leer", { fuer: "settings" }).gesetzt.GH_CONFIG_DIR, undefined);
  assert.ok(kontoBindung(h.harness, "leer", { fuer: "settings", modus: "strikt" }).gesetzt.GH_CONFIG_DIR);
});

test("ein Programm bekommt die Ordner des Kontos; fremde Token der Umgebung fallen weg, das Supabase-Token nur für supabase", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "firma", { gh: "firmen-konto", supabase: true });
  const base = { PATH: "x", GH_TOKEN: "fremd", SUPABASE_ACCESS_TOKEN: "fremd" };
  const env = kontoUmgebung(h.harness, "firma", { fuer: "kind", basis: base, modus: "strikt" });
  assert.equal(env.GH_TOKEN, undefined);
  assert.equal(env.GH_CONFIG_DIR, path.join(h.harness, ".accounts", "firma", "gh"));
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
  assert.equal(base.GH_TOKEN, "fremd", "die Umgebung des Aufrufers bleibt");
  const tokened = kontoUmgebung(h.harness, "firma", { fuer: "kind", basis: base, modus: "strikt", tokenFuer: ["supabase"] });
  assert.equal(tokened.SUPABASE_ACCESS_TOKEN, SECRETS.supabase);
});

test("eine vorhandene gh-Anmeldung wird übernommen: Quelle unberührt, nichts überschrieben, kein Wert im Bericht", (t) => {
  const h = makeHarness(t);
  const source = path.join(h.base, "alt-gh");
  write(path.join(source, "hosts.yml"), `github.com:\n    user: probe-konto\n    oauth_token: ${SECRETS.gh}\n`);
  const before = fs.readFileSync(path.join(source, "hosts.yml"), "utf8");
  const args = ["konto", "uebernehmen", "--konto", "firma", "--clis", "gh", "--von", `gh=${source}`];
  const taken = h.cli(args);
  assert.equal(taken.ok, true, taken.satz);
  assert.equal(containsSecret(JSON.stringify(taken)), false);
  const target = path.join(h.harness, ".accounts", "firma", "gh");
  assert.equal(fs.readFileSync(path.join(target, "hosts.yml"), "utf8"), before);
  assert.match(fs.readFileSync(path.join(target, "config.yml"), "utf8"), /version: "1"/u);
  assert.equal(fs.readFileSync(path.join(source, "hosts.yml"), "utf8"), before);
  write(path.join(source, "hosts.yml"), "github.com:\n    user: anderes\n    oauth_token: gho_example\n");
  h.cli(args);
  assert.equal(fs.readFileSync(path.join(target, "hosts.yml"), "utf8"), before);
});

test("Ein weiteres Konto zu übernehmen, stellt keine Sitzung um: Standardkonto bleibt das bisherige", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto" });
  const source = path.join(h.base, "alt-gh");
  write(path.join(source, "hosts.yml"), `github.com:\n    user: firmen-konto\n    oauth_token: ${SECRETS.gh}\n`);
  const standard = () => h.cli(["konto", "status"]).daten.standard;
  assert.equal(standard(), "person");
  const taken = h.cli(["konto", "uebernehmen", "--konto", "firma", "--clis", "gh", "--von", `gh=${source}`]);
  assert.equal(taken.ok, true, taken.satz);
  const register = read(path.join(h.harness, ".accounts", "accounts.json"));
  assert.deepEqual([register.standard, register.konten.firma.erwartet.gh], ["person", "firmen-konto"]);
  assert.equal(standard(), "person");
});

test("konto check: eine nicht angeschlossene Anmeldung und fehlende Git-Angaben sind Fehler, jeder mit dem Befehl, der ihn behebt", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto" });
  const before = h.cli(["konto", "check"]);
  assert.equal(before.ausgang, 1, before.satz);
  const found = Object.fromEntries(before.daten.befunde.filter((entry) => entry.stufe === "fehler").map((entry) => [entry.code, entry.text]));
  assert.match(found.NICHT_GEBUNDEN, /nicht angeschlossen .*GH_CONFIG_DIR.*konto bind --konto person$/u);
  assert.match(found.GIT_ANGABEN, /Name und E-Mail.*Anmeldefenster.*rechner anschliessen --git-name .* --git-email /u);
  assert.equal(containsSecret(JSON.stringify(before)), false);

  // Auch wenn das angemeldete Konto anders heißt als das Standardkonto.
  const other = makeHarness(t);
  logins(other.harness, "firma", { gh: "firmen-konto" });
  const named = other.cli(["konto", "check"]);
  assert.equal(named.ausgang, 1);
  assert.ok(named.daten.befunde.some((entry) => entry.code === "NICHT_GEBUNDEN" && entry.stufe === "fehler" && entry.text.includes("Konto firma")), named.satz);

  h.env.ROOTWORK_GH = write(path.join(h.base, "gh.mjs"), "process.exit(1);");
  const fixed = h.cli(["rechner", "anschliessen", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid"]);
  assert.equal(fixed.ok, true, fixed.satz);
  const after = h.cli(["konto", "check"]);
  assert.equal(after.ausgang, 0, JSON.stringify(after.daten?.befunde));
  assert.deepEqual(after.daten.befunde.filter((entry) => entry.stufe === "fehler"), []);
});

test("konto check und Selbstprüfung sind sich einig: Ist niemand angemeldet, ist das in beiden ein Fehler", (t) => {
  const h = makeHarness(t);
  const checked = h.cli(["konto", "check"]);
  assert.equal(checked.ausgang, 1, checked.satz);
  assert.match(checked.daten.befunde.find((entry) => entry.code === "NIEMAND_ANGEMELDET").text, /ist noch niemand angemeldet\..*konto login github --konto person$/u);
  assert.ok(h.cli(["rechner", "pruefen"]).daten.punkte.some((entry) => entry.id === "anmeldung-fehlt" && entry.stufe === "fehler"));
});

test("konto check und Selbstprüfung sind sich einig: Fehlt die Anmeldung, die das gewählte Zugangs-Profil nennt, ist das in beiden ein Fehler, und nur einer", (t) => {
  const h = makeHarness(t);
  logins(h.harness, "person", { gh: "probe-konto", claude: true });
  assert.equal(h.cli(["rechner", "anschliessen", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid"]).ok, true);
  assert.equal(h.cli(["konto", "check"]).ausgang, 0);
  fs.rmSync(path.join(h.harness, ".accounts", "person", "gh"), { recursive: true });
  const checked = h.cli(["konto", "check"]);
  assert.equal(checked.ausgang, 1, checked.satz);
  const errors = checked.daten.befunde.filter((entry) => entry.stufe === "fehler");
  assert.deepEqual(errors.map((entry) => entry.code), ["PROFIL_ANMELDUNG"]);
  assert.match(errors[0].text, /„Person“ nennt für GitHub das Konto person; dort ist niemand angemeldet.*konto login github --konto person$/u);
  const named = h.cli(["rechner", "pruefen"]).daten.punkte.filter((entry) => entry.satz.includes("dort ist niemand angemeldet"));
  assert.deepEqual(named.map((entry) => [entry.id, entry.stufe]), [["profil-github", "fehler"]]);
  // Abgelaufen ist so gut wie nicht angemeldet, und auch das steht nur einmal da.
  logins(h.harness, "person", { gh: "probe-konto" });
  write(path.join(h.harness, ".accounts", "person", "claude", ".credentials.json"), { claudeAiOauth: { accessToken: "ausgedacht", refreshToken: "ausgedacht", expiresAt: Date.now() - 3 * 86_400_000, refreshTokenExpiresAt: Date.now() - 2 * 86_400_000 } });
  const ended = h.cli(["konto", "check"]);
  assert.deepEqual(ended.daten.befunde.filter((entry) => /Claude/u.test(entry.text) && entry.stufe !== "hinweis").map((entry) => [entry.code, entry.stufe]), [["PROFIL_ANMELDUNG", "fehler"]], JSON.stringify(ended.daten.befunde));
  const checkedToo = h.cli(["rechner", "pruefen"]);
  assert.notEqual(checkedToo.ausgang, 0, checkedToo.satz);
  assert.match(checkedToo.text, /Die Anmeldung bei Claude im Konto person ist abgelaufen\..*\n?.*konto login claude --konto person/u);
  fs.rmSync(path.join(h.harness, ".accounts", "person", "gh"), { recursive: true });
  // Wer nach einem anderen Konto fragt, hört nur von diesem.
  assert.deepEqual(h.cli(["konto", "check", "--konto", "firma"]).daten.befunde.filter((entry) => entry.code === "PROFIL_ANMELDUNG"), []);
});
