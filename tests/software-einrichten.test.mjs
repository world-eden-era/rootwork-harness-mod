// super-board in einem ausgedachten Projekt: einrichten, zweiter Lauf, nach dem Onboarding, entfernen. Die Dateien im Ersatz-Archiv sind die
// unveränderten aus super-board 3.3.0; get.sh ist ersetzt, GitHub auch. Nie das Netz, nie ein echtes Projekt.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { context } from "../mod/core/cli.mjs";
import { commands } from "../mod/core/software/commands.mjs";
import { git, makeHarness, makeRepo, read, repo, write } from "./helpers.mjs";

const FIXTURES = path.join(repo, "tests", "fixtures", "super-board-3.3.0");
const posix = (file) => process.platform === "win32" ? file.replace(/^([A-Za-z]):/u, (_, drive) => `/${drive.toLowerCase()}`).replaceAll("\\", "/") : file;

/** Ein .tar.gz mit einem Ordner und darin get.sh, wie GitHub es liefert. */
function tarball(script) {
  const header = Buffer.alloc(512);
  const put = (text, at) => header.write(text, at, "utf8");
  put("super-board-test/get.sh", 0); put("0000755\0", 100); put("0000000\0", 108); put("0000000\0", 116);
  put(`${Buffer.byteLength(script).toString(8).padStart(11, "0")}\0`, 124); put("00000000000\0", 136); put("        ", 148); put("0", 156); put("ustar\0", 257);
  put(`${header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, "0")}\0 `, 148);
  const body = Buffer.alloc(Math.ceil(Buffer.byteLength(script) / 512) * 512);
  body.write(script, 0, "utf8");
  return gzipSync(Buffer.concat([header, body, Buffer.alloc(1024)]));
}

/** Was get.sh und install.sh in ein Projekt schreiben, in klein. `after` hängt an, um einen Abbruch zu spielen. */
const getSh = (after = "") => `#!/usr/bin/env bash
set -euo pipefail
while [ $# -gt 0 ]; do case "$1" in --ref) shift 2 ;; --target) target="$2"; shift 2 ;; *) shift ;; esac; done
[ -n "\${SUPER_BOARD_TARBALL:-}" ] || exit 9
src="${posix(FIXTURES)}"
mkdir -p "$target/.claude/bin" "$target/.claude/workflows" "$target/.claude/hooks" "$target/.claude/skills/super-board"
cp "$src"/super-board-*.py "$src"/super-board-*.sh "$target/.claude/bin/"
cp "$src/super-board-wave.js" "$target/.claude/workflows/"
cp "$src/guard-worktree-path.py" "$target/.claude/hooks/"
printf '3.3.0\\n' > "$target/.claude/skills/super-board/VERSION"
printf '%s\\n' '{ "permissions": { "allow": ["Read"] }, "hooks": {} }' > "$target/.claude/settings.json"
${after}
`;

/** Ein Harness mit dem Projekt „demo“ und ein ctx wie beim Befehl, mit Ersatz für GitHub und das Laden. */
function setUp(t, { settings = {}, login = "person", script = getSh(), sha } = {}) {
  const h = makeHarness(t, { settings });
  const dir = makeRepo(path.join(h.harness, "user-projects", "demo"));
  write(path.join(dir, ".claude", "settings.json"), { permissions: { allow: ["Glob"] } });
  write(path.join(dir, "package.json"), { scripts: { test: "node --test", dev: "vite" } });
  write(path.join(dir, ".github", "workflows", "check.yml"), "name: check\non:\n  push:\n    branches: [main]\njobs: {}\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "Projekt");
  const data = tarball(script);
  const pin = { version: "3.3.0", commit: "test", url: "https://example.invalid/super-board.tar.gz", sha256: sha ?? createHash("sha256").update(data).digest("hex") };
  let loads = 0;
  // Die Befehle laufen hier im Testprozess, mit dem Quellordner des Plugins.
  const env = { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness };
  const ctx = () => Object.assign(context({ cwd: h.harness, env }), { gh: async () => `${login}\n`, superBoard: { pin, download: async () => { loads += 1; return data; } } });
  const run = (name, args = { projekt: "demo" }) => commands[name].run(ctx(), args);
  return { h, dir, run, loads: () => loads };
}

/** Alle Dateien des Projekts außer .git, mit Inhalt. */
function files(dir, rel = "") {
  return Object.fromEntries(fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).filter((entry) => entry.name !== ".git")
    .flatMap((entry) => entry.isDirectory() ? Object.entries(files(dir, `${rel}${entry.name}/`)) : [[`${rel}${entry.name}`, fs.readFileSync(path.join(dir, rel, entry.name), "utf8")]]));
}
const text = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");

test("Einrichten setzt Korrekturen, Modelle, Lesebefehl und ponytail; ein zweiter Lauf ändert nichts", async (t) => {
  const { dir, run, loads } = setUp(t, { settings: { board: { agentenkonto: "my-agent" }, harness: { agenten: { bauer: { modell: "claude-opus" } } } } });

  const first = await run("einrichten");
  assert.match(first.satz, /^super-board 3\.3\.0 ist im Projekt demo eingerichtet\./u);
  assert.doesNotMatch(first.satz, /Nicht korrigiert/u);
  assert.match(first.satz, /kennt noch kein Board/u);
  assert.match(first.satz, /Zusatz-Skills .* fehlen noch/u);
  assert.match(first.satz, /ab sechs Karten im Backlog/u);
  assert.match(first.satz, /Prüfläufe auf GitHub \(check\.yml\)/u);
  assert.match(first.satz, /Prüfbefehle des Projekts: npm run test\./u);
  assert.doesNotMatch(first.satz, /nur ein Rechner/u);

  const wave = text(dir, ".claude/workflows/super-board-wave.js");
  assert.match(wave, /medium: \{ low: 'opus', medium: 'opus', high: 'opus' \},/u);
  assert.match(wave, /runLane\('qa', card, 'haiku', history\)/u);
  assert.match(wave, /runLane\('review', card, 'haiku', history\)/u);
  assert.match(wave, /gh pr ready <PR>/u);
  assert.doesNotMatch(wave, /Rootwork card bundle|package 59/u);
  assert.match(text(dir, ".claude/bin/super-board-card.sh"), /assignees\(first:10\)/u);
  assert.match(text(dir, ".claude/bin/super-board-run.sh"), /claim lost on/u);
  assert.match(text(dir, ".claude/bin/super-board-preflight.sh"), /--slurpfile targets_f/u);
  assert.match(text(dir, ".claude/bin/super-board-approval.py"), /def is_agent_account/u);
  assert.match(text(dir, ".claude/hooks/guard-worktree-path.py"), /os\.path\.normpath\(top\)/u);
  assert.ok(fs.existsSync(path.join(dir, ".claude/bin/rootwork-shortcuts.mjs")));
  const settings = read(path.join(dir, ".claude", "settings.json"));
  assert.equal(settings.enabledPlugins["ponytail@ponytail"], true);
  assert.equal(settings.env.PONYTAIL_DEFAULT_MODE, "full");
  assert.deepEqual(read(path.join(dir, ".claude/super-board/agentenkonten.json")).konten, ["my-agent"]);

  const before = files(dir);
  const second = await run("einrichten");
  assert.match(second.satz, /es hat sich nichts geändert/u);
  assert.deepEqual(files(dir), before);
  assert.equal(loads(), 1);

  const status = await run("stand");
  assert.doesNotMatch(status.satz, /Nicht gesetzt/u);
});

test("Nach dem Onboarding bekommt dieser Rechner sein Agentenkonto, und entfernen stellt alles wieder her", async (t) => {
  const { dir, run } = setUp(t, { settings: { board: { agentenkonto: "my-agent" } } });
  const original = files(dir);
  await run("einrichten");
  // Was /super-board onboard anlegt.
  const config = write(path.join(dir, ".claude/super-board/configs/demo.json"), { notifications: { channel: "session", bot_identity: "other-agent" } });
  write(path.join(dir, ".claude/super-board/active"), "demo");
  const onboarded = fs.readFileSync(config, "utf8");

  const again = await run("einrichten");
  assert.match(again.satz, /nachgezogen/u);
  assert.equal(text(dir, ".claude/super-board/active"), "rootwork-lokal");
  assert.equal(read(path.join(dir, ".claude/super-board/configs/rootwork-lokal.json")).notifications.bot_identity, "my-agent");
  assert.equal(read(config).notifications.bot_identity, "other-agent");
  assert.deepEqual(read(config).collect.sources, ["ponytail-debt"]);
  assert.doesNotMatch(git(dir, "status", "--porcelain", "--untracked-files=all"), /rootwork-lokal|super-board\/active|agentenkonten/u);

  await run("entfernen");
  assert.deepEqual(files(dir), { ...original, ".claude/super-board/configs/demo.json": onboarded, ".claude/super-board/active": "demo" });
  assert.doesNotMatch(fs.readFileSync(path.join(dir, ".git/info/exclude"), "utf8"), /rootwork-lokal|agentenkonten/u);
  assert.match((await run("entfernen")).satz, /nichts angelegt/u);
});

test("Eine seit dem Einrichten geänderte Datei bleibt beim Entfernen stehen", async (t) => {
  const { dir, run } = setUp(t);
  const first = await run("einrichten");
  assert.match(first.satz, /nur ein Rechner je Board/u);
  write(path.join(dir, ".claude/bin/rootwork-shortcuts.mjs"), "// angepasst\n");
  const removed = await run("entfernen");
  assert.deepEqual(removed.daten.behalten, [".claude/bin/rootwork-shortcuts.mjs"]);
  assert.ok(!fs.existsSync(path.join(dir, ".claude/workflows")));
  assert.deepEqual(read(path.join(dir, ".claude/settings.json")), { permissions: { allow: ["Glob"] } });
});

test("Ist das Agentenkonto das eigene Konto, wird nichts eingerichtet", async (t) => {
  const { dir, run, loads } = setUp(t, { settings: { board: { agentenkonto: "Person" } } });
  const before = files(dir);
  await assert.rejects(run("einrichten"), { code: "AGENTENKONTO_GLEICH" });
  assert.deepEqual(files(dir), before);
  assert.equal(loads(), 0);
});

test("Eine vorhandene Einrichtung wird nicht überschrieben, ein eigener Skill gleichen Namens auch nicht", async (t) => {
  const { dir, run, loads } = setUp(t);
  write(path.join(dir, ".claude/skills/visual/SKILL.md"), "eigener\n");
  await assert.rejects(run("einrichten"), { code: "SKILL_VORHANDEN" });
  fs.rmSync(path.join(dir, ".claude/skills"), { recursive: true });

  write(path.join(dir, ".claude/skills/super-board/VERSION"), "3.1.2\n");
  fs.copyFileSync(path.join(FIXTURES, "super-board-wave.js"), write(path.join(dir, ".claude/workflows/super-board-wave.js"), ""));
  const before = files(dir);
  const result = await run("einrichten");
  assert.match(result.satz, /schon eingerichtet \(Fassung 3\.1\.2\)/u);
  assert.deepEqual(files(dir), before);
  assert.equal(loads(), 0);
  assert.match((await run("stand")).satz, /Nicht gesetzt sind:/u);
});

test("Bricht get.sh ab oder stimmt die Prüfsumme nicht, bleibt das Projekt, wie es war", async (t) => {
  const broken = setUp(t, { script: getSh("exit 3") });
  const before = files(broken.dir);
  await assert.rejects(broken.run("einrichten"), { code: "GET_SH" });
  assert.deepEqual(files(broken.dir), before);
  assert.ok(!fs.existsSync(path.join(broken.dir, ".claude/bin")));

  const wrong = setUp(t, { sha: "0".repeat(64) });
  await assert.rejects(wrong.run("einrichten"), { code: "PRUEFSUMME" });
  assert.ok(!fs.existsSync(path.join(wrong.dir, ".claude/bin")));
});

test("Ein lokales Modell ersetzt super-board durch Claude und sagt es; der Harness-Ordner wird nie eingerichtet", async (t) => {
  const { dir, run } = setUp(t, { settings: { projekte: { demo: { agenten: { bauer: { modell: "ollama:qwen:4b" } } } } } });
  const result = await run("einrichten");
  assert.match(result.satz, /kein lokales Modell benutzen; statt ollama:qwen:4b/u);
  assert.match(text(dir, ".claude/workflows/super-board-wave.js"), /low: \{ low: 'sonnet'/u);
  await assert.rejects(run("einrichten", {}), { code: "PROJEKT_FEHLT" });
});
