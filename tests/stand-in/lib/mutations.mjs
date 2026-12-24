// Die Änderungen: Kennungen auflösen, dann tut model.mjs, was GitHub täte.
import * as m from "./model.mjs";
import { actor, demandNode, issueFieldsOf, wrapComment, wrapEntry, wrapField, wrapItem, wrapProject, wrapRepo, wrapReviewComment, wrapThread } from "./resolvers.mjs";

const { ApiError, notFound, git } = m;

const ITEM = ["Issue", "PullRequest"];
const issueNode = (env, id) => demandNode(env, id, "Issue");
const pullNode = (env, id) => demandNode(env, id, "PullRequest");
const itemNode = (env, id) => demandNode(env, id, ...ITEM);
const repoNode = (env, id) => demandNode(env, id, "Repository").repo;
const projectNode = (env, id) => demandNode(env, id, "ProjectV2").project;
const logins = (env, ids) => (ids ?? []).map((id) => demandNode(env, id, "User", "Bot").login);
const labelIds = (env, repo, ids) => (ids ?? []).map((id) => {
  if (!m.labelById(repo, id)) throw notFound(`Could not resolve to a node with the global id of '${id}'.`);
  return id;
});
const payload = (type, fields) => ({ __t: `${type}Payload`, ...fields, clientMutationId: fields.clientMutationId ?? null });

function labelable(env, input, change) {
  const node = itemNode(env, input.labelableId);
  m.setLabels(env, node.repo, node.item, change(node, labelIds(env, node.repo, input.labelIds)));
  return { labelable: node };
}
function assignable(env, input, change) {
  const node = itemNode(env, input.assignableId);
  m.setAssignees(env, node.repo, node.item, change(logins(env, input.assigneeIds)));
  return { assignable: node };
}
function review(env, id) {
  const found = m.findReview(env, id);
  if (!found) throw notFound(`Could not resolve to a node with the global id of '${id}'.`);
  return found;
}
const reviewWrapper = (found) => ({ __t: "PullRequestReview", repo: found.repo, item: found.item, review: found.review });
const threadOf = (env, id) => demandNode(env, id, "PullRequestReviewThread");

const implementations = {
  addComment: (env, input) => {
    const node = itemNode(env, input.subjectId);
    const comment = m.addComment(env, node.repo, node.item, input.body);
    return { commentEdge: { __t: "IssueCommentEdge", node: wrapComment(node.repo, node.item, comment), cursor: comment.id }, subject: node };
  },
  updateIssueComment: (env, input) => {
    const node = demandNode(env, input.id, "IssueComment");
    m.editComment(env, node, input.body);
    return { issueComment: node };
  },
  deleteIssueComment: (env, input) => { m.deleteComment(env, demandNode(env, input.id, "IssueComment")); return {}; },
  createIssue: (env, input) => {
    const repo = repoNode(env, input.repositoryId);
    const milestone = input.milestoneId ? demandNode(env, input.milestoneId, "Milestone").milestone.id : null;
    const parent = input.parentIssueId ? issueNode(env, input.parentIssueId) : null;
    const projects = (input.projectV2Ids ?? []).map((id) => projectNode(env, id));
    const issue = m.createIssue(env, repo, { title: input.title, body: input.body ?? "", assignees: logins(env, input.assigneeIds), labels: labelIds(env, repo, input.labelIds), milestone });
    if (parent) m.addSubIssue(env, parent, { repo, item: issue });
    for (const project of projects) m.addProjectItem(env, project, repo, issue);
    return { issue: wrapItem(repo, issue) };
  },
  updateIssue: (env, input) => {
    const node = issueNode(env, input.id);
    m.editItem(env, node.repo, node.item, { title: input.title, body: input.body, milestone: input.milestoneId === undefined ? undefined : input.milestoneId });
    if (input.labelIds) m.setLabels(env, node.repo, node.item, { add: labelIds(env, node.repo, input.labelIds), remove: node.item.labels.filter((id) => !input.labelIds.includes(id)) });
    if (input.assigneeIds) {
      const wanted = logins(env, input.assigneeIds);
      m.setAssignees(env, node.repo, node.item, { add: wanted, remove: node.item.assignees.filter((login) => !wanted.includes(login)) });
    }
    if (input.state === "CLOSED") m.closeItem(env, node.repo, node.item);
    if (input.state === "OPEN") m.reopenItem(env, node.repo, node.item);
    return { issue: node, actor: actor(env, env.viewer) };
  },
  closeIssue: (env, input) => {
    const node = issueNode(env, input.issueId);
    m.closeItem(env, node.repo, node.item, input.stateReason ?? "COMPLETED");
    return { issue: node };
  },
  reopenIssue: (env, input) => {
    const node = issueNode(env, input.issueId);
    m.reopenItem(env, node.repo, node.item);
    return { issue: node };
  },
  addSubIssue: (env, input) => {
    const parent = issueNode(env, input.issueId);
    let child = input.subIssueId ? issueNode(env, input.subIssueId) : null;
    if (!child) {
      const match = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/u.exec(input.subIssueUrl ?? "");
      const repo = match && m.findRepo(env, match[1]);
      if (!repo) throw new ApiError("Either subIssueId or subIssueUrl must be provided");
      child = wrapItem(repo, m.demandItem(env, repo, match[2], "Issue"));
    }
    m.addSubIssue(env, parent, child, { replaceParent: Boolean(input.replaceParent) });
    return { issue: parent, subIssue: child };
  },
  removeSubIssue: (env, input) => {
    const parent = issueNode(env, input.issueId);
    const child = issueNode(env, input.subIssueId);
    m.removeSubIssue(env, parent, child);
    return { issue: parent, subIssue: child };
  },
  reprioritizeSubIssue: (env, input) => {
    const parent = issueNode(env, input.issueId);
    m.moveSubIssue(env, parent, issueNode(env, input.subIssueId), { after: input.afterId ? issueNode(env, input.afterId) : null, before: input.beforeId ? issueNode(env, input.beforeId) : null });
    return { issue: parent };
  },
  addBlockedBy: (env, input) => {
    const blocked = issueNode(env, input.issueId);
    const blocking = issueNode(env, input.blockingIssueId);
    m.addBlockedBy(env, blocked, blocking);
    return { issue: blocked, blockingIssue: blocking };
  },
  removeBlockedBy: (env, input) => {
    const blocked = issueNode(env, input.issueId);
    const blocking = issueNode(env, input.blockingIssueId);
    m.removeBlockedBy(env, blocked, blocking);
    return { issue: blocked, blockingIssue: blocking };
  },
  addLabelsToLabelable: (env, input) => labelable(env, input, (node, ids) => ({ add: ids })),
  removeLabelsFromLabelable: (env, input) => labelable(env, input, (node, ids) => ({ remove: ids })),
  clearLabelsFromLabelable: (env, input) => labelable(env, input, (node) => ({ remove: [...node.item.labels] })),
  createLabel: (env, input) => {
    const repo = repoNode(env, input.repositoryId);
    return { label: { __t: "Label", repo, label: m.createLabel(env, repo, input) } };
  },
  updateLabel: (env, input) => {
    const node = demandNode(env, input.id, "Label");
    m.editLabel(env, node.repo, node.label, input);
    return { label: node };
  },
  deleteLabel: (env, input) => {
    const node = demandNode(env, input.id, "Label");
    m.deleteLabel(env, node.repo, node.label);
    return {};
  },
  addAssigneesToAssignable: (env, input) => assignable(env, input, (who) => ({ add: who })),
  removeAssigneesFromAssignable: (env, input) => assignable(env, input, (who) => ({ remove: who })),
  createPullRequest: (env, input) => {
    const repo = repoNode(env, input.repositoryId);
    return { pullRequest: wrapItem(repo, m.createPull(env, repo, { title: input.title, body: input.body ?? "", head: input.headRefName, base: input.baseRefName, draft: input.draft })) };
  },
  updatePullRequest: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    m.editItem(env, node.repo, node.item, { title: input.title, body: input.body, milestone: input.milestoneId });
    if (input.baseRefName) m.setBase(env, node.repo, node.item, input.baseRefName);
    if (input.labelIds) m.setLabels(env, node.repo, node.item, { add: labelIds(env, node.repo, input.labelIds), remove: node.item.labels.filter((id) => !input.labelIds.includes(id)) });
    if (input.state === "CLOSED") m.closeItem(env, node.repo, node.item);
    if (input.state === "OPEN") m.reopenItem(env, node.repo, node.item);
    return { pullRequest: node, actor: actor(env, env.viewer) };
  },
  markPullRequestReadyForReview: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    if (!m.setDraft(env, node.repo, node.item, false)) throw new ApiError("Pull request is not in draft state");
    return { pullRequest: node };
  },
  convertPullRequestToDraft: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    m.setDraft(env, node.repo, node.item, true);
    return { pullRequest: node };
  },
  closePullRequest: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    m.closeItem(env, node.repo, node.item);
    return { pullRequest: node };
  },
  reopenPullRequest: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    m.reopenItem(env, node.repo, node.item);
    return { pullRequest: node };
  },
  mergePullRequest: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    m.mergePull(env, node.repo, node.item, { method: (input.mergeMethod ?? "MERGE").toLowerCase(), headline: input.commitHeadline, body: input.commitBody, expectedHead: input.expectedHeadOid });
    return { pullRequest: node, actor: actor(env, env.viewer) };
  },
  addPullRequestReview: (env, input) => {
    const node = pullNode(env, input.pullRequestId);
    if (input.comments?.length) throw new ApiError("The stand-in does not support review comments by diff position; use threads.");
    const made = m.addReview(env, node.repo, node.item, { event: input.event ?? "COMMENT", body: input.body ?? "", pending: !input.event });
    for (const thread of input.threads ?? []) m.addThread(env, node.repo, node.item, { path: thread.path, line: thread.line, startLine: thread.startLine, side: thread.side ?? "RIGHT", body: thread.body, review: made });
    const wrapper = { __t: "PullRequestReview", repo: node.repo, item: node.item, review: made };
    return { pullRequestReview: wrapper, reviewEdge: { __t: "PullRequestReviewEdge", node: wrapper, cursor: made.id } };
  },
  submitPullRequestReview: (env, input) => {
    let found = input.pullRequestReviewId ? review(env, input.pullRequestReviewId) : null;
    if (!found) {
      const node = pullNode(env, input.pullRequestId);
      const pending = node.item.pr.reviews.find((one) => one.state === "PENDING" && one.author === env.viewer);
      if (!pending) throw new ApiError("No pending review to submit");
      found = { repo: node.repo, item: node.item, review: pending };
    }
    m.submitReview(env, found.item, found.review, input);
    return { pullRequestReview: reviewWrapper(found) };
  },
  addPullRequestReviewThread: (env, input) => {
    const found = input.pullRequestReviewId ? review(env, input.pullRequestReviewId) : null;
    const node = found ?? pullNode(env, input.pullRequestId);
    const { thread } = m.addThread(env, node.repo, node.item, { path: input.path, line: input.line, startLine: input.startLine, side: input.side ?? "RIGHT", body: input.body, subjectType: input.subjectType ?? "LINE", review: found?.review });
    return { thread: wrapThread(node.repo, node.item, thread) };
  },
  addPullRequestReviewThreadReply: (env, input) => {
    const node = threadOf(env, input.pullRequestReviewThreadId);
    const parent = input.pullRequestReviewId ? review(env, input.pullRequestReviewId).review : null;
    const comment = m.replyThread(env, node.repo, node.item, node.thread, input.body, parent);
    return { comment: wrapReviewComment(node.repo, node.item, node.thread, comment) };
  },
  addPullRequestReviewComment: (env, input) => {
    if (!input.inReplyTo) throw new ApiError("The stand-in only supports replies here; use addPullRequestReviewThread for new comments.");
    const node = demandNode(env, input.inReplyTo, "PullRequestReviewComment");
    const comment = m.replyThread(env, node.repo, node.item, node.thread, input.body);
    return { comment: wrapReviewComment(node.repo, node.item, node.thread, comment) };
  },
  updatePullRequestReviewComment: (env, input) => {
    const node = demandNode(env, input.pullRequestReviewCommentId, "PullRequestReviewComment");
    m.editComment(env, { repo: node.repo, comment: node.comment }, input.body);
    return { pullRequestReviewComment: node };
  },
  resolveReviewThread: (env, input) => {
    const node = threadOf(env, input.threadId);
    m.resolveThread(env, node.repo, node.item, node.thread, true);
    return { thread: node };
  },
  unresolveReviewThread: (env, input) => {
    const node = threadOf(env, input.threadId);
    m.resolveThread(env, node.repo, node.item, node.thread, false);
    return { thread: node };
  },
  createProjectV2: (env, input) => {
    const owner = demandNode(env, input.ownerId, "User", "Organization").login;
    const repo = input.repositoryId ? repoNode(env, input.repositoryId) : null;
    const project = m.createProject(env, owner, input.title);
    if (repo) m.linkProject(env, project, repo);
    return { projectV2: wrapProject(project) };
  },
  updateProjectV2: (env, input) => {
    const project = projectNode(env, input.projectId);
    for (const key of ["title", "shortDescription", "readme", "public", "closed"]) if (input[key] !== undefined && input[key] !== null) project[key] = input[key];
    if (input.closed !== undefined) project.closedAt = input.closed ? m.now() : null;
    project.updatedAt = m.now();
    return { projectV2: wrapProject(project) };
  },
  linkProjectV2ToRepository: (env, input) => {
    const repo = repoNode(env, input.repositoryId);
    m.linkProject(env, projectNode(env, input.projectId), repo);
    return { repository: wrapRepo(repo) };
  },
  unlinkProjectV2FromRepository: (env, input) => {
    const repo = repoNode(env, input.repositoryId);
    const project = projectNode(env, input.projectId);
    project.repos = project.repos.filter((name) => name !== m.fullName(repo));
    return { repository: wrapRepo(repo) };
  },
  addProjectV2ItemById: (env, input) => {
    const project = projectNode(env, input.projectId);
    const node = itemNode(env, input.contentId);
    return { item: wrapEntry(project, m.addProjectItem(env, project, node.repo, node.item)) };
  },
  addProjectV2DraftIssue: (env, input) => {
    const project = projectNode(env, input.projectId);
    return { projectItem: wrapEntry(project, m.addDraft(env, project, { title: input.title, body: input.body ?? "", assignees: logins(env, input.assigneeIds) })) };
  },
  updateProjectV2ItemFieldValue: (env, input) => {
    const project = projectNode(env, input.projectId);
    const entry = m.demandProjectItem(project, input.itemId);
    m.setValue(env, project, entry, m.demandField(project, input.fieldId), input.value);
    return { projectV2Item: wrapEntry(project, entry) };
  },
  clearProjectV2ItemFieldValue: (env, input) => {
    const project = projectNode(env, input.projectId);
    const entry = m.demandProjectItem(project, input.itemId);
    m.setValue(env, project, entry, m.demandField(project, input.fieldId), null);
    return { projectV2Item: wrapEntry(project, entry) };
  },
  updateProjectV2Field: (env, input) => {
    const node = demandNode(env, input.fieldId, "ProjectV2Field", "ProjectV2SingleSelectField", "ProjectV2IterationField");
    m.updateField(env, node.project, node.field, input);
    return { projectV2Field: node };
  },
  createProjectV2Field: (env, input) => {
    const project = projectNode(env, input.projectId);
    return { projectV2Field: wrapField(project, m.createField(env, project, input)) };
  },
  deleteProjectV2Item: (env, input) => {
    const project = projectNode(env, input.projectId);
    const entry = m.demandProjectItem(project, input.itemId);
    m.deleteProjectItem(project, entry);
    return { deletedItemId: entry.id };
  },
  updateProjectV2ItemPosition: (env, input) => {
    const project = projectNode(env, input.projectId);
    const after = input.afterId ? m.demandProjectItem(project, input.afterId) : null;
    m.moveProjectItem(project, m.demandProjectItem(project, input.itemId), after);
    return { items: { __t: "ProjectV2ItemConnection", nodes: project.items.map((entry) => wrapEntry(project, entry)), totalCount: project.items.length, edges: [], pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null } } };
  },
  archiveProjectV2Item: (env, input) => archive(env, input, true),
  unarchiveProjectV2Item: (env, input) => archive(env, input, false),
  setIssueFieldValue: (env, input) => {
    const node = issueNode(env, input.issueId);
    m.demandWrite(env, node.repo);
    const fields = issueFieldsOf(env, node.repo.owner);
    node.item.fieldValues ??= [];
    for (const change of input.issueFields) {
      const field = fields.find((one) => one.id === change.fieldId);
      if (!field) throw notFound(`Could not resolve to a node with the global id of '${change.fieldId}'.`);
      node.item.fieldValues = node.item.fieldValues.filter((one) => one.fieldId !== field.id);
      if (change.delete) continue;
      const value = change.dateValue ?? change.textValue ?? change.numberValue ?? change.singleSelectOptionId;
      if (field.dataType === "DATE" && !/^\d{4}-\d{2}-\d{2}$/u.test(String(change.dateValue))) throw new ApiError("Date value must be in the format YYYY-MM-DD");
      node.item.fieldValues.push({ fieldId: field.id, value });
    }
    node.item.updatedAt = m.now();
    return { issue: node };
  },
  createLinkedBranch: (env, input) => {
    const node = issueNode(env, input.issueId);
    m.demandWrite(env, node.repo);
    const slug = node.item.title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
    const name = input.name || `${node.item.number}-${slug}`;
    if (!git.commitOf(node.repo, input.oid)) throw new ApiError("The given oid does not exist in the repository");
    if (git.headOf(node.repo, name)) throw new ApiError(`A ref named ${name} already exists`);
    git.createBranch(node.repo, name, input.oid);
    const linked = { id: m.newId(env, "LB").id, name };
    (node.item.linkedBranches ??= []).push(linked);
    return { issue: node, linkedBranch: { __t: "LinkedBranch", id: linked.id, ref: { __t: "Ref", repo: node.repo, branch: name } } };
  },
};

function archive(env, input, archived) {
  const project = projectNode(env, input.projectId);
  const entry = m.demandProjectItem(project, input.itemId);
  entry.isArchived = archived;
  return { item: wrapEntry(project, entry) };
}

export const mutations = Object.fromEntries(Object.entries(implementations).map(([name, run]) => [name, (source, args, env) => {
  const made = run(env, args.input);
  return payload(name[0].toUpperCase() + name.slice(1), { ...made, clientMutationId: args.input.clientMutationId });
}]));
