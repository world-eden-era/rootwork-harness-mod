// Claude-Konten, die nach dem Einrichten dazukommen: Das Plugin kommt mit dem Anmelden oder beim nächsten Start. Alles im Wegwerf-Harness.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { command, pluginOf } from "./install-helpers.mjs";
import { read, write } from "./helpers.mjs";
import { angemeldet, kontoOrdner, quiet, traegt } from "./projects-helpers.mjs";
import { claudeKnows, claudeRefuses, eingerichtet, record, sessionStart, until } from "./update-helpers.mjs";

test("Ein später angemeldetes Claude-Konto bekommt das Plugin beim nächsten Start einer Sitzung", async (t) => {
  const box = eingerichtet(t);
  quiet(box);
  fs.mkdirSync(kontoOrdner(box, "ohne-anmeldung"), { recursive: true });
  angemeldet(box, "zweites");
  sessionStart(box);
  await until(box, () => traegt(box, "zweites") && record(box).claude.some((dir) => dir.includes("zweites")));
  assert.equal(traegt(box, "ohne-anmeldung"), false, "Erst wenn jemand angemeldet ist");
  const calls = claudeKnows(box, kontoOrdner(box, "zweites")).calls.length;
  sessionStart(box);
  await until(box, () => true);
  assert.equal(claudeKnows(box, kontoOrdner(box, "zweites")).calls.length, calls, "Beim nächsten Start ist nichts mehr zu tun");
});

test("Gleich nach dem Anmelden trägt der Harness das Plugin im neuen Claude-Konto ein", { skip: process.platform !== "win32" && "das Ersatzprogramm ist eine .cmd-Datei" }, (t) => {
  const box = eingerichtet(t);
  const [datei] = read(path.join(pluginOf(box.harness), "core", "accounts", "register.json")).clis.claude.beleg.dateien;
  // Ein claude, das nur anmeldet: Es legt den Nachweis in den Ordner, den ihm der Harness nennt.
  const programme = path.join(box.base, "programme");
  write(path.join(programme, "anmelden.mjs"), `import fs from "node:fs"; import path from "node:path"; fs.mkdirSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, ${JSON.stringify(datei)}), "{\\"ausgedacht\\":true}");`);
  write(path.join(programme, "claude.cmd"), `@"${process.execPath}" "%~dp0anmelden.mjs" %*\r\n`);
  const PATH = `${programme};${box.env.PATH ?? box.env.Path}`;
  const { Path: _alt, ...env } = box.env;
  command(box, ["konto", "anlegen", "Zweites Konto"]);
  const login = () => spawnSync(process.execPath, [path.join(pluginOf(box.harness), "core", "cli.mjs"), "konto", "run", "--konto", "zweites-konto", "--anmelden", "--", "claude", "auth", "login"], { cwd: box.harness, env: { ...env, PATH }, encoding: "utf8" });
  claudeRefuses(box, { install: "Plugin-Stand gesperrt" }, kontoOrdner(box, "zweites-konto"));
  const refused = login();
  assert.equal(refused.status, 0, "Die Anmeldung selbst hat geklappt");
  assert.match(refused.stdout, /zweites-konto.*ohne den Harness.*Plugin-Stand gesperrt/u);
  claudeRefuses(box, {}, kontoOrdner(box, "zweites-konto"));
  assert.equal(login().stdout.trim(), "");
  assert.equal(traegt(box, "zweites-konto"), true);
  assert.ok(record(box).claude.some((dir) => dir.includes("zweites-konto")));
});

test("Nimmt Claude das Plugin in einem neuen Konto nicht an, sagt es der nächste Start, bis es klappt", async (t) => {
  const box = eingerichtet(t);
  quiet(box);
  angemeldet(box, "zweites");
  claudeRefuses(box, { install: "Plugin-Stand gesperrt" }, kontoOrdner(box, "zweites"));
  sessionStart(box);
  await until(box, () => record(box).claudeFehler);
  const text = sessionStart(box);
  assert.match(text, /zweites/u);
  assert.match(text, /Plugin-Stand gesperrt/u);
  claudeRefuses(box, {}, kontoOrdner(box, "zweites"));
  await until(box, () => true);
  sessionStart(box);
  await until(box, () => traegt(box, "zweites") && !record(box).claudeFehler);
  assert.equal(sessionStart(box).includes("Plugin-Stand gesperrt"), false);
});
