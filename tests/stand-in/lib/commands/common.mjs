// Was mehrere Kommandos brauchen: welches Repo gemeint ist, welche Karte, und die JSON-Formen von gh.
import * as git from "../git.mjs";
import * as m from "../model.mjs";
import { actor, association, visibleRepo } from "../resolvers.mjs";
import { GhError } from "../store.mjs";

export const REPO = { repo: "s:R" };
export const JSON_FLAGS = { json: "s", jq: "s:q", template: "s:t" };

/** --repo, dann GH_REPO, dann die Verweise des Ordners. */
export function repoName(ctx, value) {
  const given = value || ctx.env.GH_REPO;
  if (given) {
    const match = /^(?:(?:https?:\/\/|git@)?(?:www\.)?github\.com[/:])?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/u.exec(given);
    if (!match) throw new GhError(`expected the "[HOST/]OWNER/REPO" format, got "${given}"`);
    return `${match[1]}/${match[2]}`;
  }
  const found = git.repoFromRemotes(ctx.cwd);
  if (found) return found;
  throw new GhError(git.insideRepo(ctx.cwd) ? "none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`" : "failed to run git: fatal: not a git repository (or any of the parent directories): .git");
}
export const repoOf = (ctx, flags) => visibleRepo(ctx, repoName(ctx, flags.repo));

const URL_ARG = /^https?:\/\/(?:www\.)?github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)(?:[/#?].*)?$/u;

/** Eine Karte als Nummer, „#N“ oder Adresse. */
export function issueTarget(ctx, flags, argument) {
  if (argument === undefined) throw new GhError("accepts 1 arg(s), received 0");
  const url = URL_ARG.exec(argument);
  const number = url ? url[2] : /^#?(\d+)$/u.exec(argument)?.[1];
  if (!number) throw new GhError(`invalid issue format: "${argument}"`);
  const repo = url ? visibleRepo(ctx, url[1]) : repoOf(ctx, flags);
  const item = m.findItem(repo, number);
  if (!item) throw new GhError(`GraphQL: Could not resolve to an issue or pull request with the number of ${number}. (repository.issue)`);
  return { repo, item };
}

/** Ein Pull Request als Nummer, Adresse, Zweig oder ohne Angabe der Zweig des Ordners. */
export function pullTarget(ctx, flags, argument) {
  const url = argument ? URL_ARG.exec(argument) : null;
  const repo = url ? visibleRepo(ctx, url[1]) : repoOf(ctx, flags);
  const number = url ? url[2] : /^#?(\d+)$/u.exec(argument ?? "")?.[1];
  if (number) {
    const item = m.findItem(repo, number);
    if (!item?.pr) throw new GhError(`GraphQL: Could not resolve to a PullRequest with the number of ${number}. (repository.pullRequest)`);
    return { repo, item };
  }
  if (!argument && flags.repo) throw new GhError("argument required when using the --repo flag");
  const branch = (argument ?? git.currentBranch(ctx.cwd))?.replace(new RegExp(`^${repo.owner}:`, "iu"), "");
  if (!branch) throw new GhError("could not determine current branch: failed to run git: not on any branch");
  const matching = m.itemsOf(repo).filter((item) => item.pr?.headRefName === branch).reverse();
  const item = matching.find((one) => one.state === "OPEN") ?? matching[0];
  if (!item) throw new GhError(`no pull requests found for branch "${branch}"`);
  return { repo, item };
}

// ── Formen ──────────────────────────────────────────────────────────────────
const nodeId = (ctx, login) => actor(ctx, login)?.account.id ?? "";
export const person = (ctx, login) => (login ? { id: nodeId(ctx, login), is_bot: actor(ctx, login).__t === "Bot", login, name: actor(ctx, login).account.name ?? "" } : null);
export const assigneeList = (ctx, logins) => logins.map((login) => ({ id: nodeId(ctx, login), login, name: actor(ctx, login).account.name ?? "", databaseId: actor(ctx, login).account.databaseId }));
export const labelList = (repo, item) => m.labelsOf(repo, item).map((label) => ({ id: label.id, name: label.name, description: label.description, color: label.color }));
export const milestoneOf = (repo, item) => {
  const found = repo.milestones.find((one) => one.id === item.milestone);
  return found ? { number: found.number, title: found.title, description: found.description, dueOn: found.dueOn } : null;
};
export const commentList = (ctx, repo, item) => item.comments.map((comment) => ({
  id: comment.id, author: { login: comment.author }, authorAssociation: association(ctx, repo, comment.author), body: comment.body, createdAt: comment.createdAt,
  includesCreatedEdit: comment.edits.length > 0, isMinimized: false, minimizedReason: "", reactionGroups: [], url: m.commentUrl(ctx, repo, item, comment), viewerDidAuthor: comment.author === ctx.viewer,
}));
export const projectItemList = (ctx, repo, item) => m.placesOf(ctx, repo, item).map(({ project, item: entry }) => {
  const field = project.fields.find((one) => one.name === "Status");
  const option = field?.options.find((one) => one.id === entry.values[field.id]?.singleSelectOptionId);
  return { status: option ? { optionId: option.id, name: option.name } : { optionId: "", name: "" }, title: project.title };
});
export const linkedCard = (ctx, repo, item) => ({ id: item.id, number: item.number, title: item.title, url: m.itemUrl(ctx, repo, item), state: item.state });
export const reference = (ctx, repo, item) => ({ id: item.id, number: item.number, repository: { id: repo.id, name: repo.name, owner: { id: nodeId(ctx, repo.owner), login: repo.owner } }, url: m.itemUrl(ctx, repo, item) });

/** Text für Kommandos, die gh nur im Terminal schreibt. */
export const done = (ctx, message) => { ctx.note(message); return ""; };
