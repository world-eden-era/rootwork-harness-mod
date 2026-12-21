// Was der alte Harness in einem Harness-Ordner eingetragen hat: seine Aufrufe in .claude/settings.json und settings.local.json, seine Einstellungen in .rootwork-harness.json und
// .rootwork-harness.local.json und sein Git-Hook pre-push. Fremde Aufrufe und Hooks bleiben.
import fs from "node:fs";
import path from "node:path";
import { COLUMNS } from "../lib/defaults.mjs";
import { isFile, readJson, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { hooksDir } from "../update/repos.mjs";

const OLD_HOOKS = ["accounts-start", "arbeitsweg-sperre", "credential-scan-warn", "dashboard-ensure", "datenschutz-guard", "dod-guard", "freigabe-erfassen", "freigabe-sperre", "github-delete-guard",
  "onboarding-start", "ontologie-check", "owner-rules-start", "pollution-warn", "pretool-regeln", "project-context", "prompt-form", "session-roles", "statusline", "uncommitted-warn", "unlazy-stop", "zugangsdaten-guard"];
export const PRE_PUSH_MARK = "# rootwork-freigabe pre-push";
export const SETTINGS_FILES = [path.join(".claude", "settings.json"), path.join(".claude", "settings.local.json")];

const pattern = (settings) => new RegExp(`[\\\\/]\\.claude[\\\\/](${[...OLD_HOOKS, ...value(settings, "umstellung.alteHooks")].join("|")})\\.js(?![\\w-])`, "u");

function parse(file) {
  try { return readJson(file); }
  catch (error) { throw new HarnessError(`${file} lässt sich nicht lesen: ${error.message}. Es wurde nichts geändert.`, "ALTE_EINSTELLUNG_KAPUTT"); }
}

/** Die Datei ohne die alten Aufrufe: { next, removed: [{event, matcher, hook}], statusLine }. null, wenn nichts Altes drinsteht. */
export function strip(file, settings) {
  const own = parse(file);
  if (!own) return null;
  const old = pattern(settings);
  const isOld = (entry) => old.test(String(entry?.command ?? ""));
  const removed = [];
  const hooks = {};
  for (const [event, groups] of Object.entries(own.hooks ?? {})) {
    const kept = (Array.isArray(groups) ? groups : []).flatMap((group) => {
      const stay = (group.hooks ?? []).filter((hook) => !isOld(hook));
      for (const hook of (group.hooks ?? []).filter(isOld)) removed.push({ event, ...(group.matcher === undefined ? {} : { matcher: group.matcher }), hook });
      return stay.length ? [{ ...group, hooks: stay }] : [];
    });
    if (kept.length) hooks[event] = kept;
  }
  const statusLine = isOld(own.statusLine) ? own.statusLine : null;
  if (!removed.length && !statusLine) return null;
  const next = { ...own, hooks };
  if (!Object.keys(hooks).length) delete next.hooks;
  if (statusLine) delete next.statusLine;
  return { next, removed, statusLine };
}

/** Setzt entfernte Aufrufe wieder ein, in eine Datei, die sich seit dem Umstellen geändert hat. */
export function restore(file, removed, statusLine) {
  const own = parse(file) ?? {};
  for (const { event, matcher, hook } of removed) {
    own.hooks ??= {};
    own.hooks[event] ??= [];
    let group = own.hooks[event].find((entry) => entry.matcher === matcher);
    if (!group) { group = { ...(matcher === undefined ? {} : { matcher }), hooks: [] }; own.hooks[event].push(group); }
    group.hooks ??= [];
    if (!group.hooks.some((entry) => entry.command === hook.command)) group.hooks.push(hook);
  }
  if (statusLine && !own.statusLine) own.statusLine = statusLine;
  return own;
}

const COLUMN_OF_STATE = { geplant: "Backlog", aktiv: "Building", pruefung: "Review", fertig: "Done", blockiert: "Blocked" };
const READY = { herkunft: "herkunft", agenten: "jeder", mensch: "person" };

/** Die Einstellungen des alten Harness als Felder des neuen: [{ feld, wert }]. Nur, was dort wirklich gesetzt war. */
export function oldSettings(harness) {
  const read = (name) => { try { return readJson(path.join(harness, name)) ?? {}; } catch { return {}; } };
  const shared = read(".rootwork-harness.json"); const local = read(".rootwork-harness.local.json");
  const karten = { ...shared.karten, ...local.karten };
  const accounts = { ...shared.accounts, ...local.accounts };
  const assignees = typeof karten.zustaendigeVorgabe === "string" ? [karten.zustaendigeVorgabe] : Array.isArray(karten.zustaendigeVorgabe) ? karten.zustaendigeVorgabe : undefined;
  const columns = Object.fromEntries(Object.entries(karten.spalten ?? {}).filter(([state, name]) => COLUMN_OF_STATE[state] && name !== COLUMN_OF_STATE[state]).map(([state, name]) => [COLUMN_OF_STATE[state], name]));
  const readyFrom = Array.isArray(karten.readyVon) ? karten.readyVon.filter((name) => COLUMNS.includes(name)) : [];
  const ram = read(path.join("runtime", "voice", "system-profile.json")).overrides?.freeRamFloorGb;
  return [
    ["ready", READY[karten.ready]],
    ["readyAus", readyFrom.length ? readyFrom : undefined],
    ["board.spalten", Object.keys(columns).length ? columns : undefined],
    ["board.felder", karten.felder?.namen],
    ["board.titelMax", karten.titelMax],
    ["board.zustaendige", assignees],
    ["zugaengeUebersicht", accounts.uebersicht === undefined ? undefined : accounts.uebersicht !== "aus"],
    ["anmeldungWarnTage", accounts.jahreszugangWarnTage],
    ["untergrenzeGb", ram],
    ["sperren.arbeitsweg", { ...shared.arbeitsweg, ...local.arbeitsweg }.sperre === false ? "aus" : undefined],
  ].filter(([, wert]) => wert !== undefined).map(([feld, wert]) => ({ feld, wert }));
}

/** Die Git-Hooks pre-push des alten Harness in diesen Repos. */
export async function oldPrePush(repos) {
  const found = [];
  for (const repo of repos) {
    const dir = await hooksDir(repo);
    const file = dir ? path.join(dir, "pre-push") : null;
    if (file && isFile(file) && String(readText(file)).includes(PRE_PUSH_MARK) && !found.includes(file)) found.push(file);
  }
  return found;
}

export function moveFile(from, to) {
  if (!isFile(from) || fs.existsSync(to)) return false;
  fs.renameSync(from, to);
  return true;
}
