// Ein ausgedachtes GitHub und ausgedachte Quellen für die Tests von Import und Roadmap. Karten legt der Import über das echte `createCard` an; ersetzt ist nur gh. Nichts davon geht ins Netz.
import path from "node:path";
import { context, execute } from "../mod/core/cli.mjs";
import { COLUMNS } from "../mod/core/lib/defaults.mjs";
import { failed } from "../mod/core/lib/result.mjs";
import { git, makeHarness, makeRepo, write } from "./helpers.mjs";

const optionen = (names) => names.map((name, index) => ({ id: `O${index}`, name }));

/**
 * `issues[].status`: die Spalte auf dem Board, "" ohne Spalte, null nicht auf dem Board. `stoerung(aufruf)` läuft vor jedem Aufruf von gh und darf werfen;
 * `aufruf` ist „issue create“, „issue close 3“ oder der Name der Änderung, zum Beispiel „addProjectV2ItemById“, sonst „abfrage“.
 */
export function fakeGitHub({ repo = "test/beispiel", org = true, spalten = COLUMNS } = {}) {
  const issues = [];
  const boards = [];
  const milestones = [];
  const calls = [];
  const labels = new Set();
  const [owner, name] = repo.split("/");
  const byId = (id) => issues.find((i) => i.id === id);
  // Wie GitHub: Ändert ein Test den Text einer Karte, ist sie danach später geändert.
  const staende = new Map();
  const geaendert = (i) => {
    const alt = staende.get(i.id);
    if (alt?.text !== i.body) staende.set(i.id, { text: i.body, mal: (alt?.mal ?? 0) + 1 });
    return new Date(Date.UTC(2026, 10, 1, 10, staende.get(i.id).mal)).toISOString();
  };
  const add = ({ titel, text = "", labels: marks = [], status = null }) => {
    const number = issues.length + 1;
    // Die Kennung ist wie bei GitHub über alle Repos hinweg eindeutig.
    const issue = { id: `I-${name}-${number}`, number, title: titel, body: text, url: `https://github.com/${repo}/issues/${number}`, state: "OPEN", stateReason: null, lastEditedAt: null, labels: [...marks], assignees: [], parent: null, milestone: null, dates: {}, status, subs: [] };
    issues.push(issue);
    return issue;
  };
  const board = (extra = {}) => { const made = { id: `P${boards.length + 1}`, number: boards.length + 1, title: name, readme: "", ...extra }; boards.push(made); return made; };
  const felderVon = (b) => { b.field ??= { id: `F-${b.id}`, options: optionen(spalten) }; return b.field; };
  const raw = (i) => i && ({
    id: i.id, number: i.number, title: i.title, url: i.url, state: i.state, stateReason: i.stateReason, body: i.body, updatedAt: geaendert(i), lastEditedAt: i.lastEditedAt ?? null, issueType: null, repository: { nameWithOwner: repo },
    parent: i.parent ? { number: i.parent, title: issues[i.parent - 1].title, repository: { nameWithOwner: repo }, labels: { nodes: [] } } : null, milestone: i.milestone ? { title: i.milestone } : null,
    labels: { nodes: i.labels.map((label) => ({ name: label })) }, assignees: { nodes: i.assignees.map((login) => ({ login })) }, comments: { totalCount: 0, nodes: [] }, subIssuesSummary: { total: 0, completed: 0 },
    issueFieldValues: { nodes: Object.entries(i.dates).map(([field, value]) => ({ value, field: { name: field } })) },
    projectItems: { nodes: i.status === null || !boards.length ? [] : [{ id: `IT${i.number}`, project: { id: boards[0].id }, fieldValueByName: i.status ? { name: i.status } : null }] },
  });

  const aenderungen = {
    addSubIssue(v) {
      const [parent, child] = [byId(v.issueId), byId(v.subIssueId)];
      for (const other of issues) other.subs = other.subs.filter((n) => n !== child.number);
      child.parent = parent.number;
      parent.subs.push(child.number);
    },
    reprioritizeSubIssue(v) {
      const parent = byId(v.issueId);
      const child = byId(v.subIssueId).number;
      parent.subs = parent.subs.filter((n) => n !== child);
      parent.subs.splice(parent.subs.indexOf(byId(v.afterId).number) + 1, 0, child);
    },
    setIssueFieldValue(v) { for (const field of v.issueFields) byId(v.issueId).dates[field.fieldId === "F1" ? "Start date" : "Target date"] = field.dateValue; },
    updateProjectV2ItemFieldValue(v) { issues[Number(v.itemId.slice(2)) - 1].status = felderVon(boards.find((b) => b.id === v.projectId)).options.find((o) => o.id === v.value.singleSelectOptionId).name; },
    updateProjectV2Field(v) {
      const found = boards.find((b) => felderVon(b).id === v.fieldId);
      found.field.options = optionen(v.singleSelectOptions.map((o) => o.name));
      return { updateProjectV2Field: { projectV2Field: found.field } };
    },
    addProjectV2ItemById(v) { const issue = byId(v.contentId); issue.status ??= ""; return { addProjectV2ItemById: { item: { id: `IT${issue.number}` } } }; },
    updateProjectV2(v) { Object.assign(boards.find((b) => b.id === v.projectId), { readme: v.readme, ...(v.title ? { title: v.title } : {}) }); },
  };
  const antwort = (query, v) => {
    // GitHub lehnt eine Abfrage mit ungleichen Klammern ab; das Ersatz-GitHub auch.
    if (query.split("{").length !== query.split("}").length) throw new Error(`Klammern ungleich: ${query.slice(0, 60)}`);
    const mutation = /^mutation\([^)]*\)\{(\w+)\(/u.exec(query)?.[1];
    if (mutation) return { data: aenderungen[mutation](v.i) ?? {} };
    if (query.includes("issues(first:100")) {
      const start = v.after ? Number(v.after) : 0;
      return { data: { repository: { projectsV2: { nodes: boards }, milestones: { nodes: milestones }, issues: { pageInfo: { hasNextPage: issues.length > start + 100, endCursor: String(start + 100) }, nodes: issues.slice(start, start + 100).filter((i) => !i.weg).map(raw) } } } };
    }
    if (query.includes("nodes(ids:$ids)")) return { data: { nodes: v.ids.map((id) => ({ id, body: byId(id).body })) } };
    if (query.includes("issueFields(first")) return { data: { organization: org ? { issueFields: { nodes: [{ id: "F1", name: "Start date" }, { id: "F2", name: "Target date" }] } } : null } };
    if (query.includes("projectsV2(first:20)")) return { data: { repository: { projectsV2: { nodes: boards.map((b) => ({ ...b, url: `https://github.com/orgs/${owner}/projects/${b.number}`, field: felderVon(b) })) } } } };
    if (query.includes("issue(number:$i)")) { const issue = issues[v.i - 1]; return issue && !issue.weg ? { data: { repository: { issue: raw(issue) } } } : { errors: [{ message: `Could not resolve to an Issue with the number of ${v.i}.` }] }; }
    throw new Error(`unbekannte Abfrage: ${query}`);
  };

  const fake = { add, board, issues, boards, milestones, calls, labels, login: "ich", stoerung: null };
  fake.gh = async (args, { input } = {}) => {
    calls.push(args);
    const graphql = args[1] === "graphql" ? JSON.parse(input) : null;
    const aufruf = graphql ? /^mutation\([^)]*\)\{(\w+)\(/u.exec(graphql.query)?.[1] ?? "abfrage" : args.slice(0, args[1] === "create" ? 2 : 3).join(" ");
    await fake.stoerung?.(aufruf);
    if (graphql) return JSON.stringify(antwort(graphql.query, graphql.variables));
    const alle = (flag) => args.flatMap((arg, index) => (arg === flag ? [args[index + 1]] : []));
    const nach = (flag) => alle(flag)[0];
    if (args[0] === "api" && args[1] === "user") return `${fake.login}\n`;
    if (args[0] === "api" && args[1].endsWith("/milestones")) {
      const field = (key) => args.find((a) => a.startsWith(`${key}=`))?.slice(key.length + 1) ?? null;
      milestones.push({ number: milestones.length + 1, title: field("title"), dueOn: field("due_on") });
      return "{}";
    }
    if (args[0] === "label") { labels.add(args[2]); return ""; }
    if (args[0] === "project" && args[1] === "create") return JSON.stringify({ number: board({ title: nach("--title"), field: { id: "F-neu", options: optionen(["Todo", "In Progress", "Done"]) } }).number });
    if (args[0] === "project" && args[1] === "link") return "";
    if (args[0] === "issue" && args[1] === "create") {
      const issue = add({ titel: nach("--title"), text: input, labels: alle("--label") });
      issue.assignees = alle("--assignee").map((login) => (login === "@me" ? fake.login : login));
      return `${issue.url}\n`;
    }
    if (args[0] === "issue") {
      const issue = issues[Number(args[2]) - 1];
      if (args[1] === "close") Object.assign(issue, { state: "CLOSED", stateReason: nach("--reason") === "not planned" ? "NOT_PLANNED" : "COMPLETED" });
      else if (args.includes("--body-file")) Object.assign(issue, { body: input, lastEditedAt: "2026-12-24T10:00:00Z" });
      else if (args.includes("--add-label")) issue.labels.push(nach("--add-label"));
      else issue.milestone = nach("--milestone");
      return "";
    }
    throw new Error(`unbekannter Aufruf: ${args.join(" ")}`);
  };
  return fake;
}

export const PROJEKTDATEI = {
  ID: "beispiel",
  TITEL: "Beispielprojekt",
  BESCHREIBUNG: ["Problem", "Intent", "Goal", "Scope"].map((titel) => ({ titel, text: `Ausgedachtes ${titel}` })),
  PROJEKTPHASEN: [
    { id: "a", name: "Grundlagen", beginn: "2027-01-04", ende: "2027-02-01", meilenstein: "Start", abnahme: { spalte: "Backlog" } },
    { id: "b", name: "Ausbau", beginn: "2027-02-02", ende: "2027-03-01" },
  ],
  MEILENSTEINE: [{ id: "m", name: "Start", datum: "2027-02-01" }],
  KARTEN: [
    { titel: "Zielgruppen beschreiben", phase: "a", spalte: "Done", url: "https://github.com/test/beispiel/tree/main/docs/packages/zielgruppen" },
    { titel: "Kostenplan aufstellen", phase: "a", spalte: "Building", stand: "Entwurf liegt vor", checkliste: [{ title: "Posten sammeln", done: true }, { title: "Summen prüfen", done: false }] },
    { titel: "Geschichten einlesen", phase: "b", spalte: "Backlog", url: "https://github.com/test/beispiel/tree/main/docs/packages/geschichten" },
  ],
  FRAGEN: [],
};

/** Ein Ordner mit einem Arbeitspaket. */
export const paket = (dir, { titel, problem = "Es fehlt etwas.", auftrag = "Bitte baue das Beispiel.", gates = "- [ ] G1: Es ist gebaut.", zusatz = "" }) => {
  write(path.join(dir, "PACKAGE.md"), `# Paket\n\nOriginal title: ${titel}.\n\n**Problem:** ${problem}\n**Intent:** Es geht leichter.\n**Goal:** Es ist da.\n**Scope:** Nur das.\n\n${zusatz}`);
  if (auftrag) write(path.join(dir, "OWNER.md"), `# Auftrag\n\n## Original request\n\n${auftrag}\n\n<!-- owner-end -->\n`);
  write(path.join(dir, "GATES.md"), `# Gates\n\n${gates}\n`);
};

/** Ein leeres Projekt unter user-projects mit einem Repo auf „GitHub“. */
export function projekt(h, name, { remote = `test/${name}` } = {}) {
  const dir = path.join(h.harness, "user-projects", name);
  makeRepo(dir);
  if (remote) git(dir, "remote", "add", "origin", `https://github.com/${remote}.git`);
  return dir;
}

export const leererHarness = (t, settings = {}) => makeHarness(t, { settings: { import: { pauseSek: 0 }, ...settings } });

/** Ein Harness mit einem ausgedachten Projekt aus Projektdatei, Arbeitspaketen und Aufgabenliste, mit Repo auf „GitHub“. */
export function beispiel(t, { datei = PROJEKTDATEI, remote = true, settings = {} } = {}) {
  const h = leererHarness(t, settings);
  const dir = projekt(h, "beispiel", { remote: remote ? undefined : null });
  write(path.join(dir, "docs", "roadmap", "projekt.json"), datei);
  paket(path.join(dir, "docs", "packages", "geschichten"), { titel: "Geschichten einlesen", auftrag: "Lies die Geschichten ein.", gates: "- [x] G1: Ordner steht.\n- [ ] G2: Alle Geschichten sind gelesen." });
  paket(path.join(dir, "docs", "packages", "altes"), { titel: "Altes Vorhaben", zusatz: "## Abschluss\n\nStatus: geschlossen\n" });
  write(path.join(dir, "TODO.md"), "# Offen\n\n## Website\n\n- [ ] Impressum ergänzen\n  - [x] Anschrift prüfen\n  - [ ] Text schreiben\n- [x] Logo tauschen\n");
  return { ...h, dir };
}

/** Die Module laufen aus dem Quellordner; so findet er den Wegwerf-Harness wie beim Entwickeln. */
function umgebung(h) {
  process.env.GIT_CONFIG_GLOBAL = path.join(h.home, ".gitconfig");
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  return { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness };
}

/** super-board wird hier nie wirklich geladen; ein Test, der es braucht, gibt es selbst mit. */
const OHNE_NETZ = { download: async () => { throw new Error("kein Netz im Test"); } };

/** Der Kontext eines Befehls mit dem ausgedachten GitHub. */
export function mit(h, github, args = { projekt: "beispiel" }) {
  const ctx = context({ cwd: h.harness, env: umgebung(h), args });
  ctx.gh = github.gh;
  ctx.superBoard = OHNE_NETZ;
  return ctx;
}

/** `harness import …` auf demselben Weg wie im Terminal, samt Auswertung der Schalter; nur gh ist ersetzt. Ein Fehler kommt als Ergebnis zurück wie auf der Befehlszeile. */
export const harnessImport = (h, github, args, extra = {}) => execute(["import", ...args], { cwd: h.harness, env: umgebung(h), adapt: (ctx) => Object.assign(ctx, { gh: github.gh, superBoard: OHNE_NETZ, ...extra }) }).catch(failed);
