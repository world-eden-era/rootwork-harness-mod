// GitHub für Karten, Roadmap und Import: gh ohne Shell mit den Anmeldungen des geltenden Zugangs-Profils, Fehler als Satz für Menschen, und die Abfragen und
// Änderungen an Karten und Boards. Die Aufrufe folgen dem alten Harness (harness-core/karten/github.mjs, github-felder.mjs). Tests ersetzen `ctx.gh(args, { cwd, input })`.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../lib/exec.mjs";
import { isFile } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot, projectDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

/** Die Umgebung mit den Anmeldungen des Profils, das für dieses Projekt gilt; ohne den Bereich „profil“ die vorhandene. */
async function environment(ctx, projekt) {
  const file = path.join(pluginRoot, "core", "profiles", "index.mjs");
  if (!isFile(file)) return ctx.env;
  const profiles = await import(pathToFileURL(file).href);
  return profiles.environment(ctx, profiles.profileFor(ctx, { sitzung: ctx.session, projekt: projekt ?? ctx.project }));
}

const PROBLEME = [
  [/not logged in|gh auth login|bad credentials|HTTP 401/iu, "NICHT_ANGEMELDET", "GitHub ist nicht angemeldet. Melde dein Konto an."],
  [/rate limit|abuse detection/iu, "GRENZE", "GitHub nimmt gerade keine weiteren Anfragen an. Versuch es in einer Stunde noch einmal."],
  [/required scopes|read:project/iu, "KEIN_RECHT", "Der Anmeldung bei GitHub fehlt das Recht für Boards."],
  [/HTTP 403|not accessible|does not have (the )?correct permissions|must have (admin|push|write)/iu, "KEIN_RECHT", "Deinem GitHub-Konto fehlt dafür das Recht."],
  [/could not resolve to a|HTTP 404/iu, "NICHT_DA", "Das gibt es auf GitHub nicht, oder dein Konto darf es nicht sehen."],
  [/dial tcp|no such host|i\/o timeout|connection (refused|reset)|TLS handshake/iu, "KEIN_NETZ", "GitHub ist gerade nicht erreichbar."],
];

/** Ein Aufruf von gh; liefert die Ausgabe. */
export async function gh(ctx, args, { cwd, input, projekt } = {}) {
  if (ctx.gh) return ctx.gh(args, { cwd, input });
  const result = await run("gh", args, { cwd: cwd ?? ctx.harness, env: await environment(ctx, projekt), input, timeoutMs: 120000 });
  if (result.missing) throw new HarnessError("Auf diesem Rechner fehlt das Programm gh, mit dem der Harness mit GitHub spricht.", "GH_FEHLT");
  if (result.timedOut) throw new HarnessError("GitHub hat nicht rechtzeitig geantwortet.", "KEIN_NETZ");
  if (result.code !== 0) {
    const line = (result.stderr.trim() || result.stdout.trim()).split("\n").pop();
    const [, code, satz] = PROBLEME.find(([pattern]) => pattern.test(result.stderr + result.stdout)) ?? [null, "GH_FEHLER", `GitHub meldet: ${line}`];
    throw new HarnessError(satz, code, { gh: line });
  }
  return result.stdout;
}

export async function graphql(ctx, query, variables, options) {
  const answer = JSON.parse(await gh(ctx, ["api", "graphql", "--input", "-"], { ...options, input: JSON.stringify({ query, variables }) }));
  if (answer.errors?.length) {
    const message = answer.errors[0].message;
    const [, code, satz] = PROBLEME.find(([pattern]) => pattern.test(message)) ?? [null, "GH_FEHLER", `GitHub lehnt die Anfrage ab: ${message}`];
    throw new HarnessError(satz, code, { gh: message });
  }
  return answer.data;
}

/** „owner/name“ aus dem Verweis origin des Ordners; null ohne eigenes Repo auf GitHub. */
export async function githubRepo(dir) {
  if (!fs.existsSync(path.join(dir, ".git"))) return null;
  const result = await run("git", ["-C", dir, "remote", "get-url", "origin"]);
  const match = result.code === 0 ? /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?\s*$/iu.exec(result.stdout) : null;
  return match ? `${match[1]}/${match[2]}` : null;
}

/** Das Repo eines Projekts (ohne Projekt: das des Harness-Ordners) oder ein Satz, warum es keins gibt. */
export async function repoOf(ctx, projekt) {
  const repo = await githubRepo(projekt ? projectDir(ctx.harness, ctx.settings, projekt) : ctx.harness);
  if (!repo) throw new HarnessError(`${projekt ? `Das Projekt ${projekt}` : "Dieser Ordner"} hat noch kein Repo auf GitHub. Lege erst eins an; der Harness legt keins an.`, "KEIN_REPO");
  return repo;
}

export const statusField = (ctx) => value(ctx.settings, "board.felder")?.status ?? "Status";
const split = (repo) => { const [o, n] = repo.split("/"); return { o, n }; };

const STATUS = "fieldValueByName(name:$status){... on ProjectV2ItemFieldSingleSelectValue{name}}";
const COMMENT = "id body createdAt updatedAt author{login}";
const ISSUE = `id number title url state body repository{nameWithOwner} assignees(first:10){nodes{login}} labels(first:20){nodes{name}} comments(last:20){totalCount nodes{${COMMENT}}}`;

const toIssue = (raw) => ({
  id: raw.id, nummer: raw.number, titel: String(raw.title ?? ""), url: raw.url, offen: raw.state === "OPEN", text: String(raw.body ?? ""),
  repo: raw.repository?.nameWithOwner ?? null, zustaendige: (raw.assignees?.nodes ?? []).map((a) => a.login), labels: (raw.labels?.nodes ?? []).map((l) => l.name),
  kommentare: (raw.comments?.nodes ?? []).filter(Boolean), mehrKommentare: (raw.comments?.totalCount ?? 0) > (raw.comments?.nodes?.length ?? 0),
});

/** Eine Karte mit den letzten 20 Kommentaren; `felder` sind ihre Plätze auf Boards: { id, board, spalte }. */
export async function readIssue(ctx, repo, nummer, options) {
  const data = await graphql(ctx, `query($o:String!,$n:String!,$i:Int!,$status:String!){repository(owner:$o,name:$n){issue(number:$i){${ISSUE} projectItems(first:5){nodes{id project{id} ${STATUS}}}}}}`,
    { ...split(repo), i: nummer, status: statusField(ctx) }, options);
  const raw = data?.repository?.issue;
  if (!raw) throw new HarnessError(`Karte ${nummer} in ${repo} gibt es nicht, oder dein Konto darf sie nicht sehen.`, "NICHT_DA");
  return { ...toIssue(raw), felder: (raw.projectItems?.nodes ?? []).map((i) => ({ id: i.id, board: i.project?.id, spalte: i.fieldValueByName?.name ?? null })) };
}

/** Die Boards eines Repos mit dem Statusfeld, wenn sie es haben. */
export async function boardsOf(ctx, repo, options) {
  const data = await graphql(ctx, "query($o:String!,$n:String!,$status:String!){repository(owner:$o,name:$n){projectsV2(first:5){nodes{id number title url field(name:$status){... on ProjectV2SingleSelectField{id options{id name}}}}}}}",
    { ...split(repo), status: statusField(ctx) }, options);
  if (!data?.repository) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
  return (data.repository.projectsV2?.nodes ?? []).filter(Boolean);
}

/** Das Board eines Repos (das erste mit dem Statusfeld) oder null: { id, nummer, url, feld: { id, options } }. */
export async function boardOf(ctx, repo, options) {
  const found = (await boardsOf(ctx, repo, options)).find((node) => node.field?.id);
  return found ? { id: found.id, nummer: found.number, url: found.url, feld: found.field } : null;
}

/** Die Karten eines Boards in den Spalten, die `filter` nennt (höchstens 50), je { spalte, karte }. */
export async function boardItems(ctx, boardId, filter, options) {
  const data = await graphql(ctx, `query($id:ID!,$q:String!,$status:String!){node(id:$id){... on ProjectV2{items(first:50,query:$q){nodes{${STATUS} content{... on Issue{${ISSUE}}}}}}}}`,
    { id: boardId, q: filter, status: statusField(ctx) }, options);
  return (data?.node?.items?.nodes ?? []).filter((item) => item?.content?.number).map((item) => ({ spalte: item.fieldValueByName?.name ?? null, karte: toIssue(item.content) }));
}

/** Höchstens `max` Karten, die `filter` nennt (offene und geschlossene), ohne Kommentare: { karten, mehr }. `mehr` sagt, dass es weitere gibt. */
export async function columnItems(ctx, boardId, filter, { max, ...options }) {
  const karten = [];
  let after = null;
  let mehr = true;
  while (mehr && karten.length < max) {
    const data = await graphql(ctx, "query($id:ID!,$q:String!,$after:String){node(id:$id){... on ProjectV2{items(first:50,after:$after,query:$q){pageInfo{hasNextPage endCursor} nodes{content{... on Issue{number title url state body repository{nameWithOwner} assignees(first:10){nodes{login}}}}}}}}}",
      { id: boardId, q: filter, after }, options);
    const items = data?.node?.items;
    if (!items) throw new HarnessError("Das Board lässt sich nicht lesen.", "NICHT_DA");
    karten.push(...items.nodes.filter((item) => item?.content?.number).map((item) => toIssue(item.content)));
    mehr = Boolean(items.pageInfo?.hasNextPage);
    after = items.pageInfo.endCursor;
  }
  return { karten: karten.slice(0, max), mehr: mehr || karten.length > max };
}

export const commentById = async (ctx, id, options) => (await graphql(ctx, `query($id:ID!){node(id:$id){... on IssueComment{${COMMENT}}}}`, { id }, options))?.node ?? null;

/** Alle Kommentare einer Karte, die ältesten zuerst (je Abfrage 100). */
export async function allComments(ctx, repo, nummer, options) {
  const found = [];
  let before = null;
  do {
    const data = await graphql(ctx, `query($o:String!,$n:String!,$i:Int!,$before:String){repository(owner:$o,name:$n){issue(number:$i){comments(last:100,before:$before){pageInfo{hasPreviousPage startCursor} nodes{${COMMENT}}}}}}`,
      { ...split(repo), i: nummer, before }, options);
    const page = data.repository.issue.comments;
    found.unshift(...page.nodes.filter(Boolean));
    before = page.pageInfo.hasPreviousPage ? page.pageInfo.startCursor : null;
  } while (before);
  return found;
}

export const addComment = async (ctx, issueId, body, options) => (await graphql(ctx, "mutation($i:AddCommentInput!){addComment(input:$i){commentEdge{node{id}}}}", { i: { subjectId: issueId, body } }, options)).addComment.commentEdge.node.id;
export const editComment = (ctx, id, body, options) => graphql(ctx, "mutation($i:UpdateIssueCommentInput!){updateIssueComment(input:$i){issueComment{id}}}", { i: { id, body } }, options);
export const addItem = async (ctx, boardId, issueId, options) => (await graphql(ctx, "mutation($i:AddProjectV2ItemByIdInput!){addProjectV2ItemById(input:$i){item{id}}}", { i: { projectId: boardId, contentId: issueId } }, options)).addProjectV2ItemById.item.id;
export const setOption = (ctx, { boardId, itemId, fieldId, optionId }, options) => graphql(ctx, "mutation($i:UpdateProjectV2ItemFieldValueInput!){updateProjectV2ItemFieldValue(input:$i){projectV2Item{id}}}",
  { i: { projectId: boardId, itemId, fieldId, value: { singleSelectOptionId: optionId } } }, options);

export const setBody = (ctx, repo, nummer, text, options) => gh(ctx, ["issue", "edit", String(nummer), "-R", repo, "--body-file", "-"], { ...options, input: text });

/** Das Konto, mit dem gh für dieses Projekt angemeldet ist. */
export const account = async (ctx, options) => (await gh(ctx, ["api", "user", "-q", ".login"], options)).trim();
