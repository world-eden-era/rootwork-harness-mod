// Arbeitsweg-Sperre: Jede Arbeit steht auf einer Karte. Angehalten wird, wer eine Datei ändert, löscht oder festhält (Commit), ohne an einer Karte zu arbeiten, wer eine Karte an den
// Kartenbefehlen vorbei schließt oder verschiebt (board-writes.mjs), wer ausliefert, solange an der Karte noch etwas offen ist, und wer Test oder Prüfung bescheinigt, ohne es zu dürfen
// (board-reports.mjs). Auf den Wegen von super-board baut nicht die Sitzung, in der der Mensch schreibt, sondern ein Bauer. Fragen, Planen, Kartenpflege und Aufräumen in Git bleiben frei.
// Helfer und Unterpunkte laufen auf der Karte der Sitzung weiter: Aus der Arbeit an einer Karte entsteht keine zweite.
// Sie darf nur dort anhalten, wo eine Karte möglich ist. Ist GitHub nicht zu lesen oder hat das Projekt dort kein Repo, sagt sie das und lässt weiterarbeiten; sonst stünde alles still.
// Was ein eigenes Skript schreibt, sieht sie vorher nicht; das zeigt sich beim Commit und am Ende der Antwort (unseen.mjs).
import path from "node:path";
import { WAY_NAMES } from "../lib/defaults.mjs";
import { comparable, isDirectory, isInside } from "../lib/files.mjs";
import { projectOf } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { branchesOf } from "./approval.mjs";
import { forgedMark, wrongReport } from "./board-reports.mjs";
import { boardRefusal } from "./board-writes.mjs";
import { changedFiles, commits, ignored } from "./changed-files.mjs";
import { deliveries, readPullOf } from "./release.mjs";
import { answer, commands, currentBranch, gitFolder, writtenFiles } from "./shell.mjs";
import { before } from "./unseen.mjs";

const NAMES = { plan: "der Plan", problem: "Problem", intent: "Intent", goal: "Goal", scope: "Scope" };
// Laufzeitdaten, Pläne und was super-board in der Hauptsitzung selbst schreibt (Zustände, Laufberichte, Beschreibungen, Entscheidungen, Wörterliste) gehören zur Kartenpflege, das Innere von .git
// zum Aufräumen in Git; Einstellungen und Zugänge haben eigene Sperren.
const FREE = /^(?:runtime|\.rootwork-harness|\.accounts|\.secrets)(?:\/|$)|(?:^|\/)(?:\.claude\/(?:plans|super-board|state)|docs\/(?:super-board|super-qa|agents|adr)|\.scratch|\.out-of-scope)(?:\/|$)|(?:^|\/)\.git\/.|(?:^|\/)(?:glossary|context)(?:-map)?\.md$/iu;
// Beim Einrichten trägt super-board sich dort ein.
const SET_UP = /(?:^|\/)(?:agents\.md|claude\.md|\.gitignore|\.claude\/settings\.json)$/iu;
const RETRY_MS = 10 * 60 * 1000;
const REREAD_MS = 30 * 60 * 1000;

const listed = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} und ${words.at(-1)}`);
const say = (level, text) => answer(level, `${level === "sperre" ? "Angehalten" : "Hinweis"}: ${text}`);
const openSteps = (count) => (count === 1 ? "ist noch ein Schritt" : `sind noch ${count} Schritte`);
const NO_CARD = "Diese Sitzung arbeitet an keiner Karte, und jede Arbeit steht auf einer.";
const HOW = "Gibt es die Karte schon, beginne sie mit „harness karte beginnen <Nummer>“ und arbeite ihre Unterpunkte dort ab, statt neue Karten anzulegen. Sonst leg eine an („harness karte --hilfe“) und beginne sie.";

const load = (file) => import(new URL(file, import.meta.url).href);
const session = (ctx) => store.read(ctx.harness, ctx.session);

/** Ein Satz, den Claude je Anlass nur einmal liest; im Fenster bleibt er stehen, bis die Sitzung an einer Karte arbeitet. */
async function once(ctx, key, text) {
  if (session(ctx)?.gesagt?.[key]) return null;
  await store.update(ctx.harness, ctx.session, (record) => { record.gesagt = { ...record.gesagt, [key]: Date.now() }; record.hinweis = text; });
  return { hint: `Hinweis: ${text}` };
}

/** Warum es für dieses Projekt gerade keine Karte geben kann, oder null. */
async function impossible(ctx, projekt) {
  const known = session(ctx)?.ohneKarte;
  if (known && known.projekt === projekt && Date.now() - known.zeit < RETRY_MS) return known.grund;
  const github = await load("../cards/github.mjs");
  const name = projekt ? `Das Projekt ${projekt}` : "Der Harness-Ordner selbst";
  let grund = null;
  try { await github.demandIssues(ctx, await github.repoOf(ctx, projekt), { projekt }); }
  catch (error) {
    grund = error.code === "KEIN_REPO" ? `${name} hat kein Repo auf GitHub, darum gibt es hier keine Karten und die Kartensperre hält nicht an.`
      : `Die Kartensperre prüft gerade nicht, weil sich die Karten nicht lesen lassen: ${error.message} Leg die Karte nach, sobald das wieder geht.`;
  }
  if (grund) await store.update(ctx.harness, ctx.session, (record) => { record.ohneKarte = { projekt, grund, zeit: Date.now() }; });
  return grund;
}

async function withoutCard(ctx, level, projekt, text) {
  const reason = await impossible(ctx, projekt);
  if (reason) return once(ctx, `ohne:${projekt ?? ""}`, reason);
  if (level !== "sperre") return once(ctx, "keine", text);
  await store.update(ctx.harness, ctx.session, (record) => { record.hinweis = text; });
  return say(level, text);
}

// ---------- Beim Arbeiten ----------

const within = (ctx, file) => path.relative(comparable(ctx.harness), comparable(file)).replaceAll("\\", "/");
/** Ob eine Datei keine Karte braucht: außerhalb des Harness oder Kartenpflege. */
export const isFree = (ctx, file) => !isInside(file, ctx.harness) || FREE.test(within(ctx, file));
/** Ob eine dieser Dateien zum Projekt gehört; was Git übergeht (node_modules, dist), tut es nicht. */
async function anyKept(files) {
  for (const file of files) if (!await ignored(file)) return true;
  return false;
}

async function whileWorking(files, ctx, level) {
  const mine = files.filter((file) => !isFree(ctx, file));
  if (!mine.length) return null;
  const { cardRef, promptCard } = await load("../sessions/index.mjs");
  const folder = isDirectory(mine[0]) ? mine[0] : path.dirname(mine[0]);
  const projekt = projectOf(ctx.harness, folder);
  const card = cardRef(ctx, { folder });
  if (card) return (await notItself(mine.filter((file) => !SET_UP.test(within(ctx, file))), ctx, level, card)) ?? gaps(ctx, level, card, folder);
  // Ein Helfer im Lauf von super-board: Die Karten dazu sind beansprucht (software/launch.mjs).
  if (ctx.agent && session(ctx)?.lauf?.projekt === projekt) return null;
  if (!await anyKept(mine)) return null;
  const named = promptCard(ctx);
  const { weg } = await wayFor(ctx, projekt);
  const next = byHuman(ctx) && weg ? ` Gebaut wird sie danach von einem Bauer, nicht von dieser Sitzung (${WAY_NAMES[weg]}).` : "";
  return withoutCard(ctx, level, projekt, named ? `Diese Sitzung hat Karte ${named} noch nicht begonnen. Beginne sie mit „harness karte beginnen ${named}“ und führ den Schritt danach noch einmal aus.${next}` : `${NO_CARD} ${HOW}${next}`);
}

/** Ob in dieser Sitzung der Mensch schreibt: kein Agent, kein eigener Lauf ohne Menschen davor und nicht als Bauer, Tester, Planer oder Helfer gestartet. Sich selbst so zu nennen zählt nicht. */
function byHuman(ctx) {
  const record = session(ctx);
  const typ = store.pluginType(ctx.agentType) ?? store.startedAs(record) ?? store.givenType(record);
  return !ctx.agent && record?.bedient !== false && [null, "orchestrator"].includes(typ);
}

/** Der Weg von super-board, der hier gilt ({ weg, etikett }), sonst { weg: null }. `card`: die Karte mit ihren Etiketten. */
async function wayFor(ctx, projekt, card = {}) {
  const [{ cardWay }, { onBoard }] = await Promise.all([load("../sessions/index.mjs"), load("../cards/way.mjs")]);
  const { weg, etikett } = cardWay(ctx, { labels: card.labels, eltern: card.eltern?.labels, projekt });
  return { weg: onBoard(weg) ? weg : null, etikett };
}

/** Auf den Wegen von super-board steuert die Sitzung des Menschen nur; gebaut wird von einem Bauer. */
async function notItself(files, ctx, level, { projekt, nummer }) {
  if (!files.length || !byHuman(ctx)) return null;
  const { stand, gesagt, unlesbar } = session(ctx) ?? {};
  const key = `selbst:${projekt ?? ""}#${nummer}`;
  if ((level !== "sperre" && gesagt?.[key]) || Date.now() - (unlesbar ?? 0) < RETRY_MS) return null;
  if (stand?.nummer === nummer && stand.projekt === projekt && !(await wayFor(ctx, projekt, stand.karte)).weg) return null;
  // Vor dem Anhalten zählt, was jetzt an der Karte steht; ist sie nicht zu lesen, geht die Arbeit weiter.
  const card = await (await load("../cards/index.mjs")).readCard(ctx, { projekt, nummer }).catch(() => null);
  if (!card) await store.update(ctx.harness, ctx.session, (record) => { record.unlesbar = Date.now(); });
  const { weg, etikett } = card?.offen ? await wayFor(ctx, projekt, card) : {};
  if (!weg || !await anyKept(files)) return null;
  const text = `Hier gilt „${WAY_NAMES[weg]}“, und dabei baut diese Sitzung nicht selbst: Starte den Lauf mit „/super-board run“ (Skill board-abarbeiten) oder gib Karte ${nummer} einem Bauer (Agent „rootwork-harness:bauer“). `
    + `Soll diese Sitzung sie selbst bauen, entscheidet das der Mensch: Er stellt sie im Fenster auf „${WAY_NAMES.direkt}“${etikett ? "" : ` oder „${WAY_NAMES.einfach}“`}, oder du gibst nach seinem Wort „harness sitzung art direkt${projekt ? ` --projekt ${projekt}` : ""}“ ein.`;
  return level === "sperre" ? say(level, text) : once(ctx, key, text);
}

/** Ein Commit ohne Karte ist Arbeit ohne Karte: Dort zeigt sich auch, was ein eigenes Skript geschrieben hat. */
async function atCommit(list, ctx, level) {
  for (const { dir, files } of await commits(list)) {
    const projekt = projectOf(ctx.harness, dir);
    if (!projekt || !ctx.settings.projekte[projekt] || files.every((file) => isFree(ctx, file))) continue;
    const { cardRef } = await load("../sessions/index.mjs");
    const record = session(ctx);
    // Festgehalten wird oft erst nach dem Abschluss; und im Lauf von super-board stehen die Karten schon fest.
    if (cardRef(ctx, { folder: dir }) || [...(record?.fertig ?? []), ...store.runsOf(record)].some((entry) => entry.projekt === projekt)) continue;
    return withoutCard(ctx, level, projekt, `${NO_CARD} Auch dieser Commit gehört zu einer. ${HOW}`);
  }
  return null;
}

/** Was an der Karte fehlt, einmal je Karte. Alle halbe Stunde wird sie neu gelesen: Ist sie inzwischen zu, geht die Arbeit nicht auf ihr weiter. */
async function gaps(ctx, level, card, folder) {
  const key = `${card.projekt ?? ""}#${card.nummer}`;
  const read = session(ctx)?.gelesen?.[key];
  if (read && Date.now() - read < REREAD_MS) return null;
  let full;
  try { full = await (await load("../sessions/index.mjs")).current(ctx, ctx.session, ctx.agent, folder); }
  catch (error) {
    await store.update(ctx.harness, ctx.session, (record) => { record.gelesen = { ...record.gelesen, [key]: Date.now() - REREAD_MS + RETRY_MS }; });
    return once(ctx, `lesen:${key}`, `Karte ${card.nummer} lässt sich gerade nicht lesen, darum prüft die Kartensperre nicht, was an ihr fehlt: ${error.message}`);
  }
  await store.update(ctx.harness, ctx.session, (record) => {
    if (full?.offen === false) store.closeCard(record, card);
    else record.gelesen = { ...record.gelesen, [key]: Date.now() };
  });
  if (full?.offen === false) return say(level, `Karte ${card.nummer} ist inzwischen geschlossen. ${HOW}`);
  if (!full) return null;
  // Der Auftrag einer Unterkarte steht an ihrer Auftragskarte, die Schritte einer Auftragskarte sind ihre Unterkarten.
  const { punkte, plan } = (await load("../cards/text.mjs")).missing(full.text ?? "");
  const gaps = [...(plan && !full.unterkarten?.gesamt ? ["plan"] : []), ...(full.eltern ? [] : punkte)];
  return gaps.length ? once(ctx, `fehlt:${key}`, `An der Karte ${card.nummer} fehlt noch: ${listed(gaps.map((name) => NAMES[name]))}. Trage das mit „harness karte ergaenzen ${card.nummer}“ nach.`) : null;
}

// ---------- Ausliefern ----------

// Den eigenen Stand von GitHub nachzuziehen liefert nichts aus.
const FROM_REMOTE = /^(?:(?:origin|upstream)\/.+|FETCH_HEAD|@\{u(?:pstream)?\})$/u;
/** Ob ein Aufruf auf diesem Rechner in einen geschützten Zweig zusammenführt; dann der Ordner. */
function mergesInto(command, branches) {
  const at = command.program === "git" ? command.words.indexOf("merge") : -1;
  const sources = at < 0 ? [] : command.words.slice(at + 1).filter((word) => !word.startsWith("-"));
  if (!sources.length || sources.every((word) => FROM_REMOTE.test(word))) return null;
  const dir = gitFolder(command);
  return branches.includes(currentBranch(dir)) ? dir : null;
}

async function atDelivery(input, list, ctx, level) {
  const branches = branchesOf(ctx.settings);
  const merged = list.map((command) => mergesInto(command, branches)).find(Boolean);
  const actions = await deliveries(input, ctx);
  if (!merged && !actions.length) return null;
  const folder = merged ?? actions[0].dir ?? ctx.cwd;
  const projekt = projectOf(ctx.harness, folder);
  const { cardRef, current } = await load("../sessions/index.mjs");
  const pull = actions.find((action) => action.pull);
  const ref = (pull ? await cardOfPull(ctx, pull, projekt) : null) ?? cardRef(ctx, { folder });
  // Hochgeladen wird oft erst, nachdem die Karte zu ist.
  const finished = (session(ctx)?.fertig ?? []).some((entry) => entry.projekt === projekt);
  if (!ref) return finished ? null : withoutCard(ctx, level, projekt, `Zum Ausliefern gehört eine Karte. ${NO_CARD} ${HOW}`);
  let card;
  try { card = await current(ctx, ctx.session, ctx.agent, folder, ref); }
  catch (error) { return say(level, `Karte ${ref.nummer} lässt sich gerade nicht lesen, darum ist nicht klar, ob sie fertig ist: ${error.message} Versuch es danach noch einmal.`); }
  const open = card?.plan?.filter((step) => step.stand !== "erledigt").length ?? 0;
  if (!card || finished) return null;
  // Auf dem Software-Weg stehen die Haken im Pull Request; darüber wacht das Prüfgate von super-board.
  if (pull && card.danach === "software") return null;
  if (!card.plan?.length && !card.unterkarten?.gesamt) return say(level, `Die Karte ${ref.nummer} hat keinen Plan: Trage ihn mit „harness karte ergaenzen ${ref.nummer} -- <Schritt> <Schritt>“ nach und führe den Befehl danach noch einmal aus.`);
  return open ? say(level, `An der Karte ${ref.nummer} ${openSteps(open)} offen: Erledige und hake ab, dann führe den Befehl noch einmal aus.`) : null;
}

async function cardOfPull(ctx, action, projekt) {
  const nummer = (await readPullOf(ctx, action))?.karten[0];
  return nummer ? { projekt, nummer } : null;
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.arbeitsweg;
  if (!ctx.session) return null;
  const { command, file_path: file, notebook_path: notebook } = input.tool_input ?? {};
  const list = typeof command === "string" ? commands(command, ctx.cwd) : [];
  // Auch wenn die Sperre aus ist: Wer einen Bericht schrieb, muss beim Abschließen noch feststehen.
  const report = await wrongReport(command, list, ctx, level);
  if (level === "aus") return null;
  const refused = report ?? await forgedMark(ctx, { line: command, list, tool: input.tool_name, input: input.tool_input }) ?? await boardRefusal(ctx, { line: command, list, input: input.tool_input });
  if (refused) return say(level, refused);
  const files = typeof command === "string" ? list.flatMap((entry) => [...writtenFiles(entry), ...changedFiles(entry)]) : [file ?? notebook].filter((name) => typeof name === "string").map((name) => path.resolve(ctx.cwd, name));
  const stopped = (await atDelivery(input, list, ctx, level)) ?? (await atCommit(list, ctx, level)) ?? await whileWorking(files, ctx, level);
  if (typeof command === "string" && !stopped?.block) await before(ctx, command, list);
  return stopped;
}
