// Die Uhr des Orchestrators gehört der App (ScheduleWakeup); der Harness merkt sich nur, für wann sie gestellt ist. Endet der Prozess der Sitzung, kommt ihr Weckruf nicht mehr (gemessen am
// 28.12.2026): Dann sagt der Harness beim nächsten Start, dass sie neu gestellt werden muss. Einen eigenen Wecker hat er nicht.
import { effective } from "../lib/settings.mjs";
import { roleOf } from "./index.mjs";
import * as store from "./store.mjs";

const key = (card) => `${card.repo}#${card.nummer}`.toLowerCase();

/** Ob ein Orchestrator noch Karten offen hat: seine eigenen und die seiner Rollensitzungen, ohne die, die inzwischen abgeschlossen sind. */
function openCards(ctx, record) {
  const records = store.remembered(ctx.harness);
  const mine = [record, ...records.filter((other) => record.app && other.orchestrator === record.app)];
  const finished = records.flatMap((other) => other.fertig ?? []);
  return mine.flatMap(store.cardsOf).some((card) => !finished.some((done) => key(done) === key(card) && done.zeit >= (card.seit ?? 0)));
}

/** Ob sie andere Sitzungen führt: Auch auf dem einfachen Weg ist sie dann der Orchestrator. */
const leads = (ctx, record) => Boolean(record.app) && store.remembered(ctx.harness).some((other) => other.orchestrator === record.app);

/** { weckruf: Zeitpunkt oder null } für einen Orchestrator mit offenen Karten oder gestellter Uhr; null für jede andere Sitzung. */
export function clockOf(ctx, record) {
  if (!record || record.orchestrator || (roleOf(ctx, record) !== "orchestrator" && !leads(ctx, record))) return null;
  const weckruf = record.weckruf > Date.now() ? record.weckruf : null;
  return weckruf || openCards(ctx, record) ? { weckruf } : null;
}

/** Nach einem neuen Start: der Satz, dass die Uhr neu gestellt werden muss, oder null. Ist angehalten, bleibt sie aus. */
export function restartNote(ctx, record) {
  if (store.halted(ctx.harness, record) || !clockOf(ctx, record)) return null;
  const minutes = effective(ctx.settings, { sitzung: record.id, projekt: record.projekt }, "uhrMinuten").wert;
  return `Diese Sitzung ist neu gestartet, ein früher gestellter Weckruf kommt nicht mehr. Du bist der Orchestrator und hast noch offene Karten: Stell deine Uhr neu (ScheduleWakeup, in ${minutes} Minuten).`;
}
