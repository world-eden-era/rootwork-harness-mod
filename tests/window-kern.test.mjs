// Das Fenster und der Kern verstehen sich nur, solange das Fenster mit echten Antworten geprüft wird. Hier entstehen sie: Ein eingerichteter Wegwerf-Harness führt genau die Befehle aus, die
// das Fenster startet, und seine Antworten müssen denen in mod/tests/kern.ts gleichen, mit denen die Tests des Fensters laufen. Ändert der Kern eine davon, wird dieser Test rot und nennt,
// wie er jetzt antwortet; das kommt dann dorthin.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { cliAsync, containsSecret, fakeGithub, logins } from "./accounts-helpers.mjs";
import { write } from "./helpers.mjs";
import { command, pluginOf } from "./install-helpers.mjs";
import { eingerichtet } from "./update-helpers.mjs";

// Das Fenster ist TypeScript; Node liest es ab Fassung 22.18 ohne Übersetzung.
const skip = process.features.typescript ? false : "Dieses Node liest kein TypeScript.";
const KERN = skip ? null : (await import("../mod/tests/kern.ts")).KERN;

const PUNKTE = ["git-name-person", "rootwork-adresse"];
const DIENSTE = ["github", "claude", "vercel"];
const inTagen = (count) => ({ expiresAt: Math.floor((Date.now() + count * 86_400_000 + 3_600_000) / 1000) });

/** Was von Lauf zu Lauf oder von Rechner zu Rechner anders ist, bekommt einen festen Wert. */
function fest(value, box, github) {
  let text = JSON.stringify(value).replaceAll("\\\\", "/");
  for (const [from, to] of [[box.harness, "C:/harness"], [box.home, "C:/Users/beispiel"], [box.source, "C:/quelle"], [github, "https://github.example"]]) text = text.replaceAll(from.replaceAll("\\", "/"), to);
  return JSON.parse(text.replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/gu, "2026-12-18T11:00:00.000Z").replaceAll(/wartet bis \d\d:\d\d Uhr/gu, "wartet bis 14:05 Uhr"));
}

test("Die Antworten in den Tests des Fensters sind die des Kerns", { skip }, async (t) => {
  const box = eingerichtet(t, {
    version: "0.2.0",
    vorher: ({ harness, home }) => {
      logins(harness, "person", { gh: "beispiel-person", claude: true, vercel: inTagen(5) });
      logins(harness, "kunde", { vercel: inTagen(-2) });
      write(path.join(home, ".claude", "skills", "fremd", "SKILL.md"), "---\nname: fremd\ndescription: Ein fremder Skill\n---\n");
    },
  });
  const github = await fakeGithub(t, { interval: 1, login: "beispiel-firma" });
  const absage = await fakeGithub(t, { interval: 1, answers: ["access_denied"] });
  const h = { harness: box.harness, plugin: pluginOf(box.harness), env: box.env };
  const antworten = {};
  /** Ein Befehl des Fensters; `mehr` ist, was nur der Test braucht (sein Ersatz für GitHub). Die Daten der Antwort liest das Fenster nur bei den Anmeldungen. */
  const rufe = async (befehl, mehr = []) => {
    const { ok, satz, code, daten, stdout } = await cliAsync(h, [...befehl, ...mehr]);
    assert.equal(containsSecret(stdout), false, befehl.join(" "));
    antworten[befehl.join(" ")] = { ok, satz, ...(code ? { code } : {}), ...(befehl[0] === "konto" ? { daten } : {}) };
  };
  const stand = () => {
    const { fassung, selbstpruefung, hinweise, profile, zugaenge } = command(box, ["fenster", "lokal"]).daten;
    return { fassung, selbstpruefung: selbstpruefung?.filter(({ id }) => PUNKTE.includes(id)) ?? null, hinweise, profile, zugaenge: zugaenge.filter(({ id }) => DIENSTE.includes(id)) };
  };

  for (const befehl of [["profil", "anlegen", "Firma"], ["profil", "dienst", "firma", "github"], ["profil", "dienst", "firma", "vercel", "--konto", "kunde"]]) assert.equal(command(box, befehl).ok, true);
  await cliAsync(h, ["konto", "login", "github", "--profil", "firma", "--github-url", absage, "--api-url", absage]);
  await cliAsync(h, ["konto", "warten", "github", "--profil", "firma"]);
  const anfang = stand();

  await rufe(["konto", "login", "github", "--neues-konto", "Meine Firma", "--profil", "firma"], ["--github-url", github, "--api-url", github]);
  await rufe(["konto", "warten", "github", "--konto", "meine-firma"]);
  await rufe(["konto", "login", "vercel", "--konto", "kunde"]);
  await rufe(["repo", "so-lassen"]);
  await rufe(["rechner", "anschliessen", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid"]);
  await rufe(["rechner", "anschliessen", "--rootwork", "https://rootwork.example/"]);
  command(box, ["rechner", "pruefen"]);
  assert.equal(command(box, ["aktualisierung", "jetzt"]).ok, true);
  const danach = stand();

  fs.renameSync(box.source, `${box.source}-weg`);
  assert.equal(command(box, ["aktualisierung", "jetzt"]).ok, false);
  const gescheitert = { fassung: stand().fassung };

  const echt = fest({ anfang, antworten, danach, gescheitert }, box, github);
  assert.deepEqual(echt, JSON.parse(JSON.stringify(KERN)), `So antwortet der Kern jetzt; es gehört nach mod/tests/kern.ts:\n${JSON.stringify(echt, null, 2)}`);
});
