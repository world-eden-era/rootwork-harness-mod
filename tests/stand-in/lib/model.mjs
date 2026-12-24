// Was GitHub tut, einmal für alle drei Zugänge (graphql, REST, Befehle). Jede Funktion prüft erst alles und ändert dann; `env` ist { state, viewer }.
import { randomBytes } from "node:crypto";
import * as git from "./git.mjs";

/** Ein Fehler von GitHub selbst. `type` wie in GraphQL, `status` wie bei REST. */
export class ApiError extends Error {
  constructor(message, { type = "UNPROCESSABLE", status = 422 } = {}) {
    super(message);
    this.type = type;
    this.status = status;
  }
}
export const notFound = (message) => new ApiError(message, { type: "NOT_FOUND", status: 404 });
const forbidden = (message) => new ApiError(message, { type: "FORBIDDEN", status: 403 });

export const now = () => new Date().toISOString().replace(/\.\d{3}Z$/u, "Z");

/** Kennungen wie bei GitHub: eine Zeichenkette mit Vorsatz und eine Zahl. */
export function newId(env, prefix) {
  env.state.sequence = (env.state.sequence ?? 0) + 1;
  return { id: `${prefix}_kwSI${String(env.state.sequence).padStart(10, "0")}`, databaseId: 1000000000 + env.state.sequence };
}
const optionId = () => randomBytes(4).toString("hex");

// ── Konten, Repos ───────────────────────────────────────────────────────────
const byKey = (object, name) => Object.keys(object ?? {}).find((key) => key.toLowerCase() === String(name ?? "").toLowerCase());
export const accountOf = (state, login) => state.accounts[byKey(state.accounts, login)] ?? null;
export const orgOf = (state, login) => state.orgs?.[byKey(state.orgs, login)] ?? null;

export function findRepo(env, name) {
  return env.state.repos[byKey(env.state.repos, name)] ?? null;
}
export function demandRepo(env, name) {
  const repo = findRepo(env, name);
  if (!repo) throw notFound(`Could not resolve to a Repository with the name '${name}'.`);
  return repo;
}
export const fullName = (repo) => `${repo.owner}/${repo.name}`;
export const webUrl = (env, repo) => `https://${env.state.host}/${fullName(repo)}`;
export const itemUrl = (env, repo, item) => `${webUrl(env, repo)}/${item.kind === "PullRequest" ? "pull" : "issues"}/${item.number}`;
export const commentUrl = (env, repo, item, comment) => `${itemUrl(env, repo, item)}#issuecomment-${comment.databaseId}`;

const LEVELS = ["none", "read", "triage", "write", "maintain", "admin"];
export function permissionOf(repo, login) {
  const key = byKey(repo.permissions, login);
  return key ? repo.permissions[key] : repo.private ? "none" : "read";
}
export function demandWrite(env, repo) {
  if (LEVELS.indexOf(permissionOf(repo, env.viewer)) < LEVELS.indexOf("triage")) throw forbidden(`${env.viewer} does not have the correct permissions to execute this operation on ${fullName(repo)}.`);
}

export function createRepo(env, { owner, name, bare, description = "", isPrivate = true, defaultBranch = "main", permissions }) {
  const repo = { ...newId(env, "R"), owner, name, bare, description, private: isPrivate, defaultBranch, createdAt: now(), pushedAt: now(), hasIssuesEnabled: true, permissions, labels: [], milestones: [], items: {}, nextNumber: 1, checks: {}, statuses: {}, runs: [] };
  env.state.repos[`${owner}/${name}`] = repo;
  return repo;
}

// ── Karten und Pull Requests ────────────────────────────────────────────────
export const itemsOf = (repo) => Object.values(repo.items).sort((a, b) => a.number - b.number);
export const findItem = (repo, number) => repo.items[String(number)] ?? null;

export function demandItem(env, repo, number, kind) {
  const item = findItem(repo, number);
  if (!item || (kind && item.kind !== kind)) {
    throw notFound(kind === "PullRequest" ? `Could not resolve to a PullRequest with the number of ${number}.` : kind === "Issue" ? `Could not resolve to an Issue with the number of ${number}.` : `Could not resolve to an issue or pull request with the number of ${number}.`);
  }
  return item;
}

const touch = (item) => { item.updatedAt = now(); };
const event = (env, item, type, extra = {}) => { item.timeline.push({ type, id: newId(env, "EV").id, createdAt: now(), actor: env.viewer, ...extra }); };

function demandTitle(title) {
  if (!String(title ?? "").trim()) throw new ApiError("Title can't be blank");
  if ([...String(title)].length > 256) throw new ApiError("Title is too long (maximum is 256 characters)");
  return String(title);
}
export function demandLogins(env, logins) {
  return logins.map((login) => {
    const account = accountOf(env.state, login);
    if (!account) throw notFound(`Could not resolve to a User with the login of '${login}'.`);
    return account.login;
  });
}

export function createIssue(env, repo, { title, body = "", assignees = [], labels = [], milestone = null }) {
  if (!repo.hasIssuesEnabled) throw new ApiError("Issues are disabled for this repository");
  const who = demandLogins(env, assignees);
  const issue = {
    kind: "Issue", number: repo.nextNumber, ...newId(env, "I"), title: demandTitle(title), body: String(body ?? "").replace(/\r\n/gu, "\n"), state: "OPEN", stateReason: null,
    author: env.viewer, assignees: who, labels: [...labels], milestone, createdAt: now(), updatedAt: now(), closedAt: null, closedBy: null, lastEditedAt: null, editor: null,
    comments: [], edits: [], timeline: [], parent: null, subIssues: [], blockedBy: [],
  };
  repo.nextNumber += 1;
  repo.items[String(issue.number)] = issue;
  return issue;
}

/** Jede Änderung eines Texts steht in userContentEdits; der erste Eintrag ist die ursprüngliche Fassung. */
function recordEdit(env, subject, body) {
  if (!subject.edits.length) subject.edits.push({ id: newId(env, "UCE").id, editedAt: subject.createdAt, editor: subject.author, diff: subject.body });
  subject.lastEditedAt = now();
  subject.editor = env.viewer;
  subject.body = body;
  subject.edits.push({ id: newId(env, "UCE").id, editedAt: subject.lastEditedAt, editor: env.viewer, diff: body });
}

export function editItem(env, repo, item, { title, body, milestone }) {
  demandWrite(env, repo);
  if (title !== undefined && title !== null && title !== item.title) {
    const renamed = demandTitle(title);
    event(env, item, "RenamedTitleEvent", { previousTitle: item.title, currentTitle: renamed });
    item.title = renamed;
  }
  if (body !== undefined && body !== null) {
    const text = String(body).replace(/\r\n/gu, "\n");
    if (text !== item.body) recordEdit(env, item, text);
  }
  if (milestone !== undefined) item.milestone = milestone;
  touch(item);
}

export function addComment(env, repo, item, body) {
  if (!String(body ?? "").trim()) throw new ApiError("Body cannot be blank");
  if (String(body).length > 65536) throw new ApiError("Body is too long (maximum is 65536 characters)");
  const comment = { ...newId(env, "IC"), body: String(body).replace(/\r\n/gu, "\n"), author: env.viewer, createdAt: now(), updatedAt: now(), lastEditedAt: null, editor: null, edits: [] };
  item.comments.push(comment);
  touch(item);
  return comment;
}

export function findComment(env, match) {
  for (const repo of Object.values(env.state.repos)) {
    for (const item of Object.values(repo.items)) {
      const comment = item.comments.find(match);
      if (comment) return { repo, item, comment };
    }
  }
  return null;
}

export function editComment(env, found, body) {
  if (!String(body ?? "").trim()) throw new ApiError("Body cannot be blank");
  if (found.comment.author !== env.viewer) demandWrite(env, found.repo);
  const text = String(body).replace(/\r\n/gu, "\n");
  if (text !== found.comment.body) { recordEdit(env, found.comment, text); found.comment.updatedAt = found.comment.lastEditedAt; }
  return found.comment;
}

export function deleteComment(env, found) {
  if (found.comment.author !== env.viewer) demandWrite(env, found.repo);
  found.item.comments = found.item.comments.filter((comment) => comment !== found.comment);
}

// ── Etiketten, Meilensteine, Zuständige ─────────────────────────────────────
export const findLabel = (repo, name) => repo.labels.find((label) => label.name.toLowerCase() === String(name).toLowerCase()) ?? null;
export const labelById = (repo, id) => repo.labels.find((label) => label.id === id) ?? null;
export const labelsOf = (repo, item) => item.labels.map((id) => labelById(repo, id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));

const color = (value) => {
  const text = String(value ?? "ededed").replace(/^#/u, "").toLowerCase();
  if (!/^[0-9a-f]{6}$/u.test(text)) throw new ApiError("Color is invalid: expected a 6 character hex code");
  return text;
};
export function createLabel(env, repo, { name, color: hex, description = "" }) {
  demandWrite(env, repo);
  if (!String(name ?? "").trim()) throw new ApiError("Name can't be blank");
  if (findLabel(repo, name)) throw new ApiError("Name has already been taken");
  if (String(description ?? "").length > 100) throw new ApiError("Description is too long (maximum is 100 characters)");
  const label = { ...newId(env, "LA"), name: String(name), color: color(hex), description: String(description ?? ""), isDefault: false, createdAt: now(), updatedAt: now() };
  repo.labels.push(label);
  return label;
}
export function editLabel(env, repo, label, { name, color: hex, description }) {
  demandWrite(env, repo);
  if (name && name !== label.name && findLabel(repo, name)) throw new ApiError("Name has already been taken");
  if (name) label.name = name;
  if (hex) label.color = color(hex);
  if (description !== undefined && description !== null) label.description = description;
  label.updatedAt = now();
  return label;
}
export function deleteLabel(env, repo, label) {
  demandWrite(env, repo);
  repo.labels = repo.labels.filter((entry) => entry !== label);
  for (const item of Object.values(repo.items)) item.labels = item.labels.filter((id) => id !== label.id);
}

export function setLabels(env, repo, item, { add = [], remove = [] }) {
  demandWrite(env, repo);
  let changed = false;
  for (const id of add) if (!item.labels.includes(id)) { item.labels.push(id); changed = true; event(env, item, "LabeledEvent", { label: labelById(repo, id).name }); }
  for (const id of remove) if (item.labels.includes(id)) { item.labels = item.labels.filter((entry) => entry !== id); changed = true; event(env, item, "UnlabeledEvent", { label: labelById(repo, id)?.name }); }
  if (changed) touch(item);
}

export function setAssignees(env, repo, item, { add = [], remove = [] }) {
  demandWrite(env, repo);
  const wanted = demandLogins(env, add);
  for (const login of wanted) {
    if (item.assignees.includes(login)) continue;
    if (item.assignees.length >= 10) break;
    item.assignees.push(login);
    event(env, item, "AssignedEvent", { assignee: login });
  }
  for (const login of remove) {
    const found = item.assignees.find((entry) => entry.toLowerCase() === login.toLowerCase());
    if (!found) continue;
    item.assignees = item.assignees.filter((entry) => entry !== found);
    event(env, item, "UnassignedEvent", { assignee: found });
  }
  touch(item);
}

export function createMilestone(env, repo, { title, description = "", dueOn = null, state = "open" }) {
  demandWrite(env, repo);
  if (!String(title ?? "").trim()) throw new ApiError("Title can't be blank");
  if (repo.milestones.some((entry) => entry.title === title)) throw new ApiError("Validation Failed: title already_exists");
  const milestone = { ...newId(env, "MI"), number: repo.milestones.length + 1, title, description, dueOn: dueOn ? git.utc(dueOn) : null, state: state.toUpperCase(), createdAt: now(), updatedAt: now(), author: env.viewer };
  repo.milestones.push(milestone);
  return milestone;
}

// ── Schließen, Unterkarten, Abhängigkeiten ──────────────────────────────────
export function closeItem(env, repo, item, reason = "COMPLETED") {
  if (item.author !== env.viewer) demandWrite(env, repo);
  if (item.state === "CLOSED") return false;
  item.state = "CLOSED";
  item.stateReason = item.kind === "Issue" ? reason : null;
  item.closedAt = now();
  item.closedBy = env.viewer;
  if (item.kind === "PullRequest") freezePull(env, repo, item);
  event(env, item, "ClosedEvent", { stateReason: item.stateReason });
  touch(item);
  return true;
}
export function reopenItem(env, repo, item) {
  if (item.author !== env.viewer) demandWrite(env, repo);
  if (item.state === "OPEN") return false;
  if (item.pr?.merged) throw new ApiError("Could not reopen the pull request: it was merged");
  if (item.pr && !git.headOf(repo, item.pr.headRefName)) throw new ApiError("Could not reopen the pull request: the head branch is gone");
  item.state = "OPEN";
  item.stateReason = item.kind === "Issue" ? "REOPENED" : null;
  item.closedAt = null;
  item.closedBy = null;
  event(env, item, "ReopenedEvent");
  touch(item);
  return true;
}

export const refOf = (repo, item) => ({ repo: fullName(repo), number: item.number });
export function resolveRef(env, ref) {
  const repo = ref && findRepo(env, ref.repo);
  const item = repo && findItem(repo, ref.number);
  return item ? { repo, item } : null;
}
const sameRef = (a, b) => a.repo.toLowerCase() === b.repo.toLowerCase() && a.number === b.number;

export function addSubIssue(env, parent, child, { replaceParent = false } = {}) {
  demandWrite(env, parent.repo);
  if (parent.item === child.item) throw new ApiError("An issue cannot be a sub-issue of itself");
  const ref = refOf(child.repo, child.item);
  if (parent.item.subIssues.some((entry) => sameRef(entry, ref))) throw new ApiError("Issue may not contain duplicate sub-issues");
  if (child.item.parent && !replaceParent) throw new ApiError("Sub issue may only have one parent");
  for (let up = parent.item.parent; up; up = resolveRef(env, up)?.item.parent) if (sameRef(up, ref)) throw new ApiError("Sub-issues cannot form a cycle");
  if (child.item.parent) removeSubIssue(env, resolveRef(env, child.item.parent), child);
  parent.item.subIssues.push(ref);
  child.item.parent = refOf(parent.repo, parent.item);
  event(env, parent.item, "SubIssueAddedEvent", { subIssue: ref });
  event(env, child.item, "ParentIssueAddedEvent", { parent: child.item.parent });
  touch(parent.item);
  touch(child.item);
  // Voreinstellung jedes Boards („Auto-add sub-issues to project“): Die Unterkarte kommt auf die Boards der Auftragskarte.
  for (const project of env.state.projects) if (project.autoAddSubIssues && findProjectItem(project, parent.repo, parent.item)) addProjectItem(env, project, child.repo, child.item);
}
export function removeSubIssue(env, parent, child) {
  demandWrite(env, parent.repo);
  const ref = refOf(child.repo, child.item);
  if (!parent.item.subIssues.some((entry) => sameRef(entry, ref))) throw new ApiError("The issue is not a sub-issue of the parent");
  parent.item.subIssues = parent.item.subIssues.filter((entry) => !sameRef(entry, ref));
  child.item.parent = null;
  touch(parent.item);
}
export function moveSubIssue(env, parent, child, { after = null, before = null }) {
  demandWrite(env, parent.repo);
  const list = parent.item.subIssues;
  const at = (found) => list.findIndex((entry) => sameRef(entry, refOf(found.repo, found.item)));
  const from = at(child);
  const anchor = after ?? before;
  if (from < 0 || !anchor || at(anchor) < 0) throw new ApiError("The issue is not a sub-issue of the parent");
  const [moved] = list.splice(from, 1);
  list.splice(at(anchor) + (after ? 1 : 0), 0, moved);
  touch(parent.item);
}

export function addBlockedBy(env, blocked, blocking) {
  demandWrite(env, blocked.repo);
  if (blocked.item === blocking.item) throw new ApiError("An issue cannot block itself");
  const ref = refOf(blocking.repo, blocking.item);
  if (blocked.item.blockedBy.some((entry) => sameRef(entry, ref))) throw new ApiError("Target issue has already been added as a dependency");
  blocked.item.blockedBy.push(ref);
  event(env, blocked.item, "BlockedByAddedEvent", { blockingIssue: ref });
  touch(blocked.item);
}
export function removeBlockedBy(env, blocked, blocking) {
  demandWrite(env, blocked.repo);
  const ref = refOf(blocking.repo, blocking.item);
  blocked.item.blockedBy = blocked.item.blockedBy.filter((entry) => !sameRef(entry, ref));
  touch(blocked.item);
}
export function blockingOf(env, repo, item) {
  const ref = refOf(repo, item);
  return Object.values(env.state.repos).flatMap((other) => itemsOf(other).filter((entry) => entry.blockedBy?.some((b) => sameRef(b, ref))).map((entry) => ({ repo: other, item: entry })));
}

// ── Boards ──────────────────────────────────────────────────────────────────
const STATUS_DEFAULT = [["Todo", "GREEN", "This item hasn't been started"], ["In Progress", "YELLOW", "This is actively being worked on"], ["Done", "PURPLE", "This has been completed"]];
const BUILT_IN = [["Title", "TITLE"], ["Assignees", "ASSIGNEES"], ["Status", "SINGLE_SELECT"], ["Labels", "LABELS"], ["Linked pull requests", "LINKED_PULL_REQUESTS"], ["Milestone", "MILESTONE"], ["Repository", "REPOSITORY"],
  ["Reviewers", "REVIEWERS"], ["Parent issue", "PARENT_ISSUE"], ["Sub-issues progress", "SUB_ISSUES_PROGRESS"], ["Created", "CREATED"], ["Updated", "UPDATED"], ["Closed", "CLOSED"]];

export const COLORS = ["GRAY", "BLUE", "GREEN", "YELLOW", "ORANGE", "RED", "PINK", "PURPLE"];
export function makeOptions(options) {
  const seen = new Set();
  return options.map((option) => {
    const name = String(option.name ?? "").trim();
    if (!name) throw new ApiError("Name can't be blank");
    if (seen.has(name.toLowerCase())) throw new ApiError("Name has already been taken");
    seen.add(name.toLowerCase());
    if (!COLORS.includes(option.color)) throw new ApiError(`Color ${option.color} is not a valid option color`);
    return { id: optionId(), name, color: option.color, description: String(option.description ?? "") };
  });
}

export function ownerExists(env, login) { return orgOf(env.state, login) ?? accountOf(env.state, login); }
export const projectsOfOwner = (env, login) => env.state.projects.filter((project) => project.owner.toLowerCase() === login.toLowerCase()).sort((a, b) => a.number - b.number);
export const projectByNumber = (env, login, number) => projectsOfOwner(env, login).find((project) => project.number === Number(number)) ?? null;
export function demandProject(env, login, number) {
  const project = projectByNumber(env, login, number);
  if (!project) throw notFound(`Could not resolve to a ProjectV2 with the number ${number}.`);
  return project;
}
export const projectUrl = (env, project) => `https://${env.state.host}/${orgOf(env.state, project.owner) ? "orgs" : "users"}/${project.owner}/projects/${project.number}`;

export function createProject(env, owner, title) {
  const found = ownerExists(env, owner);
  if (!found) throw notFound(`Could not resolve to a node with the global id of '${owner}'.`);
  if (!String(title ?? "").trim()) throw new ApiError("Title can't be blank");
  const number = Math.max(0, ...projectsOfOwner(env, found.login).map((project) => project.number)) + 1;
  const made = {
    ...newId(env, "PVT"), number, owner: found.login, title: String(title), shortDescription: "", readme: "", public: false, closed: false, closedAt: null, createdAt: now(), updatedAt: now(),
    creator: env.viewer, repos: [], items: [], autoAddSubIssues: true, fields: [],
  };
  for (const [name, dataType] of BUILT_IN) {
    const field = { ...newId(env, dataType === "SINGLE_SELECT" ? "PVTSSF" : "PVTF"), name, dataType };
    if (dataType === "SINGLE_SELECT") field.options = makeOptions(STATUS_DEFAULT.map(([option, hue, description]) => ({ name: option, color: hue, description })));
    made.fields.push(field);
  }
  env.state.projects.push(made);
  return made;
}

export function linkProject(env, project, repo) {
  demandWrite(env, repo);
  if (repo.owner.toLowerCase() !== project.owner.toLowerCase()) throw new ApiError("The repository and project must have the same owner");
  const name = fullName(repo);
  if (!project.repos.some((entry) => entry.toLowerCase() === name.toLowerCase())) project.repos.push(name);
}
export const projectsOfRepo = (env, repo) => env.state.projects.filter((project) => project.repos.some((name) => name.toLowerCase() === fullName(repo).toLowerCase())).sort((a, b) => a.number - b.number);

export function findProjectItem(project, repo, item) {
  const ref = refOf(repo, item);
  return project.items.find((entry) => entry.ref && sameRef(entry.ref, ref)) ?? null;
}
export function addProjectItem(env, project, repo, item) {
  const known = findProjectItem(project, repo, item);
  if (known) return known;
  const made = { ...newId(env, "PVTI"), type: item.kind === "PullRequest" ? "PULL_REQUEST" : "ISSUE", ref: refOf(repo, item), values: {}, createdAt: now(), updatedAt: now(), creator: env.viewer, isArchived: false };
  project.items.push(made);
  event(env, item, "AddedToProjectV2Event", { project: project.id });
  return made;
}
export function addDraft(env, project, { title, body = "", assignees = [] }) {
  const made = { ...newId(env, "PVTI"), type: "DRAFT_ISSUE", ref: null, draft: { ...newId(env, "DI"), title: demandTitle(title), body, assignees: demandLogins(env, assignees) }, values: {}, createdAt: now(), updatedAt: now(), creator: env.viewer, isArchived: false };
  project.items.push(made);
  return made;
}
export function demandField(project, id) {
  const field = project.fields.find((entry) => entry.id === id);
  if (!field) throw notFound(`Could not resolve to a node with the global id of '${id}'.`);
  return field;
}
export function demandProjectItem(project, id) {
  const item = project.items.find((entry) => entry.id === id);
  if (!item) throw notFound(`Could not resolve to a node with the global id of '${id}'.`);
  return item;
}

/** `value`: { singleSelectOptionId } | { text } | { number } | { date } | { iterationId }; null leert das Feld. */
export function setValue(env, project, item, field, value) {
  const previous = item.values[field.id];
  if (value === null) delete item.values[field.id];
  else {
    const keys = Object.keys(value).filter((key) => value[key] !== null && value[key] !== undefined);
    if (keys.length !== 1) throw new ApiError("Exactly one of the value arguments must be provided");
    const [key] = keys;
    const wanted = { SINGLE_SELECT: "singleSelectOptionId", TEXT: "text", NUMBER: "number", DATE: "date", ITERATION: "iterationId" }[field.dataType];
    if (!wanted) throw new ApiError(`The field of type ${field.dataType.toLowerCase()} is currently not supported for this mutation`);
    if (key !== wanted) throw new ApiError(`Did not receive a valid value for the field of type ${field.dataType.toLowerCase()}`);
    if (key === "singleSelectOptionId" && !field.options.some((option) => option.id === value[key])) throw new ApiError("The single select option Id does not belong to the field");
    item.values[field.id] = { [key]: value[key] };
  }
  item.updatedAt = now();
  project.updatedAt = now();
  if (field.name === "Status" && item.ref) {
    const found = resolveRef(env, item.ref);
    const name = (entry) => field.options.find((option) => option.id === entry?.singleSelectOptionId)?.name ?? "";
    if (found && name(previous) !== name(item.values[field.id])) event(env, found.item, "ProjectV2ItemStatusChangedEvent", { project: project.id, previousStatus: name(previous), status: name(item.values[field.id]) });
  }
}

/** Wie GitHub: Neue Optionen bekommen neue Kennungen, und Werte mit den alten sind danach leer. */
export function updateField(env, project, field, { name, singleSelectOptions }) {
  if (singleSelectOptions) {
    if (field.dataType !== "SINGLE_SELECT") throw new ApiError("Single select options can only be set on single select fields");
    if (!singleSelectOptions.length) throw new ApiError("Single select options can't be empty");
    field.options = makeOptions(singleSelectOptions);
    for (const item of project.items) delete item.values[field.id];
  }
  if (name) {
    if (project.fields.some((entry) => entry !== field && entry.name.toLowerCase() === name.toLowerCase())) throw new ApiError("Name has already been taken");
    field.name = name;
  }
  project.updatedAt = now();
  return field;
}
export function createField(env, project, { name, dataType, singleSelectOptions }) {
  if (!String(name ?? "").trim()) throw new ApiError("Name can't be blank");
  if (project.fields.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) throw new ApiError("Name has already been taken");
  if (dataType === "SINGLE_SELECT" && !singleSelectOptions?.length) throw new ApiError("Single select options can't be empty");
  if (dataType === "ITERATION") throw new ApiError("The stand-in does not support iteration fields");
  const field = { ...newId(env, dataType === "SINGLE_SELECT" ? "PVTSSF" : "PVTF"), name, dataType, ...(dataType === "SINGLE_SELECT" ? { options: makeOptions(singleSelectOptions) } : {}) };
  project.fields.push(field);
  return field;
}
export function deleteProjectItem(project, item) {
  project.items = project.items.filter((entry) => entry !== item);
}
export function moveProjectItem(project, item, after) {
  project.items = project.items.filter((entry) => entry !== item);
  project.items.splice(after ? project.items.indexOf(after) + 1 : 0, 0, item);
}

/** Alle Einträge einer Karte auf allen Boards: [{ project, item }]. */
export const placesOf = (env, repo, item) => env.state.projects.map((project) => ({ project, item: findProjectItem(project, repo, item) })).filter((entry) => entry.item);

export function statusOf(project, entry) {
  const field = project.fields.find((one) => one.name === "Status");
  const option = field?.options?.find((one) => one.id === entry.values[field.id]?.singleSelectOptionId);
  return option?.name ?? null;
}

// ── Pull Requests ───────────────────────────────────────────────────────────
export const headOid = (repo, item) => item.pr.merged || item.state === "CLOSED" ? item.pr.headRefOid : git.headOf(repo, item.pr.headRefName) ?? item.pr.headRefOid;
export const baseOid = (repo, item) => item.pr.merged || item.state === "CLOSED" ? item.pr.baseRefOid : git.headOf(repo, item.pr.baseRefName) ?? item.pr.baseRefOid;

/** Nach Schließen oder Mergen bleibt der Vergleich, wie er war. */
function freezePull(env, repo, item) {
  item.pr.headRefOid = git.headOf(repo, item.pr.headRefName) ?? item.pr.headRefOid;
  item.pr.baseRefOid = git.headOf(repo, item.pr.baseRefName) ?? item.pr.baseRefOid;
  git.keepPull(repo, item.number, item.pr.headRefOid, item.pr.baseRefOid);
}
export const comparison = (repo, item) => ({ from: baseOid(repo, item), to: headOid(repo, item) });
export const changedFiles = (repo, item, options) => git.files(repo, baseOid(repo, item), headOid(repo, item), options);
export const pullCommits = (repo, item) => git.commits(repo, baseOid(repo, item), headOid(repo, item));
export const mergeableOf = (repo, item) => (item.state !== "OPEN" ? "UNKNOWN" : git.mergeable(repo, git.headOf(repo, item.pr.baseRefName), git.headOf(repo, item.pr.headRefName)));

const branchName = (repo, head) => String(head ?? "").replace(new RegExp(`^${repo.owner}:`, "iu"), "").replace(/^refs\/heads\//u, "");

export function createPull(env, repo, { title, body = "", head, base, draft = false }) {
  const headRefName = branchName(repo, head);
  const baseRefName = branchName(repo, base || repo.defaultBranch);
  if (headRefName.includes(":")) throw new ApiError("Head sha can't be blank, Base sha can't be blank, No commits between base and head: forks are not supported by the stand-in");
  const headRefOid = git.headOf(repo, headRefName);
  const baseRefOid = git.headOf(repo, baseRefName);
  if (!headRefOid) throw new ApiError(`Head sha can't be blank, Head repository can't be blank, No commits between ${baseRefName} and ${headRefName}, Head ref must be a branch`);
  if (!baseRefOid) throw new ApiError("Base sha can't be blank, Base ref must be a branch");
  if (!git.commits(repo, baseRefOid, headRefOid).length) throw new ApiError(`No commits between ${baseRefName} and ${headRefName}`);
  const open = itemsOf(repo).find((item) => item.pr && item.state === "OPEN" && item.pr.headRefName === headRefName && item.pr.baseRefName === baseRefName);
  if (open) throw new ApiError(`A pull request already exists for ${repo.owner}:${headRefName}.`);
  const item = {
    kind: "PullRequest", number: repo.nextNumber, ...newId(env, "PR"), title: demandTitle(title), body: String(body ?? "").replace(/\r\n/gu, "\n"), state: "OPEN", stateReason: null,
    author: env.viewer, assignees: [], labels: [], milestone: null, createdAt: now(), updatedAt: now(), closedAt: null, closedBy: null, lastEditedAt: null, editor: null,
    comments: [], edits: [], timeline: [],
    pr: { headRefName, baseRefName, headRefOid, baseRefOid, isDraft: Boolean(draft), merged: false, mergedAt: null, mergedBy: null, mergeCommit: null, reviews: [], threads: [] },
  };
  repo.nextNumber += 1;
  repo.items[String(item.number)] = item;
  git.keepPull(repo, item.number, headRefOid, baseRefOid);
  return item;
}

export function setBase(env, repo, item, base) {
  demandWrite(env, repo);
  if (!git.headOf(repo, base)) throw new ApiError("Proposed base branch was not found");
  item.pr.baseRefName = base;
  touch(item);
}

export function setDraft(env, repo, item, draft) {
  if (item.author !== env.viewer) demandWrite(env, repo);
  if (item.state !== "OPEN") throw new ApiError("Pull request is closed");
  if (item.pr.isDraft === draft) return false;
  item.pr.isDraft = draft;
  event(env, item, draft ? "ConvertToDraftEvent" : "ReadyForReviewEvent");
  touch(item);
  return true;
}

const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/giu;
/** Die Karten, die ein Pull Request schließt. Wie GitHub nur, wenn er in den Standardzweig geht. */
export function closingIssues(env, repo, item) {
  if (item.pr.baseRefName !== repo.defaultBranch) return [];
  const found = new Map();
  for (const [, other, number] of String(item.body).matchAll(CLOSING)) {
    const target = other ? findRepo(env, other) : repo;
    const issue = target && findItem(target, number);
    if (issue?.kind === "Issue") found.set(`${fullName(target)}#${number}`, { repo: target, item: issue });
  }
  return [...found.values()];
}

export function mergePull(env, repo, item, { method = "merge", headline, body, expectedHead, deleteBranch = false }) {
  demandWrite(env, repo);
  if (item.pr.merged) throw new ApiError("Pull Request is already merged");
  if (item.state !== "OPEN") throw new ApiError("Pull Request is closed");
  if (item.pr.isDraft) throw new ApiError("Pull Request is still a draft");
  const head = git.headOf(repo, item.pr.headRefName);
  if (!head) throw new ApiError("Head branch was deleted");
  if (expectedHead && expectedHead !== head) throw new ApiError("Head branch was modified. Review and try the merge again.");
  if (git.mergeable(repo, git.headOf(repo, item.pr.baseRefName), head) !== "MERGEABLE") throw new ApiError("Pull Request is not mergeable");
  const list = pullCommits(repo, item);
  const closes = closingIssues(env, repo, item);
  const subject = headline ?? (method === "squash" ? `${list.length === 1 ? list[0].messageHeadline : item.title} (#${item.number})` : `Merge pull request #${item.number} from ${repo.owner}/${item.pr.headRefName}`);
  const text = body ?? (method === "squash" ? (list.length === 1 ? list[0].messageBody : list.map((commit) => `* ${commit.messageHeadline}`).join("\n")) : item.title);
  freezePull(env, repo, item);
  const oid = git.mergePull(repo, { base: item.pr.baseRefName, head, method, headline: subject, body: text, login: env.viewer });
  Object.assign(item.pr, { merged: true, mergedAt: now(), mergedBy: env.viewer, mergeCommit: oid, headRefOid: head });
  Object.assign(item, { state: "CLOSED", closedAt: item.pr.mergedAt, closedBy: env.viewer });
  event(env, item, "MergedEvent", { commit: oid, mergeRefName: item.pr.baseRefName });
  event(env, item, "ClosedEvent");
  touch(item);
  repo.pushedAt = now();
  for (const { repo: target, item: issue } of closes) {
    if (issue.state === "CLOSED") continue;
    Object.assign(issue, { state: "CLOSED", stateReason: "COMPLETED", closedAt: item.pr.mergedAt, closedBy: env.viewer });
    event(env, issue, "ClosedEvent", { stateReason: "COMPLETED", closer: refOf(repo, item) });
    touch(issue);
    void target;
  }
  if (deleteBranch) git.deleteBranch(repo, item.pr.headRefName);
  return oid;
}

// ── Reviews und Fäden ───────────────────────────────────────────────────────
function demandOpen(item) { if (item.state !== "OPEN") throw new ApiError("Pull request is closed"); }

export function addReview(env, repo, item, { event: kind = "COMMENT", body = "", pending = false }) {
  const state = pending ? "PENDING" : { APPROVE: "APPROVED", COMMENT: "COMMENTED", REQUEST_CHANGES: "CHANGES_REQUESTED", DISMISS: "DISMISSED" }[kind];
  if (!state) throw new ApiError(`Invalid review event ${kind}`);
  if (!pending && item.author === env.viewer && state !== "COMMENTED") throw new ApiError(state === "APPROVED" ? "Can not approve your own pull request" : "Can not request changes on your own pull request");
  if (!pending && kind === "REQUEST_CHANGES" && !String(body).trim()) throw new ApiError("Body can't be blank when requesting changes");
  const review = { ...newId(env, "PRR"), author: env.viewer, state, body: String(body ?? ""), createdAt: now(), submittedAt: pending ? null : now(), updatedAt: now(), commit: headOid(repo, item) };
  item.pr.reviews.push(review);
  touch(item);
  return review;
}
export function submitReview(env, item, review, { event: kind, body }) {
  const state = { APPROVE: "APPROVED", COMMENT: "COMMENTED", REQUEST_CHANGES: "CHANGES_REQUESTED" }[kind];
  if (!state) throw new ApiError(`Invalid review event ${kind}`);
  if (item.author === env.viewer && state !== "COMMENTED") throw new ApiError("Can not approve your own pull request");
  Object.assign(review, { state, submittedAt: now(), updatedAt: now(), ...(body ? { body } : {}) });
  touch(item);
}
export function findReview(env, id) {
  for (const repo of Object.values(env.state.repos)) for (const item of Object.values(repo.items)) {
    const review = item.pr?.reviews.find((entry) => entry.id === id || String(entry.databaseId) === String(id));
    if (review) return { repo, item, review };
  }
  return null;
}
export function findThread(env, match) {
  for (const repo of Object.values(env.state.repos)) for (const item of Object.values(repo.items)) for (const thread of item.pr?.threads ?? []) if (match(thread)) return { repo, item, thread };
  return null;
}

function diffHunk(repo, item, path, line, side) {
  const file = changedFiles(repo, item, { patches: true }).find((entry) => entry.path === path);
  if (!file) throw new ApiError(`Pull request review thread path is invalid: ${path} is not part of the diff`);
  if (line === null || line === undefined) return "";
  let old = 0;
  let fresh = 0;
  let hunk = [];
  for (const text of file.patch.split("\n")) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)/u.exec(text);
    if (header) { old = Number(header[1]); fresh = Number(header[2]); hunk = [text]; continue; }
    hunk.push(text);
    const hit = side === "LEFT" ? !text.startsWith("+") && old === line : !text.startsWith("-") && fresh === line;
    if (hit) return hunk.join("\n");
    if (!text.startsWith("+")) old += 1;
    if (!text.startsWith("-")) fresh += 1;
  }
  throw new ApiError(`Pull request review thread line must be part of the diff: ${path}:${line}`);
}

export function addThread(env, repo, item, { path, line = null, startLine = null, side = "RIGHT", body, subjectType = "LINE", review = null }) {
  demandOpen(item);
  if (!String(body ?? "").trim()) throw new ApiError("Body can't be blank");
  const file = subjectType === "FILE";
  if (!file && !line) throw new ApiError("Line can't be blank");
  const hunk = diffHunk(repo, item, path, file ? null : line, side);
  const parent = review ?? addReview(env, repo, item, { event: "COMMENT" });
  const comment = { ...newId(env, "PRRC"), author: env.viewer, body: String(body), createdAt: now(), updatedAt: now(), lastEditedAt: null, edits: [], review: parent.id, replyTo: null, commit: headOid(repo, item), diffHunk: hunk };
  const thread = { id: newId(env, "PRRT").id, path, line: file ? null : line, startLine, side, subjectType, isResolved: false, resolvedBy: null, comments: [comment] };
  item.pr.threads.push(thread);
  touch(item);
  return { thread, comment };
}
export function replyThread(env, repo, item, thread, body, review = null) {
  if (!String(body ?? "").trim()) throw new ApiError("Body can't be blank");
  const parent = review ?? addReview(env, repo, item, { event: "COMMENT" });
  const comment = { ...newId(env, "PRRC"), author: env.viewer, body: String(body), createdAt: now(), updatedAt: now(), lastEditedAt: null, edits: [], review: parent.id, replyTo: thread.comments[0].id, commit: headOid(repo, item), diffHunk: thread.comments[0].diffHunk };
  thread.comments.push(comment);
  touch(item);
  return comment;
}
export function resolveThread(env, repo, item, thread, resolved) {
  if (item.author !== env.viewer) demandWrite(env, repo);
  thread.isResolved = resolved;
  thread.resolvedBy = resolved ? env.viewer : null;
  touch(item);
}

export function reviewDecision(item) {
  const latest = new Map();
  for (const review of item.pr.reviews) if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) latest.set(review.author, review.state);
  const states = [...latest.values()];
  return states.includes("CHANGES_REQUESTED") ? "CHANGES_REQUESTED" : states.includes("APPROVED") ? "APPROVED" : null;
}
export const submittedReviews = (item) => item.pr.reviews.filter((review) => review.state !== "PENDING");
export function latestReviews(item) {
  const latest = new Map();
  for (const review of submittedReviews(item)) latest.set(review.author, review);
  return [...latest.values()];
}

export { git };
