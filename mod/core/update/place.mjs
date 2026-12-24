// Das Plugin an seinen Platz bringen. <Harness>/.rootwork-harness/plugin ist der Marktplatz-Ordner. Die neue Fassung wird daneben fertig aufgebaut und erst dann getauscht,
// die vorige bleibt als plugin-vorher stehen: So liegt nie eine halbe Fassung da. Einrichten und Aktualisieren benutzen dasselbe.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { marketName } from "../lib/enable.mjs";
import { isDirectory, isFile, readJson, replaceFileSync, writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { PLUGIN_NAME } from "../lib/root.mjs";

const inHarness = (harness, name) => path.join(harness, ".rootwork-harness", name);
export const marketDir = (harness) => inHarness(harness, "plugin");
export const previousDir = (harness) => inHarness(harness, "plugin-vorher");
export const freshDir = (harness) => inHarness(harness, "plugin-neu");
export const pluginDir = (harness) => path.join(marketDir(harness), PLUGIN_NAME);
export const installFile = (harness) => inHarness(harness, "install.json");
/** Was vom neuen Harness gerade in .rootwork-harness liegt; den Ordner teilt er sich mit dem alten. */
export const ownFiles = (harness) => ["install.json", "plugin", "plugin-vorher", "plugin-neu", "settings.json", "register.json", "umstellung"].filter((name) => fs.existsSync(inHarness(harness, name)));

const REQUIRED = [[".claude-plugin", "plugin.json"], ["core", "cli.mjs"], ["core", "hook.mjs"], ["hooks", "hooks.json"]];
/** Was nicht in eine Installation gehört: die Tests des Plugins und die Typen, die Claude beim Entwickeln erzeugt. */
const skipped = (relative) => { const [first, second] = relative.split(path.sep); return first === "tests" || (first === ".claude-plugin" && second === "types"); };

/** Die Version der Fassung in `dir`; wirft, wenn dort nicht der ganze Harness liegt. */
export function checkPlugin(dir) {
  const missing = REQUIRED.filter((parts) => !isFile(path.join(dir, ...parts)));
  let manifest = null;
  try { manifest = readJson(path.join(dir, ".claude-plugin", "plugin.json")); } catch { /* gleich unten gemeldet */ }
  if (missing.length || manifest?.name !== PLUGIN_NAME || !manifest.version) {
    throw new HarnessError(`In ${dir} liegt keine vollständige Fassung des Harness${missing.length ? ` (es fehlt ${missing.map((parts) => parts.join("/")).join(", ")})` : ""}.`, "FASSUNG_UNVOLLSTAENDIG");
  }
  return String(manifest.version);
}

export function installedVersion(harness) {
  try { return checkPlugin(pluginDir(harness)); } catch { return null; }
}

const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  const relative = path.relative(base, file);
  if (skipped(relative)) return [];
  return entry.isDirectory() ? files(file, base) : [relative];
});

/** Eine Prüfsumme über alle Dateien einer Fassung: gleich heißt, es gibt nichts zu tun. Zeilenenden zählen nicht, Git stellt sie je Rechner anders ein. */
export function fingerprint(dir) {
  const hash = crypto.createHash("sha256");
  for (const name of files(dir).sort()) hash.update(`${name.split(path.sep).join("/")}\0`).update(fs.readFileSync(path.join(dir, name)).toString("latin1").replaceAll("\r\n", "\n"), "latin1").update("\0");
  return hash.digest("hex");
}

const marketplace = (harness) => ({ name: marketName(harness), owner: { name: "Rootwork Harness" }, plugins: [{ name: PLUGIN_NAME, source: `./${PLUGIN_NAME}` }] });

/** Bringt die Fassung aus `source` (ein Ordner wie mod/) in den Harness. Ändert nichts, wenn dort schon genau diese liegt. */
export function placePlugin(harness, source) {
  const version = checkPlugin(source);
  const target = pluginDir(harness);
  const before = installedVersion(harness);
  let changed = false;
  if (!isDirectory(target) || fingerprint(source) !== fingerprint(target)) {
    const fresh = freshDir(harness);
    fs.rmSync(fresh, { recursive: true, force: true });
    fs.cpSync(source, fresh, { recursive: true, filter: (from) => !skipped(path.relative(source, from)) });
    fs.rmSync(previousDir(harness), { recursive: true, force: true });
    fs.mkdirSync(marketDir(harness), { recursive: true });
    if (isDirectory(target)) replaceFileSync(target, previousDir(harness));
    try { replaceFileSync(fresh, target); }
    catch (error) {
      if (isDirectory(previousDir(harness))) replaceFileSync(previousDir(harness), target);
      throw new HarnessError(`Die neue Fassung ließ sich nicht an ihren Platz setzen (${error.message}). Die bisherige bleibt.`, "TAUSCH");
    }
    changed = true;
  }
  const manifest = path.join(marketDir(harness), ".claude-plugin", "marketplace.json");
  const wanted = marketplace(harness);
  if (!isFile(manifest) || JSON.stringify(readJson(manifest)) !== JSON.stringify(wanted)) { writeJson(manifest, wanted); changed = true; }
  return { changed, version, before };
}
