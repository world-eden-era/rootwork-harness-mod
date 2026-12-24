// Zugangsdaten. Die Lesefälle stammen aus test/zugangsdaten-guard.test.js des alten Harness; die Muster für Schlüssel prüft core/privacy (hier ersetzt).
import assert from "node:assert/strict";
import test from "node:test";
import { handle } from "../mod/core/guards/credentials.mjs";
import { setup } from "./guards-helpers.mjs";

const READS = [
  ["Read", { file_path: "C:/p/.env" }, true], ["Read", { file_path: "C:/p/notes.env.txt" }, false],
  ["Bash", { command: "cat .env.local" }, true], ["Bash", { command: "cat .env.production" }, true], ["Bash", { command: "cat .env.prod" }, true],
  ["Bash", { command: "cat .env.staging" }, true], ["Bash", { command: "cat .env.development" }, true], ["Bash", { command: "cat .env.dev" }, true], ["Bash", { command: "cat .env.test" }, true],
  ["Bash", { command: "cat .env.example" }, false], ["Read", { file_path: "C:/p/.env.example" }, false],
  ["Bash", { command: "cat ~/.ssh/id_rsa" }, true], ["Bash", { command: "cat ~/.ssh/id_ed25519" }, true], ["Bash", { command: "cat ~/.ssh/id_ecdsa" }, true],
  ["Bash", { command: "cat ~/.ssh/id_rsa.pub" }, false], ["Read", { file_path: "C:/Users/a/.npmrc" }, true], ["Read", { file_path: "C:/Users/a/npmrc" }, false],
  ["Read", { file_path: "C:/Users/a/.aws/credentials" }, true], ["Read", { file_path: "C:/Users/a/credentials.json" }, true], ["Read", { file_path: "C:/p/credentials.md" }, false],
  ["Read", { file_path: "C:/p/service-account-prod.json" }, true], ["Read", { file_path: "C:/p/service-accounts.txt" }, false],
  ["Read", { file_path: "C:/p/server.pem" }, true], ["Read", { file_path: "C:/p/server.pemx" }, false],
  ["Grep", { pattern: "KEY", path: "C:/p/.env" }, true], ["Grep", { pattern: "KEY", glob: "**/.env*" }, true], ["Grep", { pattern: "KEY", path: "C:/p/src" }, false],
  ["PowerShell", { command: "Get-Content .env" }, true], ["PowerShell", { command: "Get-Content README.md" }, false], ["Monitor", { command: "tail -f .env" }, true],
  ["Read", { file_path: "C:/h/.accounts/person/gh/hosts.yml" }, true], ["Read", { file_path: "C:/h/.accounts/accounts.json" }, false], ["Grep", { pattern: "x", path: "C:/h/.accounts" }, true],
  ["Bash", { command: "grep -r token .accounts/" }, true], ["Bash", { command: "git commit -m \"mehr zu .accounts und type\"" }, false],
  ["Bash", { command: "bash scripts/super-board-env-check.sh ANTHROPIC_API_KEY" }, false], ["Bash", { command: "super-board-env-check.sh KEY" }, false],
  // Das bloße Wort sperrt nichts: Suchwort, Text, Nachricht, Ordnername.
  ["Bash", { command: "grep -rn credentials src" }, false], ["Bash", { command: "grep -n \"altes|credentials/iu\" bericht.md" }, false], ["Bash", { command: "git commit -m \"liest .env und credentials nicht\"" }, false],
  ["Bash", { command: "echo .env steht in .gitignore" }, false], ["Bash", { command: "gh issue create --title \"Umgang mit .env\" --body x" }, false], ["Bash", { command: "ls src/credentials/index.ts" }, false],
  ["Bash", { command: "node -e \"/a|credentials/iu.test(x)\"" }, false],
  // Ein Ausdruck in Programmtext ist keine Datei.
  ["Bash", { command: "node -e \"x(process.env.TEST, import.meta.env.DEV, own?.env, own.env)\"" }, false],
  // Alles, was die Datei wirklich öffnen kann, weiter schon.
  ["Bash", { command: "cat web.env.production" }, true], ["Bash", { command: "cat process/.env" }, true],
  ["Bash", { command: "cat ~/.aws/credentials" }, true], ["Bash", { command: "node -e \"require('fs').readFileSync('.env')\"" }, true], ["Bash", { command: "F=.env; cat $F" }, true], ["Bash", { command: "cat < .env" }, true],
  ["Bash", { command: "grep KEY .env" }, true], ["Bash", { command: "cp .env sicherung" }, true], ["Bash", { command: "git add .env" }, true], ["Bash", { command: "bash -c \"cat .env\"" }, true],
  ["Bash", { command: "source .env" }, true], ["Bash", { command: "docker run --env-file=.env x" }, true], ["PowerShell", { command: "$t = Get-Content .env" }, true], ["Bash", { command: "echo x >> .env" }, true],
  ["Bash", { command: "super-board-env-check.sh KEY; cat .env" }, true], ["Bash", { command: "super-board-env-check.sh KEY | cat .env" }, true],
];
const noKeys = () => [];

test("Zugangsdateien lesen wird angehalten", async (t) => {
  const s = setup(t);
  for (const [tool_name, tool_input, blocked] of READS) {
    const answer = await handle({ tool_name, tool_input }, s.ctx, { platform: "linux", keyHits: noKeys });
    assert.equal(Boolean(answer?.block), blocked, `${tool_name} ${JSON.stringify(tool_input)}`);
    if (blocked) assert.match(answer.block, /^Angehalten: .*\.$/u);
  }
  assert.ok((await handle({ tool_name: "Read", tool_input: { file_path: "C:/p/.ENV" } }, s.ctx, { platform: "win32" })).block);
  assert.equal(await handle({ tool_name: "Read", tool_input: { file_path: "C:/p/.ENV" } }, s.ctx, { platform: "linux" }), null);
});

test("ein Schlüssel wird vor dem Schreiben angehalten, der Wert nie genannt", async (t) => {
  const s = setup(t);
  const marker = "GEHEIMER-WERT";
  const keyHits = (text) => text.split("\n").flatMap((line, index) => (line.includes(marker) ? [index + 1] : []));
  const calls = [
    ["Write", { file_path: "a.js", content: `ok\nx = "${marker}"` }, 2], ["Edit", { file_path: "a.js", new_string: marker }, 1],
    ["MultiEdit", { file_path: "a.js", edits: [{ new_string: "b" }, { new_string: marker }] }, 3], ["NotebookEdit", { notebook_path: "a.ipynb", new_source: marker }, 1],
    ["Bash", { command: `echo ${marker} >> a.js` }, 1], ["PowerShell", { command: `Add-Content a.js '${marker}'` }, 1],
  ];
  for (const [tool_name, tool_input, line] of calls) {
    const answer = await handle({ tool_name, tool_input }, s.ctx, { keyHits });
    assert.match(answer.block, new RegExp(`Zeile ${line}`, "u"), tool_name);
    assert.ok(!answer.block.includes(marker), tool_name);
  }
  assert.equal(await handle({ tool_name: "Write", tool_input: { content: "x = process.env.KEY" } }, s.ctx, { keyHits }), null);
});

test("zugangsdaten.dateien wirkt: eigene Namen kommen dazu, die Grundliste bleibt", async (t) => {
  const s = setup(t, { settings: { zugangsdaten: { dateien: ["geheim.txt", "*.kdbx", "config/zugang.json", "liste (alt).txt", "*", "  "] } } });
  const blocked = async (tool_name, tool_input) => Boolean((await handle({ tool_name, tool_input }, s.ctx, { platform: "linux", keyHits: noKeys }))?.block);
  for (const file_path of ["C:/p/geheim.txt", "C:/p/tresor.kdbx", "C:/p/config/zugang.json", "C:\\p\\config\\zugang.json", "C:/p/liste (alt).txt", "C:/p/.env"]) assert.equal(await blocked("Read", { file_path }), true, file_path);
  for (const file_path of ["C:/p/nichtgeheim.txt", "C:/p/geheim.txt.md", "C:/p/kdbx.md", "C:/p/zugang.json", "C:/p/src/index.js"]) assert.equal(await blocked("Read", { file_path }), false, file_path);
  assert.equal(await blocked("Bash", { command: "cat geheim.txt" }), true);
  assert.equal(await blocked("Bash", { command: "ls src" }), false);
});

test("die Stufe entscheidet", async (t) => {
  const hint = setup(t, { settings: { sperren: { zugangsdaten: "hinweis" } } });
  assert.ok((await handle({ tool_name: "Read", tool_input: { file_path: ".env" } }, hint.ctx)).hint);
  const off = setup(t, { settings: { sperren: { zugangsdaten: "aus" } } });
  assert.equal(await handle({ tool_name: "Read", tool_input: { file_path: ".env" } }, off.ctx), null);
});
