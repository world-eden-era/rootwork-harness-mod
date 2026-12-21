// Ein Ersatz-GitHub (nur im Speicher) und ein Wegwerf-Harness mit einem Projekt „alpha“, dessen Repo auf GitHub zeigt. Die Befehle laufen wie im Werkzeug,
// nur gh ist ersetzt. Nichts geht ins Netz.
import path from "node:path";
import { context, parseArgs } from "../mod/core/cli.mjs";
import { COLUMNS } from "../mod/core/lib/defaults.mjs";
import { git, makeHarness, makeRepo } from "./helpers.mjs";

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

export function fakeGitHub({ repo = "acme/alpha", board = true, login = "ich", columns = COLUMNS } = {}) {
  const issues = new Map();
  const comments = new Map();
  const calls = [];
  let clock = 0;
  const stamp = () => new Date(Date.UTC(2026, 11, 21, 10, 0, (clock += 1))).toISOString();
  const boards = [];
  const newBoard = (number, names) => ({ id: `PVT_${number}`, number, title: `Board ${number}`, url: `https://github.com/orgs/acme/projects/${number}`, linked: false,
    field: { id: `F_${number}`, options: names.map((name, index) => ({ id: `O_${number}_${index}`, name })) } });
  if (board) boards.push({ ...newBoard(1, columns), linked: true });

  const fake = {
    issues, comments, boards, calls, login,
    /** Läuft nach jedem Schreiben eines Kartentexts, um fremde Änderungen nachzustellen. */
    afterWrite: null,
    add({ titel = "Karte", body = "", zustaendige = [], spalte = null, offen = true, labels = [] } = {}) {
      const nummer = issues.size + 1;
      issues.set(nummer, { id: `I_${nummer}`, nummer, titel, body, zustaendige, offen, labels, comments: [], spalte });
      return nummer;
    },
    comment(nummer, body, author = "jemand") {
      const id = `C_${comments.size + 1}`;
      const at = stamp();
      comments.set(id, { id, body, createdAt: at, updatedAt: at, author: { login: author } });
      issues.get(nummer).comments.push(id);
      return id;
    },
    statusComments: (nummer) => issues.get(nummer).comments.map((id) => comments.get(id)).filter((c) => c.body.startsWith("<!-- harness-status")),
  };

  const node = (issue) => ({
    id: issue.id, number: issue.nummer, title: issue.titel, url: `https://github.com/${repo}/issues/${issue.nummer}`, state: issue.offen ? "OPEN" : "CLOSED", body: issue.body,
    repository: { nameWithOwner: repo }, assignees: { nodes: issue.zustaendige.map((l) => ({ login: l })) }, labels: { nodes: issue.labels.map((name) => ({ name })) },
    comments: { totalCount: issue.comments.length, nodes: issue.comments.slice(-20).map((id) => ({ ...comments.get(id) })) },
  });
  const items = (issue) => ({ nodes: issue.spalte === null ? [] : boards.filter((b) => b.linked).slice(0, 1).map((b) => ({ id: `IT_${issue.nummer}`, project: { id: b.id }, fieldValueByName: { name: issue.spalte } })) });
  const byId = (id) => [...issues.values()].find((issue) => issue.id === id);
  const publicBoard = ({ linked, ...rest }) => structuredClone(rest);

  function graphql({ query, variables: v }) {
    // GitHub lehnt eine Abfrage mit ungleichen Klammern ab; das Ersatz-GitHub auch.
    let depth = 0;
    for (const c of query) { depth += c === "{" ? 1 : c === "}" ? -1 : 0; if (depth < 0) break; }
    if (depth !== 0) throw new Error(`Klammern ungleich: ${query.slice(0, 60)}`);
    if (query.startsWith("mutation")) {
      if (query.includes("addComment(")) { const id = fake.comment(byId(v.i.subjectId).nummer, v.i.body, login); return { addComment: { commentEdge: { node: { id } } } }; }
      if (query.includes("updateIssueComment(")) {
        const found = comments.get(v.i.id);
        if (!found) throw new Error(`Could not resolve to a node ${v.i.id}`);
        Object.assign(found, { body: v.i.body, updatedAt: stamp() });
        return { updateIssueComment: { issueComment: { id: found.id } } };
      }
      if (query.includes("addProjectV2ItemById(")) { const issue = byId(v.i.contentId); issue.spalte ??= ""; return { addProjectV2ItemById: { item: { id: `IT_${issue.nummer}` } } }; }
      if (query.includes("updateProjectV2ItemFieldValue(")) {
        const issue = issues.get(Number(v.i.itemId.split("_")[1]));
        issue.spalte = boards.find((b) => b.id === v.i.projectId).field.options.find((o) => o.id === v.i.value.singleSelectOptionId).name;
        return { updateProjectV2ItemFieldValue: { projectV2Item: { id: v.i.itemId } } };
      }
      if (query.includes("updateProjectV2Field(")) {
        const found = boards.find((b) => b.field.id === v.i.fieldId);
        found.field.options = v.i.singleSelectOptions.map((o, index) => ({ id: `O_neu_${index}`, name: o.name }));
        return { updateProjectV2Field: { projectV2Field: structuredClone(found.field) } };
      }
      return {};
    }
    if (query.includes("projectsV2(first:5)")) return { repository: { projectsV2: { nodes: boards.filter((b) => b.linked).map(publicBoard) } } };
    if (query.includes("items(first:50,after:$after,query:$q)")) {
      const names = v.q.replace(/^status:/u, "").split(",").map((name) => name.replaceAll('"', ""));
      const found = [...issues.values()].filter((issue) => names.includes(issue.spalte));
      const start = v.after === null ? 0 : Number(v.after);
      return { node: { items: { pageInfo: { hasNextPage: found.length > start + 50, endCursor: String(start + 50) }, nodes: found.slice(start, start + 50).map((issue) => ({ content: node(issue) })) } } };
    }
    if (query.includes("items(first:50,query:$q)")) {
      const names = v.q.replace(/^status:/u, "").split(",").map((name) => name.replaceAll('"', ""));
      return { node: { items: { nodes: [...issues.values()].filter((issue) => names.includes(issue.spalte)).map((issue) => ({ fieldValueByName: { name: issue.spalte }, content: node(issue) })) } } };
    }
    if (query.includes("... on IssueComment")) return { node: comments.has(v.id) ? { ...comments.get(v.id) } : null };
    if (query.includes("comments(last:100,before:$before)")) {
      const all = issues.get(v.i).comments;
      const end = v.before === null ? all.length : Number(v.before);
      const start = Math.max(0, end - 100);
      return { repository: { issue: { comments: { pageInfo: { hasPreviousPage: start > 0, startCursor: String(start) }, nodes: all.slice(start, end).map((id) => ({ ...comments.get(id) })) } } } };
    }
    if (query.includes("issue(number:$i)")) {
      const issue = issues.get(v.i);
      return { repository: { issue: issue ? { ...node(issue), projectItems: items(issue) } : null } };
    }
    throw new Error(`Unbekannte Abfrage: ${query.slice(0, 80)}`);
  }

  fake.gh = async (args, { input } = {}) => {
    calls.push(args.join(" "));
    await pause();
    const after = (flag) => args[args.indexOf(flag) + 1];
    const all = (flag) => args.flatMap((arg, index) => (arg === flag ? [args[index + 1]] : []));
    if (args[0] === "api" && args[1] === "user") return `${login}\n`;
    if (args[0] === "api" && args[1] === "graphql") return JSON.stringify({ data: graphql(JSON.parse(input)) });
    if (args[0] === "issue" && args[1] === "create") {
      const nummer = fake.add({ titel: after("--title"), body: input, zustaendige: all("--assignee").map((a) => (a === "@me" ? login : a)) });
      return `https://github.com/${repo}/issues/${nummer}\n`;
    }
    if (args[0] === "issue" && args[1] === "edit") {
      const issue = issues.get(Number(args[2]));
      if (args.includes("--add-assignee")) issue.zustaendige.push(login);
      if (args.includes("--body-file")) { issue.body = input; fake.afterWrite?.(issue); }
      return "";
    }
    if (args[0] === "issue" && args[1] === "close") { issues.get(Number(args[2])).offen = false; return ""; }
    if (args[0] === "project" && args[1] === "create") {
      const made = newBoard(boards.length + 1, ["Todo", "In Progress", "Done"]);
      boards.push(made);
      return JSON.stringify({ number: made.number, id: made.id, url: made.url });
    }
    if (args[0] === "project" && args[1] === "link") { if (after("--repo").includes("/")) throw new Error("gh project link nimmt nur den Repo-Namen"); boards.find((b) => b.number === Number(args[2])).linked = true; return ""; }
    throw new Error(`Unbekannter Aufruf: gh ${args.join(" ")}`);
  };
  return fake;
}

/** Ein Harness mit dem Projekt alpha. `run(["karte","haken","1","1"])` führt den Befehl wie im Werkzeug aus. */
export function setup(t, { settings = {}, github = {}, session = "s-1" } = {}) {
  const h = makeHarness(t, { settings });
  const dir = path.join(h.harness, "user-projects", "alpha");
  makeRepo(dir);
  git(dir, "remote", "add", "origin", "https://github.com/acme/alpha.git");
  const fake = fakeGitHub(github);
  const env = { ...h.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: h.harness };
  const ctx = ({ args = {}, sitzung = session, mensch = false, cwd = dir } = {}) => {
    const made = context({ cwd, env: { ...env, ...(mensch ? {} : { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: sitzung }) }, args });
    made.gh = fake.gh;
    return made;
  };
  const run = async (line, options = {}) => {
    const args = parseArgs(line);
    const [area, command] = args._;
    const { commands } = await import(`../mod/core/${area === "karte" ? "cards" : "sessions"}/commands.mjs`);
    return commands[command].run(ctx({ args, ...options }), args);
  };
  const karte = (extra = [], steps = ["Erster Schritt", "Zweiter Schritt"]) => ["karte", "anlegen", "--titel", "Liste sortieren", "--problem", "Die Liste ist unsortiert.", "--intent", "Man findet Einträge.", "--goal", "Sortiert nach Name.", "--scope", "Nur die Liste.", ...extra, "--", ...steps];
  return { ...h, dir, github: fake, ctx, run, karte };
}
