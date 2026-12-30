// Die Selbstprüfung: Ist der Harness wirklich fertig? Jeder Punkt sagt in einem Satz, was fehlt, und trägt den Befehl, der es behebt. Geändert wird nichts; das Ergebnis liegt in
// runtime/harness/selbstpruefung.json, damit Fenster und Sitzungsstart es zeigen können, ohne zu warten. „doctor“, „harness rechner pruefen“, Einrichten, Aktualisieren und Umstellen benutzen dieselbe Prüfung.
import path from "node:path";
import { belegPruefen, kontoUmgebung } from "../accounts/env.mjs";
import { cliOrdner } from "../accounts/paths.mjs";
import { pruefen } from "../accounts/pruefen.mjs";
import { BOARD_WAYS } from "../lib/defaults.mjs";
import { isEnabled, missingFolders } from "../lib/enable.mjs";
import { comparable, isDirectory, isFile, readJson, writeJson } from "../lib/files.mjs";
import { someOf } from "../lib/names.mjs";
import { OLD_CARD_LOCK, oldHarnessActive, projectsDir, runtimeDir } from "../lib/root.mjs";
import { effective, readSettings, settingsFile, value, withDefaults } from "../lib/settings.mjs";
import { newRepos } from "../projects/index.mjs";
import { onlyHere, work } from "../switch/only-here.mjs";
import { isOldHarness } from "../switch/old.mjs";
import { backupsOf, readRecord } from "../switch/record.mjs";
import { openMoves, steering, steeringWords } from "../switch/switch.mjs";
import { configDirs, outdated, state } from "../update/claude.mjs";
import { checkPlugin, installFile, pluginDir } from "../update/place.mjs";
import { guardState, reposOf } from "../update/repos.mjs";
import { accountsOf, missingLogins } from "./accounts.mjs";
import { cameFromOld, gitPoint, loginPoint, missingIdentity, pendingOld } from "./connect.mjs";
import { isError, ownCommand, point, repairCommand } from "./words.mjs";

export const checkFile = (harness) => path.join(runtimeDir(harness), "selbstpruefung.json");
const INSTALLER = "Lade den Harness noch einmal herunter und richte ihn mit dem Installer in diesem Ordner ein; Einstellungen, Anmeldungen und Projekte bleiben.";

function files({ harness }) {
  const points = [];
  try { checkPlugin(pluginDir(harness)); } catch (error) { points.push(point("plugin", "fehler", error.message, INSTALLER)); }
  if (!isFile(settingsFile(harness))) points.push(point("einstellungen", "fehler", "Die Einstellungen des Harness fehlen.", repairCommand(harness)));
  else try { readSettings(harness); } catch (error) { points.push(point("einstellungen", "fehler", error.message, `Repariere die Datei ${settingsFile(harness)} oder hol sie aus einer Sicherung.`)); }
  let record = null;
  try { record = readJson(installFile(harness)); }
  catch (error) { points.push(point("einrichtung", "fehler", `${installFile(harness)} lässt sich nicht lesen: ${error.message}.`, `Benenn die Datei um und richte noch einmal ein: ${repairCommand(harness)}`)); return points; }
  if (!record || record.unfertig) points.push(point("einrichtung", "fehler", "Der Harness ist in diesem Ordner nicht fertig eingerichtet.", repairCommand(harness)));
  return points;
}

/** Anmeldungen, Git-Angaben, Zugangs-Profil, Rootwork-Adresse und Agentenkonto. */
function access({ harness, settings }) {
  const command = (...words) => ownCommand(harness, words);
  let accounts;
  try { accounts = accountsOf(harness); }
  catch (error) { return [point("konten-register", "fehler", `Die Konten lassen sich nicht lesen: ${error.message}`, `Repariere die Datei und ruf dann auf: ${command("rechner", "anschliessen")}`)]; }
  const points = [];
  const main = accounts.konten.find((account) => account.slug === accounts.haupt);
  if (!main) points.push(loginPoint(harness, accounts.konten));
  else {
    // Derselbe Vergleich wie in „konto check“: Was die Bindung setzen würde, muss in den Einstellungen von Claude stehen.
    let local = null;
    try { local = readJson(path.join(harness, ".claude", "settings.local.json")); } catch { /* dann fehlt alles */ }
    const block = local?.env ?? {};
    const wanted = Object.entries(kontoUmgebung(harness, main.slug, { fuer: "settings", kontenRegister: accounts.kontenRegister, einstellungen: accounts.einstellungen }));
    if (accounts.kontenRegister.bindung?.konto !== main.slug || wanted.some(([name, folder]) => !block[name] || comparable(block[name]) !== comparable(folder))) {
      points.push(point("nicht-angeschlossen", "fehler", `Die Anmeldungen im Konto ${main.slug} sind da, aber nicht angeschlossen. Sitzungen arbeiten darum mit den Anmeldungen des Rechners.`, command("rechner", "anschliessen")));
    }
  }
  for (const account of accounts.konten.filter((entry) => entry.github)) {
    if (belegPruefen("git", cliOrdner(accounts.folder(account.slug), accounts.register.clis.git), { register: accounts.register }).angemeldet === true) continue;
    const missing = missingIdentity(account.git);
    points.push(missing ? gitPoint(harness, account, missing, account === main) : point(`git-name-${account.slug}`, "fehler", `Name und E-Mail des Kontos ${account.slug} sind bekannt, aber für Git noch nicht eingetragen.`, command("rechner", "anschliessen")));
  }

  const active = settings.profile.find((profile) => profile.id === settings.harness.profil) ?? null;
  if (!settings.profile.length) points.push(point("profil-fehlt", "fehler", "Es gibt noch kein Zugangs-Profil. Es sagt, welches Konto je Dienst gilt.", main ? command("rechner", "anschliessen") : "Es entsteht von selbst, sobald du angemeldet bist."));
  else if (!active) points.push(point("profil-wahl", "fehler", "Auf der Ebene Profil ist noch kein Zugangs-Profil gewählt.", command("einstellung", "setzen", "--feld", "profil", "--wert", settings.profile.length === 1 ? settings.profile[0].id : "<Kennung>")));
  else {
    points.push(...missingLogins(harness, accounts, active));
    if (!active.dienste?.rootwork?.adresse) points.push(point("rootwork-adresse", "hinweis", "Die Adresse von Rootwork fehlt.", command("rechner", "anschliessen", "--rootwork", "<Adresse>")));
  }

  const agent = String(settings.board.agentenkonto ?? "").trim();
  const own = accounts.konten.find((account) => account.slug === active?.dienste?.github?.konto)?.github ?? main?.github ?? null;
  // Oben zählen die Profile, die irgendwo gewählt sind; ohne gewähltes Profil die Werte ohne Profil.
  const chosen = [settings.harness.profil, ...Object.values(settings.projekte).map((level) => level.profil)];
  const above = [...(settings.profile.some((profile) => profile.id === settings.harness.profil) ? [] : [["die Ebene Profil", settings.harness.arbeitsweg]]), ...settings.profile.filter((profile) => chosen.includes(profile.id)).map((profile) => [`das Profil ${profile.name}`, profile.werte.arbeitsweg])];
  const onBoard = [...above, ...Object.entries(settings.projekte).map(([id, level]) => [`das Projekt ${id}`, level.arbeitsweg])].filter(([, way]) => BOARD_WAYS.includes(way)).map(([name]) => name);
  const stufe = onBoard.length ? "fehler" : "hinweis";
  const why = onBoard.length ? ` Der eingestellte Arbeitsweg braucht es (${onBoard.join(", ")}).` : "";
  // Arbeitet hier nur ein Agent, wie auf einem Firmenrechner, ist sein eigenes Konto das richtige.
  const agentOnly = main?.agent && !accounts.konten.some((account) => !account.agent && account.dienste.length);
  const wrong = agentOnly ? null : !agent ? "Das GitHub-Konto für die Agenten ist nicht eingetragen."
    : own && own.toLowerCase() === agent.toLowerCase() ? `Als GitHub-Konto für die Agenten steht dein eigenes (${agent}) da; Agenten brauchen ein zweites.` : null;
  if (wrong) points.push(point("agentenkonto", stufe, `${wrong}${why}`, command("rechner", "anschliessen", "--agentenkonto", "<GitHub-Name>")));
  return points;
}

/** Steuert der alte Harness noch mit, und ist die Umstellung heil? */
function previous({ harness, settings }) {
  const points = [];
  let record = null;
  try { record = readRecord(harness); }
  catch (error) { points.push(point("umstellung-aufzeichnung", "fehler", error.message, "Repariere die Datei oder benenn sie um; ohne sie ordnet „umstellung zurueck“ die Sicherung neu zu.")); }
  const there = (name) => { const file = path.join(harness, ...name.split("/")); return isFile(file) || isDirectory(file); };
  try {
    const words = steeringWords(steering(harness, { settings, record }));
    const here = isOldHarness(harness);
    // Zwei Kartensperren nebeneinander widersprächen sich; darum ruht die neue, solange die alte läuft (hook.mjs).
    const rests = oldHarnessActive(harness, OLD_CARD_LOCK) ? " Seine Arbeitsweg-Sperre läuft noch, darum ruht die Kartensperre in Sitzungen, die im Ordner des Harness beginnen." : "";
    if (words) points.push(point("alter-harness", "fehler", `Der alte Harness steuert hier noch mit: ${words}.${rests}`, ownCommand(harness, ["umstellung", "einschalten"])));
    else if (here) points.push(point("alter-harness", "hinweis", "Der alte Harness liegt noch in diesem Ordner, steuert aber nichts mehr.", ownCommand(harness, ["umstellung", "einschalten"])));
    const left = here || !record?.aktiv ? [] : record.geblieben.filter(there);
    if (left.length) points.push(point("umstellung-rest", "hinweis", `Beim Umstellen blieb stehen, was nicht zum alten Harness gehörte; Claude liest es weiter mit: ${left.join(", ")}.`, `Sieh es dir an und nimm heraus, was du nicht mehr brauchst: ${harness}`));
  } catch (error) { points.push(point("alter-harness", "fehler", error.message, "Repariere die genannte Datei.")); }
  return [...points, ...pendingOld(harness).punkte];
}

/** Ob das Umstellen mittendrin stehen blieb. Fehlt seine Aufzeichnung, weiß sonst niemand mehr, dass der alte Harness noch in der Sicherung liegt. */
function halfSwitched({ harness }) {
  let backups = [];
  try {
    if (openMoves(harness, readRecord(harness)).length) return [point("umstellung-halb", "fehler", `Die Umstellung vom alten Harness ist nur halb fertig, verloren ist nichts. Ganz zurück zum alten geht es mit: ${ownCommand(harness, ["umstellung", "zurueck"])}`, ownCommand(harness, ["umstellung", "einschalten"]))];
  } catch { /* eine kaputte Aufzeichnung ist schon ein eigener Punkt */ }
  try { backups = readRecord(harness) ? [] : backupsOf(harness, null); } catch { /* eine kaputte Aufzeichnung ist schon ein eigener Punkt */ }
  return backups.length ? [point("umstellung-verloren", "hinweis", `Die Aufzeichnung der Umstellung fehlt. Der alte Harness ist noch da, er liegt in ${backups.join(" und ")}.`, `Neu anlegen lässt sie sich mit: ${ownCommand(harness, ["umstellung", "einschalten"])}`)] : [];
}

const READY_MEANS = {
  herkunft: "Steht dein Wortlaut an einer Karte oder nennst du sie im Chat, darf Claude sie ohne dich nach Ready ziehen und beginnen, auch auf dem erweiterten und dem Software-Weg.",
  jeder: "Jeder Agent darf jede Karte ohne dich nach Ready ziehen und beginnen.",
  person: "Nach Ready ziehst nur du, auch auf dem einfachen Weg, auf dem sonst dein Auftrag im Chat genügt.",
};
/** „ready“ übernahm der Harness früher aus dem alten, ohne zu sagen, was es bewirkt. Der Wert bleibt, bis ein Mensch ihn ändert. */
function takenReady({ harness, settings }) {
  const words = READY_MEANS[effective(settings, {}, "ready").wert];
  try { if (!words || !cameFromOld(harness, "ready")) return []; } catch { return []; /* die kaputte Datei ist schon ein eigener Punkt */ }
  return [point("ready-uebernommen", "hinweis", `${words} Diese Einstellung („ready“) kam ursprünglich aus dem alten Harness. Sonst gilt hier: Nach Ready ziehst du die Karte selbst, nur auf dem einfachen Weg genügt dein Auftrag im Chat.`, ownCommand(harness, ["einstellung", "setzen", "--feld", "ready", "--wert", "weg"]))];
}

/** Repos unter user-projects, die nicht eingetragen sind: Dort lädt keine Sitzung den Harness, und keine seiner Sperren gilt. */
function unregistered({ harness }) {
  // Frisch gelesen: Der Sitzungsstart hat neue Repos eben erst eingetragen.
  return newRepos(harness, readSettings(harness), readJson(installFile(harness))).map((name) => {
    const file = path.join(projectsDir(harness), name, ".claude", "settings.local.json");
    try { readJson(file); }
    catch (error) { return point(`projekt-${name}`, "fehler", `Das Projekt ${name} ist nicht eingetragen: ${file} lässt sich nicht lesen (${error.message}).`, `Repariere die Datei und richte noch einmal ein: ${repairCommand(harness)}`); }
    return point(`projekt-${name}`, "fehler", `Das Projekt ${name} liegt unter user-projects, ist aber nicht eingetragen. Sitzungen dort laden den Harness nicht, und seine Sperren gelten dort nicht.`, ownCommand(harness, ["projekt", "eintragen", "--projekt", name]));
  });
}

/** Liest nur Dateien und startet kein Programm (gemessen rund 50 Millisekunden): Das rechnet auch der Start einer Sitzung neu. */
export function quickCheck(ctx) {
  const broken = files(ctx);
  // Ohne lesbare Einstellungen wäre jeder weitere Punkt geraten.
  if (broken.some((entry) => entry.id === "einstellungen")) return broken;
  return [...broken, ...access(ctx), ...(broken.some((entry) => entry.id === "einrichtung") ? [] : unregistered(ctx)), ...previous(ctx), ...halfSwitched(ctx), ...takenReady(ctx)];
}

/** Bei Claude eingetragen, in jedem Konfigurationsordner und mit demselben Inhalt wie im Harness: Dieselbe Frage stellt das Aktualisieren. */
async function claude({ harness, env }) {
  let record = null; let version = null;
  try { record = readJson(installFile(harness)); version = checkPlugin(pluginDir(harness)); } catch { /* schon als eigener Punkt gemeldet */ }
  if (!record) return [];
  const dirs = [...new Map([...configDirs(harness, env), ...(record.claude ?? []).filter(isDirectory)].map((dir) => [comparable(dir), dir])).values()];
  const rows = await Promise.all(dirs.map((dir) => state(harness, env, dir).catch((error) => ({ ordner: dir, error }))));
  const missing = rows.find((row) => row.error?.code === "CLAUDE_FEHLT");
  if (missing) return [point("claude-fehlt", "fehler", missing.error.message, repairCommand(harness))];
  const wrong = async (row) => {
    if (row.error) return row.error.message;
    if (!row.marktplatz || !row.plugin) return `Claude kennt das Plugin im Ordner ${row.ordner} nicht.`;
    if (!row.eingeschaltet) return `Claude meldet das Plugin im Ordner ${row.ordner} als ausgeschaltet.`;
    const old = version && await outdated(harness, row);
    return old ? `Claude hat im Ordner ${row.ordner} nicht die Fassung des Harness. ${old}` : null;
  };
  const found = [...new Set((await Promise.all(rows.map(wrong))).filter(Boolean))];
  return found.length ? [point("claude-eintrag", "fehler", found.join(" "), repairCommand(harness))] : [];
}

async function projects(ctx) {
  const { harness, settings } = ctx;
  const points = [];
  const missing = await missingFolders(harness, settings);
  const off = missing.filter((dir) => !isEnabled(harness, dir));
  if (off.length) points.push(point("eingeschaltet", "fehler", `Das Plugin ist hier nicht eingeschaltet: ${someOf(off)}.`, ownCommand(harness, ["projekt", "nachziehen"])));
  const loud = missing.filter((dir) => !off.includes(dir));
  if (loud.length) points.push(point("anmeldefenster", "hinweis", `Fehlt eine Anmeldung, kann Git in Sitzungen hier noch ein Fenster öffnen: ${someOf(loud)}.`, ownCommand(harness, ["projekt", "nachziehen"])));
  const guards = await Promise.all(reposOf(harness, settings).map(async (repo) => ({ repo, ...(await guardState(ctx, repo)) })));
  const open = guards.filter((entry) => entry.fehlt.length);
  if (open.length) points.push(point("git-schutz", "fehler", `Der Git-Schutz fehlt in: ${someOf(open.map((entry) => `${entry.repo} (${entry.fehlt.join(", ")})`))}.`, repairCommand(harness)));
  const foreign = guards.filter((entry) => entry.fremd.length || entry.ausserhalb);
  if (foreign.length) points.push(point("git-schutz-fremd", "hinweis", `Hier stehen schon eigene Git-Hooks, darum richtet der Harness seinen Git-Schutz dort nicht ein: ${foreign.map((entry) => `${entry.repo} (${entry.ausserhalb ?? entry.fremd.join(", ")})`).join("; ")}.`));
  return points;
}

/** Was „konto check“ darüber hinaus als Fehler kennt; Anschluss, Git-Angaben und die Anmeldungen des Profils stehen schon oben. */
function accountErrors({ harness, env }) {
  const covered = new Set(["NICHT_GEBUNDEN", "ABWEICHUNG", "GIT_ANGABEN", "NIEMAND_ANGEMELDET", "PROFIL_ANMELDUNG", "KONTEN", "REGISTER", "REGISTER_JSON"]);
  const checked = pruefen(harness, { env });
  return checked.befunde.filter((entry) => entry.stufe === "fehler" && !covered.has(entry.code)).map((entry, index) => point(`konto-${entry.code.toLowerCase().replaceAll("_", "-")}${index ? `-${index + 1}` : ""}`, "fehler", `Konten: ${entry.text}`,
    ownCommand(harness, entry.text.includes("konto bind") && checked.konto ? ["konto", "bind", "--konto", checked.konto] : ["konto", "check"])));
}

async function onlyInOld({ harness }) {
  const { old } = pendingOld(harness);
  if (!old) return [];
  return (await onlyHere(old)).map((entry, index) => {
    const git = `Ansehen: git -C "${entry.ordner.replaceAll("\\", "/")}"`;
    return point(`nur-im-alten${index ? `-${index + 1}` : ""}`, "hinweis", `Nur im alten Harness liegt Arbeit in ${entry.ordner}: ${work(entry)}. Lösch den Ordner erst, wenn du sie gesichert hast oder nicht mehr brauchst.`,
      entry.commits ? `${git} log --branches --not --remotes --oneline` : `${git} status`);
  });
}

/** Wo der Arbeitsweg super-board braucht und es fehlt. Ein Hinweis, denn alles andere geht dort weiter. */
async function superBoard({ harness, settings }) {
  const lack = (await import("../software/config.mjs")).lacking(harness, settings);
  const open = (await (await import("../software/commands.mjs")).unsavedSetups({ harness, settings }))
    .map(({ id, dir, satz }) => point(`super-board-dateien-${id}`, "hinweis", `super-board im Projekt ${id}: ${satz}`, `Ansehen: git -C "${dir.replaceAll("\\", "/")}" status --short`));
  return [...open, ...lack ? [point("super-board", "hinweis", `Der Arbeitsweg braucht super-board, und ${lack.satz} Dort beginnt kein Lauf, bis es eingerichtet ist.`, ownCommand(harness, lack.befehl))] : []];
}

/** Die ganze Prüfung: Pruefpunkt[], Fehler zuerst. Sie legt ihr Ergebnis ab, außer es wäre dasselbe und noch frisch. */
export async function selfCheck({ harness, env }) {
  let settings = null;
  try { settings = readSettings(harness); } catch { /* steht gleich als Punkt da */ }
  const ctx = { harness, env, pluginRoot: pluginDir(harness), settings: settings ?? withDefaults({}) };
  const quick = quickCheck(ctx);
  // Jeder Teil für sich: Fällt einer aus, ist das selbst ein Fehler und verdeckt die anderen nicht.
  const part = async (id, step) => { try { return await step(ctx); } catch (error) { return [point(id, "fehler", `Dieser Teil der Selbstprüfung ist abgebrochen: ${error.message}`, ownCommand(harness, ["rechner", "pruefen"]))]; } };
  const ready = settings && !quick.some((entry) => entry.id === "plugin");
  const slow = ready ? (await Promise.all([part("pruefung-claude", claude), part("pruefung-projekte", projects), part("pruefung-konten", accountErrors), part("pruefung-alt", onlyInOld), part("pruefung-super-board", superBoard)])).flat() : [];
  const all = [...quick, ...slow];
  const points = [...all.filter(isError), ...all.filter((entry) => !isError(entry))];
  save(harness, ctx.settings, points, quick.map((entry) => entry.id));
  return points;
}

/** Prüft und legt dazu, was beim Anschließen offen blieb: Dort steht der Grund genauer. */
export async function checkAfter(ctx, before = []) {
  const points = await selfCheck(ctx);
  const all = [...points.map((entry) => before.find((other) => other.id === entry.id) ?? entry), ...before.filter((entry) => !points.some((other) => other.id === entry.id))];
  return [...all.filter(isError), ...all.filter((entry) => !isError(entry))];
}

function readSaved(harness) {
  try { const own = readJson(checkFile(harness)); return Array.isArray(own?.punkte) ? own : null; } catch { return null; }
}
const isDue = (saved, settings, most = Infinity) => !(Date.now() - Date.parse(saved?.zeit ?? "") < Math.min(most, value(settings, "selbstpruefung.minuten")) * 60000);
function save(harness, settings, punkte, schnell) {
  if (!isFile(installFile(harness))) return;
  const before = readSaved(harness);
  if (before && JSON.stringify(before.punkte) === JSON.stringify(punkte) && !isDue(before, settings)) return;
  writeJson(checkFile(harness), { schema: 1, zeit: new Date().toISOString(), schnell, punkte });
}

/** Das Ergebnis der letzten Prüfung als Pruefpunkt[], oder null, wenn noch keine lief. */
export const lastCheck = (harness) => readSaved(harness)?.punkte ?? null;
/** Ob es Zeit für die nächste Prüfung im Hintergrund ist; 0 in der Einstellung heißt: nie von selbst. Hat die letzte einen Fehler gefunden (`again`), reichen zwei Minuten: Er kann inzwischen behoben sein. */
export const checkDue = (harness, settings, again = false) => value(settings, "selbstpruefung.minuten") > 0 && isDue(readSaved(harness), settings, again ? 2 : Infinity);
/** Für den Sitzungsstart: die schnellen Punkte frisch, die langsamen aus der letzten Prüfung; die tragen `zeit`. */
export function currentPoints(ctx) {
  const saved = readSaved(ctx.harness);
  const fresh = quickCheck(ctx);
  const quick = new Set([...(saved?.schnell ?? []), ...fresh.map((entry) => entry.id)]);
  return [...fresh, ...(saved?.punkte ?? []).filter((entry) => !quick.has(entry.id)).map((entry) => ({ ...entry, zeit: saved.zeit }))];
}
