// Freigabe-Sperre: Was nach außen geht, geht nur mit dem Ja der Person (approval.mjs): auf einen geschützten Zweig (freigabe.zweige) hochladen oder zusammenführen, ein Release oder ein
// Versionsstand, eine Seite live stellen, ein Paket veröffentlichen und eine Datenbank im Netz ändern. Dieselbe Prüfung nutzt für Pushes der Git-Hook pre-push. Den Zweig einer einzelnen
// Karte lädt nur hoch, wer es für das Projekt erlaubt hat (zweigeHochladen). Befehlserkennung nach harness-core/freigabe/sperre.mjs des alten Harness.
// Ein Ziel, das nur ein Ordner auf diesem Rechner ist, geht nicht nach außen. Grenze: Was ein eigenes Skript hinausträgt, sieht sie nur an dessen Namen.
import path from "node:path";
import { readJson, readText } from "../lib/files.mjs";
import { run } from "../lib/exec.mjs";
import { effective, value } from "../lib/settings.mjs";
import { projectOf } from "../lib/root.mjs";
import { branchesOf, permit, refusal, WHAT } from "./approval.mjs";
import { answer, commands, currentBranch, programName, readGh, readPush, withAliases } from "./shell.mjs";

const DYNAMIC = /[$`%*?[\]]/u;
const LOCAL_PATH = /^(?:\.|\/|~|[a-z]:[\\/]|file:)/iu;
const CHANGES_HEAD = new Set(["commit", "merge", "rebase", "pull", "cherry-pick", "revert", "reset", "checkout", "switch", "am"]);
const GH_VALUE_FLAGS = ["-X", "--method", "-f", "-F", "--field", "--raw-field", "-H", "--header", "-q", "--jq", "-t", "--title", "-n", "--notes", "--input", "--target", "-b", "--body", "--body-file", "--subject",
  "--match-head-commit", "-A", "--author-email", "--ref"];
/** Zweige, die super-board oder ein Mensch für eine einzelne Karte anlegt. */
export const CARD_BRANCH = /(?:^|\/)(?:issue|karte)-\d{1,6}(?:-|$)/u;
const PUBLISHING = /(?<!\p{L})(?:deploy|release|publish|veroeffentlich|veröffentlich|ausliefer|installer)/iu;
const TRIAL = /^--?(?:dry-run|n|check|help|h|probe|local)$/u;

export const isOutward = (url) => !/^file:/iu.test(url) && (/^(?:https?|ssh|git):\/\//iu.test(url) || /^(?:[^\s/\\:@]+@)?[^\s/\\:@]{2,}:(?!\\)/u.test(url));
/** Dieselbe Adresse in einer Schreibweise, egal ob https, ssh oder git@. */
export const normalizeRemote = (url) => String(url).trim().toLowerCase().replace(/^[a-z+]+:\/\//u, "").replace(/^[^@/]*@/u, "").replace(/^([^/:]{2,}):/u, "$1/").replace(/\/+$/u, "").replace(/\.git$/u, "");

export function gitOf(env) {
  const lines = async (dir, args) => {
    const result = await run("git", ["-C", dir, ...args], { env, timeoutMs: 10000 });
    return result.code === 0 ? result.stdout.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean) : [];
  };
  const config = async (dir, key) => (await lines(dir, ["config", "--get", key]))[0] ?? null;
  return {
    config,
    alias: (dir, name) => config(dir, `alias.${name}`),
    commit: async (dir, ref) => (await lines(dir, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]))[0] ?? null,
    urls: async (dir, remote) => {
      if (remote && (remote.includes("://") || /^[^/\\]+@[^/\\]+:/u.test(remote) || LOCAL_PATH.test(remote))) return [remote];
      const branch = currentBranch(dir);
      const name = remote ?? (branch && await config(dir, `branch.${branch}.pushRemote`)) ?? await config(dir, "remote.pushDefault") ?? (branch && await config(dir, `branch.${branch}.remote`)) ?? "origin";
      return lines(dir, ["remote", "get-url", "--push", "--all", name || "origin"]);
    },
  };
}

/** Der Stand eines Pushes über alle geschützten Zweige zusammen; null, wenn er nicht feststeht. Vor dem Befehl und im Git-Hook gleich gebildet. */
export const stateOf = (commits) => (commits.length && commits.every(Boolean) ? [...new Set(commits)].join(" ") : null);

/**
 * Was ein Push hinausträgt: { sources, tags, cards }. `sources` sind die lokalen Refs, die auf einem geschützten Zweig landen würden (null: keiner; leer: der Push zählt, aber welcher Stand
 * hochgeht, steht nicht fest), `tags` heißt: er trägt einen Versionsstand, `cards` nennt die Zweige einzelner Karten.
 */
async function carries(push, git, branches) {
  const guarded = (name) => name === null || branches.includes(name.replace(/^(?:refs\/)?heads\//u, ""));
  const branch = currentBranch(push.dir);
  const mode = push.refspecs.length ? null : await git.config(push.dir, "push.default");
  const tags = push.tagsOnly || push.followTags;
  if (push.all || (!push.refspecs.length && mode === "matching" && !push.tagsOnly && !push.deletesAll)) {
    const found = [];
    for (const name of branches) if (await git.commit(push.dir, name)) found.push(name);
    return { sources: found, tags, cards: [] };
  }
  if (!push.refspecs.length) {
    if (push.tagsOnly || push.deletesAll) return { sources: null, tags, cards: [] };
    const target = mode === "upstream" || mode === "tracking" ? (branch && await git.config(push.dir, `branch.${branch}.merge`))?.replace(/^refs\/heads\//u, "") : branch;
    return { sources: !target || guarded(target) ? ["HEAD"] : null, tags, cards: target && CARD_BRANCH.test(target) ? [target] : [] };
  }
  if (push.deletesAll) return { sources: null, tags: false, cards: [] };
  const sources = []; const cards = [];
  let version = tags;
  for (const raw of push.refspecs) {
    const spec = raw.replace(/^\+/u, "");
    if (DYNAMIC.test(spec)) return { sources: [], tags: version, cards };
    const at = spec.indexOf(":");
    const source = at < 0 ? spec : spec.slice(0, at);
    if (!source) continue; // Löschen gehört dem Löschschutz
    let target = at < 0 ? spec : spec.slice(at + 1);
    if (target === "HEAD" || target === "") target = branch;
    if (guarded(target)) sources.push(source);
    else if (/^refs\/tags\/|^v?\d+(?:\.\d+)+/u.test(target) || await git.commit(push.dir, `refs/tags/${target}`)) version = true;
    else if (CARD_BRANCH.test(target)) cards.push(target.replace(/^refs\/heads\//u, ""));
  }
  return { sources: sources.length ? sources : null, tags: version, cards };
}

async function pushActions(command, { git, branches, moving }) {
  const push = readPush(command);
  if (!push || push.dryRun) return [];
  const { sources, tags, cards } = await carries(push, git, branches);
  if (!sources && !tags && !cards.length) return [];
  const urls = await git.urls(push.dir, push.remote && DYNAMIC.test(push.remote) ? null : push.remote);
  if (urls.length && !urls.some(isOutward)) return [];
  const remote = normalizeRemote(urls.find(isOutward) ?? push.remote ?? "?");
  const actions = [];
  if (sources) {
    const commit = moving ? null : stateOf(await Promise.all(sources.map((source) => git.commit(push.dir, source))));
    actions.push({ kind: "push", target: `push ${remote}`, dir: push.dir, commit, after: moving ? await git.commit(push.dir, "HEAD") ?? "leer" : null,
      parents: commit ? (await Promise.all(sources.map((source) => git.commit(push.dir, `${source}^`)))).filter(Boolean) : [], once: true });
  }
  if (tags) actions.push({ kind: "release", target: `release ${remote} tags`, dir: push.dir, once: true });
  if (cards.length) actions.push({ kind: "branch", target: `branch ${remote} ${[...cards].sort().join(" ")}`, dir: push.dir });
  return actions;
}

const isNumber = (text) => /^#?\d+$/u.test(text ?? "");
/** Ein Pull Request aus Nummer oder Adresse; ohne beides der zum ausgecheckten Zweig (nummer null). */
function pullOf(text, repo) {
  const link = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/iu.exec(text ?? "");
  return { repo: link?.[1] ?? repo ?? null, nummer: Number(link?.[2] ?? (isNumber(text) ? text.replace("#", "") : 0)) || null };
}
const mergeAction = (pull, dir) => ({ kind: "merge", target: `merge ${pull.repo ?? normalizeRemote(dir)}#${pull.nummer ?? "?"}`, dir, pull, once: !pull.nummer });

async function ghActions(command, { git, branches }) {
  const call = readGh(command, GH_VALUE_FLAGS);
  if (!call) return [];
  const { cwd } = command;
  const [area, verb, name] = call.verbs;
  const repoOf = async () => normalizeRemote(call.flag("-R", "--repo") ?? (await git.urls(cwd, "origin"))[0] ?? "?");
  if (area === "release" && ["create", "upload", "edit"].includes(verb)) return [{ kind: "release", target: `release ${await repoOf()} ${name ?? ""}`, dir: cwd }];
  if (area === "pr" && verb === "merge" && !call.has("--disable-auto")) return [mergeAction(pullOf(name, call.flag("-R", "--repo")), cwd)];
  // Ein Ablauf auf GitHub, der veröffentlicht: am Namen oder an seiner Datei zu erkennen.
  if (area === "workflow" && verb === "run" && PUBLISHING.test(`${name ?? ""}\n${name && /\.ya?ml$/iu.test(name) ? readText(path.join(cwd, ".github", "workflows", path.basename(name))) ?? "" : ""}`)) {
    return [{ kind: "release", target: `release ${await repoOf()} ${name}`, dir: cwd, once: true }];
  }
  // Ein neues Repo mit --push lädt den ausgecheckten Zweig hoch.
  if (area === "repo" && verb === "create" && call.has("--push")) {
    const branch = currentBranch(cwd);
    return branch && !branches.includes(branch) ? [] : [{ kind: "push", target: `push repo ${name ?? cwd}`, dir: cwd, once: true }];
  }
  if (area !== "api" || !verb) return [];
  const text = call.rest.join(" ");
  if (verb === "graphql") {
    if (/\b(?:mergePullRequest|enablePullRequestAutoMerge)\b/u.test(text)) return [mergeAction({ repo: null, nummer: null }, cwd)];
    return /\b(?:createCommitOnBranch|updateRefs?|mergeBranch)\b/u.test(text) ? [{ kind: "push", target: "push graphql", dir: cwd, once: true }] : [];
  }
  const sends = call.rest.some((word) => /^(?:-f|-F|--field|--raw-field|--input)/u.test(word));
  const method = (call.flag("-X", "--method") || (sends ? "POST" : "GET")).toUpperCase();
  if (method === "GET" || method === "DELETE") return [];
  const pull = /^\/?repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/merge$/u.exec(verb);
  if (pull) return [mergeAction({ repo: pull[1], nummer: Number(pull[2]) }, cwd)];
  const found = /^\/?repos\/([^/]+\/[^/]+)\/(releases|git\/refs\/heads\/(.+)$|contents\/|merges$)/u.exec(verb);
  if (!found) return [];
  if (found[2] === "releases") return [{ kind: "release", target: `release ${found[1]} ${verb}`, dir: cwd }];
  const branch = found[3] ?? call.rest.map((word) => /^(?:branch|base)=(.+)$/u.exec(word)?.[1]).find(Boolean);
  // Ohne Angabe trifft der Aufruf den Standardzweig.
  return branch && !branches.includes(branch) ? [] : [{ kind: "push", target: `push ${found[1]} ${verb}`, dir: cwd, once: true }];
}

const pair = (words, name, wanted) => words.some((word, i) => word === `--${name}=${wanted}` || (word === `--${name}` && words[i + 1] === wanted));
const VERCEL_LOCAL = /^(?:build|pull|env|link|dev|logs|inspect|ls|list|whoami|login|logout|project|projects)$/u;
// Programme, die etwas ins Netz stellen: (Wörter, Wörter ohne Schalter) → ob dieser Aufruf es tut.
const PUBLISHERS = {
  vercel: (words, verbs) => (!verbs.some((verb) => VERCEL_LOCAL.test(verb)) && (words.includes("--prod") || words.includes("--production") || pair(words, "target", "production")))
    || verbs.some((verb) => /^(?:promote|rollback|redeploy|rolling-release)$/u.test(verb)) || (verbs.includes("alias") && verbs.includes("set")),
  netlify: (words, verbs) => verbs[0] === "deploy" && (words.includes("--prod") || words.includes("-p")),
  "gh-pages": () => true,
  docker: (words, verbs) => verbs[0] === "push",
  twine: (words, verbs) => verbs[0] === "upload",
  ...Object.fromEntries(["npm", "pnpm", "yarn", "bun", "cargo"].map((name) => [name, (words, verbs) => /^(?:npm )?(?:un)?publish\b/u.test(verbs.join(" "))])),
  ...Object.fromEntries(["firebase", "wrangler", "fly", "flyctl", "serverless", "sls"].map((name) => [name, (words, verbs) => /^(?:pages )?(?:deploy|publish)\b/u.test(verbs.join(" "))])),
};
const SCRIPT_RUNNERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const INTERPRETERS = new Set(["bash", "sh", "zsh", "node", "python", "python3", "py", "pwsh", "powershell", "deno", "tsx", "ruby"]);

function supabaseKind(words, verbs) {
  const line = verbs.join(" ");
  if (/\bfunctions (?:deploy|delete)\b/u.test(line)) return "live";
  if (/\b(?:db push|secrets (?:set|unset)|config push|branches (?:merge|delete|update))\b/u.test(line)) return "database";
  return words.some((word) => /^--(?:linked|db-url|project-ref)\b/u.test(word)) && /\b(?:db reset|migration (?:up|down|repair)|seed)\b/u.test(line) ? "database" : null;
}

/** Wie das verbundene Projekt bei Vercel oder Supabase heißt, soweit der Ordner es sagt. */
function linkedTo(dir) {
  let vercel = null;
  try { vercel = readJson(path.join(dir, ".vercel", "project.json")); } catch { /* dann eben ohne Namen */ }
  return [vercel?.projectName, vercel?.projectId, readText(path.join(dir, "supabase", ".temp", "project-ref"))?.trim()].filter(Boolean);
}
const isTest = (settings, names) => (settings ? value(settings, "freigabe.testziele") ?? [] : []).some((own) => names.some((name) => String(name).toLowerCase() === String(own).toLowerCase()));

/** Seiten, Pakete, Funktionen und Datenbanken über ein Programm; auch über ein Skript aus package.json. */
async function serviceActions(command, tools, depth) {
  const { program, words, cwd } = command;
  const { settings } = tools;
  if (words.some((word) => TRIAL.test(word))) return [];
  const verbs = words.slice(1).filter((word) => !word.startsWith("-"));
  const names = () => [...words.flatMap((word) => word.split("=")), ...linkedTo(cwd)];
  if (program === "super-board-merge-gate.sh" || (INTERPRETERS.has(program) && programName(verbs[0]) === "super-board-merge-gate.sh")) return gateActions(command);
  const kind = program === "supabase" ? supabaseKind(words, verbs) : PUBLISHERS[program]?.(words, verbs) ? "live" : null;
  if (kind) return isTest(settings, names()) ? [] : [{ kind, target: `${kind} ${program} ${linkedTo(cwd)[0] ?? cwd}`, dir: cwd, once: true }];
  if (SCRIPT_RUNNERS.has(program) && /^run(?:-script)?$/u.test(verbs[0] ?? "") && verbs[1]) {
    let scripts = null;
    try { scripts = readJson(path.join(cwd, "package.json"))?.scripts; } catch { /* unlesbar: dann zählt der Name */ }
    const lines = ["pre", "", "post"].map((when) => scripts?.[`${when}${verbs[1]}`]).filter(Boolean);
    if (lines.length && depth < 3) return (await Promise.all(lines.map((line) => actionsIn(line, cwd, tools, depth + 1)))).flat();
    return !lines.length && PUBLISHING.test(verbs[1]) ? [{ kind: "live", target: `live ${verbs[1]} ${cwd}`, dir: cwd, once: true }] : [];
  }
  const script = INTERPRETERS.has(program) ? verbs[0] : /\.(?:sh|ps1|cmd|bat)$/iu.test(words[0] ?? "") ? words[0] : null;
  return script && /\.\w{1,4}$/u.test(script) && /^(?:deploy|release|publish|veroeffentlich|ausliefer)/iu.test(path.basename(script)) && !isTest(settings, names())
    ? [{ kind: "live", target: `live ${path.basename(script)} ${cwd}`, dir: cwd, once: true }] : [];
}

/** Das Prüfgate von super-board führt selbst zusammen, wenn die Einstellung des Boards das ohne Menschen erlaubt; sonst wartet es auf ihn. */
function gateActions({ words, cwd }) {
  const after = (name) => { const at = words.indexOf(name); return at > 0 ? words[at + 1] : null; };
  let config = null;
  try { config = readJson(path.resolve(cwd, after("--config") ?? "")); } catch { /* ohne Einstellung bricht das Gate selbst ab */ }
  return !config || (config.merge_policy?.default ?? "human") === "human" ? [] : [mergeAction(pullOf(after("--pr"), after("--repo")), cwd)];
}

async function actionsIn(line, cwd, tools, depth) {
  const list = await withAliases(commands(line, cwd), tools.git.alias);
  // Ändert dieselbe Zeile erst den Stand, steht der Commit, der hochgeht, noch nicht fest.
  const own = { ...tools, moving: list.some((command) => command.program === "git" && command.words.some((word) => CHANGES_HEAD.has(word))) };
  const actions = [];
  for (const command of list) actions.push(...await pushActions(command, own), ...await ghActions(command, own), ...await serviceActions(command, own, depth));
  return actions;
}

/** Was eine Befehlszeile hinausträgt: [{ kind, target, dir, commit, after, parents, once, pull }]; `kind` steht in approval.mjs. */
export const releaseActions = (line, cwd, env = process.env, settings = null) => actionsIn(line, cwd, { git: gitOf(env), branches: branchesOf(settings), settings }, 0);

const WRITES = /\b(?:insert|update|delete|drop|alter|create|truncate|grant|revoke|merge|call|do|copy|refresh|reindex|vacuum|comment|set)\b/iu;
/** Ob SQL mehr tut als lesen; Text in Anführungszeichen und Kommentare zählen nicht. */
export const writesSql = (sql) => WRITES.test(String(sql ?? "").replace(/--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$|'(?:[^']|'')*'|"(?:[^"]|"")*"/gu, " "));

const always = (kind) => () => kind;
// Verbindungen zu Diensten: Name des Werkzeugs, dann was es tut. Der Anfang des Namens ist je Anmeldung verschieden, darum zählt sein Ende.
const SERVICE_TOOLS = [
  [/__create_deployment$/u, (input) => (/"target"\s*:\s*"production"/iu.test(JSON.stringify(input)) ? "live" : null)],
  [/__(?:request_promote|request_rollback|assign_alias|start_rolling_release|approve_rolling_release_stage|complete_rolling_release|deploy_edge_function)$/u, always("live")],
  [/__(?:apply_migration|reset_branch|merge_branch)$/u, always("database")],
  [/__execute_sql$/u, (input) => (writesSql(input.query ?? input.sql) ? "database" : null)],
  [/__create_release$/u, always("release")],
  [/__(?:push_files|create_or_update_file)$/u, (input, branches) => (!input.branch || branches.includes(input.branch) ? "push" : null)],
];

function toolActions(name, input, ctx) {
  const dir = ctx.cwd;
  if (/^mcp__ccd_pr__set_auto_merge$/u.test(name)) return input.enabled ? [mergeAction(pullOf(input.url), dir)] : [];
  if (/__merge_pull_request$/u.test(name)) return [mergeAction({ repo: input.owner && input.repo ? `${input.owner}/${input.repo}` : null, nummer: Number(input.pull_number ?? input.pullNumber) || null }, dir)];
  const kind = SERVICE_TOOLS.find(([pattern]) => pattern.test(name))?.[1](input, branchesOf(ctx.settings));
  const named = [input.project_id, input.projectId, input.idOrName, input.name, input.project].filter((entry) => typeof entry === "string");
  return kind && !isTest(ctx.settings, named) ? [{ kind, target: `${kind} ${named[0] ?? name}`, dir, once: true }] : [];
}

const pulls = new WeakMap();
/** Karten und Ziel eines Pull Requests, je Aufruf des Hooks einmal gelesen; null, wenn GitHub nicht antwortet. */
export function readPullOf(ctx, { pull, dir }) {
  const known = pulls.get(ctx.settings) ?? pulls.set(ctx.settings, new Map()).get(ctx.settings);
  const key = `${pull.repo ?? dir}#${pull.nummer}`;
  if (!known.has(key)) known.set(key, import("../cards/github.mjs").then((github) => github.readPull(ctx, pull.repo, pull.nummer, { cwd: dir, projekt: projectOf(ctx.harness, dir) })).catch(() => null));
  return known.get(key);
}

/** Was ein Werkzeugaufruf hinausträgt, egal ob er eine Befehlszeile ist oder eine Verbindung zu einem Dienst. `zweige`: auch Zweige einzelner Karten, wo das Projekt sie nicht erlaubt. */
export async function deliveries(input, ctx, { zweige = false } = {}) {
  const line = input.tool_input?.command;
  const all = typeof line === "string" ? await releaseActions(line, ctx.cwd, ctx.env, ctx.settings) : String(input.tool_name ?? "").startsWith("mcp__") ? toolActions(input.tool_name, input.tool_input ?? {}, ctx) : [];
  const kept = [];
  for (const action of all) {
    if (action.kind === "branch" && (!zweige || effective(ctx.settings, { projekt: projectOf(ctx.harness, action.dir), sitzung: ctx.session }, "zweigeHochladen").wert === true)) continue;
    // In einen Zweig, der nicht geschützt ist, führt jeder zusammen. Sagt GitHub das Ziel nicht, gilt es als geschützt.
    const target = action.pull ? (await readPullOf(ctx, action))?.ziel : null;
    if (target && !branchesOf(ctx.settings).includes(target)) continue;
    kept.push(action);
  }
  return kept;
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.freigabe;
  if (level === "aus") return null;
  const actions = await deliveries(input, ctx, { zweige: true });
  if (!actions.length) return null;
  if (level === "hinweis") return answer(level, `${WHAT[actions[0].kind](branchesOf(ctx.settings)).replace("Angehalten", "Hinweis")}.`);
  const result = await permit(ctx, actions, { transcript: input.transcript_path });
  return result.ok ? null : answer(level, refusal(result, ctx.settings));
}
