// GitHub für Karten, Roadmap und Import: gh ohne Shell mit den Anmeldungen des geltenden Zugangs-Profils, Fehler als Satz für Menschen, und die Abfragen und
// Änderungen an Karten und Boards. Die Aufrufe folgen dem alten Harness (harness-core/karten/github.mjs, github-felder.mjs). Tests ersetzen `ctx.gh(args, { cwd, input })`.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../lib/exec.mjs";
import { isFile, readJson } from "../lib/files.mjs";
import { gate } from "../lib/pool.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot, projectDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { outdated } from "./cache.mjs";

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

/** Ob ein Aufruf an Karten oder Board etwas ändert. */
const writes = (args, input) => (args[1] === "graphql" ? /^\{"query":"mutation/u.test(input ?? "") : ["issue", "project", "pr"].includes(args[0]) && !["view", "list"].includes(args[1]));

/** Mehr Aufrufe laufen nie zugleich, egal wie viele Projekte, Karten und Seiten gerade gelesen werden (gemessen am 25.12.2026: sonst 43 bei zwölf Projekten). */
const amTor = gate(8);

/** Ein Aufruf von gh; liefert die Ausgabe. Nach einer Änderung gilt der gemerkte Stand des Boards nicht mehr (cache.mjs). */
export async function gh(ctx, args, options = {}) {
  if (!writes(args, options.input)) return amTor(() => call(ctx, args, options));
  try { return await amTor(() => call(ctx, args, options)); }
  finally { const projekt = options.projekt ?? ctx.project; if (projekt) outdated(ctx.harness, projekt); }
}

async function call(ctx, args, { cwd, input, projekt } = {}) {
  if (ctx.gh) return ctx.gh(args, { cwd, input });
  const result = await run("gh", args, { cwd: cwd ?? ctx.harness, env: await environment(ctx, projekt), input, timeoutMs: ctx.ghFristMs ?? 120000 });
  if (result.missing) throw new HarnessError("Auf diesem Rechner fehlt das Programm gh, mit dem der Harness mit GitHub spricht.", "GH_FEHLT");
  if (result.timedOut) throw new HarnessError("GitHub hat nicht rechtzeitig geantwortet.", "KEIN_NETZ");
  if (result.code !== 0) {
    const line = (result.stderr.trim() || result.stdout.trim()).split("\n").pop();
    const [, code, satz] = PROBLEME.find(([pattern]) => pattern.test(result.stderr + result.stdout)) ?? [null, "GH_FEHLER", line ? `GitHub meldet: ${line}` : "Das Programm gh ist abgebrochen, ohne einen Grund zu nennen. Versuch es noch einmal."];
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
const COMMENT = "id url body createdAt updatedAt author{login}";
// Die Auftragskarte darüber, die Unterkarten darunter und wann der Text zuletzt geändert wurde (jeder Haken ändert ihn).
const FAMILY = "lastEditedAt parent{number title body repository{nameWithOwner} labels(first:20){nodes{name}}} subIssuesSummary{total completed}";
const ISSUE = `id number title url state body repository{nameWithOwner} assignees(first:10){nodes{login}} labels(first:20){nodes{name}} ${FAMILY} comments(last:20){totalCount nodes{${COMMENT}}}`;

const toIssue = (raw) => ({
  id: raw.id, nummer: raw.number, titel: String(raw.title ?? ""), url: raw.url, offen: raw.state === "OPEN", text: String(raw.body ?? ""),
  repo: raw.repository?.nameWithOwner ?? null, zustaendige: (raw.assignees?.nodes ?? []).map((a) => a.login), labels: (raw.labels?.nodes ?? []).map((l) => l.name),
  geaendert: raw.lastEditedAt ?? null,
  eltern: raw.parent ? { nummer: raw.parent.number, titel: String(raw.parent.title ?? ""), text: String(raw.parent.body ?? ""), repo: raw.parent.repository?.nameWithOwner ?? null, labels: (raw.parent.labels?.nodes ?? []).map((l) => l.name) } : null,
  unterkarten: { gesamt: raw.subIssuesSummary?.total ?? 0, fertig: raw.subIssuesSummary?.completed ?? 0 },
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
  const data = await graphql(ctx, "query($o:String!,$n:String!,$status:String!){repository(owner:$o,name:$n){projectsV2(first:20){nodes{id number title url field(name:$status){... on ProjectV2SingleSelectField{id options{id name}}}}}}}",
    { ...split(repo), status: statusField(ctx) }, options);
  if (!data?.repository) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
  return (data.repository.projectsV2?.nodes ?? []).filter(Boolean);
}

/** Welches Board gilt, wenn das Repo mehrere hat: das im Harness gewählte, sonst das, mit dem super-board im Projekt eingerichtet ist. */
function chosenBoard(ctx, repo, projekt) {
  const own = Object.entries(value(ctx.settings, "board.gewaehlt") ?? {}).find(([name]) => name.toLowerCase() === repo.toLowerCase())?.[1];
  if (own) return Number(own);
  const folder = path.join(projekt ? projectDir(ctx.harness, ctx.settings, projekt) : ctx.harness, ".claude", "super-board", "configs");
  let files = [];
  try { files = fs.readdirSync(folder).filter((name) => name.endsWith(".json")); } catch { return null; }
  const numbers = files.map((name) => { try { return readJson(path.join(folder, name))?.project?.number; } catch { return null; } }).filter(Boolean);
  // Die Kopie dieses Rechners und die geteilte Datei nennen dasselbe Board.
  return new Set(numbers.map(Number)).size === 1 ? Number(numbers[0]) : null;
}

/**
 * Das Board eines Repos oder null: { id, nummer, titel, url, feld: { id, options }, unklar }. `unklar` nennt alle, wenn das Repo mehrere hat und keins gewählt ist;
 * gelesen wird dann das erste, geschrieben wird nicht (`demandBoard`).
 */
export async function boardOf(ctx, repo, options) {
  const all = (await boardsOf(ctx, repo, options)).filter((node) => node.field?.id);
  const number = chosenBoard(ctx, repo, options?.projekt);
  const chosen = number ? all.find((node) => node.number === number) : null;
  if (number && !chosen) throw new HarnessError(`Das gewählte Board ${number} ist nicht mehr mit ${repo} verbunden. Wähle im Fenster unter „Board“ ein anderes.`, "BOARD_WEG");
  const found = chosen ?? all[0];
  return found ? { id: found.id, nummer: found.number, titel: found.title, url: found.url, feld: found.field, unklar: chosen || all.length < 2 ? null : all.map((node) => ({ nummer: node.number, titel: node.title })) } : null;
}

const boardList = (boards) => boards.map((entry) => `${entry.nummer} („${entry.titel}“)`).join(", ");
export const unclearBoard = (repo, board) => `Das Repo ${repo} hat mehrere Boards: ${boardList(board.unklar)}. Gezeigt wird Board ${board.nummer}, bis du eins wählst: im Fenster unter „Board“ oder mit „harness karte board --nummer <N>“.`;
/** Vor jedem Schreiben: Karten landen nie auf einem geratenen Board. */
export function demandBoard(repo, board) {
  if (board?.unklar) throw new HarnessError(unclearBoard(repo, board).replace(/ Gezeigt wird Board \d+, bis du eins wählst:/u, " Wähle eins:"), "BOARD_UNKLAR");
  return board;
}

const SHORT = `number title url state body repository{nameWithOwner} assignees(first:10){nodes{login}} labels(first:20){nodes{name}} ${FAMILY}`;

/** Höchstens `max` Karten eines Boards, die `filter` nennt: { karten: [{ spalte, karte }], mehr }. `mehr` sagt, dass es weitere gibt. `kommentare`: auch die letzten 20 Kommentare. */
export async function boardItems(ctx, boardId, filter, { max, kommentare = false, ...options }) {
  const karten = [];
  let after = null;
  let mehr = true;
  while (mehr && karten.length < max) {
    const data = await graphql(ctx, `query($id:ID!,$q:String!,$after:String,$status:String!){node(id:$id){... on ProjectV2{items(first:50,after:$after,query:$q){pageInfo{hasNextPage endCursor} nodes{${STATUS} content{... on Issue{${kommentare ? ISSUE : SHORT}}}}}}}}`,
      { id: boardId, q: filter, after, status: statusField(ctx) }, options);
    const items = data?.node?.items;
    if (!items) throw new HarnessError("Das Board lässt sich nicht lesen.", "NICHT_DA");
    karten.push(...items.nodes.filter((item) => item?.content?.number).map((item) => ({ spalte: item.fieldValueByName?.name ?? null, karte: toIssue(item.content) })));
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

/** Hängt eine Karte als Unterkarte unter eine andere (Kennungen, nicht Nummern). */
export const addSubIssue = (ctx, parentId, childId, options) => graphql(ctx, "mutation($i:AddSubIssueInput!){addSubIssue(input:$i){clientMutationId}}", { i: { issueId: parentId, subIssueId: childId, replaceParent: true } }, options);

/** Setzt Etiketten und nimmt andere weg; was es im Repo noch nicht gibt, wird angelegt. `looks`: { name: { color, description } }. */
export async function setLabels(ctx, repo, nummer, { add = [], remove = [], looks = {} }, options) {
  await makeLabels(ctx, repo, add, looks, options);
  if (add.length || remove.length) await gh(ctx, ["issue", "edit", String(nummer), "-R", repo, ...add.flatMap((name) => ["--add-label", name]), ...remove.flatMap((name) => ["--remove-label", name])], options);
}
export async function makeLabels(ctx, repo, names, looks, options) {
  for (const name of names) await gh(ctx, ["label", "create", name, "--force", "-R", repo, ...(looks[name]?.color ? ["--color", looks[name].color] : []), ...(looks[name]?.description ? ["--description", looks[name].description] : [])], options);
}

/** Die Etiketten, nach denen super-board eine Karte durch die Spalten führt. */
export const KINDS = { bug: { color: "d73a4a", description: "Etwas geht nicht" }, feature: { color: "a2eeef", description: "Etwas Neues" }, qa: { color: "bfd4f2", description: "Nur testen, nichts bauen" } };
/** Legt Etiketten an, die es im Repo noch nicht gibt; ein vorhandenes behält Farbe und Beschreibung. */
export async function missingLabels(ctx, repo, names, options) {
  for (const name of names) {
    try { await gh(ctx, ["label", "create", name, "-R", repo, ...(KINDS[name] ? ["--color", KINDS[name].color, "--description", KINDS[name].description] : [])], options); }
    catch (error) { if (!/already exists/iu.test(error.daten?.gh ?? error.message)) throw error; }
  }
}

/** Hält an, wenn dieses Repo keine Karten haben kann oder nicht zu lesen ist. */
export async function demandIssues(ctx, repo, options) {
  const found = (await graphql(ctx, "query($o:String!,$n:String!){repository(owner:$o,name:$n){hasIssuesEnabled}}", split(repo), options))?.repository;
  if (!found) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
  if (!found.hasIssuesEnabled) throw new HarnessError(`Im Repo ${repo} sind Issues abgeschaltet, darum kann es dort keine Karten geben.`, "KEINE_ISSUES");
}

/** Das Projekt des Harness, dem dieses Repo gehört (null: der Harness-Ordner selbst), oder undefined. */
export async function projectOfRepo(ctx, repo) {
  if (!repo) return undefined;
  const wanted = repo.toLowerCase();
  for (const id of new Set([ctx.project, ...Object.keys(ctx.settings.projekte), null])) if ((await githubRepo(id ? projectDir(ctx.harness, ctx.settings, id) : ctx.harness))?.toLowerCase() === wanted) return id;
  return undefined;
}

/** Die Karte, die ein Zweig nennt (issue-12-… und loop/issue-12 bei super-board, karte-12), oder null. */
const cardOfBranch = (branch) => Number(/(?:^|\/)(?:issue|karte)-(\d{1,6})(?:-|$)/u.exec(branch ?? "")?.[1]) || null;

/** Ein Pull Request: { karten, ziel, stand }. `karten` schließt er oder nennt sein Zweig (loop/issue-12), `ziel` ist der Zweig, in den er geht, `stand` sein letzter Commit. Ohne Nummer gilt der ausgecheckte Zweig. */
export async function readPull(ctx, repo, nummer, { cwd, ...options } = {}) {
  const raw = JSON.parse(await gh(ctx, ["pr", "view", ...(nummer ? [String(nummer)] : []), ...(repo ? ["-R", repo] : []), "--json", "closingIssuesReferences,headRefName,baseRefName,headRefOid,files"], { ...options, cwd }));
  const named = cardOfBranch(raw.headRefName);
  return { karten: [...new Set([...(raw.closingIssuesReferences ?? []).map((issue) => issue.number), ...(named ? [named] : [])])], ziel: raw.baseRefName ?? null, stand: raw.headRefOid ?? null,
    // gh nennt höchstens hundert Dateien; bei so vielen ist offen, ob es alle sind.
    dateien: Array.isArray(raw.files) && raw.files.length < 100 ? raw.files.map((file) => file.path) : null };
}

const PULLS = `query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){
  issue(number:$i){closedByPullRequestsReferences(first:20,includeClosedPrs:true){nodes{number state isDraft}}}
  pullRequests(first:100,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{number state isDraft body headRefName}}
}}`;
/**
 * Die Pull Requests zu einer Karte, ohne die verworfenen: [{ number, state, isDraft }]. Verbunden sind sie wie bei super-board: mit einem schließenden Satz („Closes #12“, auch mehrere
 * Karten auf einem gemeinsamen Zweig) oder über den Namen des Zweigs. GitHub selbst verbindet nur, was auf den Standardzweig geht; darum zählt beides.
 */
export async function pullsOf(ctx, repo, nummer, options) {
  const found = (await graphql(ctx, PULLS, { ...split(repo), i: nummer }, options)).repository;
  const names = new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\\s+(?:([\\w.-]+/[\\w.-]+))?#${nummer}(?!\\d)`, "giu");
  const closes = (body) => [...(body ?? "").matchAll(names)].some(([, other]) => !other || other.toLowerCase() === repo.toLowerCase());
  const linked = [...(found.issue?.closedByPullRequestsReferences?.nodes ?? []), ...found.pullRequests.nodes.filter((pull) => cardOfBranch(pull.headRefName) === nummer || closes(pull.body))];
  return [...new Map(linked.map((pull) => [pull.number, pull])).values()].filter((pull) => pull.state !== "CLOSED");
}

/** Die Kommentare an einem Pull Request: [{ body, createdAt, author }]. */
export const pullComments = async (ctx, repo, nummer, options) => JSON.parse(await gh(ctx, ["pr", "view", String(nummer), "-R", repo, "--json", "comments"], options)).comments;

/** Das Konto, mit dem gh für dieses Projekt angemeldet ist. */
export const account = async (ctx, options) => (await gh(ctx, ["api", "user", "-q", ".login"], options)).trim();
