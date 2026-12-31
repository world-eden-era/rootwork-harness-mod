// Was je Rechner gilt: das Agentenkonto und wie viele Karten zugleich laufen. super-board liest beides aus der Board-Datei, die alle Rechner teilen; darum bekommt dieser Rechner
// eine nicht versionierte Kopie, auf die „active“ zeigt (wie lokale-konfig.mjs und ram-floor.mjs des alten Harness). Die Versionsgeschichte bleibt sauber.
import fs from "node:fs";
import path from "node:path";
import { SUPER_BOARD } from "../lib/defaults.mjs";
import { run } from "../lib/exec.mjs";
import { isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { effective, value } from "../lib/settings.mjs";

export const COPY = "rootwork-lokal";
/** Die Kopien, die je Sitzung für ihren Lauf entstehen (runCopy). */
const RUNS = `${COPY}-sitzung-`;
const BOARD = ".claude/super-board";
/** Hier legt Python ab, was es aus den Skripten von super-board übersetzt: nie Arbeit, die jemand sichern müsste. */
const CACHE = ".claude/bin/__pycache__";
const SHORTCUTS = { name: "ponytail-debt", kind: "cli", target: "node .claude/bin/rootwork-shortcuts.mjs" };

/** Der Auftragszweig, auf dem der Ordner steht, oder null. */
export const orderBranch = async (dir) => /^auftrag\/karte-\d+$/u.exec((await run("git", ["-C", dir, "symbolic-ref", "--short", "-q", "HEAD"])).stdout.trim())?.[0] ?? null;

const activeSlug = (dir) => (readText(path.join(dir, BOARD, "active")) ?? "").trim().replace(/\.json$/u, "");

/** Die geteilte Board-Datei von super-board: die, auf die „active“ zeigt, sonst die einzige. Nie raten. */
export function boardFile(dir) {
  const folder = path.join(dir, BOARD, "configs");
  let slugs = [];
  try { slugs = fs.readdirSync(folder).filter((name) => name.endsWith(".json") && !name.startsWith(COPY)).map((name) => name.slice(0, -5)); } catch { return null; }
  const active = activeSlug(dir);
  const slug = slugs.includes(active) ? active : slugs.length === 1 ? slugs[0] : null;
  return slug ? { slug, file: path.join(folder, `${slug}.json`), config: readJson(path.join(folder, `${slug}.json`)) } : null;
}

export const botIdentity = (config) => String(config?.notifications?.bot_identity ?? config?.bot_identity ?? "").trim();

/** Trägt Dateien und Ordner in .git/info/exclude ein und liefert die neuen Zeilen. */
export async function exclude(dir, files) {
  const git = async (argument) => (await run("git", ["-C", dir, "rev-parse", argument])).stdout.trim();
  const file = path.resolve(dir, await git("--git-common-dir"), "info", "exclude");
  const prefix = await git("--show-prefix");
  const text = readText(file) ?? "";
  const added = files.map((entry) => `/${prefix}${entry}`).filter((line) => !text.split(/\r?\n/u).includes(line));
  if (added.length) writeText(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${added.join("\n")}\n`);
  return added;
}

export async function unexclude(dir, lines) {
  if (!lines.length) return;
  const common = (await run("git", ["-C", dir, "rev-parse", "--git-common-dir"])).stdout.trim();
  const file = path.resolve(dir, common, "info", "exclude");
  const text = readText(file);
  if (text !== null) writeText(file, text.split("\n").filter((line) => !lines.includes(line.trimEnd())).join("\n"));
}

/** Nach einer Grenze von GitHub senkt super-board die Zahl selbst (super-board-throttle.sh); dabei bleibt es, bis der Mensch die Einstellung ändert. */
function width(copy, gleichzeitig) {
  const now = isFile(copy) ? readJson(copy) : null;
  return now?.rootwork?.gleichzeitig === gleichzeitig && now.max_workers > 0 ? Math.min(now.max_workers, gleichzeitig) : gleichzeitig;
}

/** Nimmt weg, was nur dieser Rechner bekommen hat. */
export function removeLocal(dir) {
  let runs = [];
  try { runs = fs.readdirSync(path.join(dir, BOARD, "configs")).filter((name) => name.startsWith(RUNS)).map((name) => `${BOARD}/configs/${name}`); } catch { /* keine Board-Dateien */ }
  [...runs, `${BOARD}/configs/${COPY}.json`, `${BOARD}/agentenkonten.json`, CACHE].forEach((name) => fs.rmSync(path.join(dir, name), { recursive: true, force: true }));
}

const copyFile = (dir) => path.join(dir, BOARD, "configs", `${COPY}.json`);

/**
 * Die Board-Werte, mit denen ein Lauf zusammenführt (Schalter „nachMain“). An: Was geprüft ist, führt der Prüfer selbst zusammen, auch wo super-board sonst auf den Menschen wartet (Geld, Anmeldung,
 * Tabellen, Größe, live ab main). Aus: Jede Zusammenführung wartet; eine Datei, die das schon tut, bleibt wie sie ist. Prüfbefehle und Migrationen bleiben immer, wie sie sind; was an einer Datenbank zu tun ist, gehört zu einem anderen Schalter.
 */
export function withMergeRule(config, direkt) {
  if (!direkt) return config.human_approves_merge === true || config.merge_policy?.default === "human" ? config : { ...config, merge_policy: { ...config.merge_policy, default: "human" } };
  return { ...config, human_approves_merge: false, merge_policy: { ...config.merge_policy, default: "auto", auto_max_lines: 0, always_human: {}, allow_auto_on_production: true } };
}

/** Was aus den Einstellungen in die Board-Datei geht, unter deren Namen: was am Ziel für jedes Feld von SUPER_BOARD gilt und die Runden bis zur Rückfrage als rebuild_cap. Die Datei hat dabei kein Wort mitzureden. */
export function boardValues(settings, target) {
  const values = Object.entries(SUPER_BOARD).map(([feld, key]) => [key, effective(settings, target, feld).wert]);
  return { ...Object.fromEntries(values), rebuild_cap: value(settings, "board.runden") };
}

/**
 * Die Board-Datei eines Laufs: eine nie eingecheckte Kopie der genannten mit der Regel zum Zusammenführen und den eingestellten Werten, je Sitzung eine. So stören sich zwei Sitzungen mit verschiedenen Einstellungen nicht, und ein
 * fortgesetzter Lauf findet denselben Namen wieder. Liefert ihren Pfad im Projekt, null, wenn die genannte nicht lesbar ist.
 */
export async function runCopy(dir, { configPath, session, direkt, werte = {} }) {
  const named = path.resolve(dir, configPath);
  // Nennt der Aufruf schon eine Kopie dieses Rechners, gilt wieder deren Vorlage: die frische Kopie, auf die „active“ zeigt.
  const source = path.basename(named).startsWith(COPY) && isFile(copyFile(dir)) ? copyFile(dir) : named;
  let config = null;
  try { config = isFile(source) ? readJson(source) : null; } catch { /* dann bricht super-board selbst ab */ }
  if (!config) return null;
  // Steht der Ordner auf einem Auftragszweig, ist er für diesen Lauf base_branch: Die Karten bauen von ihm, und in ihn führt der Prüfer ohne Rückfrage zusammen.
  const zweig = await orderBranch(dir);
  const own = zweig ? { ...config, base_branch: zweig } : config;
  const merge = zweig ? true : typeof direkt === "function" ? direkt(own) : direkt;
  const file = `${BOARD}/configs/${RUNS}${String(session ?? "").replace(/[^A-Za-z0-9-]/gu, "").slice(0, 8) || "ohne"}.json`;
  writeJson(path.join(dir, file), { ...withMergeRule(own, merge), ...werte });
  await exclude(dir, [`${BOARD}/configs/${RUNS}*.json`]);
  return file;
}

/** Womit super-board auf diesem Rechner wirklich rechnet: { agent, gleichzeitig, eingestellt }; null, solange es die Kopie nicht gibt. `eingestellt` ist die Zahl, aus der seine entstand. */
export function localValues(dir) {
  const copy = isFile(copyFile(dir)) ? readJson(copyFile(dir)) : null;
  return copy && { agent: botIdentity(copy), gleichzeitig: copy.max_workers, eingestellt: copy.rootwork?.gleichzeitig ?? null };
}

/** Die Quelle für /super-collect in die geteilte Board-Datei. */
export function addSource(dir) {
  const board = boardFile(dir);
  if (!board || !isFile(path.join(dir, ".claude", "bin", "rootwork-shortcuts.mjs"))) return;
  const collect = board.config.collect ??= {};
  if ((collect.custom ?? []).some((source) => source.name === SHORTCUTS.name)) return;
  collect.custom = [...collect.custom ?? [], SHORTCUTS];
  collect.sources = [...new Set([...collect.sources ?? [], SHORTCUTS.name])];
  writeJson(board.file, board.config);
}

/** Das Agentenkonto, die Zahl gleichzeitiger Karten und die eingestellten Werte des Projekts in die Kopie dieses Rechners; das Konto auch in die Liste für das Freigabe-Skript. Die geteilte Board-Datei bleibt, wie sie ist. */
export async function applyLocal(dir, { agent, gleichzeitig, werte = {} }) {
  const board = boardFile(dir);
  // Den Halt nach einem Lesefehler schreibt super-board selbst (super-board-github-read.py). Er gilt nur hier, und unversioniert machte er den Ordner für den nächsten Lauf unsauber.
  const ignored = [`${BOARD}/github-halt*.json`, `${CACHE}/`];
  if (board) {
    const copy = copyFile(dir);
    const own = { max_workers: width(copy, gleichzeitig), rootwork: { gleichzeitig }, notifications: { ...board.config.notifications, bot_identity: agent || botIdentity(board.config) || null } };
    const text = `${JSON.stringify({ ...board.config, ...werte, ...own }, null, 2)}\n`;
    if (readText(copy) !== text) writeText(copy, text);
    if (activeSlug(dir) !== COPY) writeText(path.join(dir, BOARD, "active"), COPY);
    ignored.push(`${BOARD}/configs/${COPY}.json`, `${BOARD}/configs/${RUNS}*.json`, `${BOARD}/active`);
  }
  if (agent) {
    const list = path.join(dir, BOARD, "agentenkonten.json");
    const text = `${JSON.stringify({ version: 1, konten: [agent], muster: "(^|[-_.])agent($|[-_.])" }, null, 2)}\n`;
    if (readText(list) !== text) writeText(list, text);
    ignored.push(`${BOARD}/agentenkonten.json`);
  }
  return exclude(dir, ignored);
}
