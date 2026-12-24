// gh pr …: Alles über Dateien und Commits kommt aus dem Bare-Repo, gemergt wird wirklich.
import * as git from "../git.mjs";
import * as m from "../model.mjs";
import { association, mergeStateOf } from "../resolvers.mjs";
import { checkJsonFlags, emitJson, pick, rows } from "../output.mjs";
import { GhError } from "../store.mjs";
import { JSON_FLAGS, REPO, assigneeList, commentList, done, labelList, milestoneOf, person, projectItemList, pullTarget, reference, repoOf } from "./common.mjs";
import { COMMENT_FLAGS, EDIT_FLAGS, applyEdit, commentOn, filtered, projectByTitle } from "./issue.mjs";

const FIELDS = ["additions", "assignees", "author", "autoMergeRequest", "baseRefName", "baseRefOid", "body", "changedFiles", "closed", "closedAt", "closingIssuesReferences", "comments", "commits", "createdAt", "deletions", "files",
  "fullDatabaseId", "headRefName", "headRefOid", "headRepository", "headRepositoryOwner", "id", "isCrossRepository", "isDraft", "labels", "latestReviews", "maintainerCanModify", "mergeCommit", "mergeStateStatus", "mergeable",
  "mergedAt", "mergedBy", "milestone", "number", "potentialMergeCommit", "projectCards", "projectItems", "reactionGroups", "reviewDecision", "reviewRequests", "reviews", "state", "statusCheckRollup", "title", "updatedAt", "url"];

const stateOf = (item) => (item.pr.merged ? "MERGED" : item.state);

function reviewJson(ctx, repo, review) {
  return { id: review.id, author: { login: review.author }, authorAssociation: association(ctx, repo, review.author), body: review.body, submittedAt: review.submittedAt, includesCreatedEdit: false, reactionGroups: [], state: review.state, commit: { oid: review.commit } };
}

/** Prüfläufe und Stände des letzten Commits, wie gh sie mischt. */
export function checksOf(repo, item) {
  const oid = m.headOid(repo, item);
  const runs = (repo.checks?.[oid] ?? []).map((run) => ({
    __typename: "CheckRun", completedAt: run.completed_at ?? "0001-01-01T00:00:00Z", conclusion: (run.conclusion ?? "").toUpperCase(), detailsUrl: run.details_url ?? "", name: run.name, startedAt: run.started_at, status: run.status.toUpperCase(), workflowName: run.workflow ?? "",
  }));
  const statuses = (repo.statuses?.[oid] ?? []).map((one) => ({ __typename: "StatusContext", context: one.context, startedAt: one.created_at, state: one.state.toUpperCase(), targetUrl: one.target_url ?? "" }));
  return [...runs, ...statuses];
}

export function pullJson(ctx, repo, item, wanted) {
  let files = null;
  const changed = () => (files ??= m.changedFiles(repo, item));
  return pick(wanted, {
    additions: () => changed().reduce((sum, file) => sum + file.additions, 0), assignees: () => assigneeList(ctx, item.assignees), author: () => person(ctx, item.author), autoMergeRequest: () => null,
    baseRefName: () => item.pr.baseRefName, baseRefOid: () => m.baseOid(repo, item), body: () => item.body, changedFiles: () => changed().length, closed: () => item.state !== "OPEN", closedAt: () => item.closedAt,
    closingIssuesReferences: () => m.closingIssues(ctx, repo, item).map((found) => reference(ctx, found.repo, found.item)), comments: () => commentList(ctx, repo, item),
    commits: () => m.pullCommits(repo, item).map((commit) => ({
      authoredDate: commit.authoredDate, authors: [{ email: commit.authorEmail, id: "", login: m.accountOf(ctx.state, commit.authorName)?.login ?? "", name: commit.authorName }],
      committedDate: commit.committedDate, messageBody: commit.messageBody, messageHeadline: commit.messageHeadline, oid: commit.oid,
    })),
    createdAt: () => item.createdAt, deletions: () => changed().reduce((sum, file) => sum + file.deletions, 0), files: () => changed().map((file) => ({ path: file.path, additions: file.additions, deletions: file.deletions, changeType: file.changeType })),
    fullDatabaseId: () => String(item.databaseId), headRefName: () => item.pr.headRefName, headRefOid: () => m.headOid(repo, item), headRepository: () => ({ id: repo.id, name: repo.name, nameWithOwner: m.fullName(repo) }),
    headRepositoryOwner: () => ({ id: person(ctx, repo.owner).id, login: repo.owner }), id: () => item.id, isCrossRepository: () => false, isDraft: () => item.pr.isDraft, labels: () => labelList(repo, item),
    latestReviews: () => m.latestReviews(item).map((review) => reviewJson(ctx, repo, review)), maintainerCanModify: () => false, mergeCommit: () => (item.pr.mergeCommit ? { oid: item.pr.mergeCommit } : null),
    mergeStateStatus: () => mergeStateOf({ repo, item }), mergeable: () => m.mergeableOf(repo, item), mergedAt: () => item.pr.mergedAt, mergedBy: () => person(ctx, item.pr.mergedBy), milestone: () => milestoneOf(repo, item),
    number: () => item.number, potentialMergeCommit: () => null, projectCards: () => [], projectItems: () => projectItemList(ctx, repo, item), reactionGroups: () => [], reviewDecision: () => m.reviewDecision(item) ?? "",
    reviewRequests: () => (item.pr.reviewRequests ?? []).map((login) => ({ __typename: "User", login })), reviews: () => m.submittedReviews(item).map((review) => reviewJson(ctx, repo, review)),
    state: () => stateOf(item), statusCheckRollup: () => checksOf(repo, item), title: () => item.title, updatedAt: () => item.updatedAt, url: () => m.itemUrl(ctx, repo, item),
  });
}

const view = (ctx, { flags, positionals }) => {
  const wanted = checkJsonFlags(flags, FIELDS);
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (flags.web) throw new GhError("The stand-in has no web browser; use gh pr view without --web.");
  if (wanted) return emitJson(ctx, flags, pullJson(ctx, repo, item, wanted));
  if (flags.comments) {
    const notes = [...item.comments.map((comment) => ({ ...comment, association: association(ctx, repo, comment.author), status: "none" })),
      ...m.submittedReviews(item).filter((review) => review.body).map((review) => ({ author: review.author, body: review.body, createdAt: review.submittedAt, association: association(ctx, repo, review.author), status: review.state.toLowerCase(), edits: [] }))];
    return notes.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((note) => `author:\t${note.author}\nassociation:\t${note.association.toLowerCase()}\nedited:\t${(note.edits?.length ?? 0) > 0}\nstatus:\t${note.status}\n--\n${note.body}\n--\n`).join("");
  }
  const files = m.changedFiles(repo, item);
  const head = [["title", item.title], ["state", item.pr.isDraft && item.state === "OPEN" ? "DRAFT" : stateOf(item)], ["author", item.author], ["labels", labelList(repo, item).map((label) => label.name).join(", ")], ["assignees", item.assignees.join(", ")],
    ["reviewers", m.latestReviews(item).map((review) => `${review.author} (${review.state.toLowerCase().replace(/_/gu, " ")})`).join(", ")], ["projects", projectItemList(ctx, repo, item).map((place) => `${place.title} (${place.status.name})`).join(", ")],
    ["milestone", milestoneOf(repo, item)?.title ?? ""], ["number", item.number], ["url", m.itemUrl(ctx, repo, item)], ["additions", files.reduce((sum, file) => sum + file.additions, 0)], ["deletions", files.reduce((sum, file) => sum + file.deletions, 0)], ["auto-merge", "disabled"]];
  return `${head.map(([key, value]) => `${key}:\t${value}\n`).join("")}--\n${item.body}\n`;
};

const list = (ctx, { flags }) => {
  const wanted = checkJsonFlags(flags, FIELDS);
  const repo = repoOf(ctx, flags);
  const state = flags.state ?? (/(^|\s)(is|state):/u.test(flags.search ?? "") ? "all" : "open");
  let pulls = m.itemsOf(repo).filter((item) => item.pr);
  if (flags.base) pulls = pulls.filter((item) => item.pr.baseRefName === flags.base);
  if (flags.head) pulls = pulls.filter((item) => item.pr.headRefName === flags.head);
  if (flags.draft !== undefined) pulls = pulls.filter((item) => item.pr.isDraft === flags.draft);
  const found = filtered(ctx, repo, pulls, { ...flags, state });
  if (wanted) return emitJson(ctx, flags, found.map((item) => pullJson(ctx, repo, item, wanted)));
  return rows(found.map((item) => [item.number, item.title, item.pr.headRefName, item.pr.isDraft && item.state === "OPEN" ? "DRAFT" : stateOf(item), item.createdAt]));
};

const create = (ctx, { flags }) => {
  const repo = repoOf(ctx, flags);
  const base = flags.base ?? repo.defaultBranch;
  const head = (flags.head ?? git.currentBranch(ctx.cwd))?.replace(new RegExp(`^${repo.owner}:`, "iu"), "");
  if (!head) throw new GhError("could not determine current branch: failed to run git: not on any branch");
  if (!flags.head && !git.headOf(repo, head)) throw new GhError(`aborted: you must first push the current branch to a remote, or use the --head flag`);
  let { title, body } = flags;
  if (flags.fill || flags["fill-first"]) {
    const list = git.commits(repo, git.headOf(repo, base), git.headOf(repo, head));
    const first = flags["fill-first"] ? list[0] : list.length === 1 ? list[0] : null;
    title ??= first?.messageHeadline ?? head.replace(/[-_]/gu, " ");
    body ??= first ? first.messageBody : list.map((commit) => `- ${commit.messageHeadline}`).join("\n");
  }
  if (title === undefined || body === undefined) throw new GhError("must provide `--title` and `--body` (or `--fill` or `fill-first`) when not running interactively");
  const item = m.createPull(ctx, repo, { title, body, head, base, draft: flags.draft });
  applyEdit(ctx, repo, item, { "add-label": flags.label, "add-assignee": flags.assignee, milestone: flags.milestone });
  for (const name of flags.project ?? []) m.addProjectItem(ctx, projectByTitle(ctx, repo, name), repo, item);
  if (flags.reviewer) item.pr.reviewRequests = m.demandLogins(ctx, flags.reviewer);
  ctx.note(`\nCreating ${flags.draft ? "draft " : ""}pull request for ${head} into ${base} in ${m.fullName(repo)}\n\n`);
  return `${m.itemUrl(ctx, repo, item)}\n`;
};

const edit = (ctx, { flags, positionals }) => {
  if (!Object.keys(flags).some((key) => key !== "repo")) throw new GhError("specify at least one field to edit when running non-interactively");
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  applyEdit(ctx, repo, item, flags);
  if (flags.base) m.setBase(ctx, repo, item, flags.base);
  if (flags["add-reviewer"] || flags["remove-reviewer"]) {
    const wanted = new Set([...(item.pr.reviewRequests ?? []), ...m.demandLogins(ctx, flags["add-reviewer"] ?? [])]);
    for (const login of flags["remove-reviewer"] ?? []) wanted.delete(login);
    item.pr.reviewRequests = [...wanted];
  }
  return `${m.itemUrl(ctx, repo, item)}\n`;
};

const review = (ctx, { flags, positionals }) => {
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  const kinds = [["approve", "APPROVE"], ["request-changes", "REQUEST_CHANGES"], ["comment", "COMMENT"]].filter(([flag]) => flags[flag]);
  if (kinds.length !== 1) throw new GhError(kinds.length ? "need exactly one of --approve, --request-changes, or --comment" : "--approve, --request-changes, or --comment required when not running interactively");
  const [[, event]] = kinds;
  if (event !== "APPROVE" && !flags.body) throw new GhError("body cannot be blank for this review type");
  try { m.addReview(ctx, repo, item, { event, body: flags.body ?? "" }); }
  catch (error) { if (error instanceof m.ApiError) throw new GhError(`failed to create review: GraphQL: ${error.message} (addPullRequestReview)`); throw error; }
  return done(ctx, event === "APPROVE" ? `✓ Approved pull request ${m.fullName(repo)}#${item.number}\n` : `- Reviewed pull request ${m.fullName(repo)}#${item.number}\n`);
};

const ready = (ctx, { flags, positionals }) => {
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (item.state !== "OPEN") throw new GhError(`! Pull request ${m.fullName(repo)}#${item.number} is closed. Only draft pull requests can be marked as "ready for review"`);
  if (!m.setDraft(ctx, repo, item, Boolean(flags.undo))) return done(ctx, `! Pull request ${m.fullName(repo)}#${item.number} is already ${flags.undo ? "in draft state" : "\"ready for review\""}\n`);
  return done(ctx, `✓ Pull request ${m.fullName(repo)}#${item.number} is ${flags.undo ? "converted to \"draft\"" : "marked as \"ready for review\""}\n`);
};

const diff = (ctx, { flags, positionals }) => {
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (flags["name-only"]) return m.changedFiles(repo, item).map((file) => `${file.path}\n`).join("");
  return git.diff(repo, m.baseOid(repo, item), m.headOid(repo, item));
};

const BUCKET = { success: "pass", neutral: "skipping", skipped: "skipping", failure: "fail", timed_out: "fail", cancelled: "cancel", action_required: "fail", startup_failure: "fail", stale: "pending", error: "fail", pending: "pending" };
const checks = (ctx, { flags, positionals }) => {
  const names = ["bucket", "completedAt", "description", "event", "link", "name", "startedAt", "state", "workflow"];
  const wanted = checkJsonFlags(flags, names);
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  const oid = m.headOid(repo, item);
  const found = [
    ...(repo.checks?.[oid] ?? []).map((run) => ({ name: run.name, raw: run.status === "completed" ? run.conclusion : "pending", link: run.details_url ?? "", startedAt: run.started_at, completedAt: run.completed_at, workflow: run.workflow ?? "", description: "" })),
    ...(repo.statuses?.[oid] ?? []).map((one) => ({ name: one.context, raw: one.state, link: one.target_url ?? "", startedAt: one.created_at, completedAt: one.created_at, workflow: "", description: one.description ?? "" })),
  ].map((check) => ({ ...check, bucket: BUCKET[check.raw] ?? "pending", state: String(check.raw).toUpperCase(), event: "" }));
  if (!found.length) throw new GhError(`no checks reported on the '${item.pr.headRefName}' branch`);
  const pending = found.some((check) => check.bucket === "pending");
  if (flags.watch && pending) throw new GhError("The stand-in runs no checks, so it cannot wait for pending ones. Set them in the world with the REST check-runs endpoint.");
  // Wie gh: 1 bei Fehlschlag, 8 solange etwas läuft.
  ctx.exit = found.some((check) => check.bucket === "fail" || check.bucket === "cancel") ? 1 : pending ? 8 : 0;
  if (wanted) { ctx.exit = 0; return emitJson(ctx, flags, found.map((check) => pick(wanted, Object.fromEntries(wanted.map((name) => [name, () => check[name]]))))); }
  return rows(found.map((check) => [check.name, check.bucket, "0", check.link, check.description]));
};

const merge = (ctx, { flags, positionals }) => {
  const methods = ["merge", "squash", "rebase"].filter((method) => flags[method]);
  if (methods.length !== 1) throw new GhError(methods.length ? "only one of --merge, --rebase, or --squash can be enabled" : "--merge, --rebase, or --squash required when not running interactively");
  if (flags.auto || flags["disable-auto"]) throw new GhError("The stand-in does not support auto-merge.");
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (item.pr.merged) throw new GhError(`! Pull request ${m.fullName(repo)}#${item.number} was already merged`);
  if (item.state !== "OPEN") throw new GhError(`! Pull request ${m.fullName(repo)}#${item.number} is closed and cannot be merged`);
  if (item.pr.isDraft) throw new GhError("GraphQL: Pull Request is still a draft (mergePullRequest)");
  const [method] = methods;
  const branch = item.pr.headRefName;
  try {
    m.mergePull(ctx, repo, item, { method, headline: flags.subject, body: flags.body, expectedHead: flags["match-head-commit"] });
  } catch (error) {
    if (!(error instanceof m.ApiError)) throw error;
    throw new GhError(error.message === "Pull Request is not mergeable" ? `X Pull request ${m.fullName(repo)}#${item.number} is not mergeable: the merge commit cannot be cleanly created.` : `GraphQL: ${error.message} (mergePullRequest)`);
  }
  ctx.save();
  ctx.note(`✓ ${{ merge: "Merged", squash: "Squashed and merged", rebase: "Rebased and merged" }[method]} pull request ${m.fullName(repo)}#${item.number} (${item.title})\n`);
  if (flags["delete-branch"]) {
    // Den örtlichen Zweig löscht gh nur, wenn das Repo das des Ordners ist.
    if (!flags.repo && git.repoFromRemotes(ctx.cwd)?.toLowerCase() === m.fullName(repo).toLowerCase() && git.localBranch(ctx.cwd, branch)) git.dropLocalBranch(ctx.cwd, branch, item.pr.baseRefName);
    if (git.headOf(repo, branch)) git.deleteBranch(repo, branch);
    ctx.note(`✓ Deleted remote branch ${branch}\n`);
  }
  return "";
};

const closePull = (ctx, { flags, positionals }) => {
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (item.pr.merged) throw new GhError(`! Pull request ${m.fullName(repo)}#${item.number} can't be closed; it was already merged`);
  if (flags.comment) m.addComment(ctx, repo, item, flags.comment);
  if (!m.closeItem(ctx, repo, item)) return done(ctx, `! Pull request ${m.fullName(repo)}#${item.number} is already closed\n`);
  if (flags["delete-branch"] && git.headOf(repo, item.pr.headRefName)) git.deleteBranch(repo, item.pr.headRefName);
  return done(ctx, `✓ Closed pull request ${m.fullName(repo)}#${item.number} (${item.title})\n`);
};

const reopenPull = (ctx, { flags, positionals }) => {
  const { repo, item } = pullTarget(ctx, flags, positionals[0]);
  if (!m.reopenItem(ctx, repo, item)) return done(ctx, `! Pull request ${m.fullName(repo)}#${item.number} is already open\n`);
  if (flags.comment) m.addComment(ctx, repo, item, flags.comment);
  return done(ctx, `✓ Reopened pull request ${m.fullName(repo)}#${item.number} (${item.title})\n`);
};

const checkout = (ctx, { flags, positionals }) => {
  const { item } = pullTarget(ctx, flags, positionals[0]);
  git.checkoutBranch(ctx.cwd, flags.branch ?? item.pr.headRefName);
  return "";
};

export const pullCommands = {
  view: { usage: "gh pr view [<number> | <url> | <branch>] [flags]", spec: { ...REPO, ...JSON_FLAGS, comments: "b:c", web: "b:w" }, run: view },
  list: { usage: "gh pr list [flags]", spec: { ...REPO, ...JSON_FLAGS, state: "s:s", label: "l:l", assignee: "s:a", author: "s:A", base: "s:B", head: "s:H", draft: "b:d", search: "s:S", limit: "s:L" }, run: list },
  create: { write: true, usage: "gh pr create [flags]", spec: { ...REPO, title: "s:t", body: "s:b", "body-file": "s:F", base: "s:B", head: "s:H", draft: "b:d", fill: "b:f", "fill-first": "b", label: "l:l", assignee: "l:a", reviewer: "l:r", milestone: "s:m", project: "v:p" }, run: create },
  edit: { write: true, usage: "gh pr edit [<number> | <url> | <branch>] [flags]", spec: { ...REPO, ...EDIT_FLAGS, base: "s:B", "add-reviewer": "l", "remove-reviewer": "l" }, run: edit },
  comment: { write: true, usage: "gh pr comment [<number> | <url> | <branch>] [flags]", spec: { ...REPO, ...COMMENT_FLAGS }, run: (ctx, { flags, positionals }) => commentOn(ctx, pullTarget(ctx, flags, positionals[0]), flags) },
  review: { write: true, usage: "gh pr review [<number> | <url> | <branch>] [flags]", spec: { ...REPO, approve: "b:a", "request-changes": "b:r", comment: "b:c", body: "s:b", "body-file": "s:F" }, run: review },
  ready: { write: true, usage: "gh pr ready [<number> | <url> | <branch>] [flags]", spec: { ...REPO, undo: "b" }, run: ready },
  diff: { usage: "gh pr diff [<number> | <url> | <branch>] [flags]", spec: { ...REPO, "name-only": "b", color: "s", patch: "b" }, run: diff },
  checks: { usage: "gh pr checks [<number> | <url> | <branch>] [flags]", spec: { ...REPO, ...JSON_FLAGS, watch: "b", required: "b", "fail-fast": "b", interval: "s:i" }, run: checks },
  merge: { write: true, usage: "gh pr merge [<number> | <url> | <branch>] [flags]", spec: { ...REPO, merge: "b:m", squash: "b:s", rebase: "b:r", "delete-branch": "b:d", "match-head-commit": "s", subject: "s:t", body: "s:b", "body-file": "s:F", auto: "b", "disable-auto": "b", admin: "b" }, run: merge },
  close: { write: true, usage: "gh pr close {<number> | <url> | <branch>} [flags]", spec: { ...REPO, comment: "s:c", "delete-branch": "b:d" }, run: closePull },
  reopen: { write: true, usage: "gh pr reopen {<number> | <url> | <branch>} [flags]", spec: { ...REPO, comment: "s:c" }, run: reopenPull },
  checkout: { write: true, usage: "gh pr checkout {<number> | <url> | <branch>} [flags]", spec: { ...REPO, branch: "s:b" }, run: checkout },
};
