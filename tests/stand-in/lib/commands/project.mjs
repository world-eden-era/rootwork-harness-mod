// gh project …: dieselben Boards, die GraphQL sieht.
import * as m from "../model.mjs";
import { boardFilter, fieldValue } from "../resolvers.mjs";
import { emitJson, jq, rows } from "../output.mjs";
import { GhError } from "../store.mjs";
import { repoName } from "./common.mjs";

const OWNER = { owner: "s", format: "s", jq: "s:q", template: "s:t" };

const ownerOf = (ctx, flags) => {
  if (!flags.owner) throw new GhError("owner is required when not running interactively");
  const login = flags.owner === "@me" ? ctx.viewer : flags.owner;
  const found = m.ownerExists(ctx, login);
  if (!found) throw new GhError("unknown owner type");
  return found.login;
};
function projectOf(ctx, flags, argument) {
  if (!/^\d+$/u.test(argument ?? "")) throw new GhError("project number is required when not running interactively");
  const owner = ownerOf(ctx, flags);
  const project = m.projectByNumber(ctx, owner, argument);
  if (!project) throw new GhError(`GraphQL: Could not resolve to a ProjectV2 with the number ${argument}. (${m.orgOf(ctx.state, owner) ? "organization" : "user"}.projectV2)`);
  return project;
}

/** --format json, --jq darauf; ohne beides der Text für Maschinen. */
function emit(ctx, flags, value, text) {
  if (flags.template !== undefined) throw new GhError("The stand-in does not support --template; use --jq.");
  if (flags.format !== undefined && flags.format !== "json") throw new GhError(`invalid argument "${flags.format}" for "--format" flag: valid values are {json}`);
  if (flags.format === "json") return emitJson(ctx, flags, value);
  if (flags.jq !== undefined) return jq(flags.jq, value, ctx);
  return text;
}

const projectJson = (ctx, project) => ({
  closed: project.closed, fields: { totalCount: project.fields.length }, id: project.id, items: { totalCount: project.items.length }, number: project.number,
  owner: { login: project.owner, type: m.orgOf(ctx.state, project.owner) ? "Organization" : "User" }, public: project.public, readme: project.readme, shortDescription: project.shortDescription, title: project.title, url: m.projectUrl(ctx, project),
});
const summary = (project) => [project.number, project.title, project.closed ? "closed" : "open", project.id];

const list = (ctx, { flags }) => {
  const owner = flags.owner ? ownerOf(ctx, flags) : ctx.viewer;
  const all = m.projectsOfOwner(ctx, owner).filter((project) => flags.closed || !project.closed).reverse();
  const shown = all.slice(0, Number(flags.limit ?? 30));
  return emit(ctx, flags, { projects: shown.map((project) => projectJson(ctx, project)), totalCount: all.length }, rows(shown.map(summary)));
};

const view = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  if (flags.web) throw new GhError("The stand-in has no web browser.");
  const text = `# Title\n${project.title}\n## Description\n${project.shortDescription || " -- "}\n## Visibility\n${project.public ? "Public" : "Private"}\n## URL\n${m.projectUrl(ctx, project)}\n## Item count\n${project.items.length}\n## Readme\n${project.readme || " -- "}\n## Field Name (Field Type)\n${project.fields.map((field) => `${field.name} (${typeOf(field)})`).join("\n")}\n`;
  return emit(ctx, flags, projectJson(ctx, project), text);
};

const create = (ctx, { flags }) => {
  if (!flags.title) throw new GhError("required flag(s) \"title\" not set");
  const project = m.createProject(ctx, ownerOf(ctx, flags), flags.title);
  return emit(ctx, flags, projectJson(ctx, project), "");
};

const link = (undo) => (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const name = flags.repo ? (flags.repo.includes("/") ? flags.repo : `${project.owner}/${flags.repo}`) : repoName(ctx);
  const repo = m.demandRepo(ctx, name);
  if (undo) project.repos = project.repos.filter((entry) => entry !== m.fullName(repo));
  else m.linkProject(ctx, project, repo);
  return "";
};

const editProject = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  if (flags.title !== undefined) project.title = flags.title;
  if (flags.description !== undefined) project.shortDescription = flags.description;
  if (flags.readme !== undefined) project.readme = flags.readme;
  if (flags.visibility !== undefined) project.public = flags.visibility.toUpperCase() === "PUBLIC";
  return emit(ctx, flags, projectJson(ctx, project), "");
};

const closeProject = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  project.closed = !flags.undo;
  project.closedAt = project.closed ? m.now() : null;
  return emit(ctx, flags, projectJson(ctx, project), "");
};

// ── Felder ──────────────────────────────────────────────────────────────────
const typeOf = (field) => ({ SINGLE_SELECT: "ProjectV2SingleSelectField", ITERATION: "ProjectV2IterationField" })[field.dataType] ?? "ProjectV2Field";
const fieldJson = (field) => ({ id: field.id, name: field.name, ...(field.options ? { options: field.options.map(({ id, name }) => ({ id, name })) } : {}), type: typeOf(field) });

const fieldList = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const shown = project.fields.slice(0, Number(flags.limit ?? 30));
  return emit(ctx, flags, { fields: shown.map(fieldJson), totalCount: project.fields.length }, rows(shown.map((field) => [field.name, typeOf(field), field.id])));
};

const fieldCreate = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const dataType = flags["data-type"];
  if (!flags.name || !["TEXT", "SINGLE_SELECT", "DATE", "NUMBER"].includes(dataType)) throw new GhError("required flag(s) \"data-type\", \"name\" not set (data types: TEXT, SINGLE_SELECT, DATE, NUMBER)");
  if (dataType === "SINGLE_SELECT" && !flags["single-select-options"]?.length) throw new GhError("passing `--single-select-options` is required for SINGLE_SELECT data type");
  const field = m.createField(ctx, project, { name: flags.name, dataType, singleSelectOptions: flags["single-select-options"]?.map((name) => ({ name, color: "GRAY", description: "" })) });
  return emit(ctx, flags, fieldJson(field), "");
};

const fieldDelete = (ctx, { flags }) => {
  for (const project of ctx.state.projects) {
    const field = project.fields.find((one) => one.id === flags.id);
    if (!field) continue;
    project.fields = project.fields.filter((one) => one !== field);
    return emit(ctx, flags, fieldJson(field), "");
  }
  throw new GhError(`GraphQL: Could not resolve to a node with the global id of '${flags.id}'. (deleteProjectV2Field)`);
};

// ── Einträge ────────────────────────────────────────────────────────────────
const contentOf = (ctx, entry) => {
  if (entry.draft) return { body: entry.draft.body, title: entry.draft.title, type: "DraftIssue" };
  const found = m.resolveRef(ctx, entry.ref);
  if (!found) return null;
  return { body: found.item.body, number: found.item.number, repository: m.fullName(found.repo), title: found.item.title, type: found.item.kind, url: m.itemUrl(ctx, found.repo, found.item) };
};

/** Die Zeile aus `item-list`: Jedes gesetzte Feld steht unter seinem Namen in Kleinbuchstaben. */
function itemRow(ctx, project, entry) {
  const found = entry.ref ? m.resolveRef(ctx, entry.ref) : null;
  const row = { content: contentOf(ctx, entry), id: entry.id };
  if (found) {
    if (found.item.assignees.length) row.assignees = [...found.item.assignees];
    const labels = m.labelsOf(found.repo, found.item).map((label) => label.name);
    if (labels.length) row.labels = labels;
    const milestone = found.repo.milestones.find((one) => one.id === found.item.milestone);
    if (milestone) row.milestone = { description: milestone.description, dueOn: milestone.dueOn ?? "", title: milestone.title };
    row.repository = m.webUrl(ctx, found.repo);
  }
  for (const field of project.fields) {
    if (["TITLE", "ASSIGNEES", "LABELS", "MILESTONE", "REPOSITORY"].includes(field.dataType)) continue;
    const value = fieldValue(ctx, project, entry, field);
    if (value) row[field.name.toLowerCase()] = value.name ?? value.text ?? value.number ?? value.date;
  }
  row.title = row.content?.title ?? "";
  return Object.fromEntries(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const itemList = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const all = project.items.filter((entry) => !entry.isArchived).filter(boardFilter(ctx, project, flags.query));
  const shown = all.slice(0, Number(flags.limit ?? 30));
  return emit(ctx, flags, { items: shown.map((entry) => itemRow(ctx, project, entry)), totalCount: all.length }, rows(shown.map((entry) => {
    const content = contentOf(ctx, entry);
    return [content?.type, content?.title, content?.number ?? "", content?.repository ?? "", entry.id];
  })));
};

const addedJson = (ctx, entry) => {
  const content = contentOf(ctx, entry);
  return { body: content?.body ?? "", id: entry.id, title: content?.title ?? "", type: content?.type ?? "", ...(content?.url ? { url: content.url } : {}) };
};

const itemAdd = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const match = /github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/u.exec(flags.url ?? "");
  if (!flags.url) throw new GhError("required flag(s) \"url\" not set");
  const repo = match && m.findRepo(ctx, match[1]);
  const item = repo && m.findItem(repo, match[2]);
  if (!item) throw new GhError("GraphQL: Could not resolve to a resource with the URL provided. (resource)");
  return emit(ctx, flags, addedJson(ctx, m.addProjectItem(ctx, project, repo, item)), "");
};

const itemCreate = (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  if (!flags.title) throw new GhError("required flag(s) \"title\" not set");
  return emit(ctx, flags, addedJson(ctx, m.addDraft(ctx, project, { title: flags.title, body: flags.body ?? "" })), "");
};

const itemEdit = (ctx, { flags }) => {
  if (!flags.id) throw new GhError("required flag(s) \"id\" not set");
  const project = ctx.state.projects.find((one) => one.id === flags["project-id"]) ?? ctx.state.projects.find((one) => one.items.some((entry) => entry.id === flags.id));
  const entry = project?.items.find((one) => one.id === flags.id);
  if (!entry) throw new GhError(`GraphQL: Could not resolve to a node with the global id of '${flags.id}'. (node)`);
  if (entry.draft && (flags.title !== undefined || flags.body !== undefined)) {
    entry.draft.title = flags.title ?? entry.draft.title;
    entry.draft.body = flags.body ?? entry.draft.body;
    return emit(ctx, flags, addedJson(ctx, entry), "");
  }
  if (!flags["field-id"] || !flags["project-id"]) throw new GhError("field-id and project-id are required to edit a field value");
  const field = m.demandField(project, flags["field-id"]);
  const values = [["single-select-option-id", "singleSelectOptionId"], ["text", "text"], ["number", "number"], ["date", "date"], ["iteration-id", "iterationId"]]
    .filter(([flag]) => flags[flag] !== undefined).map(([flag, key]) => [key, key === "number" ? Number(flags[flag]) : flags[flag]]);
  if (flags.clear) m.setValue(ctx, project, entry, field, null);
  else if (values.length === 1) m.setValue(ctx, project, entry, field, Object.fromEntries(values));
  else throw new GhError("no changes to make");
  return emit(ctx, flags, addedJson(ctx, entry), "");
};

const itemRemove = (archive) => (ctx, { flags, positionals }) => {
  const project = projectOf(ctx, flags, positionals[0]);
  const entry = m.demandProjectItem(project, flags.id);
  if (archive) entry.isArchived = !flags.undo;
  else m.deleteProjectItem(project, entry);
  return emit(ctx, flags, { id: entry.id }, "");
};

const P = (usage, spec, run, write = false) => ({ usage: `gh project ${usage} [flags]`, spec: { ...OWNER, ...spec }, run, write });
export const projectCommands = {
  list: P("list", { limit: "s:L", closed: "b", web: "b:w" }, list),
  view: P("view [<number>]", { web: "b:w" }, view),
  create: P("create", { title: "s" }, create, true),
  link: P("link [<number>]", { repo: "s:R", team: "s:T" }, link(false), true),
  unlink: P("unlink [<number>]", { repo: "s:R", team: "s:T" }, link(true), true),
  edit: P("edit [<number>]", { title: "s", description: "s:d", readme: "s", visibility: "s" }, editProject, true),
  close: P("close [<number>]", { undo: "b" }, closeProject, true),
  "field-list": P("field-list number", { limit: "s:L" }, fieldList),
  "field-create": P("field-create [<number>]", { name: "s", "data-type": "s", "single-select-options": "l" }, fieldCreate, true),
  "field-delete": P("field-delete", { id: "s" }, fieldDelete, true),
  "item-list": P("item-list [<number>]", { limit: "s:L", query: "s" }, itemList),
  "item-add": P("item-add [<number>]", { url: "s" }, itemAdd, true),
  "item-create": P("item-create [<number>]", { title: "s", body: "s" }, itemCreate, true),
  "item-edit": P("item-edit", { id: "s", "project-id": "s", "field-id": "s", "single-select-option-id": "s", text: "s", number: "s", date: "s", "iteration-id": "s", clear: "b", title: "s", body: "s" }, itemEdit, true),
  "item-delete": P("item-delete [<number>]", { id: "s" }, itemRemove(false), true),
  "item-archive": P("item-archive [<number>]", { id: "s", undo: "b" }, itemRemove(true), true),
};
