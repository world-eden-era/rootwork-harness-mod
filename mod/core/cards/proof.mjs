// Was an einer Karte bewiesen ist: Test und Prüfung aus ihren Kommentaren. Es zählen die Berichte des Harness und die von super-board („[qa] [report] ✅ …“).
// Ein Bericht gilt nur für den Stand, den er gesehen hat: nach der letzten Rückgabe und nach der letzten Änderung am Text der Karte (dazu gehört jeder Haken).
import { HarnessError } from "../lib/result.mjs";
import { markOf, withoutMarks } from "./text.mjs";
import { onBoard } from "./way.mjs";

const BOARD_REPORT = /^\[(qa|reviewer)\] \[report\] (✅|❌|🛑)/u;

/** Ein Kommentar als Beleg: { art: test|pruefung|rueckgabe, zeit, wer, typ, mensch, blockiert } oder null. `wer` ist null, wenn es nicht dabeisteht (super-board). */
export function evidence(entry) {
  const mark = markOf(entry.body);
  const zeit = String(entry.createdAt);
  if (mark?.art === "rueckgabe") return { art: "rueckgabe", zeit, runde: Number(mark.runde), blockiert: mark.blockiert === "ja" };
  if (mark?.art === "bericht") {
    if (mark.offen === "ja" || /^❌ Not done:/mu.test(entry.body)) return null;
    const test = mark.test === "ja" || (mark.typ === "tester" && mark.pruefung === "ja");
    if (!test && mark.pruefung !== "ja") return null;
    return { art: test ? "test" : "pruefung", zeit, wer: `${mark.sitzung ?? ""}|${mark.agent ?? ""}`, typ: mark.typ ?? null, mensch: mark.von === "mensch" };
  }
  const board = mark ? null : BOARD_REPORT.exec(withoutMarks(entry.body));
  if (!board) return null;
  return { art: board[2] !== "✅" ? "rueckgabe" : board[1] === "qa" ? "test" : "pruefung", zeit, wer: null, typ: board[1] === "qa" ? "tester" : "pruefer", mensch: false };
}

/** Die wievielte Rückgabe die nächste wäre. Nach einer Rückgabe nach Blocked zählt es neu: Weiter ging es dann nur mit der Freigabe des Owners. */
export function nextRound(entries, max) {
  let round = 0;
  for (const entry of entries) if (entry.art === "rueckgabe" && entry.runde) round = entry.blockiert || entry.runde >= max ? 0 : round + 1;
  return round + 1;
}

/** Test und Prüfung, die für den heutigen Stand der Karte gelten: { test, pruefung, alt }. */
export function valid(entries, { geaendert = null, danach }) {
  const since = entries.filter((entry) => entry.art === "rueckgabe").map((entry) => entry.zeit).concat(geaendert ?? "").sort().at(-1);
  const agents = onBoard(danach);
  const fits = (entry, typ) => entry.mensch || !agents || entry.typ === typ;
  const all = (art, typ) => entries.filter((entry) => entry.art === art && fits(entry, typ));
  const fresh = (art, typ) => all(art, typ).filter((entry) => entry.zeit >= since);
  const checks = fresh("pruefung", "pruefer");
  const byHuman = checks.findLast((entry) => entry.mensch);
  if (byHuman) return { test: byHuman, pruefung: byHuman };
  const tests = fresh("test", "tester");
  const differ = (test, check) => !agents || test.wer === null || check.wer === null || test.wer !== check.wer;
  const pruefung = checks.findLast((check) => tests.some((test) => test.zeit <= check.zeit && differ(test, check))) ?? null;
  return { test: tests.at(-1) ?? null, pruefung, selbst: !pruefung && checks.length > 0 && tests.length > 0 && checks.at(-1).zeit >= tests[0].zeit, altTest: all("test", "tester").length > 0, altPruefung: all("pruefung", "pruefer").length > 0 };
}

/** Hält an, wenn Test oder Prüfung für den heutigen Stand fehlen. */
export function demandProof(nummer, entries, { geaendert, danach }) {
  const found = valid(entries, { geaendert, danach });
  if (found.test && found.pruefung) return found;
  const agents = onBoard(danach);
  const old = (word) => `${word} ist älter als die letzte Änderung oder Rückgabe der Karte.`;
  if (!found.test) {
    throw new HarnessError(`An Karte ${nummer} steht kein gültiger Test${agents ? " eines Testers" : ""}.${found.altTest ? ` ${old("Der vorhandene")}` : ""} ${agents ? "Starte dafür einen eigenen Agenten (tester)." : `Geh die Kriterien durch und schreib „harness karte bericht ${nummer} --getestet <je Punkt: getan, gesehen>“.`}`, "KEIN_TEST");
  }
  if (found.selbst) throw new HarnessError(`An Karte ${nummer} kommen Test und Prüfung vom selben Agenten. Auf diesem Weg prüft ein zweiter: Starte dafür einen eigenen Agenten (pruefer).`, "SELBST_GEPRUEFT");
  throw new HarnessError(`An Karte ${nummer} steht keine gültige Prüfung${agents ? " eines Prüfers" : ""} nach dem Test.${found.altPruefung ? ` ${old("Die vorhandene")}` : ""} ${agents ? "Starte dafür einen eigenen Agenten (pruefer)." : `Prüf die Arbeit und schreib „harness karte bericht ${nummer} --geprueft <was, womit, was dabei auffiel>“.`}`, "KEINE_PRUEFUNG");
}
