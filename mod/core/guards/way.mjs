// Arbeitsweg-Sperre: Jede Arbeit steht auf einer Karte. Angehalten wird, wer eine Datei ändert, ohne an einer Karte zu arbeiten, wer eine Karte an den Kartenbefehlen vorbei schließt, wer
// ausliefert, solange an der Karte noch etwas offen ist, und wer Test oder Prüfung in der Form von super-board bescheinigt, ohne es zu dürfen (board-reports.mjs). Fragen, Planen,
// Kartenpflege und Aufräumen in Git bleiben frei. Helfer und Unterpunkte laufen auf der Karte der Sitzung weiter: Aus der Arbeit an einer Karte entsteht keine zweite.
// Sie darf nur dort anhalten, wo eine Karte möglich ist. Ist GitHub nicht zu lesen oder hat das Projekt dort kein Repo, sagt sie das und lässt weiterarbeiten; sonst stünde alles still.
// Grenze: Was ein eigenes Skript schreibt, sieht sie nicht.
import path from "node:path";
import { comparable, isInside } from "../lib/files.mjs";
import { projectOf } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { branchesOf } from "./approval.mjs";
import { wrongReport } from "./board-reports.mjs";
import { deliveries, readPullOf } from "./release.mjs";
import { answer, commands, currentBranch, gitFolder, readGh, writtenFiles } from "./shell.mjs";

const NAMES = { plan: "der Plan", problem: "Problem", intent: "Intent", goal: "Goal", scope: "Scope" };
// Laufzeitdaten, Pläne und die eigenen Dateien von super-board gehören zur Kartenpflege; Einstellungen und Zugänge haben eigene Sperren.
const FREE = /^(?:runtime|\.rootwork-harness|\.accounts|\.secrets)(?:\/|$)|(?:^|\/)\.claude\/(?:plans|super-board|state)(?:\/|$)/u;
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

async function whileWorking(files, ctx, level) {
  const inside = (file) => isInside(file, ctx.harness) && !FREE.test(path.relative(comparable(ctx.harness), comparable(file)).replaceAll("\\", "/"));
  const file = files.find(inside);
  if (!file) return null;
  const { cardRef, promptCard } = await load("../sessions/index.mjs");
  const folder = path.dirname(file);
  const card = cardRef(ctx, { folder });
  if (card) return gaps(ctx, level, card, folder);
  // Ein Helfer im Lauf von super-board: Die Karten dazu sind beansprucht (software/launch.mjs).
  if (ctx.agent && session(ctx)?.lauf?.projekt === projectOf(ctx.harness, folder)) return null;
  const named = promptCard(ctx);
  return withoutCard(ctx, level, projectOf(ctx.harness, folder), named ? `Diese Sitzung hat Karte ${named} noch nicht begonnen. Beginne sie mit „harness karte beginnen ${named}“ und führ den Schritt danach noch einmal aus.` : `${NO_CARD} ${HOW}`);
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

// ---------- Eine Karte an den Kartenbefehlen vorbei schließen ----------

/** Welche Karte ein Aufruf von gh schließt: { nummer, repo, ohneErgebnis } oder null; `nummer` ist null, wenn sie nicht dasteht. */
function closing(command) {
  const call = readGh(command, ["-c", "--comment", "-r", "--reason", "--duplicate-of", "-f", "-F", "--field", "--raw-field", "-X", "--method", "-H", "--header", "-q", "--jq", "--input"]);
  if (!call) return null;
  const [area, verb, target] = call.verbs;
  if (area === "issue" && verb === "close") {
    const link = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/iu.exec(target ?? "");
    const reason = call.flag("-r", "--reason") ?? (call.flag("--duplicate-of") ? "duplicate" : "");
    return { nummer: Number(link?.[2] ?? /^#?(\d+)$/u.exec(target ?? "")?.[1]) || null, repo: link?.[1] ?? call.flag("-R", "--repo"), ohneErgebnis: /not.planned|duplicate/iu.test(reason) };
  }
  if (area !== "api") return null;
  const text = command.words.join(" ");
  if (/\bcloseIssue\b/u.test(text)) return { nummer: null, repo: null, ohneErgebnis: false };
  const found = /repos\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)$/u.exec(verb ?? "");
  return found && /\bstate=["']?closed/iu.test(text) ? { nummer: Number(found[2]), repo: found[1], ohneErgebnis: /state_reason=["']?(?:not_planned|duplicate)/iu.test(text) } : null;
}

async function atClosing(list, ctx, level) {
  for (const command of list) {
    const found = closing(command);
    if (!found) continue;
    const { nummer } = found;
    if (!nummer) return say(level, "Karten schließt der Befehl „harness karte abschliessen <Nummer>“; er prüft, ob alles erledigt, getestet und geprüft ist.");
    const github = await load("../cards/github.mjs");
    const own = await github.githubRepo(command.cwd);
    const repo = found.repo ?? own;
    // Ein Repo, das kein Projekt dieses Harness ist, hat hier keine Karten.
    const projekt = await github.projectOfRepo(ctx, repo);
    if (!repo || projekt === undefined) continue;
    if (found.ohneErgebnis) {
      const { namesCard } = await load("../cards/owner.mjs");
      if (namesCard(ctx, nummer)) continue;
      return say(level, `Karte ${nummer} ohne Ergebnis zu schließen entscheidet der Mensch: Frag ihn im Chat danach und nenn die Kartennummer.`);
    }
    try {
      const raw = await github.readIssue(ctx, repo, nummer, { projekt });
      if (raw.offen) await (await load("../cards/index.mjs")).demandDone(ctx, { projekt, raw });
    } catch (error) {
      return say(level, `${error.message} Danach schließt „harness karte abschliessen ${nummer}“ die Karte.`);
    }
  }
  return null;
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
  if (report) return say(level, report);
  const files = typeof command === "string" ? list.flatMap(writtenFiles) : [file ?? notebook].filter((name) => typeof name === "string").map((name) => path.resolve(ctx.cwd, name));
  const wrong = await (await load("./card-work.mjs")).wrongWork(ctx, { input, list, files, free: FREE }); if (wrong) return say(level, wrong);
  return (await atClosing(list, ctx, level)) ?? (await atDelivery(input, list, ctx, level)) ?? whileWorking(files, ctx, level);
}
