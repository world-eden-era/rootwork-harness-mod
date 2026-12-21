// GitHub für Roadmap und Import: gh ohne Shell mit den Anmeldungen des geltenden Profils, und alle Karten eines Repos mit Phase, Datum, Spalte und Board-Text.
// Die Abfrage ist übernommen aus dem alten Harness (harness-core/karten/projektphase.mjs, KARTEN_ABFRAGE) und um Text, Zuständige, Spalte und Board ergänzt.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../lib/exec.mjs";
import { isFile } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

/** Die Umgebung mit den Anmeldungen des geltenden Profils; ohne den Bereich „profil“ die vorhandene. */
async function environment(ctx) {
  const file = path.join(pluginRoot, "core", "profiles", "index.mjs");
  if (!isFile(file)) return ctx.env;
  const profiles = await import(pathToFileURL(file).href);
  return profiles.environment ? await profiles.environment(ctx) : ctx.env;
}

const PROBLEME = [
  [/not logged in|gh auth login|bad credentials|HTTP 401/iu, "NICHT_ANGEMELDET", "GitHub ist nicht angemeldet. Melde dein Konto an."],
  [/rate limit|abuse detection/iu, "GRENZE", "GitHub nimmt gerade keine weiteren Anfragen an. Versuch es in einer Stunde noch einmal."],
  [/required scopes|read:project/iu, "KEIN_RECHT", "Der Anmeldung bei GitHub fehlt das Recht für Boards."],
  [/HTTP 403|not accessible|does not have (the )?correct permissions|must have (admin|push|write)/iu, "KEIN_RECHT", "Deinem GitHub-Konto fehlt dafür das Recht."],
  [/could not resolve to a|HTTP 404/iu, "NICHT_DA", "Das gibt es auf GitHub nicht, oder dein Konto darf es nicht sehen."],
  [/dial tcp|no such host|i\/o timeout|connection (refused|reset)|TLS handshake/iu, "KEIN_NETZ", "GitHub ist gerade nicht erreichbar."],
];

/** Ein Aufruf von gh; liefert die Ausgabe. Tests ersetzen ihn mit `ctx.gh(args, { cwd, input })`. */
export async function gh(ctx, args, { cwd, input } = {}) {
  if (ctx.gh) return ctx.gh(args, { cwd, input });
  const result = await run("gh", args, { cwd: cwd ?? ctx.harness, env: await environment(ctx), input, timeoutMs: 120000 });
  if (result.missing) throw new HarnessError("Auf diesem Rechner fehlt das Programm gh, mit dem der Harness mit GitHub spricht.", "GH_FEHLT");
  if (result.timedOut) throw new HarnessError("GitHub hat nicht rechtzeitig geantwortet.", "KEIN_NETZ");
  if (result.code !== 0) {
    const line = (result.stderr.trim() || result.stdout.trim()).split("\n").pop();
    const [, code, satz] = PROBLEME.find(([pattern]) => pattern.test(result.stderr + result.stdout)) ?? [null, "GH_FEHLER", `GitHub meldet: ${line}`];
    throw new HarnessError(satz, code, { gh: line });
  }
  return result.stdout;
}

export async function graphql(ctx, query, variables) {
  const answer = JSON.parse(await gh(ctx, ["api", "graphql", "--input", "-"], { input: JSON.stringify({ query, variables }) }));
  if (answer.errors?.length) throw new HarnessError(`GitHub lehnt die Anfrage ab: ${answer.errors[0].message}`, "GH_FEHLER");
  return answer.data;
}

/** „owner/name“ aus dem Verweis origin des Projektordners; null ohne eigenes Repo auf GitHub. */
export async function githubRepo(dir) {
  if (!fs.existsSync(path.join(dir, ".git"))) return null;
  const result = await run("git", ["-C", dir, "remote", "get-url", "origin"]);
  const match = result.code === 0 ? /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?\s*$/iu.exec(result.stdout) : null;
  return match ? `${match[1]}/${match[2]}` : null;
}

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
