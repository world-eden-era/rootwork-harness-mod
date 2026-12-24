// Die REST-Wege. Ein unbekannter Weg ist 404 wie bei GitHub, nie eine erfundene Antwort.
import * as git from "./git.mjs";
import * as m from "./model.mjs";
import { actor, association, mergeStateOf, rateOf, visibleRepo } from "./resolvers.mjs";
import { search } from "./search.mjs";

const { ApiError, notFound } = m;
const API = "https://api.github.com";
const DOCS = "https://docs.github.com/rest";

// ── Formen ──────────────────────────────────────────────────────────────────
export function userJson(env, login) {
  if (!login) return null;
  const who = actor(env, login);
  const base = `${API}/users/${login}`;
  return {
    login: who.login, id: who.account.databaseId, node_id: who.account.id, avatar_url: `https://avatars.githubusercontent.com/u/${who.account.databaseId}?v=4`, gravatar_id: "", url: base, html_url: `https://${env.state.host}/${login}`,
    followers_url: `${base}/followers`, following_url: `${base}/following{/other_user}`, gists_url: `${base}/gists{/gist_id}`, starred_url: `${base}/starred{/owner}{/repo}`, subscriptions_url: `${base}/subscriptions`,
    organizations_url: `${base}/orgs`, repos_url: `${base}/repos`, events_url: `${base}/events{/privacy}`, received_events_url: `${base}/received_events`, type: who.__t, user_view_type: "public", site_admin: false,
  };
}
const repoBase = (repo) => `${API}/repos/${m.fullName(repo)}`;
const labelJson = (env, repo, label) => ({ id: label.databaseId, node_id: label.id, url: `${repoBase(repo)}/labels/${encodeURIComponent(label.name)}`, name: label.name, color: label.color, default: label.isDefault, description: label.description || null, archived_at: null, archived_by: null });
const milestoneJson = (env, repo, milestone) => {
  if (!milestone) return null;
  const items = m.itemsOf(repo).filter((item) => item.milestone === milestone.id);
  return {
    url: `${repoBase(repo)}/milestones/${milestone.number}`, html_url: `${m.webUrl(env, repo)}/milestone/${milestone.number}`, labels_url: `${repoBase(repo)}/milestones/${milestone.number}/labels`, id: milestone.databaseId, node_id: milestone.id,
    number: milestone.number, title: milestone.title, description: milestone.description || null, creator: userJson(env, milestone.author), open_issues: items.filter((item) => item.state === "OPEN").length,
    closed_issues: items.filter((item) => item.state !== "OPEN").length, state: milestone.state.toLowerCase(), created_at: milestone.createdAt, updated_at: milestone.updatedAt, due_on: milestone.dueOn, closed_at: null,
  };
};
const reactions = (url) => ({ url: `${url}/reactions`, total_count: 0, "+1": 0, "-1": 0, laugh: 0, hooray: 0, confused: 0, heart: 0, rocket: 0, eyes: 0 });
const labelsOf = (env, repo, item) => m.labelsOf(repo, item).map((label) => labelJson(env, repo, label));
const reason = (value) => (value ? value.toLowerCase() : null);

function dependencies(env, repo, item) {
  const open = (entry) => entry?.item.state === "OPEN";
  const blockedBy = item.blockedBy ?? [];
  const blocking = m.blockingOf(env, repo, item);
  return { blocked_by: blockedBy.filter((ref) => open(m.resolveRef(env, ref))).length, total_blocked_by: blockedBy.length, blocking: blocking.filter(open).length, total_blocking: blocking.length };
}
export function issueJson(env, repo, item) {
  const url = `${repoBase(repo)}/issues/${item.number}`;
  const done = (item.subIssues ?? []).filter((ref) => m.resolveRef(env, ref)?.item.state === "CLOSED").length;
  const total = (item.subIssues ?? []).length;
  return {
    url, repository_url: repoBase(repo), labels_url: `${url}/labels{/name}`, comments_url: `${url}/comments`, events_url: `${url}/events`, html_url: m.itemUrl(env, repo, item), id: item.databaseId, node_id: item.id, number: item.number,
    title: item.title, user: userJson(env, item.author), labels: labelsOf(env, repo, item), state: item.state.toLowerCase(), locked: false, assignees: item.assignees.map((login) => userJson(env, login)),
    milestone: milestoneJson(env, repo, repo.milestones.find((one) => one.id === item.milestone)), comments: item.comments.length, created_at: item.createdAt, updated_at: item.updatedAt, closed_at: item.closedAt, assignee: userJson(env, item.assignees[0]),
    author_association: association(env, repo, item.author), active_lock_reason: null, type: null, pinned_comment: null, issue_field_values: [], issue_dependencies_summary: dependencies(env, repo, item),
    ...(item.pr ? { draft: item.pr.isDraft, pull_request: { url: `${repoBase(repo)}/pulls/${item.number}`, html_url: m.itemUrl(env, repo, item), diff_url: `${m.itemUrl(env, repo, item)}.diff`, patch_url: `${m.itemUrl(env, repo, item)}.patch`, merged_at: item.pr.mergedAt } }
      : { sub_issues_summary: { total, completed: done, percent_completed: total ? Math.floor((done * 100) / total) : 0 } }),
    body: item.body || null, closed_by: userJson(env, item.closedBy), reactions: reactions(url), timeline_url: `${url}/timeline`, performed_via_github_app: null, state_reason: reason(item.stateReason),
  };
}
export function commentJson(env, repo, item, comment) {
  const url = `${repoBase(repo)}/issues/comments/${comment.databaseId}`;
  return {
    url, html_url: m.commentUrl(env, repo, item, comment), issue_url: `${repoBase(repo)}/issues/${item.number}`, id: comment.databaseId, node_id: comment.id, user: userJson(env, comment.author), created_at: comment.createdAt,
    updated_at: comment.updatedAt, body: comment.body, author_association: association(env, repo, comment.author), pin: null, reactions: reactions(url), performed_via_github_app: null, minimized: null,
  };
}
const refJson = (env, repo, ref, sha) => ({ label: `${repo.owner}:${ref}`, ref, sha, user: userJson(env, repo.owner), repo: repoJson(env, repo) });

export function pullJson(env, repo, item, { full = true } = {}) {
  const url = `${repoBase(repo)}/pulls/${item.number}`;
  const mergeable = full ? m.mergeableOf(repo, item) : "UNKNOWN";
  const json = {
    url, id: item.databaseId, node_id: item.id, html_url: m.itemUrl(env, repo, item), diff_url: `${m.itemUrl(env, repo, item)}.diff`, patch_url: `${m.itemUrl(env, repo, item)}.patch`, issue_url: `${repoBase(repo)}/issues/${item.number}`,
    number: item.number, state: item.state.toLowerCase(), locked: false, title: item.title, user: userJson(env, item.author), body: item.body || null, created_at: item.createdAt, updated_at: item.updatedAt, closed_at: item.closedAt,
    merged_at: item.pr.mergedAt, merge_commit_sha: item.pr.mergeCommit, assignee: userJson(env, item.assignees[0]), assignees: item.assignees.map((login) => userJson(env, login)),
    requested_reviewers: (item.pr.reviewRequests ?? []).map((login) => userJson(env, login)), requested_teams: [], labels: labelsOf(env, repo, item), milestone: milestoneJson(env, repo, repo.milestones.find((one) => one.id === item.milestone)), draft: item.pr.isDraft,
    commits_url: `${url}/commits`, review_comments_url: `${url}/comments`, review_comment_url: `${repoBase(repo)}/pulls/comments{/number}`, comments_url: `${repoBase(repo)}/issues/${item.number}/comments`, statuses_url: `${repoBase(repo)}/statuses/${m.headOid(repo, item)}`,
    head: refJson(env, repo, item.pr.headRefName, m.headOid(repo, item)), base: refJson(env, repo, item.pr.baseRefName, m.baseOid(repo, item)), _links: { self: { href: url } }, author_association: association(env, repo, item.author), auto_merge: null, active_lock_reason: null,
  };
  if (!full) return json;
  const files = m.changedFiles(repo, item);
  return {
    ...json, merged: item.pr.merged, mergeable: mergeable === "UNKNOWN" ? null : mergeable === "MERGEABLE", rebaseable: mergeable === "UNKNOWN" ? null : mergeable === "MERGEABLE", mergeable_state: mergeStateOf({ repo, item }).toLowerCase(),
    merged_by: userJson(env, item.pr.mergedBy), comments: item.comments.length, review_comments: item.pr.threads.reduce((sum, thread) => sum + thread.comments.length, 0), maintainer_can_modify: false, commits: m.pullCommits(repo, item).length,
    additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changed_files: files.length,
  };
}
export function repoJson(env, repo) {
  const level = m.permissionOf(repo, env.viewer);
  return {
    id: repo.databaseId, node_id: repo.id, name: repo.name, full_name: m.fullName(repo), private: repo.private, owner: userJson(env, repo.owner), html_url: m.webUrl(env, repo), description: repo.description || null, fork: false, url: repoBase(repo),
    default_branch: repo.defaultBranch, visibility: repo.private ? "private" : "public", ssh_url: `git@${env.state.host}:${m.fullName(repo)}.git`, clone_url: `${m.webUrl(env, repo)}.git`, has_issues: repo.hasIssuesEnabled, archived: false,
    created_at: repo.createdAt, updated_at: repo.pushedAt, pushed_at: repo.pushedAt, open_issues_count: m.itemsOf(repo).filter((item) => item.state === "OPEN").length, allow_squash_merge: true, allow_merge_commit: true, allow_rebase_merge: true, delete_branch_on_merge: false,
    permissions: { admin: level === "admin", maintain: ["admin", "maintain"].includes(level), push: ["admin", "maintain", "write"].includes(level), triage: ["admin", "maintain", "write", "triage"].includes(level), pull: level !== "none" },
  };
}
const reviewJson = (env, repo, item, review) => ({
  id: review.databaseId, node_id: review.id, user: userJson(env, review.author), body: review.body, state: review.state, html_url: `${m.itemUrl(env, repo, item)}#pullrequestreview-${review.databaseId}`, pull_request_url: `${repoBase(repo)}/pulls/${item.number}`,
  author_association: association(env, repo, review.author), _links: {}, submitted_at: review.submittedAt, commit_id: review.commit,
});
function reviewCommentJson(env, repo, item, thread, comment) {
  const url = `${repoBase(repo)}/pulls/comments/${comment.databaseId}`;
  const parent = thread.comments.find((one) => one.id === comment.replyTo);
  return {
    url, pull_request_review_id: item.pr.reviews.find((one) => one.id === comment.review)?.databaseId ?? null, id: comment.databaseId, node_id: comment.id, diff_hunk: comment.diffHunk, path: thread.path, commit_id: comment.commit, original_commit_id: comment.commit,
    user: userJson(env, comment.author), body: comment.body, created_at: comment.createdAt, updated_at: comment.updatedAt, html_url: `${m.itemUrl(env, repo, item)}#discussion_r${comment.databaseId}`, pull_request_url: `${repoBase(repo)}/pulls/${item.number}`,
    author_association: association(env, repo, comment.author), reactions: reactions(url), start_line: thread.startLine, original_start_line: thread.startLine, start_side: thread.startLine ? thread.side : null, line: thread.line, original_line: thread.line, side: thread.side,
    ...(parent ? { in_reply_to_id: parent.databaseId } : {}), subject_type: thread.subjectType.toLowerCase(),
  };
}
const fileJson = (env, repo, item, file) => ({
  sha: git.commitOf(repo, m.headOid(repo, item)), filename: file.path, status: { ADDED: "added", DELETED: "removed", RENAMED: "renamed", COPIED: "copied" }[file.changeType] ?? "modified", additions: file.additions, deletions: file.deletions, changes: file.additions + file.deletions,
  blob_url: `${m.webUrl(env, repo)}/blob/${m.headOid(repo, item)}/${file.path}`, raw_url: `${m.webUrl(env, repo)}/raw/${m.headOid(repo, item)}/${file.path}`, contents_url: `${repoBase(repo)}/contents/${file.path}?ref=${m.headOid(repo, item)}`,
  ...(file.patch ? { patch: file.patch } : {}), ...(file.previous ? { previous_filename: file.previous } : {}),
});
const commitJson = (env, repo, oid) => {
  const info = git.commitInfo(repo, oid);
  return { sha: info.oid, node_id: `C_${info.oid}`, commit: { message: info.message, author: { name: info.authorName, email: info.authorEmail, date: info.committedDate }, committer: { name: info.authorName, email: info.authorEmail, date: info.committedDate } }, url: `${repoBase(repo)}/commits/${info.oid}`, html_url: `${m.webUrl(env, repo)}/commit/${info.oid}`, parents: info.parents.map((sha) => ({ sha })) };
};
const branchJson = (env, repo, name) => ({ name, commit: commitJson(env, repo, git.headOf(repo, name)), _links: {}, protected: false, protection: { enabled: false, required_status_checks: { enforcement_level: "off", contexts: [], checks: [] } }, protection_url: `${repoBase(repo)}/branches/${name}/protection` });

// ── Wege ────────────────────────────────────────────────────────────────────
const routes = [];
const route = (method, pattern, run) => routes.push({ method, pattern: new RegExp(`^${pattern}$`, "u"), run });
const R = "repos/([^/]+/[^/]+)";

/** Seiten wie bei GitHub: 30 je Seite, höchstens 100. `items` wird hier nicht gekürzt, das macht die Antwort. */
const paged = (items, wrap = null) => ({ list: items, wrap });
const repoAt = (env, name) => visibleRepo(env, name);
const itemAt = (env, repo, number, kind) => {
  const item = m.findItem(repo, number);
  if (!item || (kind && item.kind !== kind)) throw notFound("Not Found");
  return item;
};
const labelsByName = (repo, names, env, create) => names.map((name) => {
  let label = m.findLabel(repo, name);
  if (!label && create) label = m.createLabel(env, repo, { name, color: "ededed" });
  if (!label) throw new ApiError(`Label does not exist: ${name}`);
  return label.id;
});
const list = (value) => (Array.isArray(value) ? value : value === undefined ? [] : [value]);
const stateFilter = (items, state = "open") => items.filter((item) => state === "all" || item.state.toLowerCase() === state);
const sorted = (items, query, fallback = "desc") => {
  const key = { updated: (item) => item.updatedAt, comments: (item) => String(item.comments.length).padStart(6, "0") }[query.sort] ?? ((item) => `${item.createdAt}${String(item.number).padStart(8, "0")}`);
  return [...items].sort((a, b) => key(a).localeCompare(key(b)) * ((query.direction ?? fallback) === "asc" ? 1 : -1));
};

route("GET", "", () => ({ current_user_url: `${API}/user` }));
route("GET", "user", ({ env }) => ({ ...userJson(env, env.viewer), name: m.accountOf(env.state, env.viewer).name ?? null, email: null, bio: null, public_repos: 0, followers: 0, following: 0 }));
route("GET", "user/repository_invitations", () => paged([]));
route("GET", "user/orgs", ({ env }) => paged(Object.entries(env.state.orgs ?? {}).filter(([, org]) => org.members?.includes(env.viewer)).map(([login, org]) => ({ login, id: org.databaseId, node_id: org.id }))));
route("GET", "users/([^/]+)", ({ env, params }) => {
  if (!m.ownerExists(env, params[0])) throw notFound("Not Found");
  return userJson(env, params[0]);
});
route("GET", "orgs/([^/]+)", ({ env, params }) => {
  const org = m.orgOf(env.state, params[0]);
  if (!org) throw notFound("Not Found");
  return { login: params[0], id: org.databaseId, node_id: org.id, name: org.name ?? params[0] };
});
route("GET", "rate_limit", ({ env }) => {
  const of = (kind) => { const { limit, used, remaining, reset } = rateOf(env, kind); return { limit, used, remaining, reset }; };
  return { resources: { core: of("core"), search: of("search"), graphql: of("graphql") }, rate: of("core") };
});
route("GET", "search/issues", ({ env, query }) => {
  const found = search(env, query.q ?? "");
  return paged(found.map(({ repo, item }) => ({ ...issueJson(env, repo, item), score: 1 })), (items) => ({ total_count: found.length, incomplete_results: false, items }));
});

route("GET", R, ({ env, params }) => repoJson(env, repoAt(env, params[0])));
route("GET", `${R}/issues`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  let items = stateFilter(m.itemsOf(repo), query.state);
  if (query.labels) items = items.filter((item) => query.labels.split(",").every((name) => m.labelsOf(repo, item).some((label) => label.name.toLowerCase() === name.toLowerCase())));
  if (query.assignee) items = items.filter((item) => (query.assignee === "*" ? item.assignees.length : query.assignee === "none" ? !item.assignees.length : item.assignees.includes(query.assignee)));
  if (query.creator) items = items.filter((item) => item.author === query.creator);
  if (query.since) items = items.filter((item) => item.updatedAt >= query.since);
  if (query.milestone) items = items.filter((item) => String(repo.milestones.find((one) => one.id === item.milestone)?.number) === String(query.milestone));
  return paged(sorted(items, query).map((item) => issueJson(env, repo, item)));
});
route("POST", `${R}/issues`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const labels = labelsByName(repo, list(body.labels), env, true);
  return { status: 201, body: issueJson(env, repo, m.createIssue(env, repo, { title: body.title, body: body.body ?? "", assignees: list(body.assignees), labels, milestone: repo.milestones.find((one) => String(one.number) === String(body.milestone))?.id ?? null })) };
});
route("GET", `${R}/issues/(\\d+)`, ({ env, params }) => { const repo = repoAt(env, params[0]); return issueJson(env, repo, itemAt(env, repo, params[1])); });
route("PATCH", `${R}/issues/(\\d+)`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  const milestone = body.milestone === undefined ? undefined : body.milestone === null ? null : repo.milestones.find((one) => String(one.number) === String(body.milestone))?.id ?? null;
  if (body.title !== undefined || body.body !== undefined || milestone !== undefined) m.editItem(env, repo, item, { title: body.title, body: body.body === null ? "" : body.body, milestone });
  if (body.labels !== undefined) {
    const wanted = labelsByName(repo, list(body.labels), env, true);
    m.setLabels(env, repo, item, { add: wanted, remove: item.labels.filter((id) => !wanted.includes(id)) });
  }
  if (body.assignees !== undefined) {
    const wanted = m.demandLogins(env, list(body.assignees));
    m.setAssignees(env, repo, item, { add: wanted, remove: item.assignees.filter((login) => !wanted.includes(login)) });
  }
  if (body.state === "closed") {
    m.closeItem(env, repo, item, String(body.state_reason ?? "completed").toUpperCase());
    if (body.state_reason && item.kind === "Issue") item.stateReason = String(body.state_reason).toUpperCase();
  } else if (body.state === "open") m.reopenItem(env, repo, item);
  else if (body.state !== undefined) throw new ApiError("Validation Failed: state is not open or closed");
  return issueJson(env, repo, item);
});
route("GET", `${R}/issues/(\\d+)/comments`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  return paged(item.comments.filter((comment) => !query.since || comment.updatedAt >= query.since).map((comment) => commentJson(env, repo, item, comment)));
});
route("POST", `${R}/issues/(\\d+)/comments`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  return { status: 201, body: commentJson(env, repo, item, m.addComment(env, repo, item, body.body)) };
});
route("GET", `${R}/issues/comments`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  const all = m.itemsOf(repo).flatMap((item) => item.comments.filter((comment) => !query.since || comment.updatedAt >= query.since).map((comment) => commentJson(env, repo, item, comment)));
  return paged(all.sort((a, b) => a.id - b.id));
});
const commentAt = (env, name, id) => {
  const repo = repoAt(env, name);
  for (const item of m.itemsOf(repo)) {
    const comment = item.comments.find((one) => String(one.databaseId) === id);
    if (comment) return { repo, item, comment };
  }
  throw notFound("Not Found");
};
route("GET", `${R}/issues/comments/(\\d+)`, ({ env, params }) => { const found = commentAt(env, params[0], params[1]); return commentJson(env, found.repo, found.item, found.comment); });
route("PATCH", `${R}/issues/comments/(\\d+)`, ({ env, params, body }) => {
  const found = commentAt(env, params[0], params[1]);
  m.editComment(env, found, body.body);
  return commentJson(env, found.repo, found.item, found.comment);
});
route("DELETE", `${R}/issues/comments/(\\d+)`, ({ env, params }) => { m.deleteComment(env, commentAt(env, params[0], params[1])); return { status: 204, body: "" }; });

route("GET", `${R}/issues/(\\d+)/labels`, ({ env, params }) => { const repo = repoAt(env, params[0]); return paged(labelsOf(env, repo, itemAt(env, repo, params[1]))); });
const changeLabels = (mode) => ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  const names = Array.isArray(body) ? body : list(body.labels);
  const wanted = labelsByName(repo, names.map((entry) => entry.name ?? entry), env, true);
  m.setLabels(env, repo, item, mode === "set" ? { add: wanted, remove: item.labels.filter((id) => !wanted.includes(id)) } : { add: wanted });
  return labelsOf(env, repo, item);
};
route("POST", `${R}/issues/(\\d+)/labels`, changeLabels("add"));
route("PUT", `${R}/issues/(\\d+)/labels`, changeLabels("set"));
route("DELETE", `${R}/issues/(\\d+)/labels`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  m.setLabels(env, repo, item, { remove: [...item.labels] });
  return { status: 204, body: "" };
});
route("DELETE", `${R}/issues/(\\d+)/labels/([^/]+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  const label = m.findLabel(repo, decodeURIComponent(params[2]));
  if (!label || !item.labels.includes(label.id)) throw notFound("Label does not exist");
  m.setLabels(env, repo, item, { remove: [label.id] });
  return labelsOf(env, repo, item);
});
const changeAssignees = (adding) => ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1]);
  // GitHub übergeht bei Zuständigen still, wen es nicht gibt.
  const who = list(body.assignees).filter((login) => m.accountOf(env.state, login));
  m.setAssignees(env, repo, item, adding ? { add: who } : { remove: who });
  return { status: adding ? 201 : 200, body: issueJson(env, repo, item) };
};
route("POST", `${R}/issues/(\\d+)/assignees`, changeAssignees(true));
route("DELETE", `${R}/issues/(\\d+)/assignees`, changeAssignees(false));
route("GET", `${R}/assignees`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  return paged(Object.keys(env.state.accounts).filter((login) => ["admin", "maintain", "write"].includes(m.permissionOf(repo, login))).map((login) => userJson(env, login)));
});

route("GET", `${R}/labels`, ({ env, params }) => { const repo = repoAt(env, params[0]); return paged(repo.labels.map((label) => labelJson(env, repo, label))); });
route("POST", `${R}/labels`, ({ env, params, body }) => { const repo = repoAt(env, params[0]); return { status: 201, body: labelJson(env, repo, m.createLabel(env, repo, body)) }; });
const labelAt = (env, name, label) => {
  const repo = repoAt(env, name);
  const found = m.findLabel(repo, decodeURIComponent(label));
  if (!found) throw notFound("Not Found");
  return { repo, label: found };
};
route("GET", `${R}/labels/([^/]+)`, ({ env, params }) => { const found = labelAt(env, params[0], params[1]); return labelJson(env, found.repo, found.label); });
route("PATCH", `${R}/labels/([^/]+)`, ({ env, params, body }) => { const found = labelAt(env, params[0], params[1]); return labelJson(env, found.repo, m.editLabel(env, found.repo, found.label, { name: body.new_name, color: body.color, description: body.description })); });
route("DELETE", `${R}/labels/([^/]+)`, ({ env, params }) => { const found = labelAt(env, params[0], params[1]); m.deleteLabel(env, found.repo, found.label); return { status: 204, body: "" }; });

route("GET", `${R}/milestones`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  const state = query.state ?? "open";
  return paged(repo.milestones.filter((one) => state === "all" || one.state.toLowerCase() === state).map((one) => milestoneJson(env, repo, one)));
});
route("POST", `${R}/milestones`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  return { status: 201, body: milestoneJson(env, repo, m.createMilestone(env, repo, { title: body.title, description: body.description ?? "", dueOn: body.due_on ?? null, state: body.state ?? "open" })) };
});

route("GET", `${R}/pulls`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  let items = stateFilter(m.itemsOf(repo).filter((item) => item.pr), query.state);
  if (query.head) { const [owner, ...branch] = query.head.split(":"); items = items.filter((item) => owner.toLowerCase() === repo.owner.toLowerCase() && item.pr.headRefName === branch.join(":")); }
  if (query.base) items = items.filter((item) => item.pr.baseRefName === query.base);
  return paged(sorted(items, query).map((item) => pullJson(env, repo, item, { full: false })));
});
route("POST", `${R}/pulls`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  return { status: 201, body: pullJson(env, repo, m.createPull(env, repo, { title: body.title, body: body.body ?? "", head: body.head, base: body.base, draft: body.draft })) };
});
route("GET", `${R}/pulls/(\\d+)`, ({ env, params, accept }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  if (/vnd\.github(\.v3)?\.(diff|patch)/u.test(accept)) return { raw: git.diff(repo, m.baseOid(repo, item), m.headOid(repo, item)) };
  return pullJson(env, repo, item);
});
route("PATCH", `${R}/pulls/(\\d+)`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  if (body.title !== undefined || body.body !== undefined) m.editItem(env, repo, item, { title: body.title, body: body.body === null ? "" : body.body });
  if (body.base) m.setBase(env, repo, item, body.base);
  if (body.state === "closed") m.closeItem(env, repo, item);
  if (body.state === "open") m.reopenItem(env, repo, item);
  return pullJson(env, repo, item);
});
route("GET", `${R}/pulls/(\\d+)/files`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  return paged(m.changedFiles(repo, item, { patches: true }).map((file) => fileJson(env, repo, item, file)));
});
route("GET", `${R}/pulls/(\\d+)/commits`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  return paged(m.pullCommits(repo, item).map((commit) => commitJson(env, repo, commit.oid)));
});
route("GET", `${R}/pulls/(\\d+)/reviews`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  return paged(m.submittedReviews(item).map((review) => reviewJson(env, repo, item, review)));
});
route("POST", `${R}/pulls/(\\d+)/reviews`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  const review = m.addReview(env, repo, item, { event: body.event ?? "COMMENT", body: body.body ?? "", pending: !body.event });
  for (const comment of list(body.comments)) m.addThread(env, repo, item, { path: comment.path, line: comment.line, side: comment.side ?? "RIGHT", body: comment.body, review });
  return reviewJson(env, repo, item, review);
});
route("GET", `${R}/pulls/(\\d+)/comments`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  return paged(item.pr.threads.flatMap((thread) => thread.comments.map((comment) => reviewCommentJson(env, repo, item, thread, comment))));
});
route("POST", `${R}/pulls/(\\d+)/comments`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  if (body.in_reply_to) {
    const thread = item.pr.threads.find((one) => one.comments.some((comment) => comment.databaseId === Number(body.in_reply_to)));
    if (!thread) throw notFound("Not Found");
    return { status: 201, body: reviewCommentJson(env, repo, item, thread, m.replyThread(env, repo, item, thread, body.body)) };
  }
  const made = m.addThread(env, repo, item, { path: body.path, line: body.line, startLine: body.start_line, side: body.side ?? "RIGHT", body: body.body, subjectType: body.subject_type === "file" ? "FILE" : "LINE" });
  return { status: 201, body: reviewCommentJson(env, repo, item, made.thread, made.comment) };
});
route("POST", `${R}/pulls/(\\d+)/comments/(\\d+)/replies`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  const thread = item.pr.threads.find((one) => one.comments.some((comment) => String(comment.databaseId) === params[2]));
  if (!thread) throw notFound("Not Found");
  return { status: 201, body: reviewCommentJson(env, repo, item, thread, m.replyThread(env, repo, item, thread, body.body)) };
});
route("POST", `${R}/pulls/(\\d+)/requested_reviewers`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  item.pr.reviewRequests = [...new Set([...(item.pr.reviewRequests ?? []), ...m.demandLogins(env, list(body.reviewers))])];
  return { status: 201, body: pullJson(env, repo, item) };
});
route("PUT", `${R}/pulls/(\\d+)/merge`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  const item = itemAt(env, repo, params[1], "PullRequest");
  try {
    const sha = m.mergePull(env, repo, item, { method: body.merge_method ?? "merge", headline: body.commit_title, body: body.commit_message, expectedHead: body.sha });
    return { sha, merged: true, message: "Pull Request successfully merged" };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    throw new ApiError(error.message, { status: /modified/u.test(error.message) ? 409 : 405 });
  }
});

route("GET", `${R}/branches`, ({ env, params }) => { const repo = repoAt(env, params[0]); return paged(git.branches(repo).map((name) => ({ name, commit: { sha: git.headOf(repo, name) }, protected: false }))); });
route("GET", `${R}/branches/(.+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const name = decodeURIComponent(params[1]);
  if (!git.headOf(repo, name)) throw notFound("Branch not found");
  return branchJson(env, repo, name);
});
const gitRef = (repo, name) => ({ ref: `refs/heads/${name}`, node_id: `REF_${repo.databaseId}_${name}`, url: `${repoBase(repo)}/git/refs/heads/${name}`, object: { sha: git.headOf(repo, name), type: "commit", url: `${repoBase(repo)}/git/commits/${git.headOf(repo, name)}` } });
route("GET", `${R}/git/refs?/heads/(.+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  if (!git.headOf(repo, params[1])) throw notFound("Not Found");
  return gitRef(repo, params[1]);
});
route("POST", `${R}/git/refs`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  m.demandWrite(env, repo);
  const name = /^refs\/heads\/(.+)$/u.exec(body.ref ?? "")?.[1];
  if (!name) throw new ApiError("Reference name must start with 'refs/heads/' for the stand-in");
  if (git.headOf(repo, name)) throw new ApiError("Reference already exists");
  if (!git.commitOf(repo, body.sha)) throw new ApiError("Object does not exist");
  git.createBranch(repo, name, body.sha);
  return { status: 201, body: gitRef(repo, name) };
});
route("DELETE", `${R}/git/refs/heads/(.+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  m.demandWrite(env, repo);
  if (!git.headOf(repo, params[1])) throw new ApiError("Reference does not exist");
  git.deleteBranch(repo, params[1]);
  return { status: 204, body: "" };
});

const commitAt = (env, name, ref) => {
  const repo = repoAt(env, name);
  const oid = git.commitOf(repo, decodeURIComponent(ref));
  if (!oid) throw new ApiError(`No commit found for SHA: ${ref}`);
  return { repo, oid };
};
route("GET", `${R}/commits/([^/]+)`, ({ env, params }) => { const found = commitAt(env, params[0], params[1]); return commitJson(env, found.repo, found.oid); });
route("GET", `${R}/commits/([^/]+)/check-runs`, ({ env, params }) => {
  const { repo, oid } = commitAt(env, params[0], params[1]);
  const runs = repo.checks?.[oid] ?? [];
  return paged(runs, (items) => ({ total_count: runs.length, check_runs: items }));
});
route("GET", `${R}/commits/([^/]+)/check-suites`, ({ env, params }) => { commitAt(env, params[0], params[1]); return { total_count: 0, check_suites: [] }; });
const combined = (statuses) => (statuses.some((one) => ["failure", "error"].includes(one.state)) ? "failure" : statuses.length && statuses.every((one) => one.state === "success") ? "success" : "pending");
route("GET", `${R}/commits/([^/]+)/status`, ({ env, params }) => {
  const { repo, oid } = commitAt(env, params[0], params[1]);
  const statuses = repo.statuses?.[oid] ?? [];
  return { state: combined(statuses), statuses, sha: oid, total_count: statuses.length, repository: { full_name: m.fullName(repo) }, commit_url: `${repoBase(repo)}/commits/${oid}`, url: `${repoBase(repo)}/commits/${oid}/status` };
});
route("GET", `${R}/commits/([^/]+)/statuses`, ({ env, params }) => { const { repo, oid } = commitAt(env, params[0], params[1]); return paged([...(repo.statuses?.[oid] ?? [])].reverse()); });
route("POST", `${R}/statuses/([0-9a-f]{40})`, ({ env, params, body }) => {
  const { repo, oid } = commitAt(env, params[0], params[1]);
  m.demandWrite(env, repo);
  if (!["error", "failure", "pending", "success"].includes(body.state)) throw new ApiError("Validation Failed: state");
  const made = { id: m.newId(env, "SC").databaseId, context: body.context ?? "default", state: body.state, description: body.description ?? null, target_url: body.target_url ?? null, created_at: m.now(), updated_at: m.now() };
  repo.statuses[oid] = [...(repo.statuses[oid] ?? []).filter((one) => one.context !== made.context), made];
  return { status: 201, body: made };
});
route("POST", `${R}/check-runs`, ({ env, params, body }) => {
  const repo = repoAt(env, params[0]);
  m.demandWrite(env, repo);
  const { oid } = commitAt(env, params[0], body.head_sha ?? "");
  const made = { id: m.newId(env, "CR").databaseId, name: body.name, head_sha: oid, status: body.conclusion ? "completed" : body.status ?? "queued", conclusion: body.conclusion ?? null, details_url: body.details_url ?? null, started_at: m.now(), completed_at: body.conclusion ? m.now() : null, html_url: `${m.webUrl(env, repo)}/runs/1`, app: { slug: "stand-in" }, output: body.output ?? { title: null, summary: null } };
  repo.checks[oid] = [...(repo.checks[oid] ?? []).filter((one) => one.name !== made.name), made];
  return { status: 201, body: made };
});
route("GET", `${R}/compare/([^/]+?)\\.\\.\\.([^/]+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const base = git.commitOf(repo, decodeURIComponent(params[1]));
  const head = git.commitOf(repo, decodeURIComponent(params[2].replace(/^[^:]+:/u, "")));
  if (!base || !head) throw notFound("Not Found");
  const ahead = git.commits(repo, base, head);
  const behind = git.commits(repo, head, base);
  return { status: ahead.length && behind.length ? "diverged" : ahead.length ? "ahead" : behind.length ? "behind" : "identical", ahead_by: ahead.length, behind_by: behind.length, total_commits: ahead.length, commits: ahead.map((commit) => commitJson(env, repo, commit.oid)), files: git.files(repo, base, head).map((file) => ({ filename: file.path, additions: file.additions, deletions: file.deletions, status: file.changeType.toLowerCase() })) };
});

route("GET", `${R}/collaborators`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  m.demandWrite(env, repo);
  return paged(Object.keys(env.state.accounts).filter((login) => m.permissionOf(repo, login) !== "none").map((login) => ({ ...userJson(env, login), permissions: repoJson({ ...env, viewer: login }, repo).permissions, role_name: m.permissionOf(repo, login) })));
});
route("GET", `${R}/collaborators/([^/]+)/permission`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  const login = decodeURIComponent(params[1]);
  if (!m.accountOf(env.state, login)) throw notFound(`${login} is not a user`);
  const level = m.permissionOf(repo, login);
  return { permission: { maintain: "write", triage: "read" }[level] ?? level, user: { ...userJson(env, login), permissions: repoJson({ ...env, viewer: login }, repo).permissions, role_name: level }, role_name: level };
});
route("GET", `${R}/collaborators/([^/]+)`, ({ env, params }) => {
  const repo = repoAt(env, params[0]);
  if (m.permissionOf(repo, decodeURIComponent(params[1])) === "none") throw notFound("Not Found");
  return { status: 204, body: "" };
});
route("GET", `${R}/actions/runs`, ({ env, params, query }) => {
  const repo = repoAt(env, params[0]);
  const runs = [...repo.runs].reverse().filter((run) => (!query.branch || run.head_branch === query.branch) && (!query.head_sha || run.head_sha === query.head_sha) && (!query.status || run.status === query.status || run.conclusion === query.status));
  return paged(runs, (items) => ({ total_count: runs.length, workflow_runs: items }));
});
route("GET", `${R}/actions/runs/(\\d+)`, ({ env, params }) => {
  const run = repoAt(env, params[0]).runs.find((one) => String(one.id) === params[1]);
  if (!run) throw notFound("Not Found");
  return run;
});

/** Ein Aufruf: { status, body } oder { status, list, wrap } zum Blättern oder { raw }. */
export function rest(env, { method, path, query, body, accept = "" }) {
  const clean = path.replace(/^\//u, "").replace(/\/$/u, "");
  const found = routes.find((entry) => entry.method === method && entry.pattern.test(clean));
  try {
    if (!found) throw notFound("Not Found");
    const made = found.run({ env, params: found.pattern.exec(clean).slice(1), query, body: body ?? {}, accept });
    if (made?.raw !== undefined) return { status: 200, raw: made.raw };
    if (made?.list) return { status: 200, list: made.list, wrap: made.wrap };
    if (made?.status && made.body !== undefined) return made;
    return { status: 200, body: made };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { status: error.status, body: { message: error.message, ...(error.status === 422 ? { errors: [{ message: error.message }] } : {}), documentation_url: DOCS, status: String(error.status) } };
  }
}
export const writesAt = (method) => method !== "GET" && method !== "HEAD";
