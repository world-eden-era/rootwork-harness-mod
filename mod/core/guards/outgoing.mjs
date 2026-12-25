// Was eine Auslieferung hinausträgt: welche Dateien, und zu welcher Karte ihre Commits gehören (gerufen von way.mjs). Nach jedem `git commit` merkt sich der Harness an der Sitzung, an welcher
// Karte er entstand; nennt sein Betreff eine Karte, an der sie arbeitete („Suche gebaut (#12)“), gilt die. So geht Angefangenes an der nächsten Karte nicht mit einer fertigen hinaus, auch wenn sein Bauer schon aufgehört hat, und eine fertige wartet nicht auf eine andere, die läuft.
// Ein Commit heißt hier nach der Zeit seines Verfassers und seinem Betreff: Beides behält er, wenn Git ihn umsetzt (rebase, cherry-pick), seine Prüfsumme nicht.
// Grenze: Was ein Mensch, ein eigenes Skript oder ein anderer Rechner eincheckt, hat keinen Vermerk. Dann zählt wie bisher, wann die laufende Karte begann (way.mjs).
import path from "node:path";
import { run } from "../lib/exec.mjs";
import { projectDir, projectOf } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { commits, readGit, workTree } from "./changed-files.mjs";
import { readPullOf } from "./release.mjs";
import { commands } from "./shell.mjs";

const load = (file) => import(new URL(file, import.meta.url).href);
const KEY = "--format=%at %s";
/** So viele Commits merkt sich eine Sitzung; ein Lauf hat selten mehr als ein paar je Karte. */
const KEPT = 200;
/** Nennt die Ausgabe den Commit nicht (`git commit -q`), zählt der letzte, wenn er so frisch ist, dass er aus diesem Befehl stammt. */
const FRESH_MS = 2 * 60000;

const git = async (dir, ...args) => {
  const ran = await run("git", ["--no-optional-locks", "-C", dir, ...args], { timeoutMs: 5000 });
  return ran.code === 0 ? ran.stdout : null;
};
const names = async (dir, ...args) => (await git(dir, ...args))?.split("\0").map((name) => name.trim()).filter(Boolean) ?? null;
const lines = async (dir, ...args) => (await git(dir, ...args))?.split("\n").map((line) => line.trim()).filter(Boolean) ?? null;
const DIFF = ["diff", "--name-only", "--no-renames", "-z"];

/** Ob das nur die Dateien sind, die das Einrichten von super-board im Projekt angelegt hat: Die gehören zu keiner Karte, und ohne sie beginnt kein Lauf. Auch in einer Arbeitskopie des Projekts. */
export async function onlySetUp(ctx, projekt, files) {
  if (!files.length) return false;
  const main = projectDir(ctx.harness, ctx.settings, projekt);
  const inMain = (file) => { const top = workTree(path.dirname(file)); return top ? path.join(main, path.relative(top, file)) : file; };
  return (await load("../software/commands.mjs")).areSetUp(ctx, projekt, files.map(inMain));
}

// ---------- Nach einem Commit ----------

export async function handle(input, ctx) {
  const line = input.tool_input?.command;
  if (!ctx.session || typeof line !== "string") return null;
  const dirs = [...new Set(commands(line, ctx.cwd).map(readGit).filter((call) => call?.verb === "commit").map((call) => call.dir))];
  if (!dirs.length) return null;
  // Git nennt jeden neuen Commit so: „[main 1a2b3c4] Betreff“.
  const named = [...JSON.stringify(input.tool_response ?? "").matchAll(/\[[^\][]{1,200}?\b([0-9a-f]{7,40})\] /gu)].map(([, id]) => id);
  const { cardRef } = await load("../sessions/index.mjs");
  for (const dir of dirs) {
    const projekt = projectOf(ctx.harness, dir);
    const record = store.read(ctx.harness, ctx.session);
    if (!projekt) continue;
    const mine = [...store.cardsOf(record), ...(record?.fertig ?? [])].filter((entry) => entry.projekt === projekt);
    // Festgehalten wird oft erst nach dem Abschluss.
    const running = [cardRef(ctx, { folder: dir }), ...mine].find((entry) => entry?.projekt === projekt);
    if (!running) continue;
    // Halbes wird oft erst eingecheckt, wenn schon die nächste Karte läuft. Eine Nummer, an der diese Sitzung nie war, ist die eines Pull Requests.
    const cardFor = (key) => { const named = [...key.matchAll(/(?<![\w/&])#(\d+)\b/gu)].map((match) => Number(match[1])); return mine.find((entry) => named.includes(entry.nummer)) ?? running; };
    const last = named.length ? [] : ((await lines(dir, "log", "-1", "--format=%H %ct")) ?? []).map((text) => text.split(" ")).filter(([, zeit]) => Number(zeit) * 1000 > Date.now() - FRESH_MS).map(([id]) => id);
    const found = [];
    for (const id of [...named, ...last]) {
      const [key] = (await lines(dir, "log", "-1", KEY, id)) ?? [];
      const files = key && await names(dir, "show", "--name-only", "--format=", "-z", id);
      if (key) found.push({ key, projekt, nummer: files?.length && await onlySetUp(ctx, projekt, files.map((name) => path.resolve(workTree(dir), name))) ? null : cardFor(key).nummer });
    }
    const known = new Set((named.length ? [] : store.remembered(ctx.harness)).flatMap((entry) => entry.commits ?? []).map((entry) => entry.key));
    const fresh = found.filter((entry) => !known.has(entry.key));
    if (fresh.length) await store.update(ctx.harness, ctx.session, (now) => { now.commits = [...fresh, ...(now.commits ?? []).filter((entry) => !fresh.some((other) => other.key === entry.key))].slice(0, KEPT); });
  }
  return null;
}

// ---------- Vor dem Ausliefern ----------

const has = (rest, ...flags) => rest.some((word) => flags.includes(word));
const VALUED = /^(?:-m|-F|-s|-X|--message|--file|--strategy|--strategy-option)$/u;
/**
 * Welche Stände ein Push hinausträgt, wenn dieselbe Zeile vorher Zweige wechselt, zusammenführt oder von GitHub nachzieht: [{ von, nach }], zusammengeführte mit `dazu`. null: Es steht nicht fest,
 * zum Beispiel nach „git stash pop“ oder „git cherry-pick“.
 */
function sources(action, list) {
  const made = new Map();
  let at = "HEAD";
  const merged = [];
  const known = (name) => (name === "HEAD" ? at : made.get(name) ?? name);
  if (action.after) for (const { verb, rest } of list.map(readGit).filter(Boolean)) {
    const plain = rest.filter((word, i) => !word.startsWith("-") && !VALUED.test(rest[i - 1] ?? ""));
    if (["checkout", "switch"].includes(verb)) {
      if (!plain.length || plain.length > 2 || rest.includes("--")) return null;
      if (has(rest, "-b", "-B", "-c", "-C", "--create")) { made.set(plain[0], known(plain[1] ?? "HEAD")); at = made.get(plain[0]); } else if (plain.length === 1) at = known(plain[0]); else return null;
    } else if (verb === "merge") {
      if (!plain.length || has(rest, "--abort", "--quit", "--continue")) return null;
      merged.push(...plain.map(known));
    } else if (verb === "pull" || verb === "rebase") {
      // Was schon auf GitHub liegt, trägt der Push nicht noch einmal hinaus.
      if (verb === "pull" ? plain[0] && plain[0] !== action.fern : !plain.length || !plain.every((ref) => ref.startsWith(`${action.fern}/`))) return null;
    } else if ((verb === "stash" && !/^(?:push|list|show|save)$/u.test(plain[0] ?? "push")) || /^(?:cherry-pick|revert|reset|am|apply|restore|read-tree)$/u.test(verb)) return null;
  }
  const ways = action.wege.map(({ von, nach }) => ({ von: known(von), nach }));
  return [...ways, ...merged.map((von) => ({ von, nach: ways[0].nach, dazu: true }))];
}

/** Die Dateien, die eine Auslieferung am Ziel ändert, gemessen am Zielzweig und nicht daran, ob irgendein Zweig sie schon auf GitHub hat; null, wenn es nicht feststeht. `list`: die Befehle der Zeile. */
async function delivered(ctx, action, list, projekt) {
  const { kind, dir } = action;
  const top = workTree(dir);
  if (!top) return null;
  const inside = (found) => found?.map((name) => path.resolve(top, name)) ?? null;
  if (kind === "merge") {
    const repo = action.pull?.repo && await (await load("../cards/github.mjs")).repoOf(ctx, projekt).catch(() => null);
    return action.pull?.repo && action.pull.repo.toLowerCase() !== repo?.toLowerCase() ? null : inside((await readPullOf(ctx, action))?.dateien);
  }
  if (kind === "local" && action.holt?.length === 1) return inside(await names(dir, ...DIFF, `${action.auf ?? "HEAD"}...${action.holt[0]}`, "--"));
  if (kind !== "push" || !action.wege?.length || !action.fern) return null;
  const ways = sources(action, list);
  if (!ways) return null;
  // Was dieselbe Zeile vorher eincheckt, geht mit.
  const files = action.after ? (await commits(list)).flatMap((commit) => commit.files) : [];
  for (const { von, nach, dazu } of ways) {
    const target = `refs/remotes/${action.fern}/${nach}`;
    // Kennt dieser Rechner den Zielzweig nicht, geht der ganze Stand hinaus.
    const found = (nach && await names(dir, ...DIFF, ...(dazu ? [`${target}...${von}`] : [target, von]), "--")) ?? await names(dir, "ls-tree", "-r", "--name-only", "-z", von);
    if (!found) return null;
    files.push(...inside(found));
  }
  return [...new Set(files)];
}

/** Ob alles, was hinausgeht, nur vom Einrichten von super-board stammt. */
export async function onlySetUpGoes(ctx, actions, list, projekt) {
  for (const action of actions) {
    const files = await delivered(ctx, action, list, projekt);
    if (!files || !await onlySetUp(ctx, projekt, files)) return false;
  }
  return true;
}

/** Die Commits, die eine Auslieferung hinausträgt, der jüngste zuerst: [{ id, key }]; null, wenn es nicht feststeht. */
async function outgoing(action, list) {
  const { kind, dir } = action;
  const read = async (von, ...without) => (await lines(dir, "log", "--no-merges", "--format=%H %at %s", von, "--not", ...without))?.map((line) => ({ id: line.slice(0, line.indexOf(" ")), key: line.slice(line.indexOf(" ") + 1) })) ?? null;
  if (kind === "local") return action.holt?.length === 1 ? read(action.holt[0], action.auf ?? "HEAD") : null;
  // Live geht der Stand dieses Ordners; geprüft ist davon, was schon auf dem Hauptzweig bei GitHub liegt.
  if (kind === "live") { for (const name of ["HEAD", "main", "master"]) { const found = await read("HEAD", `refs/remotes/origin/${name}`); if (found) return found; } return read("HEAD", "--remotes"); }
  if (kind !== "push" || !action.wege?.length || !action.fern) return null;
  const found = [];
  for (const { von, nach } of sources(action, list) ?? [{}]) {
    const some = von ? (nach && await read(von, `refs/remotes/${action.fern}/${nach}`)) ?? await read(von, "--remotes") : null;
    if (!some) return null;
    found.push(...some);
  }
  return found;
}

/**
 * Zu welchen Karten gehört, was hinausgeht: { karten: [Nummern], unbekannt, vor }. `unbekannt`: Etwas davon trägt keinen Vermerk, oder es steht nicht fest, was hinausgeht. `vor(nummer)` nennt den
 * letzten Commit vor dem ersten dieser Karte, wenn davor noch etwas anderes hinausginge. `laufend`: die Karte, zu der gehört, was dieselbe Zeile erst eincheckt.
 */
export async function carried(ctx, actions, list, projekt, laufend) {
  const marks = new Map(store.remembered(ctx.harness).flatMap((record) => record.commits ?? []).filter((entry) => entry.projekt === projekt).map((entry) => [entry.key, entry.nummer]));
  const karten = new Set();
  let unbekannt = false;
  let going = [];
  for (const action of actions) {
    const found = await outgoing(action, list);
    if (!found) { unbekannt = true; continue; }
    going = found.length > going.length ? found : going;
    for (const { key } of found) if (!marks.has(key)) unbekannt = true; else if (marks.get(key) !== null) karten.add(marks.get(key));
    if (action.after && list.some((command) => readGit(command)?.verb === "commit")) if (laufend) karten.add(laufend); else unbekannt = true;
  }
  const vor = (nummer) => { const first = going.findLastIndex(({ key }) => marks.get(key) === nummer); return first >= 0 ? going[first + 1]?.id.slice(0, 10) ?? null : null; };
  return { karten: [...karten], unbekannt, vor };
}
