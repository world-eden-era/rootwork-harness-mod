// Alle Karten eines Repos mit Phase, Datum, Spalte und Board-Text, für Roadmap und Import. gh und GraphQL kommen aus core/cards/github.mjs.
// Die Abfrage ist übernommen aus dem alten Harness (harness-core/karten/projektphase.mjs, KARTEN_ABFRAGE) und um Text, Zuständige, Spalte und Board ergänzt.
import { HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { graphql } from "../cards/github.mjs";

export { gh, githubRepo, graphql } from "../cards/github.mjs";

const KARTEN = `query($o:String!,$n:String!,$status:String!,$after:String){repository(owner:$o,name:$n){
  projectsV2(first:5){nodes{id number title readme}}
  milestones(first:100){nodes{number title dueOn}}
  issues(first:100,after:$after,states:[OPEN,CLOSED],orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor} nodes{
    id number title url state stateReason body issueType{name} parent{number repository{nameWithOwner}} milestone{title}
    labels(first:20){nodes{name}} assignees(first:5){nodes{login}}
    issueFieldValues(first:20){nodes{... on IssueFieldDateValue{value field{... on IssueFieldDate{name}}}}}
    projectItems(first:5){nodes{fieldValueByName(name:$status){... on ProjectV2ItemFieldSingleSelectValue{name}}}}
  }}}}`;
const SEITEN = 10;

/** Alle Karten eines Repos (höchstens 1000), dazu Meilensteine und die verbundenen Boards. */
export async function readIssues(ctx, repo) {
  const [o, n] = repo.split("/");
  const status = value(ctx.settings, "board.felder")?.status ?? "Status";
  const result = { repo, issues: [], milestones: [], boards: [], truncated: false };
  let after = null;
  for (let page = 0; page < SEITEN; page += 1) {
    const data = (await graphql(ctx, KARTEN, { o, n, status, after }))?.repository;
    if (!data) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
    result.boards = data.projectsV2?.nodes?.filter(Boolean) ?? [];
    result.milestones = (data.milestones?.nodes ?? []).filter(Boolean).map((m) => ({ nummer: m.number, titel: m.title, datum: m.dueOn ? String(m.dueOn).slice(0, 10) : null }));
    for (const raw of data.issues.nodes.filter(Boolean)) result.issues.push(toIssue(raw, repo));
    if (!data.issues.pageInfo.hasNextPage) return result;
    after = data.issues.pageInfo.endCursor;
  }
  return { ...result, truncated: true };
}

function toIssue(raw, repo) {
  const parent = raw.parent && raw.parent.repository?.nameWithOwner?.toLowerCase() === repo.toLowerCase() ? raw.parent.number : null;
  return {
    id: raw.id, nummer: raw.number, titel: String(raw.title ?? ""), url: raw.url, offen: raw.state === "OPEN", grund: raw.stateReason ?? null, text: String(raw.body ?? "").replace(/\r\n?/gu, "\n"),
    typ: raw.issueType?.name ?? null, labels: (raw.labels?.nodes ?? []).map((l) => l.name), eltern: parent, meilenstein: raw.milestone?.title ?? null,
    besitzer: (raw.assignees?.nodes ?? []).map((a) => a.login),
    daten: Object.fromEntries((raw.issueFieldValues?.nodes ?? []).filter((v) => v?.field?.name).map((v) => [v.field.name, String(v.value).slice(0, 10)])),
    status: (raw.projectItems?.nodes ?? []).map((i) => i?.fieldValueByName?.name).find(Boolean) ?? null,
  };
}

export const ABNAHME_VORSILBE = "Abnahme Projektphase: ";
/** „projektphase“, „abnahme“ oder null: Issue-Typ oder Etikett (ein persönliches Konto hat keine Typen), die Abnahme auch am Titel. */
export function artVon(issue) {
  const marks = [issue.typ, ...issue.labels].filter(Boolean).map((name) => name.toLowerCase());
  if (marks.includes("abnahme") || issue.titel.startsWith(ABNAHME_VORSILBE)) return "abnahme";
  return marks.includes("projektphase") ? "projektphase" : null;
}
