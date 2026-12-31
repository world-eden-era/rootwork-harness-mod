// Nach dem Einrichten ist der Harness wirklich fertig: Anmeldungen angeschlossen, Zugangs-Profil, Name und E-Mail für Git, Adressen und Agentenkonto, auch aus dem alten Harness daneben. Was fehlt, steht
// als Punkt mit fertigem Befehl da.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pluginKey } from "../mod/core/lib/enable.mjs";
import { containsSecret, logins } from "./accounts-helpers.mjs";
import { claudeState, command, fakeGh, installer, pluginOf, sandbox, snapshot, terminal } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";

const settingsOf = (box) => read(path.join(box.harness, ".rootwork-harness", "settings.json"));
const localOf = (dir) => path.join(dir, ".claude", "settings.local.json");
const gitOf = (box, account) => { const get = (name) => git(box.base, "config", "--file", path.join(box.harness, ".accounts", account, "git", "gitconfig"), name); return { name: get("user.name"), email: get("user.email") }; };
const ids = (points) => points.map((entry) => entry.id);
const errors = (points) => points.filter((entry) => entry.stufe === "fehler");

/** Ein Rechner mit zwei Anmeldungen im neuen Harness, einem Namen für Git und dem alten Harness im Nachbarordner. */
function complete(t) {
  const box = sandbox(t);
  logins(box.harness, "person", { gh: "mensch-konto", claude: true });
  logins(box.harness, "agent", { gh: "agent-konto" });
  write(path.join(box.home, ".gitconfig"), "[user]\n\tname = Erika Muster\n\temail = erika@example.invalid\n");
  write(box.env.ROOTWORK_GH, fakeGh({ "agent-konto": { id: 77, name: "Der Agent" } }));
  const old = `${box.harness}-alt`;
  write(path.join(old, ".rootwork-harness.json"), { firm: { rootworkUrl: "https://rootwork.example.invalid", githubOrg: "firma" }, agentenkonto: { login: "agent-konto" }, accounts: { standard: "person", modus: "strikt", jahreszugang: "aus", dir: "woanders" } });
  write(path.join(old, "runtime", "roadmap", "artefakt.txt"), "https://roadmap.example.invalid/a\n");
  write(path.join(old, ".claude", "state", "arbeitsweg", "s1.json"), { choice: { way: "erweitert", source: "fenster", at: "2026-01-01T10:00:00Z" } });
  write(path.join(old, ".claude", "state", "arbeitsweg", "s2.json"), { choice: { way: "direkt", source: "fenster", at: "2026-02-01T10:00:00Z" } });
  return { box, old };
}

test("Einrichten schließt Anmeldungen an, legt Profil und Git-Angaben an und übernimmt Arbeitsweg, Adressen und Agentenkonto aus dem alten Harness daneben", (t) => {
  const { box, old } = complete(t);
  const untouched = snapshot(old);
  const first = installer(box, ["install"]);
  assert.equal(first.ok, true, first.satz);
  assert.deepEqual(errors(first.daten.fehlt), [], JSON.stringify(first.daten.fehlt));

  const block = read(localOf(box.harness)).env;
  assert.equal(block.GH_CONFIG_DIR, path.join(box.harness, ".accounts", "person", "gh"));
  assert.equal(block.GIT_CONFIG_GLOBAL, path.join(box.harness, ".accounts", "person", "git", "gitconfig"));
  assert.deepEqual(gitOf(box, "person"), { name: "Erika Muster", email: "erika@example.invalid" }, "aus der Git-Einstellung des Rechners");
  assert.deepEqual(gitOf(box, "agent"), { name: "Der Agent", email: "77+agent-konto@users.noreply.github.com" }, "vom GitHub-Konto selbst, nie der Name des Menschen");

  const own = settingsOf(box);
  assert.equal(own.harness.profil, "person");
  assert.deepEqual(own.profile, [{ id: "person", name: "Erika Muster – Firma", vergeben: "Erika Muster – Firma", dienste: { github: { konto: "person" }, claude: { konto: "person" }, rootwork: { adresse: "https://rootwork.example.invalid" } }, werte: { arbeitsweg: "einfach" } }]);
  assert.equal(own.board.agentenkonto, "agent-konto");
  assert.equal(own.roadmap.adresse, "https://roadmap.example.invalid/a");
  assert.equal(own.harness.arbeitsweg, "einfach", "der Weg, den der Mensch zuletzt gewählt hat");
  assert.deepEqual(own.konten, { standard: "person", modus: "strikt", jahreszugang: false }, "auch, was für die Konten festgelegt war");
  assert.ok(first.daten.hinweise.some((note) => note.includes("firm.githubOrg, accounts.dir")), "Was keinen Platz hat, wird genannt");
  assert.deepEqual(snapshot(old), untouched, "Im alten Harness ändert sich nichts");
  assert.equal(containsSecret(JSON.stringify(first)), false);

  const checked = installer(box, ["doctor"]);
  assert.equal(checked.ok, true, checked.satz);
  assert.match(checked.satz, /^Alles in Ordnung\./u);
  const accounts = command(box, ["konto", "check"]);
  assert.equal(accounts.ausgang, 0, accounts.satz);

  const before = snapshot(box.base);
  const second = installer(box, ["install"]);
  assert.equal(second.daten.geaendert, false, second.satz);
  assert.deepEqual(snapshot(box.base), before);
});

/** Ein alter Harness, in dem ein Mensch und sein Agent angemeldet sind; im neuen ist noch niemand angemeldet. */
function onlyOld(t, { old: folder = null } = {}) {
  const box = sandbox(t);
  const old = folder ? path.join(box.base, folder) : `${box.harness}-alt`;
  write(path.join(old, ".rootwork-harness.json"), { schemaVersion: 1 });
  logins(old, "person", { gh: "mensch-konto", claude: true, vercel: true, supabase: true });
  logins(old, "agent", { gh: "agent-konto" });
  const at = (...parts) => path.join(old, ".accounts", ...parts);
  write(at("person", "claude", "projects", "lang", "verlauf.jsonl"), "{}\n");
  write(at("person", "gcloud", "legacy_credentials", "ich@example.invalid", "adc.json"), { type: "ausgedacht" });
  write(at("person", "gcloud", "credentials.db"), "ausgedacht");
  write(at("person", "rootwork", "rootwork-token"), "ausgedacht");
  write(at("person", "codex", "auth.json"), { ausgedacht: true });
  write(at("accounts.json"), {
    schemaVersion: 1, standard: "person", bindung: { konto: "person", variablen: ["GH_CONFIG_DIR"] },
    konten: { person: { name: "Ich selbst", git: { name: "Erika Muster", email: "erika@example.invalid" }, erwartet: { gh: "mensch-konto" } }, agent: { art: "agent", git: { name: "Der Agent", email: "agent@example.invalid" } } },
  });
  return { box, old, at };
}
const accountsAt = (box, ...parts) => path.join(box.harness, ".accounts", ...parts);

test("Sind die Anmeldungen nur im alten Harness, übernimmt die Einrichtung sie als Kopie, schließt sie an und legt das Profil an; das Alte bleibt, wie es ist", (t) => {
  for (const folder of [null, "frueher"]) {
    const { box, old, at } = onlyOld(t, { old: folder });
    const untouched = snapshot(old);
    const first = installer(box, ["install", ...(folder ? ["--aus", old] : [])]);
    assert.equal(first.ok, true, first.satz);
    assert.deepEqual(errors(first.daten.fehlt), [], JSON.stringify(first.daten.fehlt));
    assert.deepEqual(snapshot(old), untouched, "Im alten Harness ändert sich nichts");
    for (const file of [["person", "gh", "hosts.yml"], ["person", "claude", ".credentials.json"], ["person", "vercel", "auth.json"], ["person", "supabase", "token.env"], ["person", "gcloud", "legacy_credentials", "ich@example.invalid", "adc.json"], ["person", "codex", "auth.json"], ["agent", "gh", "hosts.yml"]]) {
      assert.ok(fs.existsSync(accountsAt(box, ...file)), file.join("/"));
      assert.equal(fs.readFileSync(accountsAt(box, ...file), "utf8"), fs.readFileSync(at(...file), "utf8"), file.join("/"));
    }
    assert.equal(fs.existsSync(accountsAt(box, "person", "claude", "projects")), false, "Kopiert wird die Anmeldung, nicht der Verlauf");
    assert.equal(fs.existsSync(accountsAt(box, "person", "rootwork")), false, "Das Token von Rootwork wird nie kopiert");
    assert.ok(first.daten.hinweise.some((note) => /Rootwork.*nie kopieren/u.test(note)), JSON.stringify(first.daten.hinweise));
    assert.ok(first.daten.schritte.some((step) => step.includes(old) && /GitHub.*Claude.*Vercel/u.test(step)), JSON.stringify(first.daten.schritte));

    const register = read(accountsAt(box, "accounts.json"));
    assert.deepEqual([register.standard, register.konten.person.name, register.konten.person.erwartet.gh, register.konten.agent.art], ["person", "Ich selbst", "mensch-konto", "agent"]);
    assert.equal(read(localOf(box.harness)).env.GH_CONFIG_DIR, accountsAt(box, "person", "gh"));
    assert.deepEqual(gitOf(box, "person"), { name: "Erika Muster", email: "erika@example.invalid" });
    const own = settingsOf(box);
    assert.equal(own.harness.profil, "person");
    assert.deepEqual(own.profile.map((profile) => [profile.id, Object.keys(profile.dienste).sort()]), [["person", ["claude", "codex", "github", "google", "supabase", "vercel"]]]);
    assert.equal(claudeState(accountsAt(box, "person", "claude")).installed.length, 1, "Claude kennt das Plugin auch unter dem übernommenen Konto");
    assert.equal(containsSecret(JSON.stringify(first)), false);
    assert.equal(installer(box, ["doctor"]).ok, true);

    const before = snapshot(box.base);
    const second = installer(box, ["install"]);
    assert.equal(second.daten.geaendert, false, second.satz);
    assert.deepEqual(snapshot(box.base), before);
    // Meldet sich ein Mensch danach überall ab, holt der Harness die alten Anmeldungen nicht wieder.
    for (const account of ["person", "agent"]) fs.rmSync(accountsAt(box, account), { recursive: true });
    assert.equal(installer(box, ["install"]).ok, true);
    assert.equal(fs.existsSync(accountsAt(box, "person", "gh", "hosts.yml")), false);
  }
});

test("„ready“ aus einem alten Harness daneben kommt nicht mit; der Satz dazu steht einmal da, und was eine frühere Fassung übernommen hat, erklärt die Selbstprüfung", (t) => {
  const { box, old } = complete(t);
  const file = path.join(old, ".rootwork-harness.json");
  write(file, { ...read(file), karten: { ready: "agenten" } });
  const first = installer(box, ["install"]);
  assert.equal(settingsOf(box).harness?.ready, undefined);
  assert.equal(first.daten.hinweise.filter((note) => /„ready“ des alten Harness \(agenten\) wird nicht übernommen\. Hier gilt: Nach Ready ziehst du die Karte selbst/u.test(note)).length, 1, JSON.stringify(first.daten.hinweise));
  // Der Befehl darin meint das eingerichtete Plugin, nicht den Ordner, aus dem eingerichtet wurde: Der gehört zu keinem Harness.
  assert.ok(first.daten.hinweise.some((note) => note.includes(`${box.harness.replaceAll("\\", "/")}/.rootwork-harness/plugin/rootwork-harness/core/cli.mjs" einstellung setzen --feld ready`)), JSON.stringify(first.daten.hinweise));
  assert.equal(installer(box, ["install"]).daten.hinweise.some((note) => note.includes("„ready“")), false);

  // So hat es die vorige Fassung hinterlassen: Fassung 2, die Werte unter „harness“, die Profile ohne eigene.
  const settings = path.join(box.harness, ".rootwork-harness", "settings.json"); const memory = path.join(box.harness, "runtime", "harness", "anschluss.json");
  const left = read(settings);
  write(settings, { ...left, version: 2, harness: { ...left.harness, ready: "jeder" }, profile: left.profile.map(({ werte, ...profile }) => profile) });
  write(memory, { ...read(memory), angeboten: [...read(memory).angeboten, "feld:ready"].sort() });
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(settingsOf(box).harness.ready, "jeder", "Schon Übernommenes fasst niemand an");
  const hint = installer(box, ["doctor"]).daten.punkte.find((entry) => entry.id === "ready-uebernommen");
  assert.match(hint.satz, /^Jeder Agent darf jede Karte ohne dich nach Ready ziehen und beginnen\./u);
});

test("Ist im neuen Harness schon jemand angemeldet, holt die Einrichtung nichts; „konto uebernehmen“ ohne Angaben findet das Alte und ergänzt nur, was fehlt", (t) => {
  const { box, old, at } = onlyOld(t);
  logins(box.harness, "person", { gh: "neues-konto" });
  write(path.join(box.home, ".gitconfig"), "[user]\n\tname = Erika Muster\n\temail = erika@example.invalid\n");
  assert.equal(installer(box, ["install"]).ok, true);
  assert.equal(fs.existsSync(accountsAt(box, "person", "claude")), false);
  assert.equal(fs.existsSync(accountsAt(box, "agent", "gh", "hosts.yml")), false);

  const untouched = snapshot(old); const before = snapshot(box.harness);
  const planned = command(box, ["konto", "uebernehmen", "--dry-run"]);
  assert.equal(planned.ok, true, planned.satz);
  assert.ok(planned.satz.includes(at("person", "claude")) && planned.satz.includes(at("agent", "gh")), planned.satz);
  assert.match(planned.satz, /claude +geplant/u);
  assert.deepEqual(snapshot(box.harness), before, "Nur geplant");

  const taken = command(box, ["konto", "uebernehmen"]);
  assert.equal(taken.ok, true, taken.satz);
  assert.equal(containsSecret(JSON.stringify([planned, taken])), false);
  assert.match(fs.readFileSync(accountsAt(box, "person", "gh", "hosts.yml"), "utf8"), /neues-konto/u, "Die neue Anmeldung geht vor");
  for (const file of [["person", "claude", ".credentials.json"], ["person", "vercel", "auth.json"], ["person", "supabase", "token.env"], ["agent", "gh", "hosts.yml"]]) assert.ok(fs.existsSync(accountsAt(box, ...file)), file.join("/"));
  assert.deepEqual(snapshot(old), untouched);
  assert.equal(claudeState(accountsAt(box, "person", "claude")).installed.length, 1);
  assert.ok(settingsOf(box).profile[0].dienste.claude, "Das Profil kennt den Dienst gleich");
  assert.equal(command(box, ["konto", "status"]).daten.standard, "person");
  assert.equal(installer(box, ["doctor"]).ok, true, "Der neue Name weicht vom alten erwarteten ab, das ist kein Fehler");
});

test("Was ein Mensch danach ändert oder herausnimmt, kommt beim nächsten Einrichten nicht von selbst zurück", (t) => {
  const { box } = complete(t);
  assert.equal(installer(box, ["install"]).ok, true);
  for (const [feld, wert] of [["arbeitsweg", "erweitert"], ["roadmap.adresse", "https://neu.example.invalid"], ["board.agentenkonto", ""]]) {
    const set = command(box, ["einstellung", "setzen", "--feld", feld, "--wert", wert]);
    assert.equal(set.ok, true, set.satz);
  }
  const again = installer(box, ["install"]);
  assert.equal(again.daten.geaendert, false, again.satz);
  const own = settingsOf(box);
  assert.equal(own.profile[0].werte.arbeitsweg, "erweitert");
  assert.equal(own.roadmap.adresse, "https://neu.example.invalid");
  assert.equal(own.board?.agentenkonto || "", "");
  assert.ok(ids(errors(again.daten.fehlt)).includes("agentenkonto"), "Der erweiterte Weg braucht es, also fehlt es jetzt als Fehler");
});

test("In einer Sitzung von Claude wird nur genannt, was ein Mensch einstellt, mit fertigem Befehl", (t) => {
  const { box } = complete(t);
  const answer = installer({ ...box, env: { ...box.env, CLAUDECODE: "1" } }, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(settingsOf(box).profile[0].werte?.arbeitsweg, undefined);
  const open = answer.daten.fehlt.find((entry) => entry.id === "alt-arbeitsweg");
  assert.match(open.tun, /einstellung setzen --feld arbeitsweg --wert einfach$/u);
  // Im eigenen Terminal des Menschen läuft der Befehl so, wie er dasteht; danach ist der Punkt weg.
  const ran = spawnSync(open.tun, { shell: true, cwd: box.base, env: box.env, encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  assert.equal(settingsOf(box).profile[0].werte.arbeitsweg, "einfach");
  assert.equal(ids(installer(box, ["doctor"]).daten.punkte).includes("alt-arbeitsweg"), false);
});

test("Fehlt Name und E-Mail für Git, steht das im Terminal als Fehler mit Befehl; der Befehl behebt es", (t) => {
  const box = sandbox(t);
  logins(box.harness, "person", { gh: "mensch-konto" });
  const project = makeRepo(path.join(box.harness, "user-projects", "app"));
  write(path.join(project, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 0\n");
  const shown = terminal(box, ["install", "--agentenkonto", "agent-konto"]);
  assert.equal(shown.ausgang, 0, shown.text);
  const lines = shown.text.split(/\r?\n/u);
  const at = lines.findIndex((line) => /^Fehler: Git hat für das Konto person noch keinen Eintrag für Name und E-Mail/u.test(line));
  assert.ok(at > 0, shown.text);
  assert.ok(lines.some((line) => line.startsWith(`Hinweis: In ${project} gibt es schon eigene Git-Hooks (pre-push)`)), "Auch eine Warnung steht in einer eigenen Zeile");
  const fix = lines[at + 1].replace(/^\s*→ /u, "");
  assert.match(fix, /rechner anschliessen --git-name "?<Name>"? --git-email "?<Adresse>"?$/u);
  assert.doesNotMatch(shown.text, /Alles in Ordnung|schon alles eingerichtet/u);

  const failing = installer(box, ["doctor"]);
  assert.equal(failing.ok, false);
  assert.equal(failing.ausgang, 1);
  assert.ok(ids(failing.daten.punkte).includes("git-name-person"));

  const fixed = command(box, ["rechner", "anschliessen", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid"]);
  assert.equal(fixed.ok, true, fixed.satz);
  assert.deepEqual(gitOf(box, "person"), { name: "Erika Muster", email: "erika@example.invalid" });
  assert.equal(installer(box, ["doctor"]).ok, true);
});

test("Angaben vor der ersten Anmeldung warten und gelten, sobald jemand angemeldet ist", (t) => {
  const box = sandbox(t);
  const first = installer(box, ["install", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid", "--rootwork", "https://rootwork.example.invalid", "--roadmap", "https://roadmap.example.invalid", "--agentenkonto", "agent-konto"]);
  assert.equal(first.ok, true, first.satz);
  assert.ok(ids(errors(first.daten.fehlt)).includes("anmeldung-fehlt"), JSON.stringify(first.daten.fehlt));
  assert.deepEqual(Object.keys(first.daten).filter((name) => ["version", "schritte", "hinweise", "fehlt", "alterHarness"].includes(name)).length, 5, "der Vertrag mit dem Installer");
  logins(box.harness, "person", { gh: "mensch-konto" });
  const second = installer(box, ["install"]);
  assert.deepEqual(errors(second.daten.fehlt), [], JSON.stringify(second.daten.fehlt));
  assert.deepEqual(gitOf(box, "person"), { name: "Erika Muster", email: "erika@example.invalid" });
  const own = settingsOf(box);
  assert.equal(own.profile[0].dienste.rootwork.adresse, "https://rootwork.example.invalid");
  assert.equal(own.board.agentenkonto, "agent-konto");
  assert.equal(own.roadmap.adresse, "https://roadmap.example.invalid");
});

test("Auch das Aktualisieren schließt an, was seither angemeldet ist; ein genanntes Konto geht vor", (t) => {
  const box = sandbox(t);
  assert.equal(installer(box, ["install", "--agentenkonto", "agent-konto"]).ok, true);
  write(path.join(box.home, ".gitconfig"), "[user]\n\tname = Erika Muster\n\temail = erika@example.invalid\n");
  logins(box.harness, "person", { gh: "mensch-konto" });
  const updated = installer(box, ["update"]);
  assert.equal(updated.ok, true, updated.satz);
  assert.deepEqual(errors(updated.daten.fehlt), [], JSON.stringify(updated.daten.fehlt));
  assert.equal(read(localOf(box.harness)).env.GH_CONFIG_DIR, path.join(box.harness, ".accounts", "person", "gh"));

  logins(box.harness, "firma", { gh: "firmen-konto" });
  const named = installer(box, ["install", "--konto", "firma", "--git-name", "Firma Muster", "--git-email", "firma@example.invalid"]);
  assert.equal(named.ok, true, named.satz);
  assert.equal(read(localOf(box.harness)).env.GH_CONFIG_DIR, path.join(box.harness, ".accounts", "firma", "gh"));
  assert.deepEqual(gitOf(box, "firma"), { name: "Firma Muster", email: "firma@example.invalid" });
  assert.deepEqual(gitOf(box, "person"), { name: "Erika Muster", email: "erika@example.invalid" }, "Das andere Konto behält seinen Namen");
  assert.deepEqual(settingsOf(box).profile.map((profile) => profile.name), ["Person", "Firma"]);
  assert.equal(settingsOf(box).harness.profil, "person", "Eine getroffene Wahl bleibt");
});

test("Auf einem Firmenrechner, auf dem nur der Agent angemeldet ist, bekommt er sein Zugangs-Profil, und sein eigenes Konto ist dort richtig", (t) => {
  const box = sandbox(t);
  logins(box.harness, "agent", { gh: "agent-konto", claude: true });
  write(box.env.ROOTWORK_GH, fakeGh({ "agent-konto": { id: 77, name: "Der Agent" } }));
  const answer = installer(box, ["install", "--konto", "agent"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(errors(answer.daten.fehlt), [], JSON.stringify(answer.daten.fehlt));
  const [profile, ...others] = settingsOf(box).profile;
  assert.deepEqual([profile.id, profile.dienste, others], ["agent", { github: { konto: "agent" }, claude: { konto: "agent" } }, []]);
  assert.equal(settingsOf(box).harness.profil, "agent");
  // Auch auf einem Weg, der ein Konto für Agenten verlangt, steht kein Punkt da: leer nicht, und mit dem eigenen Namen nicht.
  for (const [feld, wert] of [["arbeitsweg", "software"], ["board.agentenkonto", "agent-konto"]]) {
    assert.equal(command(box, ["einstellung", "setzen", "--feld", feld, "--wert", wert]).ok, true);
    assert.equal(ids(command(box, ["rechner", "pruefen"]).daten.punkte).includes("agentenkonto"), false, feld);
  }

  // Arbeitet dort auch ein Mensch, gilt wieder: Der Agent braucht ein eigenes Konto neben dem des Menschen.
  logins(box.harness, "person", { gh: "mensch-konto" });
  command(box, ["rechner", "anschliessen", "--konto", "person", "--agentenkonto", "mensch-konto"]);
  command(box, ["einstellung", "setzen", "--feld", "profil", "--wert", "person"]);
  assert.equal(command(box, ["rechner", "pruefen"]).daten.punkte.find((entry) => entry.id === "agentenkonto")?.stufe, "fehler");
});

test("Ein kaputtes Projekt wird übersprungen und genannt, der Rest ist fertig; nach dem Reparieren kommt es dazu", (t) => {
  const box = sandbox(t);
  const good = makeRepo(path.join(box.harness, "user-projects", "gut"));
  const bad = makeRepo(path.join(box.harness, "user-projects", "kaputt"));
  write(localOf(bad), "{ kaputt");
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.deepEqual(Object.keys(settingsOf(box).projekte), ["gut"]);
  assert.equal(read(localOf(good)).enabledPlugins[pluginKey(box.harness)], true);
  assert.ok(fs.existsSync(path.join(box.harness, ".rootwork-harness", "install.json")));
  const named = answer.daten.fehlt.find((entry) => entry.id === "projekt-kaputt");
  assert.equal(named.stufe, "fehler");
  assert.ok(named.satz.includes(localOf(bad)), named.satz);
  assert.equal(fs.readFileSync(localOf(bad), "utf8"), "{ kaputt", "Die kaputte Datei bleibt, wie sie ist");
  assert.ok(ids(installer(box, ["doctor"]).daten.punkte).includes("projekt-kaputt"));
  write(localOf(bad), {});
  assert.equal(installer(box, ["install"]).ok, true);
  assert.deepEqual(Object.keys(settingsOf(box).projekte).sort(), ["gut", "kaputt"]);
});

test("Eine ältere Fassung überschreibt eine neuere nur mit ausdrücklichem Ja", (t) => {
  const box = sandbox(t);
  assert.equal(installer(box, ["install"]).ok, true);
  const mine = path.join(pluginOf(box.harness), ".claude-plugin", "plugin.json");
  write(mine, { ...read(mine), version: "99.0.0" });
  const before = snapshot(box.harness);
  for (const step of ["install", "update"]) {
    const refused = installer(box, [step]);
    assert.equal(refused.code, "AELTERE_FASSUNG", refused.satz);
    assert.match(refused.satz, /Version 99\.0\.0/u);
    assert.ok(refused.satz.includes(read(path.join(box.source, "mod", ".claude-plugin", "plugin.json")).version), refused.satz);
  }
  assert.deepEqual(snapshot(box.harness), before);
  const forced = installer(box, ["install", "--auch-aelter"]);
  assert.equal(forced.ok, true, forced.satz);
  assert.notEqual(read(mine).version, "99.0.0");
});

test("Eine beschädigte Datei des alten Harness gilt nicht als leer: Sie steht mit Namen als Fehler da", (t) => {
  const { box, old } = complete(t);
  const file = path.join(old, ".rootwork-harness.json");
  const whole = fs.readFileSync(file, "utf8");
  write(file, whole.slice(0, 40));
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  const named = answer.daten.fehlt.find((entry) => entry.id === "alte-einstellungen");
  assert.equal(named?.stufe, "fehler");
  assert.ok(named.satz.includes(file), named.satz);
  assert.equal(installer(box, ["doctor"]).ok, false);
  write(file, whole);
  assert.deepEqual(errors(installer(box, ["install"]).daten.fehlt), []);
  assert.equal(settingsOf(box).board.agentenkonto, "agent-konto");
});

test("Falsche Angaben und unbekannte Schalter halten vor dem ersten Schreiben an", (t) => {
  const box = sandbox(t);
  for (const [args, code] of [[["--git-email", "keine-adresse"], "ANGABE_FALSCH"], [["--rootwork", "ohne-schema"], "ANGABE_FALSCH"], [["--aus", path.join(box.base, "gibt-es-nicht")], "ALT_FEHLT"], [["--git-nme", "x"], "SCHALTER_UNBEKANNT"]]) {
    assert.equal(installer(box, ["install", ...args]).code, code, args.join(" "));
  }
  assert.equal(fs.existsSync(box.harness), false);
});
