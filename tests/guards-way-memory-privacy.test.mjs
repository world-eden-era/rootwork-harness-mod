// Arbeitsweg-Sperre, Speicherprüfung und der Aufruf des Datenschutzes. Sitzungen und Datenschutz (andere Teile) sind hier ersetzt.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { handle as memory } from "../mod/core/guards/memory.mjs";
import { git, makeRepo, write } from "./helpers.mjs";
import { setup } from "./guards-helpers.mjs";

const load = (s, ...file) => import(pathToFileURL(path.join(s.plugin, "core", ...file)).href);
const CARD = { nummer: 7, problem: "p", intent: "i", goal: "g", scope: "s", plan: [{ text: "a", stand: "erledigt" }, { text: "b", stand: "offen" }] };

async function way(t, settings) {
  const s = setup(t, { settings });
  const file = path.join(s.base, "karte.json");
  write(path.join(s.plugin, "core", "sessions", "index.mjs"), `import fs from "node:fs";\nexport const current = () => { try { return JSON.parse(fs.readFileSync(${JSON.stringify(file)}, "utf8")); } catch { return null; } };\n`);
  const { handle } = await load(s, "guards", "way.mjs");
  return { ...s, handle, card: (card) => (card ? write(file, card) : fs.rmSync(file, { force: true })), edit: (name) => ({ tool_name: "Edit", tool_input: { file_path: name } }) };
}

test("beim Arbeiten: einmal je Sitzung ein Hinweis, nie angehalten", async (t) => {
  const s = await way(t, { sperren: { arbeitsweg: "sperre" } });
  assert.equal(await s.handle(s.edit(path.join(s.base, "außerhalb.txt")), s.ctx), null);
  assert.match((await s.handle(s.edit("a.txt"), s.ctx)).hint, /ohne an einer Karte/u);
  assert.equal(await s.handle(s.edit("b.txt"), s.ctx), null);
  s.card({ nummer: 7, plan: [], problem: "", intent: null, goal: "g", scope: "" });
  const second = await s.handle(s.edit("a.txt"), { ...s.ctx, session: "s-2" });
  assert.equal(second.block, undefined);
  assert.match(second.hint, /der Plan, Problem, Intent und Scope/u);
  s.card({ nummer: 7, plan: CARD.plan });
  assert.equal(await s.handle(s.edit("a.txt"), { ...s.ctx, session: "s-4" }), null);
  s.card(CARD);
  assert.equal(await s.handle(s.edit("a.txt"), { ...s.ctx, session: "s-3" }), null);
});

test("Abschließen und Ausliefern: auf Stufe Sperre angehalten, solange etwas offen ist", async (t) => {
  const s = await way(t, { sperren: { arbeitsweg: "sperre" } });
  const repo = makeRepo(path.join(s.harness, "user-projects", "projekt"));
  git(repo, "remote", "add", "origin", "https://github.com/a/b.git");
  const ctx = { ...s.ctx, cwd: repo };
  const closing = ["git push origin main", "gh release create v1", "gh pr merge 3", "gh issue close 7", "git merge zweig", "npm publish", "vercel --prod",
    "node \"C:/h/core/cli.mjs\" karte abschliessen", "node core/cli.mjs karte spalte --nummer 7 Done"];
  const free = ["git push origin zweig", "git commit -m x", "gh pr create", "node core/cli.mjs karte haken 2", "npm test", "git merge --abort"];
  for (const command of closing) assert.match((await s.handle(s.call(command), ctx))?.block ?? "", /keiner/u, command);
  s.card(CARD);
  for (const command of closing) assert.match((await s.handle(s.call(command), ctx))?.block ?? "", /An der Karte 7 ist noch ein Planpunkt offen/u, command);
  for (const command of free) assert.equal(await s.handle(s.call(command), ctx), null, command);
  s.card({ ...CARD, plan: [] });
  assert.match((await s.handle(s.call("gh pr merge 3"), ctx)).block, /keinen Plan/u);
  s.card({ ...CARD, plan: [{ text: "a", stand: "erledigt" }] });
  for (const command of closing) assert.equal(await s.handle(s.call(command), ctx), null, command);
});

test("Arbeitsweg auf hinweis sagt es nur, aus schweigt", async (t) => {
  const hint = await way(t, { sperren: { arbeitsweg: "hinweis" } });
  const answer = await hint.handle(hint.call("gh pr merge 3"), hint.ctx);
  assert.deepEqual([answer.block, /^Hinweis: /u.test(answer.hint)], [undefined, true]);
  const off = await way(t, { sperren: { arbeitsweg: "aus" } });
  assert.equal(await off.handle(off.call("gh pr merge 3"), off.ctx), null);
});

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
