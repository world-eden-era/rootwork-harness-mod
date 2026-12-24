// Wo der Harness liegt und zu welchem Projekt ein Ordner gehört.
// Installiert liegt das Plugin in <Harness>/.rootwork-harness/plugin/rootwork-harness. Claude lädt es nur in Ordnern, in denen es eingeschaltet ist (enable.mjs); der Kern prüft trotzdem, dass
// der gefundene Harness auch der ist, zu dem dieses Plugin gehört, sonst schweigt er. Beim Entwickeln (claude --plugin-dir) erlaubt ROOTWORK_HARNESS_DEV=1 einen anderen Ort.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { comparable, isFile, isInside, readJson, readText } from "./files.mjs";
import { HarnessError } from "./result.mjs";
import { settingsFile } from "./settings.mjs";

export const PLUGIN_NAME = "rootwork-harness";
export const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const projectsDir = (harness) => path.join(harness, "user-projects");
export const runtimeDir = (harness) => path.join(harness, "runtime", "harness");
export const version = () => readJson(path.join(pluginRoot, ".claude-plugin", "plugin.json"))?.version ?? "unbekannt";

/**
 * Der Befehl `harness …`, wie ein Mensch ihn in seinem eigenen Terminal eingibt: Dort gibt es das Wort `harness` nicht, nur in Sitzungen. Gilt in PowerShell und Bash, aus jedem Ordner.
 * `words` sind die Wörter dahinter; was Leerzeichen enthält, kommt in Anführungszeichen.
 */
export const terminalCommand = (words) => [`node "${path.join(pluginRoot, "core", "cli.mjs").replaceAll("\\", "/")}"`, ...words.map((word) => (/^[\w.,:=/@+-]+$/u.test(word) ? word : `"${word.replaceAll('"', "'")}"`))].join(" ");
/** Schreibt in einer Anleitung für das eigene Terminal jeden vollständigen `harness konto …`-Befehl so aus. */
export const forTerminal = (line) => line.replace(/\bharness (?=konto (?:run|bind|uebernehmen|login \S+|anlegen \S+) --)/gu, `${terminalCommand([])} `);

/** Der Harness-Ordner, zu dem das Plugin an diesem Ort gehört, oder null (Quellordner beim Entwickeln). */
export function harnessOfPlugin(root = pluginRoot) {
  const market = path.dirname(root);
  const inner = path.dirname(market);
  return path.basename(market) === "plugin" && path.basename(inner) === ".rootwork-harness" ? path.dirname(inner) : null;
}

/** Der Harness, in dem `cwd` liegt, oder null: von `cwd` aufwärts der erste Ordner mit Einstellungen, der zu diesem Plugin gehört. */
export function findHarness({ cwd = process.cwd(), env = process.env, root = pluginRoot } = {}) {
  const own = harnessOfPlugin(root);
  const dev = env.ROOTWORK_HARNESS_DEV === "1";
  if (dev && env.ROOTWORK_HARNESS_DIR) return isFile(settingsFile(env.ROOTWORK_HARNESS_DIR)) ? path.resolve(env.ROOTWORK_HARNESS_DIR) : null;
  if (own && isInside(cwd, own)) return isFile(settingsFile(own)) ? own : null;
  if (!dev) return null;
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (isFile(settingsFile(dir))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

/** Wie findHarness, aber mit einem Satz für Menschen, wenn es keinen gibt. Ein Befehl des installierten Plugins gilt auch, wenn er von außerhalb aufgerufen wird. */
export function requireHarness(options = {}) {
  const found = findHarness(options) ?? (() => { const own = harnessOfPlugin(options.root); return own && isFile(settingsFile(own)) ? own : null; })();
  if (!found) throw new HarnessError("Dieser Ordner gehört zu keinem eingerichteten Harness.", "KEIN_HARNESS");
  return found;
}

/** Der Hauptordner des Git-Repos, in dem `dir` liegt (bei einer Arbeitskopie der des Repos, aus dem sie stammt), oder null. */
export function repoRoot(dir, stop = null) {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    const git = path.join(at, ".git");
    if (fs.existsSync(git)) {
      const pointer = isFile(git) ? /^gitdir:\s*(.+)$/mu.exec(readText(git) ?? "")?.[1]?.trim() : null;
      if (!pointer) return at;
      const main = /^(.*?)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/u.exec(path.resolve(at, pointer))?.[1];
      return main ?? at;
    }
    if ((stop && comparable(at) === comparable(stop)) || path.dirname(at) === at) return null;
  }
}

/** Zwei Dateien, die es nur beim alten Harness gibt. */
export const OLD_FILES = [".rootwork-harness.json", ".rootwork-harness.local.json"];

/** Ob der Ordner im Ordner eines anderen Harness liegt, alt oder neu: Dort gilt dessen Einrichtung, und dieser hier fasst ihn nicht an. */
export function inOtherHarness(harness, dir) {
  if (isInside(dir, harness)) return false;
  for (let at = path.dirname(path.resolve(dir)); path.dirname(at) !== at; at = path.dirname(at)) {
    if ([settingsFile(at), ...OLD_FILES.map((name) => path.join(at, name))].some(isFile)) return true;
  }
  return false;
}

/** Die Kennung des Projekts, in dem `cwd` liegt (der Ordnername des Repos), oder null für den Harness selbst. */
export function projectOf(harness, cwd) {
  const repo = repoRoot(cwd, harness);
  if (repo && comparable(repo) !== comparable(harness)) return path.basename(repo);
  const relative = path.relative(comparable(projectsDir(harness)), comparable(cwd));
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative) ? path.basename(path.join(projectsDir(harness), path.relative(path.resolve(projectsDir(harness)), path.resolve(cwd)).split(path.sep)[0])) : null;
}

/** Der Ordner eines bekannten Projekts: der eingetragene oder user-projects/<Kennung>. */
export const projectDir = (harness, settings, id) => settings.projekte[id]?.ordner ? path.resolve(harness, settings.projekte[id].ordner) : path.join(projectsDir(harness), id);

/** Der Hook des alten Harness, der dasselbe tut wie die Kartensperre: Solange er läuft, ruht sie. */
export const OLD_CARD_LOCK = "arbeitsweg-sperre.js";
const OLD_HOOKS = /[\\/]\.claude[\\/]((?:arbeitsweg-sperre|github-delete-guard|zugangsdaten-guard|prompt-form|freigabe-sperre)\.js)/u;
/**
 * Ob im Harness-Ordner noch die Hooks des alten Harness laufen; dann schweigen die Regeln des Plugins (Frage 37), seine Kartensperre nur, solange OLD_CARD_LOCK läuft. Was nach außen geht, prüft es trotzdem.
 * Ein Eintrag, dessen Skript es nicht mehr gibt, zählt nicht: Er tut nichts und darf nichts abschalten. `wanted`: nur dieses eine Skript zählt.
 */
export function oldHarnessActive(harness, wanted = null) {
  return ["settings.json", "settings.local.json"].some((name) => {
    let own = null;
    try { own = readJson(path.join(harness, ".claude", name)); } catch { return false; }
    return Object.values(own?.hooks ?? {}).flat().flatMap((group) => group?.hooks ?? []).some((hook) => {
      const script = OLD_HOOKS.exec(String(hook?.command ?? ""))?.[1];
      return Boolean(script) && (!wanted || script === wanted) && isFile(path.join(harness, ".claude", script));
    });
  });
}
