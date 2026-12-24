// gh auth, repo, label, run, search und version.
import * as git from "../git.mjs";
import * as m from "../model.mjs";
import { actor, visibleRepo } from "../resolvers.mjs";
import { search, terms } from "../search.mjs";
import { checkJsonFlags, emitJson, pick, rows } from "../output.mjs";
import { GhError } from "../store.mjs";
import { JSON_FLAGS, REPO, done, labelList, person, repoName, repoOf } from "./common.mjs";

export const VERSION = "gh version 2.102.0 (2026-09-30) stand-in\nhttps://github.com/cli/cli/releases/tag/v2.102.0\n";

// ── Anmeldung ───────────────────────────────────────────────────────────────
const status = (ctx) => `github.com\n  ✓ Logged in to github.com account ${ctx.viewer} (stand-in)\n  - Active account: true\n  - Git operations protocol: https\n  - Token: gho_************************************\n  - Token scopes: 'gist', 'project', 'read:org', 'repo', 'workflow'\n`;

export const authCommands = {
  status: { usage: "gh auth status [flags]", spec: { hostname: "s:h", active: "b:a", "show-token": "b:t" }, run: status },
  token: { usage: "gh auth token [flags]", spec: { hostname: "s:h", user: "s:u" }, run: (ctx) => `${ctx.state.accounts[ctx.viewer].token}\n` },
};

// ── Repo ────────────────────────────────────────────────────────────────────
const REPO_FIELDS = ["createdAt", "defaultBranchRef", "deleteBranchOnMerge", "description", "hasIssuesEnabled", "hasProjectsEnabled", "homepageUrl", "id", "isArchived", "isEmpty", "isFork", "isPrivate", "mergeCommitAllowed",
  "name", "nameWithOwner", "owner", "parent", "pushedAt", "rebaseMergeAllowed", "squashMergeAllowed", "sshUrl", "updatedAt", "url", "viewerPermission", "visibility"];

const repoJson = (ctx, repo, wanted) => pick(wanted, {
  createdAt: () => repo.createdAt, defaultBranchRef: () => ({ name: repo.defaultBranch }), deleteBranchOnMerge: () => false, description: () => repo.description, hasIssuesEnabled: () => repo.hasIssuesEnabled, hasProjectsEnabled: () => true,
  homepageUrl: () => "", id: () => repo.id, isArchived: () => false, isEmpty: () => !git.branches(repo).length, isFork: () => false, isPrivate: () => repo.private, mergeCommitAllowed: () => true, name: () => repo.name,
  nameWithOwner: () => m.fullName(repo), owner: () => ({ id: actor(ctx, repo.owner).account.id, login: repo.owner }), parent: () => null, pushedAt: () => repo.pushedAt, rebaseMergeAllowed: () => true, squashMergeAllowed: () => true,
  sshUrl: () => `git@${ctx.state.host}:${m.fullName(repo)}.git`, updatedAt: () => repo.pushedAt, url: () => m.webUrl(ctx, repo), viewerPermission: () => m.permissionOf(repo, ctx.viewer).toUpperCase(), visibility: () => (repo.private ? "PRIVATE" : "PUBLIC"),
});

export const repoCommands = {
  view: {
    usage: "gh repo view [<repository>] [flags]", spec: { ...JSON_FLAGS, web: "b:w", branch: "s:b" },
    run: (ctx, { flags, positionals }) => {
      const wanted = checkJsonFlags(flags, REPO_FIELDS);
      const repo = visibleRepo(ctx, repoName(ctx, positionals[0]));
      if (flags.web) throw new GhError("The stand-in has no web browser; use gh repo view without --web.");
      if (wanted) return emitJson(ctx, flags, repoJson(ctx, repo, wanted));
      return `name:\t${m.fullName(repo)}\ndescription:\t${repo.description}\n--\n`;
    },
  },
  list: {
    usage: "gh repo list [<owner>] [flags]", spec: { ...JSON_FLAGS, limit: "s:L" },
    run: (ctx, { flags, positionals }) => {
      const wanted = checkJsonFlags(flags, REPO_FIELDS);
      const owner = positionals[0] ?? ctx.viewer;
      const found = Object.values(ctx.state.repos).filter((repo) => repo.owner.toLowerCase() === owner.toLowerCase() && m.permissionOf(repo, ctx.viewer) !== "none").slice(0, Number(flags.limit ?? 30));
      if (wanted) return emitJson(ctx, flags, found.map((repo) => repoJson(ctx, repo, wanted)));
      return rows(found.map((repo) => [m.fullName(repo), repo.description, repo.private ? "private" : "public", repo.pushedAt]));
    },
  },
};

// ── Etiketten ───────────────────────────────────────────────────────────────
const LABEL_FIELDS = ["color", "createdAt", "description", "id", "isDefault", "name", "updatedAt", "url"];
const labelJson = (ctx, repo, label, wanted) => pick(wanted, {
  color: () => label.color, createdAt: () => label.createdAt, description: () => label.description, id: () => label.id, isDefault: () => label.isDefault, name: () => label.name, updatedAt: () => label.updatedAt,
  url: () => `${m.webUrl(ctx, repo)}/labels/${encodeURIComponent(label.name)}`,
});
const demandLabel = (repo, name) => {
  const label = m.findLabel(repo, name);
  if (!label) throw new GhError(`HTTP 404: Not Found (https://api.github.com/repos/${m.fullName(repo)}/labels/${encodeURIComponent(name)})`);
  return label;
};

export const labelCommands = {
  list: {
    usage: "gh label list [flags]", spec: { ...REPO, ...JSON_FLAGS, limit: "s:L", search: "s:S", sort: "s", order: "s" },
    run: (ctx, { flags }) => {
      const wanted = checkJsonFlags(flags, LABEL_FIELDS);
      const repo = repoOf(ctx, flags);
      let found = repo.labels.filter((label) => !flags.search || `${label.name} ${label.description}`.toLowerCase().includes(flags.search.toLowerCase()));
      if (flags.sort === "name") found = [...found].sort((a, b) => a.name.localeCompare(b.name));
      if (flags.order === "desc") found = [...found].reverse();
      found = found.slice(0, Number(flags.limit ?? 30));
      if (wanted) return emitJson(ctx, flags, found.map((label) => labelJson(ctx, repo, label, wanted)));
      return rows(found.map((label) => [label.name, label.description, `#${label.color}`]));
    },
  },
  create: {
    write: true, usage: "gh label create <name> [flags]", spec: { ...REPO, color: "s:c", description: "s:d", force: "b:f" },
    run: (ctx, { flags, positionals }) => {
      const repo = repoOf(ctx, flags);
      const [name] = positionals;
      if (!name) throw new GhError("cannot create label: name argument is required");
      const found = m.findLabel(repo, name);
      if (found && !flags.force) throw new GhError(`label with name "${name}" already exists; use \`--force\` to update its color and description`);
      if (found) m.editLabel(ctx, repo, found, { color: flags.color, description: flags.description });
      else m.createLabel(ctx, repo, { name, color: flags.color ?? "ededed", description: flags.description ?? "" });
      return done(ctx, `✓ Label "${name}" ${found ? "updated" : "created"} in ${m.fullName(repo)}\n`);
    },
  },
  edit: {
    write: true, usage: "gh label edit <name> [flags]", spec: { ...REPO, color: "s:c", description: "s:d", name: "s:n" },
    run: (ctx, { flags, positionals }) => {
      const repo = repoOf(ctx, flags);
      m.editLabel(ctx, repo, demandLabel(repo, positionals[0]), flags);
      return done(ctx, `✓ Label "${flags.name ?? positionals[0]}" updated in ${m.fullName(repo)}\n`);
    },
  },
  delete: {
    write: true, usage: "gh label delete <name> [flags]", spec: { ...REPO, yes: "b" },
    run: (ctx, { flags, positionals }) => {
      const repo = repoOf(ctx, flags);
      const label = demandLabel(repo, positionals[0]);
      if (!flags.yes) throw new GhError("--yes required when not running interactively");
      m.deleteLabel(ctx, repo, label);
      return done(ctx, `✓ Label "${label.name}" deleted from ${m.fullName(repo)}\n`);
    },
  },
};

// ── Läufe ───────────────────────────────────────────────────────────────────
const RUN_FIELDS = ["attempt", "conclusion", "createdAt", "databaseId", "displayTitle", "event", "headBranch", "headSha", "jobs", "name", "number", "startedAt", "status", "updatedAt", "url", "workflowDatabaseId", "workflowName"];
const runJson = (ctx, repo, run, wanted) => pick(wanted, {
  attempt: () => 1, conclusion: () => run.conclusion ?? "", createdAt: () => run.created_at, databaseId: () => run.id, displayTitle: () => run.display_title ?? run.name, event: () => run.event ?? "push", headBranch: () => run.head_branch, headSha: () => run.head_sha,
  jobs: () => run.jobs ?? [], name: () => run.name, number: () => run.run_number ?? 1, startedAt: () => run.created_at, status: () => run.status, updatedAt: () => run.updated_at ?? run.created_at, url: () => `${m.webUrl(ctx, repo)}/actions/runs/${run.id}`,
  workflowDatabaseId: () => run.workflow_id ?? 0, workflowName: () => run.workflow ?? run.name,
});

export const runCommands = {
  list: {
    usage: "gh run list [flags]", spec: { ...REPO, ...JSON_FLAGS, limit: "s:L", branch: "s:b", status: "s:s", workflow: "s:w", commit: "s:c", event: "s:e" },
    run: (ctx, { flags }) => {
      const wanted = checkJsonFlags(flags, RUN_FIELDS);
      const repo = repoOf(ctx, flags);
      const found = [...repo.runs].reverse().filter((run) => (!flags.branch || run.head_branch === flags.branch) && (!flags.status || run.status === flags.status || run.conclusion === flags.status) && (!flags.workflow || (run.workflow ?? run.name) === flags.workflow) && (!flags.commit || run.head_sha === flags.commit) && (!flags.event || run.event === flags.event)).slice(0, Number(flags.limit ?? 20));
      if (wanted) return emitJson(ctx, flags, found.map((run) => runJson(ctx, repo, run, wanted)));
      return rows(found.map((run) => [run.status, run.conclusion, run.display_title ?? run.name, run.name, run.head_branch, run.event ?? "push", run.id]));
    },
  },
  view: {
    usage: "gh run view [<run-id>] [flags]", spec: { ...REPO, ...JSON_FLAGS, log: "b", "log-failed": "b", "exit-status": "b" },
    run: (ctx, { flags, positionals }) => {
      const wanted = checkJsonFlags(flags, RUN_FIELDS);
      const repo = repoOf(ctx, flags);
      const run = repo.runs.find((one) => String(one.id) === positionals[0]);
      if (!run) throw new GhError(`failed to get run: HTTP 404: Not Found (https://api.github.com/repos/${m.fullName(repo)}/actions/runs/${positionals[0] ?? ""})`);
      if (flags.log || flags["log-failed"]) throw new GhError("The stand-in runs no workflows and has no logs.");
      if (flags["exit-status"]) ctx.exit = run.conclusion === "failure" ? 1 : 0;
      if (wanted) return emitJson(ctx, flags, runJson(ctx, repo, run, wanted));
      return `${run.status}\t${run.conclusion ?? ""}\t${run.name}\t${run.head_branch}\n`;
    },
  },
};
export const workflowCommands = { list: { usage: "gh workflow list [flags]", spec: { ...REPO, all: "b:a", limit: "s:L" }, run: (ctx, { flags }) => { repoOf(ctx, flags); return ""; } } };

// ── Suche ───────────────────────────────────────────────────────────────────
const SEARCH_FIELDS = ["assignees", "author", "body", "closedAt", "commentsCount", "createdAt", "id", "isPullRequest", "labels", "number", "repository", "state", "title", "updatedAt", "url"];

function searchCommand(kind) {
  return {
    usage: `gh search ${kind} [<query>] [flags]`,
    spec: { ...JSON_FLAGS, repo: "l:R", owner: "l", state: "s", label: "l", author: "s", assignee: "s", limit: "s:L", sort: "s", order: "s", draft: "b", merged: "b", head: "s:H", base: "s:B", match: "l" },
    run: (ctx, { flags, positionals }) => {
      const wanted = checkJsonFlags(flags, SEARCH_FIELDS);
      const words = positionals.flatMap((part) => (/\s/u.test(part) && !part.includes(":") ? `"${part}"` : terms(part)));
      const query = [`is:${kind === "prs" ? "pr" : "issue"}`, ...words,
        ...(flags.repo ?? []).map((repo) => `repo:${repo}`), ...(flags.owner ?? []).map((owner) => `org:${owner}`), ...(flags.label ?? []).map((label) => `label:"${label}"`),
        ...["state", "author", "assignee", "head", "base"].filter((key) => flags[key]).map((key) => `${key}:${flags[key]}`), ...(flags.draft !== undefined ? [`draft:${flags.draft}`] : []), ...(flags.merged ? ["is:merged"] : []),
        ...(flags.match ? [`in:${flags.match.join(",")}`] : []), ...(flags.sort ? [`sort:${flags.sort}-${flags.order ?? "desc"}`] : [])].join(" ");
      const found = search(ctx, query).slice(0, Number(flags.limit ?? 30));
      const state = (item) => (item.pr?.merged ? "merged" : item.state.toLowerCase());
      if (wanted) {
        return emitJson(ctx, flags, found.map(({ repo, item }) => pick(wanted, {
          assignees: () => item.assignees.map((login) => person(ctx, login)), author: () => person(ctx, item.author), body: () => item.body, closedAt: () => item.closedAt ?? "0001-01-01T00:00:00Z", commentsCount: () => item.comments.length,
          createdAt: () => item.createdAt, id: () => item.id, isPullRequest: () => Boolean(item.pr), labels: () => labelList(repo, item), number: () => item.number, repository: () => ({ name: repo.name, nameWithOwner: m.fullName(repo) }),
          state: () => state(item), title: () => item.title, updatedAt: () => item.updatedAt, url: () => m.itemUrl(ctx, repo, item),
        })));
      }
      return rows(found.map(({ repo, item }) => [m.fullName(repo), item.number, state(item), item.title, labelList(repo, item).map((label) => label.name).join(", "), item.updatedAt]));
    },
  };
}
export const searchCommands = { issues: searchCommand("issues"), prs: searchCommand("prs") };
