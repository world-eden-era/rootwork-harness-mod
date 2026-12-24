#!/usr/bin/env node
// Der eine Befehl des Harness: `harness <Bereich> <Befehl> [--schalter wert] [--json]`. Fenster, Sitzungen und Menschen benutzen denselben.
// Mit --json kommt genau eine Zeile { ok, satz, daten }, sonst der Satz als Text (und bei Listen die Zeilen, die der Bereich dafür nennt). Ausgang 0 bei Erfolg, 1 bei einem Fehler.
// Ein Bereich ist ein Modul core/<ordner>/commands.mjs mit `commands = { <befehl>: { hilfe, person?, run(ctx, args) } }`; geladen wird nur der gefragte.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isFile } from "./lib/files.mjs";
import { spelled } from "./lib/projects.mjs";
import { failed, HarnessError } from "./lib/result.mjs";
import { pluginRoot, projectOf, requireHarness, terminalCommand, version } from "./lib/root.mjs";
import { readSettings } from "./lib/settings.mjs";
import { GLOBAL, parseArgs, splitCommand, switchesOf } from "./lib/switches.mjs";

export { parseArgs };

export const AREAS = {
  einstellung: ["settings", "Einstellungen zeigen und ändern"],
  projekt: ["projects", "Projekte des Harness"],
  karte: ["cards", "Karten auf GitHub: anlegen, abhaken, verschieben, abschließen"],
  sitzung: ["sessions", "Welche Sitzung an welcher Karte arbeitet"],
  import: ["importer", "Ein Projekt importieren"],
  roadmap: ["roadmap", "Die Roadmap-Seite bauen"],
  konto: ["accounts", "Konten: Stand, Anmeldung, einen Befehl unter einem Konto starten"],
  profil: ["profiles", "Zugangs-Profile"],
  lesen: ["privacy", "Geschützte Daten über die Anmeldung der Firma lesen lassen"],
  rechner: ["system", "Arbeitsspeicher messen, Harness prüfen und Anmeldungen anschließen"],
  repo: ["repo", "Stand des Repos und Hinweise"],
  modell: ["models", "Modelle, die zur Wahl stehen"],
  software: ["software", "super-board in einem Projekt einrichten"],
  aktualisierung: ["update", "Den Harness aktualisieren"],
  umstellung: ["switch", "Vom alten Harness umstellen und zurück"],
  fenster: ["window", "Die Daten des Fensters"],
  runner: ["runner", "Den Agenten auf einem Firmenrechner einrichten und starten"],
};

/** Was jeder Befehl bekommt. `person`: der Aufruf kommt aus dem Fenster oder aus dem Terminal eines Menschen, nicht aus einer Sitzung. */
/** Ein Projekt heißt, wie es eingetragen ist, auch wenn es jemand anders groß oder klein schreibt; ein unbekannter Name bleibt, wie er ist. */
function registered(harness, name) {
  try { return spelled({ harness, settings: readSettings(harness) }, name) ?? name; } catch { return name; /* Kaputte Einstellungen melden sich dort, wo sie gebraucht werden. */ }
}

export function context({ cwd = process.cwd(), env = process.env, args = {} } = {}) {
  const harness = requireHarness({ cwd, env });
  const session = typeof args.sitzung === "string" ? args.sitzung : env.CLAUDE_CODE_SESSION_ID ?? null;
  let settings = null;
  let project = typeof args.projekt === "string" ? args.projekt : undefined;
  return {
    harness, cwd, env, pluginRoot, version: version(), session,
    // Welcher Agent der Sitzung den Befehl gibt; das trägt der Harness selbst ein (sessions/pre-tool.mjs), leer heißt: die Sitzung selbst.
    agent: env.ROOTWORK_HARNESS_AGENT || null, agentType: env.ROOTWORK_HARNESS_AGENT_TYP || null,
    // Das genannte Projekt, sonst das des Ordners, sonst das, das für die Sitzung gewählt ist. Kaputte Einstellungen melden sich dort, wo sie gebraucht werden.
    get project() {
      if (project !== undefined) return project;
      const here = projectOf(harness, cwd);
      if (here || !session) return here;
      try { return this.settings.sitzungen[session]?.projekt ?? null; } catch { return null; }
    },
    set project(id) { project = id; },
    person: env.ROOTWORK_HARNESS_FENSTER === "1" || !env.CLAUDECODE,
    get settings() { settings ??= readSettings(harness); return settings; },
    reload() { settings = null; return this.settings; },
  };
}

const areaFile = (area) => path.join(pluginRoot, "core", AREAS[area][0], "commands.mjs");
export async function loadArea(area) {
  if (!AREAS[area]) throw new HarnessError(`Den Bereich „${area}“ gibt es nicht. Es gibt: ${Object.keys(AREAS).join(", ")}.`, "BEREICH_UNBEKANNT");
  if (!isFile(areaFile(area))) throw new HarnessError(`Der Bereich „${area}“ fehlt in dieser Fassung des Harness.`, "BEREICH_FEHLT");
  return (await import(pathToFileURL(areaFile(area)).href)).commands;
}

async function help(area) {
  const lines = [];
  for (const [name, [, text]] of Object.entries(AREAS)) {
    if (area && name !== area) continue;
    if (!isFile(areaFile(name))) continue;
    lines.push(`${name}: ${text}`);
    for (const [command, entry] of Object.entries(await loadArea(name))) lines.push(`  harness ${name} ${command}${entry.hilfe ? `  ${entry.hilfe}` : ""}`);
  }
  return { ok: true, satz: lines.join("\n") };
}

/** Führt einen Befehl aus und wirft bei einem Fehler. `adapt` ändert den Kontext vor dem Lauf (die Tests setzen dort ihr Ersatz-GitHub ein). */
export async function execute(argv, { cwd, env, adapt = (ctx) => ctx } = {}) {
  const { area, command, line } = splitCommand(argv);
  const cut = line.indexOf("--");
  if (!area || (cut < 0 ? line : line.slice(0, cut)).some((part) => part === "--hilfe" || part === "--help")) return help(AREAS[area] ? area : null);
  const commands = await loadArea(area);
  const entry = Object.hasOwn(commands, command ?? "") ? commands[command] : null;
  if (!entry) throw new HarnessError(`„${area} ${command ?? ""}“ gibt es nicht. Es gibt: ${Object.keys(commands).map((name) => `${area} ${name}`).join(", ")}.`, "BEFEHL_UNBEKANNT");
  const args = parseArgs(line, { ...GLOBAL, ...switchesOf(entry.hilfe) }, `„${area} ${command}“`);
  if (typeof args.projekt === "string" && !entry.ohneHarness) args.projekt = registered(requireHarness({ cwd, env }), args.projekt);
  const ctx = entry.ohneHarness ? { cwd, env, pluginRoot, version: version() } : adapt(context({ cwd, env, args }));
  if (entry.person && !ctx.person) throw new HarnessError(`Das macht nur ein Mensch, in seinem eigenen Terminal: ${terminalCommand(argv.filter((word) => word !== "--json"))}`, "NUR_PERSON");
  return entry.run(ctx, args);
}

export async function main(argv, { cwd, env } = {}) {
  try {
    return await execute(argv, { cwd, env });
  } catch (error) {
    if (!(error instanceof HarnessError) && (env ?? process.env).ROOTWORK_HARNESS_DEV === "1") process.stderr.write(`${error?.stack ?? error}\n`);
    return failed(error);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const argv = process.argv.slice(2);
  const result = await main(argv);
  const cut = argv.indexOf("--");
  const asJson = (cut === -1 ? argv : argv.slice(0, cut)).includes("--json");
  if (asJson) process.stdout.write(`${JSON.stringify(result)}\n`);
  else (result.ok ? process.stdout : process.stderr).write(`${[result.satz, result.text].filter(Boolean).join("\n")}\n`);
  process.exitCode = result.ok ? result.ausgang ?? 0 : 1;
}
