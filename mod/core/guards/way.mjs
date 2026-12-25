// Arbeitsweg-Sperre: Jede Arbeit steht auf einer Karte. Angehalten wird, wer eine Datei ändert, löscht oder festhält (Commit), ohne an einer Karte zu arbeiten, wer eine Karte an den
// Kartenbefehlen vorbei schließt oder verschiebt (board-writes.mjs), wer ausliefert, solange an der Karte noch etwas offen ist, und wer Test oder Prüfung bescheinigt, ohne es zu dürfen
// (board-reports.mjs). Auf den Wegen von super-board baut nicht die Sitzung, in der der Mensch schreibt, sondern ein Bauer. Fragen, Planen, Kartenpflege und Aufräumen in Git bleiben frei.
// Helfer und Unterpunkte laufen auf der Karte der Sitzung weiter: Aus der Arbeit an einer Karte entsteht keine zweite.
// Sie darf nur dort anhalten, wo eine Karte möglich ist. Ist GitHub nicht zu lesen oder hat das Projekt dort kein Repo, sagt sie das und lässt weiterarbeiten; sonst stünde alles still.
// Was ein eigenes Skript schreibt, sieht sie vorher nicht; das zeigt sich beim Commit und am Ende der Antwort (unseen.mjs).
import path from "node:path";
import { WAY_NAMES } from "../lib/defaults.mjs";
import { run } from "../lib/exec.mjs";
import { comparable, isDirectory, isInside } from "../lib/files.mjs";
import { projectOf } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { forgedMark, wrongReport } from "./board-reports.mjs";
import { boardRefusal } from "./board-writes.mjs";
import { changedFiles, commits, dirtyFiles, ignored, workTree } from "./changed-files.mjs";
import { deliveries, readPullOf } from "./release.mjs";
import { answer, commands, gitCall, writtenFiles } from "./shell.mjs";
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

const byHuman = (ctx) => store.byHuman(session(ctx), ctx);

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
    + `Soll diese Sitzung sie selbst bauen, entscheidet das der Mensch: Er stellt sie im Fenster auf „${WAY_NAMES.direkt}“${etikett ? "" : ` oder „${WAY_NAMES.einfach}“`}, oder er sagt „Direkt“ im Chat, und du gibst danach „harness sitzung art direkt${projekt ? ` --projekt ${projekt}` : ""}“ ein.`;
  return level === "sperre" ? say(level, text) : once(ctx, key, text);
}

/** Ein Commit ohne Karte ist Arbeit ohne Karte: Dort zeigt sich auch, was ein eigenes Skript geschrieben hat. */
async function atCommit(list, ctx, level) {
  for (const { dir, files } of await commits(list)) {
    const projekt = projectOf(ctx.harness, dir);
    if (!projekt || !ctx.settings.projekte[projekt] || files.every((file) => isFree(ctx, file))) continue;
    if (await onlySetUp(ctx, projekt, files)) continue;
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

/** Ob das nur die Dateien sind, die das Einrichten von super-board im Projekt angelegt hat: Die gehören zu keiner Karte, und ohne sie beginnt kein Lauf. */
const onlySetUp = async (ctx, projekt, files) => files.length > 0 && (await load("../software/commands.mjs")).areSetUp(ctx, projekt, files);

const gitNames = async (dir, ...args) => {
  const ran = await run("git", ["--no-optional-locks", "-C", dir, ...args], { timeoutMs: 5000 });
  return ran.code === 0 ? ran.stdout.split("\0").map((name) => name.trim()).filter(Boolean) : null;
};
const DIFF = ["diff", "--name-only", "--no-renames", "-z"];
/**
 * Die Dateien, die eine Auslieferung am Ziel ändert, gemessen am Zielzweig und nicht daran, ob irgendein Zweig sie schon auf GitHub hat; null, wenn es nicht feststeht. `list`: die Befehle der Zeile.
 */
async function delivered(ctx, action, list, projekt) {
  const { kind, dir } = action;
  const top = workTree(dir);
  if (!top) return null;
  const inside = (names) => names?.map((name) => path.resolve(top, name)) ?? null;
  if (kind === "merge") {
    const repo = action.pull?.repo && await (await load("../cards/github.mjs")).repoOf(ctx, projekt).catch(() => null);
    return action.pull?.repo && action.pull.repo.toLowerCase() !== repo?.toLowerCase() ? null : inside((await readPullOf(ctx, action))?.dateien);
  }
  if (kind === "local" && action.holt?.length === 1) return inside(await gitNames(dir, ...DIFF, `${action.auf ?? "HEAD"}...${action.holt[0]}`, "--"));
  if (kind !== "push" || !action.wege?.length || !action.fern) return null;
  // Was dieselbe Zeile vorher eincheckt, geht mit; holt sie andere Arbeit dazu, steht der Inhalt nicht fest.
  const moved = action.after ? await commits(list) : [];
  if (action.after && list.some((command) => MOVES_OTHER.test(gitVerb(command)))) return null;
  const files = moved.flatMap((commit) => commit.files);
  for (const { von, nach } of action.wege) {
    // Kennt dieser Rechner den Zielzweig nicht, geht der ganze Stand hinaus.
    const found = (nach && await gitNames(dir, ...DIFF, `refs/remotes/${action.fern}/${nach}`, von, "--")) ?? await gitNames(dir, "ls-tree", "-r", "--name-only", "-z", von);
    if (!found) return null;
    files.push(...inside(found));
  }
  return [...new Set(files)];
}
const MOVES_OTHER = /^(?:merge|rebase|pull|cherry-pick|revert|reset|checkout|switch|am)$/u;
const gitVerb = (command) => (command.program === "git" ? command.words[gitCall(command).at] ?? "" : "");

/** Ob seit dem Beginn dieser Karte etwas entstand, das jetzt mit hinausgeht. Weiß niemand, wann sie begann, gilt es als ja. */
async function workedSince(ctx, { projekt, nummer }, action) {
  if (action.after) return true; // ein Commit in derselben Zeile
  // Wer den Ordner selbst hochlädt („vercel --prod“), nimmt auch mit, was noch nicht eingecheckt ist.
  if (action.kind === "live") {
    const top = workTree(action.dir);
    const files = top ? await dirtyFiles(top) : null;
    if (!files || files.some(({ file }) => !isFree(ctx, file))) return true;
  }
  const seit = store.begunAt(session(ctx), { projekt, nummer });
  const ran = await run("git", ["-C", action.dir, "log", "-1", "--format=%ct", (action.commit ?? "HEAD").split(" ")[0]], { timeoutMs: 5000 });
  return !seit || ran.code !== 0 || Number(ran.stdout) >= Math.floor(seit / 1000);
}

/** Ob alles, was hinausgeht, nur vom Einrichten von super-board stammt. */
async function onlySetUpGoes(ctx, actions, list, projekt) {
  for (const action of actions) {
    const files = await delivered(ctx, action, list, projekt);
    if (!files || !await onlySetUp(ctx, projekt, files)) return false;
  }
  return true;
}

async function atDelivery(input, ctx, level, list) {
  const actions = await deliveries(input, ctx);
  if (!actions.length) return null;
  const folder = actions[0].dir ?? ctx.cwd;
  const projekt = projectOf(ctx.harness, folder);
  if (projekt && await onlySetUpGoes(ctx, actions, list, projekt)) return null;
  const { cardRef, current } = await load("../sessions/index.mjs");
  const pull = actions.find((action) => action.pull);
  const ref = (pull ? await cardOfPull(ctx, pull, projekt) : null) ?? cardRef(ctx, { folder });
  // Hochgeladen wird oft erst, nachdem die Karte zu ist.
  const finished = (session(ctx)?.fertig ?? []).filter((entry) => entry.projekt === projekt);
  if (!ref) return finished.length ? null : withoutCard(ctx, level, projekt, `Zum Ausliefern gehört eine Karte. ${NO_CARD} ${HOW}`);
  let card;
  try { card = await current(ctx, ctx.session, ctx.agent, folder, ref); }
  catch (error) { return say(level, `Karte ${ref.nummer} lässt sich gerade nicht lesen, darum ist nicht klar, ob sie fertig ist: ${error.message} Versuch es danach noch einmal.`); }
  const open = card?.plan?.filter((step) => step.stand !== "erledigt").length ?? 0;
  if (!card || finished.some((entry) => entry.nummer === ref.nummer)) return null;
  // Läuft inzwischen schon die nächste Karte, geht der Stand der fertigen hinaus, solange von der neuen nichts dabei ist.
  const worked = async () => { for (const action of actions) if (await workedSince(ctx, ref, { ...action, dir: action.dir ?? folder })) return true; return false; };
  if (!pull && finished.length && !await worked()) return null;
  // Auf dem Software-Weg stehen die Haken im Pull Request; darüber wacht das Prüfgate von super-board.
  if (pull && card.danach === "software") return null;
  if (!card.plan?.length && !card.unterkarten?.gesamt) return say(level, `Die Karte ${ref.nummer} hat keinen Plan: Trage ihn mit „harness karte ergaenzen ${ref.nummer} -- <Schritt> <Schritt>“ nach und führe den Befehl danach noch einmal aus.`);
  // Eine Änderung an der Datenbank ist Arbeit mitten in der Karte, oft selbst einer ihrer Schritte; das Ja des Menschen dazu verlangt release.mjs.
  if (!open || actions.every((action) => action.kind === "database")) return null;
  const earlier = pull || !finished.length ? "" : actions.every((action) => action.kind === "live")
    ? ` Willst du nur die fertige Karte ${finished[0].nummer} live stellen, leg ihren Stand in einen eigenen Ordner („git worktree add .claude/worktrees/fertig <Commit>“) und führ den Befehl dort aus.` : ` Willst du nur die fertige Karte ${finished[0].nummer} hochladen, nenn im Befehl den letzten Commit davor („git push origin <Commit>:main“).`;
  return say(level, `An der Karte ${ref.nummer} ${openSteps(open)} offen: Erledige und hake ab, dann führe den Befehl noch einmal aus.${earlier}`);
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
  const report = await wrongReport(ctx, { line: command ?? "", list, tool: input.tool_name, input: input.tool_input, level });
  if (level === "aus") return null;
  const refused = report ?? await forgedMark(ctx, { line: command, list, tool: input.tool_name, input: input.tool_input }) ?? await boardRefusal(ctx, { line: command, list, input: input.tool_input });
  if (refused) return say(level, refused);
  const files = typeof command === "string" ? list.flatMap((entry) => [...writtenFiles(entry), ...changedFiles(entry)]) : [file ?? notebook].filter((name) => typeof name === "string").map((name) => path.resolve(ctx.cwd, name));
  const wrong = await (await load("./card-work.mjs")).wrongWork(ctx, { input, list, files, free: FREE }); if (wrong) return say(level, wrong);
  const stopped = (await atDelivery(input, ctx, level, list)) ?? (await atCommit(list, ctx, level)) ?? await whileWorking(files, ctx, level);
  if (typeof command === "string" && !stopped?.block) await before(ctx, command, list);
  return stopped;
}
