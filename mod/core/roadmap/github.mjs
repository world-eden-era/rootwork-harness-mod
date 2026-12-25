// Alle Karten eines Repos mit Phase, Datum, Spalte und Board-Text, für Roadmap und Import. gh und GraphQL kommen aus core/cards/github.mjs.
// Die Abfrage ist übernommen aus dem alten Harness (harness-core/karten/projektphase.mjs, KARTEN_ABFRAGE) und um Text, Zuständige, Spalte und Board ergänzt.
import path from "node:path";
import { readJson, writeJson } from "../lib/files.mjs";
import { pool } from "../lib/pool.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { graphql } from "../cards/github.mjs";

export { gh, githubRepo, graphql } from "../cards/github.mjs";

const KARTEN = `query($o:String!,$n:String!,$status:String!,$after:String){repository(owner:$o,name:$n){
  projectsV2(first:5){nodes{id number title readme}}
  milestones(first:100){nodes{number title dueOn}}
  issues(first:100,after:$after,states:[OPEN,CLOSED],orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor} nodes{
    id number title url state stateReason updatedAt issueType{name} parent{number repository{nameWithOwner}} milestone{title}
    labels(first:20){nodes{name}} assignees(first:5){nodes{login}}
    issueFieldValues(first:20){nodes{... on IssueFieldDateValue{value field{... on IssueFieldDate{name}}}}}
    projectItems(first:5){nodes{fieldValueByName(name:$status){... on ProjectV2ItemFieldSingleSelectValue{name}}}}
  }}}}`;

const TEXTE = "query($ids:[ID!]!){nodes(ids:$ids){... on Issue{id body}}}";
/** So viele Texte je Abfrage; mehrere laufen nebeneinander. */
const JE_ABFRAGE = 25;
const ZUGLEICH = 8;
/** Was GitHub erst vor so kurzer Zeit geändert hat, kann sich mit derselben Zeitangabe noch einmal ändern; das wird nicht gemerkt. */
const ZU_FRISCH_MS = 60_000;

/**
 * Die Texte der Karten. Sie sind das Langsamste an der ganzen Abfrage (gemessen am 25.12.2026: 7 von 9 Sekunden bei 106 Karten), und kaum einer ändert sich zwischen zwei Blicken. Darum bleiben sie
 * liegen, und gelesen wird nur, was GitHub seitdem geändert hat.
 */
async function texte(ctx, repo, issues) {
  const datei = path.join(runtimeDir(ctx.harness), "roadmap", "texte", `${repo.toLowerCase().replaceAll("/", "--")}.json`);
  let alt = {};
  try { alt = readJson(datei) ?? {}; } catch { /* eine kaputte Datei zählt nicht */ }
  const jetzt = Date.now();
  const neu = Object.fromEntries(issues.filter((i) => alt[i.id]?.[0] === i.updatedAt).map((i) => [i.id, alt[i.id]]));
  const fehlt = issues.filter((i) => !neu[i.id]);
  if (!fehlt.length) return neu;
  const teile = Array.from({ length: Math.ceil(fehlt.length / JE_ABFRAGE) }, (_, i) => fehlt.slice(i * JE_ABFRAGE, (i + 1) * JE_ABFRAGE));
  const gelesen = (await pool(teile, ZUGLEICH, async (teil) => (await graphql(ctx, TEXTE, { ids: teil.map((i) => i.id) })).nodes)).flat().filter(Boolean);
  const text = new Map(gelesen.map((i) => [i.id, i.body]));
  for (const i of fehlt) {
    if (!text.has(i.id)) throw new HarnessError(`GitHub liefert den Text der Karte ${i.number} von ${repo} nicht. Versuch es gleich noch einmal.`, "UNVOLLSTAENDIG_GELESEN");
    neu[i.id] = [i.updatedAt, text.get(i.id)];
  }
  writeJson(datei, Object.fromEntries(Object.entries(neu).filter(([, [zeit]]) => jetzt - Date.parse(zeit) > ZU_FRISCH_MS)));
  return neu;
}

/** Alle Karten eines Repos, seitenweise bis zur letzten, dazu Meilensteine und die verbundenen Boards. */
export async function readIssues(ctx, repo) {
  const [o, n] = repo.split("/");
  const status = value(ctx.settings, "board.felder")?.status ?? "Status";
  const result = { repo, issues: [], milestones: [], boards: [] };
  const roh = [];
  for (let after = null; ;) {
    const data = (await graphql(ctx, KARTEN, { o, n, status, after }))?.repository;
    if (!data) throw new HarnessError(`Das Repo ${repo} gibt es nicht, oder dein Konto darf es nicht sehen.`, "NICHT_DA");
    result.boards = data.projectsV2?.nodes?.filter(Boolean) ?? [];
    result.milestones = (data.milestones?.nodes ?? []).filter(Boolean).map((m) => ({ nummer: m.number, titel: m.title, datum: m.dueOn ? String(m.dueOn).slice(0, 10) : null }));
    roh.push(...data.issues.nodes.filter(Boolean));
    const { hasNextPage, endCursor } = data.issues.pageInfo;
    if (!hasNextPage) break;
    if (!endCursor || endCursor === after) throw new HarnessError(`GitHub liefert nur ${roh.length} Karten von ${repo} und dann nichts weiter. Versuch es gleich noch einmal.`, "UNVOLLSTAENDIG_GELESEN");
    after = endCursor;
  }
  const text = await texte(ctx, repo, roh);
  result.issues = roh.map((raw) => toIssue({ ...raw, body: text[raw.id][1] }, repo));
  return result;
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
