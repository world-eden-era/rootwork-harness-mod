// Bei jeder Nachricht: was sich an Rolle, Weg, Projekt und Art geändert hat, seit die Sitzung es zuletzt hörte (im Fenster, mit einem Befehl oder am Etikett ihrer Karte), ob inzwischen eine
// andere Sitzung an ihrer Karte arbeitet, und die Startfrage, solange sie offen ist. Ist nichts neu, sagt der Harness nichts.
import { isDeepStrictEqual } from "node:util";
import { current, sharedWith, sharedWords } from "../sessions/index.mjs";
import * as store from "../sessions/store.mjs";
import { question } from "./question.mjs";
import { brief, changes, introduction, soon, stateOf } from "./state.mjs";

/** Der Text für die Sitzung oder null; was er sagt, gilt danach als gesagt. Eine Sitzung, die noch nie etwas hörte (sie lief schon, als der Harness kam), bekommt alles. */
export async function news(ctx, labels = null) {
  const record = store.read(ctx.harness, ctx.session);
  const state = stateOf(ctx, record, labels);
  const said = (record?.angesagt ? changes(ctx, record.angesagt, state) : introduction(ctx, state)).filter(Boolean);
  if (!isDeepStrictEqual(record?.angesagt, brief(state))) await store.update(ctx.harness, ctx.session, (entry) => { entry.angesagt = brief(state); });
  return said.join("\n\n") || null;
}

/** Andere laufende Sitzungen, die seit dem letzten Mal an einer Karte von hier begonnen haben, oder null. Gemerkt wird, wer es gerade ist: Kommt eine wieder, wird sie wieder genannt. */
async function company(ctx, record) {
  const now = sharedWith(ctx, store.cardsOf(record));
  const told = record?.geteilt ?? [];
  const keys = now.map((entry) => entry.schluessel);
  if (keys.length !== told.length || keys.some((key) => !told.includes(key))) await store.update(ctx.harness, ctx.session, (entry) => { entry.geteilt = keys; });
  return sharedWords(now.filter((entry) => !told.includes(entry.schluessel))) || null;
}

export async function handle(input, ctx) {
  if (!ctx.session) return null;
  const record = store.read(ctx.harness, ctx.session);
  const card = store.ownCard(record);
  // Höchstens ein Takt alt: Ein Etikett, das jemand auf GitHub geändert hat, kommt so mit der nächsten Nachricht an.
  const labels = card ? (await soon(ctx, () => current(ctx, ctx.session, null, ctx.cwd, card)))?.labels ?? null : null;
  const asked = question(ctx, record);
  if (asked && !record?.gefragt) await store.update(ctx.harness, ctx.session, (entry) => { entry.gefragt = true; });
  const text = [await news(ctx, labels), await company(ctx, record), asked].filter(Boolean).join("\n\n");
  return text ? { context: text } : null;
}
