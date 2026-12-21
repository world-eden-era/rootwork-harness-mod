// Ein ausgedachtes GitHub und ausgedachte Quellen für die Tests von Import und Roadmap. Nichts davon geht ins Netz.
import path from "node:path";
import { context } from "../mod/core/cli.mjs";
import { git, makeHarness, makeRepo, write } from "./helpers.mjs";

export function fakeGitHub({ repo = "test/beispiel", org = true } = {}) {
  const issues = [];
  const boards = [];
  const milestones = [];
  const calls = [];
  const byId = (id) => issues.find((i) => i.id === id);
  const add = ({ titel, text = "", labels = [], status = null }) => {
    const number = issues.length + 1;
    const issue = { id: `I${number}`, number, title: titel, body: text, url: `https://github.com/${repo}/issues/${number}`, state: "OPEN", stateReason: null, labels: [...labels], parent: null, milestone: null, dates: {}, status, subs: [] };
    issues.push(issue);
    return issue;
  };
  const raw = (i) => ({
    id: i.id, number: i.number, title: i.title, url: i.url, state: i.state, stateReason: i.stateReason, body: i.body, issueType: null,
    parent: i.parent ? { number: i.parent, repository: { nameWithOwner: repo } } : null, milestone: i.milestone ? { title: i.milestone } : null,
    labels: { nodes: i.labels.map((name) => ({ name })) }, assignees: { nodes: [] },
    issueFieldValues: { nodes: Object.entries(i.dates).map(([name, value]) => ({ value, field: { name } })) },
    projectItems: { nodes: i.status ? [{ fieldValueByName: { name: i.status } }] : [] },
  });
  const answer = (query, v) => {
    if (query.includes("issues(first:100")) return { repository: { projectsV2: { nodes: boards }, milestones: { nodes: milestones }, issues: { pageInfo: { hasNextPage: false }, nodes: issues.map(raw) } } };
    if (query.includes("issueFields(first")) return { organization: org ? { issueFields: { nodes: [{ id: "F1", name: "Start date" }, { id: "F2", name: "Target date" }] } } : null };
    if (query.includes("issue(number:$i)")) return { repository: { issue: { id: issues[v.i - 1].id } } };
    if (query.includes("addSubIssue")) {
      const parent = byId(v.i.issueId);
      const child = byId(v.i.subIssueId);
      for (const other of issues) other.subs = other.subs.filter((n) => n !== child.number);
      child.parent = parent.number;
      parent.subs.push(child.number);
      return {};
    }
    if (query.includes("reprioritizeSubIssue")) {
      const parent = byId(v.i.issueId);
      const child = byId(v.i.subIssueId).number;
      const rest = parent.subs.filter((n) => n !== child);
      rest.splice(rest.indexOf(byId(v.i.afterId).number) + 1, 0, child);
      parent.subs = rest;
      return {};
    }
    if (query.includes("setIssueFieldValue")) {
      for (const field of v.i.issueFields) byId(v.i.issueId).dates[field.fieldId === "F1" ? "Start date" : "Target date"] = field.dateValue;
      return {};
    }
    if (query.includes("updateProjectV2")) {
      Object.assign(boards.find((b) => b.id === v.i.projectId), { readme: v.i.readme, ...(v.i.title ? { title: v.i.title } : {}) });
      return {};
    }
    throw new Error(`unbekannte Abfrage: ${query}`);
  };
  const gh = async (args, { input } = {}) => {
    calls.push(args);
    if (args[1] === "graphql") {
      const { query, variables } = JSON.parse(input);
      return JSON.stringify({ data: answer(query, variables) });
    }
    if (args[0] === "api" && args[1].endsWith("/milestones")) {
      const field = (name) => args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
      milestones.push({ number: milestones.length + 1, title: field("title"), dueOn: field("due_on") });
      return "{}";
    }
    if (args[0] === "label") return "";
    if (args[0] === "issue") {
      const issue = issues[Number(args[2]) - 1];
      if (args[1] === "close") Object.assign(issue, { state: "CLOSED", stateReason: "COMPLETED" });
      else if (args.includes("--add-label")) issue.labels.push(args[args.indexOf("--add-label") + 1]);
      else issue.milestone = args[args.indexOf("--milestone") + 1];
      return "";
    }
    throw new Error(`unbekannter Aufruf: ${args.join(" ")}`);
  };
  const karten = {
    createCard: async ({ titel, text, spalte }) => { const issue = add({ titel, text, status: spalte }); return { nummer: issue.number, url: issue.url }; },
    board: async () => { boards.push({ id: "P1", number: 1, title: "beispiel", readme: "" }); return { ok: true }; },
  };
  return { gh, karten, add, issues, boards, milestones, calls };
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

const paket = (dir, { titel, problem = "Es fehlt etwas.", auftrag = "Bitte baue das Beispiel.", gates = "- [ ] G1: Es ist gebaut.", zusatz = "" }) => {
  write(path.join(dir, "PACKAGE.md"), `# Paket\n\nOriginal title: ${titel}.\n\n**Problem:** ${problem}\n**Intent:** Es geht leichter.\n**Goal:** Es ist da.\n**Scope:** Nur das.\n\n${zusatz}`);
  if (auftrag) write(path.join(dir, "OWNER.md"), `# Auftrag\n\n## Original request\n\n${auftrag}\n\n<!-- owner-end -->\n`);
  write(path.join(dir, "GATES.md"), `# Gates\n\n${gates}\n`);
};

/** Ein Harness mit einem ausgedachten Projekt aus Projektdatei, Arbeitspaketen und Aufgabenliste, mit Repo auf „GitHub“. */
export function beispiel(t, { datei = PROJEKTDATEI, remote = true, settings = {} } = {}) {
  const h = makeHarness(t, { settings: { import: { pauseSek: 0 }, ...settings } });
  const dir = path.join(h.harness, "user-projects", "beispiel");
  makeRepo(dir);
  if (remote) git(dir, "remote", "add", "origin", "https://github.com/test/beispiel.git");
  write(path.join(dir, "docs", "roadmap", "projekt.json"), datei);
  paket(path.join(dir, "docs", "packages", "geschichten"), { titel: "Geschichten einlesen", auftrag: "Lies die Geschichten ein.", gates: "- [x] G1: Ordner steht.\n- [ ] G2: Alle Geschichten sind gelesen." });
  paket(path.join(dir, "docs", "packages", "altes"), { titel: "Altes Vorhaben", zusatz: "## Abschluss\n\nStatus: geschlossen\n" });
  write(path.join(dir, "TODO.md"), "# Offen\n\n## Website\n\n- [ ] Impressum ergänzen\n  - [x] Anschrift prüfen\n  - [ ] Text schreiben\n- [x] Logo tauschen\n");
  return { ...h, dir };
}

/** Der Kontext eines Befehls mit dem ausgedachten GitHub. */
export function mit(h, github, args = { projekt: "beispiel" }) {
  process.env.GIT_CONFIG_GLOBAL = path.join(h.home, ".gitconfig");
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  // Die Module laufen aus dem Quellordner; so findet er den Wegwerf-Harness wie beim Entwickeln.
  const ctx = context({ cwd: h.harness, env: { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness }, args });
  ctx.gh = github.gh;
  ctx.karten = github.karten;
  return ctx;
}
