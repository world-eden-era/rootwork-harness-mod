// Neben dem alten Harness einrichten, umstellen, zurückstellen und entfernen.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { command, installer, sandbox } from "./install-helpers.mjs";
import { makeRepo, read, repo, write } from "./helpers.mjs";

const call = (name) => ({ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/${name}.js"` });
const OLD_SETTINGS = `${JSON.stringify({
  env: { X: "1" },
  hooks: {
    SessionStart: [{ hooks: [call("session-roles"), call("eigener")] }],
    PreToolUse: [{ matcher: "Bash|PowerShell", hooks: [call("github-delete-guard")] }],
  },
  statusLine: call("statusline"),
}, null, 4)}\n`;
const OLD_PUSH = "#!/bin/sh\n# rootwork-freigabe pre-push\nexit 0\n";

function oldHarness(t) {
  const box = sandbox(t);
  makeRepo(box.harness);
  const at = (...parts) => path.join(box.harness, ...parts);
  write(at(".claude", "settings.json"), OLD_SETTINGS);
  for (const name of ["session-roles", "github-delete-guard", "statusline"]) write(at(".claude", `${name}.js`), "");
  write(at(".rootwork-harness", "state.json"), { alt: true });
  write(at(".rootwork-harness.local.json"), { karten: { ready: "agenten", titelMax: 60, spalten: { aktiv: "In Arbeit", fertig: "Done" } }, accounts: { uebersicht: "aus" } });
  write(at(".git", "hooks", "pre-push"), OLD_PUSH);
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  assert.equal(answer.daten.alterHarness, true);
  const text = (...parts) => fs.readFileSync(at(...parts), "utf8");
  return { box, at, text };
}

test("Einrichten neben dem alten Harness lässt dessen Dateien unberührt", (t) => {
  const { text } = oldHarness(t);
  assert.equal(text(".claude", "settings.json"), OLD_SETTINGS);
  assert.deepEqual(JSON.parse(text(".rootwork-harness", "state.json")), { alt: true });
  assert.equal(text(".git", "hooks", "pre-push"), OLD_PUSH);
});

test("Umstellen schaltet die alten Aufrufe ab, übernimmt die Einstellungen und lässt sich zurücknehmen", (t) => {
  const { box, at, text } = oldHarness(t);
  assert.equal(command(box, ["umstellung", "stand"]).daten.alterHarnessAktiv, true);
  const refused = command(box, ["umstellung", "einschalten"], { session: true });
  assert.equal(refused.code, "NUR_PERSON");
  // Der Befehl, den Fenster und Absage nennen, läuft so, wie er dasteht, im eigenen Terminal und aus einem anderen Ordner.
  const shown = command(box, ["umstellung", "stand"]).daten.befehl;
  assert.ok(refused.satz.endsWith(shown), refused.satz);
  const terminal = spawnSync(shown.replace("einschalten", "stand"), { shell: true, cwd: box.base, env: box.env, encoding: "utf8" });
  assert.match(terminal.stdout, /läuft noch der alte Harness/u, terminal.stderr);

  const on = command(box, ["umstellung", "einschalten"]);
  assert.equal(on.ok, true, on.satz);
  assert.equal(on.daten.aufrufe, 2);
  const claude = read(at(".claude", "settings.json"));
  assert.deepEqual(claude.hooks, { SessionStart: [{ hooks: [call("eigener")] }] });
  assert.equal(claude.statusLine, undefined);
  assert.deepEqual(claude.env, { X: "1" });
  const own = read(at(".rootwork-harness", "settings.json"));
  assert.equal(own.harness?.ready, undefined, "„ready“ kommt nicht mit");
  assert.deepEqual(own.board, { spalten: { Building: "In Arbeit" }, titelMax: 60 });
  assert.equal(own.zugaengeUebersicht, false);
  assert.match(text(".git", "hooks", "pre-push"), /# rootwork-harness pre-push/u);
  assert.equal(text(".git", "hooks", "pre-push.alter-harness"), OLD_PUSH);
  assert.equal(command(box, ["umstellung", "stand"]).daten.umgestellt, true);
  assert.equal(command(box, ["umstellung", "einschalten"]).daten.geaendert, false);

  assert.equal(command(box, ["umstellung", "zurueck"], { session: true }).code, "NUR_PERSON");
  assert.equal(command(box, ["umstellung", "zurueck"]).ok, true);
  assert.equal(text(".claude", "settings.json"), OLD_SETTINGS);
  assert.equal(text(".git", "hooks", "pre-push"), OLD_PUSH);
  assert.match(text(".git", "hooks", "post-checkout"), /# rootwork-harness/u);
  const back = read(at(".rootwork-harness", "settings.json"));
  assert.equal(back.zugaengeUebersicht, undefined);
});

test("„ready“ aus dem alten Harness gilt hier nicht: Der Satz sagt, was gilt, und der genannte Befehl stellt es um; ein früher übernommener Wert bleibt und wird erklärt", (t) => {
  const { box, at } = oldHarness(t);
  const on = command(box, ["umstellung", "einschalten"]);
  assert.match(on.text, /„ready“ des alten Harness \(agenten\) wird nicht übernommen\. Hier gilt: Nach Ready ziehst du die Karte selbst/u);
  const run = (words) => { const ran = spawnSync(words, { shell: true, cwd: box.base, env: box.env, encoding: "utf8" }); assert.equal(ran.status, 0, ran.stderr); };
  const ready = () => read(at(".rootwork-harness", "settings.json")).harness?.ready;
  const hint = () => installer(box, ["doctor"]).daten.punkte.find((entry) => entry.id === "ready-uebernommen");
  run(/stellst du es um mit: (.+)$/mu.exec(on.text)[1]);
  assert.equal(ready(), "herkunft");
  assert.equal(command(box, ["umstellung", "stand"]).text.includes("„ready“"), false, "Wer selbst gewählt hat, liest es nicht noch einmal");
  assert.equal(hint(), undefined, "Eigene Wahl braucht keinen Hinweis");

  // So hielt es die vorige Fassung fest, wenn sie den Wert übernommen hatte.
  const file = at(".rootwork-harness", "umstellung", "umstellung.json");
  write(file, { ...read(file), einstellungen: [{ feld: "ready", wert: "herkunft" }] });
  assert.equal(command(box, ["aktualisierung", "stand"]).ok, true);
  assert.equal(ready(), "herkunft", "angefasst wird er nicht");
  assert.equal(hint().stufe, "hinweis");
  assert.match(hint().satz, /darf Claude sie ohne dich nach Ready ziehen und beginnen.*kam ursprünglich aus dem alten Harness/u);
  run(hint().tun);
  assert.deepEqual([ready(), hint()], ["weg", undefined]);
});

test("Der Weg zur ersten Anmeldung nennt den Reiter, den das Fenster wirklich hat", (t) => {
  const { box } = oldHarness(t);
  const { tun } = installer(box, ["doctor"]).daten.punkte.find((entry) => entry.id === "anmeldung-fehlt");
  const words = fs.readFileSync(path.join(repo, "mod", "hooks", "woerter.ts"), "utf8");
  const tabs = [.../reiter: \{([^}]+)\}/u.exec(words)[1].matchAll(/'([^']+)'/gu)].map((match) => match[1]);
  assert.ok(tabs.includes(/im Fenster des Harness unter „([^“]+)“/u.exec(tun)[1]), tun);
});

test("Zurück behält, was seither geändert wurde; Entfernen stellt die alten Aufrufe wieder her", (t) => {
  const { box, at, text } = oldHarness(t);
  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  write(at(".claude", "settings.json"), { ...read(at(".claude", "settings.json")), model: "opus" });
  assert.equal(command(box, ["einstellung", "setzen", "--feld", "board.titelMax", "--wert", "90"]).ok, true);
  assert.equal(command(box, ["umstellung", "zurueck"]).ok, true);
  const merged = read(at(".claude", "settings.json"));
  assert.equal(merged.model, "opus");
  assert.deepEqual(merged.hooks.SessionStart[0].hooks, [call("eigener"), call("session-roles")]);
  assert.deepEqual(merged.hooks.PreToolUse, [{ matcher: "Bash|PowerShell", hooks: [call("github-delete-guard")] }]);
  assert.deepEqual(merged.statusLine, call("statusline"));
  assert.equal(read(at(".rootwork-harness", "settings.json")).board.titelMax, 90);

  assert.equal(command(box, ["umstellung", "einschalten"]).ok, true);
  const gone = installer(box, ["uninstall"]);
  assert.equal(gone.ok, true, gone.satz);
  assert.match(gone.satz, /alten Harness sind wieder eingesetzt/u);
  assert.match(text(".claude", "settings.json"), /github-delete-guard/u);
  assert.equal(text(".git", "hooks", "pre-push"), OLD_PUSH);
  assert.equal(fs.existsSync(at(".git", "hooks", "post-checkout")), false);
});
