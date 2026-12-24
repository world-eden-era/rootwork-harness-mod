// Die Programme, die super-board unter Windows braucht, und das Plugin beim Konto des Agenten. Installiert wird in den Tests nichts: winget ist ein Ersatz.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { marketName } from "../mod/core/lib/enable.mjs";
import { bashProgram } from "../mod/core/software/super-board.mjs";
import { read, source, write } from "./helpers.mjs";
import { sandbox } from "./install-helpers.mjs";
import { makeRunner, SET_UP, statuses, until, windows } from "./runner-helpers.mjs";

const TOOLS = ["runner", "werkzeuge"];
const skip = !windows && "braucht Windows";

test("Fehlende Programme werden angelegt: Python und jq über winget, pgrep aus dem Harness; danach ist nichts mehr zu tun", async (t) => {
  const r = makeRunner(t);
  const python = path.join(r.h.home, "AppData", "Local", "Programs", "Python", "Python312", "python.exe");
  const store = "C:\\Users\\x\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe";
  const pgrep = path.join(r.h.home, "bin", "pgrep");
  let jq = false;
  r.world.tools = { get python3() { return fs.existsSync(path.join(path.dirname(python), "python3.exe")); }, get jq() { return jq; }, get pgrep() { return fs.existsSync(pgrep); } };
  r.world.install = (program, args) => {
    if (program === "where") return { stdout: `${store}\r\n` };
    if (program === "winget" && args.includes("Python.Python.3.12")) write(python, "ein Programm");
    if (program === "winget" && args.includes("jqlang.jq")) jq = true;
    return {};
  };
  const first = await r.harness(TOOLS);
  assert.deepEqual([first.ok, first.daten.ergebnis, first.daten.angelegt], [true, "angelegt", ["python3", "jq", "pgrep"]]);
  assert.equal(r.world.calls.some(({ program }) => program === "python"), false, "der Verweis auf den Store ist kein Python und wird nicht gestartet");
  const winget = r.world.calls.filter(({ program }) => program === "winget");
  assert.deepEqual(winget.map(({ args }) => args[args.indexOf("--id") + 1]), ["Python.Python.3.12", "jqlang.jq"]);
  assert.ok(winget.every(({ args }) => args.includes("--silent") && args.includes("-e")));
  assert.equal(fs.readFileSync(pgrep, "utf8").includes("\r"), false);
  assert.deepEqual(r.world.notes, ["installiere Python …", "installiere jq …"]);

  const again = await r.harness(TOOLS);
  assert.deepEqual([again.daten.ergebnis, r.world.calls.filter(({ program }) => program === "winget").length], ["vorhanden", 2]);
});

test("Ein vorhandenes Python bekommt nur den zweiten Namen", async (t) => {
  const r = makeRunner(t);
  const python = write(path.join(r.h.base, "Python", "python.exe"), "ein Programm");
  const copy = path.join(path.dirname(python), "python3.exe");
  r.world.tools = { get python3() { return fs.existsSync(copy); }, jq: true, pgrep: true };
  r.world.install = (program) => (program === "where" ? { stdout: `${python}\r\n` } : {});
  assert.deepEqual((await r.harness(TOOLS)).daten.angelegt, ["python3"]);
  assert.equal(fs.readFileSync(copy, "utf8"), "ein Programm");
  assert.equal(r.world.calls.some(({ program }) => program === "winget"), false);
});

test("Geht das Installieren nicht, ist das ein Fehler mit Grund; was ging, bleibt", async (t) => {
  const r = makeRunner(t);
  const pgrep = path.join(r.h.home, "bin", "pgrep");
  r.world.tools = { python3: true, jq: false, get pgrep() { return fs.existsSync(pgrep); } };
  r.world.install = () => ({ code: 1, stdout: "Kein Paket gefunden.\n" });
  const failed = await r.ask(TOOLS);
  assert.deepEqual([failed.ok, failed.code, failed.daten], [false, "WERKZEUG_FEHLT", { angelegt: ["pgrep"], fehlt: ["jq"] }]);
  assert.match(failed.satz, /jq: Kein Paket gefunden/u);
  r.world.install = () => ({ code: 1, missing: true });
  assert.match((await r.ask(TOOLS)).satz, /winget/u);
});

test("Fehlen Programme, nennt „einrichten“ den Befehl dafür", { skip }, async (t) => {
  const r = makeRunner(t);
  r.world.tools.jq = false;
  const result = await r.harness(SET_UP);
  assert.equal(statuses(result).voraussetzungen, "offen");
  const point = result.daten.offen.find(({ id }) => id === "setup/werkzeuge");
  assert.deepEqual([point.wer, /jq/u.test(point.grund), /runner werkzeuge$/u.test(point.befehl)], ["Installer", true, true]);
});

test("Der Ersatz für pgrep findet in der Git-Bash einen laufenden Prozess und sonst nichts", { skip }, async (t) => {
  const file = path.join(source, "core", "runner", "files", "pgrep");
  const ask = (pattern) => spawnSync(bashProgram(process.env), ["-lc", `node '${file.replaceAll("\\", "/")}' -f '${pattern}'`], { encoding: "utf8" });
  const mark = `rh-probe-${process.pid}`;
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)", mark], { stdio: "ignore" });
  t.after(() => child.kill());
  await until(() => child.pid, "der Probeprozess");
  const found = ask(`[r]h-probe-${process.pid}`);
  assert.deepEqual([found.status, /^\d+\s*$/u.test(found.stdout)], [0, true], found.stderr);
  assert.equal(ask("[r]h-gibt-es-nicht").status, 1);
  assert.equal(ask("(").status, 2, "ein kaputtes Muster ist nicht dasselbe wie kein Treffer");
});

test("Das Plugin wird auch beim Claude-Konto des Agenten eingetragen, sonst liefen seine Arbeiter ohne die Sperren des Harness", { skip }, async (t) => {
  const claude = sandbox(t).env.ROOTWORK_CLAUDE;
  const r = makeRunner(t);
  const record = r.at(".rootwork-harness", "install.json");
  const market = marketName(r.h.harness);
  write(record, { version: "1", claude: ["C:\\anderswo\\.claude"] });
  write(r.at(".rootwork-harness", "plugin", ".claude-plugin", "marketplace.json"), { name: market });
  // Claude soll genau die Fassung führen, die im Harness liegt; dazu muss sie dort vollständig sein.
  write(r.at(".rootwork-harness", "plugin", "rootwork-harness", "hooks", "hooks.json"), {});
  const own = r.at(".accounts", "agent", "claude");

  const without = await r.ask(SET_UP, { extra: { ROOTWORK_CLAUDE: path.join(r.h.base, "gibt-es-nicht.exe") } });
  assert.deepEqual([without.ok, statuses(without).pruefung], [false, "fehler"]);
  assert.match(without.satz, /claude/u);

  const result = await r.harness(SET_UP, { extra: { ROOTWORK_CLAUDE: claude } });
  assert.equal(statuses(result).pruefung, "ok");
  assert.deepEqual(read(path.join(own, "fake-claude.json")).installed.map(({ projectPath }) => projectPath), [r.h.harness]);
  assert.deepEqual([read(record).version, read(record).claude], ["1", ["C:\\anderswo\\.claude", own]]);
  await r.harness(SET_UP, { extra: { ROOTWORK_CLAUDE: claude } });
  assert.equal(read(record).claude.length, 2);
});
