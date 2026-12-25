// Was von den Boards zuletzt gelesen wurde, für alle Fenster dieses Harness zusammen. Bei hundert Projekten läse jedes offene Fenster sonst jede Minute hundert Boards und wäre nach
// einer halben Stunde an der Grenze von GitHub (gemessen am 25.12.2026: rund 1,4 Punkte je Projekt und Lesen, 5000 je Stunde).
import path from "node:path";
import { readJson, writeJson } from "../lib/files.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { effective } from "../lib/settings.mjs";
import { seitenId } from "../roadmap/page.mjs";

/** So viele Projekte werden zugleich gelesen. */
export const AT_ONCE = 8;
/** Ein Projekt alle 5 Sekunden sind rund 1000 Punkte je Stunde: ein Fünftel dessen, was GitHub erlaubt. */
const SECONDS_PER_PROJECT = 5;

const fileOf = (harness, projekt) => path.join(runtimeDir(harness), "karten", `${seitenId(projekt)}.json`);
const readFile = (harness, projekt) => { try { return readJson(fileOf(harness, projekt)); } catch { return null; } };
/** Woran man sieht, dass ein gemerkter Stand noch zur Frage passt. */
const keyOf = (ctx, projekt, filter) => JSON.stringify([ctx.version, projekt, filter, ctx.settings.board.listeMax, ctx.settings.projekte[projekt] ?? null, effective(ctx.settings, { sitzung: ctx.session, projekt }, "profil").wert, ctx.settings.board.gewaehlt]);

/** Der zuletzt gelesene Stand eines Projekts, { zeit, stand } oder { zeit, fehler }; null, wenn es keinen gibt, der passt. */
export function remembered(ctx, projekt, filter) {
  const found = readFile(ctx.harness, projekt);
  return found?.key === keyOf(ctx, projekt, filter) ? found : null;
}

/** Merkt sich, was ab `zeit` gelesen wurde. Hat inzwischen jemand dort geschrieben, ist es schon überholt und wird nicht gemerkt. */
export function remember(ctx, projekt, filter, zeit, result) {
  if ((readFile(ctx.harness, projekt)?.geschrieben ?? 0) < zeit) writeJson(fileOf(ctx.harness, projekt), { key: keyOf(ctx, projekt, filter), zeit, ...result });
}

/** Der Harness hat an diesem Projekt geschrieben: Der nächste Blick liest es neu. */
export const outdated = (harness, projekt) => writeJson(fileOf(harness, projekt), { geschrieben: Date.now() });

/**
 * Welche Projekte jetzt zu lesen sind. Das eigene immer; die anderen, wenn ihr Stand älter ist als der Takt des Fensters, bei vielen Projekten entsprechend länger. Fällig sind je Mal nur so viele,
 * dass sie sich über die Zeit verteilen; wer gar keinen oder einen doppelt so alten Stand hat, ist immer dran.
 */
export function due(ctx, projects, filter, jetzt = Date.now()) {
  const takt = ctx.settings.live.taktSekunden;
  // Etwas weniger als ein Takt, sonst wäre beim nächsten Schlag gerade noch nichts fällig.
  const age = Math.max(takt * 0.9, projects.length * SECONDS_PER_PROJECT) * 1000;
  const others = projects.filter((projekt) => projekt !== ctx.project).map((projekt) => ({ projekt, alt: jetzt - (remembered(ctx, projekt, filter)?.zeit ?? 0) })).filter(({ alt }) => alt > age);
  const must = others.filter(({ alt }) => alt > 2 * age);
  const rest = others.filter(({ alt }) => alt <= 2 * age).sort((a, b) => b.alt - a.alt).slice(0, Math.max(AT_ONCE, Math.ceil((projects.length * takt * 1000) / age)));
  return new Set([...must, ...rest].map(({ projekt }) => projekt).concat(ctx.project ?? []));
}
