// Der alte Harness: wo er liegt (im selben Ordner, seit dem Umstellen in der Sicherung, im Nachbarordner „<Name>-alt“ oder in einem genannten Ordner), was er in einem Harness-Ordner eingetragen hat
// (Aufrufe in .claude/settings.json und settings.local.json, sein Git-Hook pre-push) und welche seiner Einstellungen der neue übernimmt. Fremde Aufrufe und Hooks bleiben. Gelesen wird nur.
import fs from "node:fs";
import path from "node:path";
import { liesKontenRegister } from "../accounts/einstellungen.mjs";
import { ghBenutzerLesen } from "../accounts/env.mjs";
import { COLUMNS } from "../lib/defaults.mjs";
import { comparable, damageOf, isDirectory, isFile, readJson, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { OLD_FILES } from "../lib/root.mjs";
import { readOwn, settingsFile, value } from "../lib/settings.mjs";
import { ownCommand } from "../system/words.mjs";
import { hooksDir } from "../update/repos.mjs";
import { stored } from "./fields.mjs";
import { backupsOf } from "./record.mjs";

const OLD_HOOKS = ["accounts-start", "arbeitsweg-sperre", "credential-scan-warn", "dashboard-ensure", "datenschutz-guard", "dod-guard", "freigabe-erfassen", "freigabe-sperre", "github-delete-guard",
  "onboarding-start", "ontologie-check", "owner-rules-start", "package-context", "pollution-warn", "pretool-regeln", "project-context", "prompt-form", "repo-status", "session-roles", "statusline", "uncommitted-warn", "unlazy-stop", "zugangsdaten-guard"];
export const PRE_PUSH_MARK = "# rootwork-freigabe pre-push";

const pattern = (settings) => new RegExp(`[\\\\/]\\.claude[\\\\/](${[...OLD_HOOKS, ...value(settings, "umstellung.alteHooks")].join("|")})\\.js(?![\\w-])`, "u");
const isPlain = (own) => own !== null && typeof own === "object" && !Array.isArray(own);

// Zwei Dateien (OLD_FILES) und ein Ordner, die es nur beim alten Harness gibt. Der Ordner .rootwork-harness zählt nicht: Den teilt er sich mit dem neuen.
export const isOldHarness = (dir) => OLD_FILES.some((name) => isFile(path.join(dir, name))) || isDirectory(path.join(dir, "harness-core"));

/** Der alte Harness zu diesem Ordner: { ordner, ort, weitere? } mit ort „hier“, „sicherung“, „daneben“ oder „genannt“; null, wenn es keinen gibt. `from` ist ein genannter Ordner, `weitere` sind die übrigen Sicherungen, wenn er in mehreren liegt. */
export function findOld(harness, from = null) {
  if (from) {
    const dir = path.resolve(from);
    if (!isDirectory(dir)) throw new HarnessError(`Den genannten Ordner des alten Harness (${dir}) gibt es nicht.`, "ALT_FEHLT");
    if (!isOldHarness(dir)) throw new HarnessError(`In ${dir} liegt kein alter Harness. Dort müsste eine der Dateien ${OLD_FILES.join(" oder ")} liegen.`, "ALT_FEHLT");
    if (comparable(dir) !== comparable(harness)) return { ordner: dir, ort: "genannt" };
  }
  if (isOldHarness(harness)) return { ordner: harness, ort: "hier" };
  const backups = backupsOf(harness);
  if (backups.length) {
    const ordner = backups.find(isOldHarness) ?? backups.at(-1);
    return { ordner, ort: "sicherung", ...(backups.length > 1 ? { weitere: backups.filter((dir) => dir !== ordner) } : {}) };
  }
  const beside = `${path.resolve(harness)}-alt`;
  return isOldHarness(beside) ? { ordner: beside, ort: "daneben" } : null;
}

/** Alle Ordner, in denen dieser alte Harness liegt. */
export const placesOf = ({ ordner, weitere = [] }) => [ordner, ...weitere];

function parse(file) {
  const damage = damageOf(file);
  if (damage) throw new HarnessError(`${damage} Repariere die Datei oder benenn sie um; bis dahin wird nichts aus ihr übernommen.`, "ALTE_EINSTELLUNG_KAPUTT");
  return readJson(file);
}

/** Die Datei ohne die alten Aufrufe: { next, removed: [{event, matcher, hook}], statusLine }. null, wenn nichts Altes drinsteht. `moved(command)` sagt, ob ein Aufruf etwas startet, das beim Umstellen wegzieht. */
export function strip(file, settings, moved = () => false) {
  const own = parse(file);
  if (!own) return null;
  const old = pattern(settings);
  const isOld = (entry) => { const command = String(entry?.command ?? ""); return old.test(command) || moved(command); };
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
// „direkt“ hieß in der ersten Fassung der Weg, der jetzt „einfach“ heißt, „allgemein“ der erweiterte; „superboard“ ist der Name aus dem alten Harness.
const WAY = { direkt: "einfach", einfach: "einfach", allgemein: "erweitert", superboard: "erweitert", erweitert: "erweitert", software: "software" };
const ADDRESS = /^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/u;
// Was hier steht, wird gelesen oder ist nur die Kennung der Datei; jedes andere gesetzte Feld wird als nicht übernommen genannt.
const KNOWN = new Set(["schemaVersion", "packageContract", "karten.ready", "karten.readyVon", "karten.spalten", "karten.felder", "karten.titelMax", "karten.zustaendigeVorgabe", "accounts.uebersicht",
  "accounts.jahreszugangWarnTage", "accounts.standard", "accounts.modus", "accounts.jahreszugang", "accounts.anmeldepruefung", "accounts.bind", "accounts.behalte", "accounts.mcp", "accounts.alle", "arbeitsweg.sperre", "arbeitsweg.standard", "agentenkonto.login", "firm.rootworkUrl", "roadmap.adresse"]);
// Ein Abschnitt, von dem hier nichts bekannt ist, wird nur einmal genannt, nicht mit jedem Feld.
const keysOf = (own) => Object.entries(own).flatMap(([key, inner]) => (isPlain(inner) && [...KNOWN].some((name) => name.startsWith(`${key}.`)) ? Object.keys(inner).map((name) => `${key}.${name}`) : [key]));
const onOff = (entry) => (entry === undefined ? undefined : entry !== "aus" && entry !== false);
const text = (entry) => (typeof entry === "string" && entry.trim() !== "" ? entry.trim() : undefined);

/**
 * Was im alten Harness eingestellt ist: { felder: [{ feld, wert }], ready, rootwork, fremd: [Name] }. `ready` wird nur genannt (readyWords), `felder` sind Einstellungen des neuen Harness, `rootwork` ist die Adresse für das Zugangs-Profil,
 * `fremd` nennt, was gesetzt ist und hier keinen Platz hat. Eine beschädigte Datei wirft mit ihrem Namen. `harness` ist der neue Harness: Liegt der alte in dessen Sicherung, sind seine Laufzeitdaten dort geblieben.
 */
export function readOld(old, harness = old.ordner) {
  const { ordner, ort } = old;
  const runtime = ort === "sicherung" ? harness : ordner;
  const read = (name) => parse(path.join(placesOf(old).find((dir) => isFile(path.join(dir, name))) ?? ordner, name)) ?? {};
  const shared = read(".rootwork-harness.json"); const local = read(".rootwork-harness.local.json");
  const both = (name) => ({ ...(isPlain(shared[name]) ? shared[name] : {}), ...(isPlain(local[name]) ? local[name] : {}) });
  const karten = both("karten"); const accounts = both("accounts"); const firm = both("firm"); const arbeitsweg = both("arbeitsweg");
  // Stand im alten Ordner schon einmal das Plugin, gehören seine Einstellungen dazu; im eigenen Ordner sind das die, die ohnehin gelten.
  const plugin = ["daneben", "genannt"].includes(ort) && isFile(settingsFile(ordner)) ? readOwn(ordner) : {};
  const assignees = typeof karten.zustaendigeVorgabe === "string" ? [karten.zustaendigeVorgabe] : Array.isArray(karten.zustaendigeVorgabe) ? karten.zustaendigeVorgabe : undefined;
  const columns = Object.fromEntries(Object.entries(karten.spalten ?? {}).filter(([state, name]) => COLUMN_OF_STATE[state] && name !== COLUMN_OF_STATE[state]).map(([state, name]) => [COLUMN_OF_STATE[state], name]));
  const readyFrom = Array.isArray(karten.readyVon) ? karten.readyVon.filter((name) => COLUMNS.includes(name)) : [];
  const ram = (parse(path.join(runtime, "runtime", "voice", "system-profile.json")) ?? {}).overrides?.freeRamFloorGb;
  const page = readText(path.join(runtime, "runtime", "roadmap", "artefakt.txt"))?.split(/\r?\n/u).map((line) => line.trim()).find((line) => ADDRESS.test(line));
  // Der alte Harness fragte je Sitzung nach dem Weg; eine feste Vorgabe gab es nur manchmal. Ohne sie zählt, was der Mensch zuletzt gewählt hat.
  const way = stored(plugin, "arbeitsweg") ?? arbeitsweg.standard ?? lastWay(ordner);
  const felder = [
    ["arbeitsweg", WAY[way]],
    ["readyAus", readyFrom.length ? readyFrom : undefined],
    ["board.spalten", Object.keys(columns).length ? columns : undefined],
    ["board.felder", karten.felder?.namen],
    ["board.titelMax", karten.titelMax],
    ["board.zustaendige", assignees],
    ["board.agentenkonto", text(both("agentenkonto").login) ?? text(plugin.board?.agentenkonto)],
    ["zugaengeUebersicht", onOff(accounts.uebersicht)],
    ["konten.standard", text(accounts.standard)],
    ["konten.modus", accounts.modus],
    ["konten.jahreszugang", onOff(accounts.jahreszugang)],
    ["konten.anmeldepruefung", onOff(accounts.anmeldepruefung)],
    ["konten.bindung", accounts.bind],
    ["konten.behalte", accounts.behalte],
    ["konten.mcp", accounts.mcp],
    ["konten.alle", accounts.alle],
    ["anmeldungWarnTage", accounts.jahreszugangWarnTage],
    ["untergrenzeGb", ram],
    ["sperren.arbeitsweg", arbeitsweg.sperre === false ? "aus" : undefined],
    ["roadmap.adresse", [both("roadmap").adresse, plugin.roadmap?.adresse, page].find((entry) => ADDRESS.test(entry ?? ""))],
    // Ob dieser Harness einer Firma gehört, las die Roadmap bisher aus der alten Datei; die zieht beim Umstellen weg.
    ["roadmap.art", Object.keys(firm).length ? "firma" : undefined],
  ].filter(([, wert]) => wert !== undefined).map(([feld, wert]) => ({ feld, wert }));
  const dropped = [
    ...(way !== undefined && !WAY[way] ? [`der Arbeitsweg „${way}“`] : []),
    ...(Array.isArray(karten.readyVon) ? karten.readyVon.filter((name) => !COLUMNS.includes(name)).map((name) => `karten.readyVon („${name}“)`) : []),
  ];
  const strange = [...new Set([shared, local].flatMap(keysOf))].filter((name) => !KNOWN.has(name) && !/^[$_]/u.test(name));
  // Diese Liste schützt Daten der Firma; sie wird nie still übergangen.
  const privacy = ["daneben", "genannt"].includes(ort) && isFile(path.join(ordner, ".rootwork-datenschutz.json")) ? ["die Liste der geschützten Daten (.rootwork-datenschutz.json)"] : [];
  return { felder, ready: karten.ready ?? null, rootwork: [text(firm.rootworkUrl), text(both("rootwork").adresse)].find((entry) => ADDRESS.test(entry ?? "")) ?? null, fremd: [...dropped, ...strange, ...privacy] };
}
/** Der Satz zu „ready“: Es stammt aus einer Zeit mit anderen Wegen und ließe Karten ohne den Menschen beginnen, darum kommt es nicht mit. "" ohne den alten Wert, oder wenn hier schon jemand gewählt hat. */
export const readyWords = (harness, { ready }) => (ready === null || stored(readOwn(harness), "ready") !== undefined ? "" : `Die Einstellung „ready“ des alten Harness (${ready}) wird nicht übernommen. Hier gilt: Nach Ready ziehst du die Karte selbst; nur auf dem einfachen Weg genügt dein Auftrag im Chat. Soll Claude Karten mit deinem Wortlaut selbst beginnen dürfen, stellst du es um mit: ${ownCommand(harness, ["einstellung", "setzen", "--feld", "ready", "--wert", "herkunft"])}`);
/** Nur die Einstellungen als Felder des neuen Harness. */
export const oldSettings = (harness) => readOld({ ordner: harness, ort: "hier" }).felder;

/** Der Name des Wegs, den der Mensch im alten Harness zuletzt für eine Sitzung gewählt hat, oder undefined. */
function lastWay(dir) {
  const folder = path.join(dir, ".claude", "state", "arbeitsweg");
  let names = [];
  try { names = fs.readdirSync(folder).filter((name) => name.endsWith(".json")); } catch { return undefined; }
  let last = null;
  for (const name of names) {
    let choice;
    // Der Zustand einer einzelnen alten Sitzung, keine Einstellung: Ein unlesbarer zählt nicht.
    try { choice = readJson(path.join(folder, name))?.choice; } catch { continue; }
    const at = Date.parse(choice?.at ?? "");
    if (choice?.source === "fenster" && at > (last?.at ?? 0)) last = { at, name: choice.way };
  }
  return last?.name;
}

/** Name und E-Mail für Git, die der alte Harness für dieses Konto hatte ({} ohne Eintrag): nach dem Namen des Kontos, sonst nach seinem Anmeldenamen bei GitHub. */
export function oldIdentity(old, slug, login) {
  if (!old || !["daneben", "genannt"].includes(old.ort)) return {};
  const accounts = path.join(old.ordner, ".accounts");
  const { konten } = liesKontenRegister(accounts);
  const same = Object.keys(konten).find((name) => login && ghBenutzerLesen(path.join(accounts, name, "gh"))?.toLowerCase() === login.toLowerCase());
  return konten[slug]?.git ?? konten[same]?.git ?? {};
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
