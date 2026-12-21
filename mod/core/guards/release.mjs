// Freigabe-Sperre: Auf einen geschützten Zweig (freigabe.zweige) hochladen und ein Release veröffentlichen geht nur mit dem Ja der Person (approval.mjs). Dieselbe Prüfung nutzt der Git-Hook pre-push.
// Befehlserkennung kopiert aus harness-core/freigabe/sperre.mjs des alten Harness. Das Zusammenführen eines Pull Requests zählt nicht: super-board führt selbst zusammen.
// Ein Ziel, das nur ein Ordner auf diesem Rechner ist, geht nicht nach außen.
import { run } from "../lib/exec.mjs";
import { branchesOf, either, permit, refusal } from "./approval.mjs";
import { answer, commands, currentBranch, readPush } from "./shell.mjs";

const DYNAMIC = /[$`%*?[\]]/u;
const LOCAL_PATH = /^(?:\.|\/|~|[a-z]:[\\/]|file:)/iu;
const CHANGES_HEAD = new Set(["commit", "merge", "rebase", "pull", "cherry-pick", "revert", "reset", "checkout", "switch", "am"]);
const GH_VALUE_FLAGS = new Set(["-R", "--repo", "--hostname", "-X", "--method", "-f", "-F", "--field", "--raw-field", "-H", "--header", "-q", "--jq", "-t", "--title", "-n", "--notes", "--input", "--target"]);

export const isOutward = (url) => !/^file:/iu.test(url) && (/^(?:https?|ssh|git):\/\//iu.test(url) || /^(?:[^\s/\\:@]+@)?[^\s/\\:@]{2,}:(?!\\)/u.test(url));
/** Dieselbe Adresse in einer Schreibweise, egal ob https, ssh oder git@. */
export const normalizeRemote = (url) => String(url).trim().toLowerCase().replace(/^[a-z+]+:\/\//u, "").replace(/^[^@/]*@/u, "").replace(/^([^/:]{2,}):/u, "$1/").replace(/\/+$/u, "").replace(/\.git$/u, "");

function gitOf(env) {
  const lines = async (dir, args) => {
    const result = await run("git", ["-C", dir, ...args], { env, timeoutMs: 10000 });
    return result.code === 0 ? result.stdout.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean) : [];
  };
  const config = async (dir, key) => (await lines(dir, ["config", "--get", key]))[0] ?? null;
  return {
    config,
    commit: async (dir, ref) => (await lines(dir, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]))[0] ?? null,
    urls: async (dir, remote) => {
      if (remote && (remote.includes("://") || /^[^/\\]+@[^/\\]+:/u.test(remote) || LOCAL_PATH.test(remote))) return [remote];
      const branch = currentBranch(dir);
      const name = remote ?? (branch && await config(dir, `branch.${branch}.pushRemote`)) ?? await config(dir, "remote.pushDefault") ?? (branch && await config(dir, `branch.${branch}.remote`)) ?? "origin";
      return lines(dir, ["remote", "get-url", "--push", "--all", name || "origin"]);
    },
  };
}

/** Der Stand eines Pushes über alle geschützten Zweige zusammen; null, wenn er nicht feststeht. Vor dem Befehl und im Git-Hook gleich gebildet. */
export const stateOf = (commits) => (commits.length && commits.every(Boolean) ? [...new Set(commits)].join(" ") : null);

// Die lokalen Refs, die auf einem geschützten Zweig landen würden; null, wenn keiner. Leer: Der Push zählt, aber welcher Stand hochgeht, steht nicht fest.
async function guardedSources(push, git, branches) {
  const guarded = (name) => name === null || branches.includes(name.replace(/^(?:refs\/)?heads\//u, ""));
  const branch = currentBranch(push.dir);
  const mode = push.refspecs.length ? null : await git.config(push.dir, "push.default");
  if (push.all || (!push.refspecs.length && mode === "matching" && !push.tagsOnly && !push.deletesAll)) {
    const found = [];
    for (const name of branches) if (await git.commit(push.dir, name)) found.push(name);
    return found;
  }
  if (!push.refspecs.length) {
    if (push.tagsOnly || push.deletesAll) return null;
    const target = mode === "upstream" || mode === "tracking" ? (branch && await git.config(push.dir, `branch.${branch}.merge`))?.replace(/^refs\/heads\//u, "") : branch;
    return !target || guarded(target) ? ["HEAD"] : null;
  }
  if (push.deletesAll) return null;
  const sources = [];
  for (const raw of push.refspecs) {
    const spec = raw.replace(/^\+/u, "");
    if (DYNAMIC.test(spec)) return [];
    const at = spec.indexOf(":");
    const source = at < 0 ? spec : spec.slice(0, at);
    if (!source) continue; // Löschen gehört dem Löschschutz
    let target = at < 0 ? spec : spec.slice(at + 1);
    if (target === "HEAD" || target === "") target = branch;
    if (guarded(target)) sources.push(source);
  }
  return sources.length ? sources : null;
}

async function ghAction({ words, cwd }, git, branches) {
  const rest = words.slice(1);
  const verbs = rest.filter((word, i) => !word.startsWith("-") && !GH_VALUE_FLAGS.has(rest[i - 1]));
  const flag = (...names) => { const at = rest.findIndex((word) => names.includes(word.split("=")[0])); return at < 0 ? null : rest[at].includes("=") && rest[at].startsWith("--") ? rest[at].slice(rest[at].indexOf("=") + 1) : rest[at + 1] ?? ""; };
  const repoOf = async () => normalizeRemote(flag("-R", "--repo") ?? (await git.urls(cwd, "origin"))[0] ?? "?");
  if (verbs[0] === "release" && ["create", "upload", "edit"].includes(verbs[1])) return { kind: "release", target: `release ${await repoOf()} ${verbs[2] ?? ""}`, commit: null };
  // Ein neues Repo mit --push lädt den ausgecheckten Zweig hoch.
  if (verbs[0] === "repo" && verbs[1] === "create" && rest.includes("--push")) {
    const branch = currentBranch(cwd);
    return branch && !branches.includes(branch) ? null : { kind: "push", target: `push repo ${verbs[2] ?? cwd}`, commit: null };
  }
  if (verbs[0] !== "api" || !verbs[1]) return null;
  const sends = rest.some((word) => /^(?:-f|-F|--field|--raw-field|--input)/u.test(word));
  const method = (flag("-X", "--method") ?? rest.map((word) => /^-X(.+)$/u.exec(word)?.[1]).find(Boolean) ?? (sends ? "POST" : "GET")).toUpperCase();
  if (method === "GET" || method === "DELETE") return null;
  const found = /^\/?repos\/([^/]+\/[^/]+)\/(releases|git\/refs\/heads\/(.+)$|contents\/|merges$)/u.exec(verbs[1]);
  if (!found) return null;
  if (found[2] === "releases") return { kind: "release", target: `release ${found[1]} ${verbs[1]}`, commit: null };
  const branch = found[3] ?? rest.map((word) => /^(?:branch|base)=(.+)$/u.exec(word)?.[1]).find(Boolean);
  // Ohne Angabe trifft der Aufruf den Standardzweig.
  return branch && !branches.includes(branch) ? null : { kind: "push", target: `push ${found[1]} ${verbs[1]}`, commit: null };
}

/** Was eine Befehlszeile auf einen geschützten Zweig oder als Release hinausträgt: [{ kind, target, commit }]. */
export async function releaseActions(line, cwd, env = process.env, settings = null) {
  const git = gitOf(env);
  const branches = branchesOf(settings);
  const list = commands(line, cwd);
  // Ändert dieselbe Zeile erst den Stand, steht der Commit, der hochgeht, noch nicht fest.
  const moving = list.some((command) => command.program === "git" && command.words.some((word) => CHANGES_HEAD.has(word)));
  const actions = [];
  for (const command of list) {
    if (command.program === "gh") {
      const action = await ghAction(command, git, branches);
      if (action) actions.push(action);
      continue;
    }
    const push = readPush(command);
    if (!push || push.dryRun) continue;
    const sources = await guardedSources(push, git, branches);
    if (!sources) continue;
    const urls = await git.urls(push.dir, push.remote && DYNAMIC.test(push.remote) ? null : push.remote);
    if (urls.length && !urls.some(isOutward)) continue;
    const url = urls.find(isOutward) ?? push.remote ?? "?";
    const commit = moving ? null : stateOf(await Promise.all(sources.map((source) => git.commit(push.dir, source))));
    actions.push({ kind: "push", target: `push ${normalizeRemote(url)}`, commit });
  }
  return actions;
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.freigabe;
  const line = input.tool_input?.command;
  if (level === "aus" || typeof line !== "string") return null;
  const actions = await releaseActions(line, ctx.cwd, ctx.env, ctx.settings);
  if (!actions.length) return null;
  if (level === "hinweis") return answer(level, `Dieser Befehl lädt auf ${either(branchesOf(ctx.settings))} hoch oder veröffentlicht ein Release.`);
  const result = await permit(ctx, actions, { transcript: input.transcript_path });
  return result.ok ? null : answer(level, refusal(result, ctx.settings));
}
