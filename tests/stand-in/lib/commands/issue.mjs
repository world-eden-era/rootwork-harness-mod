// gh issue …
import * as git from "../git.mjs";
import * as m from "../model.mjs";
import { association } from "../resolvers.mjs";
import { matches, sortItems } from "../search.mjs";
import { checkJsonFlags, emitJson, pick, rows } from "../output.mjs";
import { GhError } from "../store.mjs";
import { JSON_FLAGS, REPO, assigneeList, commentList, done, issueTarget, labelList, linkedCard, milestoneOf, person, projectItemList, reference, repoOf } from "./common.mjs";

const FIELDS = ["assignees", "author", "blockedBy", "blocking", "body", "closed", "closedAt", "closedByPullRequestsReferences", "comments", "createdAt", "id", "isPinned", "issueType", "labels", "milestone", "number",
  "parent", "projectCards", "projectItems", "reactionGroups", "state", "stateReason", "subIssues", "subIssuesSummary", "title", "updatedAt", "url"];

const linked = (ctx, refs) => {
  const nodes = refs.map((ref) => m.resolveRef(ctx, ref)).filter(Boolean).map((found) => linkedCard(ctx, found.repo, found.item));
  return { nodes, totalCount: nodes.length };
};

export function issueJson(ctx, repo, item, wanted) {
  return pick(wanted, {
    assignees: () => assigneeList(ctx, item.assignees), author: () => person(ctx, item.author), body: () => item.body, closed: () => item.state !== "OPEN", closedAt: () => item.closedAt,
    comments: () => commentList(ctx, repo, item), createdAt: () => item.createdAt, id: () => item.id, isPinned: () => false, issueType: () => (item.issueType ? { name: item.issueType } : null),
    labels: () => labelList(repo, item), milestone: () => milestoneOf(repo, item), number: () => item.number, projectCards: () => [], projectItems: () => projectItemList(ctx, repo, item), reactionGroups: () => [],
    state: () => item.state, stateReason: () => item.stateReason ?? "", title: () => item.title, updatedAt: () => item.updatedAt, url: () => m.itemUrl(ctx, repo, item),
    parent: () => { const found = item.parent && m.resolveRef(ctx, item.parent); return found ? linkedCard(ctx, found.repo, found.item) : null; },
    subIssues: () => linked(ctx, item.subIssues ?? []),
    subIssuesSummary: () => {
      const list = (item.subIssues ?? []).map((ref) => m.resolveRef(ctx, ref)).filter(Boolean);
      const completed = list.filter((found) => found.item.state === "CLOSED").length;
      return { completed, percentCompleted: list.length ? Math.floor((completed * 100) / list.length) : 0, total: list.length };
    },
    blockedBy: () => linked(ctx, item.blockedBy ?? []),
    blocking: () => { const nodes = m.blockingOf(ctx, repo, item).map((found) => linkedCard(ctx, found.repo, found.item)); return { nodes, totalCount: nodes.length }; },
    closedByPullRequestsReferences: () => m.itemsOf(repo).filter((pull) => pull.pr && (pull.state === "OPEN" || pull.pr.merged) && m.closingIssues(ctx, repo, pull).some((found) => found.item === item)).map((pull) => reference(ctx, repo, pull)),
  });
}

const view = (ctx, { flags, positionals }) => {
  const wanted = checkJsonFlags(flags, FIELDS);
  const { repo, item } = issueTarget(ctx, flags, positionals[0]);
  if (flags.web) throw new GhError("The stand-in has no web browser; use gh issue view without --web.");
  if (wanted) return emitJson(ctx, flags, issueJson(ctx, repo, item, wanted));
  if (flags.comments) {
    return item.comments.map((comment) => `author:\t${comment.author}\nassociation:\t${association(ctx, repo, comment.author).toLowerCase()}\nedited:\t${comment.edits.length > 0}\nstatus:\tnone\n--\n${comment.body}\n--\n`).join("");
  }
  const places = projectItemList(ctx, repo, item).map((place) => `${place.title} (${place.status.name})`).join(", ");
  const parent = item.parent ? `${item.parent.repo}#${item.parent.number}` : "";
  const refs = (list) => list.map((ref) => `${ref.repo}#${ref.number}`).join(", ");
  const head = [["title", item.title], ["state", item.state], ["author", item.author], ["labels", labelList(repo, item).map((label) => label.name).join(", ")], ["comments", item.comments.length],
    ["assignees", item.assignees.join(", ")], ["projects", places], ["milestone", milestoneOf(repo, item)?.title ?? ""], ["issue-type", item.issueType ?? ""], ["parent", parent], ["sub-issues", refs(item.subIssues ?? [])],
    ["sub-issues-completed", ""], ["blocked-by", refs(item.blockedBy ?? [])], ["blocking", refs(m.blockingOf(ctx, repo, item).map((found) => m.refOf(found.repo, found.item)))], ["number", item.number]];
  return `${head.map(([key, value]) => `${key}:\t${value}\n`).join("")}--\n${item.body}\n`;
};

/** Filter, die issue list und pr list teilen. */
export function filtered(ctx, repo, list, flags) {
  const wanted = (flags.state ?? "open").toLowerCase();
  if (!["open", "closed", "all", "merged"].includes(wanted)) throw new GhError(`invalid argument "${flags.state}" for "-s, --state" flag: valid values are {open|closed|all}`);
  const limit = Number(flags.limit ?? 30);
  if (!Number.isInteger(limit) || limit < 1) throw new GhError(`invalid value for --limit: ${flags.limit}`);
  let found = list.filter((item) => wanted === "all" || (wanted === "merged" ? item.pr?.merged : wanted === "closed" ? item.state === "CLOSED" : item.state === "OPEN"));
  if (flags.label) found = found.filter((item) => flags.label.every((name) => m.labelsOf(repo, item).some((label) => label.name.toLowerCase() === name.toLowerCase())));
  if (flags.assignee) found = found.filter((item) => item.assignees.includes(flags.assignee === "@me" ? ctx.viewer : flags.assignee));
  if (flags.author) found = found.filter((item) => item.author === (flags.author === "@me" ? ctx.viewer : flags.author));
  if (flags.milestone) found = found.filter((item) => { const milestone = milestoneOf(repo, item); return milestone && (milestone.title === flags.milestone || String(milestone.number) === flags.milestone); });
  if (flags.search) found = found.filter((item) => matches(ctx, repo, item, flags.search));
  return sortItems(found.map((item) => ({ repo, item })), flags.search ?? "").map((entry) => entry.item).slice(0, limit);
}

const list = (ctx, { flags }) => {
  const wanted = checkJsonFlags(flags, FIELDS);
  const repo = repoOf(ctx, flags);
  if (!repo.hasIssuesEnabled) throw new GhError(`the '${m.fullName(repo)}' repository has disabled issues`);
  // Mit --search entscheidet die Suche auch über den Zustand, wenn er dort steht.
  const state = flags.state ?? (/(^|\s)(is|state):/u.test(flags.search ?? "") ? "all" : "open");
  const found = filtered(ctx, repo, m.itemsOf(repo).filter((item) => !item.pr), { ...flags, state });
  if (wanted) return emitJson(ctx, flags, found.map((item) => issueJson(ctx, repo, item, wanted)));
  return rows(found.map((item) => [item.number, item.state, item.title, labelList(repo, item).map((label) => label.name).join(", "), item.updatedAt]));
};

const labelsByName = (repo, names) => names.map((name) => {
  const label = m.findLabel(repo, name);
  if (!label) throw new GhError(`could not add label: '${name}' not found`);
  return label.id;
});
const loginsOf = (ctx, names) => names.map((name) => (name === "@me" ? ctx.viewer : name));

/** Ein Board nach seinem Titel, wie --project ihn nennt. */
export function projectByTitle(ctx, repo, title) {
  const found = m.projectsOfOwner(ctx, repo.owner).find((project) => project.title.toLowerCase() === title.toLowerCase());
  if (!found) throw new GhError(`could not add to project: '${title}' not found`);
  return found;
}

const create = (ctx, { flags }) => {
  const repo = repoOf(ctx, flags);
  if (flags.title === undefined || flags.body === undefined) throw new GhError("must provide `--title` and `--body` when not running interactively");
  const labels = labelsByName(repo, flags.label ?? []);
  const milestone = flags.milestone ? repo.milestones.find((one) => one.title === flags.milestone)?.id : null;
  if (flags.milestone && !milestone) throw new GhError(`could not add to milestone '${flags.milestone}': '${flags.milestone}' not found`);
  const projects = (flags.project ?? []).map((title) => projectByTitle(ctx, repo, title));
  const parent = flags.parent ? issueTarget(ctx, flags, flags.parent) : null;
  const assignees = loginsOf(ctx, flags.assignee ?? []);
  const item = m.createIssue(ctx, repo, { title: flags.title, body: flags.body, assignees, labels, milestone: milestone ?? null });
  for (const project of projects) m.addProjectItem(ctx, project, repo, item);
  if (parent) m.addSubIssue(ctx, parent, { repo, item });
  ctx.note(`\nCreating issue in ${m.fullName(repo)}\n`);
  return `${m.itemUrl(ctx, repo, item)}\n`;
};

/** --add-label, --add-assignee, --add-project und ihre Gegenstücke; für Karten und Pull Requests gleich. */
export function applyEdit(ctx, repo, item, flags) {
  const add = labelsByName(repo, flags["add-label"] ?? []);
  const remove = labelsByName(repo, flags["remove-label"] ?? []);
  let milestone;
  if (flags["remove-milestone"]) milestone = null;
  else if (flags.milestone) {
    milestone = repo.milestones.find((one) => one.title === flags.milestone)?.id;
    if (!milestone) throw new GhError(`'${flags.milestone}' not found`);
  }
  if (flags.title !== undefined || flags.body !== undefined || milestone !== undefined) m.editItem(ctx, repo, item, { title: flags.title, body: flags.body, milestone });
  if (add.length || remove.length) m.setLabels(ctx, repo, item, { add, remove });
  const who = { add: loginsOf(ctx, flags["add-assignee"] ?? []), remove: loginsOf(ctx, flags["remove-assignee"] ?? []) };
  if (who.add.length || who.remove.length) m.setAssignees(ctx, repo, item, who);
  for (const title of flags["add-project"] ?? []) m.addProjectItem(ctx, projectByTitle(ctx, repo, title), repo, item);
  for (const title of flags["remove-project"] ?? []) {
    const project = projectByTitle(ctx, repo, title);
    const entry = m.findProjectItem(project, repo, item);
    if (entry) m.deleteProjectItem(project, entry);
  }
}
export const EDIT_FLAGS = { title: "s:t", body: "s:b", "body-file": "s:F", "add-label": "l", "remove-label": "l", "add-assignee": "l", "remove-assignee": "l", "add-project": "l", "remove-project": "l", milestone: "s:m", "remove-milestone": "b" };

const edit = (ctx, { flags, positionals }) => {
  if (!positionals.length) throw new GhError("requires at least 1 arg(s), only received 0");
  if (!Object.keys(flags).some((key) => key !== "repo")) throw new GhError("specify at least one field to edit when running non-interactively");
  const targets = positionals.map((argument) => issueTarget(ctx, flags, argument));
  for (const { repo, item } of targets) {
    applyEdit(ctx, repo, item, flags);
    if (flags.parent) m.addSubIssue(ctx, issueTarget(ctx, flags, flags.parent), { repo, item }, { replaceParent: true });
    if (flags["remove-parent"] && item.parent) m.removeSubIssue(ctx, m.resolveRef(ctx, item.parent), { repo, item });
  }
  return targets.map(({ repo, item }) => `${m.itemUrl(ctx, repo, item)}\n`).join("");
};

export function commentOn(ctx, { repo, item }, flags) {
  if (flags["edit-last"]) {
    const last = item.comments.filter((comment) => comment.author === ctx.viewer).at(-1);
    if (last) { m.editComment(ctx, { repo, item, comment: last }, flags.body); return `${m.commentUrl(ctx, repo, item, last)}\n`; }
    if (!flags["create-if-none"]) throw new GhError("no comments found for current user");
  }
  if (flags.body === undefined) throw new GhError("flags required when not running interactively: `--body` or `--body-file`");
  return `${m.commentUrl(ctx, repo, item, m.addComment(ctx, repo, item, flags.body))}\n`;
}
export const COMMENT_FLAGS = { body: "s:b", "body-file": "s:F", "edit-last": "b", "create-if-none": "b" };

const close = (ctx, { flags, positionals }) => {
  const { repo, item } = issueTarget(ctx, flags, positionals[0]);
  const reasons = { completed: "COMPLETED", "not planned": "NOT_PLANNED", duplicate: "DUPLICATE" };
  const reason = reasons[(flags.reason ?? "completed").toLowerCase()];
  if (!reason) throw new GhError(`invalid argument "${flags.reason}" for "-r, --reason" flag: valid values are {completed|not planned|duplicate}`);
  if (item.state === "CLOSED") return done(ctx, `! Issue ${m.fullName(repo)}#${item.number} (${item.title}) is already closed\n`);
  if (flags.comment) m.addComment(ctx, repo, item, flags.comment);
  m.closeItem(ctx, repo, item, reason);
  return done(ctx, `✓ Closed issue ${m.fullName(repo)}#${item.number} (${item.title})\n`);
};

const reopen = (ctx, { flags, positionals }) => {
  const { repo, item } = issueTarget(ctx, flags, positionals[0]);
  if (item.state === "OPEN") return done(ctx, `! Issue ${m.fullName(repo)}#${item.number} (${item.title}) is already open\n`);
  if (flags.comment) m.addComment(ctx, repo, item, flags.comment);
  m.reopenItem(ctx, repo, item);
  return done(ctx, `✓ Reopened issue ${m.fullName(repo)}#${item.number} (${item.title})\n`);
};

const develop = (ctx, { flags, positionals }) => {
  const { repo, item } = issueTarget(ctx, flags, positionals[0]);
  if (flags.list) return rows((item.linkedBranches ?? []).map((branch) => [branch.name, `${m.webUrl(ctx, repo)}/tree/${branch.name}`]));
  const base = flags.base ?? repo.defaultBranch;
  const oid = git.headOf(repo, base);
  if (!oid) throw new GhError(`could not find base branch "${base}"`);
  const slug = item.title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
  const name = flags.name ?? `${item.number}-${slug}`;
  if (!git.headOf(repo, name)) git.createBranch(repo, name, oid);
  item.linkedBranches ??= [];
  if (!item.linkedBranches.some((branch) => branch.name === name)) item.linkedBranches.push({ id: m.newId(ctx, "LB").id, name });
  if (flags.checkout) git.checkoutBranch(ctx.cwd, name);
  return `${m.webUrl(ctx, repo)}/tree/${name}\n`;
};

export const issueCommands = {
  view: { usage: "gh issue view {<number> | <url>} [flags]", spec: { ...REPO, ...JSON_FLAGS, comments: "b:c", web: "b:w" }, run: view },
  list: { usage: "gh issue list [flags]", spec: { ...REPO, ...JSON_FLAGS, state: "s:s", label: "l:l", assignee: "s:a", author: "s:A", milestone: "s:m", search: "s:S", limit: "s:L" }, run: list },
  create: { write: true, usage: "gh issue create [flags]", spec: { ...REPO, title: "s:t", body: "s:b", "body-file": "s:F", label: "l:l", assignee: "l:a", milestone: "s:m", project: "v:p", parent: "s" }, run: create },
  edit: { write: true, usage: "gh issue edit {<numbers> | <urls>} [flags]", spec: { ...REPO, ...EDIT_FLAGS, parent: "s", "remove-parent": "b" }, run: edit },
  comment: { write: true, usage: "gh issue comment {<number> | <url>} [flags]", spec: { ...REPO, ...COMMENT_FLAGS }, run: (ctx, { flags, positionals }) => commentOn(ctx, issueTarget(ctx, flags, positionals[0]), flags) },
  close: { write: true, usage: "gh issue close {<number> | <url>} [flags]", spec: { ...REPO, reason: "s:r", comment: "s:c" }, run: close },
  reopen: { write: true, usage: "gh issue reopen {<number> | <url>} [flags]", spec: { ...REPO, comment: "s:c" }, run: reopen },
  develop: { write: true, usage: "gh issue develop {<number> | <url>} [flags]", spec: { ...REPO, checkout: "b:c", name: "s:n", base: "s:b", list: "b:l" }, run: develop },
};
