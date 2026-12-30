// Die Selbstprüfung: „Alles in Ordnung“ steht nur da, wenn wirklich nichts fehlt; jeder Fehler trägt den Befehl, der ihn behebt; der Sitzungsstart nennt ihn, ohne zu warten.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { checkFile, currentPoints, lastCheck, selfCheck } from "../mod/core/system/check.mjs";
import { readSettings, setField } from "../mod/core/lib/settings.mjs";
import { logins } from "./accounts-helpers.mjs";
import { command, installer, pluginOf, sandbox, sessionText } from "./install-helpers.mjs";
import { makeRepo, read, write } from "./helpers.mjs";
import { quiet } from "./projects-helpers.mjs";

const byId = (points) => Object.fromEntries(points.map((entry) => [entry.id, entry]));
const until = async (step) => { for (let n = 0; n < 300; n += 1) { if (step()) return; await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error("Das dauert zu lange."); };

/** Ein fertiger Harness: angemeldet, mit Git-Angaben, Agentenkonto und einem Projekt. */
function ready(t) {
  const box = sandbox(t);
  const project = makeRepo(path.join(box.harness, "user-projects", "app"));
  logins(box.harness, "person", { gh: "mensch-konto", claude: true });
  const answer = installer(box, ["install", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid", "--agentenkonto", "agent-konto"]);
  assert.equal(answer.ok, true, answer.satz);
  return { box, project };
}
const ctxOf = (box) => ({ harness: box.harness, env: box.env, settings: readSettings(box.harness), pluginRoot: pluginOf(box.harness) });

test("Fehlen Anschluss, Profil oder Git-Schutz, sagt die Selbstprüfung es und nie „Alles in Ordnung“; der genannte Befehl behebt es", (t) => {
  const { box, project } = ready(t);
  const fine = command(box, ["rechner", "pruefen"]);
  assert.equal(fine.ausgang, 0, fine.text);
  assert.match(fine.satz, /^Alles in Ordnung\. Dazu kommen 2 Hinweise\.$/u);
  assert.match(fine.text, /Hinweis: Die Adresse von Rootwork fehlt/u, "Hinweise stehen trotzdem darunter");
  assert.doesNotMatch(fine.text, /Roadmap/u, "die Roadmap auf diesem Rechner geht ohne Adresse");

  const local = path.join(box.harness, ".claude", "settings.local.json");
  const settings = path.join(box.harness, ".rootwork-harness", "settings.json");
  write(local, { ...read(local), env: {} });
  write(settings, { ...read(settings), profile: [], harness: {} });
  fs.rmSync(path.join(project, ".git", "hooks", "pre-push"));
  const bad = command(box, ["rechner", "pruefen"]);
  assert.equal(bad.ok, true);
  assert.equal(bad.ausgang, 1);
  assert.doesNotMatch(`${bad.satz}${bad.text}`, /Alles in Ordnung/u);
  const points = byId(bad.daten.punkte);
  for (const id of ["nicht-angeschlossen", "profil-fehlt", "git-schutz"]) {
    assert.equal(points[id]?.stufe, "fehler", id);
    assert.ok(points[id].tun, `${id} nennt keinen Weg`);
    assert.ok(bad.text.includes(`Fehler: ${points[id].satz}`), bad.text);
  }
  assert.ok(points["git-schutz"].satz.includes(project), points["git-schutz"].satz);

  // Die Befehle laufen, wie sie dastehen, aus einem anderen Ordner.
  for (const id of ["nicht-angeschlossen", "git-schutz"]) {
    const ran = spawnSync(points[id].tun, { shell: true, cwd: box.base, env: box.env, encoding: "utf8" });
    assert.equal(ran.status, 0, `${points[id].tun}: ${ran.stderr}`);
  }
  const after = byId(command(box, ["rechner", "pruefen"]).daten.punkte);
  assert.equal(after["nicht-angeschlossen"], undefined);
  assert.equal(after["git-schutz"], undefined);
});

test("Ist noch niemand angemeldet, steht das einmal da, nicht zweimal in anderen Worten", (t) => {
  const { box } = ready(t);
  fs.rmSync(path.join(box.harness, ".accounts"), { recursive: true, force: true });
  const ran = command(box, ["rechner", "pruefen"]);
  assert.equal(ran.text.match(/noch niemand angemeldet/gu)?.length, 1, ran.text);
});

test("Braucht der Weg eines Projekts super-board und es fehlt dort, nennt die Selbstprüfung alle diese Projekte und den Befehl", async (t) => {
  const { box } = ready(t);
  for (const id of ["zwei", "drei"]) makeRepo(path.join(box.harness, "user-projects", id));
  const way = (wert, id = null) => setField(box.harness, { ebene: id ? "projekt" : "profil", id: id ?? "person", feld: "arbeitsweg", wert });
  const found = () => byId(command(box, ["rechner", "pruefen"]).daten.punkte)["super-board"];
  await setField(box.harness, { ebene: "projekt", id: "zwei", feld: "zweigeHochladen", wert: false });
  await way("einfach", "drei");
  await way("software");
  assert.equal(found()?.stufe, "hinweis");
  assert.equal(found().satz, "Der Arbeitsweg braucht super-board, und es fehlt noch in 2 Projekten: app, zwei. Dort beginnt kein Lauf, bis es eingerichtet ist.");
  assert.match(found().tun, /software einrichten --projekt app$/u);
  // Es zählt der Weg, der im Projekt gilt, nicht nur der des Profils.
  await way("einfach");
  assert.equal(found(), undefined);
  await way("erweitert", "drei");
  assert.match(found().satz, /es fehlt noch in einem Projekt: drei\./u);
});

test("Ein Repo unter user-projects, das nicht eingetragen ist, ist ein Fehler mit dem fertigen Befehl; ein ausgetragenes ist keiner", async (t) => {
  const { box } = ready(t);
  quiet(box);
  assert.equal(command(box, ["projekt", "austragen", "--projekt", "app"]).ok, true);
  assert.equal(command(box, ["rechner", "pruefen"]).ausgang, 0, "Absichtlich ausgetragen ist kein Fehler");
  makeRepo(path.join(box.harness, "user-projects", "neu"));
  fs.mkdirSync(path.join(box.harness, "user-projects", "nur-ein-ordner"));
  const bad = command(box, ["rechner", "pruefen"]);
  assert.equal(bad.ausgang, 1, bad.text);
  const errors = bad.daten.punkte.filter((entry) => entry.stufe === "fehler");
  assert.deepEqual(errors.map((entry) => entry.id), ["projekt-neu"]);
  assert.match(errors[0].satz, /Projekt neu .*nicht eingetragen/u);
  assert.match(errors[0].tun, /projekt eintragen --projekt neu$/u);
  const ran = spawnSync(errors[0].tun, { shell: true, cwd: box.base, env: box.env, encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  // Der Sitzungsstart rechnet diesen Punkt neu und wiederholt nicht, was die letzte Prüfung noch sah; auch nicht für ein Repo, das er eben selbst eingetragen hat.
  assert.deepEqual(currentPoints(ctxOf(box)).filter((entry) => entry.id === "projekt-neu"), []);
  makeRepo(path.join(box.harness, "user-projects", "drittes"));
  assert.doesNotMatch(sessionText(box), /drittes[^\n]*nicht eingetragen/u);
  assert.equal(command(box, ["rechner", "pruefen"]).ausgang, 0);
});

test("Ist Claude bei einer früheren Fassung oder einem alten Inhalt stehen geblieben oder kennt es das Plugin nicht, ist das ein Fehler, und noch einmal Einrichten behebt ihn", (t) => {
  const { box } = ready(t);
  const file = path.join(box.home, ".claude", "fake-claude.json");
  const state = read(file);
  // Dieselbe Nummer, aber eine Datei in Claudes Kopie ist eine andere.
  const stale = () => { write(path.join(state.installed[0].installPath, "hooks", "oeffnen.ts"), "alt\n"); return state; };
  for (const change of [stale(), { ...state, installed: state.installed.map((entry) => ({ ...entry, version: "0.0.1" })) }, { markets: {}, installed: [] }]) {
    write(file, change);
    const found = byId(installer(box, ["doctor"]).daten.punkte)["claude-eintrag"];
    assert.equal(found?.stufe, "fehler");
    const ran = spawnSync(found.tun, { shell: true, cwd: box.base, env: box.env, encoding: "utf8" });
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(byId(installer(box, ["doctor"]).daten.punkte)["claude-eintrag"], undefined);
  }
});

test("Steuert der alte Harness noch mit, ist das ein Fehler mit dem Befehl zum Umstellen", (t) => {
  const { box } = ready(t);
  write(path.join(box.harness, ".rootwork-harness.json"), {});
  write(path.join(box.harness, "CLAUDE.md"), "Alte Regeln\n");
  write(path.join(box.harness, ".claude", "skills", "alt", "SKILL.md"), "x\n");
  write(path.join(box.harness, ".claude", "settings.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: "node \"$CLAUDE_PROJECT_DIR/.claude/dod-guard.js\"" }] }] } });
  const checked = installer(box, ["doctor"]);
  assert.equal(checked.ok, false);
  const found = byId(checked.daten.punkte)["alter-harness"];
  assert.equal(found.stufe, "fehler");
  assert.match(found.satz, /steuert hier noch mit: 1 Aufruf, 1 Anweisungsdatei, 1 Skill\./u);
  assert.match(found.tun, /umstellung einschalten$/u);
  assert.doesNotMatch(found.satz, /Kartensperre/u, "dieser alte Hook prüft keine Karten");
  write(path.join(box.harness, ".claude", "arbeitsweg-sperre.js"), "");
  write(path.join(box.harness, ".claude", "settings.json"), { hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "node \"$CLAUDE_PROJECT_DIR/.claude/arbeitsweg-sperre.js\"" }] }] } });
  assert.match(byId(installer(box, ["doctor"]).daten.punkte)["alter-harness"].satz, /Seine Arbeitsweg-Sperre läuft noch, darum ruht die Kartensperre in Sitzungen, die im Ordner des Harness beginnen\.$/u);
});

test("Der Sitzungsstart nennt Fehler einmal je Sitzung mit dem Weg zur Lösung; die lange Prüfung läuft im Hintergrund", async (t) => {
  const { box } = ready(t);
  assert.doesNotMatch(sessionText(box), /Selbstprüfung/u, "Ohne Fehler ist es still");
  fs.rmSync(path.join(box.harness, ".accounts", "person", "git", "gitconfig"));
  const told = sessionText(box);
  assert.match(told, /hat einen Fehler gefunden/u);
  assert.match(told, /Name und E-Mail des Kontos person .* Lösung: node .*rechner anschliessen/u);
  for (const source of ["resume", "compact"]) assert.doesNotMatch(sessionText(box, { source }), /Selbstprüfung/u, source);

  // Ist die letzte Prüfung zu alt, startet eine neue für sich; das Ergebnis liest die nächste Sitzung und das Fenster.
  write(checkFile(box.harness), { ...read(checkFile(box.harness)), zeit: "2020-01-01T00:00:00.000Z", punkte: [] });
  sessionText(box);
  await until(() => read(checkFile(box.harness)).zeit > "2021");
  assert.ok(byId(lastCheck(box.harness))["git-name-person"]);

  // Ein Punkt der langen Prüfung kann inzwischen behoben sein: Er nennt ihre Zeit, und es wird gleich neu nachgesehen, auch wenn sie noch frisch ist.
  write(path.join(box.harness, ".accounts", "person", "git", "gitconfig"), "[user]\n\tname = Erika Muster\n\temail = erika@example.invalid\n");
  const zeit = new Date(Date.now() - 3 * 60000).toISOString();
  write(checkFile(box.harness), { ...read(checkFile(box.harness)), zeit, punkte: [{ id: "projekt-datei-app", stufe: "fehler", satz: "Die Einstellungsdatei des Projekts app ist kaputt.", tun: "Repariere sie." }] });
  assert.match(sessionText(box), /Projekts app ist kaputt.*\nZum Teil von der letzten Prüfung \(\d\d\.\d\d\.\d\d, \d\d:\d\d\); was seitdem behoben ist, steht in der nächsten Sitzung nicht mehr da\./su);
  await until(() => !lastCheck(box.harness).some((entry) => entry.id === "projekt-datei-app"));
});

test("Eine Prüfung mit kaputten Einstellungen sagt genau das und rät nicht weiter; ein behobener Punkt verschwindet sofort", async (t) => {
  const { box } = ready(t);
  const settings = path.join(box.harness, ".rootwork-harness", "settings.json");
  const whole = fs.readFileSync(settings, "utf8");
  write(settings, "{ kaputt");
  const points = await selfCheck({ harness: box.harness, env: box.env });
  assert.deepEqual(points.map((entry) => entry.id), ["einstellungen"]);
  assert.equal(installer(box, ["doctor"]).ok, false);
  write(settings, whole);
  assert.equal(currentPoints(ctxOf(box)).some((entry) => entry.stufe === "fehler"), false, "Die schnellen Punkte sind immer frisch");
});
