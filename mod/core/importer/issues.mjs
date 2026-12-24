// Alle Karten eines Repos für den Import: seitenweise bis zur letzten, denn eine ungelesene hielte er für neu und legte sie noch einmal an. Die Roadmap liest bewusst weniger
// (core/roadmap/github.mjs); hier kommen der Platz auf dem Board und die Frage dazu, ob jemand den Text seit dem Anlegen geändert hat.
import { graphql, statusField } from "../cards/github.mjs";
import { HarnessError } from "../lib/result.mjs";
import { artVon } from "../roadmap/github.mjs";
import { markerLesen } from "./text.mjs";

const KARTE = `id number title url state stateReason body lastEditedAt issueType{name} parent{number repository{nameWithOwner}} milestone{title}
    labels(first:20){nodes{name}}
    issueFieldValues(first:20){nodes{... on IssueFieldDateValue{value field{... on IssueFieldDate{name}}}}}
    projectItems(first:20){nodes{project{id} fieldValueByName(name:$status){... on ProjectV2ItemFieldSingleSelectValue{name}}}}`;
const ALLE = `query($o:String!,$n:String!,$status:String!,$after:String){repository(owner:$o,name:$n){
  projectsV2(first:20){nodes{id number title readme}}
  milestones(first:100){nodes{number title dueOn}}
  issues(first:100,after:$after,states:[OPEN,CLOSED],orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor} nodes{
    ${KARTE}
  }}}}`;
const EINE = `query($o:String!,$n:String!,$status:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){
    ${KARTE}
  }}}`;

function alsKarte(raw, repo) {
  const text = String(raw.body ?? "").replace(/\r\n?/gu, "\n");
  const issue = { titel: String(raw.title ?? ""), typ: raw.issueType?.name ?? null, labels: (raw.labels?.nodes ?? []).map((l) => l.name) };
  const marker = markerLesen(text);
  return {
    ...issue, id: raw.id, nummer: raw.number, url: raw.url, offen: raw.state === "OPEN", wiederGeoeffnet: raw.stateReason === "REOPENED", text, marker, bearbeitet: Boolean(raw.lastEditedAt),
    // Bricht ein Lauf vor dem Etikett ab, sagt nur der Marker, dass es keine Arbeitskarte ist.
    art: artVon(issue) ?? /^(projektphase|abnahme):/u.exec(marker?.kennung ?? "")?.[1] ?? null,
    eltern: raw.parent && raw.parent.repository?.nameWithOwner?.toLowerCase() === repo.toLowerCase() ? raw.parent.number : null, meilenstein: raw.milestone?.title ?? null,
    daten: Object.fromEntries((raw.issueFieldValues?.nodes ?? []).filter((v) => v?.field?.name).map((v) => [v.field.name, String(v.value).slice(0, 10)])),
    // Je Board, auf dem die Karte liegt, ihre Spalte (null: sie liegt darauf ohne Spalte).
    plaetze: Object.fromEntries((raw.projectItems?.nodes ?? []).filter((i) => i?.project?.id).map((i) => [i.project.id, i.fieldValueByName?.name || null])),
  };
}

const teile = (ctx, repo) => { const [o, n] = repo.split("/"); return { o, n, status: statusField(ctx) }; };

/** { issues, milestones, boards } — alle Karten, offene und geschlossene, in der Reihenfolge ihres Anlegens. */
export async function alleKarten(ctx, repo) {
  const result = { issues: [], milestones: [], boards: [] };
  for (let after = null; ;) {
    const data = (await graphql(ctx, ALLE, { ...teile(ctx, repo), after }))?.repository;
    if (!data) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
    result.boards = data.projectsV2?.nodes?.filter(Boolean) ?? [];
    result.milestones = (data.milestones?.nodes ?? []).filter(Boolean).map((m) => ({ nummer: m.number, titel: m.title }));
    result.issues.push(...data.issues.nodes.filter(Boolean).map((raw) => alsKarte(raw, repo)));
    const { hasNextPage, endCursor } = data.issues.pageInfo;
    if (!hasNextPage) return result;
    if (!endCursor || endCursor === after) throw new HarnessError(`GitHub liefert nur ${result.issues.length} Karten von ${repo} und dann nichts weiter. Es wurde nichts angelegt; versuch es gleich noch einmal.`, "UNVOLLSTAENDIG_GELESEN");
    after = endCursor;
  }
}

/** Eine einzelne Karte oder null, wenn es sie nicht mehr gibt. */
export async function eineKarte(ctx, repo, nummer) {
  try {
    const raw = (await graphql(ctx, EINE, { ...teile(ctx, repo), i: nummer }))?.repository?.issue;
    return raw ? alsKarte(raw, repo) : null;
  } catch (error) {
    if (error.code === "NICHT_DA") return null;
    throw error;
  }
}
