#!/usr/bin/env node
// Der eine Befehl des Harness: `harness <Bereich> <Befehl> [--schalter wert] [--json]`. Fenster, Sitzungen und Menschen benutzen denselben.
// Mit --json kommt genau eine Zeile { ok, satz, daten }, sonst der Satz als Text (und bei Listen die Zeilen, die der Bereich dafür nennt). Ausgang 0 bei Erfolg, 1 bei einem Fehler.
// Ein Bereich ist ein Modul core/<ordner>/commands.mjs mit `commands = { <befehl>: { hilfe, person?, run(ctx, args) } }`; geladen wird nur der gefragte.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isFile } from "./lib/files.mjs";
import { failed, HarnessError } from "./lib/result.mjs";
import { pluginRoot, projectOf, requireHarness, terminalCommand, version } from "./lib/root.mjs";
import { readSettings } from "./lib/settings.mjs";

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
  rechner: ["system", "Arbeitsspeicher messen"],
  repo: ["repo", "Stand des Repos und Hinweise"],
  modell: ["models", "Modelle, die zur Wahl stehen"],
  software: ["software", "super-board in einem Projekt einrichten"],
  aktualisierung: ["update", "Den Harness aktualisieren"],
  umstellung: ["switch", "Vom alten Harness umstellen und zurück"],
  fenster: ["window", "Die Daten des Fensters"],
};

/** `--name wert`, `--name=wert`, `--name` (true); alles andere ist eine Angabe ohne Namen. `--` beendet die Schalter, der Rest steht in `rest`. */
export function parseArgs(argv) {
  const args = { _: [], rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const part = argv[i];
    if (part === "--") { args.rest = argv.slice(i + 1); break; }
    const match = /^--([a-zäöüß][\wäöüß-]*)(?:=([\s\S]*))?$/iu.exec(part);
    if (!match) { args._.push(part); continue; }
    if (match[2] !== undefined) args[match[1]] = match[2];
    else if (i + 1 < argv.length && !/^--/u.test(argv[i + 1])) { args[match[1]] = argv[i + 1]; i += 1; }
    else args[match[1]] = true;
  }
  return args;
}

/** Was jeder Befehl bekommt. `person`: der Aufruf kommt aus dem Fenster oder aus dem Terminal eines Menschen, nicht aus einer Sitzung. */
export function context({ cwd = process.cwd(), env = process.env, args = {} } = {}) {
  const harness = requireHarness({ cwd, env });
  let settings = null;
  return {
    harness, cwd, env, pluginRoot, version: version(),
    session: typeof args.sitzung === "string" ? args.sitzung : env.CLAUDE_CODE_SESSION_ID ?? null,
    project: typeof args.projekt === "string" ? args.projekt : projectOf(harness, cwd),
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

export async function main(argv, { cwd, env } = {}) {
  const args = parseArgs(argv);
  const [area, command] = args._;
  try {
    if (!area || args.hilfe || args.help) return await help(AREAS[area] ? area : null);
    const commands = await loadArea(area);
    const entry = Object.hasOwn(commands, command ?? "") ? commands[command] : null;
    if (!entry) throw new HarnessError(`„${area} ${command ?? ""}“ gibt es nicht. Es gibt: ${Object.keys(commands).map((name) => `${area} ${name}`).join(", ")}.`, "BEFEHL_UNBEKANNT");
    const ctx = entry.ohneHarness ? { cwd, env, pluginRoot, version: version() } : context({ cwd, env, args });
    if (entry.person && !ctx.person) throw new HarnessError(`Das macht nur ein Mensch, in seinem eigenen Terminal: ${terminalCommand(argv.filter((word) => word !== "--json"))}`, "NUR_PERSON");
    return await entry.run(ctx, { ...args, _: args._.slice(2) });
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
