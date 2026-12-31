// Karten auf GitHub (Fragen 20, 21, 32, 40, 42): lesen, anlegen, abhaken, verschieben, zurückgeben, abschließen. Alles, was der Harness an Karten schreibt, läuft hier
// durch; Kommentare werden nur angehängt, nur der Statuskommentar einer Sitzung wird geändert. Welcher Arbeitsweg an einer Karte gilt, sagt way.mjs; was Test und Prüfung zählen, sagt
// proof.mjs. Vorlagen: harness-core/karten/direkt-befehle.mjs, ready.mjs, bericht.mjs.
import path from "node:path";
import { COLUMNS, ROLE_NAMES, TYPES } from "../lib/defaults.mjs";
import { withLock } from "../lib/lock.mjs";
import { someOf } from "../lib/names.mjs";
import { pool } from "../lib/pool.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { seitenId } from "../roadmap/page.mjs";
import { isDecision } from "../rules/card.mjs";
import * as sessions from "../sessions/store.mjs";
import * as cache from "./cache.mjs";
import * as gitHub from "./github.mjs";
import { howToQuote, namesCard, saidByOwner } from "./owner.mjs";
import { builtBy, counts, demandProof, evidences, nextRound, reported, valid } from "./proof.mjs";
import { quality } from "./quality.mjs";
import { addLine, addSteps, checklist, fromOwner, markOf, missing, points, proofLine, proofsAt, saysNothing, splitSteps, supplement, tickLines, tooShort, withMark, withoutMarks, withoutSection, withPlan } from "./text.mjs";
import { labelLook, mayLabel, onBoard, wayLabel, wayOf, waysOn } from "./way.mjs";

const WHO = { bauer: "builder", tester: "qa", pruefer: "reviewer", orchestrator: "orchestrator", planer: "orchestrator", sitzung: "builder" };
const RUNNING = ["laeuft", "fehlgeschlagen"];
const STATUS_WORDS = { laeuft: "läuft", fehlgeschlagen: "fehlgeschlagen", wartet: "wartet", fertig: "fertig" };

const settingFor = (ctx, projekt, field) => effective(ctx.settings, { sitzung: ctx.session, projekt }, field).wert;
const sessionId = (ctx) => ctx.session ?? "hand";
const now = () => new Date().toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const cardKey = (repo, nummer) => `${repo}#${nummer}`;
const locked = (ctx, repo, nummer, action) => withLock(path.join(runtimeDir(ctx.harness), "locks"), `karte:${cardKey(repo, nummer)}`, action, { waitMs: 60000 });
const number = (nummer) => {
  const found = /^#?(\d{1,7})$/u.exec(String(nummer ?? "").trim());
  if (!found) throw new HarnessError("Es fehlt die Nummer der Karte, zum Beispiel 12.", "KARTE_FEHLT");
  return Number(found[1]);
};
/** In einer Claude-Sitzung schreibt immer sie selbst: Mit einer anderen Kennung wäre sie sonst ihr eigener Tester und Prüfer. Nur das Fenster und ein Mensch nennen mit --sitzung eine als Ziel. */
export function demandSelf(ctx) {
  if (ctx.person || !ctx.session || ctx.session === ctx.env.CLAUDE_CODE_SESSION_ID) return;
  throw new HarnessError("An einer Karte schreibst du immer als diese Sitzung, nie als eine andere: Lass --sitzung weg. Testen und prüfen soll jemand anderes? Starte dafür einen eigenen Agenten (tester, pruefer).", "FREMDE_SITZUNG");
}
/** Als was gerade geschrieben wird: der echte Typ des Agenten oder der Sitzung; hat sie keinen, der aus dem Aufruf, sonst der der Karte, sonst die Rolle der Sitzung. */
export function typeFor(ctx, typ) {
  demandSelf(ctx);
  if (typ && !ROLE_NAMES[typ]) throw new HarnessError(`Den Agententyp „${typ}“ gibt es nicht. Es gibt: ${TYPES.join(", ")}.`, "TYP_UNBEKANNT");
  const record = ctx.session ? sessions.read(ctx.harness, ctx.session) : null;
  const real = sessions.pluginType(ctx.agentType) ?? (ctx.agent ? null : sessions.startedAs(record));
  if (real && typ && typ !== real && !ctx.person) throw new HarnessError(`Du bist als ${ROLE_NAMES[real]} gestartet, nicht als ${ROLE_NAMES[typ]}: Lass --typ weg oder starte dafür einen eigenen Agenten.`, "FALSCHER_TYP");
  const board = onBoard(settingFor(ctx, record?.projekt ?? ctx.project, "arbeitsweg"));
  return real ?? typ ?? sessions.cardsOf(record).find((entry) => ctx.agent && entry.agent === ctx.agent)?.typ ?? sessions.typeOf(record) ?? (board ? "orchestrator" : "sitzung");
}
/** Der Weg einer gelesenen Karte für diese Sitzung. */
const wayFor = (ctx, projekt, raw, sitzung = ctx.session) => wayOf(ctx, { labels: raw.labels, eltern: raw.eltern?.labels, projekt, sitzung });

export const columnName = (ctx, column) => value(ctx.settings, "board.spalten")?.[column] ?? column;
/** Die Spalte des Harness zu einem Namen (eigener Name vom Board oder der englische), oder null. */
export const columnKey = (ctx, name) => COLUMNS.find((column) => [column, columnName(ctx, column)].some((entry) => entry.toLowerCase() === String(name ?? "").trim().toLowerCase())) ?? null;

/** Dieselbe Spalte; hält bei einem Namen an, den es nicht gibt. */
export function demandColumn(ctx, name) {
  const column = columnKey(ctx, name);
  if (!column) throw new HarnessError(`Die Spalte „${name}“ gibt es nicht. Es gibt: ${COLUMNS.join(", ")}.`, "SPALTE_UNBEKANNT");
  return column;
}

/** Gemerkte Stände sind nach einem Schreiben überholt. */
async function forget(ctx) {
  if (ctx.session && sessions.read(ctx.harness, ctx.session)) await sessions.update(ctx.harness, ctx.session, (record) => { delete record.stand; });
}

/** Ändert, was sich diese Sitzung und ihre Agenten zu einer Karte gemerkt haben, an der sie gerade arbeiten. Fremde Sitzungen fasst niemand an: Schon das Schreiben ließe eine abgestürzte als laufend gelten. */
async function noteCard(ctx, repo, nummer, change) {
  const mine = (record) => sessions.cardsOf(record).filter((entry) => cardKey(entry.repo, entry.nummer).toLowerCase() === cardKey(repo, nummer).toLowerCase());
  if (ctx.session && mine(sessions.read(ctx.harness, ctx.session)).length) await sessions.update(ctx.harness, ctx.session, (record) => mine(record).forEach(change));
}

/** Diese Karte ist nicht mehr in Arbeit, sie wartet: auf die Freigabe, auf eine Antwort oder darauf, dass ihr Pull Request zusammengeführt wird. Sie nimmt keiner anderen den Platz (sessions/index.mjs, busyCards). */
const waiting = (ctx, { repo, nummer }) => noteCard(ctx, repo, nummer, (entry) => { entry.zaehlt = false; });

async function readRaw(ctx, projekt, nummer) {
  const repo = await gitHub.repoOf(ctx, projekt);
  return { repo, raw: await gitHub.readIssue(ctx, repo, number(nummer), { projekt }) };
}

// --- Lesen ------------------------------------------------------------------

const latestStatus = (comments) => comments.map((comment) => ({ ...comment, mark: markOf(comment.body) })).filter((comment) => comment.mark?.art === "status")
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] ?? null;

/** Der Stand, den eine Sitzung dieses Rechners nur hier vermerkt hat (Einstellung „board.statuskommentar“ aus). */
const localStatus = (records, key) => records.filter((record) => record.staende?.[key]).map((record) => ({ updatedAt: record.staende[key].zeit, mark: { art: "status", sitzung: record.id, ...record.staende[key] } }))
  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

/** Die Statuskommentare der Sitzungen dieses Rechners an der Karte, die nicht unter den letzten 20 stehen, einzeln nachgelesen. */
async function olderStatus(ctx, raw, projekt, records) {
  const known = new Set(raw.kommentare.map((comment) => comment.id));
  const missing = records.map((record) => record.status?.[cardKey(raw.repo, raw.nummer)]).filter((id) => id && !known.has(id));
  return (await Promise.all(missing.map((id) => gitHub.commentById(ctx, id, { projekt }).catch(() => null)))).filter(Boolean);
}

export const address = (ctx, projekt, repo, nummer) => {
  const profile = settingFor(ctx, projekt, "profil");
  // Rootwork zeigt nur Karten angebundener Boards; zu jeder anderen führte sein Link ins Leere.
  const rootwork = settingFor(ctx, projekt, "kartenInRootwork") && ctx.settings.profile.find((entry) => entry.id === profile)?.dienste?.rootwork?.adresse;
  const roadmap = ctx.settings.roadmap.adresse;
  return {
    rootwork: rootwork ? `${String(rootwork).replace(/\/+$/u, "")}/#/projects?karte=${repo}/${nummer}` : "",
    roadmap: roadmap ? `${roadmap}#${projekt ? seitenId(projekt) : ""}/${nummer}` : "",
  };
};

const BY_COLUMN = { Building: "bauer", QA: "tester", Review: "pruefer" };

/** Eine Karte in der Form des Fensters (mod/types `Karte`), dazu Spalte, Text und die vier Punkte. */
async function toCard(ctx, projekt, raw, spalte, records = sessions.all(ctx.harness), aeltere = null) {
  const comments = [...raw.kommentare, ...(aeltere ?? (await olderStatus(ctx, raw, projekt, records)))];
  const status = latestStatus(comments) ?? localStatus(records, cardKey(raw.repo, raw.nummer));
  const here = status && records.find((record) => record.id === status.mark.sitzung);
  const running = status && RUNNING.includes(status.mark.stand) && !here?.ende;
  const steps = checklist(raw.text);
  let current = -1;
  if (running) {
    const named = Number(status.mark.schritt) - 1;
    current = steps[named] && !steps[named].done ? named : steps.findIndex((step) => !step.done);
  }
  const { weg, danach } = wayFor(ctx, projekt, raw, status?.mark.sitzung ?? null);
  const column = columnKey(ctx, spalte) ?? spalte;
  const typ = status?.mark.typ ?? BY_COLUMN[column] ?? null;
  const nameOf = (mark, author) => (mark?.sitzung ? (records.find((record) => record.id === mark.sitzung)?.name ?? (ROLE_NAMES[mark.typ] ?? "Sitzung")) : author?.login ?? "GitHub");
  return {
    nummer: raw.nummer, titel: raw.titel, projekt: projekt ?? path.basename(ctx.harness), weg, danach,
    // Auf dem einfachen und direkten Weg ist „orchestrator“ ohne Eintrag nur die Vorgabe eines Boards und zählt nicht.
    agententyp: typ === "sitzung" || (!onBoard(weg) && (!typ || (typ === "orchestrator" && (!here || sessions.typeOf(here) !== "orchestrator")))) ? null : typ,
    plan: steps.map((step, index) => ({ text: step.text, stand: step.done ? "erledigt" : index === current ? status.mark.stand : "offen" })),
    kommentare: raw.kommentare.filter((comment) => markOf(comment.body)?.art !== "status").map((comment) => ({ sitzung: nameOf(markOf(comment.body), comment.author), zeit: comment.createdAt, text: withoutMarks(comment.body) })),
    ...(status ? { zuletzt: Date.parse(status.updatedAt) } : {}),
    adresse: address(ctx, projekt, raw.repo, raw.nummer),
    spalte: column, url: raw.url, repo: raw.repo, offen: raw.offen, zustaendige: raw.zustaendige, labels: raw.labels, eltern: raw.eltern, unterkarten: raw.unterkarten,
    ...points(raw.text),
  };
}

const columnOn = (raw, board) => raw.felder.find((field) => field.board === board?.id)?.spalte ?? null;
export async function readCard(ctx, { projekt = ctx.project, nummer }) {
  const { raw } = await readRaw(ctx, projekt, nummer);
  const board = raw.felder.length ? await gitHub.boardOf(ctx, raw.repo, { projekt }) : null;
  return { ...(await toCard(ctx, projekt, raw, columnOn(raw, board))), text: raw.text };
}

const statusFilter = (ctx, columns) => `status:${columns.map((column) => columnName(ctx, column)).map((name) => (/[\s,]/u.test(name) ? `"${name}"` : name)).join(",")}`;

/** Ob der Mensch diese Karte beauftragt hat: an ihr selbst oder an der Auftragskarte darüber. Die Liste zeigt es, die Freigabe verlangt es (demandRelease). */
const ordered = ({ text, labels, eltern }) => fromOwner(text, labels) || Boolean(eltern && fromOwner(eltern.text, eltern.labels));

/** Die offenen Karten einer Spalte im Repo des Projekts, je mit Zuständigen und dem, was zur Arbeit fehlt. */
export async function listColumn(ctx, { projekt = ctx.project, spalte }) {
  const column = demandColumn(ctx, spalte);
  const repo = await gitHub.repoOf(ctx, projekt);
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  if (!board) throw noBoard();
  if (!optionOf(ctx, board, column)) throw missingColumn(ctx, column);
  const found = await gitHub.boardItems(ctx, board.id, statusFilter(ctx, [column]), { projekt, max: ctx.settings.board.listeMax });
  const karten = found.karten.map((item) => item.karte).filter((card) => card.offen && card.repo?.toLowerCase() === repo.toLowerCase()).map((card) => {
    const gaps = missing(card.text);
    const { weg, danach } = wayFor(ctx, projekt, card);
    // Eine Auftragskarte wird nicht selbst gebaut; geprüft werden ihre Unterkarten.
    const guete = card.unterkarten.gesamt ? { fehler: [], hinweise: [] } : quality(card.text, { board: onBoard(danach) });
    return { nummer: card.nummer, titel: card.titel, weg, zustaendige: card.zustaendige, fehlt: gaps.punkte, inSpec: gaps.inSpec, beauftragt: ordered(card), plan: checklist(card.text).length, guete, unterkarten: card.unterkarten, url: card.url };
  });
  return { spalte: column, karten, abgeschnitten: found.mehr, ...(board.unklar ? { hinweis: gitHub.unclearBoard(repo, board) } : {}) };
}

/** Das Board eines Projekts, wie GitHub es gerade zeigt: { repo, karten: [{ spalte, karte, aeltere }], meldungen }. Ohne Repo oder Board sind es keine Karten. */
async function readBoard(ctx, projekt, filter, records) {
  const repo = await gitHub.repoOf(ctx, projekt).catch((error) => (error.code === "KEIN_REPO" ? null : Promise.reject(error)));
  const board = repo && (await gitHub.boardOf(ctx, repo, { projekt }));
  if (!board) return { repo, karten: [], meldungen: [] };
  const max = ctx.settings.board.listeMax;
  const found = await gitHub.boardItems(ctx, board.id, filter, { projekt, kommentare: true, max });
  const karten = await pool(found.karten.filter((item) => item.karte.repo?.toLowerCase() === repo.toLowerCase()), cache.AT_ONCE, async (item) => ({ ...item, aeltere: await olderStatus(ctx, item.karte, projekt, records) }));
  return { repo, karten, meldungen: [
    ...(board.unklar ? [gitHub.unclearBoard(repo, board)] : []),
    ...(found.mehr ? [`Auf dem Board von ${projekt} sind mehr als ${max} Karten in Arbeit; gezeigt werden nur so viele.`] : []),
  ] };
}

/** Ein Satz je Grund, nicht einer je Projekt: Ist die Anmeldung abgelaufen, sind es sonst hundert gleiche. */
function unreadable(errors) {
  const reasons = new Map();
  for (const { projekt, satz } of errors) reasons.set(satz, new Set([...(reasons.get(satz) ?? []), projekt]));
  return [...reasons].map(([satz, names]) => `Die Karten von ${someOf([...names])} lassen sich nicht lesen: ${satz}`);
}

/**
 * Die Karten in Arbeit: je Projekt mit Board die der Spalten aus `live.spalten`, dazu die, an denen hier eine Sitzung arbeitet. `unlesbar` nennt, was fehlt: { projekt, nummer }, ohne Nummer alle
 * Karten des Projekts. `gemerkt`: Das Fenster fragt im Takt und nimmt für fremde Projekte, was es oder ein anderes Fenster gerade erst gelesen hat (cache.mjs).
 */
export async function listInWork(ctx, { gemerkt = false } = {}) {
  const records = sessions.all(ctx.harness);
  const working = records.filter((record) => !record.ende).flatMap((record) => sessions.cardsOf(record));
  const projects = [...new Set([ctx.project, ...Object.keys(ctx.settings.projekte), ...working.map((entry) => entry.projekt)].filter(Boolean))];
  const filter = statusFilter(ctx, ctx.settings.live.spalten);
  const fresh = gemerkt ? cache.due(ctx, projects, filter) : new Set(projects);
  const before = new Map(gemerkt ? projects.map((projekt) => [projekt, cache.remembered(ctx, projekt, filter)?.fehler]) : []);
  const errors = [];
  let offline = null;
  const look = async (projekt) => {
    const zeit = Date.now();
    let result;
    try {
      // Ist GitHub nicht zu erreichen, wartet nicht jedes weitere Projekt noch einmal darauf.
      if (offline) throw offline;
      result = { stand: await readBoard(ctx, projekt, filter, records) };
    } catch (error) {
      if (error.code === "KEIN_NETZ") { offline = error; return { fehler: error.message }; }
      result = { fehler: error.message };
    }
    cache.remember(ctx, projekt, filter, zeit, result);
    return result;
  };
  // Hat der Harness dort geschrieben, während die anderen gelesen wurden, ist nichts mehr gemerkt: Dann wird auch dieses Projekt gelesen.
  const boards = await pool(projects, cache.AT_ONCE, async (projekt) => ({ projekt, ...((!fresh.has(projekt) && cache.remembered(ctx, projekt, filter)) || (await look(projekt))) }));
  // Ein Grund, der bei einem Projekt weg ist (das Konto ist wieder angemeldet), ist es meist überall: Die übrigen mit demselben Satz werden gleich mitgelesen.
  const solved = new Set(boards.filter(({ stand }) => stand).map(({ projekt }) => before.get(projekt)).filter(Boolean));
  await pool(boards.filter(({ projekt, fehler }) => !fresh.has(projekt) && solved.has(fehler)), cache.AT_ONCE, async (board) => { delete board.fehler; Object.assign(board, await look(board.projekt)); });
  for (const { projekt, fehler } of boards) if (fehler) errors.push({ projekt, nummer: null, satz: fehler });
  const lists = await Promise.all(boards.flatMap(({ projekt, stand }) => (stand?.karten ?? []).map((item) => toCard(ctx, projekt, item.karte, item.spalte, records, item.aeltere))));
  const karten = [...new Map(lists.map((card) => [card.url, card])).values()];
  const elsewhere = [...new Map(working.filter(({ repo, nummer }) => !karten.some((card) => card.nummer === nummer && card.repo?.toLowerCase() === repo?.toLowerCase())).map((entry) => [cardKey(entry.repo, entry.nummer), entry])).values()];
  await pool(elsewhere, cache.AT_ONCE, async ({ projekt, nummer }) => {
    try {
      if (offline) throw offline;
      const card = await readCard(ctx, { projekt, nummer });
      if (card.offen) karten.push(card);
    } catch (error) { errors.push({ projekt, nummer, satz: error.message }); }
  });
  return { karten, meldungen: [...new Set([...boards.flatMap(({ stand }) => stand?.meldungen ?? []), ...unreadable(errors)])], unlesbar: errors.map(({ projekt, nummer }) => ({ projekt, nummer })) };
}

// --- Anlegen und Kommentieren -----------------------------------------------

const missingColumn = (ctx, column) => new HarnessError(`Dem Board fehlt die Spalte „${columnName(ctx, column)}“. Lege sie auf GitHub an oder trage ihren Namen unter board.spalten ein.`, "SPALTE_FEHLT");
const optionOf = (ctx, board, column) => board.feld.options.find((option) => option.name.toLowerCase() === columnName(ctx, column).toLowerCase()) ?? null;
const noBoard = () => new HarnessError("Dieses Projekt hat noch kein Board. Ein Board richtet nur du ein: im Fenster unter „Board einrichten“ oder mit „harness karte board“.", "BOARD_FEHLT");

async function place(ctx, board, raw, column, projekt) {
  gitHub.demandBoard(raw.repo, board);
  const option = optionOf(ctx, board, column);
  if (!option) throw missingColumn(ctx, column);
  const item = raw.felder?.find((field) => field.board === board.id)?.id ?? (await gitHub.addItem(ctx, board.id, raw.id, { projekt }));
  await gitHub.setOption(ctx, { boardId: board.id, itemId: item, fieldId: board.feld.id, optionId: option.id }, { projekt });
}

/**
 * Legt eine Karte an (auch für den Import): { nummer, url, weg, danach, spalte }. Auf den Wegen von super-board ohne Zuständigen, weil es nur solche Karten nimmt.
 * `weg`: der Arbeitsweg, der als Etikett an die Karte kommt; `unter`: die Auftragskarte, unter der sie als Unterkarte steht; `art`: bug, feature oder qa, danach wählt super-board den Weg
 * durch die Spalten und die Skills des Bauers.
 */
export async function createCard(ctx, { projekt = ctx.project, titel, text = "", spalte = null, zustaendige = null, weg = null, unter = null, art = null, geerbt = false }) {
  const title = String(titel ?? "").replace(/\s+/gu, " ").trim();
  if (!title) throw new HarnessError("Eine Karte braucht einen Titel.", "TITEL_FEHLT");
  const column = spalte ? demandColumn(ctx, spalte) : "Backlog";
  const repo = await gitHub.repoOf(ctx, projekt);
  const parent = unter === null ? null : await gitHub.readIssue(ctx, repo, number(unter), { projekt });
  if (parent && !parent.offen) throw new HarnessError(`Die Auftragskarte ${parent.nummer} ist geschlossen; darunter kommt keine neue Karte.`, "KARTE_ZU");
  const labels = weg ? [wayLabel(weg)] : [];
  // `geerbt`: Der Weg kommt von der Karte, aus der die Schritte stammen; niemand wählt ihn neu.
  if (weg && weg !== "direkt" && !parent && !geerbt) mayLabel(ctx, { weg, projekt });
  const way = wayOf(ctx, { labels, eltern: parent?.labels, projekt });
  if (way.weg === "direkt" && !parent) throw new HarnessError("Der direkte Weg erledigt Arbeit an einer Karte, die es schon gibt: Beginne sie mit „harness karte beginnen <Nummer>“. Als neue Karte gibt es ihn nur unter einer Auftragskarte (--unter <Nummer>).", "DIREKT_NEU");
  const board = gitHub.demandBoard(repo, await gitHub.boardOf(ctx, repo, { projekt }));
  if (!board && onBoard(way.danach)) throw noBoard();
  if (board && !optionOf(ctx, board, column)) throw missingColumn(ctx, column);
  const chosen = zustaendige ?? (ctx.settings.board.zustaendige.length ? ctx.settings.board.zustaendige : ["@me"]);
  const assignees = onBoard(way.danach) ? [] : chosen;
  if (weg) await gitHub.makeLabels(ctx, repo, labels, { [labels[0]]: labelLook(weg) }, { projekt });
  if (art) { await gitHub.missingLabels(ctx, repo, [art], { projekt }); labels.push(art); }
  const output = await gitHub.gh(ctx, ["issue", "create", "-R", repo, "--title", title, "--body-file", "-", ...labels.flatMap((name) => ["--label", name]), ...assignees.flatMap((login) => ["--assignee", login])], { input: text, projekt });
  const url = output.split(/\s+/u).filter((part) => /^https:\/\/\S+\/issues\/\d+$/u.test(part)).pop();
  if (!url) throw new HarnessError("GitHub hat keine Adresse der neuen Karte genannt. Sieh im Repo nach, bevor du es noch einmal versuchst.", "GH_FEHLER");
  const nummer = Number(url.slice(url.lastIndexOf("/") + 1));
  if (board || parent) {
    let made;
    try { made = await gitHub.readIssue(ctx, repo, nummer, { projekt }); }
    catch (error) { throw new HarnessError(`Die Karte ${nummer} ist angelegt, ließ sich aber nicht nachlesen: ${error.message}`, "NACHLESEN_FEHLER", { nummer, url }); }
    if (parent) {
      try { await gitHub.addSubIssue(ctx, parent.id, made.id, { projekt }); }
      catch (error) { throw new HarnessError(`Die Karte ${nummer} ist angelegt, hängt aber noch nicht unter Karte ${parent.nummer}: ${error.message}`, "UNTERKARTE_FEHLER", { nummer, url }); }
    }
    if (board) {
      try { await place(ctx, board, made, column, projekt); }
      catch (error) { throw new HarnessError(`Die Karte ${nummer} ist angelegt, steht aber noch nicht auf dem Board: ${error.message}`, "BOARD_FEHLER", { nummer, url }); }
    }
  }
  return { nummer, url, weg: way.weg, danach: way.danach, spalte: board ? column : null };
}

/** Ein Kommentar mit der Kennung der Sitzung; `art` notiz, bericht, rueckgabe. */
async function writeComment(ctx, { raw, projekt, art, typ, werte = {}, text }) {
  const type = typeFor(ctx, typ);
  await gitHub.addComment(ctx, raw.id, withMark(art, { sitzung: ctx.session, agent: ctx.agent, typ: type, von: ctx.person ? "mensch" : null, ...werte }, text), { projekt });
  return type;
}

export async function comment(ctx, { projekt = ctx.project, nummer, text, typ }) {
  if (!String(text ?? "").trim()) throw new HarnessError("Es fehlt der Text der Notiz.", "TEXT_FEHLT");
  const { raw } = await readRaw(ctx, projekt, nummer);
  await writeComment(ctx, { raw, projekt, art: "notiz", typ, text: String(text).trim() });
  await forget(ctx);
  return { nummer: raw.nummer };
}

const actor = (ctx) => `${ctx.session ?? ""}|${ctx.agent ?? ""}`;
const builtHere = (ctx, key) => (ctx.session ? sessions.read(ctx.harness, ctx.session)?.gebaut?.[key] ?? [] : []);

/** Ob dieser Test oder diese Prüfung an der Karte zählen kann; sonst ein Satz, was zuerst kommt. */
async function mayProve(ctx, { raw, projekt, typ, art }) {
  const name = art === "test" ? "Der Test" : "Die Prüfung";
  const open = checklist(raw.text).filter((step) => !step.done).length;
  if (open) throw new HarnessError(`${name} kommt nach der Arbeit: An Karte ${raw.nummer} ${open === 1 ? "ist noch ein Schritt" : `sind noch ${open} Schritte`} offen. Ist etwas nicht fertig, schreib es mit --offen in den Bericht.`, "OFFEN");
  const { danach } = wayFor(ctx, projekt, raw);
  const agents = onBoard(danach) && !ctx.person;
  const wanted = art === "test" ? "tester" : "pruefer";
  if (agents && !reported(ctx.session && sessions.read(ctx.harness, ctx.session))) throw new HarnessError(`${name} zählt nur aus einer Sitzung, die sich bei diesem Harness gemeldet hat, und diese hat es nicht: Starte dafür in deiner Sitzung einen Agenten vom Typ ${wanted}.`, "KEINE_SITZUNG");
  if (agents && (typ !== wanted || sessions.byHuman(sessions.read(ctx.harness, ctx.session), ctx))) throw new HarnessError(`Auf diesem Weg ${art === "test" ? "testet ein eigener Tester" : "prüft ein eigener Prüfer"}: Starte dafür einen Agenten vom Typ ${wanted}.`, "FALSCHER_TYP");
  if (agents && builtHere(ctx, cardKey(raw.repo, raw.nummer)).includes(ctx.agent ?? "")) throw new HarnessError(`Wer an Karte ${raw.nummer} gearbeitet hat, testet und prüft sie nicht selbst: Starte dafür einen eigenen Agenten (${wanted}).`, "SELBST_GEPRUEFT");
  if (art === "test" || ctx.person) return;
  const { test } = valid(await proofs(ctx, raw, projekt), { geaendert: raw.geaendert, danach });
  if (!test) throw new HarnessError(`Erst der Test, dann die Prüfung: An Karte ${raw.nummer} steht noch kein Test für den heutigen Stand.`, "KEIN_TEST");
  if (agents && test.wer === actor(ctx)) throw new HarnessError(`Karte ${raw.nummer} hast du selbst getestet; auf diesem Weg prüft sie ein zweiter Agent.`, "SELBST_GEPRUEFT");
}

/** Ein Bericht im Format von super-board. Mit `getestet` gilt er als Test, mit `geprueft` als Prüfung der Karte; steht darin noch etwas Offenes, gilt er als keins von beiden. */
export async function report(ctx, { projekt = ctx.project, nummer, getestet, geprueft, getan, offen, typ }) {
  const one = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
  const [did, checked, tested, said] = [getan, geprueft, getestet, offen].map(one);
  const left = saysNothing(said) ? "" : said;
  if (!did && !checked && !tested) throw new HarnessError("Es fehlt, was getan (--getan), getestet (--getestet) oder geprüft (--geprueft) wurde.", "TEXT_FEHLT");
  if (checked && tested) throw new HarnessError("Test und Prüfung sind zwei Berichte: erst --getestet, danach ein eigener mit --geprueft.", "ZWEI_BERICHTE");
  const { raw } = await readRaw(ctx, projekt, nummer);
  const type = typeFor(ctx, typ);
  // Ein Tester, der „geprüft“ schreibt, hat getestet.
  const art = tested || (checked && type === "tester") ? "test" : checked ? "pruefung" : null;
  if (art && !left) await mayProve(ctx, { raw, projekt, typ: type, art });
  const who = type === "sitzung" && art ? (art === "test" ? "qa" : "reviewer") : WHO[type];
  const lines = [`[${who}] [report] ${left ? "⏳ offen" : "✅ fertig"} · ${now()}`, `Did: ${did || tested || checked}`];
  if (did && (tested || checked)) lines.push(`✅ ${art === "test" ? "Getestet" : "Geprüft"}: ${tested || checked}`);
  if (left) lines.push(`❌ Not done: ${left}`);
  await writeComment(ctx, { raw, projekt, art: "bericht", typ: type, werte: { test: art === "test" ? "ja" : null, pruefung: art === "pruefung" ? "ja" : "nein", offen: left ? "ja" : null }, text: lines.join("\n") });
  if (art === "pruefung" && !left) await waiting(ctx, raw);
  await forget(ctx);
  return { nummer: raw.nummer, test: art === "test" && !left, pruefung: art === "pruefung" && !left, offen: Boolean(art && left) };
}

// --- Status und Abhaken ------------------------------------------------------

const statusText = ({ sitzung, typ, stand, schritt, text }) => withMark("status", { sitzung, typ, stand, schritt },
  `${stand === "fehlgeschlagen" ? "❌" : stand === "fertig" ? "✅" : "⏳"} **${ROLE_NAMES[typ]}** · ${STATUS_WORDS[stand]}${schritt ? ` · Schritt ${schritt}` : ""}${text ? `: ${text.replace(/\s+/gu, " ").trim()}` : ""} · ${now()}`);

const ownStatus = (comments, sitzung) => comments.find((entry) => { const mark = markOf(entry.body); return mark?.art === "status" && mark.sitzung === sitzung; })?.id ?? null;

/** Der eine Statuskommentar dieser Sitzung an der Karte: bearbeiten, nie häufen. */
export async function setStatus(ctx, { projekt = ctx.project, nummer, stand, schritt = null, text = "", typ }) {
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const sitzung = sessionId(ctx);
  const type = typeFor(ctx, typ);
  if (!ctx.settings.board.statuskommentar) {
    await sessions.update(ctx.harness, sitzung, (record) => { record.staende = { ...record.staende, [cardKey(repo, card)]: { typ: type, stand, schritt, zeit: new Date().toISOString() } }; delete record.stand; });
    return { id: null };
  }
  const body = statusText({ sitzung, typ: type, stand, schritt, text });
  return locked(ctx, repo, card, async () => {
    const known = sessions.read(ctx.harness, sitzung)?.status?.[cardKey(repo, card)];
    let id = known ?? null;
    if (id) await gitHub.editComment(ctx, id, body, { projekt }).catch((error) => { if (error.code !== "NICHT_DA") throw error; id = null; });
    if (!known || !id) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      id = ownStatus(raw.kommentare, sitzung) ?? (raw.mehrKommentare ? ownStatus(await gitHub.allComments(ctx, repo, card, { projekt }), sitzung) : null);
      if (id) await gitHub.editComment(ctx, id, body, { projekt });
      else id = await gitHub.addComment(ctx, raw.id, body, { projekt });
    }
    await sessions.update(ctx.harness, sitzung, (record) => { record.status = { ...record.status, [cardKey(repo, card)]: id }; delete record.stand; });
    return { id };
  });
}

const hasStatus = (ctx, key) => { const record = ctx.session ? sessions.read(ctx.harness, ctx.session) : null; return Boolean(record?.status?.[key] || record?.staende?.[key]); };
/** Merkt, wer an der Karte gearbeitet hat: Der testet und prüft sie auf den Wegen von super-board nicht selbst. */
export async function remember(ctx, key) {
  if (!ctx.session || !sessions.read(ctx.harness, ctx.session)) return;
  await sessions.update(ctx.harness, ctx.session, (record) => { record.gebaut = { ...record.gebaut, [key]: [...new Set([...(record.gebaut?.[key] ?? []), ctx.agent ?? ""])] }; });
}

/** Ein Schritt als Nummer (ab 1) oder sein Text, auch ein eindeutiger Teil davon. Das unsichtbare Zeichen, mit dem der Import @Namen und #Nummern stumm macht, tippt niemand mit ab. */
export function findStep(plan, schritt) {
  const plain = (text) => String(text ?? "").replaceAll("\u2060", "").trim();
  const steps = plan.map((step) => ({ ...step, text: plain(step.text) }));
  const wanted = plain(schritt);
  // Eine Zahl ist immer die Nummer des Schritts: Gibt es sie nicht, meint sie keinen Schritt, der zufällig so heißt oder in dessen Text sie vorkommt.
  const byNumber = /^\d+$/u.test(wanted);
  if (byNumber && steps[Number(wanted) - 1]) return Number(wanted) - 1;
  const exact = byNumber ? -1 : steps.findIndex((step) => step.text === wanted);
  if (exact >= 0) return exact;
  const partial = byNumber ? [] : steps.flatMap((step, index) => (wanted && step.text.toLowerCase().includes(wanted.toLowerCase()) ? [index] : []));
  if (partial.length === 1) return partial[0];
  throw new HarnessError(`Diesen Schritt gibt es nicht eindeutig: „${wanted}“. Die Schritte: ${steps.map((step, index) => `${index + 1}. ${step.text}`).join(" | ")}`, "SCHRITT_UNBEKANNT");
}

/** Wo ein schon gefundener Schritt nach einer fremden Änderung steht: an derselben Stelle, sonst dort, wo sein Text genau einmal vorkommt; -1, wenn das nicht mehr klar ist. */
function sameStep(steps, { index, text }) {
  if (steps[index]?.text === text) return index;
  const found = steps.flatMap((step, at) => (step.text === text ? [at] : []));
  return found.length === 1 ? found[0] : -1;
}

/** An einer Karte mit Zuständigen ändert nur er den Text (Frage 32). */
function ownCard(ctx, projekt, raw, me, was) {
  if (raw.zustaendige.length && !raw.zustaendige.includes(me) && !(ctx.session && sessions.inRun(sessions.read(ctx.harness, ctx.session), { projekt, nummer: raw.nummer }))) {
    throw new HarnessError(`An Karte ${raw.nummer} ist ${raw.zustaendige.join(", ")} zuständig, und nur der Zuständige ${was}.`, "FREMDE_KARTE");
  }
}

/** Ohne Beleg wird nichts abgehakt: je Schritt, was gesehen wurde und wo. Die Meldung nennt, was bei welchem Schritt fehlt. */
function demandEvidence(card, schritte, belege) {
  const gaps = schritte.flatMap((schritt, at) => {
    const missed = [["was", "was du gesehen hast"], ["wo", "wo du es gesehen hast"]].filter(([name]) => !/[\p{L}\p{N}]/u.test(belege[at]?.[name] ?? "")).map(([, words]) => words);
    return missed.length ? [`beim Schritt „${schritt}“ ${missed.join(" und ")}`] : [];
  });
  if (!gaps.length) return;
  throw new HarnessError(`Nichts abgehakt, es fehlt der Beleg: ${gaps.join("; ")}. So geht es: harness karte haken ${card} <Schritt> -- "<was du gesehen hast>" "<wo du es gesehen hast>". Bei mehreren Schritten folgt nach „--“ je Schritt beides, in derselben Reihenfolge.`, "BELEG_FEHLT");
}

/**
 * Hakt genau die genannten Zeilen ab (`schritt`: einer oder mehrere) und schreibt unter jede ihren Beleg (`belege`, je Schritt { was, wo }), alle in einem Zug: frisch lesen, schreiben,
 * zurücklesen, bis zu dreimal, unter einer Sperre je Karte. Ein schon abgehakter Schritt bleibt, wie er ist; er steht in `schon`.
 */
export async function tickStep(ctx, { projekt = ctx.project, nummer, schritt, belege = [], typ }) {
  const type = typeFor(ctx, typ);
  const card = number(nummer);
  demandEvidence(card, [schritt].flat(), belege);
  const repo = await gitHub.repoOf(ctx, projekt);
  const me = await gitHub.account(ctx, { projekt });
  const result = await locked(ctx, repo, card, async () => {
    let wanted = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      ownCard(ctx, projekt, raw, me, "hakt ab");
      const steps = checklist(raw.text);
      const found = wanted ? wanted.map((entry) => sameStep(steps, entry)) : [schritt].flat().map((entry) => findStep(steps, entry));
      if (found.includes(-1)) throw new HarnessError(`Der Plan an Karte ${card} hat sich gerade geändert, und der Schritt ist nicht mehr eindeutig. Sieh ihn mit „harness karte zeigen ${card}“ an und hak dann noch einmal ab.`, "SCHRITT_UNBEKANNT");
      // Beim ersten Lesen steht fest, welche Schritte offen waren: Nur sie bekommen ihren Beleg, auch wenn jemand zwischendurch den Haken ohne ihn gesetzt hat.
      wanted ??= found.map((index, at) => ({ index, text: steps[index].text, beleg: steps[index].done ? null : proofLine(belege[at]) }));
      const written = (text, step, beleg) => Boolean(step?.done) && proofsAt(text, step.zeile).includes(beleg);
      const todo = wanted.flatMap(({ beleg }, at) => (beleg && !written(raw.text, steps[found[at]], beleg) ? [{ zeile: steps[found[at]].zeile, beleg }] : []));
      const schon = wanted.filter((entry) => !entry.beleg).map((entry) => entry.text);
      if (!todo.length) return { steps, index: found.at(-1), schon, versuche: attempt };
      await gitHub.setBody(ctx, repo, card, tickLines(raw.text, todo), { projekt });
      const text = (await gitHub.readIssue(ctx, repo, card, { projekt })).text;
      const after = checklist(text);
      const ticked = wanted.map((entry) => sameStep(after, entry));
      if (ticked.every((index, at) => (wanted[at].beleg ? written(text, after[index], wanted[at].beleg) : after[index]?.done))) return { steps: after, index: ticked.at(-1), schon, versuche: attempt };
    }
    throw new HarnessError(`Der Haken an Karte ${card} ist dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte. Versuch es später noch einmal.`, "HAKEN_WEG");
  });
  if (!["tester", "pruefer"].includes(type)) await remember(ctx, cardKey(repo, card));
  await forget(ctx);
  const open = result.steps.flatMap((step, index) => (step.done ? [] : [index]));
  if (hasStatus(ctx, cardKey(repo, card))) {
    const next = open[0];
    await setStatus(ctx, { projekt, nummer: card, typ, stand: next === undefined ? "wartet" : "laeuft", schritt: next === undefined ? null : next + 1, text: next === undefined ? "Alle Schritte sind abgehakt." : result.steps[next].text });
  }
  return { nummer: card, schritt: result.index + 1, text: result.steps[result.index].text, schon: result.schon, offen: open.length, gesamt: result.steps.length, versuche: result.versuche };
}

// --- Nachtragen ----------------------------------------------------------------

/** Trägt an einer vorhandenen Karte nach, was fehlt (Frage 40), nach denselben Regeln wie beim Abhaken. Vorhandene Zeilen bleiben, wie sie sind. */
export async function completeCard(ctx, { projekt = ctx.project, nummer, werte = {}, zitat = "", plan = [], nach = null }) {
  demandSelf(ctx);
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const me = await gitHub.account(ctx, { projekt });
  const belegt = ctx.person || saidByOwner(ctx, zitat);
  const result = await locked(ctx, repo, card, async () => {
    let dazu = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      ownCard(ctx, projekt, raw, me, "ergänzt sie");
      const wanted = { werte, zitat, plan, labels: raw.labels, belegt, nach };
      const next = supplement(raw.text, wanted);
      if (!next.dazu.length) return { text: raw.text, labels: raw.labels, dazu, versuche: attempt };
      // Vor dem Schreiben prüfen, ob der Harness das Nachgetragene wiederfindet (nicht in einem offenen Codeblock).
      if (supplement(next.text, wanted).dazu.length) throw new HarnessError(`Den Text von Karte ${card} kann der Harness nicht sicher ergänzen. Sieh nach, ob darin ein Codeblock offen ist.`, "TEXT_UNKLAR");
      dazu = [...new Set([...dazu, ...next.dazu])];
      await gitHub.setBody(ctx, repo, card, next.text, { projekt });
      const after = (await gitHub.readIssue(ctx, repo, card, { projekt })).text;
      if (!supplement(after, wanted).dazu.length) return { text: after, labels: raw.labels, dazu, versuche: attempt };
    }
    throw new HarnessError(`Die Ergänzung an Karte ${card} ist dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte. Versuch es später noch einmal.`, "TEXT_WEG");
  });
  await forget(ctx);
  return { nummer: card, dazu: result.dazu, fehlt: missing(result.text), knapp: Object.entries(points(result.text)).filter(([name, text]) => tooShort(name, text)).map(([name]) => name), belegt, auftrag: fromOwner(result.text, result.labels), versuche: result.versuche };
}

/** Unterpunkte, die sich beim Arbeiten ergeben, an derselben Karte statt als neue Karten. `unter`: der Schritt, zu dem sie gehören; ohne ihn ans Ende des Plans. */
export async function addSubSteps(ctx, { projekt = ctx.project, nummer, unter = null, schritte }) {
  demandSelf(ctx);
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const me = await gitHub.account(ctx, { projekt });
  const steps = await locked(ctx, repo, card, async () => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      ownCard(ctx, projekt, raw, me, "ergänzt sie");
      const plan = checklist(raw.text);
      if (!plan.length) throw new HarnessError(`Karte ${card} hat noch keinen Plan. Trag ihn mit „harness karte ergaenzen ${card} -- <Schritt> <Schritt>“ ein.`, "KEIN_PLAN");
      const fresh = schritte.filter((step) => !plan.some((entry) => entry.text === step));
      if (!fresh.length) return plan;
      await gitHub.setBody(ctx, repo, card, addSteps(raw.text, fresh, unter === null ? null : plan[findStep(plan, unter)].zeile), { projekt });
      const after = checklist((await gitHub.readIssue(ctx, repo, card, { projekt })).text);
      if (fresh.every((step) => after.some((entry) => entry.text === step))) return after;
    }
    throw new HarnessError(`Die Unterpunkte an Karte ${card} sind dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte. Versuch es später noch einmal.`, "TEXT_WEG");
  });
  await forget(ctx);
  return { nummer: card, gesamt: steps.length, offen: steps.filter((step) => !step.done).length };
}

/** Schreibt den Arbeitsweg als Etikett an eine vorhandene Karte; ein anderer Weg kommt weg, „direkt“ steht neben dem Weg, nach dem getestet und geprüft wird. */
export async function setWay(ctx, { projekt = ctx.project, nummer, weg }) {
  demandSelf(ctx);
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  mayLabel(ctx, { weg, projekt, bisher: raw.labels, teil: Boolean(raw.eltern) });
  const now = waysOn(raw.labels);
  const remove = weg === "direkt" ? [] : raw.labels.filter((label) => waysOn([label]).some((name) => name !== weg));
  if (!now.includes(weg) || remove.length) await gitHub.setLabels(ctx, repo, raw.nummer, { add: [wayLabel(weg)], remove, looks: { [wayLabel(weg)]: labelLook(weg) } }, { projekt });
  await noteCard(ctx, repo, raw.nummer, (entry) => { entry.weg = weg; if (weg !== "direkt") entry.zaehlt &&= onBoard(weg); });
  await forget(ctx);
  return { nummer: raw.nummer, weg };
}

// --- Spalten -----------------------------------------------------------------

/**
 * Ob ein Agent diese Karte zur Arbeit freigeben darf: nach Ready ziehen, aus dem Backlog beginnen oder weiterschieben. Alle drei gehen hier durch, sonst ließe sich die Regel
 * mit einer anderen Spalte umgehen. „weg“: Auf den Wegen von super-board zieht der Mensch, auf dem einfachen Weg ist sein Auftrag im Chat die Freigabe.
 */
export function demandRelease(ctx, { projekt, card, column, answered = false }) {
  if (ctx.person) return;
  demandRunning(ctx);
  const at = columnKey(ctx, column) ?? "Backlog";
  const ready = effective(ctx.settings, { sitzung: ctx.session, projekt }, "ready");
  // Was in Blocked liegt, gibt der Auto-Modus nicht über „ready“ frei: Darüber entscheidet „fragenSelbst“.
  const setting = at === "Blocked" && ready.folgt ? "weg" : ready.wert;
  // `answered`: Die Karte wartet nur noch auf diese Antwort; „weg“ hält sie dann nicht zurück, eine eigene Wahl schon.
  const rule = setting !== "weg" ? setting : answered ? "jeder" : onBoard(wayFor(ctx, projekt, card).danach) ? "person" : "herkunft";
  const from = settingFor(ctx, projekt, "readyAus");
  if (rule === "person") throw new HarnessError(`Karte ${card.nummer} ist noch nicht freigegeben: Nach Ready zieht hier nur ein Mensch, auf dem Board oder im Fenster.`, "NUR_PERSON");
  if (!from.includes(at)) throw new HarnessError(`Karte ${card.nummer} ist noch nicht freigegeben: Aus der Spalte ${at} zieht sie hier nur ein Mensch nach Ready, auf dem Board oder im Fenster; du darfst das nur aus ${from.join(", ")}.`, "READY_AUS");
  if (rule === "herkunft" && !ordered(card) && !namesCard(ctx, card.nummer)) {
    throw new HarnessError(`Karte ${card.nummer} ist noch nicht freigegeben: An ihr steht kein Auftrag des Menschen, den der Harness in einem Gespräch wiederfindet, und er hat sie hier im Chat nicht beauftragt. ${howToQuote(ctx, card.nummer)}`, "HERKUNFT");
  }
}

/** Ob hier der Orchestrator Fragen aus Blocked selbst beantwortet. */
export const answersItself = (ctx, projekt) => settingFor(ctx, projekt, "fragenSelbst") === true;

/** „Alles anhalten“ geht jeder Einstellung vor. */
function demandRunning(ctx) {
  if (ctx.session && sessions.halted(ctx.harness, sessions.read(ctx.harness, ctx.session))) throw new HarnessError("Angehalten: Der Mensch hat „Alles anhalten“ gesagt. Keine Karte geht nach Ready oder aus Blocked, bis er weiterlaufen lässt.", "ANGEHALTEN");
}

const PARTS = { frage: "Frage", moeglichkeiten: "Möglichkeiten", antwort: "Antwort", grund: "Grund" };
/** Eine selbst gegebene Antwort, wie sie an der Karte steht: als Entscheidung des Agenten zu erkennen. */
function decision(ctx, given) {
  const line = (value) => String(value ?? "").replace(/\s+/gu, " ").trim();
  const missing = Object.keys(PARTS).filter((name) => !line(given[name])).map((name) => `--${name}`);
  if (missing.length) throw new HarnessError(`Der Antwort fehlt: ${missing.join(", ")}.`, "ANTWORT_UNVOLLSTAENDIG");
  const wort = line(given.wort);
  if (wort && !line(given.datum)) throw new HarnessError("Zu den Worten des Owners gehört der Tag, an dem er sie geschrieben hat (--datum).", "ANTWORT_UNVOLLSTAENDIG");
  if (wort && !saidByOwner(ctx, wort)) throw new HarnessError("Diese Worte stehen in keinem Gespräch mit dem Owner. Gib sie wörtlich an oder lass --wort weg; dann steht „selbst entschieden“ an der Karte.", "WORT_UNBELEGT");
  const owner = wort ? [`- Wort des Owners: „${wort}“ (${line(given.datum)})`] : [];
  const when = new Date().toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const derived = `- Abgeleitet: Sitzung ${sessionId(ctx).slice(0, 8)} am ${when}, ${wort ? "aus diesen Worten" : "ohne Wort des Owners selbst entschieden"}; Grund: ${line(given.grund)}`;
  return ["## Entscheidung des Agenten", "", ...Object.entries(PARTS).filter(([name]) => name !== "grund").map(([name, title]) => `- ${title}: ${line(given[name])}`), ...owner, derived].join("\n");
}

/** Setzt eine Karte in eine Spalte. `antwort`: die selbst gegebene Antwort, mit der sie Blocked verlässt. `intern`: schon geprüft (Rückgabe, Abschluss, Beginnen). Done geht immer über `finish`. */
export async function move(ctx, { projekt = ctx.project, nummer, spalte, grund, antwort = null, intern = false }) {
  demandSelf(ctx);
  const column = demandColumn(ctx, spalte);
  if (column === "Done" && !intern) return finish(ctx, { projekt, nummer });
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  const current = columnOn(raw, board);
  const at = columnKey(ctx, current);
  let entry = null;
  if (!intern && !ctx.person) {
    if (!raw.offen) throw new HarnessError(`Karte ${raw.nummer} ist geschlossen.`, "KARTE_ZU");
    const forward = ["Building", "QA", "Review"].includes(column);
    if (forward && at === "Blocked") throw new HarnessError(`Karte ${raw.nummer} liegt in Blocked und wartet auf den Owner. Ist die Frage geklärt, geht sie über Ready weiter.`, "BLOCKIERT");
    const leaving = at === "Blocked" && ["Backlog", "Ready"].includes(column);
    const itself = leaving && answersItself(ctx, projekt);
    if (leaving) demandRunning(ctx);
    if (antwort) {
      if (!leaving) throw new HarnessError(`Karte ${raw.nummer} liegt nicht in Blocked oder soll dort bleiben; eine Antwort braucht sie nur auf dem Weg hinaus.`, "NICHT_BLOCKIERT");
      if (!itself) throw new HarnessError("Fragen aus Blocked beantwortet hier der Mensch (die Einstellung „fragenSelbst“ ist aus). Leg ihm die Frage mit deiner Empfehlung vor.", "NUR_PERSON");
      entry = decision(ctx, antwort);
    } else if (itself) {
      throw new HarnessError(`Karte ${raw.nummer} liegt in Blocked und geht nur mit der Antwort an der Karte weiter: harness karte ready ${raw.nummer} --frage "…" --moeglichkeiten "…" --antwort "…" --grund "…" (stützt sie sich auf Worte des Owners: --wort "…" --datum …).`, "ANTWORT_FEHLT");
    }
    // Sonst ginge sie über das Backlog und die Freigabe des Auto-Modus doch ohne Antwort weiter.
    const ready = effective(ctx.settings, { sitzung: ctx.session, projekt }, "ready");
    if (leaving && column === "Backlog" && !itself && ready.folgt && ready.wert === "jeder") throw new HarnessError(`Karte ${raw.nummer} liegt in Blocked und wartet auf den Owner.`, "BLOCKIERT");
    if (column === "Ready" || (forward && board && [null, "Backlog"].includes(at))) demandRelease(ctx, { projekt, card: raw, column: current, answered: Boolean(entry) });
  }
  if (column === "Blocked" && !intern && !String(grund ?? "").trim()) throw new HarnessError("Nach Blocked nur mit einem Grund (--grund).", "GRUND_FEHLT");
  if (!board) {
    if (onBoard(wayFor(ctx, projekt, raw).danach)) throw noBoard();
    return { nummer: raw.nummer, spalte: null, von: null };
  }
  if (entry) await writeComment(ctx, { raw, projekt, art: "notiz", werte: { entscheidung: "agent" }, text: entry });
  await locked(ctx, repo, raw.nummer, () => place(ctx, board, raw, column, projekt));
  if (["Backlog", "Ready", "Blocked"].includes(column)) await waiting(ctx, raw);
  if (column === "Blocked" && String(grund ?? "").trim()) await writeComment(ctx, { raw, projekt, art: "notiz", text: `## Blockade\n\n${String(grund).trim()}` });
  await forget(ctx);
  return { nummer: raw.nummer, spalte: column, von: at ?? current };
}

/** Berichte und Rückgaben der Karte, die ältesten zuerst; reicht das Fenster der letzten 20 Kommentare nicht, alle. */
async function proofs(ctx, raw, projekt) {
  const comments = raw.mehrKommentare ? await gitHub.allComments(ctx, raw.repo, raw.nummer, { projekt }) : raw.kommentare;
  return evidences(ctx, raw, comments);
}

/** Die Rückgabe durch Tester und Prüfer (Frage 42): Fehler an der Arbeit nach Ready, Fehler am Test nach QA; nach `board.runden` Runden nach Blocked. */
export async function sendBack(ctx, { projekt = ctx.project, nummer, wo = "arbeit", befund, typ }) {
  if (!["arbeit", "test"].includes(wo)) throw new HarnessError("„--wo“ ist arbeit (zurück nach Ready) oder test (zurück nach QA).", "WO_UNBEKANNT");
  if (!String(befund ?? "").trim()) throw new HarnessError("Zurück geht eine Karte nur mit einem Befund (--befund): Was ist falsch, und woran sieht man es?", "BEFUND_FEHLT");
  const type = typeFor(ctx, typ);
  if (!ctx.person && !["tester", "pruefer"].includes(type)) throw new HarnessError("Eine Karte geben nur Tester und Prüfer zurück (--typ tester oder pruefer).", "NUR_PRUEFER");
  if (type === "tester" && wo === "test") throw new HarnessError("Einen Fehler am Test meldet nur der Prüfer.", "NUR_PRUEFER");
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  const at = columnKey(ctx, columnOn(raw, board));
  if (at === "Blocked") throw new HarnessError(`Karte ${raw.nummer} liegt schon in Blocked und wartet auf den Owner.`, "BLOCKIERT");
  // Zurück geht nur, was in Arbeit ist; sonst käme eine Karte aus dem Backlog so ohne Freigabe nach Ready.
  if (board && !["Building", "QA", "Review"].includes(at)) throw new HarnessError(`Zurück geht eine Karte nur aus Building, QA oder Review; Karte ${raw.nummer} liegt in ${at ?? columnOn(raw, board) ?? "keiner Spalte"}. Den Befund schreibst du als Notiz an sie: „harness karte notiz ${raw.nummer} <Befund>“.`, "NICHT_IN_ARBEIT");
  const round = nextRound(await proofs(ctx, raw, projekt), ctx.settings.board.runden);
  const blocked = round >= ctx.settings.board.runden;
  const column = blocked ? "Blocked" : wo === "test" ? "QA" : "Ready";
  await writeComment(ctx, { raw, projekt, art: "rueckgabe", typ: type, werte: { runde: round, wo, blockiert: blocked ? "ja" : null }, text: `## Rückgabe, Runde ${round}${wo === "test" ? " (Fehler am Test)" : ""}\n\n${String(befund).trim()}${blocked ? `\n\nDas war Runde ${round} mit einem Befund: Die Karte wartet in Blocked auf den Owner.` : ""}` });
  await move(ctx, { projekt, nummer: raw.nummer, spalte: column, intern: true });
  if (hasStatus(ctx, cardKey(raw.repo, raw.nummer))) await setStatus(ctx, { projekt, nummer: raw.nummer, typ: type, stand: "fertig", text: `zurück nach ${column}` });
  return { nummer: raw.nummer, spalte: column, runde: round };
}

/** Hält eine Karte mit Code offen, bis ihr Pull Request zusammengeführt ist. Lässt er sich nicht lesen, schließt sie auch nicht. */
async function demandMerged(ctx, { projekt, raw }) {
  let pulls;
  try { pulls = await gitHub.pullsOf(ctx, raw.repo, raw.nummer, { projekt }); }
  catch (error) { throw new HarnessError(`Ob der Pull Request zu Karte ${raw.nummer} zusammengeführt ist, lässt sich gerade nicht lesen, darum schließt sie nicht: ${error.message}`, error.code); }
  const open = pulls.filter((pull) => pull.state !== "MERGED");
  if (open.length) {
    const names = open.map((pull) => `${pull.number}${pull.isDraft ? " (noch ein Entwurf)" : ""}`).join(", ");
    throw new HarnessError(`Karte ${raw.nummer} ist geprüft, aber ${open.length === 1 ? `Pull Request ${names} ist` : `die Pull Requests ${names} sind`} noch nicht zusammengeführt. Bis dahin bleibt sie in Review, der Bericht des Prüfers steht an ihr${settingFor(ctx, projekt, "nachMain") === true ? ". Zusammengeführt wird hier ohne Rückfrage" : ", und mehr ist nicht zu tun. Zusammengeführt wird erst nach dem Wort des Menschen"}; danach geht der Abschluss durch. Ein verworfener Pull Request zählt nicht mehr, sobald er geschlossen ist.`, "PULL_OFFEN");
  }
  // Eine Karte nur zum Testen hat bei super-board keinen Pull Request, solange nichts zusammenzuführen ist.
  if (pulls.length || raw.labels.includes("qa")) return;
  const way = waysOn(raw.eltern?.labels).includes("software") ? raw.eltern.nummer : raw.nummer;
  throw new HarnessError(`Zu Karte ${raw.nummer} gibt es keinen Pull Request, und auf dem Software-Weg schließt sie erst, wenn ihrer zusammengeführt ist. Gibt es ihn schon, schreib „Closes #${raw.nummer}“ in seinen Text. Hat sie keinen Code, frag den Menschen, ob der erweiterte Weg gilt; nach seinem Ja geht es mit „harness karte weg ${way} erweitert“ weiter.`, "KEIN_PULL");
}

/**
 * Ob super-board diese Karte auf dem Software-Weg zu Ende gebracht hat, wie seine Anleitung es vorsieht (run.md, „Merge protocol“): Der Prüfer führt zusammen, schließt dann die Karte und schreibt
 * erst danach seinen Bericht; abgehakt wird im Pull Request. Es zählen darum der zusammengeführte Pull Request, der Test an der Karte und der Prüfer selbst, sonst sein Bericht am Pull Request.
 */
async function landed(ctx, { projekt, raw }) {
  const { repo, nummer } = raw;
  const record = ctx.session ? sessions.read(ctx.harness, ctx.session) : null;
  if (raw.unterkarten.gesamt || wayFor(ctx, projekt, raw).danach !== "software" || builtBy(record, { repo, nummer }, ctx.agent)) return false;
  if (!valid(await proofs(ctx, raw, projekt), { geaendert: raw.geaendert, danach: "software" }).test) return false;
  const pulls = await gitHub.pullsOf(ctx, repo, nummer, { projekt });
  if (!pulls.length || pulls.some((pull) => pull.state !== "MERGED")) return false;
  const typ = sessions.pluginType(ctx.agentType) ?? sessions.cardsOf(record).find((entry) => ctx.agent && entry.agent === ctx.agent)?.typ;
  if (ctx.agent && typ === "pruefer") return true;
  for (const pull of pulls) {
    const found = evidences(ctx, { repo, nummer, pull: pull.number }, await gitHub.pullComments(ctx, repo, pull.number, { projekt }));
    if (found.some((entry) => entry.art === "pruefung" && counts(entry, "pruefer"))) return true;
  }
  return false;
}

/** Ob eine Karte fertig ist: jeder Schritt abgehakt, jede Unterkarte geschlossen, Test und Prüfung nach ihrem Weg, Code zusammengeführt. Wirft sonst mit dem Satz, was fehlt. */
export async function demandDone(ctx, { projekt, raw }) {
  try { await complete(ctx, { projekt, raw }); }
  catch (error) { if (!(error instanceof HarnessError) || !await landed(ctx, { projekt, raw }).catch(() => false)) throw error; }
}

async function complete(ctx, { projekt, raw }) {
  const steps = checklist(raw.text);
  const { gesamt, fertig } = raw.unterkarten;
  if (gesamt > fertig) throw new HarnessError(`Unter Karte ${raw.nummer} ${gesamt - fertig === 1 ? "ist noch eine Unterkarte" : `sind noch ${gesamt - fertig} Unterkarten`} offen.`, "UNTERKARTEN_OFFEN");
  if (!steps.length && !gesamt) throw new HarnessError(`Karte ${raw.nummer} hat keinen Plan. Trag die Schritte als Checkliste ein, bevor du sie abschließt.`, "KEIN_PLAN");
  const open = steps.filter((step) => !step.done);
  if (open.length) throw new HarnessError(`Karte ${raw.nummer} ist nicht fertig: ${open.length === 1 ? "ein Schritt ist" : `${open.length} Schritte sind`} offen: ${open.slice(0, 3).map((step) => step.text).join(" | ")}${open.length > 3 ? " …" : ""}`, "OFFEN");
  // Test und Prüfung einer Auftragskarte stehen an ihren Unterkarten.
  if (gesamt) return;
  const { weg, danach } = wayFor(ctx, projekt, raw);
  demandProof(raw.nummer, await proofs(ctx, raw, projekt), { geaendert: raw.geaendert, danach });
  if ([weg, danach].includes("software")) await demandMerged(ctx, { projekt, raw });
}

export async function finish(ctx, { projekt = ctx.project, nummer }) {
  demandSelf(ctx);
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  try { await demandDone(ctx, { projekt, raw }); }
  catch (error) { if (error.code === "PULL_OFFEN") await waiting(ctx, raw); throw error; }
  const board = gitHub.demandBoard(repo, await gitHub.boardOf(ctx, repo, { projekt }));
  if (board) await move(ctx, { projekt, nummer: raw.nummer, spalte: "Done", intern: true });
  if (raw.offen) await gitHub.gh(ctx, ["issue", "close", String(raw.nummer), "-R", repo, "--reason", "completed"], { projekt });
  if (ctx.session && sessions.read(ctx.harness, ctx.session)) {
    if (hasStatus(ctx, cardKey(repo, raw.nummer))) await setStatus(ctx, { projekt, nummer: raw.nummer, stand: "fertig" });
    await sessions.update(ctx.harness, ctx.session, (record) => sessions.closeCard(record, { projekt, repo, nummer: raw.nummer, titel: raw.titel }));
  }
  const rest = raw.eltern ? (await gitHub.readIssue(ctx, raw.eltern.repo ?? repo, raw.eltern.nummer, { projekt }).catch(() => null))?.unterkarten : null;
  return { nummer: raw.nummer, spalte: "Done", ...(rest ? { auftragskarte: raw.eltern.nummer, unterkartenOffen: rest.gesamt - rest.fertig } : {}) };
}

/** Verteilt Einträge auf Kommentare, die GitHub annimmt; nichts wird abgeschnitten. Jeder Teil trägt die Überschrift. */
function parts(title, entries, gap = "\n\n", max = 59000) {
  const found = [];
  for (const entry of entries) {
    for (let at = 0; at < entry.length; at += max) {
      const piece = entry.slice(at, at + max);
      if (found.length && found.at(-1).length + gap.length + piece.length <= max) found[found.length - 1] += `${gap}${piece}`;
      else found.push(piece);
    }
  }
  return found.map((body, index) => `## ${title}${found.length > 1 ? ` (Teil ${index + 1} von ${found.length})` : ""}\n\n${body}`);
}

/** Was die neue Karte von den Kommentaren der alten bekommt: Entscheidungen und alles, was den Owner nennt, ganz; dazu jeden Kommentar einzeln verlinkt. */
function carried(comments, card) {
  const shown = comments.filter((entry) => markOf(entry.body)?.art !== "status");
  const day = (entry) => entry.createdAt.slice(0, 10);
  const words = shown.filter((entry) => isDecision(entry) || /\bOwners?\b/u.test(entry.body)).map((entry) => `— ${day(entry)}: ${withoutMarks(entry.body)}`);
  const links = shown.map((entry) => `- ${day(entry)} · ${(withoutMarks(entry.body).split("\n").find((line) => line.trim()) ?? "").slice(0, 120)}${entry.url ? ` · ${entry.url}` : ""}`);
  return [...parts(`Entscheidungen aus Karte #${card}`, words), ...parts(`Alle Kommentare an Karte #${card}`, links, "\n")];
}

/**
 * Zieht offene Schritte einer Karte auf eine neue um, damit das Fertige hochgehen kann: samt offenen Unterpunkten, Auftrag, Entscheidungen und Verweisen auf alle Kommentare; beide Karten nennen einander. Abgehaktes bleibt.
 * Geht dabei etwas schief und hat die alte Karte noch alle Schritte, wird die neue als „nicht geplant“ geschlossen; sonst bleibt sie offen, damit kein Schritt verloren geht.
 */
export async function moveSteps(ctx, { projekt = ctx.project, nummer, titel, schritte }) {
  demandSelf(ctx);
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const me = await gitHub.account(ctx, { projekt });
  const result = await locked(ctx, repo, card, async () => {
    const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
    ownCard(ctx, projekt, raw, me, "zieht ihre Schritte um");
    const plan = checklist(raw.text);
    const chosen = schritte.map((schritt) => plan[findStep(plan, schritt)]);
    const done = chosen.find((step) => step.done);
    if (done) throw new HarnessError(`Der Schritt „${done.text}“ ist abgehakt; Abgehaktes bleibt an Karte ${card}.`, "ERLEDIGT");
    const split = splitSteps(raw.text, chosen.map((step) => step.zeile));
    if (!checklist(split.rest).some((step) => step.done)) throw new HarnessError(`Dann bliebe an Karte ${card} nichts Abgehaktes stehen. Hake zuerst das Fertige mit Beleg ab („harness karte haken ${card} …“).`, "NICHTS_FERTIG");
    const origin = `Ausgelagert aus #${card} („${raw.titel}“): Diese Schritte waren dort noch offen. Der übrige Text stammt von dort; was er „an dieser Karte“ nennt, steht an #${card}.`;
    const text = addLine(["Ausgelagert", "Herkunft dieser Karte"].reduce(withoutSection, withPlan(raw.text, split.moved)), "Herkunft dieser Karte", origin);
    const parent = raw.eltern ? await gitHub.readIssue(ctx, repo, raw.eltern.nummer, { projekt }).catch(() => null) : null;
    // Wie oft ein Schritttext an der alten Karte offen bleibt; gleichlautende Schritte, die niemand genannt hat, bleiben so stehen.
    const stays = (wanted) => checklist(split.rest).filter((step) => !step.done && step.text === wanted).length;
    const left = (body) => {
      const seen = new Map();
      return checklist(body).filter((step) => {
        if (step.done || !split.texte.includes(step.text)) return false;
        seen.set(step.text, (seen.get(step.text) ?? 0) + 1);
        return seen.get(step.text) > stays(step.text);
      });
    };
    const moved = (now) => ({ neu: made.nummer, url: made.url, umgezogen: split.texte.length, offen: checklist(now.text).filter((step) => !step.done).length });
    let made = null;
    let written = false;
    try {
      made = await createCard(ctx, { projekt, titel, text, unter: parent?.offen ? parent.nummer : null, art: raw.labels.find((label) => gitHub.KINDS[label]) ?? null, weg: wayFor(ctx, projekt, raw).danach, geerbt: true, zustaendige: raw.zustaendige.length ? raw.zustaendige : null });
      const comments = raw.mehrKommentare ? await gitHub.allComments(ctx, repo, card, { projekt }) : raw.kommentare;
      const bodies = carried(comments, card);
      if (bodies.length) {
        const fresh = await gitHub.readIssue(ctx, repo, made.nummer, { projekt });
        for (const body of bodies) await writeComment(ctx, { raw: fresh, projekt, art: "notiz", text: body });
      }
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const now = await gitHub.readIssue(ctx, repo, card, { projekt });
        const rows = left(now.text);
        if (!rows.length) return moved(now);
        const rest = splitSteps(now.text, rows.map((step) => step.zeile)).rest;
        written = true;
        await gitHub.setBody(ctx, repo, card, addLine(rest, "Ausgelagert", `- #${made.nummer} („${String(titel).trim()}“): ${split.texte.length === 1 ? "1 offener Schritt" : `${split.texte.length} offene Schritte`}`), { projekt });
      }
      throw new HarnessError("Die Änderung ist dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte.", "TEXT_WEG");
    } catch (error) {
      const open = made?.nummer ?? error.daten?.nummer;
      if (!open) throw error;
      // Wurde an der alten Karte schon geschrieben, erst nachsehen, was dort noch steht: Sonst stünden Schritte nach dem Schließen auf keiner offenen Karte.
      if (written) {
        const now = await gitHub.readIssue(ctx, repo, card, { projekt }).catch(() => null);
        if (now && !left(now.text).length) return moved(now);
        if (!now || left(now.text).length !== split.texte.length) throw new HarnessError(`Beim Umziehen ging etwas nicht: ${error.message} Die neue Karte ${open} bleibt offen, damit kein Schritt verloren geht, denn an Karte ${card} ließ sich nicht bestätigen, dass dort noch alle stehen. Sieh an beiden Karten nach, bevor du den Befehl wiederholst.`, "UMZUG_PRUEFEN", { nummer: open });
      }
      const closed = await gitHub.gh(ctx, ["issue", "close", String(open), "-R", repo, "--reason", "not planned"], { projekt }).then(() => true, () => false);
      throw new HarnessError(`Die Schritte sind nicht umgezogen: ${error.message} ${closed ? `Die schon angelegte Karte ${open} ist als „nicht geplant“ geschlossen, es steht nichts doppelt. Führ den Befehl danach noch einmal aus.` : `Die angelegte Karte ${open} ist noch offen: Schließ sie, bevor du es noch einmal versuchst.`}`, "UMZUG_FEHLER");
    }
  });
  await forget(ctx);
  return { nummer: card, ...result };
}
