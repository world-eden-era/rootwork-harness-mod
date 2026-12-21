// Vom alten Harness auf das Plugin umstellen und zurück (Frage 37). Vorher wird gesichert, gelöscht wird nichts; die Aufzeichnung in .rootwork-harness/umstellung/ trägt das Zurück.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { enableFolder, missingFolders } from "../lib/enable.mjs";
import { isFile, readJson, writeJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { readOwn, readSettings, setField } from "../lib/settings.mjs";
import { installFile } from "../update/place.mjs";
import { gitHooks, reposOf } from "../update/repos.mjs";
import { moveFile, oldPrePush, oldSettings, restore, SETTINGS_FILES, strip } from "./old.mjs";

const baseDir = (harness) => path.join(harness, ".rootwork-harness", "umstellung");
const recordFile = (harness) => path.join(baseDir(harness), "umstellung.json");
export const readRecord = (harness) => { try { return readJson(recordFile(harness)); } catch { return null; } };
const sha = (file) => (isFile(file) ? crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") : null);
/** Wo ein Feld in settings.json steht: die Felder je Ebene unter `harness`. */
const stored = (own, feld) => (feld === "ready" || feld === "readyAus" ? `harness.${feld}` : feld).split(".").reduce((at, key) => at?.[key], own);

export function status(harness) {
  const settings = readSettings(harness);
  const calls = SETTINGS_FILES.flatMap((name) => strip(path.join(harness, name), settings)?.removed ?? []);
  const record = readRecord(harness);
  return { umgestellt: record?.aktiv === true, alterHarnessAktiv: calls.length > 0, alteAufrufe: calls.length, zeit: record?.aktiv ? record.zeit : null };
}

export async function switchOn(ctx) {
  const { harness } = ctx;
  if (!isFile(installFile(harness))) throw new HarnessError("Der neue Harness ist hier noch nicht eingerichtet. Richte ihn zuerst ein, dann lässt sich umstellen.", "NICHT_EINGERICHTET");
  const settings = readSettings(harness);
  const repos = reposOf(harness, settings);
  const files = SETTINGS_FILES.map((name) => ({ name, file: path.join(harness, name), change: strip(path.join(harness, name), settings) })).filter((entry) => entry.change);
  const prePush = await oldPrePush(repos);
  const previous = readRecord(harness);
  const record = previous?.aktiv ? previous : { aktiv: true, zeit: new Date().toISOString(), dateien: [], aufrufe: [], statusZeilen: {}, einstellungen: [], gitHooks: [] };
  const own = readOwn(harness);
  const taken = []; const skipped = [];
  const wanted = oldSettings(harness).filter(({ feld }) => stored(own, feld) === undefined);
  if (!files.length && !prePush.length && !wanted.length) {
    return { geaendert: false, aufrufe: 0, einstellungen: [], nichtUebernommen: [] };
  }

  const backup = path.join(baseDir(harness), new Date().toISOString().replace(/[:.]/gu, "-"));
  for (const { name, file, change } of files) {
    const copy = path.join(backup, path.basename(name));
    fs.mkdirSync(backup, { recursive: true });
    fs.copyFileSync(file, copy);
    const before = { datei: name, sicherung: path.relative(baseDir(harness), copy), vorher: sha(file) };
    writeJson(file, change.next);
    const known = record.dateien.find((entry) => entry.datei === name);
    // Wurde schon einmal umgestellt, führt beim Zurück das Einsetzen der einzelnen Aufrufe zum Ziel, nicht die alte Kopie.
    if (known) known.nachher = null; else record.dateien.push({ ...before, nachher: sha(file) });
    record.aufrufe.push(...change.removed.map((entry) => ({ datei: name, ...entry })));
    if (change.statusLine) record.statusZeilen[name] = change.statusLine;
  }
  for (const { feld, wert } of wanted) {
    try {
      await setField(harness, { ebene: "harness", feld, wert });
      taken.push({ feld, wert: stored(readOwn(harness), feld) });
    } catch (error) { skipped.push({ feld, grund: error.message }); }
  }
  record.einstellungen.push(...taken);
  for (const file of prePush) if (moveFile(file, `${file}.alter-harness`)) record.gitHooks.push(file);
  writeJson(recordFile(harness), record);
  const next = readSettings(harness);
  for (const folder of await missingFolders(harness, next)) await enableFolder(harness, folder);
  await gitHooks(ctx, "install", reposOf(harness, next));
  return { geaendert: true, aufrufe: files.reduce((sum, entry) => sum + entry.change.removed.length, 0), einstellungen: taken.map((entry) => entry.feld), nichtUebernommen: skipped };
}

export async function switchBack(ctx) {
  const { harness } = ctx;
  const record = readRecord(harness);
  if (!record?.aktiv) return { geaendert: false, aufrufe: 0, einstellungen: [] };
  if (record.gitHooks.length) {
    const repos = reposOf(harness, readSettings(harness));
    await gitHooks(ctx, "remove", repos);
    for (const file of record.gitHooks) moveFile(`${file}.alter-harness`, file);
    // Der Hook für neue Arbeitskopien bleibt; der alte pre-push ist ein fremder Hook und wird nicht angefasst.
    await gitHooks(ctx, "install", repos);
  }
  for (const entry of record.dateien) {
    const file = path.join(harness, entry.datei);
    if (entry.nachher && sha(file) === entry.nachher) fs.copyFileSync(path.join(baseDir(harness), entry.sicherung), file);
    else writeJson(file, restore(file, record.aufrufe.filter((call) => call.datei === entry.datei), record.statusZeilen[entry.datei]));
  }
  const removed = [];
  for (const { feld, wert } of record.einstellungen) {
    if (JSON.stringify(stored(readOwn(harness), feld)) !== JSON.stringify(wert)) continue; // seither selbst geändert: bleibt
    await setField(harness, { ebene: "harness", feld, wert: null });
    removed.push(feld);
  }
  writeJson(recordFile(harness), { ...record, aktiv: false, zurueck: new Date().toISOString() });
  return { geaendert: true, aufrufe: record.aufrufe.length, einstellungen: removed };
}
