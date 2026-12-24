// Speicherprüfung und der Aufruf des Datenschutzes, der hier ersetzt ist.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { handle as memory } from "../mod/core/guards/memory.mjs";
import { write } from "./helpers.mjs";
import { setup } from "./guards-helpers.mjs";

const load = (s, ...file) => import(pathToFileURL(path.join(s.plugin, "core", ...file)).href);

test("Speicher: angehalten, wenn weniger als die Untergrenze frei bliebe", async (t) => {
  const s = setup(t);
  write(path.join(s.harness, ".claude", "launch.json"), { configurations: [{ name: "vorschau", runtimeExecutable: "npm", runtimeArgs: ["run", "dev"] }, { name: "seite", runtimeExecutable: "node", runtimeArgs: ["serve.mjs"] }] });
  const installedModels = async () => [{ name: "llama3:8b", bytes: 4.7 * 1024 ** 3 }, { name: "klein:latest", bytes: 500 * 1024 ** 2 }];
  const blocked = async (tool_name, tool_input, free) => Boolean((await memory({ tool_name, tool_input }, s.ctx, { freeGb: () => free, installedModels }))?.block);
  const bash = (command, free) => blocked("Bash", { command }, free);
  // Untergrenze 4 GB; ComfyUI braucht 9,8 GB.
  assert.equal(await bash("python main.py --dir ComfyUI", 13), true);
  assert.equal(await bash("python main.py --dir ComfyUI", 14), false);
  assert.equal(await bash("ollama run llama3:8b", 8), true);
  assert.equal(await bash("ollama run llama3:8b", 9), false);
  assert.equal(await bash("ollama run klein", 5), false);
  assert.equal(await bash("ollama run unbekannt", 5), false);
  for (const command of ["npm test", "npm run build", "cd app && npm run dev", "npx vite", "bash -c \"ffmpeg -i a b\"", "git status; vitest run"]) {
    assert.equal(await bash(command, 3), true, command);
    assert.equal(await bash(command, 5), false, command);
  }
  for (const command of ["git commit -m \"npm test\"", "grep vite package.json", "echo ffmpeg", "npm install vite", "winget install ffmpeg", "ls comfyui", "node x.mjs"]) assert.equal(await bash(command, 1), false, command);
  assert.equal(await blocked("mcp__ccd_session__start_session", { initiation: "user_asked" }, 4.5), true);
  assert.equal(await blocked("mcp__ccd_session__start_session", { initiation: "user_asked" }, 5.5), false);
  assert.equal(await blocked("mcp__ccd_session__start_session", { initiation: "own_initiative" }, 1), false);
  assert.equal(await blocked("mcp__ccd_session__start_session", { initiation: "user_asked", target: "cloud" }, 1), false);
  assert.equal(await blocked("mcp__Claude_Browser__preview_start", { name: "vorschau" }, 3), true);
  assert.equal(await blocked("mcp__Claude_Browser__preview_start", { name: "seite" }, 1), false);
  assert.equal(await blocked("mcp__Claude_Browser__preview_start", { url: "https://example.com" }, 1), false);
  const text = (await memory({ tool_name: "Bash", tool_input: { command: "python comfyui/main.py" } }, s.ctx, { freeGb: () => 12 })).block;
  assert.match(text, /^Angehalten: ComfyUI braucht etwa 9,8 GB Arbeitsspeicher, frei sind 12 GB und 4 GB sollen frei bleiben, es fehlen 1,8 GB; .*\.$/u);
  const empty = setup(t, { settings: { speicher: { befehle: [] } } });
  assert.equal(await memory({ tool_name: "Bash", tool_input: { command: "npm test" } }, empty.ctx, { freeGb: () => 1 }), null);
});

test("Datenschutz: reicht an core/privacy weiter; die Stufe entscheidet", async (t) => {
  for (const [level, expected] of [["sperre", { block: "Satz" }], ["hinweis", { hint: "Satz" }], ["aus", null]]) {
    const s = setup(t, { settings: { sperren: { datenschutz: level } } });
    write(path.join(s.plugin, "core", "privacy", "guard.mjs"), "export const handle = () => ({ block: \"Satz\" });\n");
    const { handle } = await load(s, "guards", "privacy.mjs");
    assert.deepEqual(await handle({ tool_name: "Read", tool_input: {} }, s.ctx), expected);
  }
});
