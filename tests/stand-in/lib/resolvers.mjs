// Wie jedes Feld des Schemas aus dem Stand beantwortet wird. Ein Objekt ist { __t: Typ, … die Teile des Stands }.
import * as m from "./model.mjs";
import { matches, parseTerm, search, terms } from "./search.mjs";

const { ApiError, notFound, git } = m;

// ── Seitenfolgen ────────────────────────────────────────────────────────────
const cursorOf = (position) => Buffer.from(String(position)).toString("base64").replace(/=+$/u, "");
function positionOf(cursor) {
  const position = Number(Buffer.from(String(cursor), "base64").toString());
  if (!Number.isInteger(position)) throw new ApiError(`\`${cursor}\` does not appear to be a valid cursor.`, { type: "INVALID_CURSOR_ARGUMENTS" });
  return position;
}
/** Wie GitHub: ohne first oder last keine Antwort, höchstens hundert je Seite. */
export function connection(name, list, args, field) {
  if (args.first == null && args.last == null) throw new ApiError(`You must provide a \`first\` or \`last\` value to properly paginate the \`${field}\` connection.`, { type: "MISSING_PAGINATION_BOUNDARIES" });
  for (const key of ["first", "last"]) {
    if (args[key] > 100) throw new ApiError(`Requesting ${args[key]} records on the \`${field}\` connection exceeds the \`${key}\` limit of 100 records.`, { type: "EXCESSIVE_PAGINATION" });
    if (args[key] < 0) throw new ApiError(`\`${key}\` on the \`${field}\` connection cannot be less than zero.`, { type: "EXCESSIVE_PAGINATION" });
  }
  let start = Math.min(Math.max(args.after ? positionOf(args.after) : 0, 0), list.length);
  let end = Math.max(Math.min(args.before ? positionOf(args.before) - 1 : list.length, list.length), start);
  if (args.first != null) end = Math.min(end, start + args.first);
  if (args.last != null) start = Math.max(start, end - args.last);
  const nodes = list.slice(start, end);
  return {
    __t: `${name}Connection`, nodes, totalCount: list.length, edges: nodes.map((node, index) => ({ __t: `${name}Edge`, node, cursor: cursorOf(start + index + 1) })),
    pageInfo: { __t: "PageInfo", hasNextPage: end < list.length, hasPreviousPage: start > 0, startCursor: nodes.length ? cursorOf(start + 1) : null, endCursor: nodes.length ? cursorOf(end) : null },
  };
}
const ordered = (list, orderBy, key) => {
  const sorted = [...list].sort((a, b) => String(key(a)).localeCompare(String(key(b)), "en", { numeric: true }));
  return orderBy?.direction === "DESC" ? sorted.reverse() : sorted;
};

// ── Objekte ─────────────────────────────────────────────────────────────────
export function actor(env, login) {
  if (!login) return null;
  const account = m.accountOf(env.state, login);
  if (account) return { __t: account.type === "Bot" ? "Bot" : "User", account, login: account.login };
  const org = m.orgOf(env.state, login);
  if (org) return { __t: "Organization", account: org, login: org.login };
  return { __t: "User", account: { id: `U_${login}`, databaseId: 0, createdAt: "2020-01-01T00:00:00Z" }, login };
}
export const wrapRepo = (repo) => (repo ? { __t: "Repository", repo } : null);
export const wrapItem = (repo, item) => (item ? { __t: item.kind, repo, item } : null);
const wrapRef = (env, ref) => { const found = m.resolveRef(env, ref); return found ? wrapItem(found.repo, found.item) : null; };
export const wrapComment = (repo, item, comment) => ({ __t: "IssueComment", repo, item, comment });
const wrapLabel = (repo, label) => ({ __t: "Label", repo, label });
const wrapMilestone = (repo, milestone) => (milestone ? { __t: "Milestone", repo, milestone } : null);
export const wrapProject = (project) => (project ? { __t: "ProjectV2", project } : null);
export const wrapField = (project, field) => ({ __t: field.dataType === "SINGLE_SELECT" ? "ProjectV2SingleSelectField" : field.dataType === "ITERATION" ? "ProjectV2IterationField" : "ProjectV2Field", project, field });
export const wrapEntry = (project, entry) => ({ __t: "ProjectV2Item", project, entry });
const wrapReview = (repo, item, review) => ({ __t: "PullRequestReview", repo, item, review });
export const wrapThread = (repo, item, thread) => ({ __t: "PullRequestReviewThread", repo, item, thread });
export const wrapReviewComment = (repo, item, thread, comment) => ({ __t: "PullRequestReviewComment", repo, item, thread, comment });
const wrapCommit = (repo, oid) => (oid ? { __t: "Commit", repo, oid } : null);
const wrapBranch = (repo, branch) => (git.headOf(repo, branch) ? { __t: "Ref", repo, branch } : null);
const wrapEdit = (env, edit) => ({ __t: "UserContentEdit", ...edit, createdAt: edit.editedAt, updatedAt: edit.editedAt, editor: actor(env, edit.editor), deletedAt: null, deletedBy: null });
const wrapOption = (option) => ({ __t: "ProjectV2SingleSelectFieldOption", ...option, nameHTML: option.name, descriptionHTML: option.description });

const path = (env, url) => url.replace(`https://${env.state.host}`, "");
const byDates = (list) => list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** Wer für ein Repo was ist. */
export function association(env, repo, login) {
  if (repo.owner.toLowerCase() === String(login).toLowerCase()) return "OWNER";
  const org = m.orgOf(env.state, repo.owner);
  if (org?.members?.some((member) => member.toLowerCase() === String(login).toLowerCase())) return "MEMBER";
  return ["admin", "maintain", "write", "triage"].includes(m.permissionOf(repo, login)) ? "COLLABORATOR" : "NONE";
}

/** Ein Repo, das das Konto nicht sehen darf, gibt es für es nicht. */
export function visibleRepo(env, name) {
  const repo = m.demandRepo(env, name);
  if (m.permissionOf(repo, env.viewer) === "none") throw notFound(`Could not resolve to a Repository with the name '${name}'.`);
  return repo;
}

/** Jede Kennung im Stand. Gebaut erst, wenn jemand nach einer fragt. */
export function nodeById(env, id) {
  const state = env.state;
  for (const [login, account] of Object.entries(state.accounts)) if (account.id === id) return actor(env, login);
  for (const [login, org] of Object.entries(state.orgs ?? {})) if (org.id === id) return actor(env, login);
  for (const project of state.projects) {
    if (project.id === id) return wrapProject(project);
    const field = project.fields.find((one) => one.id === id);
    if (field) return wrapField(project, field);
    const entry = project.items.find((one) => one.id === id);
    if (entry) return wrapEntry(project, entry);
    const draft = project.items.find((one) => one.draft?.id === id);
    if (draft) return { __t: "DraftIssue", entry: draft };
  }
  for (const repo of Object.values(state.repos)) {
    if (m.permissionOf(repo, env.viewer) === "none") continue;
    if (repo.id === id) return wrapRepo(repo);
    const label = repo.labels.find((one) => one.id === id);
    if (label) return wrapLabel(repo, label);
    const milestone = repo.milestones.find((one) => one.id === id);
    if (milestone) return wrapMilestone(repo, milestone);
    for (const item of Object.values(repo.items)) {
      if (item.id === id) return wrapItem(repo, item);
      const comment = item.comments.find((one) => one.id === id);
      if (comment) return wrapComment(repo, item, comment);
      const review = item.pr?.reviews.find((one) => one.id === id);
      if (review) return wrapReview(repo, item, review);
      for (const thread of item.pr?.threads ?? []) {
        if (thread.id === id) return wrapThread(repo, item, thread);
        const reply = thread.comments.find((one) => one.id === id);
        if (reply) return wrapReviewComment(repo, item, thread, reply);
      }
    }
  }
  return null;
}
export function demandNode(env, id, ...types) {
  const node = nodeById(env, id);
  if (!node || (types.length && !types.includes(node.__t))) throw notFound(`Could not resolve to a node with the global id of '${id}'.`);
  return node;
}

// ── Konten und Organisationen ───────────────────────────────────────────────
const actorFields = (env) => ({
  id: (s) => s.account.id, databaseId: (s) => s.account.databaseId, login: (s) => s.login, name: (s) => s.account.name ?? null, email: (s) => s.account.email ?? "",
  bio: () => "", createdAt: (s) => s.account.createdAt ?? "2020-01-01T00:00:00Z", isViewer: (s, a, e) => s.login === e.viewer,
  url: (s, a, e) => `https://${e.state.host}/${s.login}`, resourcePath: (s) => `/${s.login}`, avatarUrl: (s) => `https://avatars.githubusercontent.com/u/${s.account.databaseId}?v=4`,
});
const ownerFields = {
  repository: (s, args, env) => visibleRepo(env, `${s.login}/${args.name}`) && wrapRepo(m.findRepo(env, `${s.login}/${args.name}`)),
  repositories: (s, args, env) => connection("Repository", Object.values(env.state.repos).filter((repo) => repo.owner.toLowerCase() === s.login.toLowerCase() && m.permissionOf(repo, env.viewer) !== "none").map(wrapRepo), args, "repositories"),
  projectV2: (s, args, env) => wrapProject(m.demandProject(env, s.login, args.number)),
  projectsV2: (s, args, env) => connection("ProjectV2", projectList(env, m.projectsOfOwner(env, s.login), args), args, "projectsV2"),
};
function projectList(env, projects, args) {
  const wanted = String(args.query ?? "").toLowerCase().trim();
  const found = projects.filter((project) => !wanted || project.title.toLowerCase().includes(wanted.replace(/^is:open\s*/u, "")) || wanted === "is:open");
  const key = { TITLE: (p) => p.title, NUMBER: (p) => p.number, UPDATED_AT: (p) => p.updatedAt, CREATED_AT: (p) => p.createdAt }[args.orderBy?.field ?? "NUMBER"];
  return ordered(found, args.orderBy, key).map(wrapProject);
}

// ── Karten und Pull Requests ────────────────────────────────────────────────
const commentList = (s, orderBy) => (orderBy ? ordered(s.item.comments, orderBy, (c) => c.updatedAt) : s.item.comments).map((comment) => wrapComment(s.repo, s.item, comment));
const labelList = (repo, item, orderBy) => ordered(m.labelsOf(repo, item), orderBy, (label) => (orderBy?.field === "CREATED_AT" ? label.databaseId : label.name.toLowerCase()));
const issueRefs = (env, refs) => refs.map((ref) => wrapRef(env, ref)).filter(Boolean);
const dependency = (env, s) => {
  const blocked = issueRefs(env, s.item.blockedBy ?? []);
  const blocking = m.blockingOf(env, s.repo, s.item).map((found) => wrapItem(found.repo, found.item));
  return { blocked, blocking };
};

export const issueFieldsOf = (env, owner) => m.orgOf(env.state, owner)?.issueFields ?? [];
const issueFieldType = { DATE: "IssueFieldDate", NUMBER: "IssueFieldNumber", SINGLE_SELECT: "IssueFieldSingleSelect", TEXT: "IssueFieldText" };
const wrapIssueField = (field) => ({ __t: issueFieldType[field.dataType], ...field });

const eventTypeName = (type) => type.replace(/([a-z0-9])([A-Z])/gu, "$1_$2").toUpperCase();
function timeline(s, args, env) {
  const events = s.item.timeline.map((ev) => ({ __t: ev.type, repo: s.repo, item: s.item, ev }));
  const comments = s.item.comments.map((comment) => wrapComment(s.repo, s.item, comment));
  const extra = s.item.pr ? [...m.submittedReviews(s.item).map((review) => wrapReview(s.repo, s.item, review)), ...m.pullCommits(s.repo, s.item).map((commit) => ({ __t: "PullRequestCommit", repo: s.repo, item: s.item, commit }))] : [];
  const date = (node) => node.ev?.createdAt ?? node.comment?.createdAt ?? node.review?.submittedAt ?? node.commit?.committedDate;
  let list = [...events, ...comments, ...extra].sort((a, b) => date(a).localeCompare(date(b)));
  if (args.itemTypes) list = list.filter((node) => args.itemTypes.includes(eventTypeName(node.__t)));
  if (args.since) list = list.filter((node) => date(node) >= args.since);
  if (args.skip) list = list.slice(args.skip);
  return connection(s.item.pr ? "PullRequestTimelineItems" : "IssueTimelineItems", list, args, "timelineItems");
}

const itemFields = {
  id: (s) => s.item.id, databaseId: (s) => s.item.databaseId, fullDatabaseId: (s) => String(s.item.databaseId), number: (s) => s.item.number,
  title: (s) => s.item.title, body: (s) => s.item.body, bodyText: (s) => s.item.body,
  url: (s, a, env) => m.itemUrl(env, s.repo, s.item), resourcePath: (s, a, env) => path(env, m.itemUrl(env, s.repo, s.item)),
  createdAt: (s) => s.item.createdAt, updatedAt: (s) => s.item.updatedAt, publishedAt: (s) => s.item.createdAt, closedAt: (s) => s.item.closedAt, closed: (s) => s.item.state !== "OPEN",
  author: (s, a, env) => actor(env, s.item.author), editor: (s, a, env) => actor(env, s.item.editor), lastEditedAt: (s) => s.item.lastEditedAt, includesCreatedEdit: (s) => s.item.edits.length > 0,
  authorAssociation: (s, a, env) => association(env, s.repo, s.item.author), viewerDidAuthor: (s, a, env) => s.item.author === env.viewer,
  viewerCanUpdate: (s, a, env) => s.item.author === env.viewer || ["admin", "maintain", "write"].includes(m.permissionOf(s.repo, env.viewer)), locked: () => false,
  repository: (s) => wrapRepo(s.repo), milestone: (s) => wrapMilestone(s.repo, s.repo.milestones.find((one) => one.id === s.item.milestone)),
  assignees: (s, args, env) => connection("User", s.item.assignees.map((login) => actor(env, login)), args, "assignees"),
  labels: (s, args) => connection("Label", labelList(s.repo, s.item, args.orderBy).map((label) => wrapLabel(s.repo, label)), args, "labels"),
  comments: (s, args) => connection("IssueComment", commentList(s, args.orderBy), args, "comments"),
  userContentEdits: (s, args, env) => connection("UserContentEdit", [...s.item.edits].reverse().map((edit) => wrapEdit(env, edit)), args, "userContentEdits"),
  timelineItems: timeline,
  projectItems: (s, args, env) => connection("ProjectV2Item", m.placesOf(env, s.repo, s.item).map((place) => wrapEntry(place.project, place.item)), args, "projectItems"),
  projectsV2: (s, args, env) => connection("ProjectV2", projectList(env, m.placesOf(env, s.repo, s.item).map((place) => place.project), args), args, "projectsV2"),
  projectV2: (s, args, env) => wrapProject(m.demandProject(env, s.repo.owner, args.number)),
};

const Issue = {
  ...itemFields,
  state: (s) => s.item.state, stateReason: (s) => s.item.stateReason, isPinned: () => false,
  issueType: (s) => (s.item.issueType ? { __t: "IssueType", id: `IT_${s.item.issueType}`, name: s.item.issueType } : null),
  parent: (s, a, env) => wrapRef(env, s.item.parent),
  subIssues: (s, args, env) => connection("Issue", issueRefs(env, s.item.subIssues ?? []), args, "subIssues"),
  subIssuesSummary: (s, a, env) => {
    const list = issueRefs(env, s.item.subIssues ?? []);
    const completed = list.filter((sub) => sub.item.state === "CLOSED").length;
    return { __t: "SubIssuesSummary", total: list.length, completed, percentCompleted: list.length ? Math.floor((completed * 100) / list.length) : 0 };
  },
  blockedBy: (s, args, env) => connection("Issue", dependency(env, s).blocked, args, "blockedBy"),
  blocking: (s, args, env) => connection("Issue", dependency(env, s).blocking, args, "blocking"),
  issueDependenciesSummary: (s, a, env) => {
    const { blocked, blocking } = dependency(env, s);
    const open = (list) => list.filter((one) => one.item.state === "OPEN").length;
    return { __t: "IssueDependenciesSummary", blockedBy: open(blocked), totalBlockedBy: blocked.length, blocking: open(blocking), totalBlocking: blocking.length };
  },
  issueFieldValues: (s, args, env) => {
    const fields = issueFieldsOf(env, s.repo.owner);
    const values = (s.item.fieldValues ?? []).map((entry) => {
      const field = fields.find((one) => one.id === entry.fieldId);
      return field && { __t: `${issueFieldType[field.dataType]}Value`, id: `IFV_${s.item.databaseId}_${field.id}`, value: entry.value, name: entry.value, optionId: entry.optionId ?? null, field: wrapIssueField(field) };
    }).filter(Boolean);
    return connection("IssueFieldValue", values, args, "issueFieldValues");
  },
  closedByPullRequestsReferences: (s, args, env) => {
    const pulls = m.itemsOf(s.repo).filter((item) => item.pr && (args.includeClosedPrs || item.state === "OPEN" || item.pr.merged) && m.closingIssues(env, s.repo, item).some((found) => found.item === s.item));
    return connection("PullRequest", pulls.map((item) => wrapItem(s.repo, item)), args, "closedByPullRequestsReferences");
  },
  linkedBranches: (s, args) => connection("LinkedBranch", (s.item.linkedBranches ?? []).map((one) => ({ __t: "LinkedBranch", id: one.id, ref: wrapBranch(s.repo, one.name) })), args, "linkedBranches"),
};

const changed = (s) => (s.cache ??= m.changedFiles(s.repo, s.item));
function rollup(repo, oid) {
  const runs = repo.checks?.[oid] ?? [];
  const statuses = repo.statuses?.[oid] ?? [];
  if (!runs.length && !statuses.length) return null;
  const failed = runs.some((run) => ["failure", "timed_out", "cancelled", "action_required", "startup_failure"].includes(run.conclusion)) || statuses.some((one) => ["failure", "error"].includes(one.state));
  const pending = runs.some((run) => run.status !== "completed") || statuses.some((one) => one.state === "pending");
  const contexts = [
    ...runs.map((run) => ({ __t: "CheckRun", id: `CR_${run.id}`, name: run.name, status: run.status.toUpperCase(), conclusion: run.conclusion?.toUpperCase() ?? null, detailsUrl: run.details_url ?? null, startedAt: run.started_at, completedAt: run.completed_at })),
    ...statuses.map((one) => ({ __t: "StatusContext", id: `SC_${one.id}`, context: one.context, state: one.state.toUpperCase(), targetUrl: one.target_url ?? null, description: one.description ?? null, createdAt: one.created_at })),
  ];
  return { __t: "StatusCheckRollup", state: failed ? "FAILURE" : pending ? "PENDING" : "SUCCESS", list: contexts };
}
export function mergeStateOf(s) {
  if (s.item.state !== "OPEN") return "UNKNOWN";
  if (s.item.pr.isDraft) return "DRAFT";
  const mergeable = m.mergeableOf(s.repo, s.item);
  if (mergeable === "CONFLICTING") return "DIRTY";
  if (m.reviewDecision(s.item) === "CHANGES_REQUESTED") return "BLOCKED";
  const checks = rollup(s.repo, m.headOid(s.repo, s.item));
  return checks && checks.state !== "SUCCESS" ? "UNSTABLE" : "CLEAN";
}

const PullRequest = {
  ...itemFields,
  state: (s) => (s.item.pr.merged ? "MERGED" : s.item.state), mergedAt: (s) => s.item.pr.mergedAt, merged: (s) => s.item.pr.merged, isDraft: (s) => s.item.pr.isDraft,
  headRepository: (s) => wrapRepo(s.repo), headRepositoryOwner: (s, a, env) => actor(env, s.repo.owner), baseRepository: (s) => wrapRepo(s.repo), isCrossRepository: () => false,
  headRefName: (s) => s.item.pr.headRefName, headRefOid: (s) => m.headOid(s.repo, s.item), baseRefName: (s) => s.item.pr.baseRefName, baseRefOid: (s) => m.baseOid(s.repo, s.item),
  headRef: (s) => wrapBranch(s.repo, s.item.pr.headRefName), baseRef: (s) => wrapBranch(s.repo, s.item.pr.baseRefName),
  additions: (s) => changed(s).reduce((sum, file) => sum + file.additions, 0), deletions: (s) => changed(s).reduce((sum, file) => sum + file.deletions, 0), changedFiles: (s) => changed(s).length,
  mergeable: (s) => m.mergeableOf(s.repo, s.item), mergeStateStatus: mergeStateOf, canBeRebased: (s) => m.mergeableOf(s.repo, s.item) === "MERGEABLE", maintainerCanModify: () => false,
  mergeCommit: (s) => wrapCommit(s.repo, s.item.pr.mergeCommit), potentialMergeCommit: () => null, mergedBy: (s, a, env) => actor(env, s.item.pr.mergedBy),
  reviewDecision: (s) => m.reviewDecision(s.item),
  reviews: (s, args) => connection("PullRequestReview", m.submittedReviews(s.item).filter((review) => (!args.states || args.states.includes(review.state)) && (!args.author || review.author === args.author)).map((review) => wrapReview(s.repo, s.item, review)), args, "reviews"),
  latestReviews: (s, args) => connection("PullRequestReview", m.latestReviews(s.item).map((review) => wrapReview(s.repo, s.item, review)), args, "latestReviews"),
  latestOpinionatedReviews: (s, args) => connection("PullRequestReview", m.latestReviews(s.item).filter((review) => review.state !== "COMMENTED").map((review) => wrapReview(s.repo, s.item, review)), args, "latestOpinionatedReviews"),
  reviewThreads: (s, args) => connection("PullRequestReviewThread", s.item.pr.threads.map((thread) => wrapThread(s.repo, s.item, thread)), args, "reviewThreads"),
  reviewRequests: (s, args, env) => connection("ReviewRequest", (s.item.pr.reviewRequests ?? []).map((login) => ({ __t: "ReviewRequest", id: `RR_${s.item.databaseId}_${login}`, requestedReviewer: actor(env, login), asCodeOwner: false })), args, "reviewRequests"),
  commits: (s, args) => connection("PullRequestCommit", m.pullCommits(s.repo, s.item).map((commit) => ({ __t: "PullRequestCommit", repo: s.repo, item: s.item, commit })), args, "commits"),
  files: (s, args) => connection("PullRequestChangedFile", changed(s).map((file) => ({ __t: "PullRequestChangedFile", ...file })), args, "files"),
  closingIssuesReferences: (s, args, env) => connection("Issue", m.closingIssues(env, s.repo, s.item).map((found) => wrapItem(found.repo, found.item)), args, "closingIssuesReferences"),
  statusCheckRollup: (s) => rollup(s.repo, m.headOid(s.repo, s.item)), autoMergeRequest: () => null,
};

const commitData = (s) => (s.info ??= git.commitInfo(s.repo, s.oid));
const gitActor = (env, name, email, date) => ({ __t: "GitActor", name, email, date, user: m.accountOf(env.state, name) ? actor(env, name) : null });
const headline = (s) => commitData(s).message.split("\n")[0];

// ── Boards ──────────────────────────────────────────────────────────────────
const contentOf = (env, entry) => (entry.ref ? m.resolveRef(env, entry.ref) : null);
export function fieldValue(env, project, entry, field) {
  const content = contentOf(env, entry);
  const base = { id: `PVTFV_${entry.databaseId}_${field.databaseId}`, project, entry, fieldData: field, createdAt: entry.updatedAt, updatedAt: entry.updatedAt };
  const value = (type, extra) => ({ __t: `ProjectV2ItemField${type}Value`, ...base, ...extra });
  if (field.dataType === "TITLE") return value("Text", { text: content?.item.title ?? entry.draft?.title ?? "" });
  if (field.dataType === "ASSIGNEES") { const logins = content?.item.assignees ?? entry.draft?.assignees ?? []; return logins.length ? value("User", { logins }) : null; }
  if (field.dataType === "LABELS") return content?.item.labels.length ? value("Label", { content }) : null;
  if (field.dataType === "REPOSITORY") return content ? value("Repository", { content }) : null;
  if (field.dataType === "MILESTONE") return content?.item.milestone ? value("Milestone", { content }) : null;
  const stored = entry.values[field.id];
  if (!stored) return null;
  if (stored.singleSelectOptionId !== undefined) {
    const option = field.options.find((one) => one.id === stored.singleSelectOptionId);
    return option ? value("SingleSelect", { optionId: option.id, name: option.name, nameHTML: option.name, color: option.color, description: option.description, descriptionHTML: option.description }) : null;
  }
  if (stored.text !== undefined) return value("Text", { text: stored.text });
  if (stored.number !== undefined) return value("Number", { number: stored.number });
  return stored.date !== undefined ? value("Date", { date: stored.date }) : null;
}
const valueFields = { field: (s) => wrapField(s.project, s.fieldData), item: (s) => wrapEntry(s.project, s.entry), creator: (s, a, env) => actor(env, s.entry.creator) };

/** Die Filtersprache der Boards: status:, is:, label:, assignee:, no:, Feldnamen und Suchwörter. */
export function boardFilter(env, project, query) {
  const parsed = terms(query).map(parseTerm);
  const lower = (value) => String(value ?? "").toLowerCase();
  return (entry) => {
    const content = contentOf(env, entry);
    const title = content?.item.title ?? entry.draft?.title ?? "";
    const valueOf = (name) => {
      const field = project.fields.find((one) => lower(one.name).replace(/\s+/gu, "-") === name.replace(/\s+/gu, "-"));
      const found = field && fieldValue(env, project, entry, field);
      return { field, text: found ? String(found.name ?? found.text ?? found.number ?? found.date ?? "") : "" };
    };
    return parsed.every(({ negate, key, values }) => {
      const hit = values.some((value) => {
        if (!key) return lower(title).includes(lower(value));
        if (key === "no") { const found = valueOf(lower(value)); return value === "assignee" ? !(content?.item.assignees ?? []).length : value === "label" ? !(content?.item.labels ?? []).length : Boolean(found.field) && !found.text; }
        const custom = valueOf(key);
        if (custom.field?.options || (custom.field && ["TEXT", "NUMBER", "DATE"].includes(custom.field.dataType))) return lower(custom.text) === lower(value);
        if (key === "is" && value === "draft" && !content) return true;
        return content ? matches(env, content.repo, content.item, `${key}:"${value}"`) : false;
      });
      return hit !== negate;
    });
  };
}

const WORKFLOWS = ["Item added to project", "Item closed", "Pull request linked to issue", "Pull request merged", "Auto-close issue", "Auto-add sub-issues to project"];
const workflowsOf = (project) => WORKFLOWS.map((name, index) => ({ __t: "ProjectV2Workflow", id: `PWF_${project.databaseId}_${index + 1}`, number: index + 1, name, enabled: name === "Auto-add sub-issues to project" && project.autoAddSubIssues }));

const hourFromNow = () => new Date((Math.floor(Date.now() / 3600000) + 1) * 3600000).toISOString().replace(/\.\d{3}Z$/u, "Z");
export function rateOf(env, kind) {
  const limit = kind === "search" ? 30 : 5000;
  const used = env.state.rate?.[kind] ?? 0;
  return { limit, used, remaining: Math.max(limit - used, 0), reset: Math.floor(Date.parse(hourFromNow()) / 1000), resetAt: hourFromNow() };
}

const eventFields = { id: (s) => s.ev.id, createdAt: (s) => s.ev.createdAt, actor: (s, a, env) => actor(env, s.ev.actor) };
const projectById = (env, id) => wrapProject(env.state.projects.find((one) => one.id === id));
const commentFields = {
  url: (s, a, env) => m.commentUrl(env, s.repo, s.item, s.comment), resourcePath: (s, a, env) => path(env, m.commentUrl(env, s.repo, s.item, s.comment)),
  id: (s) => s.comment.id, databaseId: (s) => s.comment.databaseId, fullDatabaseId: (s) => String(s.comment.databaseId), body: (s) => s.comment.body, bodyText: (s) => s.comment.body,
  author: (s, a, env) => actor(env, s.comment.author), authorAssociation: (s, a, env) => association(env, s.repo, s.comment.author),
  createdAt: (s) => s.comment.createdAt, updatedAt: (s) => s.comment.updatedAt, publishedAt: (s) => s.comment.createdAt,
  lastEditedAt: (s) => s.comment.lastEditedAt, editor: (s, a, env) => actor(env, s.comment.editor), includesCreatedEdit: (s) => (s.comment.edits?.length ?? 0) > 0,
  viewerDidAuthor: (s, a, env) => s.comment.author === env.viewer, viewerCanUpdate: (s, a, env) => s.comment.author === env.viewer || m.permissionOf(s.repo, env.viewer) === "admin",
  userContentEdits: (s, args, env) => connection("UserContentEdit", [...(s.comment.edits ?? [])].reverse().map((edit) => wrapEdit(env, edit)), args, "userContentEdits"),
  isMinimized: () => false, minimizedReason: () => null, repository: (s) => wrapRepo(s.repo),
};

export const resolvers = {
  Query: {
    viewer: (s, a, env) => actor(env, env.viewer),
    repository: (s, args, env) => wrapRepo(visibleRepo(env, `${args.owner}/${args.name}`)),
    repositoryOwner: (s, args, env) => (m.ownerExists(env, args.login) ? actor(env, args.login) : null),
    organization: (s, args, env) => {
      if (!m.orgOf(env.state, args.login)) throw notFound(`Could not resolve to an Organization with the login of '${args.login}'.`);
      return actor(env, args.login);
    },
    user: (s, args, env) => {
      if (!m.accountOf(env.state, args.login)) throw notFound(`Could not resolve to a User with the login of '${args.login}'.`);
      return actor(env, args.login);
    },
    node: (s, args, env) => demandNode(env, args.id),
    nodes: (s, args, env) => args.ids.map((id) => demandNode(env, id)),
    resource: (s, args, env) => {
      const match = /github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)$/u.exec(args.url);
      const repo = match && m.findRepo(env, match[1]);
      return repo ? wrapItem(repo, m.findItem(repo, match[2])) : null;
    },
    rateLimit: (s, a, env) => ({ __t: "RateLimit", cost: 1, nodeCount: 0, ...rateOf(env, "graphql") }),
    search: (s, args, env) => {
      if (!["ISSUE", "ISSUE_ADVANCED", "REPOSITORY", "USER"].includes(args.type)) throw new ApiError(`The stand-in cannot search for ${args.type}.`);
      const words = terms(args.query).filter((term) => !term.includes(":")).map((term) => term.toLowerCase());
      const list = args.type === "REPOSITORY" ? Object.values(env.state.repos).filter((repo) => m.permissionOf(repo, env.viewer) !== "none" && words.every((word) => m.fullName(repo).toLowerCase().includes(word))).map(wrapRepo)
        : args.type === "USER" ? Object.keys(env.state.accounts).filter((login) => words.every((word) => login.toLowerCase().includes(word))).map((login) => actor(env, login))
          : search(env, args.query).map((found) => wrapItem(found.repo, found.item));
      const page = connection("SearchResultItem", list, args, "search");
      return { ...page, issueCount: args.type.startsWith("ISSUE") ? list.length : 0, repositoryCount: args.type === "REPOSITORY" ? list.length : 0, userCount: args.type === "USER" ? list.length : 0, discussionCount: 0 };
    },
  },
  User: { ...actorFields(), ...ownerFields },
  Organization: { ...actorFields(), ...ownerFields, issueFields: (s, args, env) => connection("IssueFields", issueFieldsOf(env, s.login).map(wrapIssueField), args, "issueFields") },
  Bot: actorFields(),
  Repository: {
    id: (s) => s.repo.id, databaseId: (s) => s.repo.databaseId, name: (s) => s.repo.name, nameWithOwner: (s) => m.fullName(s.repo), owner: (s, a, env) => actor(env, s.repo.owner),
    url: (s, a, env) => m.webUrl(env, s.repo), resourcePath: (s) => `/${m.fullName(s.repo)}`, sshUrl: (s, a, env) => `git@${env.state.host}:${m.fullName(s.repo)}.git`, description: (s) => s.repo.description || null,
    isPrivate: (s) => s.repo.private, isArchived: () => false, isFork: () => false, isEmpty: (s) => !git.branches(s.repo).length, visibility: (s) => (s.repo.private ? "PRIVATE" : "PUBLIC"),
    viewerPermission: (s, a, env) => (m.permissionOf(s.repo, env.viewer) === "none" ? null : m.permissionOf(s.repo, env.viewer).toUpperCase()),
    hasIssuesEnabled: (s) => s.repo.hasIssuesEnabled, hasProjectsEnabled: () => true, createdAt: (s) => s.repo.createdAt, updatedAt: (s) => s.repo.pushedAt, pushedAt: (s) => s.repo.pushedAt,
    mergeCommitAllowed: () => true, squashMergeAllowed: () => true, rebaseMergeAllowed: () => true, deleteBranchOnMerge: () => false, autoMergeAllowed: () => false,
    defaultBranchRef: (s) => wrapBranch(s.repo, s.repo.defaultBranch),
    ref: (s, args) => wrapBranch(s.repo, args.qualifiedName.replace(/^refs\/heads\//u, "")),
    refs: (s, args) => connection("Ref", args.refPrefix === "refs/heads/" ? git.branches(s.repo).filter((name) => !args.query || name.includes(args.query)).map((branch) => ({ __t: "Ref", repo: s.repo, branch })) : [], args, "refs"),
    object: (s, args) => {
      const oid = args.oid ?? args.expression;
      return oid && !String(oid).includes(":") ? wrapCommit(s.repo, git.commitOf(s.repo, oid)) : null;
    },
    issue: (s, args, env) => wrapItem(s.repo, m.demandItem(env, s.repo, args.number, "Issue")),
    pullRequest: (s, args, env) => wrapItem(s.repo, m.demandItem(env, s.repo, args.number, "PullRequest")),
    issueOrPullRequest: (s, args, env) => wrapItem(s.repo, m.demandItem(env, s.repo, args.number)),
    issues: (s, args, env) => {
      const filter = args.filterBy ?? {};
      const states = args.states ?? filter.states;
      const list = m.itemsOf(s.repo).filter((item) => item.kind === "Issue" && (!states || states.includes(item.state))
        && (!args.labels || args.labels.some((name) => m.labelsOf(s.repo, item).some((label) => label.name.toLowerCase() === name.toLowerCase())))
        && (!filter.labels || filter.labels.every((name) => m.labelsOf(s.repo, item).some((label) => label.name.toLowerCase() === name.toLowerCase())))
        && (!filter.assignee || (filter.assignee === "*" ? item.assignees.length : item.assignees.includes(filter.assignee)))
        && (!filter.createdBy || item.author === filter.createdBy) && (!filter.since || item.updatedAt >= filter.since)
        && (!filter.milestone || item.milestone) && (!filter.mentioned || item.body.includes(`@${filter.mentioned}`)));
      const key = { CREATED_AT: (i) => i.number, UPDATED_AT: (i) => i.updatedAt, COMMENTS: (i) => i.comments.length }[args.orderBy?.field ?? "CREATED_AT"];
      return connection("Issue", ordered(list, args.orderBy, key).map((item) => wrapItem(s.repo, item)), args, "issues");
    },
    pullRequests: (s, args) => {
      const list = m.itemsOf(s.repo).filter((item) => item.pr && (!args.states || args.states.includes(item.pr.merged ? "MERGED" : item.state))
        && (!args.headRefName || item.pr.headRefName === args.headRefName) && (!args.baseRefName || item.pr.baseRefName === args.baseRefName)
        && (!args.labels || args.labels.some((name) => m.labelsOf(s.repo, item).some((label) => label.name === name))));
      const key = { CREATED_AT: (i) => i.number, UPDATED_AT: (i) => i.updatedAt }[args.orderBy?.field ?? "CREATED_AT"];
      return connection("PullRequest", ordered(list, args.orderBy, key).map((item) => wrapItem(s.repo, item)), args, "pullRequests");
    },
    labels: (s, args) => {
      const list = s.repo.labels.filter((label) => !args.query || label.name.toLowerCase().includes(args.query.toLowerCase()));
      return connection("Label", ordered(list, args.orderBy, (label) => (args.orderBy?.field === "NAME" ? label.name.toLowerCase() : label.databaseId)).map((label) => wrapLabel(s.repo, label)), args, "labels");
    },
    label: (s, args) => { const label = m.findLabel(s.repo, args.name); return label ? wrapLabel(s.repo, label) : null; },
    milestones: (s, args) => connection("Milestone", s.repo.milestones.filter((one) => (!args.states || args.states.includes(one.state)) && (!args.query || one.title.includes(args.query))).map((one) => wrapMilestone(s.repo, one)), args, "milestones"),
    milestone: (s, args) => wrapMilestone(s.repo, s.repo.milestones.find((one) => one.number === args.number)),
    assignableUsers: (s, args, env) => connection("User", assignable(env, s.repo, args.query), args, "assignableUsers"),
    mentionableUsers: (s, args, env) => connection("User", assignable(env, s.repo, args.query), args, "mentionableUsers"),
    projectV2: (s, args, env) => wrapProject(m.demandProject(env, s.repo.owner, args.number)),
    projectsV2: (s, args, env) => connection("ProjectV2", projectList(env, m.projectsOfRepo(env, s.repo), args), args, "projectsV2"),
  },
  Label: {
    id: (s) => s.label.id, name: (s) => s.label.name, color: (s) => s.label.color, description: (s) => s.label.description || null, isDefault: (s) => s.label.isDefault,
    url: (s, a, env) => `${m.webUrl(env, s.repo)}/labels/${encodeURIComponent(s.label.name)}`, resourcePath: (s) => `/${m.fullName(s.repo)}/labels/${encodeURIComponent(s.label.name)}`,
    createdAt: (s) => s.label.createdAt, updatedAt: (s) => s.label.updatedAt, repository: (s) => wrapRepo(s.repo),
    issues: (s, args) => connection("Issue", m.itemsOf(s.repo).filter((item) => !item.pr && item.labels.includes(s.label.id) && (!args.states || args.states.includes(item.state))).map((item) => wrapItem(s.repo, item)), args, "issues"),
  },
  Milestone: {
    id: (s) => s.milestone.id, number: (s) => s.milestone.number, title: (s) => s.milestone.title, description: (s) => s.milestone.description || null, dueOn: (s) => s.milestone.dueOn, state: (s) => s.milestone.state,
    url: (s, a, env) => `${m.webUrl(env, s.repo)}/milestone/${s.milestone.number}`, resourcePath: (s) => `/${m.fullName(s.repo)}/milestone/${s.milestone.number}`,
    createdAt: (s) => s.milestone.createdAt, updatedAt: (s) => s.milestone.updatedAt, closed: (s) => s.milestone.state === "CLOSED", closedAt: () => null, creator: (s, a, env) => actor(env, s.milestone.author), repository: (s) => wrapRepo(s.repo),
  },
  Issue,
  PullRequest,
  IssueComment: { ...commentFields, issue: (s) => ({ __t: "Issue", repo: s.repo, item: s.item }), pullRequest: (s) => (s.item.pr ? wrapItem(s.repo, s.item) : null) },
  UserContentEdit: {},
  Ref: {
    id: (s) => `REF_${s.repo.databaseId}_${s.branch}`, name: (s) => s.branch, prefix: () => "refs/heads/", target: (s) => wrapCommit(s.repo, git.headOf(s.repo, s.branch)), repository: (s) => wrapRepo(s.repo),
    associatedPullRequests: (s, args) => connection("PullRequest", m.itemsOf(s.repo).filter((item) => item.pr && item.pr.headRefName === s.branch && (!args.states || args.states.includes(item.pr.merged ? "MERGED" : item.state)) && (!args.baseRefName || item.pr.baseRefName === args.baseRefName)).map((item) => wrapItem(s.repo, item)), args, "associatedPullRequests"),
  },
  Commit: {
    id: (s) => `C_${s.oid}`, oid: (s) => s.oid, abbreviatedOid: (s) => s.oid.slice(0, 7), message: (s) => commitData(s).message, messageHeadline: headline,
    messageBody: (s) => commitData(s).message.slice(headline(s).length).trim(), committedDate: (s) => commitData(s).committedDate, authoredDate: (s) => commitData(s).committedDate,
    url: (s, a, env) => `${m.webUrl(env, s.repo)}/commit/${s.oid}`, commitUrl: (s, a, env) => `${m.webUrl(env, s.repo)}/commit/${s.oid}`, resourcePath: (s) => `/${m.fullName(s.repo)}/commit/${s.oid}`,
    author: (s, a, env) => gitActor(env, commitData(s).authorName, commitData(s).authorEmail, commitData(s).committedDate),
    committer: (s, a, env) => gitActor(env, commitData(s).authorName, commitData(s).authorEmail, commitData(s).committedDate),
    repository: (s) => wrapRepo(s.repo), statusCheckRollup: (s) => rollup(s.repo, s.oid),
    parents: (s, args) => connection("Commit", commitData(s).parents.map((oid) => wrapCommit(s.repo, oid)), args, "parents"),
  },
  StatusCheckRollup: { contexts: (s, args) => connection("StatusCheckRollupContext", s.list, args, "contexts") },
  PullRequestReview: {
    id: (s) => s.review.id, databaseId: (s) => s.review.databaseId, fullDatabaseId: (s) => String(s.review.databaseId), body: (s) => s.review.body, bodyText: (s) => s.review.body, state: (s) => s.review.state,
    submittedAt: (s) => s.review.submittedAt, createdAt: (s) => s.review.createdAt, updatedAt: (s) => s.review.updatedAt, publishedAt: (s) => s.review.submittedAt,
    author: (s, a, env) => actor(env, s.review.author), authorAssociation: (s, a, env) => association(env, s.repo, s.review.author), lastEditedAt: () => null, editor: () => null, includesCreatedEdit: () => false,
    viewerDidAuthor: (s, a, env) => s.review.author === env.viewer, userContentEdits: (s, args) => connection("UserContentEdit", [], args, "userContentEdits"), commit: (s) => wrapCommit(s.repo, s.review.commit),
    url: (s, a, env) => `${m.itemUrl(env, s.repo, s.item)}#pullrequestreview-${s.review.databaseId}`, resourcePath: (s, a, env) => path(env, `${m.itemUrl(env, s.repo, s.item)}#pullrequestreview-${s.review.databaseId}`),
    comments: (s, args) => connection("PullRequestReviewComment", s.item.pr.threads.flatMap((thread) => thread.comments.filter((comment) => comment.review === s.review.id).map((comment) => wrapReviewComment(s.repo, s.item, thread, comment))), args, "comments"),
    pullRequest: (s) => wrapItem(s.repo, s.item), repository: (s) => wrapRepo(s.repo),
  },
  PullRequestReviewThread: {
    id: (s) => s.thread.id, isResolved: (s) => s.thread.isResolved, isOutdated: () => false, isCollapsed: (s) => s.thread.isResolved, path: (s) => s.thread.path, line: (s) => s.thread.line, startLine: (s) => s.thread.startLine,
    originalLine: (s) => s.thread.line, originalStartLine: (s) => s.thread.startLine, diffSide: (s) => s.thread.side, startDiffSide: (s) => (s.thread.startLine ? s.thread.side : null), subjectType: (s) => s.thread.subjectType,
    resolvedBy: (s, a, env) => actor(env, s.thread.resolvedBy), viewerCanResolve: (s) => !s.thread.isResolved, viewerCanUnresolve: (s) => s.thread.isResolved, viewerCanReply: () => true,
    comments: (s, args) => connection("PullRequestReviewComment", s.thread.comments.slice(args.skip ?? 0).map((comment) => wrapReviewComment(s.repo, s.item, s.thread, comment)), args, "comments"),
    pullRequest: (s) => wrapItem(s.repo, s.item), repository: (s) => wrapRepo(s.repo),
  },
  PullRequestReviewComment: {
    ...commentFields,
    url: (s, a, env) => `${m.itemUrl(env, s.repo, s.item)}#discussion_r${s.comment.databaseId}`, resourcePath: (s, a, env) => path(env, `${m.itemUrl(env, s.repo, s.item)}#discussion_r${s.comment.databaseId}`),
    path: (s) => s.thread.path, line: (s) => s.thread.line, originalLine: (s) => s.thread.line, startLine: (s) => s.thread.startLine, originalStartLine: (s) => s.thread.startLine, diffHunk: (s) => s.comment.diffHunk ?? "",
    outdated: () => false, state: () => "SUBMITTED", subjectType: (s) => s.thread.subjectType,
    replyTo: (s) => { const parent = s.thread.comments.find((one) => one.id === s.comment.replyTo); return parent ? wrapReviewComment(s.repo, s.item, s.thread, parent) : null; },
    pullRequestReview: (s) => { const review = s.item.pr.reviews.find((one) => one.id === s.comment.review); return review ? wrapReview(s.repo, s.item, review) : null; },
    commit: (s) => wrapCommit(s.repo, s.comment.commit), originalCommit: (s) => wrapCommit(s.repo, s.comment.commit), pullRequest: (s) => wrapItem(s.repo, s.item),
  },
  PullRequestCommit: {
    id: (s) => `PURC_${s.item.databaseId}_${s.commit.oid.slice(0, 12)}`, commit: (s) => wrapCommit(s.repo, s.commit.oid), pullRequest: (s) => wrapItem(s.repo, s.item),
    url: (s, a, env) => `${m.itemUrl(env, s.repo, s.item)}/commits/${s.commit.oid}`, resourcePath: (s, a, env) => path(env, `${m.itemUrl(env, s.repo, s.item)}/commits/${s.commit.oid}`),
  },
  ProjectV2: {
    id: (s) => s.project.id, databaseId: (s) => s.project.databaseId, fullDatabaseId: (s) => String(s.project.databaseId), number: (s) => s.project.number, title: (s) => s.project.title,
    shortDescription: (s) => s.project.shortDescription || null, readme: (s) => s.project.readme || null, public: (s) => s.project.public, closed: (s) => s.project.closed, closedAt: (s) => s.project.closedAt,
    createdAt: (s) => s.project.createdAt, updatedAt: (s) => s.project.updatedAt, url: (s, a, env) => m.projectUrl(env, s.project), resourcePath: (s, a, env) => path(env, m.projectUrl(env, s.project)),
    owner: (s, a, env) => actor(env, s.project.owner), creator: (s, a, env) => actor(env, s.project.creator), viewerCanUpdate: () => true, template: () => false,
    field: (s, args) => { const field = s.project.fields.find((one) => one.name.toLowerCase() === args.name.toLowerCase()); return field ? wrapField(s.project, field) : null; },
    fields: (s, args) => connection("ProjectV2FieldConfiguration", (args.orderBy?.direction === "DESC" ? [...s.project.fields].reverse() : s.project.fields).map((field) => wrapField(s.project, field)), args, "fields"),
    items: (s, args, env) => {
      const list = s.project.items.filter((entry) => !entry.isArchived).filter(boardFilter(env, s.project, args.query));
      return connection("ProjectV2Item", (args.orderBy?.direction === "DESC" ? [...list].reverse() : list).map((entry) => wrapEntry(s.project, entry)), args, "items");
    },
    repositories: (s, args, env) => connection("Repository", s.project.repos.map((name) => wrapRepo(m.findRepo(env, name))).filter(Boolean), args, "repositories"),
    workflows: (s, args) => connection("ProjectV2Workflow", workflowsOf(s.project), args, "workflows"),
    workflow: (s, args) => workflowsOf(s.project).find((one) => one.number === args.number) ?? null,
  },
  ProjectV2Field: fieldResolvers(),
  ProjectV2IterationField: fieldResolvers(),
  ProjectV2SingleSelectField: { ...fieldResolvers(), options: (s, args) => s.field.options.filter((option) => !args.names || args.names.includes(option.name)).map(wrapOption) },
  ProjectV2Item: {
    id: (s) => s.entry.id, databaseId: (s) => s.entry.databaseId, fullDatabaseId: (s) => String(s.entry.databaseId), type: (s) => s.entry.type, isArchived: (s) => s.entry.isArchived,
    createdAt: (s) => s.entry.createdAt, updatedAt: (s) => s.entry.updatedAt, creator: (s, a, env) => actor(env, s.entry.creator), project: (s) => wrapProject(s.project),
    content: (s, a, env) => {
      if (s.entry.draft) return { __t: "DraftIssue", entry: s.entry };
      const found = contentOf(env, s.entry);
      return found && m.permissionOf(found.repo, env.viewer) !== "none" ? wrapItem(found.repo, found.item) : null;
    },
    fieldValueByName: (s, args, env) => {
      const field = s.project.fields.find((one) => one.name.toLowerCase() === args.name.toLowerCase());
      return field ? fieldValue(env, s.project, s.entry, field) : null;
    },
    fieldValues: (s, args, env) => connection("ProjectV2ItemFieldValue", s.project.fields.map((field) => fieldValue(env, s.project, s.entry, field)).filter(Boolean), args, "fieldValues"),
  },
  DraftIssue: {
    id: (s) => s.entry.draft.id, title: (s) => s.entry.draft.title, body: (s) => s.entry.draft.body, bodyText: (s) => s.entry.draft.body, createdAt: (s) => s.entry.createdAt, updatedAt: (s) => s.entry.updatedAt,
    creator: (s, a, env) => actor(env, s.entry.creator), assignees: (s, args, env) => connection("User", s.entry.draft.assignees.map((login) => actor(env, login)), args, "assignees"),
  },
  ProjectV2ItemFieldSingleSelectValue: valueFields,
  ProjectV2ItemFieldTextValue: valueFields,
  ProjectV2ItemFieldNumberValue: valueFields,
  ProjectV2ItemFieldDateValue: valueFields,
  ProjectV2ItemFieldRepositoryValue: { ...valueFields, repository: (s) => wrapRepo(s.content.repo) },
  ProjectV2ItemFieldLabelValue: { ...valueFields, labels: (s, args) => connection("Label", labelList(s.content.repo, s.content.item, null).map((label) => wrapLabel(s.content.repo, label)), args, "labels") },
  ProjectV2ItemFieldUserValue: { ...valueFields, users: (s, args, env) => connection("User", s.logins.map((login) => actor(env, login)), args, "users") },
  ProjectV2ItemFieldMilestoneValue: { ...valueFields, milestone: (s) => wrapMilestone(s.content.repo, s.content.repo.milestones.find((one) => one.id === s.content.item.milestone)) },
  AddedToProjectV2Event: { ...eventFields, project: (s, a, env) => projectById(env, s.ev.project) },
  AssignedEvent: { ...eventFields, assignee: (s, a, env) => actor(env, s.ev.assignee) },
  UnassignedEvent: { ...eventFields, assignee: (s, a, env) => actor(env, s.ev.assignee) },
  BlockedByAddedEvent: { ...eventFields, blockingIssue: (s, a, env) => wrapRef(env, s.ev.blockingIssue) },
  ClosedEvent: { ...eventFields, stateReason: (s) => s.ev.stateReason ?? null, closer: (s, a, env) => wrapRef(env, s.ev.closer) },
  ReopenedEvent: { ...eventFields, stateReason: () => "REOPENED" },
  ConvertToDraftEvent: eventFields,
  ReadyForReviewEvent: eventFields,
  LabeledEvent: { ...eventFields, label: (s) => wrapLabel(s.repo, m.findLabel(s.repo, s.ev.label) ?? { id: `LA_${s.ev.label}`, name: s.ev.label, color: "ededed", description: "" }) },
  UnlabeledEvent: { ...eventFields, label: (s) => wrapLabel(s.repo, m.findLabel(s.repo, s.ev.label) ?? { id: `LA_${s.ev.label}`, name: s.ev.label, color: "ededed", description: "" }) },
  MergedEvent: { ...eventFields, commit: (s) => wrapCommit(s.repo, s.ev.commit), mergeRefName: (s) => s.ev.mergeRefName },
  ParentIssueAddedEvent: { ...eventFields, parent: (s, a, env) => wrapRef(env, s.ev.parent) },
  SubIssueAddedEvent: { ...eventFields, subIssue: (s, a, env) => wrapRef(env, s.ev.subIssue) },
  RenamedTitleEvent: { ...eventFields, previousTitle: (s) => s.ev.previousTitle, currentTitle: (s) => s.ev.currentTitle },
  ProjectV2ItemStatusChangedEvent: { ...eventFields, previousStatus: (s) => s.ev.previousStatus, status: (s) => s.ev.status, project: (s, a, env) => projectById(env, s.ev.project) },
};

function fieldResolvers() {
  return {
    id: (s) => s.field.id, name: (s) => s.field.name, dataType: (s) => s.field.dataType, databaseId: (s) => s.field.databaseId,
    createdAt: (s) => s.project.createdAt, updatedAt: (s) => s.project.updatedAt, project: (s) => wrapProject(s.project),
  };
}

function assignable(env, repo, query) {
  return Object.keys(env.state.accounts).filter((login) => ["admin", "maintain", "write", "triage"].includes(m.permissionOf(repo, login)) && (!query || login.toLowerCase().includes(query.toLowerCase()))).map((login) => actor(env, login));
}
