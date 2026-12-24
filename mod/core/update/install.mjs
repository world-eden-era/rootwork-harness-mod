// Einrichten, Aktualisieren und Entfernen des Harness in einem Ordner, ohne Oberfläche und ohne Rückfrage. Ein zweiter Lauf ändert nichts. Aufgerufen wird das über install.mjs im Repo; das
// installierte Plugin bringt diese Datei mit, damit sich der Harness auch ohne Netz wieder entfernen lässt.
//   node install.mjs [install|status|doctor|update|uninstall] --target <Harness> [--projekt <Name>]… [--ohne-projekte] [--claude-ordner <Ordner>]… [--quelle <Repo>] [--zweig <Name>] [--json]
// Was angelegt wurde, steht in <Harness>/.rootwork-harness/install.json; nur das nimmt „uninstall“ (auch „--entfernen“) wieder weg. Einstellungen, Anmeldungen und Projekte bleiben.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "../lib/switches.mjs";
import { disableFolder, enableFolder, foldersOf, marketName, missingFolders } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { done, failed, HarnessError } from "../lib/result.mjs";
import { oldHarnessActive, projectsDir, runtimeDir } from "../lib/root.mjs";
import { readSettings, settingsFile, updateOwn } from "../lib/settings.mjs";
import { registerProject } from "../projects/commands.mjs";
import { configDirs, refresh, register, requireClaude, state, unregister } from "./claude.mjs";
import { DEFAULT_SOURCE, stateFile } from "./latest.mjs";
import { checkPlugin, freshDir, installedVersion, installFile, marketDir, placePlugin, pluginDir, previousDir } from "./place.mjs";
import { gitHooks, reposOf } from "./repos.mjs";
import { switchBack } from "../switch/switch.mjs";

// Die Fassung, zu der diese Datei gehört: mod/ im Repo oder das installierte Plugin.
const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL = ".claude/settings.local.json";
const EXCLUDED = [".rootwork-harness/", "runtime/", ".accounts/", ".secrets/", LOCAL, "user-projects/"];
const union = (...lists) => [...new Set(lists.flatMap((list) => list ?? []))];
const hookedRepos = (results) => results.filter((entry) => entry.installed?.length).map((entry) => entry.repo);
const hookNotes = (results) => results.flatMap((entry) => (entry.problem ? [entry.problem] : entry.foreign?.length ? [`In ${entry.repo} gibt es schon eigene Git-Hooks (${entry.foreign.join(", ")}); sie bleiben, und der Harness richtet diese dort nicht ein.`] : []));
const readRecord = (harness) => {
  try { return readJson(installFile(harness)); }
  catch (error) { throw new HarnessError(`${installFile(harness)} lässt sich nicht lesen: ${error.message}. Es wurde nichts geändert.`, "INSTALL_KAPUTT"); }
};

async function excludeFile(dir) {
  const asked = await run("git", ["-C", dir, "rev-parse", "--git-path", "info/exclude"], { timeoutMs: 15000 });
  return asked.code === 0 ? path.resolve(dir, asked.stdout.trim()) : null;
}

/** Nimmt im Harness-Ordner, wenn er ein Git-Repo ist, alles Eigene von Git aus, was noch nicht ausgenommen ist. Gibt die neuen Zeilen zurück. */
async function keepOutOfGit(harness) {
  if (!fs.existsSync(path.join(harness, ".git"))) return [];
  const missing = [];
  for (const entry of EXCLUDED) if ((await run("git", ["-C", harness, "check-ignore", "-q", "--no-index", entry], { timeoutMs: 15000 })).code === 1) missing.push(entry);
  const file = missing.length ? await excludeFile(harness) : null;
  if (!file) return [];
  const text = readText(file) ?? "";
  writeText(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`);
  return missing;
}

async function originOf(dir) {
  if (!fs.existsSync(path.join(dir, ".git"))) return null;
  const asked = await run("git", ["-C", dir, "remote", "get-url", "origin"], { timeoutMs: 15000 });
  // Nie mit Zugangsdaten in der Adresse festhalten.
  return asked.code === 0 ? asked.stdout.trim().replace(/^(https?:\/\/)[^/@]*@/u, "$1") : null;
}

const repoNames = (harness) => (isDirectory(projectsDir(harness)) ? fs.readdirSync(projectsDir(harness), { withFileTypes: true }) : [])
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && fs.existsSync(path.join(projectsDir(harness), entry.name, ".git"))).map((entry) => entry.name);

const context = (harness, env) => ({ harness, cwd: harness, env, pluginRoot: pluginDir(harness), version: installedVersion(harness), settings: readSettings(harness), session: null, project: null, person: true });

export async function install({ harness, env, projects = [], withProjects = true, claudeDirs = [], source = null, branch = null }) {
  // Zuerst alles prüfen, was fehlen kann, dann erst schreiben.
  const version = checkPlugin(SOURCE);
  if ((await run("git", ["--version"], { env })).code !== 0) throw new HarnessError("Git ist auf diesem Rechner nicht zu finden. Installiere Git und versuch es noch einmal.", "GIT_FEHLT");
  await requireClaude(env);
  const known = readRecord(harness);
  const record = { schema: 1, ...known };
  const steps = [];
  fs.mkdirSync(projectsDir(harness), { recursive: true });

  const placed = placePlugin(harness, SOURCE);
  if (placed.changed) steps.push(placed.before ? `Plugin erneuert (Version ${placed.version})` : `Plugin eingerichtet (Version ${placed.version})`);
  if (!isFile(settingsFile(harness))) {
    await updateOwn(harness, () => {});
    record.einstellungenAngelegt = true;
    steps.push("Einstellungen angelegt");
  }
  const excluded = await keepOutOfGit(harness);
  if (excluded.length) steps.push("Eigene Ordner von Git ausgenommen");

  // Jedes Repo unter user-projects wird einmal eingetragen; was jemand wieder ausgetragen hat, bleibt draußen.
  const wanted = union(projects, withProjects ? repoNames(harness) : []);
  const entered = [];
  for (const name of wanted) {
    if (readSettings(harness).projekte[name] || (!projects.includes(name) && record.projekte?.includes(name))) continue;
    await registerProject({ harness, cwd: harness }, name);
    entered.push(name);
  }
  if (entered.length) steps.push(`Projekte eingetragen: ${entered.join(", ")}`);

  const dirs = claudeDirs.length ? claudeDirs.map((dir) => path.resolve(dir)) : configDirs(harness, env);
  let registered = false;
  for (const dir of dirs) registered = (await register(harness, env, dir)) || registered;
  if (registered) steps.push("Bei Claude eingetragen");
  const notes = [];
  // Eine neuere Fassung über einer alten: Claude soll seinen Stand davon nachziehen.
  if (placed.changed && placed.before) for (const dir of dirs) await refresh(harness, env, dir).catch((error) => notes.push(error.message));
  const settings = readSettings(harness);
  const missing = await missingFolders(harness, settings);
  for (const folder of missing) await enableFolder(harness, folder);
  if (missing.length) steps.push("In Harness und Projekten eingeschaltet");

  const check = await state(harness, env, dirs[0]);
  if (!check.plugin || !check.eingeschaltet) throw new HarnessError("Claude meldet das Plugin im Harness-Ordner nicht als eingeschaltet. Lass „node install.mjs doctor“ nachsehen.", "NICHT_DA");
  const hooked = await gitHooks(context(harness, env), "install", reposOf(harness, settings));

  Object.assign(record, {
    version, marktplatz: marketName(harness),
    quelle: source ?? record.quelle ?? (await originOf(path.dirname(SOURCE))) ?? DEFAULT_SOURCE.repo,
    zweig: branch ?? record.zweig ?? DEFAULT_SOURCE.zweig,
    claude: union(record.claude, dirs),
    projekte: union(record.projekte, entered, wanted.filter((name) => settings.projekte[name])),
    ordner: union(record.ordner, await foldersOf(harness, settings)),
    gitAusnahmen: union(record.gitAusnahmen, excluded),
    hooks: union(record.hooks, hookedRepos(hooked)),
  });
  if (JSON.stringify(record) !== JSON.stringify(known)) writeJson(installFile(harness), record);
  const sentence = steps.length ? `Der Harness ist in ${harness} eingerichtet (Version ${version}). ${steps.join(". ")}.` : `Es war schon alles eingerichtet (Version ${version}). Nichts wurde geändert.`;
  return done(sentence, { harness, version, geaendert: steps.length > 0, schritte: steps, hinweise: [...notes, ...hookNotes(hooked)], alterHarness: oldHarnessActive(harness) });
}

/** Die Fassung neben dieser Datei einsetzen, ohne Projekte neu einzutragen. Ruft die Aktualisierung aus der frisch geholten Fassung auf. */
export async function refreshInstall({ harness, env }) {
  const record = readRecord(harness);
  if (!record) throw new HarnessError("Hier ist der Harness nicht eingerichtet, darum gibt es nichts zu aktualisieren.", "NICHT_EINGERICHTET");
  const placed = placePlugin(harness, SOURCE);
  const notes = [];
  for (const dir of record.claude ?? []) {
    // Die Dateien liegen schon; was Claude dabei nicht annimmt, holt ein späteres Einrichten nach.
    try { await register(harness, env, dir); await refresh(harness, env, dir); }
    catch (error) { notes.push(error.message); }
  }
  const hooked = await gitHooks(context(harness, env), "install", reposOf(harness, readSettings(harness)));
  writeJson(installFile(harness), { ...record, version: placed.version, hooks: union(record.hooks, hookedRepos(hooked)) });
  return done(`Der Harness ist auf Version ${placed.version}.`, { harness, version: placed.version, vorher: placed.before, geaendert: placed.changed, hinweise: [...notes, ...hookNotes(hooked)] });
}

export async function status({ harness, env }) {
  const record = readRecord(harness);
  if (!record) return done(`In ${harness} ist der Harness nicht eingerichtet.`, { harness, eingerichtet: false });
  const claude = [];
  for (const dir of record.claude ?? []) claude.push(isDirectory(dir) ? await state(harness, env, dir) : { ordner: dir, marktplatz: false, plugin: false, eingeschaltet: false, version: null });
  const version = installedVersion(harness);
  return done(`In ${harness} ist Version ${version ?? "unbekannt"} eingerichtet.`, { harness, eingerichtet: true, version, marktplatz: record.marktplatz, claude, alterHarness: oldHarnessActive(harness) });
}

export async function doctor({ harness, env }) {
  const found = await status({ harness, env });
  const problems = [];
  if (!found.daten.eingerichtet) problems.push("Der Harness ist nicht eingerichtet.");
  else {
    try { checkPlugin(pluginDir(harness)); } catch (error) { problems.push(error.message); }
    let settings = null;
    try { settings = readSettings(harness); } catch (error) { problems.push(error.message); }
    if (!isFile(settingsFile(harness))) problems.push("Die Einstellungen fehlen.");
    for (const row of found.daten.claude) if (!row.marktplatz || !row.plugin) problems.push(`Bei Claude fehlt der Eintrag im Ordner ${row.ordner}.`);
    const missing = settings ? await missingFolders(harness, settings) : [];
    if (missing.length) problems.push(`In ${missing.length} Ordnern ist das Plugin nicht eingeschaltet.`);
  }
  if (!problems.length) return done("Alles in Ordnung.", { ...found.daten, probleme: [] });
  return { ok: false, satz: `${problems.join(" ")} „node install.mjs install“ behebt das.`, code: "PROBLEME", daten: { ...found.daten, probleme: problems } };
}

/** Claude lässt beim Austragen eine leere Liste stehen: sie geht mit, und mit ihr eine Datei, in der sonst nichts steht. */
function tidy(file) {
  let own;
  try { own = readJson(file); } catch { return; }
  if (!own || (own.enabledPlugins && Object.keys(own.enabledPlugins).length)) return;
  delete own.enabledPlugins;
  if (Object.keys(own).length) writeJson(file, own);
  else fs.rmSync(file);
}

/** Die Zeile in jeder Kopie wegnehmen; die Ausnahme in Git erst, wenn keine Kopie des Repos die Datei mehr hat. */
async function disableEverywhere(harness, folders) {
  const excludes = new Map();
  for (const folder of folders.filter(isDirectory)) {
    const file = path.join(folder, ...LOCAL.split("/"));
    const had = isFile(file);
    disableFolder(harness, folder);
    if (had && isFile(file)) tidy(file);
    if (had && !isFile(file)) try { fs.rmdirSync(path.dirname(file)); } catch { /* nicht leer: es liegt noch anderes darin */ }
    const exclude = fs.existsSync(path.join(folder, ".git")) ? await excludeFile(folder) : null;
    if (!exclude) continue;
    const entry = excludes.get(comparable(exclude)) ?? { file: exclude, gone: false, kept: false };
    if (isFile(file)) entry.kept = true; else if (had) entry.gone = true;
    excludes.set(comparable(exclude), entry);
  }
  for (const { file, gone, kept } of excludes.values()) {
    const text = gone && !kept ? readText(file) : null;
    if (text !== null) writeText(file, text.split("\n").filter((line) => line.trim() !== LOCAL).join("\n"));
  }
}

export async function uninstall({ harness, env }) {
  const record = readRecord(harness);
  if (!record) return done(`In ${harness} ist der Harness nicht eingerichtet. Es wurde nichts entfernt.`, { harness, entfernt: false });
  const notes = [];
  const settings = readSettings(harness);
  const ctx = context(harness, env);
  // Sonst bliebe der Ordner ohne alten und ohne neuen Schutz.
  if ((await switchBack(ctx)).geaendert) notes.push("Die Aufrufe des alten Harness sind wieder eingesetzt.");
  await gitHooks(ctx, "remove", union(reposOf(harness, settings), (record.hooks ?? []).filter(isDirectory)));
  const folders = union(await foldersOf(harness, settings), record.ordner);
  for (const dir of record.claude ?? []) {
    try { await unregister(harness, env, dir); }
    catch (error) { notes.push(`Bei Claude blieb der Eintrag in ${dir}: ${error.message}`); }
  }
  await disableEverywhere(harness, folders);
  for (const target of [marketDir(harness), previousDir(harness), freshDir(harness), installFile(harness), stateFile(harness)]) fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
  // Leere Laufzeitordner gehen mit; wo Sitzungen oder Protokolle liegen, bleibt alles.
  const runtime = runtimeDir(harness);
  for (const dir of [path.join(runtime, "locks"), runtime, path.dirname(runtime)]) try { fs.rmdirSync(dir); } catch { /* nicht da oder nicht leer */ }
  return done(`Der Harness ist aus ${harness} entfernt. Einstellungen, Anmeldungen und Projekte sind noch da. ${notes.join(" ")}`.trim(), { harness, entfernt: true, hinweise: notes });
}

const SWITCHES = { target: "wert", json: "ja", projekt: "liste", "ohne-projekte": "ja", "claude-ordner": "liste", quelle: "wert", zweig: "wert", entfernen: "kann" };

export async function main(argv, env = process.env) {
  const commands = { install, status, doctor, update: refreshInstall, uninstall };
  try {
    const args = parseArgs(argv, SWITCHES, "Die Einrichtung");
    const command = args.entfernen ? "uninstall" : args._[0] ?? "install";
    if (Number(process.versions.node.split(".")[0]) < 20) throw new HarnessError("Der Harness braucht Node 20 oder neuer.", "NODE_ALT");
    if (!Object.hasOwn(commands, command)) throw new HarnessError(`„${command}“ gibt es nicht. Es gibt: ${Object.keys(commands).join(", ")}.`, "BEFEHL_UNBEKANNT");
    const target = typeof args.target === "string" ? args.target : typeof args.entfernen === "string" ? args.entfernen : null;
    if (!target) throw new HarnessError("Es fehlt, wo der Harness liegen soll (--target <Ordner>).", "ZIEL_FEHLT");
    return await commands[command]({
      harness: path.resolve(target), env, projects: args.projekt ?? [], withProjects: !args["ohne-projekte"], claudeDirs: args["claude-ordner"] ?? [],
      source: typeof args.quelle === "string" ? args.quelle : null, branch: typeof args.zweig === "string" ? args.zweig : null,
    });
  } catch (error) { return failed(error); }
}

export async function runCli(argv) {
  const result = await main(argv);
  if (argv.includes("--json")) process.stdout.write(`${JSON.stringify(result)}\n`);
  else (result.ok ? process.stdout : process.stderr).write(`${result.satz}\n`);
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await runCli(process.argv.slice(2));
