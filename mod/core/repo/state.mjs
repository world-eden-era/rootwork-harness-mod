// Der Git-Stand der eigenen Sitzung: das Repo und die Arbeitskopie, in denen sie läuft, nie andere (Plan, Punkt 33). Gezählt wird wie in .claude/uncommitted-warn.js
// und .claude/statusline.js des alten Harness; die Dateinamen kommen dazu (Frage 3).
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { HarnessError } from "../lib/result.mjs";
import { repoRoot } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

export const countFiles = (count) => (count === 1 ? "1 Datei" : `${count} Dateien`);
/** „a, b, c und 4 weitere“ */
export const naming = (names, more) => `${names.join(", ")}${more ? ` und ${more} weitere` : ""}`;

/** Liest `git status --porcelain=v2 --branch -z`: den Zweig und jede nicht gesicherte Datei. */
export function parseStatus(raw) {
  const parts = raw.split("\0");
  let branch = null;
  const files = [];
  for (let i = 0; i < parts.length; i += 1) {
    const line = parts[i];
    if (line.startsWith("# branch.head ")) branch = line.slice("# branch.head ".length);
    else if (line.startsWith("1 ")) files.push(line.split(" ").slice(8).join(" "));
    else if (line.startsWith("2 ")) { files.push(line.split(" ").slice(9).join(" ")); i += 1; } // der alte Name folgt als eigenes Stück
    else if (line.startsWith("u ")) files.push(line.split(" ").slice(10).join(" "));
    else if (line.startsWith("? ")) files.push(line.slice(2));
  }
  return { branch, files };
}

/** Der Stand des Repos, in dem `cwd` liegt, oder null ohne Repo. `minuten`: seit der letzten Sicherung, null ohne eine. */
export async function repoState(cwd, settings, now = Date.now()) {
  const repo = repoRoot(cwd);
  if (!repo) return null;
  const git = (...args) => run("git", ["--no-optional-locks", "-C", cwd, ...args], { timeoutMs: 15000 });
  const status = await git("status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all");
  if (status.code !== 0) throw new HarnessError(`Der Stand von ${path.basename(repo)} ließ sich nicht lesen: ${status.stderr.trim().split("\n")[0] || "git antwortet nicht"}.`, "GIT");
  const { branch, files } = parseStatus(status.stdout);
  let minutes = null;
  if (files.length) {
    const stamp = Number((await git("log", "-1", "--format=%ct")).stdout.trim());
    if (stamp) minutes = Math.max(0, Math.floor((now / 1000 - stamp) / 60));
  }
  const shown = value(settings, "hinweise.namen");
  return {
    name: path.basename(repo),
    zweig: branch === "(detached)" ? "ohne Zweig" : branch,
    ungesichert: files.length,
    namen: files.slice(0, shown),
    weitere: Math.max(0, files.length - shown),
    minuten: minutes,
    erinnern: files.length >= value(settings, "hinweise.dateien") || (files.length > 0 && (minutes ?? Infinity) > value(settings, "hinweise.minuten")),
  };
}
