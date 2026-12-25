// Einrichten, Aktualisieren und Entfernen des Harness in einem Ordner, ohne Oberfläche und ohne Rückfrage. Ein zweiter Lauf ändert nichts. Aufgerufen wird das über install.mjs im Repo; das
// installierte Plugin bringt diese Datei mit, damit sich der Harness auch ohne Netz wieder entfernen lässt.
//   node install.mjs [install|status|doctor|update|uninstall] --target <Harness> [--projekt <Name>]… [--ohne-projekte] [--claude-ordner <Ordner>]… [--quelle <Repo>] [--zweig <Name>] [--auch-aelter] [--json]
//     dazu beim Einrichten, was sich nicht selbst finden lässt: [--konto <Name>] [--git-name <Name>] [--git-email <Adresse>] [--rootwork <Adresse>] [--roadmap <Adresse>] [--agentenkonto <GitHub-Name>] [--aus <alter Harness>]
// Einrichten und Aktualisieren enden gleich: vorhandene Anmeldungen anschließen (system/connect.mjs) und nachsehen, was noch fehlt (system/check.mjs); das steht in `fehlt`.
// Was angelegt wurde, steht in <Harness>/.rootwork-harness/install.json; nur das nimmt „uninstall“ (auch „--entfernen“) wieder weg. Einstellungen, Anmeldungen und Projekte bleiben.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "../lib/switches.mjs";
import { checkFolders, disableFolder, enableFolder, foldersOf, localFile, marketName, missingFolders } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, damageOf, isDirectory, isFile, readJson, readText, replaceFileSync, writeJson, writeText } from "../lib/files.mjs";
import { done, ended, failed, HarnessError } from "../lib/result.mjs";
import { oldHarnessActive, projectsDir, runtimeDir } from "../lib/root.mjs";
import { readSettings, settingsFile, updateOwn } from "../lib/settings.mjs";
import { checkAfter, checkFile } from "../system/check.mjs";
import { givenFrom, verdict } from "../system/commands.mjs";
import { checkGiven, connect, connectFile, oldOf } from "../system/connect.mjs";
import { isError, ownCommand, point, pointLines, repairCommand } from "../system/words.mjs";
import { leftFile } from "../repo/foreign.mjs";
import { removeAll } from "../runner/commands.mjs";
import { compareHere } from "../switch/compare.mjs";
import { findOld, isOldHarness } from "../switch/old.mjs";
import { configDirs, register, requireClaude, settle, state, unregister } from "./claude.mjs";
import { compareVersions, DEFAULT_SOURCE, forgetFailure, NOT_TAKEN, stateFile } from "./latest.mjs";
import { checkPlugin, freshDir, installedVersion, installFile, marketDir, ownFiles, placePlugin, pluginDir, previousDir } from "./place.mjs";
import { readRecord, remember, union } from "./record.mjs";
import { gitHooks, repoFolders, reposOf } from "./repos.mjs";
import { checkBack, freshName, switchBack } from "../switch/switch.mjs";

// Die Fassung, zu der diese Datei gehört: mod/ im Repo oder das installierte Plugin.
const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL = ".claude/settings.local.json";
const EXCLUDED = [".rootwork-harness/", "runtime/", ".accounts/", ".secrets/", LOCAL, "user-projects/"];
const hookedRepos = (results) => results.filter((entry) => entry.installed?.length).map((entry) => entry.repo);
const hookNotes = (results) => results.flatMap((entry) => (entry.problem ? [entry.problem] : entry.foreign?.length ? [`In ${entry.repo} gibt es schon eigene Git-Hooks (${entry.foreign.join(", ")}); sie bleiben, und der Harness richtet diese dort nicht ein.`] : []));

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

const context = (harness, env) => ({
  harness, cwd: harness, env, pluginRoot: pluginDir(harness), version: installedVersion(harness), settings: readSettings(harness), session: null, project: null,
  // Wie beim Befehl selbst: In einer Sitzung von Claude stellt die Einrichtung nichts ein, was nur ein Mensch einstellt.
  person: env.ROOTWORK_HARNESS_FENSTER === "1" || !env.CLAUDECODE,
});

/** Eine ältere Fassung überschreibt eine neuere nie still. */
function refuseOlder(harness, version, allowed) {
  const installed = installedVersion(harness);
  if (allowed || installed === null || compareVersions(version, installed) !== -1) return;
  throw new HarnessError(`In ${harness} ist schon Version ${installed} eingerichtet; diese Einrichtung bringt die ältere Version ${version} mit. Es wurde nichts geändert. Hol die neueste Fassung, oder nimm die ältere ausdrücklich mit --auch-aelter.`, "AELTERE_FASSUNG", { installiert: installed, angeboten: version });
}

/** Trägt die Projekte ein, die gesund sind. Ein kaputtes hält die anderen nicht auf: Es bleibt draußen und wird genannt; ein späteres Einrichten holt es nach. */
async function enterProjects(harness, names) {
  const entered = []; const broken = [];
  for (const name of names) {
    const damage = damageOf(localFile(path.join(projectsDir(harness), name)));
    if (!damage) entered.push(name);
    else broken.push(point(`projekt-${name}`, "fehler", `Das Projekt ${name} ist nicht eingetragen: ${damage}`, `Repariere die Datei und richte noch einmal ein: ${repairCommand(harness)}`));
  }
  if (entered.length) await updateOwn(harness, (own) => { own.projekte = { ...Object.fromEntries(entered.map((name) => [name, {}])), ...own.projekte }; });
  return { entered, broken };
}

/** Der gemeinsame Schluss von Einrichten und Aktualisieren: überall einschalten, Git-Schutz, anschließen, festhalten, nachsehen. */
async function finish({ harness, env, given, steps, notes, extra = [] }) {
  const settings = readSettings(harness);
  let enabled = 0;
  for (const folder of await missingFolders(harness, settings)) {
    // Eine kaputte Datei in einem Projekt hält den Rest nicht auf; die Selbstprüfung nennt den Ordner.
    try { await enableFolder(harness, folder); enabled += 1; } catch (error) { notes.push(error.message); }
  }
  if (enabled) steps.push("In Harness und Projekten eingeschaltet");
  const hooked = await gitHooks(context(harness, env), "install", reposOf(harness, settings));
  notes.push(...hookNotes(hooked));
  const folders = await foldersOf(harness, settings);
  await remember(harness, (record) => { record.ordner = union(record.ordner, folders); record.hooks = union(record.hooks, hookedRepos(hooked)); });

  const joined = await connect(context(harness, env), given);
  steps.push(...joined.schritte);
  notes.push(...joined.hinweise, ...await missingFromOld(harness, env));
  return checkAfter(context(harness, env), [...extra, ...joined.punkte]);
}

/** Ein Satz, wenn der alte Harness Skills, Befehle oder eigene Regeln hatte, die es hier nicht gibt; die Liste zeigt „umstellung stand“. */
async function missingFromOld(harness, env) {
  let old = null;
  try { old = oldOf(harness); } catch { return []; } // steht schon als Punkt da
  const { weg } = old ? await compareHere(old, context(harness, env)) : { weg: [] };
  if (!weg.length) return [];
  const rules = weg.filter((entry) => entry.art === "regeln").length; const others = weg.length - rules;
  const counted = [others ? `${others} Skills, Befehle oder Agenten` : null, rules ? `${rules} eigene Regeldateien` : null].filter(Boolean).join(" und ");
  return [`Der alte Harness (${old.ordner}) hatte ${counted}, die es hier nicht gibt. Welche, zeigt: ${ownCommand(harness, ["umstellung", "stand"])}`];
}

const UNCHANGED = / Es wurde nichts geändert\.$/u;
const openWords = (points) => { const errors = points.filter(isError).length; const hints = points.length - errors; return points.length ? ` Noch offen: ${[errors ? (errors === 1 ? "ein Fehler" : `${errors} Fehler`) : null, hints ? (hints === 1 ? "ein Hinweis" : `${hints} Hinweise`) : null].filter(Boolean).join(" und ")}.` : ""; };

export async function install({ harness, env, projects = [], withProjects = true, claudeDirs = [], source = null, branch = null, given = {}, allowOlder = false }) {
  // Zuerst alles prüfen, was fehlen kann, dann erst schreiben.
  const version = checkPlugin(SOURCE);
  if (checkGiven(given).aus) findOld(harness, given.aus);
  refuseOlder(harness, version, allowOlder);
  if ((await run("git", ["--version"], { env })).code !== 0) throw new HarnessError("Git ist auf diesem Rechner nicht zu finden. Installiere Git und versuch es noch einmal.", "GIT_FEHLT");
  await requireClaude(env);
  readRecord(harness);
  readSettings(harness);
  checkFolders([harness]);
  for (const name of projects) {
    if (path.basename(name) !== name) throw new HarnessError(`Ein Projekt heißt wie sein Ordner unter user-projects; „${name}“ ist kein solcher Name. Es wurde nichts geändert.`, "NAME_FALSCH");
    if (!isDirectory(path.join(projectsDir(harness), name))) throw new HarnessError(`Den Ordner ${path.join(projectsDir(harness), name)} gibt es nicht. Es wurde nichts geändert.`, "ORDNER_FEHLT");
  }
  const steps = []; const notes = [];
  let points; let old = false;
  // Festgehalten wird jeder Schritt sofort: Bricht einer ab, macht ein zweiter Lauf dort weiter, und Entfernen findet alles wieder.
  const keep = (change) => remember(harness, change, { create: true });
  try {
    // Bis Claude das Plugin zum ersten Mal kennt, gilt der Harness überall als nicht eingerichtet, auch für den Installer und Rootwork.
    await keep((record) => { if (!Object.keys(record).some((name) => name !== "schema")) record.unfertig = true; });
    fs.mkdirSync(projectsDir(harness), { recursive: true });
    const placed = placePlugin(harness, SOURCE);
    if (placed.changed) steps.push(placed.before ? `Plugin erneuert (Version ${placed.version})` : `Plugin eingerichtet (Version ${placed.version})`);
    const origin = await originOf(path.dirname(SOURCE));
    await keep((record) => Object.assign(record, { version, marktplatz: marketName(harness), quelle: source ?? record.quelle ?? origin ?? DEFAULT_SOURCE.repo, zweig: branch ?? record.zweig ?? DEFAULT_SOURCE.zweig }));
    if (!isFile(settingsFile(harness))) {
      await updateOwn(harness, () => {});
      await keep((record) => { record.einstellungenAngelegt = true; });
      steps.push("Einstellungen angelegt");
    }
    const excluded = await keepOutOfGit(harness);
    await keep((record) => { record.gitAusnahmen = union(record.gitAusnahmen, excluded); });
    if (excluded.length) steps.push("Eigene Ordner von Git ausgenommen");

    // Jedes Repo unter user-projects wird einmal eingetragen; was jemand wieder ausgetragen hat, bleibt draußen.
    const wanted = union(projects, withProjects ? repoFolders(harness) : []);
    const before = readRecord(harness).projekte;
    const { entered, broken } = await enterProjects(harness, wanted.filter((name) => !readSettings(harness).projekte[name] && (projects.includes(name) || !before?.includes(name))));
    if (entered.length) steps.push(`Projekte eingetragen: ${entered.join(", ")}`);
    const settings = readSettings(harness);
    await keep((record) => { record.projekte = union(record.projekte, entered, wanted.filter((name) => settings.projekte[name])); });

    const dirs = claudeDirs.length ? claudeDirs.map((dir) => path.resolve(dir)) : configDirs(harness, env);
    let registered = false;
    // Auch jeder Ordner, in dem Claude den Harness von früher kennt: Sonst liefe dort die alte Fassung weiter.
    for (const dir of union(dirs, (readRecord(harness).claude ?? []).filter(isDirectory))) {
      try { registered = (await register(harness, env, dir)) || registered; }
      catch (error) { throw new HarnessError(`${dir}: ${error.message}`, error.code); }
      await keep((record) => { record.claude = union(record.claude, [dir]); });
    }
    // Was früher bei einem Konto scheiterte, ist damit erledigt; ein noch offenes meldet der nächste Start einer Sitzung neu.
    await keep((record) => { delete record.claudeFehler; });
    if (registered) steps.push("Bei Claude eingetragen");
    await enableFolder(harness, harness);
    const check = await state(harness, env, dirs[0]);
    if (!check.plugin || !check.eingeschaltet) throw new HarnessError(`Claude meldet das Plugin im Harness-Ordner nicht als eingeschaltet. Was fehlt, zeigt: ${ownCommand(harness, ["rechner", "pruefen"])}`, "NICHT_DA");
    await keep((record) => { delete record.unfertig; });
    old = oldHarnessActive(harness) || isOldHarness(harness);
    points = await finish({ harness, env, given, steps, notes, extra: broken });
    forgetFailure(harness);
  } catch (error) {
    throw new HarnessError(`${ended(error.message.replace(UNCHANGED, ""))} Die Einrichtung ist darum noch nicht fertig${steps.length ? ` (schon erledigt: ${steps.join("; ")})` : ""}. Behebe das und starte sie noch einmal, sie macht dann dort weiter.`, error.code ?? "UNFERTIG", { schritte: steps });
  }
  const sentence = steps.length ? `Der Harness ist in ${harness} eingerichtet (Version ${version}). ${steps.join(". ")}.`
    : `${points.some(isError) ? "Es gab nichts Neues einzurichten" : "Es war schon alles eingerichtet"} (Version ${version}). Nichts wurde geändert.`;
  return done(`${sentence}${openWords(points)}`, { harness, version, geaendert: steps.length > 0, schritte: steps, hinweise: notes, fehlt: points, alterHarness: old });
}

/** Die Fassung neben dieser Datei einsetzen, ohne Projekte neu einzutragen. Ruft die Aktualisierung aus der frisch geholten Fassung auf. */
export async function refreshInstall({ harness, env, given = {}, allowOlder = false }) {
  if (!readRecord(harness)) throw new HarnessError("Hier ist der Harness nicht eingerichtet, darum gibt es nichts zu aktualisieren.", "NICHT_EINGERICHTET");
  checkGiven(given);
  refuseOlder(harness, checkPlugin(SOURCE), allowOlder);
  const placed = placePlugin(harness, SOURCE);
  await remember(harness, (record) => { record.version = placed.version; });
  const steps = placed.changed ? [`Plugin erneuert (Version ${placed.version})`] : []; const notes = [];
  const refused = await settle(harness, env);
  const points = await finish({ harness, env, given, steps, notes });
  const data = { harness, version: placed.version, vorher: placed.before, geaendert: placed.changed, schritte: steps, hinweise: notes, fehlt: points, alterHarness: oldHarnessActive(harness) || isOldHarness(harness) };
  if (refused) throw new HarnessError(`Die Dateien von Version ${placed.version} liegen an ihrem Platz. ${ended(refused)} Behebe das und richte dann noch einmal ein: ${repairCommand(harness)}`, NOT_TAKEN, data);
  forgetFailure(harness);
  return done(`Der Harness ist auf Version ${placed.version}.${openWords(points)}`, data);
}

export async function status({ harness, env }) {
  const record = readRecord(harness);
  if (!record || record.unfertig) return done(`In ${harness} ist der Harness nicht ${record ? "fertig " : ""}eingerichtet.`, { harness, eingerichtet: false });
  const claude = [];
  for (const dir of record.claude ?? []) claude.push(isDirectory(dir) ? await state(harness, env, dir) : { ordner: dir, marktplatz: false, plugin: false, eingeschaltet: false, version: null });
  const version = installedVersion(harness);
  return done(`In ${harness} ist Version ${version ?? "unbekannt"} eingerichtet.`, { harness, eingerichtet: true, version, marktplatz: record.marktplatz, claude, alterHarness: oldHarnessActive(harness) });
}

/** Dieselbe Selbstprüfung wie „harness rechner pruefen“, auch wenn sich das eingerichtete Plugin nicht mehr starten lässt. */
export async function doctor({ harness, env }) {
  if (!isFile(installFile(harness))) {
    const points = [point("einrichtung", "fehler", "Der Harness ist in diesem Ordner nicht eingerichtet.", `node install.mjs install --target "${harness.replaceAll("\\", "/")}"`)];
    return { ok: false, satz: verdict(points), code: "PROBLEME", daten: { harness, eingerichtet: false, probleme: points.map((entry) => entry.satz), punkte: points } };
  }
  const points = await checkAfter({ harness, env });
  const errors = points.filter(isError);
  const data = { harness, eingerichtet: !points.some((entry) => entry.id === "einrichtung"), version: installedVersion(harness), alterHarness: oldHarnessActive(harness) || isOldHarness(harness), probleme: errors.map((entry) => entry.satz), punkte: points };
  return errors.length ? { ok: false, satz: verdict(points), code: "PROBLEME", daten: data } : done(verdict(points), data);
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

/** Die Zeile in jeder Kopie wegnehmen; die Ausnahme in Git erst, wenn keine Kopie des Repos die Datei mehr hat. Gibt Sätze zurück, wo sie stehen blieb. */
async function disableEverywhere(harness, folders) {
  const excludes = new Map(); const left = [];
  for (const folder of folders) {
    const file = localFile(folder);
    // Nur eine Arbeitskopie des alten Harness, die eben erst zurückgekommen ist, kann hier noch kaputt sein.
    const damage = damageOf(file);
    if (damage) { left.push(`${damage} Dort bleibt die Zeile für das Plugin stehen.`); continue; }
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
  return left;
}

/** Der alte Harness hält alles für einen Schaden, was er in .rootwork-harness nicht kennt. Liegt er hier, zieht darum um, was vom neuen noch dort ist. Gibt den Satz dazu zurück. */
function clearForOld(harness) {
  const left = isOldHarness(harness) ? ownFiles(harness) : [];
  if (!left.length) return "Einstellungen, Anmeldungen und Projekte sind noch da.";
  const runtime = path.join(harness, "runtime");
  const to = path.join(runtime, freshName(runtime, "neuer-harness"));
  fs.mkdirSync(to, { recursive: true });
  for (const name of left) replaceFileSync(path.join(harness, ".rootwork-harness", name), path.join(to, name));
  return `Anmeldungen und Projekte sind noch da. Die Einstellungen des neuen Harness (${left.join(", ")}) liegen jetzt in ${to}, denn der alte hielte sie in .rootwork-harness für einen Schaden. Richtest du den neuen wieder ein, leg settings.json vorher dorthin zurück.`;
}

/** `runner` ersetzt im Test, was der Runner draußen anfasst (runner/outside.mjs). */
export async function uninstall({ harness, env, runner }) {
  const record = readRecord(harness);
  if (!record) return done(`In ${harness} ist der Harness nicht eingerichtet. Es wurde nichts entfernt.`, { harness, entfernt: false });
  const notes = [];
  const settings = readSettings(harness);
  const ctx = { ...context(harness, env), runner };
  const folders = async () => union(await foldersOf(harness, settings), record.ordner).filter(isDirectory);
  const repos = union(reposOf(harness, settings), (record.hooks ?? []).filter(isDirectory));
  // Erst alles lesen, was gleich geändert wird: Eine kaputte Datei hält das Entfernen an, bevor etwas weg ist.
  await checkBack(harness, union(await folders(), repos));
  // Zuerst die Agenten: Ihre geplanten Aufgaben zeigten danach ins Leere, und einem laufenden würde der Boden weggezogen.
  try { notes.push(...await removeAll(ctx)); }
  catch (error) { throw new HarnessError(`${ended(error.message)} Der Harness ist noch da; entfern ihn danach noch einmal.`, error.code); }
  // Sonst bliebe der Ordner ohne alten und ohne neuen Schutz.
  if ((await switchBack(ctx)).geaendert) notes.push("Die Aufrufe des alten Harness sind wieder eingesetzt, und alles, was zu ihm gehört, liegt wieder an seinem Platz.");
  await gitHooks(ctx, "remove", repos);
  for (const dir of record.claude ?? []) {
    try { await unregister(harness, env, dir); }
    catch (error) { notes.push(`Bei Claude blieb der Eintrag in ${dir}: ${error.message}`); }
  }
  // Noch einmal gefragt: Arbeitskopien des alten Harness liegen erst seit dem Zurückstellen wieder an ihrem Platz.
  notes.push(...await disableEverywhere(harness, await folders()));
  for (const target of [marketDir(harness), previousDir(harness), freshDir(harness), installFile(harness), stateFile(harness), connectFile(harness), checkFile(harness), leftFile(harness)]) fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
  // Leere Laufzeitordner gehen mit; wo Sitzungen oder Protokolle liegen, bleibt alles.
  const runtime = runtimeDir(harness);
  for (const dir of [path.join(runtime, "locks"), runtime, path.dirname(runtime)]) try { fs.rmdirSync(dir); } catch { /* nicht da oder nicht leer */ }
  return done(`Der Harness ist aus ${harness} entfernt. ${clearForOld(harness)} ${notes.join(" ")}`.trim(), { harness, entfernt: true, hinweise: notes });
}

const SWITCHES = { target: "wert", json: "ja", projekt: "liste", "ohne-projekte": "ja", "claude-ordner": "liste", quelle: "wert", zweig: "wert", entfernen: "kann", "auch-aelter": "ja",
  konto: "wert", "git-name": "wert", "git-email": "wert", rootwork: "wert", roadmap: "wert", agentenkonto: "wert", aus: "wert" };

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
      source: typeof args.quelle === "string" ? args.quelle : null, branch: typeof args.zweig === "string" ? args.zweig : null, given: givenFrom(args), allowOlder: args["auch-aelter"] === true,
    });
  } catch (error) { return failed(error); }
}

/** Was unter dem Satz steht, je Hinweis und je Punkt eine eigene Zeile; was der Satz schon sagt, nicht noch einmal. */
const linesOf = (result) => [...(result.daten?.hinweise ?? []).filter((note) => !result.satz.includes(note)).map((note) => `Hinweis: ${note}`), ...pointLines(result.daten?.fehlt ?? result.daten?.punkte ?? [])];

export async function runCli(argv) {
  const result = await main(argv);
  if (argv.includes("--json")) process.stdout.write(`${JSON.stringify(result)}\n`);
  else (result.ok ? process.stdout : process.stderr).write(`${[result.satz, ...linesOf(result)].join("\n")}\n`);
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await runCli(process.argv.slice(2));
