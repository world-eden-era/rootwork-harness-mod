// Umstellen heißt ersetzen: Alles vom alten Harness zieht in eine Sicherung, nichts wird gelöscht, das Zurück stellt es Byte für Byte wieder her. Dazu: was nur im alten liegt, was es im neuen nicht gibt
// und was bei beschädigten Dateien geschieht.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { commands as cards } from "../mod/core/cards/commands.mjs";
import { commands as repoCommands } from "../mod/core/repo/commands.mjs";
import { commands as sessions } from "../mod/core/sessions/commands.mjs";
import { RENAMED } from "../mod/core/switch/compare.mjs";
import { logins } from "./accounts-helpers.mjs";
import { command, installer, sandbox, sessionText, snapshot } from "./install-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { quiet } from "./projects-helpers.mjs";

const call = (name) => ({ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/${name}.js"` });
const PUSH = "#!/bin/sh\n# rootwork-freigabe pre-push\nexit 0\n";

/** Ein alter Harness, dessen Repo der Harness-Ordner selbst ist, wie er wirklich dasteht: versioniert, mit eigenem Zustand, einer Arbeitskopie, Projekten und fremden Dateien daneben. */
function oldHarness(t) {
  const box = sandbox(t);
  const at = (...parts) => path.join(box.harness, ...parts);
  write(at(".gitignore"), "runtime/\nuser-projects/\n.accounts/\n.secrets/\n.claude/state/\n.claude/worktrees/\n.claude/settings.local.json\n.rootwork-harness/\n.rootwork-harness.local.json\n");
  write(at(".claude", "settings.json"), { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [call("github-delete-guard"), call("mein-eigener")] }] }, statusLine: call("statusline") });
  for (const name of ["github-delete-guard", "statusline", "mein-eigener"]) write(at(".claude", `${name}.js`), "");
  write(at(".claude", "skills", "i-have-adhd", "SKILL.md"), "---\nname: i-have-adhd\n---\n");
  write(at(".claude", "commands", "regeln-pruefen.md"), "Regeln prüfen\n");
  write(at(".claude", "commands", "save-work.md"), "Sichern\n");
  write(at(".claude", "rules", "rootwork-harness", "kern.md"), "Regel\n");
  write(at(".claude", "rules", "owner-rules.md"), "Eigene Regel\n");
  write(at("docs", "08-sessions-rollen.md"), "| Rolle | Aufgabe |\n");
  write(at("harness-core", "cli.mjs"), "");
  write(at("CLAUDE.md"), "@.claude/rules/owner-rules.md\n");
  write(at("package.json"), { name: "alter-harness" });
  write(at(".rootwork-harness.json"), { karten: { ready: "agenten" }, voice: { an: true } });
  makeRepo(box.harness);
  write(at(".rootwork-harness.local.json"), { agentenkonto: { login: "agent-konto" } });
  write(at(".claude", "state", "arbeitsweg", "s.json"), {});
  write(at(".accounts", "notiz.txt"), "bleibt\n");
  write(at("runtime", "protokoll.txt"), "bleibt\n");
  write(at("notizen", "eigene.md"), "Das gehört niemandem als mir\n");
  const project = makeRepo(at("user-projects", "app"));
  git(box.harness, "worktree", "add", "-q", "-b", "neben", at(".claude", "worktrees", "neben"));
  write(at(".claude", "worktrees", "neben", "offen.txt"), "ungesichert\n");
  write(at(".git", "hooks", "pre-push"), PUSH);
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(answer.daten.alterHarness, true);
  return { box, at, project };
}
/** Nur, was dem Menschen und dem alten Harness gehört; der neue schreibt in .rootwork-harness, runtime/harness und die lokale Einstellungsdatei. */
const theirs = (harness) => Object.fromEntries(Object.entries(snapshot(harness)).filter(([file]) => !/^(?:\.rootwork-harness|runtime)[\\/]|settings\.local\.json$/u.test(file)));

test("Umstellen zieht alles vom alten Harness in die Sicherung, Projekte und Zugänge bleiben, das Zurück stellt alles wieder her", (t) => {
  const { box, at, project } = oldHarness(t);
  const before = theirs(box.harness);
  const head = git(box.harness, "rev-parse", "HEAD");

  const on = command(box, ["umstellung", "einschalten"]);
  assert.equal(on.ok, true, on.satz);
  for (const gone of ["CLAUDE.md", "harness-core", "docs", "package.json", ".gitignore", ".git", ".rootwork-harness.json", ".rootwork-harness.local.json", ".claude/skills", ".claude/commands", ".claude/rules", ".claude/state", ".claude/worktrees", ".claude/statusline.js"]) {
    assert.equal(fs.existsSync(at(...gone.split("/"))), false, `${gone} steuert nicht mehr mit`);
    assert.ok(fs.existsSync(path.join(on.daten.sicherung, ...gone.split("/"))), `${gone} liegt in der Sicherung`);
  }
  for (const stays of [".accounts/notiz.txt", "runtime/protokoll.txt", "notizen/eigene.md", "user-projects/app/README.md"]) assert.ok(fs.existsSync(at(...stays.split("/"))), `${stays} bleibt`);
  assert.equal(git(project, "status", "--porcelain"), "");
  // Ein eigener Aufruf, dessen Datei mit umgezogen ist, liefe ins Leere; er kommt mit dem Zurück wieder.
  assert.deepEqual(read(at(".claude", "settings.json")), {});
  // Das Repo des alten Harness ist in der Sicherung heil, auch seine Arbeitskopie mit der ungesicherten Datei.
  assert.equal(git(on.daten.sicherung, "rev-parse", "HEAD"), head);
  assert.match(git(path.join(on.daten.sicherung, ".claude", "worktrees", "neben"), "status", "--porcelain"), /offen\.txt/u);

  const state = command(box, ["umstellung", "stand"]);
  assert.equal(state.daten.umgestellt, true);
  assert.equal(state.daten.alterHarnessAktiv, false);
  assert.equal(command(box, ["umstellung", "einschalten"]).daten.geaendert, false);

  const back = command(box, ["umstellung", "zurueck"]);
  assert.equal(back.ok, true, back.satz);
  assert.deepEqual(theirs(box.harness), before, "Byte für Byte wie vorher");
  assert.equal(git(box.harness, "rev-parse", "HEAD"), head);
  assert.match(git(at(".claude", "worktrees", "neben"), "status", "--porcelain"), /offen\.txt/u);
});

test("Stand und Umstellen nennen, was nur im alten Harness liegt und was es im neuen nicht gibt", (t) => {
  const { box, at } = oldHarness(t);
  const check = (answer, words) => {
    assert.equal(answer.ok, true, answer.satz);
    const [mine] = answer.daten.nurDort;
    assert.equal(mine.commits, 1, words);
    assert.equal(mine.arbeitskopien, 1, words);
    assert.ok(mine.dateien >= 1, words);
    assert.match(answer.text, /1 Commit, der auf keinem Server liegt/u);
    assert.ok(answer.text.includes(mine.ordner), answer.text);
    const { anders, weg } = answer.daten.fehltImNeuen;
    assert.deepEqual(weg.map((entry) => entry.alt), ["i-have-adhd", "regeln-pruefen", ".claude/rules/owner-rules.md", "docs/08-sessions-rollen.md (die Rollentabelle der Sitzungen)"]);
    assert.ok(anders.some((entry) => entry.alt === "save-work" && entry.neu === "harness repo sichern"));
    assert.match(answer.text, /Heißt jetzt anders: .*\/save-work → harness repo sichern/u);
    assert.match(answer.text, /Gibt es nicht mehr \(Skills\): \/i-have-adhd/u);
    assert.match(answer.text, /Einstellungen des alten Harness, für die es hier keinen Platz gibt: voice\./u);
    assert.match(answer.text, words === "davor" ? /nach dem Umstellen als Kopie .*umstellung regeln$/mu : /als Kopie .*umstellung regeln$/mu);
  };
  check(command(box, ["umstellung", "stand"]), "davor");
  assert.equal(git(box.harness, "rev-list", "--count", "HEAD"), "1", "nur gelesen");
  check(command(box, ["umstellung", "einschalten"]), "beim Umstellen");
  check(command(box, ["umstellung", "stand"]), "danach, aus der Sicherung");
  assert.equal(fs.existsSync(at(".claude", "skills")), false, "Kopiert wird nichts");
});

const RULES = [".claude/rules/owner-rules.md", "docs/08-sessions-rollen.md"];

test("„umstellung regeln“ holt nach dem Umstellen die eigenen Regeln und die Rollentabelle als Kopie, nur auf das Wort eines Menschen", (t) => {
  const { box, at } = oldHarness(t);
  const before = theirs(box.harness);
  const early = command(box, ["umstellung", "regeln"]);
  assert.equal(early.code, "ERST_UMSTELLEN", early.satz);
  assert.match(early.satz, /umstellung einschalten$/u);
  const { sicherung } = command(box, ["umstellung", "einschalten"]).daten;
  const inSession = command(box, ["umstellung", "regeln"], { session: true });
  assert.equal(inSession.code, "NUR_PERSON");
  assert.match(inSession.satz, /umstellung regeln$/u);
  assert.equal(fs.existsSync(at("docs")), false);

  const taken = command(box, ["umstellung", "regeln"]);
  assert.equal(taken.ok, true, taken.satz);
  assert.deepEqual(taken.daten.uebernommen, RULES);
  for (const name of RULES) assert.deepEqual(fs.readFileSync(at(...name.split("/"))), fs.readFileSync(path.join(sicherung, ...name.split("/"))), `${name} liegt an beiden Orten`);
  assert.equal(fs.existsSync(at(".claude", "rules", "rootwork-harness")), false, "Die mitgelieferten Regeln des alten bleiben, wo sie sind");
  // Danach fehlt davon nichts mehr, und die Kopien gelten nicht als alter Harness, der noch mitsteuert.
  assert.deepEqual(command(box, ["umstellung", "stand"]).daten.fehltImNeuen.weg.map((entry) => entry.art), ["skills", "befehle"]);
  assert.deepEqual(installer(box, ["doctor"]).daten.punkte.filter((entry) => entry.id === "alter-harness"), []);
  write(at(".claude", "rules", "owner-rules.md"), "Neu geschrieben\n");
  assert.deepEqual(command(box, ["umstellung", "regeln"]).daten.uebernommen, []);
  assert.equal(fs.readFileSync(at(".claude", "rules", "owner-rules.md"), "utf8"), "Neu geschrieben\n", "Überschrieben wird nichts");

  const back = command(box, ["umstellung", "zurueck"]);
  assert.equal(back.ok, true, back.satz);
  assert.deepEqual(theirs(box.harness), before, "Auch mit den Kopien führt der Weg ganz zurück");
});

test("Liegt der alte Harness nebenan, nennt „umstellung stand“ den Befehl, der seine Regeln holt; der alte bleibt, wie er ist", (t) => {
  const box = sandbox(t);
  const old = `${box.harness}-alt`;
  write(path.join(old, "harness-core", "cli.mjs"), "");
  write(path.join(old, ".claude", "rules", "owner-rules.md"), "Eigene Regel\n");
  write(path.join(old, "docs", "08-sessions-rollen.md"), "| Sitzung | Rolle | seit |\n| --- | --- | --- |\n| Orchestrator | verteilt Arbeit | 01.12.2026 |\n");
  assert.equal(installer(box, ["install"]).ok, true);
  quiet(box);
  const before = snapshot(old);
  const { text } = command(box, ["umstellung", "stand"]);
  assert.match(text, /als Kopie .*umstellung regeln$/mu);
  assert.doesNotMatch(text, /Skills unter/u, "Von Skills ist keine Rede, wenn keine fehlen");
  assert.doesNotMatch(sessionText(box), /verteilt Arbeit/u);
  assert.deepEqual(command(box, ["umstellung", "regeln"]).daten.uebernommen, RULES);
  assert.match(sessionText(box, { session: "s-2" }), /Orchestrator: verteilt Arbeit/u);
  assert.deepEqual(snapshot(old), before);
  assert.equal(command(box, ["umstellung", "stand"]).text.includes("umstellung regeln"), false);
});

test("Nach dem Umstellen ist der Harness fertig: Anmeldung angeschlossen, Arbeitsweg, Adressen und Agentenkonto übernommen, und die Selbstprüfung findet keinen Fehler mehr", (t) => {
  const { box, at } = oldHarness(t);
  write(at(".rootwork-harness.local.json"), { agentenkonto: { login: "agent-konto" }, firm: { rootworkUrl: "https://rootwork.example.invalid" }, roadmap: { adresse: "https://roadmap.example.invalid" } });
  write(at(".claude", "state", "arbeitsweg", "s.json"), { choice: { way: "direkt", source: "fenster", at: "2026-02-01T10:00:00Z" } });
  logins(box.harness, "person", { gh: "mensch-konto" });
  write(path.join(box.home, ".gitconfig"), "[user]\n\tname = Erika Muster\n\temail = erika@example.invalid\n");
  const before = installer(box, ["doctor"]);
  assert.equal(before.ok, false);
  assert.ok(before.daten.punkte.some((entry) => entry.id === "alter-harness" && entry.stufe === "fehler"), before.satz);
  const on = command(box, ["umstellung", "einschalten"]);
  assert.equal(on.ok, true, on.satz);
  assert.ok(on.daten.schritte.some((step) => step.startsWith("Anmeldungen angeschlossen")), JSON.stringify(on.daten.schritte));
  const after = installer(box, ["doctor"]);
  assert.deepEqual(after.daten.probleme, []);
  assert.match(after.satz, /^Alles in Ordnung\./u);
  const own = read(at(".rootwork-harness", "settings.json"));
  assert.equal(own.harness.arbeitsweg, "einfach", "der direkte Weg des alten Harness heißt jetzt einfach");
  assert.equal(own.roadmap.adresse, "https://roadmap.example.invalid");
  assert.equal(own.board.agentenkonto, "agent-konto");
  assert.equal(own.profile[0].dienste.rootwork.adresse, "https://rootwork.example.invalid");
  const only = after.daten.punkte.find((entry) => entry.id === "nur-im-alten");
  assert.equal(only.stufe, "hinweis", "Arbeit, die es nur im alten gibt, bleibt genannt");
  assert.ok(only.satz.includes(on.daten.sicherung) && /1 Commit/u.test(only.satz), only.satz);
});

test("Hält ein Programm den alten Ordner fest, ist nach dem abgebrochenen Umstellen alles wie vorher", { skip: process.platform !== "win32" && "nur unter Windows sperrt ein Arbeitsordner das Verschieben" }, async (t) => {
  const { box, at } = oldHarness(t);
  const before = theirs(box.harness);
  const holder = spawn(process.execPath, ["-e", "process.stdout.write('da');setInterval(()=>{},1000)"], { cwd: at("harness-core"), stdio: ["ignore", "pipe", "ignore"] });
  const ended = new Promise((resolve) => holder.on("exit", resolve));
  await new Promise((resolve) => holder.stdout.once("data", resolve));
  try {
    const failed = command(box, ["umstellung", "einschalten"]);
    assert.equal(failed.ok, false);
    assert.equal(failed.code, "BELEGT", failed.satz);
    assert.match(failed.satz, /Es ist alles wieder wie vorher\.$/u);
    assert.deepEqual(theirs(box.harness), before);
    assert.equal(command(box, ["umstellung", "stand"]).daten.alterHarnessAktiv, true);
  } finally { holder.kill(); await ended; }
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
});

test("Eine beschädigte Aufzeichnung oder alte Einstellung heißt nie „nichts umgestellt“ oder „leer“", (t) => {
  const { box, at } = oldHarness(t);
  const old = at(".rootwork-harness.json"); const whole = fs.readFileSync(old, "utf8");
  write(old, whole.slice(0, 20));
  const refused = command(box, ["umstellung", "einschalten"]);
  assert.equal(refused.code, "ALTE_EINSTELLUNG_KAPUTT", refused.satz);
  assert.ok(refused.satz.includes(old), refused.satz);
  assert.ok(fs.existsSync(at("harness-core", "cli.mjs")), "Angehalten, bevor etwas geändert ist");
  write(old, whole);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);

  const record = at(".rootwork-harness", "umstellung", "umstellung.json"); const saved = fs.readFileSync(record, "utf8");
  for (const broken of [saved.slice(0, 50), "{}"]) {
    write(record, broken);
    for (const step of ["zurueck", "stand", "einschalten"]) {
      const failed = command(box, ["umstellung", step]);
      assert.equal(failed.ok, false, step);
      assert.ok(failed.satz.includes(record), failed.satz);
      assert.doesNotMatch(failed.satz, /nichts umgestellt/u);
    }
    assert.ok(installer(box, ["doctor"]).daten.punkte.some((entry) => entry.id === "umstellung-aufzeichnung" && entry.stufe === "fehler"));
  }
  write(record, saved);
  assert.equal(command(box, ["umstellung", "zurueck"]).daten.geaendert, true);
});

test("Entfernen nach dem Umstellen stellt den alten Harness ganz wieder her", (t) => {
  const { box, at } = oldHarness(t);
  const before = theirs(box.harness);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  const gone = installer(box, ["uninstall"]);
  assert.equal(gone.ok, true, gone.satz);
  // Die Ausnahmen in Git hat die Einrichtung selbst eingetragen; sie gehen beim Entfernen mit und zählen hier nicht.
  const files = (all) => Object.fromEntries(Object.entries(all).filter(([file]) => !file.endsWith("exclude")));
  assert.deepEqual(files(theirs(box.harness)), files(before));
  assert.equal(fs.readFileSync(at(".git", "hooks", "pre-push"), "utf8"), PUSH);
  assert.deepEqual(fs.readdirSync(at("runtime")), ["protokoll.txt"], "Vom neuen bleibt keine Laufzeitdatei");
});

test("Jeder neue Name, den die Umstellung nennt, gibt es wirklich", () => {
  const areas = { karte: cards, repo: repoCommands, sitzung: sessions };
  const plugin = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mod");
  // Was super-board selbst ins Projekt mitbringt, steht in der Liste, nach der der Harness es einrichtet.
  const packed = JSON.parse(/PACK_SKILLS = (\[[^\]]+\])/u.exec(fs.readFileSync(path.join(plugin, "core", "software", "commands.mjs"), "utf8"))[1]);
  for (const target of Object.values(RENAMED).flatMap(Object.values)) {
    const [, skill, foreign] = /^der Skill (\S+)( von super-board)?$/u.exec(target) ?? [];
    if (foreign) assert.ok(packed.includes(skill), target);
    else if (skill) assert.ok(fs.existsSync(path.join(plugin, "skills", skill, "SKILL.md")), target);
    else { const [, area, name] = target.split(" "); assert.ok(areas[area]?.[name], target); }
  }
});
