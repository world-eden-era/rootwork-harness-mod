// Die Board-Datei von super-board und was dazugehört, geschrieben aus dem, was schon feststeht: Repo, gewähltes Board, Hauptzweig, Prüfbefehle, Agentenkonto. /super-board onboard erfragt
// dasselbe in einem langen Gespräch, das ein Mensch tippen müsste, und setzt Code voraus; Felder und Schritte sind die aus config-schema.json und onboard.md (SAVE) der festen Fassung.
// In der Datei wartet jede Zusammenführung auf den Menschen (merge_policy „human“); steht der Schalter „nachMain“ an, bekommt der Lauf eine eigene Kopie ohne das (local.mjs, runCopy). An eine Datenbank darf der Ablauf nicht heran, und AGENTS.md und CLAUDE.md bleiben, wie sie sind.
import path from "node:path";
import { boardOf, gh, githubRepo, KINDS, missingLabels, unclearBoard } from "../cards/github.mjs";
import { BOARD_WAYS, COLUMNS } from "../lib/defaults.mjs";
import { run } from "../lib/exec.mjs";
import { isDirectory, isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { someOf } from "../lib/names.mjs";
import { projectDir } from "../lib/root.mjs";
import { effective } from "../lib/settings.mjs";
import { boardFile } from "./local.mjs";
import { VERSION_FILE } from "./super-board.mjs";

const TRACKER = "docs/agents/issue-tracker.md";
const TICKET_FORMAT = ".claude/skills/super-board/references/ticket-format.md";
// Was super-board je Rechner anlegt und nie versioniert (onboard.md, Schritt SAVE).
const IGNORED = ["active", "onboard-answers.json", "onboard-staged/", "backup/", "inflight/", "migrations/", "upgrade.json"].map((name) => `.claude/super-board/${name}`);
/** Ein echter Befehl für Projekte, die noch keinen eigenen nennen: Kein Konfliktzeichen ist stehen geblieben. */
export const CONFLICTS = "! git grep -nE '^(<<<<<<<|>>>>>>>) '";

export const installedVersion = (dir) => readText(path.join(dir, VERSION_FILE))?.trim() ?? null;

const has = (dir, name) => isFile(path.join(dir, name));

/** Die Befehle, mit denen das Projekt sich selbst prüft. Eine frische Arbeitskopie hat keine Pakete, darum kommt ihr Einspielen zuerst (config-schema.json, verify_commands). */
export function verifyCommands(dir) {
  const manifest = has(dir, "package.json") ? readJson(path.join(dir, "package.json")) : null;
  const scripts = ["typecheck", "lint", "test", "build"].filter((name) => manifest?.scripts?.[name] && !/no test specified/u.test(manifest.scripts[name]));
  if (scripts.length) {
    const [program, install] = [["pnpm-lock.yaml", "pnpm", "pnpm install --frozen-lockfile"], ["yarn.lock", "yarn", "yarn install --frozen-lockfile"], ["package-lock.json", "npm", "npm ci"]].find(([lock]) => has(dir, lock))?.slice(1) ?? ["npm", "npm install --no-package-lock"];
    const packages = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).length > 0 || manifest.workspaces;
    return [...(packages ? [install] : []), ...scripts.map((name) => `${program} run ${name}`)];
  }
  if (has(dir, "Cargo.toml")) return ["cargo test"];
  if (has(dir, "go.mod")) return ["go test ./..."];
  if (has(dir, "pytest.ini") || /^\[tool\.pytest/mu.test(readText(path.join(dir, "pyproject.toml")) ?? "")) return ["python3 -m pytest"];
  if (/^test:/mu.test(readText(path.join(dir, "Makefile")) ?? "")) return ["make test"];
  return [];
}

async function baseBranch(ctx, dir, repo, projekt) {
  const head = (await run("git", ["-C", dir, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).stdout.trim();
  return head ? head.replace(/^origin\//u, "") : (await gh(ctx, ["api", `repos/${repo}`, "--jq", ".default_branch"], { projekt })).trim();
}

const config = ({ repo, board, base, agent, dir, id }) => ({
  version: 1,
  description: `Board des Projekts ${id}, eingerichtet vom Rootwork Harness`,
  project: { owner: /\/(?:orgs|users)\/([^/]+)\/projects\//u.exec(board.url)?.[1] ?? repo.split("/")[0], title: board.titel, number: board.nummer },
  worker_backend: "workflow",
  host: "claude",
  model_tier: "medium",
  target: { type: "repo", url: null },
  repo: { path: ".", remote: `https://github.com/${repo}` },
  base_branch: base,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  columns: COLUMNS,
  labels: ["qa", "bug", "feature"],
  paths: { project_md: ["docs/PROJECT.md", "PROJECT.md", "docs/super-board/PROJECT.md"].find((name) => has(dir, name)) ?? null, pre_flight_md: "docs/super-board/pre-flight.md", runs_dir: "docs/super-board/runs" },
  human_approves_merge: false,
  merge_policy: { default: "human", auto_max_lines: 400, allow_auto_on_production: false },
  migrations: { allowed_envs: [], target_env: "live", commands: {}, checks: {}, human_steps: [] },
  verify_commands: [verifyCommands(dir), [CONFLICTS]].find((list) => list.length),
  collect: { sources: ["github"], window_days: 14, custom: [] },
  notifications: { channel: "session", chat_id: null, bot_identity: agent || null },
});

/** Wo /to-spec und /to-tickets nachlesen, wie eine Karte entsteht: mit dem Befehl des Harness, im Ticketformat von super-board. Eine vorhandene Datei bleibt. */
function writeTracker(dir) {
  const file = path.join(dir, TRACKER);
  if (isFile(file)) return /harness karte/u.test(readText(file)) ? null : `In ${TRACKER} steht noch nicht, dass Karten hier mit „harness karte anlegen“ entstehen; ergänze es dort.`;
  const format = (readText(path.join(dir, TICKET_FORMAT)) ?? "").replace(/^#[^\n]*\n+/u, "").replaceAll(/\]\((?!https?:)([^)]+)\)/gu, "](../../.claude/skills/super-board/references/$1)");
  writeText(file, `${readText(path.join(import.meta.dirname, "files", "issue-tracker.md")).trimEnd()}\n\n## Ticket format\n\n${format.trimEnd()}\n`);
  return null;
}

function ignore(dir) {
  const file = path.join(dir, ".gitignore");
  const text = readText(file) ?? "";
  const added = IGNORED.filter((line) => !text.split(/\r?\n/u).includes(line));
  if (added.length) writeText(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${text ? "\n" : ""}# super-board: gilt nur auf diesem Rechner\n${added.join("\n")}\n`);
}

/** Verbindet super-board mit dem Board des Projekts. Eine Board-Datei, die es schon gibt, bleibt, wie sie ist. Liefert Sätze: was entstand oder was dafür noch fehlt. */
export async function connect(ctx, { id, dir, agent }) {
  if (boardFile(dir)) return [];
  const repo = await githubRepo(dir);
  if (!repo) return [`Das Projekt ${id} hat noch kein Repo auf GitHub. super-board braucht eins mit einem Board; der Harness legt keins an.`];
  let board;
  try {
    board = await boardOf(ctx, repo, { projekt: id });
    if (!board) return [`Das Projekt ${id} hat noch kein Board: Leg es im Fenster mit „Board einrichten“ an und richte super-board danach noch einmal ein.`];
    if (board.unklar) return [unclearBoard(repo, board)];
    const missing = COLUMNS.filter((name) => !board.feld.options.some((option) => option.name === name));
    if (missing.length) return [`Dem Board „${board.titel}“ fehlen die Spalten ${missing.join(", ")}. super-board kennt nur diese Namen, genau so geschrieben. Leg sie auf GitHub an und richte super-board danach noch einmal ein.`];
    await missingLabels(ctx, repo, Object.keys(KINDS), { projekt: id });
    writeJson(path.join(dir, ".claude", "super-board", "configs", `${id.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "board"}.json`), config({ repo, board, base: await baseBranch(ctx, dir, repo, id), agent, dir, id }));
  } catch (error) {
    return [`super-board ist noch nicht mit dem Board verbunden: ${error.message}`];
  }
  ignore(dir);
  const tracker = writeTracker(dir);
  return [
    `super-board arbeitet jetzt mit dem Board „${board.titel}“ (${board.nummer}).`,
    "Die neuen Dateien noch einchecken, sonst beginnt der Ablauf nicht; für Karten auf dem Software-Weg müssen sie auch auf den Hauptzweig, denn daraus entstehen die Arbeitskopien der Agenten.",
    ...(tracker ? [tracker] : []),
  ];
}

/** Was fehlt, damit super-board in diesem Projekt arbeiten kann, als Satz mit dem Befehl; null, wenn alles da ist. Ohne Netz. */
export function gap(dir, id) {
  const again = `Führe aus: harness software einrichten --projekt ${id}`;
  if (!installedVersion(dir)) return `super-board ist im Projekt ${id} noch nicht eingerichtet. ${again}`;
  const board = boardFile(dir);
  if (!board) return `super-board kennt das Board des Projekts ${id} noch nicht. ${again}`;
  if (!(board.config.verify_commands ?? []).some((command) => String(command).trim())) return `super-board hat im Projekt ${id} noch keine Prüfbefehle. Trag in ${path.relative(dir, board.file).replaceAll("\\", "/")} unter „verify_commands“ die Befehle ein, mit denen das Projekt sich prüft.`;
  return null;
}

/**
 * Die Projekte, deren Weg super-board braucht und in denen es fehlt: { projekte, satz, befehl } mit dem Befehl für das erste; null, wenn keins fehlt. Ohne Netz. Wer den Weg für ein Profil
 * umstellt, liest es sofort (settings/commands.mjs), danach steht es in der Selbstprüfung (system/check.mjs).
 */
export function lacking(harness, settings) {
  const projekte = Object.keys(settings.projekte).filter((id) => {
    const dir = projectDir(harness, settings, id);
    return isDirectory(dir) && BOARD_WAYS.includes(effective(settings, { projekt: id }, "arbeitsweg").wert) && (!installedVersion(dir) || !boardFile(dir));
  }).sort();
  if (!projekte.length) return null;
  return { projekte, satz: `es fehlt noch in ${projekte.length === 1 ? "einem Projekt" : `${projekte.length} Projekten`}: ${someOf(projekte)}.`, befehl: ["software", "einrichten", "--projekt", projekte[0]] };
}
