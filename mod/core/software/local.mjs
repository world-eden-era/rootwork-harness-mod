// Was je Rechner gilt: das Agentenkonto. super-board liest es aus der Board-Datei, die alle Rechner teilen; darum bekommt dieser Rechner eine nicht
// versionierte Kopie, auf die „active“ zeigt (wie lokale-konfig.mjs und ram-floor.mjs des alten Harness). Die Versionsgeschichte bleibt sauber.
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";

export const COPY = "rootwork-lokal";
const BOARD = ".claude/super-board";
const SHORTCUTS = { name: "ponytail-debt", kind: "cli", target: "node .claude/bin/rootwork-shortcuts.mjs" };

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

/** Trägt Dateien in .git/info/exclude ein und liefert die neuen Zeilen. */
async function exclude(dir, files) {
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

/** Die Quelle für /super-collect in die Board-Datei, das Agentenkonto in die Kopie dieses Rechners und in die Liste für das Freigabe-Skript. */
export async function applyLocal(dir, agent) {
  const board = boardFile(dir);
  if (board && isFile(path.join(dir, ".claude", "bin", "rootwork-shortcuts.mjs"))) {
    const collect = board.config.collect ??= {};
    if (!(collect.custom ?? []).some((source) => source.name === SHORTCUTS.name)) {
      collect.custom = [...collect.custom ?? [], SHORTCUTS];
      collect.sources = [...new Set([...collect.sources ?? [], SHORTCUTS.name])];
      writeJson(board.file, board.config);
    }
  }
  const ignored = [];
  if (board) {
    const copy = path.join(dir, BOARD, "configs", `${COPY}.json`);
    if (agent && agent.toLowerCase() !== botIdentity(board.config).toLowerCase()) {
      const text = `${JSON.stringify({ ...board.config, notifications: { ...board.config.notifications, bot_identity: agent } }, null, 2)}\n`;
      if (readText(copy) !== text) writeText(copy, text);
      if (activeSlug(dir) !== COPY) writeText(path.join(dir, BOARD, "active"), COPY);
      ignored.push(`${BOARD}/configs/${COPY}.json`, `${BOARD}/active`);
    } else if (activeSlug(dir) === COPY) writeText(path.join(dir, BOARD, "active"), board.slug);
  }
  if (agent) {
    const list = path.join(dir, BOARD, "agentenkonten.json");
    const text = `${JSON.stringify({ version: 1, konten: [agent], muster: "(^|[-_.])agent($|[-_.])" }, null, 2)}\n`;
    if (readText(list) !== text) writeText(list, text);
    ignored.push(`${BOARD}/agentenkonten.json`);
  }
  return ignored.length ? exclude(dir, ignored) : [];
}
