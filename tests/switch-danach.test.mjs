// Was nach dem Umstellen kommt: ein eigener Skill mit altem Namen, ein Abbruch in der Mitte, eine verlorene Aufzeichnung, eine kaputte Datei, das Entfernen. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { command, installer, sessionText } from "./install-helpers.mjs";
import { git, read, write } from "./helpers.mjs";
import { quiet } from "./projects-helpers.mjs";
import { oldHarness, PUSH, theirs } from "./switch-helpers.mjs";

const base = (box) => path.join(box.harness, ".rootwork-harness", "umstellung");
const backups = (box) => fs.readdirSync(base(box)).filter((name) => name.startsWith("alt-")).map((name) => path.join(base(box), name));
const points = (box, id) => installer(box, ["doctor"]).daten.punkte.filter((entry) => entry.id === id);

/** Bricht das Umstellen hart ab, als ginge der Rechner aus, sobald es `name` verschieben will. */
function abbruch(box, name) {
  const script = write(path.join(box.base, "abbruch.mjs"), `import fs from "node:fs";\nconst rename = fs.renameSync;\nfs.renameSync = (from, to) => { if (String(to).includes("alt-") && String(from).endsWith(${JSON.stringify(path.sep + name)})) process.exit(9); return rename(from, to); };\n`);
  const env = box.env;
  box.env = { ...env, NODE_OPTIONS: `--import ${pathToFileURL(script).href}` };
  try { assert.throws(() => command(box, ["umstellung", "einschalten"]), /Keine Antwort/u); } finally { box.env = env; }
}

test("Ein Skill, den der Mensch nach dem Umstellen neu anlegt, ist seiner, auch mit altem Namen; kommt der alte Harness wirklich zurück, räumt der genannte Befehl ihn weg", (t) => {
  const { box, at } = oldHarness(t);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  quiet(box);
  const skill = at(".claude", "skills", "i-have-adhd", "SKILL.md");
  write(skill, "---\nname: i-have-adhd\n---\nMeiner\n");
  assert.deepEqual(points(box, "alter-harness"), []);
  assert.doesNotMatch(sessionText(box), /steuert hier noch mit/u);
  assert.match(command(box, ["umstellung", "einschalten"]).satz, /Es war nichts zu tun\.$/u);
  assert.match(command(box, ["umstellung", "stand"]).satz, /^Dieser Ordner ist auf den neuen Harness umgestellt\./u);

  write(at("harness-core", "cli.mjs"), "");
  assert.equal(points(box, "alter-harness")[0]?.stufe, "fehler");
  assert.equal(command(box, ["umstellung", "einschalten"]).daten.geaendert, true);
  assert.deepEqual(points(box, "alter-harness"), []);
  assert.ok(fs.existsSync(skill));
});

for (const [name, wann] of [["harness-core", "mitten im Umziehen"], ["package.json", "als die Kennzeichen des alten Harness schon umgezogen waren"]]) {
  test(`Bricht das Umstellen ab (${wann}), bringt der zweite Aufruf es zu Ende: alles liegt in einer Sicherung, und die Liste nennt alles`, (t) => {
    const { box, at } = oldHarness(t);
    const before = theirs(box.harness);
    abbruch(box, name);
    assert.ok(fs.existsSync(at(name)) && !fs.existsSync(at(".claude", "commands")), "wirklich in der Mitte abgebrochen");
    const on = command(box, ["umstellung", "einschalten"]);
    assert.equal(on.ok, true, on.satz);
    for (const gone of [".git", "harness-core", "package.json", "CLAUDE.md", ".claude/commands"]) assert.equal(fs.existsSync(at(...gone.split("/"))), false, `${gone} ist noch hier`);
    assert.deepEqual(on.daten.sicherungen, backups(box).filter((dir) => fs.existsSync(path.join(dir, "harness-core"))));
    for (const dir of on.daten.sicherungen) assert.ok(on.satz.includes(dir), on.satz);
    const named = [...on.daten.fehltImNeuen.anders, ...on.daten.fehltImNeuen.weg].map((entry) => entry.alt);
    for (const old of ["save-work", "regeln-pruefen", "i-have-adhd", ".claude/rules/owner-rules.md"]) assert.ok(named.includes(old), `${old} fehlt in ${named}`);
    assert.match(git(path.join(on.daten.sicherung, ".claude", "worktrees", "neben"), "status", "--porcelain"), /offen\.txt/u, "Die Arbeitskopie ist heil");
    assert.equal(read(at(".rootwork-harness", "settings.json")).board.agentenkonto, "agent-konto");
    assert.equal(command(box, ["umstellung", "zurueck"]).ok, true);
    assert.deepEqual(theirs(box.harness), before);
  });
}

test("Liegt der alte Harness nach einem zweiten Umstellen in zwei Sicherungen, stehen beide da, und alles aus beiden zählt", (t) => {
  const { box, at } = oldHarness(t);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  // Jemand holt einen Teil des alten Harness zurück.
  write(at("harness-core", "neu.mjs"), "");
  write(at(".claude", "state", "neu.json"), {});
  const on = command(box, ["umstellung", "einschalten"]);
  assert.equal(backups(box).length, 2);
  assert.deepEqual(on.daten.sicherungen, backups(box));
  for (const words of [on.satz, command(box, ["umstellung", "stand"]).satz]) for (const dir of backups(box)) assert.ok(words.includes(dir), words);
  assert.ok(on.daten.fehltImNeuen.anders.some((entry) => entry.alt === "save-work"));
  assert.equal(on.daten.nurDort[0]?.commits, 1);
  assert.deepEqual(command(box, ["umstellung", "regeln"]).daten.uebernommen, [".claude/rules/owner-rules.md", "docs/08-sessions-rollen.md"]);
});

test("Fehlt die Aufzeichnung der Umstellung, sagt der Harness, wo die Sicherung liegt, und der Weg zurück geht trotzdem ganz", (t) => {
  const { box, at } = oldHarness(t);
  const before = theirs(box.harness); const settings = fs.readFileSync(at(".claude", "settings.json"), "utf8");
  const { sicherung } = command(box, ["umstellung", "einschalten"]).daten;
  const file = path.join(base(box), "umstellung.json");
  for (const lose of [() => fs.rmSync(file), () => write(file, "null")]) {
    lose();
    const state = command(box, ["umstellung", "stand"]).satz;
    assert.ok(state.includes(sicherung) && state.includes("Die Aufzeichnung der Umstellung fehlt."), state);
    const [hint] = points(box, "umstellung-verloren");
    assert.ok(hint?.satz.includes(sicherung), hint?.satz);
    // Wer beim neuen bleibt, bekommt mit dem genannten Befehl die Aufzeichnung wieder.
    assert.match(hint.tun, /umstellung einschalten$/u);
    assert.match(command(box, ["umstellung", "einschalten"]).satz, /aus der Sicherung neu angelegt/u);
    assert.deepEqual(points(box, "umstellung-verloren"), []);
  }
  fs.rmSync(file);
  const back = command(box, ["umstellung", "zurueck"]);
  assert.equal(back.ok, true, back.satz);
  assert.match(back.satz, /^Zurückgestellt: .*Aufzeichnung der Umstellung fehlte/u);
  assert.deepEqual(theirs(box.harness), before);
  assert.equal(fs.readFileSync(at(".claude", "settings.json"), "utf8"), settings);
  assert.equal(fs.readFileSync(at(".git", "hooks", "pre-push"), "utf8"), PUSH);
  assert.match(git(at(".claude", "worktrees", "neben"), "status", "--porcelain"), /offen\.txt/u);
  fs.rmSync(file);
  assert.equal(command(box, ["umstellung", "zurueck"]).satz, "Hier ist nichts umgestellt.", "Zurückgestellt ist zurückgestellt");
  assert.deepEqual(points(box, "umstellung-verloren"), []);
});

test("Liegt ein Teil des alten Harness hier und der Rest in der Sicherung, sagt der Stand genau das; beide genannten Befehle führen ans Ziel", (t) => {
  for (const [befehl, ziel] of [["einschalten", /^Dieser Ordner ist auf den neuen Harness umgestellt\./u], ["zurueck", /^In diesem Ordner läuft noch der alte Harness/u]]) {
    const { box, at } = oldHarness(t);
    command(box, ["umstellung", "einschalten"]);
    // So bleibt es liegen, wenn das Umstellen oder das Zurückstellen mittendrin endet.
    const [part] = read(path.join(base(box), "umstellung.json")).umzuege;
    fs.mkdirSync(path.dirname(at(...part.pfad.split("/"))), { recursive: true });
    fs.renameSync(path.join(base(box), part.sicherung, ...part.pfad.split("/")), at(...part.pfad.split("/")));
    const half = command(box, ["umstellung", "stand"]);
    assert.match(half.satz, /^Die Umstellung ist nur halb fertig: .*umstellung einschalten.*umstellung zurueck/u);
    assert.doesNotMatch(half.satz, /halten sich Sperren|ist auf den neuen Harness umgestellt/u);
    const [told, ...more] = points(box, "umstellung-halb");
    assert.deepEqual([told?.stufe, more.length], ["fehler", 0], "auch die Selbstprüfung sagt es");
    assert.match(told.tun, /umstellung einschalten/u);
    assert.equal(command(box, ["umstellung", befehl]).ok, true, befehl);
    assert.match(command(box, ["umstellung", "stand"]).satz, ziel, befehl);
    assert.deepEqual(points(box, "umstellung-halb"), []);
  }
});

test("Was seit dem Umstellen an derselben Stelle neu entstand, liegt nach dem Zurückstellen da, wo der Satz es nennt", (t) => {
  const { box, at } = oldHarness(t);
  command(box, ["umstellung", "einschalten"]);
  const part = read(path.join(base(box), "umstellung.json")).umzuege.find((entry) => fs.statSync(path.join(base(box), entry.sicherung, ...entry.pfad.split("/"))).isFile());
  write(at(...part.pfad.split("/")), "neu vom Menschen\n");
  const back = command(box, ["umstellung", "zurueck"]);
  const place = /neu entstanden ist, liegt jetzt daneben: (.+?)\. ?(?:Der neue|$)/u.exec(back.satz)?.[1];
  assert.equal(fs.readFileSync(place, "utf8"), "neu vom Menschen\n", back.satz);
  assert.notEqual(fs.readFileSync(at(...part.pfad.split("/")), "utf8"), "neu vom Menschen\n");
});

test("Liegt eine Datei in zwei Sicherungen und fehlt die Aufzeichnung, rät der Harness nicht: Er sagt, was von Hand zu tun ist, und das hilft", (t) => {
  const { box, at } = oldHarness(t);
  const before = theirs(box.harness);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  write(at("harness-core", "cli.mjs"), "// neuer\n");
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  const [first, second] = backups(box);
  fs.rmSync(path.join(base(box), "umstellung.json"));
  for (const args of [["umstellung", "zurueck"], ["umstellung", "einschalten"]]) {
    const refused = command(box, args);
    assert.equal(refused.code, "SICHERUNG_MEHRFACH", refused.satz);
    for (const words of [first, second, "harness-core/cli.mjs", base(box)]) assert.ok(refused.satz.includes(words), refused.satz);
  }
  const kept = installer(box, ["uninstall"]);
  assert.equal(kept.code, "SICHERUNG_MEHRFACH", kept.satz);
  assert.ok(fs.existsSync(at(".rootwork-harness", "plugin")), "auch das Entfernen hält vorher an");
  fs.renameSync(path.join(second, "harness-core"), path.join(box.base, "beiseite"));
  assert.equal(command(box, ["umstellung", "zurueck"]).ok, true);
  assert.deepEqual(theirs(box.harness), before);
});

test("Eigene Skills und Regeln stehen vor dem Umstellen unter dem, was bleibt, und bleiben wirklich", (t) => {
  const { box, at } = oldHarness(t);
  write(at(".claude", "skills", "mein-skill", "SKILL.md"), "---\nname: mein-skill\n---\n");
  write(at(".claude", "rules", "meine-regel.md"), "Meine Regel\n");
  const state = command(box, ["umstellung", "stand"]);
  assert.match(state.text, /Bleibt beim Umstellen, weil es nicht zum alten Harness gehört: \/mein-skill, \.claude\/rules\/meine-regel\.md\./u);
  assert.doesNotMatch(state.text, /Gibt es nicht mehr[^\n]*mein/u);
  assert.match(installer(box, ["install"]).daten.hinweise.join(" "), / 2 eigene Regeldateien, die es hier nicht gibt/u, "die Einrichtung zählt sie auch nicht mit");
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  assert.ok(fs.existsSync(at(".claude", "skills", "mein-skill", "SKILL.md")) && fs.existsSync(at(".claude", "rules", "meine-regel.md")));
});

test("Ist die Einstellungsdatei von Claude kaputt, stellen Zurück und Entfernen nichts halb zurück", (t) => {
  const { box, at } = oldHarness(t);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  const file = at(".claude", "settings.json"); const heil = fs.readFileSync(file, "utf8");
  write(file, "{ kaputt");
  const before = theirs(box.harness); const held = backups(box).map((dir) => fs.readdirSync(dir));
  for (const answer of [command(box, ["umstellung", "zurueck"]), installer(box, ["uninstall"])]) {
    assert.equal(answer.ok, false);
    assert.ok(answer.satz.includes(file), answer.satz);
    assert.match(answer.satz, /Es wurde nichts geändert\.$/u);
    assert.deepEqual([theirs(box.harness), backups(box).map((dir) => fs.readdirSync(dir))], [before, held]);
  }
  write(file, heil);
  assert.equal(command(box, ["umstellung", "zurueck"]).ok, true);
});

test("Der alte Harness findet nach dem Entfernen des neuen nichts Unbekanntes in seinem Ordner; bleibt der neue daneben, sagt es das Zurückstellen", (t) => {
  const { box, at } = oldHarness(t, { vorher: ({ at: to }) => write(to(".rootwork-harness", "state.json"), { entries: [] }) });
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  const back = command(box, ["umstellung", "zurueck"]);
  for (const name of ["install.json", "plugin", "settings.json", "umstellung"]) assert.ok(back.satz.includes(name), back.satz);
  assert.match(back.satz, /gehören dem neuen, dem alten fehlt nichts/u);
  assert.match(back.satz, / uninstall --target "/u);
  const own = read(at(".rootwork-harness", "settings.json"));

  const gone = installer(box, ["uninstall"]);
  assert.equal(gone.ok, true, gone.satz);
  assert.deepEqual(fs.readdirSync(at(".rootwork-harness")), ["state.json"]);
  const [kept] = fs.readdirSync(at("runtime")).filter((name) => name.startsWith("neuer-harness-"));
  assert.ok(gone.satz.includes(at("runtime", kept)), gone.satz);
  assert.deepEqual(read(at("runtime", kept, "settings.json")), own);
  assert.ok(fs.existsSync(at("runtime", kept, "umstellung", "umstellung.json")));
});
