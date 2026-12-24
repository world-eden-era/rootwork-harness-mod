// Die Git-Repos eines Harness und die beiden Git-Hooks, die core/guards/git-hooks.mjs darin einrichtet. Einrichten, Entfernen und Umstellen benutzen dasselbe.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkFolders } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isFile, isInside, readText } from "../lib/files.mjs";
import { projectDir, projectsDir, repoRoot } from "../lib/root.mjs";

/** Ob hier ein Repo liegt oder eine Arbeitskopie, deren Repo es noch gibt. */
export function hasGit(dir) {
  const git = path.join(dir, ".git");
  if (!isFile(git)) return isDirectory(git);
  const pointer = /^gitdir:\s*(.+)$/mu.exec(readText(git) ?? "")?.[1]?.trim();
  return Boolean(pointer) && isDirectory(path.resolve(dir, pointer));
}

/** Die Namen der Git-Repos unter user-projects, eingetragen oder nicht. Eine Arbeitskopie eines anderen Repos ist kein eigenes Projekt. */
export const repoFolders = (harness) => (isDirectory(projectsDir(harness)) ? fs.readdirSync(projectsDir(harness), { withFileTypes: true }) : [])
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
  .map((entry) => path.join(projectsDir(harness), entry.name))
  .filter((dir) => hasGit(dir) && comparable(repoRoot(dir)) === comparable(dir)).map((dir) => path.basename(dir));

/** Der Harness-Ordner und jedes eingetragene Projekt, soweit es ein eigenes Git-Repo ist. */
export const reposOf = (harness, settings) => [harness, ...Object.keys(settings.projekte).map((id) => projectDir(harness, settings, id))]
  .filter((dir) => isDirectory(dir) && fs.existsSync(path.join(dir, ".git")));

export async function hooksDir(repo) {
  const asked = await run("git", ["-C", repo, "rev-parse", "--git-path", "hooks"], { timeoutMs: 15000 });
  return asked.code === 0 ? path.resolve(repo, asked.stdout.trim()) : null;
}

/**
 * Nur nachsehen, ob der Git-Schutz in diesem Repo steht: { fehlt, fremd, ausserhalb }. `fehlt` nennt auch einen Hook, der auf ein anderes Plugin zeigt; `fremd` sind Hooks, die jemand anders angelegt hat;
 * `ausserhalb` ist der Ordner der Hooks, wenn er nicht im Repo liegt (dort richtet der Harness nichts ein).
 */
export async function guardState(ctx, repo) {
  const file = path.join(ctx.pluginRoot, "core", "guards", "git-hooks.mjs");
  const { HOOK_NAMES } = await import(pathToFileURL(file).href);
  const asked = await run("git", ["-C", repo, "rev-parse", "--git-common-dir", "--git-path", "hooks", "--show-toplevel"], { timeoutMs: 15000 });
  if (asked.code !== 0) return { fehlt: [], fremd: [], ausserhalb: null };
  const [common, hooks, top] = asked.stdout.trim().split(/\r?\n/u).map((line) => path.resolve(repo, line));
  if (!isInside(hooks, common) && !isInside(hooks, top)) return { fehlt: [], fremd: [], ausserhalb: hooks };
  const plain = (text) => text.replaceAll("\\", "/").toLowerCase();
  const pointsHere = (text) => { const script = /exec node '((?:[^']|'\\'')+)' /u.exec(text)?.[1].replaceAll("'\\''", "'"); return Boolean(script) && plain(comparable(script)) === plain(comparable(file)); };
  const found = HOOK_NAMES.map((name) => { const text = readText(path.join(hooks, name)); return { name, text, own: text?.includes(`# rootwork-harness ${name}`) ?? false }; });
  return { fehlt: found.filter((hook) => hook.text === null || (hook.own && !pointsHere(hook.text))).map((hook) => hook.name), fremd: found.filter((hook) => hook.text !== null && !hook.own).map((hook) => hook.name), ausserhalb: null };
}

/** `action`: "install" oder "remove" (nur, wenn auch das Plugin dort gehen kann). Je Repo die Antwort des Moduls der Sperren ({ repo, installed, foreign, problem } oder { repo, removed }); ohne das Modul nichts. */
export async function gitHooks(ctx, action, repos) {
  if (action === "remove") checkFolders(repos);
  const file = path.join(ctx.pluginRoot, "core", "guards", "git-hooks.mjs");
  if (!isFile(file)) return [];
  const module = await import(pathToFileURL(file).href);
  const step = action === "install" ? module.installGitHooks : module.removeGitHooks;
  const results = [];
  for (const repo of repos) results.push({ repo, ...(await step(ctx, repo)) });
  return results;
}
