// Alles, was die Ersatzwelt an echtem Git braucht: Zweige, Vergleiche und das Zusammenführen im Bare-Repo, dazu der Blick in den Ordner, aus dem gh gerufen wird.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GhError } from "./store.mjs";

// Ein Aufruf aus einem Git-Hook brächte GIT_DIR mit und träfe dann das falsche Repo.
const LOCAL = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_COMMON_DIR", "GIT_NAMESPACE", "GIT_PREFIX"];
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !LOCAL.includes(key.toUpperCase())));

function call(args, options = {}) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: cleanEnv(), maxBuffer: 256 * 1024 * 1024, windowsHide: true, ...options });
}
const attempt = (args, options) => { try { return call(args, options); } catch { return null; } };

const bare = (repo, ...args) => call(["--git-dir", repo.bare, ...args]);
const tryBare = (repo, ...args) => attempt(["--git-dir", repo.bare, ...args]);

export const headOf = (repo, branch) => tryBare(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`)?.trim() || null;
export const commitOf = (repo, ref) => tryBare(repo, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`)?.trim() || null;
export const branches = (repo) => bare(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").filter(Boolean);
export const mergeBase = (repo, a, b) => tryBare(repo, "merge-base", a, b)?.trim() || null;
export const createBranch = (repo, branch, oid) => bare(repo, "update-ref", `refs/heads/${branch}`, oid);
export const deleteBranch = (repo, branch) => bare(repo, "update-ref", "-d", `refs/heads/${branch}`);

/** Kopf und Ziel eines Pull Requests bleiben unter refs/pull lesbar, auch wenn der Zweig gelöscht ist. */
export function keepPull(repo, number, head, base) {
  bare(repo, "update-ref", `refs/pull/${number}/head`, head);
  if (base) bare(repo, "update-ref", `refs/pull/${number}/base`, base);
}

const RANGE = ["-c", "core.quotepath=false", "diff", "--no-color", "--no-ext-diff", "--find-renames"];
export const diff = (repo, from, to) => bare(repo, ...RANGE, `${from}...${to}`);

/** Geänderte Dateien wie bei GitHub: { path, additions, deletions, changeType, previous, patch }. */
export function files(repo, from, to, { patches = false } = {}) {
  const range = `${from}...${to}`;
  const status = bare(repo, ...RANGE, "--name-status", "-z", range).split("\0").filter(Boolean);
  const found = [];
  for (let i = 0; i < status.length; ) {
    const code = status[i++];
    const previous = /^[RC]/u.test(code) ? status[i++] : null;
    found.push({ path: status[i++], previous, changeType: { A: "ADDED", D: "DELETED", M: "MODIFIED", R: "RENAMED", C: "COPIED", T: "CHANGED" }[code[0]] ?? "MODIFIED" });
  }
  const numbers = bare(repo, ...RANGE, "--numstat", "-z", range).split("\0");
  const counts = new Map();
  for (let i = 0; i < numbers.length; i += 1) {
    const match = /^(\d+|-)\t(\d+|-)\t(.*)$/su.exec(numbers[i]);
    if (!match) continue;
    const name = match[3] || numbers[(i += 2)];
    counts.set(name, { additions: Number(match[1]) || 0, deletions: Number(match[2]) || 0 });
  }
  return found.map((file) => ({
    ...file, additions: 0, deletions: 0, ...counts.get(file.path),
    ...(patches ? { patch: bare(repo, ...RANGE, range, "--", file.path, ...(file.previous ? [file.previous] : [])).replace(/^[\s\S]*?(?=^@@ )/mu, "").replace(/\n$/u, "") } : {}),
  }));
}

/** Die Commits, die `to` über `from` hinaus hat, ältester zuerst. */
export function commits(repo, from, to) {
  const format = ["%H", "%an", "%ae", "%aI", "%cn", "%ce", "%cI", "%s", "%b"].join("%x1f");
  return bare(repo, "log", "--reverse", `--format=${format}%x1e`, `${from}..${to}`).split("\x1e\n").filter((part) => part.trim()).map((part) => {
    const [oid, authorName, authorEmail, authoredDate, committerName, committerEmail, committedDate, headline, body = ""] = part.split("\x1f");
    return { oid, authorName, authorEmail, authoredDate: utc(authoredDate), committerName, committerEmail, committedDate: utc(committedDate), messageHeadline: headline, messageBody: body.trim() };
  });
}
export const utc = (date) => new Date(date).toISOString().replace(/\.\d{3}Z$/u, "Z");

export function commitInfo(repo, ref) {
  const oid = commitOf(repo, ref);
  if (!oid) return null;
  const [name, email, date, message] = bare(repo, "show", "-s", "--format=%an%x1f%ae%x1f%cI%x1f%B", oid).split("\x1f");
  const parents = bare(repo, "show", "-s", "--format=%P", oid).trim().split(" ").filter(Boolean);
  return { oid, authorName: name, authorEmail: email, committedDate: utc(date), message: message.replace(/\n+$/u, ""), parents };
}

/** MERGEABLE, CONFLICTING oder UNKNOWN, ohne etwas zu ändern. */
export function mergeable(repo, base, head) {
  if (!base || !head) return "UNKNOWN";
  try { bare(repo, "merge-tree", "--write-tree", "--quiet", base, head); return "MERGEABLE"; }
  catch (error) { return error.status === 1 ? "CONFLICTING" : "UNKNOWN"; }
}

/** Führt wirklich zusammen: in einer Wegwerf-Arbeitskopie, dann `git push` in das Bare-Repo. Gibt den neuen Commit zurück. */
export function mergePull(repo, { base, head, method, headline, body, login }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "gh-standin-merge-"));
  const who = ["-c", `user.name=${login}`, "-c", `user.email=${login}@users.noreply.github.com`, "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", "-c", "core.hooksPath="];
  const git = (...args) => call(["-C", work, ...who, ...args]);
  const message = ["-m", headline, ...(body ? ["-m", body] : [])];
  try {
    call(["clone", "--quiet", "--no-tags", "--no-checkout", repo.bare, work]);
    try {
      if (method === "rebase") {
        git("checkout", "--quiet", "--detach", head);
        // Wie GitHub: Jeder Commit wird neu geschrieben, auch wenn er schon auf dem Ziel aufsitzt.
        git("rebase", "--quiet", "--force-rebase", `origin/${base}`);
      } else {
        git("checkout", "--quiet", "-B", base, `origin/${base}`);
        if (method === "squash") { git("merge", "--quiet", "--squash", head); git("commit", "--quiet", "--allow-empty", ...message); }
        else git("merge", "--quiet", "--no-ff", head, ...message);
      }
    } catch {
      throw new GhError("GraphQL: Pull Request is not mergeable (mergePullRequest)");
    }
    const oid = git("rev-parse", "HEAD").trim();
    git("push", "--quiet", "origin", `HEAD:refs/heads/${base}`);
    return oid;
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}

// ── der Ordner, aus dem gh gerufen wird ─────────────────────────────────────
const local = (cwd, ...args) => attempt(["-C", cwd, ...args], { env: process.env })?.trim() || null;

export const currentBranch = (cwd) => local(cwd, "symbolic-ref", "--quiet", "--short", "HEAD");
export const insideRepo = (cwd) => local(cwd, "rev-parse", "--git-dir") !== null;

/** „owner/name“ aus den Verweisen des Ordners, origin zuerst. */
export function repoFromRemotes(cwd) {
  const lines = local(cwd, "config", "--get-regexp", "^remote\\..*\\.url$")?.split("\n") ?? [];
  const remotes = lines.map((line) => { const [key, ...url] = line.split(" "); return { name: key.split(".")[1], url: url.join(" ") }; });
  remotes.sort((a, b) => Number(b.name === "origin") - Number(a.name === "origin"));
  for (const { url } of remotes) {
    const match = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?\s*$/iu.exec(url);
    if (match) return `${match[1]}/${match[2]}`;
  }
  return null;
}

export function localBranch(cwd, branch) { return local(cwd, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`) !== null; }
/** Wie gh nach einem Merge: vom Zweig weg und ihn örtlich löschen. */
export function dropLocalBranch(cwd, branch, base) {
  try {
    if (currentBranch(cwd) === branch) call(["-C", cwd, "checkout", "--quiet", base], { env: process.env });
    call(["-C", cwd, "branch", "-D", branch], { env: process.env });
  } catch (error) {
    throw new GhError(`failed to delete local branch ${branch}: failed to run git: ${String(error.stderr ?? error.message).trim()}`);
  }
}
export function checkoutBranch(cwd, branch) {
  try {
    call(["-C", cwd, "fetch", "--quiet", "origin", branch], { env: process.env });
    if (localBranch(cwd, branch)) { call(["-C", cwd, "checkout", "--quiet", branch], { env: process.env }); call(["-C", cwd, "merge", "--quiet", "--ff-only", `origin/${branch}`], { env: process.env }); }
    else call(["-C", cwd, "checkout", "--quiet", "-b", branch, "--track", `origin/${branch}`], { env: process.env });
  } catch (error) {
    throw new GhError(`failed to run git: ${String(error.stderr ?? error.message).trim()}`);
  }
}
