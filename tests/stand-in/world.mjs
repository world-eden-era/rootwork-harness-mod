#!/usr/bin/env node
// Baut eine Testwelt in einem leeren Ordner: gh, Stand mit zwei Konten, ein Repo mit verbundenem Board, ein Bare-Repo als origin und
// eine Arbeitskopie, die nach außen auf GitHub zeigt und in Wahrheit dort landet. Außerhalb des Ordners ändert sich nichts.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COLUMNS } from "../../mod/core/lib/defaults.mjs";
import { labelLook } from "../../mod/core/cards/way.mjs";
import { writeJson } from "../../mod/core/lib/files.mjs";
import { build } from "./build.mjs";
import * as m from "./lib/model.mjs";

const OWNER = "probe-org";
const REPO = "probe";
const COLORS = ["GRAY", "BLUE", "YELLOW", "ORANGE", "PURPLE", "RED", "GREEN"];
const GITHUB_LABELS = [["bug", "d73a4a", "Something isn't working"], ["documentation", "0075ca", "Improvements or additions to documentation"], ["duplicate", "cfd3d7", "This issue or pull request already exists"], ["enhancement", "a2eeef", "New feature or request"],
  ["good first issue", "7057ff", "Good for newcomers"], ["help wanted", "008672", "Extra attention is needed"], ["invalid", "e4e669", "This doesn't seem right"], ["question", "d876e3", "Further information is requested"], ["wontfix", "ffffff", "This will not be worked on"]];
const BOARD_LABELS = [["qa", "0e8a16", "Test what exists; skips Building (super-board)"], ["feature", "1d76db", "New behaviour; built, tested, reviewed (super-board)"]];

/** --karten: [{ titel, body, spalte, labels, assignees, kommentare }] */
function addCards(env, repo, project, cards) {
  const status = project.fields.find((field) => field.name === "Status");
  return cards.map((card) => {
    const labels = (card.labels ?? []).map((name) => (m.findLabel(repo, name) ?? m.createLabel(env, repo, { name, color: "ededed" })).id);
    const issue = m.createIssue(env, repo, { title: card.titel, body: card.body ?? "", assignees: card.assignees ?? [], labels });
    for (const comment of card.kommentare ?? []) m.addComment(env, repo, issue, comment);
    const column = card.spalte ?? "Backlog";
    const option = status.options.find((one) => one.name.toLowerCase() === column.toLowerCase());
    if (!option) throw new Error(`Die Karte „${card.titel}“ nennt die Spalte „${column}“; es gibt ${COLUMNS.join(", ")}.`);
    m.setValue(env, project, m.addProjectItem(env, project, repo, issue), status, { singleSelectOptionId: option.id });
    return issue.number;
  });
}

function findJq() {
  const names = process.platform === "win32" ? ["jq.exe"] : ["jq"];
  for (const dir of String(process.env.PATH ?? process.env.Path ?? "").split(path.delimiter)) {
    for (const name of names) if (dir && fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

const forward = (value) => value.replaceAll("\\", "/");

export function buildWorld(target, { withCode = true, cards = [], accounts = ["mensch", "agent"] } = {}) {
  const root = path.resolve(target);
  if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error(`Der Ordner ${root} ist nicht leer. Eine Welt entsteht nur in einem leeren oder neuen Ordner.`);
  if (!accounts.length || !accounts.every((name) => /^[a-z0-9][a-z0-9-]*$/iu.test(name))) throw new Error("--konten braucht Anmeldenamen, durch Komma getrennt, zum Beispiel mensch,agent.");
  const at = (...parts) => path.join(root, ...parts);
  const bin = at("bin");
  const gh = build(bin);
  const [first] = accounts;

  const bare = at("origin", OWNER, `${REPO}.git`);
  const work = at("projekt");
  const gitconfig = at("config", "gitconfig");
  const ghConfig = (login) => at("config", "gh", login);
  for (const login of accounts) fs.mkdirSync(ghConfig(login), { recursive: true });
  fs.mkdirSync(path.dirname(gitconfig), { recursive: true });
  fs.writeFileSync(gitconfig, [
    "[user]", `\tname = ${first}`, `\temail = ${first}@users.noreply.github.com`,
    "[init]", "\tdefaultBranch = main",
    "[core]", "\tautocrlf = false", "\tlongpaths = true",
    // Kein Weg ins Netz und kein Passwort-Fenster, was auch immer jemand in dieser Welt tippt.
    '[protocol "https"]', "\tallow = never", '[protocol "http"]', "\tallow = never", '[protocol "ssh"]', "\tallow = never", '[protocol "git"]', "\tallow = never", '[protocol "standin"]', "\tallow = always",
    "[credential]", "\thelper =", "",
  ].join("\n"));

  // Erkennbar erfunden. Er steht auch in der Umgebung: Gerät doch einmal das echte gh an die Reihe, nimmt es diesen Wert statt der Anmeldung
  // des Rechners und wird von GitHub abgewiesen.
  const tokenOf = (login) => `standin-${login}-kein-echtes-token`;
  const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  const env = {
    PATH: `${bin}${path.delimiter}${process.env[pathKey] ?? ""}`, GH_STANDIN: at("state"), GH_CONFIG_DIR: ghConfig(first), GH_TOKEN: tokenOf(first),
    GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never",
  };
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(PATH|GIT_|GH_|GITHUB_)/iu.test(key)));
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: { ...clean, ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

  fs.mkdirSync(work, { recursive: true });
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true }); fs.writeFileSync(path.join(work, file), text); };
  write("README.md", `# Probe\n\nEin Übungsprojekt der Ersatzwelt. Nichts hier geht zu GitHub.\n`);
  if (withCode) {
    write("package.json", `${JSON.stringify({ name: "probe", version: "0.1.0", private: true, type: "module", scripts: { test: "node --test" } }, null, 2)}\n`);
    write("src/summe.mjs", "// Die Summe zweier Zahlen.\nexport const summe = (a, b) => a + b;\n");
    write("tests/summe.test.mjs", 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { summe } from "../src/summe.mjs";\n\ntest("summe", () => assert.equal(summe(2, 3), 5));\n');
  } else {
    write("texte/einleitung.md", "# Einleitung\n\nHier entsteht der Text.\n");
  }
  write(".gitignore", "node_modules/\n.claude/super-board/cache/\n.claude/worktrees/\n");
  git(work, "init", "--quiet", "-b", "main");
  git(work, "add", "-A");
  git(work, "commit", "--quiet", "-m", "Erster Stand");
  fs.mkdirSync(path.dirname(bare), { recursive: true });
  git(root, "clone", "--quiet", "--bare", work, bare);
  git(work, "remote", "add", "origin", `https://github.com/${OWNER}/${REPO}.git`);
  git(work, "config", "remote.origin.vcs", "standin");
  git(work, "config", "remote.origin.standinBare", forward(bare));
  git(work, "fetch", "--quiet", "origin");
  git(work, "branch", "--quiet", "--set-upstream-to=origin/main", "main");

  const state = { host: "github.com", sequence: 0, defaultLogin: first, accounts: {}, orgs: {}, repos: {}, projects: [], configDirs: {}, konten: {}, tools: { jq: findJq() } };
  const world = { state, viewer: first };
  for (const [index, login] of accounts.entries()) {
    state.accounts[login] = { login, type: "User", name: login, email: `${login}@users.noreply.github.com`, ...m.newId(world, "U"), createdAt: m.now(), token: tokenOf(login) };
    state.configDirs[ghConfig(login)] = login;
    state.konten[login] = login;
  }
  // Die Konten eines Harness heißen person und agent.
  state.konten.person ??= first;
  state.konten.agent ??= accounts[1] ?? first;
  state.orgs[OWNER] = {
    login: OWNER, name: OWNER, ...m.newId(world, "O"), members: accounts, createdAt: m.now(),
    issueFields: [{ ...m.newId(world, "IFD"), name: "Start date", dataType: "DATE", description: null }, { ...m.newId(world, "IFD"), name: "Target date", dataType: "DATE", description: null }],
  };
  const permissions = Object.fromEntries(accounts.map((login, index) => [login, index ? "write" : "admin"]));
  const repo = m.createRepo(world, { owner: OWNER, name: REPO, bare: forward(bare), description: "Übungsprojekt der Ersatzwelt", permissions });
  for (const [name, color, description] of [...GITHUB_LABELS, ...BOARD_LABELS]) m.createLabel(world, repo, { name, color, description }).isDefault = GITHUB_LABELS.some(([known]) => known === name);
  for (const way of ["direkt", "einfach", "erweitert", "software"]) m.createLabel(world, repo, { name: `weg:${way}`, ...labelLook(way) });

  const project = m.createProject(world, OWNER, "Probe");
  m.linkProject(world, project, repo);
  const status = project.fields.find((field) => field.name === "Status");
  status.options = m.makeOptions(COLUMNS.map((name, index) => ({ name, color: COLORS[index], description: "" })));
  const numbers = addCards(world, repo, project, cards);
  fs.mkdirSync(env.GH_STANDIN, { recursive: true });
  writeJson(path.join(env.GH_STANDIN, "state.json"), state);

  // Zum Einlesen in Git Bash: source <Ziel>/env.sh
  const shellPath = (value) => (process.platform === "win32" ? forward(value).replace(/^([A-Za-z]):/u, (all, drive) => `/${drive.toLowerCase()}`) : value);
  const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
  fs.writeFileSync(at("env.sh"), [
    `export PATH=${quote(shellPath(bin))}:"$PATH"`,
    ...Object.entries(env).filter(([key]) => key !== "PATH").map(([key, value]) => `export ${key}=${quote(value)}`),
    "unset GITHUB_TOKEN", "",
  ].join("\n"));

  return {
    gh, env, state: env.GH_STANDIN, origin: bare, projekt: work, repo: `${OWNER}/${REPO}`,
    board: { owner: OWNER, number: project.number, url: m.projectUrl(world, project) }, karten: numbers,
    konten: Object.fromEntries(accounts.map((login) => [login, { GH_STANDIN_LOGIN: login, GH_CONFIG_DIR: ghConfig(login), GH_TOKEN: tokenOf(login) }])),
    envsh: at("env.sh"),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] ?? "" : null);
  const cards = option("--karten");
  const accounts = option("--konten");
  const withCode = !args.includes("--ohne-code");
  const rest = args.filter((arg) => arg !== "--ohne-code");
  if (rest.length !== 1 || rest[0].startsWith("-")) {
    console.error("Aufruf: node world.mjs <Zielordner> [--ohne-code] [--karten <Datei.json>] [--konten mensch,agent]");
    process.exit(1);
  }
  try {
    const made = buildWorld(rest[0], { withCode, cards: cards ? JSON.parse(fs.readFileSync(cards, "utf8")) : [], ...(accounts ? { accounts: accounts.split(",").map((name) => name.trim()).filter(Boolean) } : {}) });
    console.log(JSON.stringify(made, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
