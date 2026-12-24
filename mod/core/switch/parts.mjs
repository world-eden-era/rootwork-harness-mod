// Was in einem Harness-Ordner zum alten Harness gehört und beim Umstellen wegzieht. Woran man es erkennt: am Git-Bestand des alten Harness (wenn sein Repo dieser Ordner ist), am Verzeichnis seiner Einrichtung
// (.rootwork-harness/state.json) und an wenigen Namen, die nur er anlegt. Alles andere ist fremd und bleibt stehen. Dieses Modul liest nur.
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isFile, isInside, readJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { OLD_FILES } from "../lib/root.mjs";
import { isOldHarness } from "./old.mjs";

/** Bleibt immer im Harness-Ordner: Projekte, Zugänge, Laufzeit, der neue Harness und die zwei Dateien, die auch er liest. */
export const KEEP = ["user-projects", ".accounts", ".secrets", "runtime", ".rootwork-harness", ".mcp.json", ".rootwork-datenschutz.json"];
// In .claude bleiben die Einstellungen (ohne die alten Aufrufe), die Startbefehle für Entwicklungsserver und die Liste der eigenen Skills (repo/foreign.mjs).
const STAY = new Set([".claude/settings.json", ".claude/settings.local.json", ".claude/launch.json", ".claude/state/pollution-warn.json"]);
/** Ganze Ordner, die nur der alte Harness anlegt; Git sieht sie nicht. */
const OWN_FOLDERS = ["harness-core", ".claude/state", ".unlazy"];

const slashed = (file) => file.split(path.sep).join("/");
const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const kept = (relative) => KEEP.includes(relative.split("/")[0]);

async function gitLines(dir, ...args) {
  const ran = await run("git", ["-C", dir, ...args], { timeoutMs: 60000 });
  if (ran.code !== 0) throw new HarnessError(`Git kann den Stand des alten Harness in ${dir} nicht lesen: ${ran.missing ? "Git fehlt" : ran.stderr.trim().split("\n").pop()}`, "ALT_GIT");
  return ran.stdout.split("\0").filter(Boolean);
}

/** Was die Einrichtung des alten Harness hingelegt hat. Dateien, in die sie nur Zeilen gemischt hat, gehören ihr nicht. */
function inventory(harness) {
  let own = null;
  try { own = readJson(path.join(harness, ".rootwork-harness", "state.json")); } catch { /* dann zählen Git und die festen Namen */ }
  return (Array.isArray(own?.entries) ? own.entries : []).filter((entry) => typeof entry?.target === "string" && !String(entry.entryMode ?? "copy").startsWith("merge")).map((entry) => slashed(path.normalize(entry.target)));
}

const parentsOf = (names) => {
  const found = new Set();
  for (const name of names) for (let at = name.lastIndexOf("/"); at > 0; at = name.lastIndexOf("/", at - 1)) { const dir = name.slice(0, at); if (found.has(dir)) break; found.add(dir); }
  return found;
};

/** Die Arbeitskopien, die Git zu diesem Repo führt (ohne den Hauptordner). */
export async function worktreesOf(repo) {
  const ran = await run("git", ["-C", repo, "worktree", "list", "--porcelain"], { timeoutMs: 15000 });
  return ran.code !== 0 ? [] : [...ran.stdout.matchAll(/^worktree (.+)$/gmu)].map((match) => path.resolve(match[1].trim())).filter((dir) => comparable(dir) !== comparable(repo));
}

/**
 * { moves, worktrees, owns(relative) }: `moves` sind die Dateien und Ordner (mit Schrägstrichen, von der Wurzel aus), die wegziehen, `worktrees` die Arbeitskopien seines Repos (volle Pfade),
 * `owns` sagt, ob ein Pfad mit wegzieht. Ein Ordner zieht als Ganzes um, wenn darin nichts Fremdes liegt; sonst nur, was zum alten Harness gehört.
 */
export async function oldParts(harness) {
  if (!isOldHarness(harness)) return { moves: [], worktrees: [], repo: false, owns: () => false };
  const dotGit = path.join(harness, ".git");
  const tracked = fs.existsSync(dotGit) ? await gitLines(harness, "ls-files", "-z") : [];
  // Ein Repo um den Harness herum, das jemand selbst angelegt hat, führt diese Dateien nicht; dann bleibt es stehen.
  const repo = tracked.some((name) => OLD_FILES.includes(name) || name.startsWith("harness-core/"));
  if (repo && !isDirectory(dotGit)) throw new HarnessError("Dieser Ordner ist selbst nur eine Arbeitskopie (git worktree) des alten Harness. Stell im Hauptordner um; hier wurde nichts geändert.", "ALT_ARBEITSKOPIE");
  const unknown = repo ? new Set(await gitLines(harness, "ls-files", "--others", "--exclude-standard", "-z", "--", ".", ...KEEP.map((name) => `:(exclude)${name}`))) : null;
  const own = new Set([...(repo ? tracked : []), ...inventory(harness), ...OLD_FILES].filter((name) => !kept(name) && !STAY.has(name)));
  const worktrees = repo ? (await worktreesOf(harness)).filter(isDirectory) : [];
  const inside = new Set(worktrees.filter((dir) => isInside(dir, harness)).map((dir) => slashed(path.relative(comparable(harness), comparable(dir))).toLowerCase()));
  const ownDirs = parentsOf(own); const unknownDirs = parentsOf(unknown ?? []);

  /** Ein Ordner: was darin wegzieht, ob dort überhaupt etwas Altes liegt und ob alles weg kann (`whole`). */
  function walk(relative, all) {
    const moves = []; let has = false; let whole = true;
    for (const entry of list(path.join(harness, ...relative.split("/")))) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (!relative && (KEEP.includes(name) || name === ".git")) { whole = false; continue; }
      if (STAY.has(name)) { whole = false; continue; }
      const folder = entry.isDirectory();
      if (folder && (inside.has(name.toLowerCase()) || own.has(name))) { moves.push(name); has = true; continue; }
      // Ein anderes Git-Repo oder die Arbeitskopie eines Projekts: Verschoben fände sie ihr Hauptrepo nicht mehr.
      if (folder && fs.existsSync(path.join(harness, ...name.split("/"), ".git"))) { whole = false; continue; }
      const mine = all || OWN_FOLDERS.includes(name);
      if (!folder) {
        if (mine || own.has(name)) { moves.push(name); has = true; }
        // Von Git ausgenommen, mitten im alten Harness: Das hat er selbst erzeugt. Ohne sein Repo ist jede unbekannte Datei fremd.
        else if (unknown && relative && !unknown.has(name)) moves.push(name);
        else whole = false;
        continue;
      }
      if (!mine && !ownDirs.has(name) && !unknownDirs.has(name) && !OWN_FOLDERS.some((dir) => dir.startsWith(`${name}/`)) && ![...inside].some((dir) => dir.startsWith(`${name.toLowerCase()}/`))) {
        if (unknown && relative) moves.push(name); else whole = false;
        continue;
      }
      const inner = walk(name, mine);
      // Ein leerer oder nur von Git ausgenommener Ordner zieht mit, wenn daneben etwas Altes liegt; ganz oben bleibt er.
      if (inner.whole && (inner.has || relative)) moves.push(name); else moves.push(...inner.moves);
      has ||= inner.has; whole &&= inner.whole;
    }
    return { moves: has ? moves : [], has, whole };
  }
  const { moves } = walk("", false);
  const heads = new Set(moves);
  const owns = (name) => { for (let at = name; at; at = at.includes("/") ? at.slice(0, at.lastIndexOf("/")) : "") if (heads.has(at)) return true; return false; };
  return { moves: [...moves, ...(repo ? [".git"] : [])], worktrees, repo, owns };
}

/** Ob ein Aufruf in den Einstellungen von Claude eine Datei startet, die mit wegzieht. */
export const startsOld = (harness, owns) => (command) => {
  const root = slashed(path.resolve(harness)).toLowerCase();
  return command.replaceAll("\\", "/").split(/["'\s]+/u).some((word) => {
    const lower = word.toLowerCase();
    if (lower.startsWith(`${root}/`)) return owns(word.slice(root.length + 1));
    return owns(word.replace(/^(?:\$\{?CLAUDE_PROJECT_DIR\}?|%CLAUDE_PROJECT_DIR%|\$env:CLAUDE_PROJECT_DIR|\.)?\//iu, ""));
  });
};

const markdown = (dir, base = dir) => list(dir).flatMap((entry) => (entry.isDirectory() ? markdown(path.join(dir, entry.name), base) : entry.name.endsWith(".md") ? [slashed(path.relative(base, path.join(dir, entry.name)))] : []));

/** Was Claude in einem Ordner von selbst mitliest: { anweisungen, skills, befehle, agenten, regeln }, je eine Liste mit Pfaden von der Wurzel aus. */
export function materialOf(dir) {
  const at = (folder) => markdown(path.join(dir, ".claude", folder)).map((name) => `.claude/${folder}/${name}`);
  return {
    anweisungen: ["CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md"].filter((name) => isFile(path.join(dir, ...name.split("/")))),
    skills: list(path.join(dir, ".claude", "skills")).filter((entry) => isFile(path.join(dir, ".claude", "skills", entry.name, "SKILL.md"))).map((entry) => `.claude/skills/${entry.name}`),
    befehle: at("commands"), agenten: at("agents"), regeln: at("rules"),
  };
}
