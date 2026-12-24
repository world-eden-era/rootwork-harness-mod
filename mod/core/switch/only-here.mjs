// Arbeit, die es nur in einem Ordner gibt: Commits, die auf keinem Server liegen, ungesicherte oder unbekannte Dateien, eigene Arbeitskopien und weggelegte Stände. Nur gelesen, nichts wird hochgeladen.
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory } from "../lib/files.mjs";
import { placesOf } from "./old.mjs";
import { KEEP, worktreesOf } from "./parts.mjs";

// Ohne die Sperrdatei von Git: Sonst stieße das Lesen mit einem laufenden Git zusammen.
const git = (dir, ...args) => run("git", ["--no-optional-locks", "-C", dir, ...args], { timeoutMs: 60000 });
const folders = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(dir, entry.name)); } catch { return []; } };
const isRepo = (dir) => fs.existsSync(path.join(dir, ".git"));

/** Ein Repo mit allen seinen Arbeitskopien; `without` sind Ordner ganz oben, die nicht zählen. null, wenn alles hochgeladen und gesichert ist. */
async function repoWork(repo, without = []) {
  const copies = await worktreesOf(repo);
  const places = [repo, ...copies.filter(isDirectory)];
  const states = await Promise.all(places.map((dir) => git(dir, "status", "--porcelain", "-z", "--untracked-files=all", "--", ".", ...(dir === repo ? without.map((name) => `:(exclude)${name}`) : []))));
  // Auch der Stand einer Arbeitskopie, die auf keinem Zweig steht, zählt.
  const heads = (await Promise.all(places.map((dir) => git(dir, "rev-parse", "--verify", "--quiet", "HEAD")))).filter((ran) => ran.code === 0).map((ran) => ran.stdout.trim());
  const [ahead, stash] = await Promise.all([
    heads.length ? git(repo, "rev-list", "--count", "--branches", ...new Set(heads), "--not", "--remotes") : { code: 0, stdout: "0" },
    git(repo, "stash", "list", "-z", "--format=%H"),
  ]);
  const failed = [...states, ahead].find((ran) => ran.code !== 0);
  if (failed) return { ordner: repo, problem: failed.missing ? "Git fehlt" : failed.stderr.trim().split("\n").pop() || "Git antwortet nicht" };
  // Bei einer Umbenennung folgt der alte Name als eigener Eintrag ohne Kennung; er zählt nicht mit.
  const files = states.reduce((sum, ran) => sum + ran.stdout.split("\0").filter((entry) => /^(?:[ MTADRCU?!]{2}) /u.test(entry)).length, 0);
  const found = { ordner: repo, commits: Number(ahead.stdout.trim()) || 0, dateien: files, arbeitskopien: copies.length, weggelegt: stash.code === 0 ? stash.stdout.split("\0").filter((entry) => entry.trim()).length : 0 };
  return found.commits || found.dateien || found.arbeitskopien || found.weggelegt ? found : null;
}

/**
 * Was es in diesem alten Harness nur hier gibt: [{ ordner, commits, dateien, arbeitskopien, weggelegt }], je Repo ein Eintrag; { ordner, problem }, wenn Git den Stand nicht nennen kann.
 * Liegt der alte Harness in einem eigenen Ordner, zählen seine Projekte mit; sonst gehören die Projekte schon zum neuen.
 */
export async function onlyHere(old) {
  const own = placesOf(old).filter(isRepo);
  const projects = ["daneben", "genannt"].includes(old.ort) ? folders(path.join(old.ordner, "user-projects")).filter(isRepo) : [];
  const unique = [...new Map([...own, ...projects].map((dir) => [comparable(dir), dir])).values()];
  return (await Promise.all(unique.map((dir) => repoWork(dir, own.includes(dir) ? KEEP : [])))).filter(Boolean);
}

const count = (number, one, many) => (number ? [`${number} ${number === 1 ? one : many}`] : []);
export const work = (entry) => (entry.problem ? `ließ sich nicht prüfen (${entry.problem})` : [
  ...count(entry.commits, "Commit, der auf keinem Server liegt", "Commits, die auf keinem Server liegen"),
  ...count(entry.dateien, "ungesicherte Datei", "ungesicherte Dateien"),
  ...count(entry.arbeitskopien, "eigene Arbeitskopie", "eigene Arbeitskopien"),
  ...count(entry.weggelegt, "weggelegter Stand (git stash)", "weggelegte Stände (git stash)"),
].join(", "));

/** Der Satz dazu, mit Anzahl und Ordner; null, wenn es nichts gibt. */
export function onlyHereSentence(found) {
  if (!found.length) return null;
  return `Im alten Harness liegt Arbeit, die es nur dort gibt: ${found.map((entry) => `${entry.ordner}: ${work(entry)}`).join("; ")}. Lösch den Ordner erst, wenn du sie gesichert hast oder nicht mehr brauchst.`;
}
