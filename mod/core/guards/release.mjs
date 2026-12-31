// Freigabe-Sperre: Was nach außen geht, geht nur mit dem Ja der Person (approval.mjs): auf einen geschützten Zweig (freigabe.zweige) hochladen oder zusammenführen, ein Release oder ein
// Versionsstand, eine Seite live stellen, ein Paket veröffentlichen, eine Datenbank im Netz ändern und etwas kaufen. Dieselbe Prüfung nutzt für Pushes der Git-Hook pre-push. Der Zweig einer einzelnen
// Karte geht ohne Rückfrage hoch, solange „zweigeHochladen“ an ist (mitgeliefert); aus braucht es das Ja. Befehlserkennung nach harness-core/freigabe/sperre.mjs des alten Harness.
// Hauptzweig, live stellen, Datenbank im Netz und Kaufen haben je einen Schalter auf allen drei Ebenen (SWITCH unten): an heißt ohne Rückfrage, aus heißt nur mit dem Ja.
// Ein Ziel, das nur ein Ordner auf diesem Rechner ist, geht nicht nach außen. Grenze: Was ein eigenes Skript hinausträgt, sieht sie nur an dessen Namen.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, readJson, readText } from "../lib/files.mjs";
import { run } from "../lib/exec.mjs";
import { effective, value } from "../lib/settings.mjs";
import { projectOf } from "../lib/root.mjs";
import { pageId } from "../roadmap/address.mjs";
import { ask, branchesOf } from "./approval.mjs";
import { simpleForms } from "./mentions.mjs";
import { answer, branchOf, commands, currentBranch, followBranches, gitCall, nativePath, programName, readApi, readGh, readPush, withAliases } from "./shell.mjs";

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
 * Was ein Push hinausträgt: { sources, targets, versions, cards }. `sources` sind die lokalen Refs, die auf einem geschützten Zweig landen würden (null: keiner; leer: der Push zählt, aber welcher
 * Stand hochgeht, steht nicht fest), `targets` an derselben Stelle der Zweig, auf dem jeder landet, `versions` die Versionsstände (null: einer, den der Befehl nicht nennt), `cards` nennt die Zweige
 * einzelner Karten.
 */
async function carries(push, branch, git, branches) {
  const guarded = (name) => name === null || branches.includes(name.replace(/^(?:refs\/)?heads\//u, ""));
  const mode = push.refspecs.length ? null : await git.config(push.dir, "push.default");
  const versions = push.tagsOnly || push.followTags ? [null] : [];
  if (push.all || (!push.refspecs.length && mode === "matching" && !push.tagsOnly && !push.deletesAll)) {
    const found = [];
    for (const name of branches) if (await git.commit(push.dir, name)) found.push(name);
    return { sources: found, targets: found, versions, cards: [] };
  }
  if (!push.refspecs.length) {
    if (push.tagsOnly || push.deletesAll) return { sources: null, versions, cards: [] };
    const target = mode === "upstream" || mode === "tracking" ? (branch && await git.config(push.dir, `branch.${branch}.merge`))?.replace(/^refs\/heads\//u, "") : branch;
    return { sources: !target || guarded(target) ? ["HEAD"] : null, targets: [target], versions, cards: target && CARD_BRANCH.test(target) ? [target] : [] };
  }
  if (push.deletesAll) return { sources: null, versions: [], cards: [] };
  const sources = []; const targets = []; const cards = [];
  for (const raw of push.refspecs) {
    const spec = raw.replace(/^\+/u, "");
    const at = spec.indexOf(":");
    // Ein leerer Zweigname kommt von einer Variablen, die erst ein Befehl füllt, meist mit dem Zweig dieses Ordners (shell.mjs, filled).
    const source = at < 0 ? spec || "HEAD" : spec.slice(0, at);
    if (!source) continue; // Löschen gehört dem Löschschutz
    let target = at < 0 ? spec : spec.slice(at + 1);
    if (DYNAMIC.test(target)) return { sources: [], versions, cards };
    if (target === "HEAD" || target === "") target = branch;
    if (guarded(target)) { sources.push(source); targets.push(target); }
    else if (/^refs\/tags\/|^v?\d+(?:\.\d+)+/u.test(target) || await git.commit(push.dir, `refs/tags/${target}`)) versions.push(target.replace(/^refs\/tags\//u, ""));
    else if (CARD_BRANCH.test(target)) cards.push(target.replace(/^refs\/heads\//u, ""));
  }
  return { sources: sources.length ? sources : null, targets, versions, cards };
}

/** Ein Versionsstand oder Release: Dieselbe Version desselben Repos ist auf jedem Weg dieselbe Handlung; nur ohne sie zählt der Befehl selbst (`content`). */
export const releaseAction = (repo, version, dir, { commit = null, content = "" } = {}) => ({ kind: "release", target: `release ${repo.replace(/^github\.com\//u, "").toLowerCase()} ${version ?? "?"}`, version, dir, commit, ...(version ? {} : { content }) });

async function pushActions(command, { git, branches, moving }) {
  const push = readPush(command);
  if (!push || push.dryRun) return [];
  const { sources, targets, versions, cards } = await carries(push, branchOf(command), git, branches);
  if (!sources && !versions.length && !cards.length) return [];
  const urls = await git.urls(push.dir, push.remote && DYNAMIC.test(push.remote) ? null : push.remote);
  if (urls.length && !urls.some(isOutward)) return [];
  const remote = normalizeRemote(urls.find(isOutward) ?? push.remote ?? "?");
  const actions = [];
  if (sources) {
    const commit = moving ? null : stateOf(await Promise.all(sources.map((source) => git.commit(push.dir, source))));
    actions.push({ kind: "push", target: `push ${remote}`, dir: push.dir, commit, after: moving ? await git.commit(push.dir, "HEAD") ?? "leer" : null,
      parents: commit ? (await Promise.all(sources.map((source) => git.commit(push.dir, `${source}^`)))).filter(Boolean) : [], content: command.words.join(" "),
      wege: sources.map((source, i) => ({ von: source, nach: targets?.[i]?.replace(/^(?:refs\/)?heads\//u, "") ?? null })), fern: push.remote && !/[:/\\]/u.test(push.remote) ? push.remote : push.remote ? null : "origin" });
  }
  for (const version of versions) actions.push(releaseAction(remote, version, push.dir, { commit: version && !moving ? await git.commit(push.dir, `refs/tags/${version}`) : null, content: command.words.join(" ") }));
  if (cards.length) actions.push({ kind: "branch", target: `branch ${remote} ${[...cards].sort().join(" ")}`, dir: push.dir });
  return actions;
}

const isNumber = (text) => /^#?\d+$/u.test(text ?? "");
/** Ein Pull Request aus Nummer oder Adresse; ohne beides der zum ausgecheckten Zweig (nummer null). */
function pullOf(text, repo) {
  const link = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/iu.exec(text ?? "");
  return { repo: link?.[1] ?? repo ?? null, nummer: Number(link?.[2] ?? (isNumber(text) ? text.replace("#", "") : 0)) || null };
}
const mergeAction = (pull, dir, content = "") => ({ kind: "merge", target: `merge ${pull.repo ?? normalizeRemote(dir)}#${pull.nummer ?? "?"}`, dir, pull, content: pull.nummer ? null : content });

async function ghActions(command, { git, branches }) {
  const api = readApi(command);
  if (api) return apiActions(api, command.cwd, branches);
  const call = readGh(command, GH_VALUE_FLAGS);
  if (!call) return [];
  const { cwd, words } = command;
  const content = words.join(" ");
  const [area, verb, name] = call.verbs;
  const repoOf = async () => normalizeRemote(call.flag("-R", "--repo") ?? (await git.urls(cwd, "origin"))[0] ?? "?");
  if (area === "release" && ["create", "upload", "edit"].includes(verb)) return [releaseAction(await repoOf(), name ?? null, cwd, { content })];
  if (area === "pr" && verb === "merge" && !call.has("--disable-auto")) return [mergeAction(pullOf(name, call.flag("-R", "--repo")), cwd, content)];
  // Ein Ablauf auf GitHub, der veröffentlicht: am Namen oder an seiner Datei zu erkennen.
  if (area === "workflow" && verb === "run" && PUBLISHING.test(`${name ?? ""}\n${name && /\.ya?ml$/iu.test(name) ? readText(path.join(cwd, ".github", "workflows", path.basename(name))) ?? "" : ""}`)) {
    // Welche Version er baut, weiß der Ablauf; nur wenn der Aufruf sie nennt, lässt sie sich vergleichen.
    return [{ kind: "release", target: `release ${await repoOf()} ${name}`, version: /(?<![\w.])v?\d+(?:\.\d+)+/u.exec(content)?.[0], dir: cwd, content }];
  }
  // Ein neues Repo mit --push lädt den ausgecheckten Zweig hoch.
  if (area === "repo" && verb === "create" && call.has("--push")) {
    const branch = currentBranch(cwd);
    return branch && !branches.includes(branch) ? [] : [{ kind: "push", target: `push repo ${name ?? cwd}`, dir: cwd, content }];
  }
  return [];
}

/** Was ein Aufruf der Schnittstelle von GitHub hinausträgt, egal ob über gh oder curl. */
function apiActions({ method, path: address, text }, dir, branches) {
  if (address === "graphql") {
    if (/\b(?:mergePullRequest|enablePullRequestAutoMerge)\b/u.test(text)) return [mergeAction({ repo: null, nummer: null }, dir, text)];
    return /\b(?:createCommitOnBranch|updateRefs?|mergeBranch)\b/u.test(text) ? [{ kind: "push", target: "push graphql", dir, content: text }] : [];
  }
  if (method === "GET" || method === "DELETE") return [];
  const pull = /^repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/merge$/u.exec(address);
  if (pull) return [mergeAction({ repo: pull[1], nummer: Number(pull[2]) }, dir)];
  const found = /^repos\/([^/]+\/[^/]+)\/(releases|git\/refs\/heads\/(.+)$|contents\/|merges$)/u.exec(address);
  if (!found) return [];
  if (found[2] === "releases") return [releaseAction(found[1], /"?tag_name"?\s*[=:]\s*"?([^\s"',}]+)/u.exec(text)?.[1] ?? null, dir, { content: text })];
  const branch = found[3] ?? /(?:^|\s)(?:branch|base)=(\S+)|"(?:branch|base)"\s*:\s*"([^"]+)"/u.exec(text)?.slice(1).find(Boolean);
  // Ohne Angabe trifft der Aufruf den Standardzweig.
  return branch && !branches.includes(branch) ? [] : [{ kind: "push", target: `push ${found[1]} ${address}`, dir, content: text }];
}

// ---------- Auf diesem Rechner ----------

// Den eigenen Stand von GitHub nachzuziehen liefert nichts aus.
const FROM_REMOTE = /^(?:(?:origin|upstream)\/.+|FETCH_HEAD|@\{u(?:pstream)?\})$/u;
const MERGE_VALUES = new Set(["-m", "--message", "-F", "--file", "-s", "--strategy", "-X", "--strategy-option"]);
/** Bringt ein Git-Aufruf andere Arbeit auf einen geschützten Zweig dieses Rechners? Das geht nicht nach außen und braucht kein Ja, aber es liefert die Karte aus (way.mjs). */
function localActions(command, { branches }) {
  if (command.program !== "git") return [];
  const { dir, at } = gitCall(command);
  const [verb, ...rest] = command.words.slice(at);
  const plain = rest.filter((word, i) => !word.startsWith("-") && !MERGE_VALUES.has(rest[i - 1]));
  const on = branchOf(command);
  // Wechselt die Zeile auf einen Zweig, der nicht dasteht, gilt er als geschützt.
  const here = on === null ? "branch" in command : branches.includes(on);
  const guarded = (ref) => branches.includes(String(ref).replace(/^refs\/heads\//u, ""));
  const others = (refs) => refs.some((ref) => !FROM_REMOTE.test(ref));
  // Setzt einen Zweig um; ohne Angabe auf den Stand, der gerade ausgecheckt ist.
  const sets = (verb === "branch" && rest.some((word) => word === "-f" || word === "--force")) || verb === "update-ref" || rest.some((word) => (verb === "checkout" && word === "-B") || (verb === "switch" && /^(?:-C|--force-create)$/u.test(word)));
  const found = (verb === "merge" && here && others(plain))
    || (verb === "pull" && plain[0] === "." && here && others(plain.slice(1)))
    || (sets && guarded(plain[0]) && others(plain.length > 1 ? plain.slice(1) : ["HEAD"]));
  return found ? [{ kind: "local", target: `local ${dir}`, dir, ...(verb === "merge" ? { holt: plain, auf: on } : {}) }] : [];
}

// ---------- Dienste ----------

/** Die Befehlswörter ab jeder Stelle, an der der Befehl beginnen kann: Davor stehen nur Werte von Schaltern („npm --prefix x publish“). */
function verbLines(words) {
  const lines = [];
  for (let i = 1; i < words.length; i += 1) {
    if (words[i].startsWith("-")) continue;
    lines.push(words.slice(i).filter((word) => !word.startsWith("-")));
    if (!words[i - 1].startsWith("-") || words[i - 1].includes("=")) break;
  }
  return lines.length ? lines : [[]];
}
const pair = (words, name, wanted) => words.some((word, i) => word === `--${name}=${wanted}` || (word === `--${name}` && words[i + 1] === wanted));
const on = (words, name) => words.some((word) => word === `--${name}` || (word.startsWith(`--${name}=`) && !/=(?:false|0|no)$/iu.test(word)));
const VERCEL_LOCAL = /^(?:build|pull|env|link|dev|logs|inspect|ls|list|whoami|login|logout|project|projects)$/u;
// Programme, die etwas ins Netz stellen: (Wörter, Wörter ohne Schalter) → ob dieser Aufruf es tut.
const PUBLISHERS = {
  vercel: (words, verbs) => (!verbs.some((verb) => VERCEL_LOCAL.test(verb)) && (on(words, "prod") || on(words, "production") || pair(words, "target", "production")))
    || verbs.some((verb) => /^(?:promote|rollback|redeploy|rolling-release)$/u.test(verb))
    // Adressen, Domain-Einträge und Variablen der Live-Seite wirken sofort. Ohne Angabe gilt eine Variable auch für sie.
    || /^(?:alias (?!ls\b|list\b)\S|domains (?:add|rm|remove|move|transfer-in)\b|dns (?:add|rm|remove|import)\b|env (?:add|rm|remove|update) \S+(?: production\b|$))/u.test(verbs.join(" ")),
  netlify: (words, verbs) => verbs[0] === "deploy" && (on(words, "prod") || words.includes("-p")),
  "gh-pages": () => true,
  docker: (words, verbs) => verbs[0] === "push",
  twine: (words, verbs) => verbs[0] === "upload",
  ...Object.fromEntries(["npm", "pnpm", "yarn", "bun", "cargo"].map((name) => [name, (words, verbs) => /^(?:workspaces? \S+ )?(?:npm )?(?:un)?publish\b/u.test(verbs.join(" "))])),
  ...Object.fromEntries(["firebase", "wrangler", "fly", "flyctl", "serverless", "sls"].map((name) => [name, (words, verbs) => /^(?:pages )?(?:deploy|publish)\b/u.test(verbs.join(" "))])),
};
const SCRIPT_RUNNERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const INTERPRETERS = new Set(["bash", "sh", "zsh", "node", "python", "python3", "py", "pwsh", "powershell", "deno", "tsx", "ruby"]);

// „--remote“ ist seit Fassung 3 der Supabase-CLI der Name für „--linked“, „--db-url“ und „--project-ref“.
const linked = (words) => words.some((word) => /^--(?:linked|remote|db-url|project-ref)\b/u.test(word));
function supabaseKind(words, verbs) {
  const line = verbs.join(" ");
  if (/\bfunctions (?:deploy|delete)\b/u.test(line)) return "live";
  // Eine Abfrage, die nur liest, ändert nichts; steht ihr Text nicht da, gilt sie als Änderung.
  if (/\bdb (?:query|execute)\b/u.test(line)) return linked(words) && (!/\bselect\b/iu.test(line) || writesSql(line) || words.some((word) => /^(?:-f|--file)\b/u.test(word))) ? "database" : null;
  if (/\b(?:db push|secrets (?:set|unset)|config push|branches (?:merge|delete|update))\b/u.test(line)) return "database";
  return linked(words) && /\b(?:db reset|migration (?:up|down|repair)|seed)\b/u.test(line) ? "database" : null;
}

/** Wie das verbundene Projekt bei Vercel oder Supabase heißt, soweit der Ordner es sagt. */
function linkedTo(dir) {
  let vercel = null;
  try { vercel = readJson(path.join(dir, ".vercel", "project.json")); } catch { /* dann eben ohne Namen */ }
  return [vercel?.projectName, vercel?.projectId, readText(path.join(dir, "supabase", ".temp", "project-ref"))?.trim()].filter(Boolean);
}
const isTest = (settings, names) => (settings ? value(settings, "freigabe.testziele") ?? [] : []).some((own) => names.some((name) => String(name).toLowerCase() === String(own).toLowerCase()));

/** Die Migrationen, die `supabase db push` hinausträgt, mit ihrem Text: Ändert sich eine, ist es ein anderer Inhalt. */
function migrationsIn(dir) {
  const folder = path.join(dir, "supabase", "migrations");
  return isDirectory(folder) ? fs.readdirSync(folder).sort().map((name) => `${name}\n${/\.sql$/iu.test(name) ? readText(path.join(folder, name)) : ""}`).join("\n") : "";
}

/** Ein Kauf: Geld auszugeben verlangt immer ein Ja, das die Sache nennt (`thing` wie in github-delete.mjs); auch ein Testziel ist nicht frei. */
const purchase = (target, dir, content, { domain, amount } = {}) => ({ kind: "buy", target: `buy ${target}`, dir, content, ...(domain ? { thing: { words: "domains?", names: [domain], pronoun: "sie|die", question: `Soll ich die Domain ${domain} kaufen?` } }
  : amount ? { thing: { words: "(?:credits?|guthaben)", amount: Number(amount), question: `Soll ich für ${amount} Dollar Guthaben kaufen?` } } : {}) });

const THIS_MACHINE = /^(?:localhost|127(?:\.\d+){3}|\[?::1\]?|0\.0\.0\.0|host\.docker\.internal|\/.*)?$/iu;
const PG_VARIABLE = /(?<!\w)PG(?:HOST(?:ADDR)?|(SERVICE))\s*=\s*["']?([^\s"';&|)]+)/iu;
/** Der Rechner, auf dem die Datenbank eines psql-Aufrufs steht; leer heißt dieser hier. Eine Adresse aus einer Variablen oder einem Dienst (service=) steht nicht da und gilt als draußen. */
function databaseHost({ words, before }, line) {
  for (const [i, word] of [...words, ...before].entries()) {
    if (/^(?:-h|--host)$/u.test(words[i - 1] ?? "")) return word;
    if (/^-h./u.test(word)) return word.slice(2);
    const service = /(?:^|\s|PG)service=(\S+)/iu.exec(word)?.[1];
    if (service) return `service:${service}`;
    const address = /^(?:--dbname=|-d)?postgres(?:ql)?:\/\/(?:[^/]*@)?(\[[^\]]*\]|[^/:?,]*)/iu.exec(word);
    const host = address ? address[1] || (/[?&]host=([^&]*)/iu.exec(word)?.[1] ?? "") : /(?:^|\s|--|PG)host(?:addr)?=(\S*)/iu.exec(word)?.[1];
    if (host !== undefined) return host;
    if (/^(?:--dbname=)?\$/u.test(word) && !/^-(?!d$|-dbname$)/u.test(words[i - 1] ?? "")) return word;
  }
  const [, service, set] = PG_VARIABLE.exec(line) ?? []; // „export PGHOST=…; psql“
  return set ? `${service ? "service:" : ""}${set}` : "";
}
/** psql ändert eine Datenbank im Netz. Lesen ist frei; kommt das SQL von anderswo (Pipe, Datei) und ist nicht zu sehen, gilt es als Änderung. */
function psqlActions(command, { settings, line }) {
  const { program, words, cwd } = command;
  const host = databaseHost(command, line);
  if (THIS_MACHINE.test(host) || (command.docker && /^[\w-]+$/u.test(host)) || words.some((word) => /^(?:-l|--list|-V|--version|--help|-\?)$/u.test(word))) return [];
  const act = (content) => (isTest(settings, words.flatMap((word) => word.split(/[\s=@:/.?&]+/u))) ? [] : [{ kind: "database", target: `database psql ${host}`, dir: cwd, raw: true, content }]);
  if (program !== "psql") return act(words.join(" ")); // pg_restore, dropdb und createdb ändern immer
  const values = (short, long) => words.flatMap((word, i) => (new RegExp(`^(?:-[A-Za-z0-9]*${short}|${long})$`, "u").test(word) ? [words[i + 1] ?? ""] : word.startsWith(`${long}=`) ? [word.slice(long.length + 1)] : []));
  const read = (names) => names.map((name) => readText(path.resolve(cwd, nativePath(name))));
  const files = read([...values("f", "--file"), ...values("(?!)", "<"), ...words.filter((word) => /^<[^<]/u.test(word)).map((word) => word.slice(1))]);
  const given = [...values("c", "--command"), ...files];
  const piped = given.length ? [] : [line, ...read(line.match(/[^\s'"|<>;&]+\.sql\b/giu) ?? [])];
  const changes = given.some((sql) => sql === null || writesSql(sql) || /^\s*(?:\$|;?\(|`)/u.test(sql) || /\\(?:ir?|gexec|!)(?!\w)/u.test(sql)) || (!given.length && (piped.includes(null) || WRITES.test(piped.join("\n")) || !/\bselect\b/iu.test(piped.join("\n"))));
  return changes ? act([...words, ...files, ...piped].join(" ")) : [];
}

const DATABASE_TOOLS = new Set(["psql", "pg_restore", "dropdb", "createdb"]);
/** Der Aufruf, um den es geht: „vc“, „pnpm vercel“ und „node …/vercel/dist/index.js“ sind vercel, „docker exec db psql“ ist psql. */
function meant(command) {
  const { program, words, before } = command;
  const from = (at, extra) => ({ ...command, words: words.slice(at), before: [...before, ...words.slice(0, at)], ...extra });
  if (program === "vc") return { ...command, program: "vercel" };
  if (program === "docker" || program === "podman") {
    const at = words.findIndex((word, i) => i > 1 && DATABASE_TOOLS.has(programName(word)));
    return at > 0 ? from(at, { program: programName(words[at]), docker: true }) : command;
  }
  const at = words.findIndex((word, i) => i > 0 && !word.startsWith("-"));
  const starts = SCRIPT_RUNNERS.has(program) ? /^(?:vercel|vc)$/u : program === "node" ? /[\\/]vercel[\\/]dist[\\/]\w+\.js$/u : /(?!)/u;
  return starts.test(words[at] ?? "") ? from(at, { program: "vercel" }) : command;
}
/** Ob ein Skript nach seinem Namen veröffentlicht; „release-notes.mjs“ und „publish-check.mjs“ schreiben oder prüfen nur. */
const publishes = (name) => PUBLISHING.test(name) && !/(?<!\p{L})(?:notes|notizen|check|prüfung|tests?|vorschau|preview)(?!\p{L})/iu.test(name);

/** Seiten, Pakete, Funktionen und Datenbanken über ein Programm; auch über ein Skript aus package.json. */
async function serviceActions(given, tools, depth) {
  const command = meant(given);
  const { program, words, cwd } = command;
  const { settings } = tools;
  if (DATABASE_TOOLS.has(program)) return psqlActions(command, tools); // vor den Schaltern zum Ausprobieren: „-h“ ist hier der Rechner
  if (words.some((word) => TRIAL.test(word))) return [];
  const lines = verbLines(words);
  const verbs = lines.at(-1);
  const content = lines[0].join(" ");
  const names = () => [...words.flatMap((word) => word.split("=")), ...linkedTo(cwd)];
  if (program === "super-board-merge-gate.sh" || (INTERPRETERS.has(program) && lines.some(([script]) => programName(script) === "super-board-merge-gate.sh"))) return gateActions(command);
  const bought = program === "vercel" ? lines.find((line) => /^(?:domains )?buy\b/u.test(line.join(" "))) : null;
  if (bought) return [purchase(bought.join(" "), cwd, content, bought[0] === "domains" ? { domain: bought[2] } : { amount: bought.find((word) => /^\d+(?:\.\d+)?$/u.test(word)) })];
  const kind = program === "supabase" ? supabaseKind(words, verbs) : lines.some((line) => PUBLISHERS[program]?.(words, line)) ? "live" : null;
  // Bei einer Datenbank gehören die Schalter und die Migrationen, die hinausgehen, zum Inhalt.
  if (kind) return isTest(settings, names()) ? [] : [{ kind, target: `${kind} ${program} ${linkedTo(cwd)[0] ?? cwd}`, dir: cwd, content: kind === "database" ? [...words, migrationsIn(cwd)].join(" ") : content }];
  const run = SCRIPT_RUNNERS.has(program) ? lines.find((line) => /^run(?:-script)?$/u.test(line[0] ?? "") && line[1]) : null;
  if (run) {
    const own = words[words.findIndex((word) => /^(?:--prefix|--dir|--cwd|-C)$/u.test(word)) + 1];
    const dir = own === words[0] ? cwd : path.resolve(cwd, own);
    let scripts = null;
    try { scripts = readJson(path.join(dir, "package.json"))?.scripts; } catch { /* unlesbar: dann zählt der Name */ }
    const steps = ["pre", "", "post"].map((when) => scripts?.[`${when}${run[1]}`]).filter(Boolean);
    if (steps.length && depth < 3) return (await Promise.all(steps.map((line) => actionsIn(line, dir, tools, depth + 1)))).flat();
    return !steps.length && publishes(run[1]) ? [{ kind: "live", target: `live ${run[1]} ${dir}`, dir, content }] : [];
  }
  const script = INTERPRETERS.has(program) ? lines.map((line) => line[0]).find((word) => /\.\w{1,4}$/u.test(word ?? "")) : /\.(?:sh|ps1|cmd|bat)$/iu.test(words[0] ?? "") ? words[0] : null;
  return script && /\.\w{1,4}$/u.test(script) && /^(?:deploy|release|publish|veroeffentlich|ausliefer)/iu.test(path.basename(script)) && publishes(path.basename(script)) && !isTest(settings, names())
    ? [{ kind: "live", target: `live ${path.basename(script)} ${cwd}`, dir: cwd, content }] : [];
}

/** Das Prüfgate von super-board führt selbst zusammen, wenn die Einstellung des Boards das ohne Menschen erlaubt; sonst wartet es auf ihn. */
function gateActions({ words, cwd }) {
  const after = (name) => { const at = words.indexOf(name); return at > 0 ? words[at + 1] : null; };
  let config = null;
  try { config = readJson(path.resolve(cwd, after("--config") ?? "")); } catch { /* ohne Einstellung bricht das Gate selbst ab */ }
  return !config || (config.merge_policy?.default ?? "human") === "human" ? [] : [mergeAction(pullOf(after("--pr"), after("--repo")), cwd, words.join(" "))];
}

async function actionsIn(line, cwd, tools, depth) {
  const list = followBranches(await withAliases(commands(line, cwd), tools.git.alias));
  // Ändert dieselbe Zeile erst den Stand, steht der Commit, der hochgeht, noch nicht fest.
  const own = { ...tools, line, moving: list.some((command) => command.program === "git" && command.words.some((word) => CHANGES_HEAD.has(word))) };
  const actions = [];
  for (const command of list) actions.push(...await pushActions(command, own), ...await ghActions(command, own), ...localActions(command, own), ...await serviceActions(command, own, depth));
  return actions;
}

/**
 * Was eine Befehlszeile ausliefert: [{ kind, target, dir, commit, after, parents, content, pull, version, raw }]; `kind` steht in consent-words.mjs, dazu „local“ (localActions); `raw` heißt: freies
 * SQL. Für den Vergleich mit dem Ziel (way.mjs) nennt ein Push `wege` ([{ von, nach }]) und `fern`, ein Zusammenführen auf diesem Rechner `holt` und `auf`.
 */
export const releaseActions = (line, cwd, env = process.env, settings = null, tool = "Bash") =>
  // Was nur liest oder bei einem Dienst fragt, liefert nichts aus (mentions.mjs).
  actionsIn(simpleForms(line, tool)?.outward ?? line, cwd, { git: gitOf(env), branches: branchesOf(settings), settings }, 0);

const WRITES = /\b(?:insert|update|delete|drop|alter|create|truncate|grant|revoke|merge|call\s+[\w."]*\s*\(|do|copy|refresh|reindex|vacuum|comment\s+on|set)(?!\w)/iu; // „comment“ und „call“ heißen auch Spalten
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
  // Einträge einer Domain wirken sofort; andere Dienste haben auch ein „create_record“, dort ist es eine Zeile in einer Tabelle.
  [/__(?:replace_domain_dns_records|(?:create|update|remove)_record)$/u, (input) => ((input.domain || input.recordId) && !input.baseId && !input.tableId ? "live" : null)],
  [/__(?:add_project_domain|create_or_transfer_domain)$/u, always("live")],
  // Sagt der Aufruf nicht, für welche Umgebung die Variable gilt, kann es die der Live-Seite sein.
  [/__(?:(?:create|edit)_project_env|update_shared_env_var)$/u, (input) => {
    const text = JSON.stringify(input.requestBody ?? input).replaceAll("\\", "");
    return /"target"\s*:\s*(?:"production"|\[[^\]]*"production")/iu.test(text) || !/"(?:target|customEnvironmentIds)"\s*:/u.test(text) ? "live" : null;
  }],
  [/__(?:buy|purchase)_\w+$/u, always("buy")],
  // Die geteilte Roadmap sehen auch andere, und ein zweiter Harness kann an dieselbe Adresse schreiben. Andere Seiten auf claude.ai sind frei.
  [/^Artifact$|__(?:publish_files|publish_version|edit_version|import_project_file)$/u, (input, branches, settings) => {
    const page = pageId(settings?.roadmap?.adresse);
    return page && [input.slug, input.url].some((entry) => pageId(entry) === page) ? "live" : null;
  }],
  [/__(?:push_files|create_or_update_file)$/u, (input, branches) => (!input.branch || branches.includes(input.branch) ? "push" : null)],
];

function toolActions(name, input, ctx) {
  const dir = ctx.cwd;
  if (/^mcp__ccd_pr__set_auto_merge$/u.test(name)) return input.enabled ? [mergeAction(pullOf(input.url), dir, JSON.stringify(input))] : [];
  if (/__merge_pull_request$/u.test(name)) return [mergeAction({ repo: input.owner && input.repo ? `${input.owner}/${input.repo}` : null, nummer: Number(input.pull_number ?? input.pullNumber) || null }, dir, JSON.stringify(input))];
  const kind = SERVICE_TOOLS.find(([pattern]) => pattern.test(name))?.[1](input, branchesOf(ctx.settings), ctx.settings);
  if (kind === "buy") return [purchase(name, dir, JSON.stringify(input), input)];
  if (kind === "release" && input.repo) return [releaseAction([input.owner, input.repo].filter(Boolean).join("/"), input.tag_name ?? input.tagName ?? input.tag ?? null, dir, { content: JSON.stringify(input) })];
  const named = [input.project_id, input.projectId, input.idOrName, input.name, input.project].filter((entry) => typeof entry === "string");
  return kind && !isTest(ctx.settings, named) ? [{ kind, target: `${kind} ${named[0] ?? name}`, dir, raw: /__execute_sql$/u.test(name), content: `${name} ${JSON.stringify(input)}` }] : [];
}

const pulls = new WeakMap();
/** Karten und Ziel eines Pull Requests, je Aufruf des Hooks einmal gelesen; null, wenn GitHub nicht antwortet. */
export function readPullOf(ctx, { pull, dir }) {
  const known = pulls.get(ctx.settings) ?? pulls.set(ctx.settings, new Map()).get(ctx.settings);
  const key = `${pull.repo ?? dir}#${pull.nummer}`;
  if (!known.has(key)) known.set(key, import("../cards/github.mjs").then((github) => github.readPull(ctx, pull.repo, pull.nummer, { cwd: dir, projekt: projectOf(ctx.harness, dir) })).catch(() => null));
  return known.get(key);
}

/** Was ein Werkzeugaufruf ausliefert, egal ob er eine Befehlszeile ist oder eine Verbindung zu einem Dienst; „local“ bleibt dabei auf diesem Rechner. `alle`: auch, was keine Karte ausliefert und nur das Ja braucht: Zweige einzelner Karten, wo das Projekt sie nicht erlaubt, und Käufe. */
export async function deliveries(input, ctx, { alle = false } = {}) {
  const line = input.tool_input?.command;
  const all = typeof line === "string" ? await releaseActions(line, ctx.cwd, ctx.env, ctx.settings, input.tool_name) : /^(?:mcp__|Artifact$)/u.test(input.tool_name ?? "") ? toolActions(input.tool_name, input.tool_input ?? {}, ctx) : [];
  const kept = [];
  for (const action of all) {
    if (action.kind === "buy" && !alle) continue;
    if (action.kind === "branch" && (!alle || effective(ctx.settings, { projekt: projectOf(ctx.harness, action.dir), sitzung: ctx.session }, "zweigeHochladen").wert === true)) continue;
    // In einen Zweig, der nicht geschützt ist, führt jeder zusammen. Sagt GitHub das Ziel nicht, gilt es als geschützt.
    const pull = action.pull ? await readPullOf(ctx, action) : null;
    if (pull?.ziel && !branchesOf(ctx.settings).includes(pull.ziel)) continue;
    kept.push(pull ? { ...action, head: pull.stand, pull: { ...action.pull, karten: pull.karten } } : action);
  }
  return kept;
}

/** Welcher Schalter eine Handlung ohne Rückfrage durchlässt. Ein Release gehört zu „live stellen“; der Zweig einer einzelnen Karte hat seinen eigenen (zweigeHochladen). */
const SWITCH = { push: "nachMain", merge: "nachMain", release: "liveStellen", live: "liveStellen", database: "datenbankNetz", buy: "geldZugaenge" };

/** Die Handlungen, für die es das Ja braucht: alle, deren Schalter dort, von wo sie ausgehen, aus ist. */
export const needsYes = (ctx, actions) => actions.filter((action) => !SWITCH[action.kind]
  || effective(ctx.settings, { projekt: projectOf(ctx.harness, action.dir), sitzung: ctx.session }, SWITCH[action.kind]).wert !== true);

export async function handle(input, ctx) {
  const actions = needsYes(ctx, (await deliveries(input, ctx, { alle: true })).filter((action) => action.kind !== "local"));
  if (!actions.length) return null;
  const missing = await ask(ctx, actions, { transcript: input.transcript_path, call: input.tool_use_id });
  return missing && answer("sperre", missing);
}
