// Ein Aufruf von gh: wer angemeldet ist, welches Kommando, lesen oder hinter der Sperre ändern, protokollieren.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "./args.mjs";
import { apiCommand } from "./commands/api.mjs";
import { issueCommands } from "./commands/issue.mjs";
import { VERSION, authCommands, labelCommands, repoCommands, runCommands, searchCommands, workflowCommands } from "./commands/other.mjs";
import { projectCommands } from "./commands/project.mjs";
import { pullCommands } from "./commands/pr.mjs";
import { ApiError } from "./model.mjs";
import { GhError, logCall, readState, sleep, standinDir, update } from "./store.mjs";

const GROUPS = { auth: authCommands, issue: issueCommands, label: labelCommands, pr: pullCommands, project: projectCommands, repo: repoCommands, run: runCommands, search: searchCommands, workflow: workflowCommands };

const NOT_LOGGED_IN = "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.";

/** GH_STANDIN_LOGIN, sonst GH_TOKEN, sonst der Konto-Ordner in GH_CONFIG_DIR, sonst das erste Konto. */
export function identify(state, env) {
  const names = Object.keys(state.accounts);
  if (env.GH_STANDIN_LOGIN !== undefined) {
    const found = names.find((login) => login.toLowerCase() === env.GH_STANDIN_LOGIN.toLowerCase());
    if (!found) throw new GhError(NOT_LOGGED_IN, { exit: 4 });
    return found;
  }
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (token) {
    const found = names.find((login) => state.accounts[login].token === token);
    if (!found) throw new GhError("HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating with:  gh auth login");
    return found;
  }
  if (env.GH_CONFIG_DIR) {
    const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
    const listed = Object.entries(state.configDirs ?? {}).find(([dir]) => same(dir, env.GH_CONFIG_DIR));
    if (listed) return listed[1];
    // Die Konto-Ordner eines Harness heißen <Konto>/gh.
    const parts = path.resolve(env.GH_CONFIG_DIR).split(path.sep);
    const konto = parts.at(-1) === "gh" ? state.konten?.[parts.at(-2)] : null;
    if (konto) return konto;
  }
  return state.defaultLogin ?? names[0];
}

/** Liest Dateien und die Standardeingabe; „-“ ist die Standardeingabe. */
function inputs(cwd) {
  let stdin = null;
  const readStdin = () => {
    const chunks = [];
    const buffer = Buffer.alloc(65536);
    for (;;) {
      let read;
      try { read = fs.readSync(0, buffer, 0, buffer.length, null); }
      catch (error) {
        if (error.code === "EAGAIN") { sleep(10); continue; }
        if (error.code === "EOF") break;
        throw error;
      }
      if (!read) break;
      chunks.push(Buffer.from(buffer.subarray(0, read)));
    }
    return Buffer.concat(chunks).toString("utf8");
  };
  return {
    read: (file) => {
      if (file === "-") return (stdin ??= readStdin());
      try { return fs.readFileSync(path.resolve(cwd, file), "utf8"); }
      catch (error) { throw new GhError(`open ${file}: ${error.code === "ENOENT" ? "The system cannot find the file specified." : error.message}`); }
    },
  };
}

const usageList = (group) => Object.keys(GROUPS[group]).map((name) => `  ${name}`).join("\n");

/** Zerlegt die Argumente zu einem Plan: { text } oder { writes, run(ctx) }. */
function plan(argv, ctx, io) {
  const [first, ...rest] = argv;
  if (first === undefined || first === "help" || first === "--help") return { text: `Stand-in for gh. Commands: api ${Object.keys(GROUPS).join(" ")} version\n` };
  if (first === "version" || first === "--version") return { text: VERSION };
  let command;
  let args = rest;
  if (first === "api") command = apiCommand;
  else {
    const group = GROUPS[first];
    if (!group) throw new GhError(`unknown command "${first}" for "gh"\n\nUsage:  gh <command> <subcommand> [flags]\n\nAvailable commands (stand-in):\n  api\n  ${Object.keys(GROUPS).join("\n  ")}`);
    const [sub, ...more] = rest;
    if (sub === undefined || sub === "--help" || sub === "-h") return { text: `Stand-in for gh ${first}. Available commands:\n${usageList(first)}\n` };
    command = group[sub === "ls" ? "list" : sub === "new" ? "create" : sub];
    if (!command) throw new GhError(`unknown command "${sub}" for "gh ${first}"\n\nUsage:  gh ${first} <command> [flags]\n\nAvailable commands:\n${usageList(first)}`);
    args = more;
  }
  const parsed = parseArgs(args, command.spec, command.usage);
  if (parsed.flags.help) return { text: `Usage:  ${command.usage}\n\nThe stand-in supports: ${Object.keys(command.spec).map((name) => `--${name}`).join(" ")}\n` };
  if (parsed.flags["body-file"] !== undefined) parsed.flags.body = io.read(parsed.flags["body-file"]);
  if (command === apiCommand) {
    const request = apiCommand.prepare(ctx, io, parsed);
    return { writes: apiCommand.writes(request), run: (live) => apiCommand.run(live, request) };
  }
  return { writes: Boolean(command.write), run: (live) => command.run(live, parsed) };
}

export function main(argv, { env = process.env, cwd = process.cwd() } = {}) {
  let dir = null;
  let account = null;
  let tokens = [];
  let result = { exit: 0, stdout: "", stderr: "" };
  const notes = [];
  try {
    dir = standinDir(env);
    const state = readState(dir);
    tokens = Object.values(state.accounts).map((entry) => entry.token);
    const context = (live, save) => ({ env, cwd, state: live, viewer: account, note: (text) => notes.push(text), save, exit: 0 });
    // Die Fassung braucht keine Anmeldung.
    account = argv[0] === "version" || argv[0] === "--version" ? null : identify(state, env);
    const made = plan(argv, context(state, () => {}), inputs(cwd));
    let ctx;
    const stdout = made.text ?? (made.writes
      ? update(dir, (live, save) => made.run((ctx = context(live, save))))
      : made.run((ctx = context(state, () => {}))));
    result = { exit: ctx?.exit ?? 0, stdout, stderr: notes.join("") };
  } catch (error) {
    const known = error instanceof GhError;
    const text = known ? error.message : error instanceof ApiError ? `GraphQL: ${error.message}` : `gh stand-in failed: ${error.stack ?? error.message}`;
    result = { exit: known ? error.exit : 1, stdout: known ? error.output : "", stderr: `${notes.join("")}${text}\n` };
  }
  if (dir) logCall(dir, { account, cwd, args: argv, exit: result.exit, tokens });
  return result;
}
