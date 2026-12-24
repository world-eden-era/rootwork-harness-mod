// In einer Sitzung des Harness öffnet Git nie ein Anmeldefenster, auch vor der ersten Anmeldung. Gemessen an einem Server auf 127.0.0.1, der jede Anmeldung ablehnt, mit
// nachgebauten Helfern: Kein echter Helfer von Windows wird gefragt, und kein Fenster geht auf.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { cliAsync, fakeGithub, logins } from "./accounts-helpers.mjs";
import { git, makeRepo, read, write } from "./helpers.mjs";
import { command, installer, pluginOf, sandbox } from "./install-helpers.mjs";
import { enabled, projekt } from "./projects-helpers.mjs";

const lokal = (dir) => path.join(dir, ".claude", "settings.local.json");
const slashes = (file) => file.replaceAll("\\", "/");
const script = (file, text) => { write(file, `#!/bin/sh\n${text}\n`); fs.chmodSync(file, 0o755); return slashes(file); };

/** Ein eingerichteter Harness ohne jede Anmeldung, mit einem Projekt und seiner Arbeitskopie. */
function frisch(t, { vorher = () => {} } = {}) {
  const box = sandbox(t);
  const project = makeRepo(projekt(box, "app"));
  const copy = path.join(box.base, "app-kopie");
  git(project, "worktree", "add", "-q", "--detach", copy);
  vorher(box, project);
  const answer = installer(box, ["install"]);
  assert.equal(answer.ok, true, answer.satz);
  return { box, project, copy };
}

/** Holt mit Git von einem Server, der eine Anmeldung verlangt, und sagt, wen Git gefragt hat. `block`: was Claude einer Sitzung aus der Einstellungsdatei mitgibt. */
async function gefragt(t, box, dir, block) {
  const marks = path.join(box.base, "gefragt.txt");
  fs.rmSync(marks, { force: true });
  const server = http.createServer((request, response) => { response.writeHead(401, { "WWW-Authenticate": "Basic realm=\"x\"" }); response.end(); });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const helper = script(path.join(box.base, "helfer.sh"), `[ "$1" = get ] && echo "Helfer $GCM_INTERACTIVE" >> '${slashes(marks)}'`);
  const window = script(path.join(box.base, "fenster.sh"), `echo "Fenster" >> '${slashes(marks)}'\necho falsch`);
  const env = { ...box.env, DISPLAY: "x", SSH_ASKPASS: window, ...block };
  const ran = spawn("git", ["-c", `credential.helper=!sh '${helper}'`, "ls-remote", `http://127.0.0.1:${server.address().port}/x.git`], { cwd: dir, env, stdio: "ignore", windowsHide: true });
  const code = await new Promise((done) => { ran.on("close", done); });
  assert.notEqual(code, 0);
  return fs.existsSync(marks) ? [...new Set(fs.readFileSync(marks, "utf8").trim().split("\n"))] : [];
}

test("Vor der ersten Anmeldung fragt Git in keiner Sitzung über ein Fenster nach: nicht im Harness, nicht im Projekt, nicht in der Arbeitskopie", async (t) => {
  const { box, project, copy } = frisch(t);
  assert.deepEqual(await gefragt(t, box, project, {}), ["Helfer ", "Fenster"], "Ohne die Angaben ginge es auf: Die Probe misst also wirklich");
  for (const dir of [box.harness, project, copy]) assert.deepEqual(await gefragt(t, box, dir, read(lokal(dir)).env), ["Helfer never"], dir);
  assert.equal(git(project, "status", "--short"), "");
});

test("Mit denselben Angaben gelingt „konto login“, und eine angeschlossene Anmeldung antwortet Git weiter", async (t) => {
  const { box } = frisch(t);
  const h = { ...box, plugin: pluginOf(box.harness), env: { ...box.env, ...read(lokal(box.harness)).env } };
  const github = await fakeGithub(t, { interval: 1 });
  const urls = ["--github-url", github, "--api-url", github];
  assert.equal((await cliAsync(h, ["konto", "login", "github", "--konto", "person", ...urls])).ok, true);
  assert.equal((await cliAsync(h, ["konto", "warten", "github", "--konto", "person"])).daten.stand, "fertig");

  logins(box.harness, "person", { gh: "probe-konto" });
  const answer = installer(box, ["install", "--git-name", "Erika Muster", "--git-email", "erika@example.invalid"]);
  assert.equal(answer.ok, true, answer.satz);
  const block = read(lokal(box.harness)).env;
  assert.ok(block.GIT_CONFIG_GLOBAL && block.GH_CONFIG_DIR && block.GCM_INTERACTIVE === "never", JSON.stringify(block));
  script(path.join(box.base, "bin", "gh"), "[ \"$1 $2 $3\" = \"auth git-credential get\" ] && printf 'username=probe-konto\\npassword=ausgedacht\\n'");
  const name = Object.keys(box.env).find((key) => key.toUpperCase() === "PATH");
  const env = { ...box.env, ...block, [name]: `${path.join(box.base, "bin")}${path.delimiter}${box.env[name]}` };
  const ran = spawnSync("git", ["credential", "fill"], { cwd: box.harness, env, input: "protocol=https\nhost=github.com\n\n", encoding: "utf8" });
  assert.match(ran.stdout, /username=probe-konto/u, ran.stderr);
});

test("Was der Mensch selbst eingetragen hat, gilt; ältere Einrichtungen bekommen die Angaben beim Nachziehen, und Austragen nimmt sie wieder mit", (t) => {
  const { box, project, copy } = frisch(t, { vorher: (_box, dir) => write(lokal(dir), { env: { GCM_INTERACTIVE: "auto", EIGEN: "1" } }) });
  assert.deepEqual(read(lokal(project)).env, { GCM_INTERACTIVE: "auto", GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "", EIGEN: "1" });

  const { env: _env, ...before } = read(lokal(copy));
  write(lokal(copy), before);
  const found = () => installer(box, ["doctor"]).daten.punkte.find((entry) => ["anmeldefenster", "eingeschaltet"].includes(entry.id));
  assert.deepEqual([found().id, found().stufe], ["anmeldefenster", "hinweis"]);
  assert.ok(found().satz.includes(copy), found().satz);
  assert.equal(spawnSync(found().tun, { shell: true, cwd: box.base, env: box.env }).status, 0);
  assert.equal(found(), undefined);
  assert.equal(read(lokal(copy)).env.GCM_INTERACTIVE, "never");

  assert.equal(command(box, ["projekt", "austragen", "--projekt", "app"]).ok, true);
  assert.deepEqual(read(lokal(project)), { env: { GCM_INTERACTIVE: "auto", EIGEN: "1" } });
  assert.equal(enabled(copy) || fs.existsSync(lokal(copy)), false);
  assert.equal(installer(box, ["uninstall"]).ok, true);
  assert.equal(fs.existsSync(lokal(box.harness)), false);
});
