// Vom alten Harness auf das Plugin umstellen und zurück (Frage 37). Umstellen heißt ersetzen: Liegt der alte Harness im selben Ordner, zieht alles, was zu ihm gehört, mit seinem Git-Repo in eine Sicherung
// unter .rootwork-harness/umstellung/. Gelöscht wird nichts. Die Aufzeichnung daneben trägt das Zurück; sie steht vor dem ersten Schritt, damit sich auch ein abgebrochenes Umstellen zurücknehmen oder zu
// Ende bringen lässt.
import fs from "node:fs";
import path from "node:path";
import { enableFolder, localFile, missingFolders } from "../lib/enable.mjs";
import { run } from "../lib/exec.mjs";
import { checkFiles, isDirectory, isFile, isInside, readText, replaceFileSync, writeJson } from "../lib/files.mjs";
import { ended, HarnessError } from "../lib/result.mjs";
import { readOwn, readSettings, setField, stored } from "./fields.mjs";
import { installFile } from "../update/place.mjs";
import { gitHooks, reposOf } from "../update/repos.mjs";
import { findOld, isOldHarness, moveFile, oldPrePush, readOld, restore, strip } from "./old.mjs";
import { materialOf, oldParts, startsOld } from "./parts.mjs";
import { backupsOf, baseDir, readRecord, recordFile, SETTINGS_FILES, sha } from "./record.mjs";
import { rebuilt } from "./recover.mjs";

export const NO_PLACE = "Dafür hat der neue Harness keine Einstellung.";
const OWN_PRE_PUSH = "# rootwork-harness pre-push";
const at = (dir, relative) => path.join(dir, ...relative.split("/"));

export function status(harness) {
  const settings = readSettings(harness);
  const calls = SETTINGS_FILES.flatMap((name) => strip(path.join(harness, name), settings)?.removed ?? []);
  const record = readRecord(harness);
  const here = isOldHarness(harness);
  const backups = backupsOf(harness, record);
  return {
    // Ein Teil des alten liegt hier, ein anderer schon oder noch in der Sicherung: Umstellen oder Zurückstellen ist abgebrochen.
    halb: openMoves(harness, record).length > 0,
    umgestellt: record?.aktiv === true && !here && !calls.length, alterHarnessAktiv: calls.length > 0 || here, alteAufrufe: calls.length, zeit: record?.aktiv ? record.zeit : null,
    sicherung: backups.at(-1) ?? null, sicherungen: backups, aufzeichnungFehlt: !record && backups.length > 0,
  };
}

/** Was im Harness-Ordner vom alten Harness noch mitsteuert: { aufrufe, anweisungen, skills, befehle, agenten, regeln }. Es zählt nur, was das Umstellen auch wegräumt: Liegt der alte nicht hier, gehört ein Skill dem Menschen, auch wenn er heißt wie früher. */
export function steering(harness, { settings = readSettings(harness) } = {}) {
  const aufrufe = SETTINGS_FILES.flatMap((name) => strip(path.join(harness, name), settings)?.removed ?? []).length;
  const here = isOldHarness(harness);
  return { aufrufe, ...Object.fromEntries(Object.entries(materialOf(harness)).map(([art, names]) => [art, here ? names : []])) };
}

const WORDS = { aufrufe: ["Aufruf", "Aufrufe"], anweisungen: ["Anweisungsdatei", "Anweisungsdateien"], skills: ["Skill", "Skills"], befehle: ["Befehl", "Befehle"], agenten: ["Agent", "Agenten"], regeln: ["Regeldatei", "Regeldateien"] };
/** „42 Aufrufe, 1 Anweisungsdatei, 8 Skills“; "" wenn nichts mehr mitsteuert. */
export const steeringWords = (found) => Object.entries(WORDS).flatMap(([art, [one, many]]) => { const number = art === "aufrufe" ? found.aufrufe : found[art].length; return number ? [`${number} ${number === 1 ? one : many}`] : []; }).join(", ");

const stamp = (now) => now.toISOString().slice(0, 16).replace(/[-:]/gu, "").replace("T", "-");
/** Ein neuer Ordner für eine Sicherung. Der Name ist kurz: Tiefe Pfade im alten Harness dürfen unter Windows dadurch nicht zu lang werden. */
export function freshName(parent, prefix) {
  const base = `${prefix}-${stamp(new Date())}`;
  let name = base;
  for (let n = 2; fs.existsSync(path.join(parent, name)); n += 1) name = `${base}-${n}`;
  return name;
}

/** Räumt Ordner weg, die durch das Umziehen leer geworden sind, von `dir` aufwärts bis vor `stop`. */
function removeEmpty(dir, stop) {
  for (let here = dir; here !== stop && here.startsWith(stop); here = path.dirname(here)) try { fs.rmdirSync(here); } catch { return; }
}

function move(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  replaceFileSync(from, to);
}

/** Holt einen Teil aus der Sicherung zurück. Liegt am alten Platz inzwischen etwas Neues, kommt das vorher beiseite; in Ordnern geschieht das Datei für Datei. */
function putBack(from, to, aside, moved) {
  if (!fs.existsSync(from)) return;
  if (!fs.existsSync(to)) { move(from, to); return; }
  if (isDirectory(from) && isDirectory(to) && path.basename(from) !== ".git") {
    for (const name of fs.readdirSync(from)) putBack(path.join(from, name), path.join(to, name), path.join(aside, name), moved);
    try { fs.rmdirSync(from); } catch { /* es liegt noch etwas darin */ }
    return;
  }
  move(to, aside);
  moved.push(aside);
  move(from, to);
}

const folderOf = (harness, { pfad, sicherung }) => at(path.join(baseDir(harness), sicherung), pfad);
/** Was eingeplant ist und noch an seinem alten Platz liegt, weil das Umstellen abgebrochen ist. */
export const openMoves = (harness, record) => (record?.aktiv ? record.umzuege : []).filter((entry) => fs.existsSync(at(harness, entry.pfad)) && !fs.existsSync(folderOf(harness, entry)));

/** Git merkt sich zwischen einem Repo und seinen Arbeitskopien volle Pfade; nach dem Umziehen stimmen sie nicht mehr. */
async function repairWorktrees(repo, folders) {
  const there = folders.filter(isDirectory);
  if (!there.length) return null;
  const ran = await run("git", ["-C", repo, "worktree", "repair", ...there], { timeoutMs: 60000 });
  return ran.code === 0 ? null : `Die Verbindung zu den Arbeitskopien von ${repo} ließ sich nicht erneuern: ${ran.stderr.trim().split("\n").pop()}`;
}

/** Nimmt zurück, was die Aufzeichnung nennt, soweit es geschehen ist: umgezogene Teile, Git-Hooks, Einstellungen von Claude. Gibt zurück, wo jetzt liegt, was dafür beiseite kam. */
async function undo(ctx, record) {
  const { harness } = ctx;
  const aside = path.join(baseDir(harness), `neu-${stamp(new Date())}`);
  const moved = [];
  for (const entry of [...record.umzuege].reverse()) {
    putBack(folderOf(harness, entry), at(harness, entry.pfad), at(aside, entry.pfad), moved);
    removeEmpty(path.dirname(folderOf(harness, entry)), path.join(baseDir(harness), entry.sicherung));
  }
  if (record.arbeitskopien.length) await repairWorktrees(harness, record.arbeitskopien);
  if (record.gitHooks.length) {
    for (const file of record.gitHooks) {
      if (isFile(`${file}.alter-harness`) && readText(file)?.includes(OWN_PRE_PUSH)) fs.rmSync(file);
      moveFile(`${file}.alter-harness`, file);
    }
    // Der Hook für neue Arbeitskopien bleibt; der alte pre-push ist ein fremder Hook und wird nicht angefasst.
    await gitHooks(ctx, "install", reposOf(harness, readSettings(harness)));
  }
  for (const entry of record.dateien) {
    const file = path.join(harness, entry.datei);
    const now = sha(file);
    if (now === entry.vorher) continue;
    if (entry.nachher && now === entry.nachher) fs.copyFileSync(path.join(baseDir(harness), entry.sicherung), file);
    else writeJson(file, restore(file, record.aufrufe.filter((call) => call.datei === entry.datei), record.statusZeilen[entry.datei]));
  }
  return moved;
}

/** Hier ist nichts mehr vom alten Harness; `done` gibt an, ob das schon vorher so war. */
const nothing = { geaendert: false, aufrufe: 0, einstellungen: [], nichtUebernommen: [], umgezogen: 0, sicherung: null, sicherungen: [], geblieben: [] };

export async function switchOn(ctx) {
  const { harness } = ctx;
  if (!isFile(installFile(harness))) throw new HarnessError("Der neue Harness ist hier noch nicht eingerichtet. Richte ihn zuerst ein, dann lässt sich umstellen.", "NICHT_EINGERICHTET");
  // Zuerst alles lesen: Eine beschädigte Datei hält das Umstellen an, bevor etwas geändert ist.
  const settings = readSettings(harness);
  const previous = readRecord(harness) ?? await rebuilt(harness, settings);
  const old = findOld(harness);
  const values = old && ["hier", "sicherung"].includes(old.ort) ? readOld(old, harness) : { felder: [], fremd: [] };
  const repos = reposOf(harness, settings);
  const parts = await oldParts(harness);
  const starts = startsOld(harness, parts.owns);
  const files = SETTINGS_FILES.map((name) => ({ name, file: path.join(harness, name), change: strip(path.join(harness, name), settings, starts) })).filter((entry) => entry.change);
  const prePush = await oldPrePush(repos);
  const own = readOwn(harness);
  const wanted = values.felder.filter(({ feld }) => stored(own, feld) === undefined);
  // Was ein abgebrochenes Umstellen noch schuldig ist, kommt in dieselbe Sicherung; den Rest kennt das Zurück schon.
  const open = openMoves(harness, previous);
  const fresh = parts.moves.filter((pfad) => !open.some((entry) => entry.pfad === pfad));
  if (!files.length && !prePush.length && !wanted.length && !fresh.length && !open.length) {
    if (previous?.neuGebaut) writeJson(recordFile(harness), previous);
    return { ...nothing, aufzeichnung: previous?.neuGebaut === true };
  }

  const record = previous?.aktiv ? structuredClone(previous) : { aktiv: true, zeit: new Date().toISOString(), dateien: [], aufrufe: [], statusZeilen: {}, einstellungen: [], gitHooks: [], umzuege: [], geblieben: [], arbeitskopien: [] };
  const name = freshName(baseDir(harness), "alt");
  const backup = path.join(baseDir(harness), name);
  const mine = { ...record, dateien: [], aufrufe: [], statusZeilen: {}, gitHooks: [], umzuege: [...open, ...fresh.map((pfad) => ({ pfad, sicherung: name }))], arbeitskopien: parts.worktrees };
  const notes = [];
  if (fresh.length) record.sicherung = name;
  record.umzuege.push(...mine.umzuege.slice(open.length));
  record.arbeitskopien = [...new Set([...record.arbeitskopien, ...parts.worktrees])];
  try {
    for (const { name: datei, file, change } of files) {
      const copy = path.join(backup, datei);
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(file, copy);
      const entry = { datei, sicherung: path.relative(baseDir(harness), copy), vorher: sha(file) };
      const calls = change.removed.map((call) => ({ datei, ...call }));
      const known = record.dateien.find((other) => other.datei === datei);
      // Wurde schon einmal umgestellt, führt beim Zurück das Einsetzen der einzelnen Aufrufe zum Ziel, nicht die alte Kopie.
      const kept = { ...entry, nachher: null };
      mine.dateien.push(kept);
      mine.aufrufe.push(...calls);
      if (change.statusLine) { mine.statusZeilen[datei] = change.statusLine; record.statusZeilen[datei] = change.statusLine; }
      if (known) known.nachher = null; else record.dateien.push(kept);
      record.aufrufe.push(...calls);
      writeJson(recordFile(harness), record);
      writeJson(file, change.next);
      if (!known) kept.nachher = sha(file);
    }
    // Der alte Git-Hook startet eine Datei, die gleich wegzieht: Er wird umbenannt, auch im Repo der Sicherung. Sonst ließe sich dort nichts mehr hochladen.
    for (const file of prePush) { record.gitHooks.push(file); mine.gitHooks.push(file); }
    writeJson(recordFile(harness), record);
    for (const file of prePush) moveFile(file, `${file}.alter-harness`);
    await gitHooks(ctx, "install", repos);
    for (const entry of mine.umzuege) {
      const { pfad } = entry;
      // Ein größerer Teil kann es eben schon mitgenommen haben.
      if (!fs.existsSync(at(harness, pfad))) continue;
      try { move(at(harness, pfad), folderOf(harness, entry)); }
      catch (error) { throw new HarnessError(`${at(harness, pfad)} lässt sich nicht verschieben (${error.code ?? error.message}). Meist hält ein offenes Programm, ein Terminal oder eine Sitzung den Ordner fest. Schließ es und stell noch einmal um.`, "BELEGT"); }
      removeEmpty(path.dirname(at(harness, pfad)), harness);
    }
    const repo = mine.umzuege.find((entry) => entry.pfad === ".git");
    if (repo) {
      const moved = (dir) => (isInside(dir, harness) ? backupsOf(harness, record).map((folder) => path.join(folder, path.relative(harness, dir))).find(isDirectory) : null);
      const problem = await repairWorktrees(path.dirname(folderOf(harness, repo)), record.arbeitskopien.map((dir) => moved(dir) ?? dir));
      if (problem) notes.push(problem);
    }
  } catch (error) {
    // Alles auf den Stand davor: Eine halbe Umstellung ließe beide Harnesse durcheinander steuern.
    try {
      await undo(ctx, mine);
      if (previous) writeJson(recordFile(harness), previous); else fs.rmSync(recordFile(harness), { force: true });
    } catch (second) {
      throw new HarnessError(`${ended(error.message)} Auch das Zurücknehmen ging nicht ganz (${second.message.replace(/\.$/u, "")}). Was fehlt, liegt in ${baseDir(harness)}; „umstellung zurueck“ versucht es noch einmal.`, "UMSTELLUNG_HALB");
    }
    throw new HarnessError(`${ended(error.message)} Es ist alles wieder wie vorher.`, error.code ?? "UMSTELLUNG");
  }

  const taken = []; const skipped = values.fremd.map((feld) => ({ feld, grund: NO_PLACE }));
  for (const { feld, wert } of wanted) {
    try {
      await setField(harness, { ebene: "profil", feld, wert, alle: true });
      taken.push({ feld, wert: stored(readOwn(harness), feld) });
    } catch (error) { skipped.push({ feld, grund: error.message }); }
  }
  record.einstellungen.push(...taken);
  // Was Claude hier weiter mitliest, ohne dass es zum alten Harness gehörte: Es bleibt, aber es wird genannt.
  record.geblieben = Object.values(materialOf(harness)).flat();
  writeJson(recordFile(harness), record);
  const next = readSettings(harness);
  // Umgestellt ist schon: Eine kaputte Datei in einem Projekt wird genannt und hält den Rest nicht auf.
  for (const folder of await missingFolders(harness, next)) try { await enableFolder(harness, folder); } catch (error) { notes.push(error.message); }
  await gitHooks(ctx, "install", reposOf(harness, next));
  const backups = mine.umzuege.length ? backupsOf(harness, record) : [];
  return {
    geaendert: true, aufrufe: files.reduce((sum, entry) => sum + entry.change.removed.length, 0), einstellungen: taken.map((entry) => entry.feld), nichtUebernommen: skipped,
    umgezogen: mine.umzuege.length, sicherung: backups.at(-1) ?? null, sicherungen: backups, geblieben: record.geblieben, hinweise: notes,
  };
}

/** Wirft, bevor etwas geändert ist, wenn eine Datei kaputt ist, die das Zurückstellen neu schreibt; `folders` sind Ordner, in denen danach auch das Plugin ausgehen soll. */
export async function checkBack(harness, folders = []) {
  const record = readRecord(harness) ?? await rebuilt(harness, readSettings(harness));
  checkFiles([...new Set([...(record?.aktiv ? record.dateien.map((entry) => path.join(harness, entry.datei)) : []), ...folders.map(localFile)])]);
}

export async function switchBack(ctx) {
  const { harness } = ctx;
  await checkBack(harness);
  const record = readRecord(harness) ?? await rebuilt(harness, readSettings(harness));
  if (!record?.aktiv) return { geaendert: false, aufrufe: 0, einstellungen: [], beiseite: [] };
  let aside;
  try { aside = await undo(ctx, record); }
  catch (error) { throw new HarnessError(`Das Zurückstellen ist nicht fertig geworden: ${error.message}. Meist hält ein offenes Programm eine Datei fest. Schließ es und stell noch einmal zurück; was schon da ist, bleibt.`, "ZURUECK_HALB"); }
  const removed = [];
  for (const { feld, wert } of record.einstellungen) {
    if (JSON.stringify(stored(readOwn(harness), feld)) !== JSON.stringify(wert)) continue; // seither selbst geändert: bleibt
    await setField(harness, { ebene: "profil", feld, wert: null, alle: true, war: wert });
    removed.push(feld);
  }
  writeJson(recordFile(harness), { ...record, aktiv: false, zurueck: new Date().toISOString() });
  return { geaendert: true, aufrufe: record.aufrufe.length, einstellungen: removed, umgezogen: record.umzuege.length, beiseite: aside, neuGebaut: record.neuGebaut === true };
}
