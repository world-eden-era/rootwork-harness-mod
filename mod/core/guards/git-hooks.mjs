#!/usr/bin/env node
// Zwei kleine Git-Hooks je eingetragenem Projekt: post-checkout schaltet das Plugin in einer neuen Arbeitskopie ein, pre-push ist die Freigabe-Sperre für
// Pushes, an denen die Sperre vor dem Befehl vorbeiging. Nach harness-core/freigabe/pre-push.mjs des alten Harness. Ein fremder Hook wird nie angefasst.
// Kein Top-Level-await: Git startet diese Datei, und sie wird auch importiert.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { enableFolder } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isInside, readText } from "../lib/files.mjs";
import { findHarness, harnessOfPlugin, projectOf } from "../lib/root.mjs";
import { effective, readSettings, withDefaults } from "../lib/settings.mjs";
import { branchesOf, permit, refusal } from "./approval.mjs";
import { CARD_BRANCH, gitOf, isOutward, normalizeRemote, releaseAction, stateOf } from "./release.mjs";
import { HOOK_NAMES, MARK } from "./settings.mjs";

export { HOOK_NAMES };
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

// Fehlt das Plugin inzwischen, darf der Hook niemanden aufhalten.
function hookText(name, script) {
  return `#!/bin/sh\n${MARK} ${name}\n[ -f ${quote(script)} ] || exit 0\nexec node ${quote(script)} ${name} "$@"\n`;
}

async function placesOf(ctx, repo) {
  const result = await run("git", ["-C", repo, "rev-parse", "--git-common-dir", "--git-path", "hooks", "--show-toplevel"], { env: ctx.env, timeoutMs: 15000 });
  if (result.code !== 0) return null;
  const [common, hooks, top] = result.stdout.trim().split(/\r?\n/u).map((line) => path.resolve(repo, line));
  // Hat der Ordner kein brauchbares eigenes Git, antwortet git für das Repo darüber: Das ist ein anderes, zum Beispiel der Harness selbst.
  return comparable(top) === comparable(repo) ? { common, hooks, top } : null;
}

/** Legt die zwei Hooks im Hook-Ordner des Repos an. Antwort: { installed, foreign, problem } mit den Namen und, wenn gar nichts ging, einem Satz. */
export async function installGitHooks(ctx, repo) {
  const places = await placesOf(ctx, repo);
  if (!places) return { installed: [], foreign: [], problem: `${repo} ist kein Git-Repo mit Arbeitsordner, darum gibt es dort keine Hooks.` };
  const { common, hooks, top } = places;
  // Ein Hook-Ordner außerhalb des Repos gilt für andere Repos mit; dort richtet der Harness nichts ein.
  if (!isInside(hooks, common) && !isInside(hooks, top)) return { installed: [], foreign: [], problem: `Die Git-Hooks von ${repo} liegen in ${hooks} außerhalb des Repos; dort richtet der Harness nichts ein.` };
  const script = path.join(ctx.pluginRoot, "core", "guards", "git-hooks.mjs").replaceAll("\\", "/");
  const installed = []; const foreign = [];
  fs.mkdirSync(hooks, { recursive: true });
  for (const name of HOOK_NAMES) {
    const file = path.join(hooks, name);
    const present = readText(file);
    if (present !== null && !present.includes(`${MARK} ${name}`)) { foreign.push(name); continue; }
    fs.writeFileSync(file, hookText(name, script));
    if (process.platform !== "win32") fs.chmodSync(file, 0o755);
    if (!isInside(hooks, common)) exclude(common, path.relative(top, file));
    installed.push(name);
  }
  return { installed, foreign, problem: null };
}

// Liegt der Hook-Ordner im Arbeitsordner, landet der Hook sonst auf GitHub.
function exclude(common, relative) {
  const file = path.join(common, "info", "exclude");
  const line = `/${relative.replaceAll("\\", "/")}`;
  const text = readText(file) ?? "";
  if (text.split(/\r?\n/u).includes(line)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`);
}

/** Entfernt nur die Hooks des Harness. Antwort: { removed } und, wenn git nicht sagen konnte, wo sie liegen, { problem }. */
export async function removeGitHooks(ctx, repo) {
  const places = await placesOf(ctx, repo);
  if (!places) return { removed: [], problem: `Git sagt nicht, wo die Hooks von ${repo} liegen.` };
  const removed = [];
  for (const name of HOOK_NAMES) {
    const file = path.join(places.hooks, name);
    if (!readText(file)?.includes(`${MARK} ${name}`)) continue;
    fs.rmSync(file, { force: true });
    removed.push(name);
  }
  return { removed };
}

async function postCheckout(harness, [previous]) {
  // Lauter Nullen heißen: Diese Arbeitskopie gab es eben noch nicht.
  if (!harness || !/^0+$/u.test(previous ?? "")) return 0;
  // Ein ausgetragenes Projekt bleibt draußen, auch wenn sein Hook noch liegt.
  const project = projectOf(harness, process.cwd());
  if (!project || readSettings(harness).projekte[project]) await enableFolder(harness, process.cwd());
  return 0;
}

async function prePush(harness, [remote, url], env, input) {
  // Aus dem eigenen Terminal der Person (ohne Claude) hält der Hook nie an.
  if (!env.CLAUDECODE && !env.CLAUDE_CODE_SESSION_ID) return 0;
  if (!harness) return 0;
  let settings;
  try { settings = readSettings(harness); } catch { settings = withDefaults({}); }
  const level = settings.sperren.freigabe;
  const address = url ?? remote ?? "?";
  const local = !isOutward(address) && (address.startsWith("file:") || fs.existsSync(address));
  if (level === "aus" || local) return 0;
  // Je Zeile: <lokaler Ref> <lokaler Stand> <ferner Ref> <ferner Stand>. Löschen (lauter Nullen) gehört dem Löschschutz.
  const branches = branchesOf(settings);
  const target = normalizeRemote(address);
  const sent = input().split("\n").map((line) => line.trim().split(/\s+/u)).filter(([, sha, ref]) => ref && !/^0+$/u.test(sha));
  const named = sent.map(([, sha, ref]) => ({ sha, tag: ref.startsWith("refs/tags/"), name: ref.replace(/^refs\/(?:heads|tags)\//u, "") }));
  const shas = named.filter((entry) => !entry.tag && branches.includes(entry.name)).map((entry) => entry.sha);
  const cards = named.filter((entry) => !entry.tag && CARD_BRANCH.test(entry.name)).map((entry) => entry.name).sort();
  const allowed = effective(settings, { projekt: projectOf(harness, process.cwd()), sitzung: env.CLAUDE_CODE_SESSION_ID }, "zweigeHochladen").wert === true;
  // Ein Push ist eine Handlung, auch wenn er mehrere geschützte Zweige trägt. Die Ziele heißen wie in release.mjs, damit ein Ja für beide Prüfungen reicht.
  const actions = [
    ...(shas.length ? [{ kind: "push", target: `push ${target}`, commit: stateOf(shas) }] : []),
    ...await Promise.all(named.filter((entry) => entry.tag).map(async ({ name, sha }) => releaseAction(target, name, process.cwd(), { commit: await gitOf(env).commit(process.cwd(), sha) ?? sha }))),
    ...(cards.length && !allowed ? [{ kind: "branch", target: `branch ${target} ${cards.join(" ")}` }] : []),
  ];
  if (!actions.length) return 0;
  if (level === "hinweis") { process.stderr.write("Dieser Push braucht das Ja der Person.\n"); return 0; }
  const result = await permit({ harness, env, settings }, actions, { session: env.CLAUDE_CODE_SESSION_ID, git: true });
  if (result.ok) return 0;
  process.stderr.write(`${refusal(result, settings)}\n`);
  return 1;
}

export async function main([name, ...args], { env = process.env, input = () => fs.readFileSync(0, "utf8") } = {}) {
  // Git setzt in Hooks eigene Variablen, die jeden weiteren Git-Aufruf umlenken würden.
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX"]) delete env[key];
  try {
    const harness = harnessOfPlugin() ?? findHarness({ env });
    if (name === "post-checkout") return await postCheckout(harness, args);
    if (name === "pre-push") return await prePush(harness, args, env, input);
    return 0;
  } catch (error) {
    // Ein Auschecken stört der Hook nie; ein Push aus einer Sitzung geht ohne Prüfung nicht durch.
    if (name !== "pre-push") return 0;
    process.stderr.write(`Angehalten: Die Freigabe-Prüfung vor dem Push ist abgebrochen (${error.message}); ein Mensch kann in seinem eigenen Terminal hochladen.\n`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}
