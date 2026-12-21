// Karten auf GitHub (Fragen 20, 21, 32, 40, 42): lesen, anlegen, abhaken, verschieben, zurückgeben, abschließen. Alles, was der Harness an Karten schreibt, läuft hier
// durch; Kommentare werden nur angehängt, nur der Statuskommentar einer Sitzung wird geändert. Vorlagen: harness-core/karten/direkt-befehle.mjs, ready.mjs, bericht.mjs.
import path from "node:path";
import { AGENT_NAMES, COLUMNS } from "../lib/defaults.mjs";
import { withLock } from "../lib/lock.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import * as sessions from "../sessions/store.mjs";
import * as gitHub from "./github.mjs";
import { checklist, fromOwner, markOf, missing, points, supplement, tickLine, withMark, withoutMarks } from "./text.mjs";

const WHO = { bauer: "builder", tester: "qa", pruefer: "reviewer", orchestrator: "orchestrator", planer: "orchestrator" };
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
/** Wer gerade schreibt: der Typ aus dem Aufruf, sonst der der Sitzung. */
export const typeFor = (ctx, typ) => typ ?? sessions.typeOf(ctx.session ? sessions.read(ctx.harness, ctx.session) : null);

export const columnName = (ctx, column) => value(ctx.settings, "board.spalten")?.[column] ?? column;
/** Die Spalte des Harness zu einem Namen (eigener Name vom Board oder der englische), oder null. */
export const columnKey = (ctx, name) => COLUMNS.find((column) => [column, columnName(ctx, column)].some((entry) => entry.toLowerCase() === String(name ?? "").trim().toLowerCase())) ?? null;

/** Gemerkte Stände sind nach einem Schreiben überholt. */
async function forget(ctx) {
  if (ctx.session && sessions.read(ctx.harness, ctx.session)) await sessions.update(ctx.harness, ctx.session, (record) => { delete record.stand; });
}

async function readRaw(ctx, projekt, nummer) {
  const repo = await gitHub.repoOf(ctx, projekt);
  return { repo, raw: await gitHub.readIssue(ctx, repo, number(nummer), { projekt }) };
}

// --- Lesen ------------------------------------------------------------------

const latestStatus = (comments) => comments.map((comment) => ({ ...comment, mark: markOf(comment.body) })).filter((comment) => comment.mark?.art === "status")
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] ?? null;

/** Die Statuskommentare der Sitzungen dieses Rechners an der Karte, die nicht unter den letzten 20 stehen, einzeln nachgelesen. */
async function olderStatus(ctx, raw, projekt, records) {
  const known = new Set(raw.kommentare.map((comment) => comment.id));
  const missing = records.map((record) => record.status?.[cardKey(raw.repo, raw.nummer)]).filter((id) => id && !known.has(id));
  return (await Promise.all(missing.map((id) => gitHub.commentById(ctx, id, { projekt }).catch(() => null)))).filter(Boolean);
}

const address = (ctx, projekt, repo, nummer) => {
  const profile = settingFor(ctx, projekt, "profil");
  const rootwork = ctx.settings.profile.find((entry) => entry.id === profile)?.dienste?.rootwork?.adresse;
  const roadmap = ctx.settings.roadmap.adresse;
  return {
    rootwork: rootwork ? `${String(rootwork).replace(/\/+$/u, "")}/#/projects?karte=${repo}/${nummer}` : "",
    roadmap: roadmap ? `${roadmap}#${projekt ?? ""}/${nummer}` : "",
  };
};

const BY_COLUMN = { Building: "bauer", QA: "tester", Review: "pruefer" };

/** Eine Karte in der Form des Fensters (mod/types `Karte`), dazu Spalte, Text und die vier Punkte. */
async function toCard(ctx, projekt, raw, spalte, records = sessions.all(ctx.harness)) {
  const comments = [...raw.kommentare, ...(await olderStatus(ctx, raw, projekt, records))];
  const status = latestStatus(comments);
  const here = status && records.find((record) => record.id === status.mark.sitzung);
  const running = status && RUNNING.includes(status.mark.stand) && !here?.ende;
  const steps = checklist(raw.text);
  let current = -1;
  if (running) {
    const named = Number(status.mark.schritt) - 1;
    current = steps[named] && !steps[named].done ? named : steps.findIndex((step) => !step.done);
  }
  const weg = effective(ctx.settings, { projekt }, "arbeitsweg").wert;
  const column = columnKey(ctx, spalte) ?? spalte;
  const typ = status?.mark.typ ?? BY_COLUMN[column] ?? null;
  const nameOf = (mark, author) => (mark?.sitzung ? (records.find((record) => record.id === mark.sitzung)?.name ?? (AGENT_NAMES[mark.typ] ?? "Sitzung")) : author?.login ?? "GitHub");
  return {
    nummer: raw.nummer, titel: raw.titel, projekt: projekt ?? path.basename(ctx.harness), weg,
    agententyp: weg === "direkt" && (!typ || typ === "orchestrator") ? null : typ,
    plan: steps.map((step, index) => ({ text: step.text, stand: step.done ? "erledigt" : index === current ? status.mark.stand : "offen" })),
    kommentare: raw.kommentare.filter((comment) => markOf(comment.body)?.art !== "status").map((comment) => ({ sitzung: nameOf(markOf(comment.body), comment.author), zeit: comment.createdAt, text: withoutMarks(comment.body) })),
    ...(status ? { zuletzt: Date.parse(status.updatedAt) } : {}),
    adresse: address(ctx, projekt, raw.repo, raw.nummer),
    spalte: column, url: raw.url, repo: raw.repo, offen: raw.offen, zustaendige: raw.zustaendige, labels: raw.labels,
    ...points(raw.text),
  };
}

export async function readCard(ctx, { projekt = ctx.project, nummer }) {
  const { raw } = await readRaw(ctx, projekt, nummer);
  const board = raw.felder.length ? await gitHub.boardOf(ctx, raw.repo, { projekt }) : null;
  const spalte = raw.felder.find((field) => field.board === board?.id)?.spalte ?? null;
  return { ...(await toCard(ctx, projekt, raw, spalte)), text: raw.text };
}

const statusFilter = (ctx, columns) => `status:${columns.map((column) => columnName(ctx, column)).map((name) => (/[\s,]/u.test(name) ? `"${name}"` : name)).join(",")}`;

/** Die offenen Karten einer Spalte im Repo des Projekts, je mit Zuständigen und dem, was zur Arbeit fehlt. */
export async function listColumn(ctx, { projekt = ctx.project, spalte }) {
  const column = columnKey(ctx, spalte);
  if (!column) throw new HarnessError(`Die Spalte „${spalte}“ gibt es nicht. Es gibt: ${COLUMNS.join(", ")}.`, "SPALTE_UNBEKANNT");
  const repo = await gitHub.repoOf(ctx, projekt);
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  if (!board) throw noBoard();
  if (!optionOf(ctx, board, column)) throw missingColumn(ctx, column);
  const found = await gitHub.columnItems(ctx, board.id, statusFilter(ctx, [column]), { projekt, max: value(ctx.settings, "board.listeMax") ?? 200 });
  const karten = found.karten.filter((card) => card.offen && card.repo?.toLowerCase() === repo.toLowerCase()).map((card) => {
    const gaps = missing(card.text);
    return { nummer: card.nummer, titel: card.titel, zustaendige: card.zustaendige, fehlt: gaps.punkte, inSpec: gaps.inSpec, plan: checklist(card.text).length, url: card.url };
  });
  return { spalte: column, karten, abgeschnitten: found.mehr };
}

const active = (record) => !record.ende && record.karte;

/** Die Karten in Arbeit: je Projekt mit Board die der Spalten aus `live.spalten`, dazu die, an denen hier eine Sitzung arbeitet. */
export async function listInWork(ctx) {
  const records = sessions.all(ctx.harness);
  const working = records.filter(active);
  const projects = [...new Set([ctx.project, ...Object.keys(ctx.settings.projekte), ...working.map((record) => record.karte.projekt)].filter(Boolean))];
  const filter = statusFilter(ctx, ctx.settings.live.spalten);
  const meldungen = [];
  const report = (projekt, error) => meldungen.push(`Die Karten von ${projekt} lassen sich nicht lesen: ${error.message}`);
  const lists = await Promise.all(projects.map(async (projekt) => {
    try {
      const repo = await gitHub.repoOf(ctx, projekt).catch((error) => (error.code === "KEIN_REPO" ? null : Promise.reject(error)));
      if (!repo) return [];
      const board = await gitHub.boardOf(ctx, repo, { projekt });
      if (!board) return [];
      const items = await gitHub.boardItems(ctx, board.id, filter, { projekt });
      return Promise.all(items.filter((item) => item.karte.repo?.toLowerCase() === repo.toLowerCase()).map((item) => toCard(ctx, projekt, item.karte, item.spalte, records)));
    } catch (error) { report(projekt, error); return []; }
  }));
  const karten = [...new Map(lists.flat().map((card) => [card.url, card])).values()];
  for (const { projekt, repo, nummer } of working.map((record) => record.karte)) {
    if (karten.some((card) => card.nummer === nummer && card.repo?.toLowerCase() === repo?.toLowerCase())) continue;
    try {
      const card = await readCard(ctx, { projekt, nummer });
      if (card.offen) karten.push(card);
    } catch (error) { report(projekt, error); }
  }
  return { karten, meldungen: [...new Set(meldungen)] };
}

// --- Anlegen und Kommentieren -----------------------------------------------

const missingColumn = (ctx, column) => new HarnessError(`Dem Board fehlt die Spalte „${columnName(ctx, column)}“. Lege sie auf GitHub an oder trage ihren Namen unter board.spalten ein.`, "SPALTE_FEHLT");
const optionOf = (ctx, board, column) => board.feld.options.find((option) => option.name.toLowerCase() === columnName(ctx, column).toLowerCase()) ?? null;
const noBoard = () => new HarnessError("Dieses Projekt hat noch kein Board. Ein Board richtet nur du ein: im Fenster unter „Board einrichten“ oder mit „harness karte board“.", "BOARD_FEHLT");

async function place(ctx, board, raw, column, projekt) {
  const option = optionOf(ctx, board, column);
  if (!option) throw missingColumn(ctx, column);
  const item = raw.felder?.find((field) => field.board === board.id)?.id ?? (await gitHub.addItem(ctx, board.id, raw.id, { projekt }));
  await gitHub.setOption(ctx, { boardId: board.id, itemId: item, fieldId: board.feld.id, optionId: option.id }, { projekt });
}

/** Legt eine Karte an (auch für den Import): { nummer, url }. Auf dem Software-Weg ohne Zuständigen, weil super-board nur solche Karten nimmt. */
export async function createCard(ctx, { projekt = ctx.project, titel, text = "", spalte = null, zustaendige = null }) {
  const title = String(titel ?? "").replace(/\s+/gu, " ").trim();
  if (!title) throw new HarnessError("Eine Karte braucht einen Titel.", "TITEL_FEHLT");
  const column = spalte ? columnKey(ctx, spalte) : "Backlog";
  if (!column) throw new HarnessError(`Die Spalte „${spalte}“ gibt es nicht. Es gibt: ${COLUMNS.join(", ")}.`, "SPALTE_UNBEKANNT");
  const repo = await gitHub.repoOf(ctx, projekt);
  const weg = settingFor(ctx, projekt, "arbeitsweg");
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  if (!board && weg !== "direkt") throw noBoard();
  if (board && !optionOf(ctx, board, column)) throw missingColumn(ctx, column);
  const chosen = zustaendige ?? (ctx.settings.board.zustaendige.length ? ctx.settings.board.zustaendige : ["@me"]);
  const assignees = weg === "software" ? [] : chosen;
  const output = await gitHub.gh(ctx, ["issue", "create", "-R", repo, "--title", title, "--body-file", "-", ...assignees.flatMap((login) => ["--assignee", login])], { input: text, projekt });
  const url = output.split(/\s+/u).filter((part) => /^https:\/\/\S+\/issues\/\d+$/u.test(part)).pop();
  if (!url) throw new HarnessError("GitHub hat keine Adresse der neuen Karte genannt. Sieh im Repo nach, bevor du es noch einmal versuchst.", "GH_FEHLER");
  const nummer = Number(url.slice(url.lastIndexOf("/") + 1));
  if (board) {
    try {
      await place(ctx, board, await gitHub.readIssue(ctx, repo, nummer, { projekt }), column, projekt);
    } catch (error) {
      throw new HarnessError(`Die Karte ${nummer} ist angelegt, steht aber noch nicht auf dem Board: ${error.message}`, "BOARD_FEHLER", { nummer, url });
    }
  }
  return { nummer, url };
}

/** Ein Kommentar mit der Kennung der Sitzung; `art` notiz, bericht, rueckgabe. */
async function writeComment(ctx, { raw, projekt, art, typ, werte = {}, text }) {
  const type = typeFor(ctx, typ);
  await gitHub.addComment(ctx, raw.id, withMark(art, { sitzung: ctx.session, typ: type, von: ctx.person ? "mensch" : null, ...werte }, text), { projekt });
  return type;
}

export async function comment(ctx, { projekt = ctx.project, nummer, text, typ }) {
  if (!String(text ?? "").trim()) throw new HarnessError("Es fehlt der Text der Notiz.", "TEXT_FEHLT");
  const { raw } = await readRaw(ctx, projekt, nummer);
  await writeComment(ctx, { raw, projekt, art: "notiz", typ, text: String(text).trim() });
  await forget(ctx);
  return { nummer: raw.nummer };
}

/** Ein Bericht im Format von super-board; mit `geprueft` gilt er als Prüfung der Karte. */
export async function report(ctx, { projekt = ctx.project, nummer, geprueft, getan, offen, typ }) {
  const one = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
  if (!one(geprueft) && !one(getan)) throw new HarnessError("Es fehlt, was geprüft (--geprueft) oder getan (--getan) wurde.", "TEXT_FEHLT");
  const { raw } = await readRaw(ctx, projekt, nummer);
  const type = typeFor(ctx, typ);
  const lines = [`[${WHO[type]}] [report] ${one(offen) ? "⏳ offen" : "✅ fertig"} · ${now()}`, `Did: ${one(getan) || one(geprueft)}`];
  if (one(geprueft) && one(getan)) lines.push(`✅ Geprüft: ${one(geprueft)}`);
  if (one(offen)) lines.push(`❌ Not done: ${one(offen)}`);
  await writeComment(ctx, { raw, projekt, art: "bericht", typ: type, werte: { pruefung: one(geprueft) ? "ja" : "nein" }, text: lines.join("\n") });
  await forget(ctx);
  return { nummer: raw.nummer, pruefung: Boolean(one(geprueft)) };
}

// --- Status und Abhaken ------------------------------------------------------

const statusText = ({ sitzung, typ, stand, schritt, text }) => withMark("status", { sitzung, typ, stand, schritt },
  `${stand === "fehlgeschlagen" ? "❌" : stand === "fertig" ? "✅" : "⏳"} **${AGENT_NAMES[typ]}** · ${STATUS_WORDS[stand]}${schritt ? ` · Schritt ${schritt}` : ""}${text ? `: ${text.replace(/\s+/gu, " ").trim()}` : ""} · ${now()}`);

const ownStatus = (comments, sitzung) => comments.find((entry) => { const mark = markOf(entry.body); return mark?.art === "status" && mark.sitzung === sitzung; })?.id ?? null;

/** Der eine Statuskommentar dieser Sitzung an der Karte: bearbeiten, nie häufen. */
export async function setStatus(ctx, { projekt = ctx.project, nummer, stand, schritt = null, text = "", typ }) {
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const sitzung = sessionId(ctx);
  const body = statusText({ sitzung, typ: typeFor(ctx, typ), stand, schritt, text });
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

/** Ein Schritt als Nummer (ab 1) oder sein Text, auch ein eindeutiger Teil davon. */
function findStep(steps, schritt) {
  const wanted = String(schritt ?? "").trim();
  if (/^\d+$/u.test(wanted) && steps[Number(wanted) - 1]) return Number(wanted) - 1;
  const exact = steps.findIndex((step) => step.text === wanted);
  if (exact >= 0) return exact;
  const partial = steps.flatMap((step, index) => (wanted && step.text.toLowerCase().includes(wanted.toLowerCase()) ? [index] : []));
  if (partial.length === 1) return partial[0];
  throw new HarnessError(`Diesen Schritt gibt es nicht eindeutig: „${wanted}“. Die Schritte: ${steps.map((step, index) => `${index + 1}. ${step.text}`).join(" | ")}`, "SCHRITT_UNBEKANNT");
}

/** An einer Karte mit Zuständigen ändert nur er den Text (Frage 32). */
function ownCard(raw, me, was) {
  if (raw.zustaendige.length && !raw.zustaendige.includes(me)) {
    throw new HarnessError(`An Karte ${raw.nummer} ist ${raw.zustaendige.join(", ")} zuständig, und nur der Zuständige ${was}.`, "FREMDE_KARTE");
  }
}

/** Hakt genau eine Zeile ab: frisch lesen, schreiben, zurücklesen, bis zu dreimal, unter einer Sperre je Karte. */
export async function tickStep(ctx, { projekt = ctx.project, nummer, schritt, typ }) {
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const me = await gitHub.account(ctx, { projekt });
  const result = await locked(ctx, repo, card, async () => {
    let wanted = schritt;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      ownCard(raw, me, "hakt ab");
      const steps = checklist(raw.text);
      const index = findStep(steps, wanted);
      if (steps[index].done) return { steps, index, versuche: attempt };
      wanted = steps[index].text;
      await gitHub.setBody(ctx, repo, card, tickLine(raw.text, steps[index].zeile), { projekt });
      const after = checklist((await gitHub.readIssue(ctx, repo, card, { projekt })).text);
      if (after.some((step) => step.text === wanted && step.done)) return { steps: after, index: after.findIndex((step) => step.text === wanted), versuche: attempt };
    }
    throw new HarnessError(`Der Haken an Karte ${card} ist dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte. Versuch es später noch einmal.`, "HAKEN_WEG");
  });
  await forget(ctx);
  const open = result.steps.flatMap((step, index) => (step.done ? [] : [index]));
  if (ctx.session && sessions.read(ctx.harness, ctx.session)?.status?.[cardKey(repo, card)]) {
    const next = open[0];
    await setStatus(ctx, { projekt, nummer: card, typ, stand: next === undefined ? "wartet" : "laeuft", schritt: next === undefined ? null : next + 1, text: next === undefined ? "Alle Schritte sind abgehakt." : result.steps[next].text });
  }
  return { nummer: card, schritt: result.index + 1, text: result.steps[result.index].text, offen: open.length, gesamt: result.steps.length, versuche: result.versuche };
}

// --- Nachtragen ----------------------------------------------------------------

/** Trägt an einer vorhandenen Karte nach, was fehlt (Frage 40), nach denselben Regeln wie beim Abhaken. Vorhandene Zeilen bleiben, wie sie sind. */
export async function completeCard(ctx, { projekt = ctx.project, nummer, werte = {}, zitat = "", plan = [] }) {
  const repo = await gitHub.repoOf(ctx, projekt);
  const card = number(nummer);
  const me = await gitHub.account(ctx, { projekt });
  const result = await locked(ctx, repo, card, async () => {
    let dazu = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const raw = await gitHub.readIssue(ctx, repo, card, { projekt });
      ownCard(raw, me, "ergänzt sie");
      const wanted = { werte, zitat, plan, labels: raw.labels, mensch: ctx.person };
      const next = supplement(raw.text, wanted);
      if (!next.dazu.length) return { text: raw.text, dazu, versuche: attempt };
      // Vor dem Schreiben prüfen, ob der Harness das Nachgetragene wiederfindet (nicht in einem offenen Codeblock).
      if (supplement(next.text, wanted).dazu.length) throw new HarnessError(`Den Text von Karte ${card} kann der Harness nicht sicher ergänzen. Sieh nach, ob darin ein Codeblock offen ist.`, "TEXT_UNKLAR");
      dazu = [...new Set([...dazu, ...next.dazu])];
      await gitHub.setBody(ctx, repo, card, next.text, { projekt });
      const after = (await gitHub.readIssue(ctx, repo, card, { projekt })).text;
      if (!supplement(after, wanted).dazu.length) return { text: after, dazu, versuche: attempt };
    }
    throw new HarnessError(`Die Ergänzung an Karte ${card} ist dreimal wieder verschwunden: Jemand anderes schreibt gerade an der Karte. Versuch es später noch einmal.`, "TEXT_WEG");
  });
  await forget(ctx);
  return { nummer: card, dazu: result.dazu, fehlt: missing(result.text), versuche: result.versuche };
}

// --- Spalten -----------------------------------------------------------------

function checkReady(ctx, projekt, raw, current) {
  if (ctx.person) return;
  const rule = settingFor(ctx, projekt, "ready");
  const from = settingFor(ctx, projekt, "readyAus");
  const column = columnKey(ctx, current) ?? "Backlog";
  if (rule === "person") throw new HarnessError("Nach Ready zieht hier nur ein Mensch (Einstellung „Wer zieht nach Ready?“).", "NUR_PERSON");
  if (!from.includes(column)) throw new HarnessError(`Aus der Spalte ${column} darf hier keine Karte nach Ready, nur aus ${from.join(", ")}.`, "READY_AUS");
  if (rule === "herkunft" && !fromOwner(raw.text, raw.labels)) {
    throw new HarnessError("Nach Ready zieht ein Agent hier nur Karten aus deinem Auftrag, und diese nennt keinen (Abschnitt „Auftrag“ fehlt).", "HERKUNFT");
  }
}

/** Setzt eine Karte in eine Spalte. `intern`: schon geprüft (Rückgabe, Abschluss, Beginnen). Done geht immer über `finish`. */
export async function move(ctx, { projekt = ctx.project, nummer, spalte, grund, intern = false }) {
  const column = columnKey(ctx, spalte);
  if (!column) throw new HarnessError(`Die Spalte „${spalte}“ gibt es nicht. Es gibt: ${COLUMNS.join(", ")}.`, "SPALTE_UNBEKANNT");
  if (column === "Done" && !intern) return finish(ctx, { projekt, nummer });
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  const current = raw.felder.find((field) => field.board === board?.id)?.spalte ?? null;
  if (column === "Ready" && !intern) checkReady(ctx, projekt, raw, current);
  if (column === "Blocked" && !intern && !String(grund ?? "").trim()) throw new HarnessError("Nach Blocked nur mit einem Grund (--grund).", "GRUND_FEHLT");
  if (!board) {
    if (settingFor(ctx, projekt, "arbeitsweg") !== "direkt") throw noBoard();
    return { nummer: raw.nummer, spalte: null, von: null };
  }
  await locked(ctx, repo, raw.nummer, () => place(ctx, board, raw, column, projekt));
  if (column === "Blocked" && String(grund ?? "").trim()) await writeComment(ctx, { raw, projekt, art: "notiz", text: `## Blockade\n\n${String(grund).trim()}` });
  await forget(ctx);
  return { nummer: raw.nummer, spalte: column, von: columnKey(ctx, current) ?? current };
}

/** Die Kommentare mit dieser Kennung, die ältesten zuerst; reicht das Fenster der letzten 20 nicht, alle. */
async function marked(ctx, raw, projekt, art) {
  const comments = raw.mehrKommentare ? await gitHub.allComments(ctx, raw.repo, raw.nummer, { projekt }) : raw.kommentare;
  return comments.map((entry) => markOf(entry.body)).filter((mark) => mark?.art === art);
}

/** Die Rückgabe durch Tester und Prüfer (Frage 42): Fehler an der Arbeit nach Ready, Fehler am Test nach QA; nach `board.runden` Runden nach Blocked. */
export async function sendBack(ctx, { projekt = ctx.project, nummer, wo = "arbeit", befund, typ }) {
  if (!["arbeit", "test"].includes(wo)) throw new HarnessError("„--wo“ ist arbeit (zurück nach Ready) oder test (zurück nach QA).", "WO_UNBEKANNT");
  if (!String(befund ?? "").trim()) throw new HarnessError("Zurück geht eine Karte nur mit einem Befund (--befund): Was ist falsch, und woran sieht man es?", "BEFUND_FEHLT");
  const type = typeFor(ctx, typ);
  if (!ctx.person && !["tester", "pruefer"].includes(type)) throw new HarnessError("Eine Karte geben nur Tester und Prüfer zurück (--typ tester oder pruefer).", "NUR_PRUEFER");
  if (type === "tester" && wo === "test") throw new HarnessError("Einen Fehler am Test meldet nur der Prüfer.", "NUR_PRUEFER");
  const { raw } = await readRaw(ctx, projekt, nummer);
  const round = (await marked(ctx, raw, projekt, "rueckgabe")).length + 1;
  const blocked = round >= ctx.settings.board.runden;
  const column = blocked ? "Blocked" : wo === "test" ? "QA" : "Ready";
  await writeComment(ctx, { raw, projekt, art: "rueckgabe", typ: type, werte: { runde: round, wo }, text: `## Rückgabe, Runde ${round}${wo === "test" ? " (Fehler am Test)" : ""}\n\n${String(befund).trim()}${blocked ? `\n\nDas war Runde ${round} mit einem Befund: Die Karte wartet in Blocked auf den Owner.` : ""}` });
  await move(ctx, { projekt, nummer: raw.nummer, spalte: column, intern: true });
  if (ctx.session && sessions.read(ctx.harness, ctx.session)?.status?.[cardKey(raw.repo, raw.nummer)]) await setStatus(ctx, { projekt, nummer: raw.nummer, typ: type, stand: "fertig", text: `zurück nach ${column}` });
  return { nummer: raw.nummer, spalte: column, runde: round };
}

/** Fertig setzen: nur wenn jeder Schritt abgehakt ist und eine Prüfung an der Karte steht (Frage 43). */
export async function finish(ctx, { projekt = ctx.project, nummer }) {
  const { repo, raw } = await readRaw(ctx, projekt, nummer);
  const steps = checklist(raw.text);
  if (!steps.length) throw new HarnessError(`Karte ${raw.nummer} hat keinen Plan. Trag die Schritte als Checkliste ein, bevor du sie abschließt.`, "KEIN_PLAN");
  const open = steps.filter((step) => !step.done);
  if (open.length) throw new HarnessError(`Karte ${raw.nummer} ist nicht fertig: ${open.length === 1 ? "ein Schritt ist" : `${open.length} Schritte sind`} offen: ${open.slice(0, 3).map((step) => step.text).join(" | ")}${open.length > 3 ? " …" : ""}`, "OFFEN");
  const general = effective(ctx.settings, { sitzung: ctx.session, projekt }, "arbeitsweg").wert === "allgemein";
  const checks = (await marked(ctx, raw, projekt, "bericht")).filter((mark) => mark.pruefung === "ja" && (!general || mark.typ === "pruefer" || mark.von === "mensch"));
  if (!checks.length) throw new HarnessError(`An Karte ${raw.nummer} steht noch keine Prüfung${general ? " eines Prüfers" : ""}. Erst „harness karte bericht ${raw.nummer} --geprueft …“, dann abschließen.`, "KEINE_PRUEFUNG");
  const board = await gitHub.boardOf(ctx, repo, { projekt });
  if (board) await move(ctx, { projekt, nummer: raw.nummer, spalte: "Done", intern: true });
  if (raw.offen) await gitHub.gh(ctx, ["issue", "close", String(raw.nummer), "-R", repo, "--reason", "completed"], { projekt });
  if (ctx.session && sessions.read(ctx.harness, ctx.session)) {
    if (sessions.read(ctx.harness, ctx.session).status?.[cardKey(repo, raw.nummer)]) await setStatus(ctx, { projekt, nummer: raw.nummer, stand: "fertig" });
    await sessions.update(ctx.harness, ctx.session, (record) => { if (record.karte?.nummer === raw.nummer) delete record.karte; delete record.stand; });
  }
  return { nummer: raw.nummer, spalte: "Done" };
}
