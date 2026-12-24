// Was ein Befehl an Dateien ändert, ohne in sie zu schreiben: löschen, verschieben, umbenennen, einen Patch anwenden, einen alten Stand zurückholen. Dazu, was ein Commit festhielte und was Git
// übergeht. Was in eine Datei geschrieben wird, liest shell.mjs (writtenFiles).
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { isDirectory } from "../lib/files.mjs";
import { gitFolder, nativePath } from "./shell.mjs";

const GIT_MS = 5000;
const DELETES = new Set(["rm", "del", "erase", "rmdir", "rd", "unlink", "remove-item", "ri"]);
const MOVES = new Set(["mv", "move", "move-item", "mi"]);
const RENAMES = new Set(["ren", "rename", "rename-item", "rni"]);
// Schalter der PowerShell, deren Wert keine Datei ist, die sich ändert.
const VALUED = /^-(?:erroraction|ea|warningaction|errorvariable|ev|include|exclude|filter|stream|credential|newname|dest\w*)$/iu;
const GIT_VALUED = /^(?:-C|-c|--git-dir|--work-tree|--namespace)$/u;
const COMMIT_VALUED = /^(?:-[a-zA-Z]*[mFCct]|--(?:message|file|author|date|template|reuse-message|reedit-message|fixup|squash|trailer|cleanup|pathspec-from-file))$/u;

const names = (word) => word && !/[$`%]|;\(/u.test(word);
const has = (rest, ...flags) => rest.some((word) => flags.includes(word));

/** `git [-C d] <Befehl> …` gelesen: { verb, rest, dir }; null, wenn es kein Git ist. */
export function readGit(command) {
  const { program, words } = command;
  if (program !== "git") return null;
  let at = 1;
  while (at < words.length && words[at].startsWith("-")) at += GIT_VALUED.test(words[at]) ? 2 : 1;
  return { verb: words[at] ?? "", rest: words.slice(at + 1), dir: gitFolder(command) };
}

function fromGit({ verb, rest, dir }) {
  const plain = rest.filter((word) => !word.startsWith("-"));
  const after = rest.includes("--") ? rest.slice(rest.indexOf("--") + 1) : null;
  if (verb === "rm") return has(rest, "--cached", "-n", "--dry-run") ? [] : plain;
  if (verb === "mv") return has(rest, "-n", "--dry-run") ? [] : plain;
  if (verb === "apply") return has(rest, "--check", "--stat", "--numstat", "--summary", "--cached") && !has(rest, "--apply") ? [] : ["*"];
  // Ohne „--“ kann ein Wort ein Zweig sein; eine Datei ist es, wenn es sie gibt.
  if (verb === "checkout") return after ?? (has(rest, "-b", "-B", "--orphan", "--detach") ? [] : plain.filter((word) => names(word) && fs.existsSync(path.resolve(dir, nativePath(word)))));
  if (verb === "restore") return has(rest, "--staged", "-S") && !has(rest, "--worktree", "-W") ? [] : after ?? plain.filter((word) => !/^(?:-s|--source)$/u.test(rest[rest.indexOf(word) - 1] ?? ""));
  return [];
}

/** Die Dateien, die ein Aufruf aus `commands` löscht, verschiebt oder überschreibt, als ganze Pfade; ein Stern bleibt stehen. Was erst beim Lauf feststeht ($DATEI), fehlt. */
export function changedFiles(command) {
  const { program, words, cwd } = command;
  const git = readGit(command);
  let found = [];
  if (git) found = fromGit(git);
  else if (program === "patch") found = has(words, "--dry-run") ? [] : ["*"];
  else if (DELETES.has(program) || MOVES.has(program) || RENAMES.has(program)) {
    const plain = words.slice(1).filter((word, i) => !word.startsWith("-") && !VALUED.test(words[i])).flatMap((word) => word.split(","));
    const target = words.some((word) => /^-dest/iu.test(word));
    found = DELETES.has(program) ? plain : RENAMES.has(program) ? plain.slice(0, 1) : target ? plain : plain.slice(0, -1);
  }
  return found.filter(names).map((word) => path.resolve(git?.dir ?? cwd, nativePath(word)));
}

const inGit = (dir, ...args) => run("git", ["--no-optional-locks", "-C", dir, ...args], { timeoutMs: GIT_MS });

/** Der Ordner mit `.git` über `dir`, bei einer Arbeitskopie ihr eigener; null ohne Repo. */
export function workTree(dir) {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, ".git"))) return at;
    if (path.dirname(at) === at) return null;
  }
}

/** Ob Git diese Datei übergeht (node_modules, dist): Sie gehört nicht zum Projekt. */
export async function ignored(file) {
  // Ein ganzes Repo übergeht höchstens das Repo darüber; für sich selbst ist es das Projekt.
  if (fs.existsSync(path.join(file, ".git"))) return false;
  let dir = path.dirname(file);
  while (!isDirectory(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return (await inGit(dir, "check-ignore", "-q", "--", file)).code === 0;
}

/** Was Git in einer Arbeitskopie als geändert nennt: [{ staged, untracked, file }]; null, wenn es nicht rechtzeitig antwortet. */
export async function dirtyFiles(top, timeoutMs = GIT_MS) {
  const { code, stdout } = await run("git", ["--no-optional-locks", "-C", top, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { timeoutMs });
  // Ein Eintrag mit „/“ am Ende ist eine andere Arbeitskopie in diesem Ordner, keine Datei des Projekts.
  return code === 0 ? stdout.split("\0").filter((line) => line && !line.endsWith("/")).map((line) => ({ staged: !" ?!".includes(line[0]), untracked: line[0] === "?", file: path.join(top, line.slice(3)) })) : null;
}

/** Was die Commits einer Befehlszeile festhielten: [{ dir, files }]. Was `git add` davor in derselben Zeile vormerkt, zählt mit. */
export async function commits(list) {
  const found = [];
  const added = [];
  for (const command of list) {
    const git = readGit(command);
    const { verb, rest, dir } = git ?? {};
    const paths = (words) => words.filter(names).map((word) => path.resolve(dir, nativePath(word)));
    const plain = (valued) => rest.filter((word, i) => !word.startsWith("-") && !(valued?.test(rest[i - 1] ?? "") && i > 0));
    if (verb === "add" && !has(rest, "-n", "--dry-run")) added.push(...(plain().length ? paths(plain()) : has(rest, "-A", "--all", "-u", "--update") ? [workTree(dir)].filter(Boolean) : []));
    if (verb !== "commit" || has(rest, "--dry-run")) continue;
    const top = workTree(dir);
    const all = rest.some((word) => word === "--all" || /^-[a-ln-zA-Z]*a/u.test(word));
    const only = paths(plain(COMMIT_VALUED));
    const inside = (file, places) => places.some((place) => { const relative = path.relative(place, file); return !relative.startsWith("..") && !path.isAbsolute(relative); });
    const dirty = (top && await dirtyFiles(top)) || [];
    found.push({ dir, files: dirty.filter(({ staged, untracked, file }) => (only.length ? inside(file, only) : staged || (all && !untracked) || inside(file, added))).map(({ file }) => file) });
  }
  return found;
}
