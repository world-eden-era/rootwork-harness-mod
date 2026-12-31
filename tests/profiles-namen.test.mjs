// Zugangs-Profile heißen nach Mensch und Zweck, und zu jeder Anmeldung steht, wem sie gehört. Alle Konten hier sind erfunden.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { context } from "../mod/core/cli.mjs";
import { loggedIn, state } from "../mod/core/profiles/index.mjs";
import { connectLogin } from "../mod/core/system/connect.mjs";
import { makeHarness, read, write } from "./helpers.mjs";
import { containsSecret, logins } from "./accounts-helpers.mjs";

const GIT = { name: "Erika Muster", email: "erika@example.invalid" };
const settingsFile = (h) => path.join(h.harness, ".rootwork-harness", "settings.json");
const profiles = (h) => read(settingsFile(h)).profile ?? [];
const names = (h) => profiles(h).map((profile) => [profile.id, profile.name]);
const account = (h, ...parts) => path.join(h.harness, ".accounts", ...parts);
const dev = (h) => context({ cwd: h.harness, env: { ...h.env, ROOTWORK_HARNESS_DEV: "1" } });
const asked = (answer) => answer.daten.fehlt.filter((point) => point.id.startsWith("profil-zweck-"));
const run = (h, ...args) => { const answer = h.cli(args); assert.equal(containsSecret(JSON.stringify(answer)), false); return answer; };

/** Ein Harness mit dem erfundenen Konto „eins“ eines Menschen, dessen Name für Git feststeht. */
function harness(t, settings = {}, { claude = true } = {}) {
  const h = makeHarness(t, { settings });
  logins(h.harness, "eins", { gh: "beispiel-mensch", claude });
  write(account(h, "accounts.json"), { schemaVersion: 1, standard: "eins", konten: { eins: { git: GIT } } });
  return h;
}

test("Ein neues Profil heißt nach Mensch und Zweck: aus der Einstellung „roadmap.art“ oder am Firmenprofil erkannt", (t) => {
  for (const [art, firm, name] of [["firma", false, "Erika Muster – Firma"], ["privat", false, "Erika Muster – privat"], [null, true, "Erika Muster – Firma"]]) {
    const h = harness(t, art ? { roadmap: { art } } : {});
    if (firm) write(path.join(h.harness, ".rootwork-harness.local.json"), { firm: { githubOrg: "beispiel" } });
    const first = run(h, "rechner", "anschliessen");
    assert.deepEqual(names(h), [["eins", name]], first.satz);
    assert.ok(first.daten.schritte.some((step) => step.startsWith(`Zugangs-Profil „${name}“ angelegt`)), JSON.stringify(first.daten.schritte));
    assert.deepEqual(asked(first), []);
    assert.equal(run(h, "rechner", "anschliessen").daten.geaendert, false, "Ein zweiter Lauf ändert nichts");
  }
});

test("Einen selbst vergebenen Namen berichtigt der Harness, die Kennung bleibt; was ein Mensch benannt hat, bleibt stehen", (t) => {
  const use = (konto) => ({ github: { konto } });
  const h = harness(t, {
    roadmap: { art: "firma" }, harness: { profil: "eins" },
    profile: [{ id: "eins", name: "Eins", dienste: use("eins") }, { id: "neues-profil-1", name: "Neues Profil 1", dienste: use("eins") }, { id: "buero", name: "Mein Büro", dienste: use("eins") }, { id: "leer", name: "Neues Profil 2", dienste: {} }],
  });
  run(h, "rechner", "anschliessen");
  assert.deepEqual(names(h), [["eins", "Erika Muster – Firma"], ["neues-profil-1", "Erika Muster – Firma 2"], ["buero", "Mein Büro"], ["leer", "Neues Profil 2"]]);
  assert.equal(read(settingsFile(h)).harness.profil, "eins", "Die Wahl hängt an der Kennung und gilt weiter");

  // Von Hand benannt, auch wenn der Name wie der des Kontos lautet: Er bleibt.
  assert.equal(run(h, "profil", "umbenennen", "eins", "Eins").ok, true);
  run(h, "rechner", "anschliessen");
  assert.deepEqual(names(h)[0], ["eins", "Eins"]);
});

test("Ein im Fenster angelegtes Profil bekommt seinen Namen, sobald ein Konto darin steht; ein selbst gewählter Name bleibt", (t) => {
  const h = harness(t, { roadmap: { art: "privat" } });
  for (const name of ["Neues Profil 1", "Werkstatt"]) assert.equal(run(h, "profil", "anlegen", name).ok, true);
  for (const id of ["neues-profil-1", "werkstatt"]) assert.equal(run(h, "profil", "dienst", id, "github", "--konto", "eins").ok, true);
  assert.deepEqual(names(h), [["neues-profil-1", "Erika Muster – privat"], ["werkstatt", "Werkstatt"]]);
});

test("Ist der Zweck nicht festzustellen, bleibt der Name, gefragt wird genau einmal, und die Antwort wird gemerkt", async (t) => {
  const h = harness(t);
  const first = run(h, "rechner", "anschliessen");
  assert.deepEqual(names(h), [["eins", "Eins"]]);
  assert.equal(asked(first).length, 1, JSON.stringify(first.daten.fehlt));
  assert.match(asked(first)[0].satz, /„Eins“ für die Firma oder privat\?/u);
  assert.match(asked(first)[0].tun, /profil zweck eins/u);
  assert.deepEqual(asked(run(h, "rechner", "anschliessen")), [], "Gefragt wird nicht noch einmal");
  assert.match(run(h, "profil", "zeigen").text, /Firma oder privat\? harness profil zweck eins/u, "Die offene Frage bleibt am Profil sichtbar");
  assert.equal(state(await dev(h)).profile[0].zweckOffen, true);

  assert.equal(run(h, "profil", "zweck", "eins", "vielleicht").ok, false);
  assert.equal(run(h, "profil", "zweck", "eins", "privat").ok, true);
  assert.deepEqual(names(h), [["eins", "Erika Muster – privat"]]);
  run(h, "rechner", "anschliessen");
  assert.deepEqual([names(h), profiles(h)[0].zweck, profiles(h)[0].zweckOffen], [[["eins", "Erika Muster – privat"]], "privat", undefined]);

  // Nach einer Anmeldung im Fenster steht die Frage gleich in der Meldung, denn als Punkt kommt sie nur einmal.
  const login = harness(t);
  assert.match(await connectLogin(await dev(login)), /„Eins“ für die Firma oder privat\?.*harness profil zweck eins firma \(oder privat\)/u);
});

test("Von selbst kommt eine Anmeldung nur in ein Profil, dessen Zweck passt; vorhandene Zuordnungen bleiben", (t) => {
  const h = harness(t, {
    roadmap: { art: "firma" },
    profile: [
      { id: "privat", name: "Erika Muster – privat", selbstBenannt: true, dienste: { github: { konto: "eins" } } },
      { id: "arbeit", name: "Erika Muster – Firma", selbstBenannt: true, dienste: { github: { konto: "eins" } } },
    ],
  });
  run(h, "rechner", "anschliessen");
  assert.deepEqual(profiles(h).map((profile) => [profile.id, Object.keys(profile.dienste).sort()]), [["privat", ["github"]], ["arbeit", ["claude", "github"]]]);
});

test("Zu jeder Anmeldung steht, wem sie gehört; lässt es sich nicht feststellen, steht das da, und nie ein Schlüssel", async (t) => {
  const h = harness(t, { roadmap: { art: "firma" } });
  logins(h.harness, "eins", { vercel: true });
  write(account(h, "eins", "gcloud", "legacy_credentials", "erika@example.invalid", "adc.json"), { type: "ausgedacht" });
  write(account(h, "eins", "gcloud", "credentials.db"), "ausgedacht");
  run(h, "rechner", "anschliessen");
  const wem = async () => Object.fromEntries(Object.entries(state(await dev(h)).profile[0].dienste).map(([id, value]) => [id, value.wem]));
  assert.deepEqual(await wem(), { github: "beispiel-mensch", claude: null, google: "erika@example.invalid", vercel: null });

  // Claude führt die Adresse in .claude.json; steht sie dort, wird sie genannt.
  write(account(h, "eins", "claude", ".claude.json"), { oauthAccount: { emailAddress: "claude@example.invalid", accessToken: "ausgedacht-geheim" } });
  assert.equal((await wem()).claude, "claude@example.invalid");

  const shown = run(h, "profil", "zeigen");
  assert.match(shown.text, /github: eins, gehört beispiel-mensch, angemeldet/u);
  assert.match(shown.text, /claude: eins, gehört claude@example\.invalid/u);
  assert.match(shown.text, /vercel: eins, wem es gehört, lässt sich nicht feststellen/u);
  assert.doesNotMatch(shown.text, /ausgedacht-geheim/u);

  const listed = loggedIn(await dev(h), { wem: true });
  assert.deepEqual(listed[0].dienste, ["GitHub (beispiel-mensch)", "Google (erika@example.invalid)", "Claude (claude@example.invalid)", "Vercel (Konto nicht feststellbar)"]);
  assert.equal(containsSecret(JSON.stringify(listed)), false);
});
