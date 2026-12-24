// Das Plugin je Ordner einschalten (Frage 35, gemessen am 21.12.2026): Eine Zeile `enabledPlugins` in <Ordner>/.claude/settings.local.json genügt, wenn Claude den Marktplatz kennt.
// Eingeschaltet sind der Harness-Ordner, jedes bekannte Projekt und jede seiner Arbeitskopien. Die Datei landet nie auf GitHub: Nimmt das Repo sie nicht schon aus, steht sie in info/exclude.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { run } from "./exec.mjs";
import { checkFiles, comparable, damageOf, isDirectory, isInside, readJson, readText, writeJson } from "./files.mjs";
import { HarnessError } from "./result.mjs";
import { inOtherHarness, PLUGIN_NAME, projectDir } from "./root.mjs";

const LOCAL = ".claude/settings.local.json";
// Ohne Anmeldung fragte Git in einer Sitzung über ein Fenster nach: erst der Helfer von Windows, dann sein eigenes, das die Git-Bash über SSH_ASKPASS nennt. Das zweite hält
// GIT_TERMINAL_PROMPT nicht auf, ein leeres GIT_ASKPASS schon (gemessen am 24.12.2026 in Bash und PowerShell). Für angeschlossene Konten antwortet gh, ohne zu fragen.
const NO_WINDOW = { GCM_INTERACTIVE: "never", GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "" };

/** Der Name des Marktplatzes dieses Harness: aus dem Ordnernamen und einer kurzen Prüfsumme des Pfads, damit zwei Harnesse mit gleichem Ordnernamen sich nicht treffen. */
export function marketName(harness) {
  const slug = path.basename(harness).toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 40) || "harness";
  return `${PLUGIN_NAME}-${slug}-${crypto.createHash("sha256").update(comparable(harness)).digest("hex").slice(0, 6)}`;
}
export const pluginKey = (harness) => `${PLUGIN_NAME}@${marketName(harness)}`;
/** Die eigene Einstellungsdatei von Claude in diesem Ordner. */
export const localFile = (dir) => path.join(dir, ...LOCAL.split("/"));

function readLocal(dir) {
  const damage = damageOf(localFile(dir));
  // Ob in einem anderen Ordner schon etwas geändert ist, weiß nur, wer aufruft; hier steht darum nur, was zu tun ist.
  if (damage) throw new HarnessError(`${damage} Repariere die Datei oder benenn sie um (der Harness legt dann eine neue an) und versuch es danach noch einmal.`, "LOKALE_EINSTELLUNG_KAPUTT");
  return readJson(localFile(dir)) ?? {};
}
/** Wirft, wenn sich das Plugin in einem dieser Ordner nicht ausschalten lässt. Wer dort etwas wegnimmt, fragt das vorher: Sonst bliebe das Plugin ohne den Git-Schutz zurück. */
export const checkFolders = (dirs) => checkFiles(dirs.map(localFile));
export function isEnabled(harness, dir) { try { return readLocal(dir).enabledPlugins?.[pluginKey(harness)] === true; } catch { return false; } }
/** Ob Git in den Sitzungen dieses Ordners kein Anmeldefenster öffnet. Was der Mensch dort selbst eingetragen hat, gilt. */
function isQuiet(dir) { try { return Object.keys(NO_WINDOW).every((name) => readLocal(dir).env?.[name] !== undefined); } catch { return false; } }

async function keepOutOfGit(dir) {
  const ignored = await run("git", ["-C", dir, "check-ignore", "-q", LOCAL], { timeoutMs: 15000 });
  if (ignored.code === 0 || ignored.code === 128 || ignored.missing) return; // schon ausgenommen, oder kein Git-Repo
  const where = await run("git", ["-C", dir, "rev-parse", "--git-path", "info/exclude"], { timeoutMs: 15000 });
  if (where.code !== 0) return;
  const file = path.resolve(dir, where.stdout.trim());
  const text = readText(file) ?? "";
  if (text.split(/\r?\n/u).includes(LOCAL)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${text && !text.endsWith("\n") ? "\n" : ""}${LOCAL}\n`);
}

export async function enableFolder(harness, dir) {
  if (!isDirectory(dir)) throw new HarnessError(`Den Ordner ${dir} gibt es nicht.`, "ORDNER_FEHLT");
  if (isEnabled(harness, dir) && isQuiet(dir)) return false;
  const own = readLocal(dir);
  await keepOutOfGit(dir);
  writeJson(localFile(dir), { ...own, env: { ...NO_WINDOW, ...own.env }, enabledPlugins: { ...own.enabledPlugins, [pluginKey(harness)]: true } });
  return true;
}

export function disableFolder(harness, dir) {
  const own = readLocal(dir);
  const { [pluginKey(harness)]: row, ...enabledPlugins } = own.enabledPlugins ?? {};
  const ours = Object.keys(NO_WINDOW).filter((name) => own.env?.[name] === NO_WINDOW[name]);
  if (row === undefined && !ours.length) return false;
  const next = { ...own, enabledPlugins, env: { ...own.env } };
  for (const name of ours) delete next.env[name];
  for (const name of ["enabledPlugins", "env"]) if (!Object.keys(next[name]).length) delete next[name];
  if (Object.keys(next).length) writeJson(localFile(dir), next); else fs.rmSync(localFile(dir), { force: true });
  return true;
}

const unique = (dirs) => [...new Map(dirs.map((dir) => [comparable(dir), dir])).values()];

/**
 * Der Ordner selbst und, wenn er ein eigenes Git hat, seine Arbeitskopien, soweit es sie gibt und sie nicht im Ordner eines anderen Harness liegen. Ohne eigenes Git nennte git die
 * Arbeitskopien des Repos darüber.
 */
export async function repoFolders(harness, dir) {
  if (!fs.existsSync(path.join(dir, ".git"))) return [dir];
  const list = await run("git", ["-C", dir, "worktree", "list", "--porcelain"], { timeoutMs: 15000 });
  const copies = list.code === 0 ? [...list.stdout.matchAll(/^worktree (.+)$/gmu)].map((match) => path.resolve(match[1].trim())) : [];
  return unique([dir, ...copies.filter((copy) => isDirectory(copy) && (isInside(copy, dir) || !inOtherHarness(harness, copy)))]);
}

/** Alle Ordner, in denen das Plugin eingeschaltet sein soll und die es gibt: Harness, bekannte Projekte, ihre Arbeitskopien. */
export async function foldersOf(harness, settings) {
  const roots = [harness, ...Object.keys(settings.projekte).map((id) => projectDir(harness, settings, id))].filter(isDirectory);
  return unique((await Promise.all(roots.map((dir) => repoFolders(harness, dir)))).flat());
}
/** Die Ordner davon, in denen noch etwas nachzuholen ist: das Plugin oder die Angaben gegen Anmeldefenster. */
export const missingFolders = async (harness, settings) => (await foldersOf(harness, settings)).filter((dir) => !isEnabled(harness, dir) || !isQuiet(dir));
