// Die Git-Repos eines Harness und die beiden Git-Hooks, die core/guards/git-hooks.mjs darin einrichtet. Einrichten, Entfernen und Umstellen benutzen dasselbe.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../lib/exec.mjs";
import { isDirectory, isFile } from "../lib/files.mjs";
import { projectDir } from "../lib/root.mjs";

/** Der Harness-Ordner und jedes eingetragene Projekt, soweit es ein eigenes Git-Repo ist. */
export const reposOf = (harness, settings) => [harness, ...Object.keys(settings.projekte).map((id) => projectDir(harness, settings, id))]
  .filter((dir) => isDirectory(dir) && fs.existsSync(path.join(dir, ".git")));

export async function hooksDir(repo) {
  const asked = await run("git", ["-C", repo, "rev-parse", "--git-path", "hooks"], { timeoutMs: 15000 });
  return asked.code === 0 ? path.resolve(repo, asked.stdout.trim()) : null;
}

/** `action`: "install" oder "remove". Je Repo die Antwort des Moduls der Sperren ({ repo, installed, foreign, problem } oder { repo, removed }); ohne das Modul nichts. */
export async function gitHooks(ctx, action, repos) {
  const file = path.join(ctx.pluginRoot, "core", "guards", "git-hooks.mjs");
  if (!isFile(file)) return [];
  const module = await import(pathToFileURL(file).href);
  const step = action === "install" ? module.installGitHooks : module.removeGitHooks;
  const results = [];
  for (const repo of repos) results.push({ repo, ...(await step(ctx, repo)) });
  return results;
}
