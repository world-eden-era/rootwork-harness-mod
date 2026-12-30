// Löschschutz für GitHub: Lokal ist alles frei, auf GitHub wird nur gelöscht oder überschrieben, was die Person im Chat verlangt hat.
// Kopiert aus .claude/github-delete-guard.js des alten Harness; die Erlaubnis kommt jetzt aus dem Chat statt aus einer Umgebungsvariable.
// Angehalten werden: Zweige oder Tags löschen (--delete, :ref, --mirror, --prune), geteilte Zweige (freigabe.zweige) erzwungen überschreiben,
// jedes `gh … delete` (Repo, Release und seine Dateien, Karte, Board, Etikett, Geheimnis …), `gh pr close --delete-branch`, `gh api -X DELETE` und die Löschbefehle über graphql. Verbindungen zu Diensten: Repos,
// Dateien, Zweige und Projekte. Beim Zusammenführen den fertigen Zweig zu löschen gehört zum Zusammenführen (release.mjs). Grenze: Löschen in eigenen Skripten sieht die Sperre nicht.
import { ask, branchesOf } from "./approval.mjs";
import { simpleForms } from "./mentions.mjs";
import { gitOf } from "./release.mjs";
import { answer, branchOf, commands, followBranches, readApi, readGh, readPush, withAliases } from "./shell.mjs";

const GH_VALUE_FLAGS = ["-X", "--method", "-f", "-F", "--field", "--raw-field", "-H", "--header", "-q", "--jq", "--input", "-c", "--comment", "--owner", "--id", "-e", "--env", "-o", "--org", "-a", "--app"];
// Zwischenspeicher und Protokolle von Abläufen sind keine Arbeit, und Kurznamen für gh liegen auf diesem Rechner. Auch `gh issue transfer` bleibt frei: Die Karte zieht mit ihrem Text und ihren Kommentaren um.
const GH_FREE = new Set(["cache", "run", "alias"]);
const DELETING_TOOL = /__(?:delete_(branch|project|repository|repo|file|ref|issue|release|tag)|pause_(project))$/u;

// Die Sachen, die sich löschen lassen: wie die Frage sie nennt, welche Wörter der Person sie meinen und worin sie liegen („lösch app.zip aus dem Release“).
const THINGS = {
  repo: ["das Repo", "repos?|repository|repositories"], branch: ["den Zweig", "\\p{L}*-?(?:zweige?n?|branch(?:es)?)"], tag: ["den Tag", "tags?|version(?:en)?"],
  release: ["das Release", "releases?|veröffentlichung(?:en)?|version(?:en)?"], issue: ["die Karte", "karten?|issues?|tickets?|aufgaben?"], board: ["das Board", "boards?"],
  label: ["das Etikett", "etikett(?:en)?|labels?"], comment: ["den Kommentar", "kommentare?", "karten?|issues?"], file: ["die Datei", "datei(?:en)?|assets?|anhang|anhänge", "releases?|version"], project: ["das Projekt", "projekte?|project"],
  secret: ["das Geheimnis", "geheimnis(?:se)?|secrets?"], variable: ["die Variable", "\\p{L}*variablen?"], key: ["den Schlüssel", "\\p{L}*-?(?:schlüssel|keys?)"], field: ["das Feld", "felder?n?|spalten?", "boards?"],
};
const PRONOUNS = { das: "es|das", den: "ihn|den", die: "sie|die" };
const AREAS = { repo: "repo", release: "release", issue: "issue", label: "label", project: "board", "deploy-key": "key", "ssh-key": "key", "gpg-key": "key" };
/** Eine Löschung: { kind, target, thing }. `names`: jeder Name, unter dem die Person die Sache nennen kann; `byName`: nur mit einem davon (ein ganzes Repo, ein geschützter Zweig, eine Datei: „lösch die alten Dateien“ meint die auf diesem Rechner); `pronoun`: das Fürwort dafür („lösch ihn“). */
function deletion(type, target, ...names) {
  const [article, words, places] = THINGS[type] ?? [`„${type}“`, literal(type)];
  const known = names.filter(Boolean).map(String).flatMap((name) => (/^v\d/u.test(name) ? [name, name.slice(1)] : [name]));
  return { kind: "delete", target, thing: { words: `(?:${words})`, names: known, places, byName: type === "repo" || type === "file", pronoun: PRONOUNS[article.split(" ")[0]], question: `Soll ich ${[article, known[0]].filter(Boolean).join(" ")} auf GitHub löschen?` } };
}
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const bare = (ref) => ref.replace(/^\+?:?/u, "").replace(/^refs\/(?:heads|tags)\//u, "");
const refDeletion = (ref, target) => deletion(/^\+?:?refs\/tags\/|^\+?:?v?\d+(?:\.\d+)+/u.test(ref) ? "tag" : "branch", `${target} ${bare(ref)}`, bare(ref));

function pushDeletes(command, branches) {
  const push = readPush(command);
  if (!push || push.dryRun) return [];
  const target = `push ${push.remote ?? ""}`;
  const removed = push.deletesAll ? push.refspecs : push.refspecs.filter((spec) => /^\+?:/u.test(spec));
  if (removed.length) return removed.map((ref) => refDeletion(ref, target));
  // --mirror und --prune löschen, was hier fehlt; welche Zweige das sind, steht nicht da.
  if (push.deletes) return [deletion("branch", command.words.join(" "))];
  const forced = push.refspecs.filter((spec) => spec.startsWith("+")).map((spec) => spec.slice(1));
  if (!push.forces && !forced.length) return [];
  const goal = (spec) => {
    let target = spec.includes(":") ? spec.split(":").pop() : spec;
    if (target === "HEAD" || target === "") target = branchOf(command);
    return target === null ? null : target.replace(/^refs\/heads\//u, "");
  };
  const goals = !push.forces ? forced.map(goal) : push.all ? [null] : (push.refspecs.length ? push.refspecs.map((spec) => goal(spec.replace(/^\+/u, ""))) : [goal("HEAD")]);
  // Ein Zweig, der nicht feststeht, gilt als geschützt.
  return goals.filter((name) => name === null || branches.includes(name)).map((name) => ({ kind: "overwrite", target: `force ${target} ${name ?? command.words.join(" ")}`,
    thing: { words: `(?:force|erzw[iu]ng\\p{L}*|\\p{L}*-?(?:zweige?n?|branch(?:es)?))`, names: [name].filter(Boolean), question: `Soll ich mit Force ${name ? `auf ${name} ` : ""}pushen?` } }));
}

/** Was ein Pfad von GitHub nennt: repos/a/b, …/git/refs/heads/x, …/issues/comments/5. */
function atPath(address) {
  const [, , repo, area, ...rest] = address.split("/");
  if (!repo) return deletion("project", `api ${address}`, address.split("/").at(-1));
  if (!area) return deletion("repo", `api ${address}`, repo, address.replace(/^repos\//u, ""));
  if (area === "git") return refDeletion(rest.join("/"), `api ${repo}`);
  const last = rest.at(-1);
  if (rest.includes("comments")) return deletion("comment", `api ${address}`, last);
  return deletion({ assets: "file", secrets: "secret", variables: "variable" }[rest[0]] ?? { releases: "release", issues: rest.includes("labels") ? "label" : "issue", labels: "label", contents: "file", keys: "key" }[area] ?? area, `api ${address}`, last);
}
// deleteRef, deleteProjectV2Item …: Der Name steht dort nur als Kennung, darum zählt das Wort für die Sache.
const IN_GRAPHQL = [["ref", "branch"], ["projectv2item", "issue"], ["project", "board"], ["issuecomment", "comment"], ["issue", "issue"], ["repository", "repo"], ["release", "release"], ["label", "label"]];

function ghDeletes(command) {
  const target = command.words.join(" ");
  const api = readApi(command);
  if (api) {
    if (api.method === "DELETE") return [atPath(api.path)];
    const named = api.path === "graphql" ? /\bdelete([A-Z]\w*)/u.exec(api.text)?.[1].toLowerCase() : null;
    return named ? [deletion(IN_GRAPHQL.find(([start]) => named.startsWith(start))?.[1] ?? named, target)] : [];
  }
  const call = readGh(command, GH_VALUE_FLAGS);
  if (!call) return [];
  // „gh repo deploy-key delete 5“ hat ein Wort mehr davor.
  const [area, verb, name, asset] = /^(?:deploy-key|autolink)$/u.test(call.verbs[1] ?? "") ? call.verbs.slice(1) : call.verbs;
  if (verb === "delete-asset") return [deletion("file", target, asset)];
  if ((/(?:^|-)delete$/u.test(verb ?? "") && !GH_FREE.has(area)) || (verb === "remove" && /^(?:secret|variable)$/u.test(area))) {
    // Eine Karte vom Board zu nehmen nennt nur die Kennung des Eintrags.
    if (verb.endsWith("-delete")) return [deletion(verb === "field-delete" ? "field" : area === "project" ? "issue" : area, target)];
    return [deletion(AREAS[area] ?? area, target, name?.split("/").at(-1).replace("#", ""), name)];
  }
  if (area === "pr" && verb === "close" && call.has("-d", "--delete-branch")) return [deletion("branch", target)];
  return verb === "comment" && call.has("--delete-last") ? [deletion("comment", target)] : [];
}

function byTool(name, { tool_name: tool, tool_input: given = {} }) {
  const type = { repository: "repo", ref: "branch" }[name] ?? name;
  const called = [given.path?.split("/").at(-1), given.name, given.branch, given.repo, given.issue_number, given.tag].find((entry) => typeof entry === "string" || typeof entry === "number");
  const action = deletion(type, `${tool} ${JSON.stringify(given)}`, called);
  if (given.branch_id) action.thing.places = "datenbank|supabase";
  return name === "project" && /pause/u.test(tool) ? { ...action, thing: { ...action.thing, verb: "pausier", question: "Soll ich das Projekt pausieren?" } } : action;
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.loeschschutz;
  const line = input.tool_input?.command;
  if (level === "aus") return null;
  const branches = branchesOf(ctx.settings);
  const tool = DELETING_TOOL.exec(input.tool_name ?? "");
  // Was nur liest oder bei einem Dienst fragt, entfernt nichts (mentions.mjs).
  const actions = typeof line === "string" ? followBranches(await withAliases(commands(simpleForms(line, input.tool_name)?.outward ?? line, ctx.cwd), gitOf(ctx.env).alias)).flatMap((command) => [...pushDeletes(command, branches), ...ghDeletes(command)])
    : tool ? [byTool(tool[1] ?? tool[2], input)] : [];
  if (!actions.length) return null;
  for (const { kind, thing } of actions) if (kind === "delete") thing.byName ||= thing.names.some((name) => branches.includes(name));
  if (level === "hinweis") return answer(level, "Hinweis: Dieser Schritt löscht oder überschreibt etwas auf GitHub oder bei einem Dienst.");
  const missing = await ask(ctx, actions, { transcript: input.transcript_path, call: input.tool_use_id });
  return missing && answer(level, missing);
}
