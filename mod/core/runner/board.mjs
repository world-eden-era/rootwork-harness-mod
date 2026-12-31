// Ob das Projekt so eingerichtet ist, dass super-board darin ohne offene Sitzung arbeiten kann: seine Programme und die Board-Datei, beide aus dem Repo des Projekts.
import fs from "node:fs";
import path from "node:path";
import { ausnahmenEintragen } from "../accounts/git.mjs";
import { isDirectory, isFile, readJson, writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { botIdentity, COPY, withMergeRule } from "../software/local.mjs";
import { VERSION_FILE } from "../software/super-board.mjs";

export const RUN_SCRIPT = ".claude/bin/super-board-run.sh";
export const STOP_SCRIPT = ".claude/bin/super-board-stop.sh";
const CONFIGS = ".claude/super-board/configs";
const RUN_COPY = `${COPY}-lauf`;
// Wie super-board selbst nach einem Workflow sucht, der beim Hochladen auf main losläuft; \u0085 zählt dort als Leerraum.
const PUSH_TO_MAIN = /on:[\s\u0085]*push:[\s\u0085]*branches:[^a-z]*main/u;

export const configFile = (dir, board) => path.join(dir, ...CONFIGS.split("/"), `${board}.json`);
export const missingPrograms = (dir) => [VERSION_FILE, RUN_SCRIPT, STOP_SCRIPT].filter((file) => !isFile(path.join(dir, file)));

/** Der Text einer Datei, wie super-board ihn durchsucht: UTF-16 mit Kennung wird gelesen, eine Datei mit Nullbytes zählt nicht. */
function searchable(file) {
  let data;
  try { data = fs.readFileSync(file); } catch { return ""; }
  const text = data[0] === 0xff && data[1] === 0xfe ? data.subarray(2).toString("utf16le")
    : data[0] === 0xfe && data[1] === 0xff ? Buffer.from(data.subarray(2, 2 + ((data.length - 2) & ~1))).swap16().toString("utf16le") : data.toString("utf8");
  return text.includes("\0") ? "" : text;
}

function pushesToMain(folder, rel = "") {
  let entries = [];
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return null; }
  for (const entry of entries.filter(({ name }) => !name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const found = entry.isDirectory() ? pushesToMain(path.join(folder, entry.name), `${rel}${entry.name}/`) : entry.isFile() && PUSH_TO_MAIN.test(searchable(path.join(folder, entry.name))) ? `${rel}${entry.name}` : null;
    if (found) return found;
  }
  return null;
}

/** Was beim Zusammenführen nach main von selbst live ginge; dann bricht super-board ab, solange kein Mensch zusammenführt. */
function goesLive(dir) {
  const service = ["vercel.json", "netlify.toml"].find((name) => isFile(path.join(dir, name)));
  if (service) return service;
  const workflows = path.join(dir, ".github", "workflows");
  const workflow = isDirectory(workflows) ? pushesToMain(workflows) : null;
  return workflow && `.github/workflows/${workflow}`;
}

const isObject = (entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry);
const shown = (entry) => (entry === undefined ? "es fehlt" : `es ist ${JSON.stringify(entry)}`);

/** Ob super-board-run.sh mit dieser Board-Datei starten darf, ohne dass ein Mensch zusammenführt. */
export const mayMergeAlone = (dir, config) => !((config.base_branch || "main") === "main" && goesLive(dir));

/** Die Board-Datei: { config, fehlt, probleme, hinweise }. Ein Problem heißt: Damit startet nichts. */
export function checkBoard(dir, board, { direkt = false, werte = {} } = {}) {
  const file = configFile(dir, board);
  if (!isFile(file)) return { config: null, fehlt: true, probleme: [], hinweise: [] };
  let config = null;
  try { config = readJson(file); } catch { /* unten */ }
  if (!isObject(config)) return { config: null, fehlt: false, probleme: ["Die Datei ist nicht lesbar."], hinweise: [] };
  const probleme = []; const hinweise = [];
  // Geprüft wird, womit der Lauf rechnet: die Datei mit den eingestellten Werten.
  const { worker_backend: backend, max_dispatches: dispatches, max_workers: workers, no_progress_cycles: cycles, base_branch: base, human_approves_merge: human } = { ...config, ...werte };
  if (backend !== "claude-p") probleme.push(`worker_backend muss "claude-p" sein (${shown(backend)}): Der andere Weg braucht eine offene Sitzung.`);
  if (!Number.isInteger(dispatches) || dispatches <= 0) probleme.push(`max_dispatches muss eine ganze Zahl über 0 sein (${shown(dispatches)}): Ohne Obergrenze startet kein Lauf.`);
  else if (dispatches < 4) hinweise.push(`max_dispatches ist ${dispatches}; eine Karte braucht mindestens vier Aufträge.`);
  if ((workers ?? null) !== null && (!Number.isInteger(workers) || workers < 1)) probleme.push(`max_workers muss eine ganze Zahl ab 1 sein (${shown(workers)}).`);
  if ((cycles ?? null) !== null && !Number.isFinite(cycles)) probleme.push(`no_progress_cycles muss eine Zahl sein (${shown(cycles)}).`);
  else if ((cycles ?? 6) < 24) hinweise.push("no_progress_cycles ist kleiner als 24; bei langsamen Karten endet ein Lauf zu früh.");
  // super-board liest diese Felder mit jq: null und false gelten als nicht angegeben.
  const live = (base || "main") === "main" ? goesLive(dir) : null;
  const open = (base || "main") === "main" && String(human || false) === "false";
  if (live && open) probleme.push(`human_approves_merge muss true sein: Was nach main zusammengeführt wird, ginge wegen ${live} von selbst live.`);
  else if (direkt) hinweise.push(live
    ? `Der Schalter für den Hauptzweig steht an, hier warten fertige Karten trotzdem: Wegen ${live} ginge jede Zusammenführung von selbst live, und dann startet super-board-run.sh nur, wenn ein Mensch zusammenführt.`
    : "Der Schalter für den Hauptzweig steht an: Geprüfte Karten werden ohne Rückfrage zusammengeführt.");
  else if (open) hinweise.push("human_approves_merge ist nicht true; zusammenführen nach main darf der Agent trotzdem nicht, fertige Karten warten dort auf einen Menschen.");
  return { config, fehlt: false, probleme, hinweise };
}

/** Sekunden zwischen zwei Blicken aufs Board; ohne Angabe nimmt super-board selbst 120. */
export const tickSeconds = (config) => (Number.isFinite(config?.tick_seconds) && config.tick_seconds > 0 ? config.tick_seconds : 120);

/**
 * Der Name, unter dem super-board dieses Board starten soll. Steht in der geteilten Datei ein anderer Agent, bekommt der Lauf eine eigene, nie eingecheckte Kopie mit dem Agentenkonto dieses
 * Harness und die eingestellten Werte, bei jedem Lauf frisch: So steht auf den Karten der Agent dieses Rechners, und eine Änderung am Board gilt sofort.
 */
export function boardForRun(dir, board, config, agent, direkt = false, werte = {}) {
  // Bei einem Projekt, das von main aus live geht, startet super-board-run.sh nur mit human_approves_merge; dort wartet die Zusammenführung auch bei „an“.
  const own = { ...withMergeRule(config, direkt && mayMergeAlone(dir, config)), ...werte };
  if (botIdentity(config).toLowerCase() === agent.toLowerCase() && JSON.stringify(own) === JSON.stringify(config)) return board;
  const file = configFile(dir, RUN_COPY);
  const kept = ausnahmenEintragen(dir, [`/${CONFIGS}/${RUN_COPY}.json`]);
  if (!kept.ok) throw new HarnessError(`Die eigene Board-Datei dieses Rechners lässt sich nicht von Git ausnehmen: ${kept.grund}`, "AUSNAHME");
  writeJson(file, { ...own, notifications: { ...config.notifications, bot_identity: agent } });
  return RUN_COPY;
}

export function requireBoard(dir, board, werte = {}) {
  const found = checkBoard(dir, board, { werte });
  const missing = missingPrograms(dir);
  if (missing.length) throw new HarnessError(`Im Projekt fehlt super-board (${missing.join(", ")}).`, "SUPER_BOARD_FEHLT");
  if (found.fehlt) throw new HarnessError(`Im Projekt fehlt die Board-Datei ${CONFIGS}/${board}.json.`, "BOARD_DATEI_FEHLT");
  if (found.probleme.length) throw new HarnessError(`Die Board-Datei ${CONFIGS}/${board}.json passt nicht. ${found.probleme.join(" ")}`, "BOARD_DATEI");
  return found.config;
}
