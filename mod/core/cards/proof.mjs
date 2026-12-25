// Was an einer Karte bewiesen ist: Test und Prüfung aus ihren Kommentaren. Es zählen die Berichte des Harness und die von super-board („[qa] [report] ✅ …“).
// Ein Bericht gilt nur für den Stand, den er gesehen hat: nach der letzten Rückgabe und nach der letzten Änderung am Text der Karte (dazu gehört jeder Haken).
import fs from "node:fs";
import path from "node:path";
import { HarnessError } from "../lib/result.mjs";
import * as store from "../sessions/store.mjs";
import { projectDir } from "../lib/root.mjs";
import { agentAccount, localLogin } from "../software/identity.mjs";
import { boardFile } from "../software/local.mjs";
import { accountsOf } from "../system/accounts.mjs";
import { markOf, saysNothing, withoutMarks } from "./text.mjs";
import { onBoard } from "./way.mjs";

const LEFT = /^❌ Not done:\s*(.*)$/mu;
const BOARD_REPORT = /^\[(qa|reviewer)\] \[report\] (✅|❌|🛑)/u;
/** Ob ein Kommentar ein Bericht von Tester (`qa`) oder Prüfer (`reviewer`) in der Form von super-board ist; sonst null. */
export const reportRole = (body) => /^\[(qa|reviewer)\] \[report\]/u.exec(withoutMarks(body))?.[1] ?? null;

/** Ein Kommentar als Beleg: { art: test|pruefung|rueckgabe|offen, zeit, wer, typ, mensch, blockiert } oder null. `wer` ist null, wenn es nicht dabeisteht (super-board); „offen“ ist ein Test oder eine Prüfung (`fuer`), die selbst noch etwas offen nennt. */
export function evidence(entry) {
  const mark = markOf(entry.body);
  const zeit = String(entry.createdAt);
  if (mark?.art === "rueckgabe") return { art: "rueckgabe", zeit, runde: Number(mark.runde), blockiert: mark.blockiert === "ja" };
  if (mark?.art === "bericht") {
    const test = mark.test === "ja" || (mark.typ === "tester" && mark.pruefung === "ja");
    if (!test && mark.pruefung !== "ja") return null;
    const left = LEFT.exec(entry.body);
    if (mark.offen === "ja" || left) return { art: "offen", fuer: test ? "test" : "pruefung", zeit, text: left?.[1].trim() ?? "", typ: mark.typ ?? null, mensch: mark.von === "mensch" };
    return { art: test ? "test" : "pruefung", zeit, wer: `${mark.sitzung ?? ""}|${mark.agent ?? ""}`, sitzung: mark.sitzung ?? null, agent: mark.agent ?? null, typ: mark.typ ?? null, mensch: mark.von === "mensch" };
  }
  const board = mark ? null : BOARD_REPORT.exec(withoutMarks(entry.body));
  if (!board) return null;
  const [fuer, typ] = board[1] === "qa" ? ["test", "tester"] : ["pruefung", "pruefer"];
  const left = LEFT.exec(entry.body)?.[1].trim() ?? "";
  if (board[2] === "✅" && !saysNothing(left)) return { art: "offen", fuer, zeit, text: left, wer: null, typ, mensch: false };
  return { art: board[2] !== "✅" ? "rueckgabe" : fuer, zeit, wer: null, typ, mensch: false };
}

/** Ob dieser Agent (null: die Sitzung selbst) an der Karte gebaut hat; ohne Nummer zählt jede Karte des Repos. */
export const builtBy = (record, { repo, nummer }, agent) => Object.entries(record?.gebaut ?? {}).some(([key, agents]) => agents.includes(agent ?? "")
  && (nummer ? key.toLowerCase() === `${repo}#${nummer}`.toLowerCase() : key.toLowerCase().startsWith(`${repo}#`.toLowerCase())));

/** Ob es diese Sitzung wirklich gab: Einen Merker legt auch ein Befehl mit einer erfundenen Kennung an; der Ordner darin kommt nur von ihrem Hook. */
export const reported = (record) => Boolean(record?.cwd);

/**
 * Was der Harness über den Schreiber weiß, den ein Zeichen nennt: `gebaut`, und `unbekannt`, wenn es seine Sitzung hier nicht gibt oder neben ihrem Protokoll kein solcher Agent steht. Ein Zeichen
 * kann jeder in einen Kommentar schreiben; dass ein Mensch geschrieben hat (von=mensch), lässt sich hier nicht nachsehen, solche Kommentare hält die Sperre beim Schreiben an.
 */
function writerOf(ctx, card, { sitzung, agent }) {
  const record = sitzung ? store.read(ctx.harness, sitzung) : null;
  const agents = record?.transcript ? path.join(record.transcript.replace(/\.jsonl$/u, ""), "subagents") : null;
  return { gebaut: builtBy(record, card, agent), unbekannt: !reported(record) || Boolean(agent && agents && fs.existsSync(agents) && !store.agentFile(record.transcript, agent)) };
}

/** Ob dieser Anmeldename auf GitHub zu einem Konto dieses Rechners gehört oder das eingestellte Agentenkonto ist. */
function isOurs(ctx, login) {
  const names = [localLogin(ctx, ctx.project), agentAccount(ctx, ctx.project ? boardFile(projectDir(ctx.harness, ctx.settings, ctx.project)) : null)];
  try { names.push(...accountsOf(ctx.harness).konten.map((account) => account.github)); } catch { /* ein beschädigtes Konten-Register meldet die Selbstprüfung */ }
  return names.some((name) => name && name.toLowerCase() === login?.toLowerCase());
}

/**
 * Die Belege aus den Kommentaren einer Karte. Wer einen Bericht von super-board schrieb, steht nicht im Kommentar; hat ihn dieser Rechner hinausgehen sehen (guards/board-reports.mjs), kommt es
 * hier dazu: `wer`, und `gebaut`, wenn der Schreiber die Karte selbst gebaut hat. Passen mehrere, gilt der genaueste Anfang, und im Zweifel für den Bericht. Kommt er von einem Konto dieses Rechners,
 * ohne dass ihn hier jemand hinausgehen sah (`ungesehen`), schrieb ihn ein eigenes Skript an der Sperre vorbei; von fremden Konten zählt er. `pull`: Die Kommentare stehen an diesem Pull Request zur Karte.
 */
export function evidences(ctx, { repo, nummer, pull = nummer }, comments) {
  const seen = store.all(ctx.harness).flatMap((record) => (record.berichte ?? []).filter((report) => report.repo === repo.toLowerCase() && [nummer, pull, null].includes(report.nummer))
    .map((report) => ({ ...report, wer: `${record.id}|${report.agent ?? ""}`, gebaut: builtBy(record, { repo, nummer }, report.agent) })));
  const writer = (body) => {
    const text = withoutMarks(body);
    const fits = seen.filter((report) => text.startsWith(report.zeile)).sort((a, b) => b.zeile.length - a.zeile.length);
    return fits.filter((report) => report.zeile === fits[0].zeile).sort((a, b) => a.gebaut - b.gebaut)[0];
  };
  return comments.map((entry) => {
    const found = evidence(entry);
    if (found && "sitzung" in found) return found.mensch ? found : { ...found, ...writerOf(ctx, { repo, nummer }, found) };
    const by = found && !markOf(entry.body) ? writer(entry.body) : null;
    if (by) return { ...found, wer: by.wer, gebaut: by.gebaut };
    return found && found.art !== "rueckgabe" && "wer" in found && isOurs(ctx, entry.author?.login) ? { ...found, ungesehen: true } : found;
  }).filter(Boolean);
}

/** Die wievielte Rückgabe die nächste wäre. Nach einer Rückgabe nach Blocked zählt es neu: Weiter ging es dann nur mit der Freigabe des Owners. */
export function nextRound(entries, max) {
  let round = 0;
  for (const entry of entries) if (entry.art === "rueckgabe" && entry.runde) round = entry.blockiert || entry.runde >= max ? 0 : round + 1;
  return round + 1;
}

/** Ob ein Bericht auf den Wegen von super-board zählt: von einem Agenten dieses Typs, der nicht selbst gebaut hat und den dieser Harness kennt, oder vom Menschen. */
export const counts = (entry, typ) => Boolean(entry.mensch) || (entry.typ === typ && !entry.gebaut && !entry.unbekannt && !entry.ungesehen);

/** Test und Prüfung, die für den heutigen Stand der Karte gelten: { test, pruefung, alt }. */
export function valid(entries, { geaendert = null, danach }) {
  const since = entries.filter((entry) => entry.art === "rueckgabe").map((entry) => entry.zeit).concat(geaendert ?? "").sort().at(-1);
  const agents = onBoard(danach);
  const fits = (entry, typ) => !agents || counts(entry, typ);
  const all = (art, typ) => entries.filter((entry) => entry.art === art && fits(entry, typ));
  // Meldet ein späterer Bericht noch etwas Offenes, gelten die früheren nicht mehr: nach einem offenen Test Test und Prüfung, nach einer offenen Prüfung nur sie.
  const opened = (...arts) => entries.findLastIndex((entry) => entry.art === "offen" && arts.includes(entry.fuer) && (!agents || entry.mensch || ["tester", "pruefer"].includes(entry.typ)));
  const after = { test: opened("test"), pruefung: opened("test", "pruefung") };
  const fresh = (art, typ) => all(art, typ).filter((entry) => entry.zeit >= since && entries.indexOf(entry) > after[art]);
  const checks = fresh("pruefung", "pruefer");
  const byHuman = checks.findLast((entry) => entry.mensch);
  if (byHuman) return { test: byHuman, pruefung: byHuman };
  const tests = fresh("test", "tester");
  const differ = (test, check) => !agents || test.wer === null || check.wer === null || test.wer !== check.wer;
  const pruefung = checks.findLast((check) => tests.some((test) => test.zeit <= check.zeit && differ(test, check))) ?? null;
  return { test: tests.at(-1) ?? null, pruefung, selbst: !pruefung && checks.length > 0 && tests.length > 0 && checks.at(-1).zeit >= tests[0].zeit, altTest: all("test", "tester").some((entry) => entry.zeit < since), altPruefung: all("pruefung", "pruefer").some((entry) => entry.zeit < since) };
}

/** Hält an, wenn Test oder Prüfung für den heutigen Stand fehlen. */
export function demandProof(nummer, entries, { geaendert, danach }) {
  const found = valid(entries, { geaendert, danach });
  if (found.test && found.pruefung) return found;
  const agents = onBoard(danach);
  const last = (art) => (agents && entries.findLast((entry) => entry.art === art && (entry.gebaut || entry.unbekannt || entry.ungesehen))) || {};
  const left = (art) => { const open = entries.findLast((entry) => (entry.art === "offen" ? entry.fuer : entry.art) === art) ?? null; return open?.art === "offen" ? ` Im letzten Bericht dazu steht noch etwas offen${open.text ? `: „${open.text}“` : ""}; darum zählt er nicht.` : ""; };
  const own = (art) => (last(art).gebaut ? " Den Bericht dazu hat jemand geschrieben, der selbst an der Karte gebaut hat; er zählt nicht."
    : last(art).unbekannt ? " Der Bericht dazu nennt eine Sitzung oder einen Agenten, den dieser Harness nicht kennt; er zählt nicht."
      : last(art).ungesehen ? " Der Bericht dazu kommt von einem Konto dieses Rechners, aber keine Sitzung hier hat ihn geschrieben (zum Beispiel ein eigenes Skript); er zählt nicht." : "") + left(art);
  const old = (word) => `${word} ist älter als die letzte Änderung oder Rückgabe der Karte.`;
  if (!found.test) {
    throw new HarnessError(`An Karte ${nummer} steht kein gültiger Test${agents ? " eines Testers" : ""}.${own("test")}${found.altTest ? ` ${old("Der vorhandene")}` : ""} ${agents ? "Starte dafür einen eigenen Agenten (tester)." : `Geh die Kriterien durch und schreib „harness karte bericht ${nummer} --getestet <je Punkt: getan, gesehen>“.`}`, "KEIN_TEST");
  }
  if (found.selbst) throw new HarnessError(`An Karte ${nummer} kommen Test und Prüfung vom selben Agenten. Auf diesem Weg prüft ein zweiter: Starte dafür einen eigenen Agenten (pruefer).`, "SELBST_GEPRUEFT");
  throw new HarnessError(`An Karte ${nummer} steht keine gültige Prüfung${agents ? " eines Prüfers" : ""} nach dem Test.${own("pruefung")}${found.altPruefung ? ` ${old("Die vorhandene")}` : ""} ${agents ? "Starte dafür einen eigenen Agenten (pruefer)." : `Prüf die Arbeit und schreib „harness karte bericht ${nummer} --geprueft <was, womit, was dabei auffiel>“.`}`, "KEINE_PRUEFUNG");
}
