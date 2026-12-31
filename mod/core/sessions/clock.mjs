// Die Uhr des Orchestrators gehört der App (ScheduleWakeup); der Harness merkt sich nur, für wann sie gestellt ist. Endet der Prozess der Sitzung, kommt ihr Weckruf nicht mehr (gemessen am
// 28.12.2026): Dann sagt der Harness beim nächsten Start, dass sie neu gestellt werden muss. Einen eigenen Wecker hat er nicht; in jeder noch laufenden Sitzung sieht der Mod
// nach ausgefallenen Weckrufen (hooks/wecker.ts) und stößt den Orchestrator an.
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

/** So lange nach seiner Zeit gilt ein Weckruf noch nicht als ausgefallen, und so viel liegt mindestens zwischen zwei Anstößen. */
const GRACE_MS = 5 * 60_000;
/** Ausgefallen ist ein Weckruf, wenn die Sitzung so lange nach seiner Zeit nichts getan hat. */
const missed = (record) => (record.weckruf && Date.now() - Math.max(record.weckruf, record.benutzt ?? 0) >= GRACE_MS ? record.weckruf : null);
const WAKE = "Vom Rootwork Harness: Dein Weckruf ist ausgefallen, und du hast noch offene Karten. Sieh nach deinen Sitzungen und den Karten, stoß an, was steht, und stell deine Uhr neu (ScheduleWakeup).";

/** { weckruf: Zeitpunkt oder null, ausgefallen?: Zeitpunkt } für einen Orchestrator mit offenen Karten oder gestellter Uhr; null für jede andere Sitzung. */
export function clockOf(ctx, record) {
  if (!record || record.orchestrator || (roleOf(ctx, record) !== "orchestrator" && !leads(ctx, record))) return null;
  const weckruf = record.weckruf > Date.now() ? record.weckruf : null;
  const open = openCards(ctx, record);
  if (!weckruf && !open) return null;
  const ausgefallen = open ? missed(record) : null;
  return { weckruf, ...(ausgefallen ? { ausgefallen } : {}) };
}

/** Die Orchestratoren, die jetzt anzustoßen sind: [{ sitzung, app, satz }]. Jeder Anstoß wird vermerkt, höchstens `anstoesse` je Weckruf; wer angehalten ist, bleibt in Ruhe. */
export async function nudges(ctx) {
  const due = [];
  for (const record of store.remembered(ctx.harness)) {
    if (!missed(record) || store.halted(ctx.harness, record) || !clockOf(ctx, record)?.ausgefallen) continue;
    const limit = effective(ctx.settings, { sitzung: record.id, projekt: record.projekt }, "anstoesse").wert;
    let send = false;
    await store.update(ctx.harness, record.id, (entry) => {
      const before = entry.angestossen?.weckruf === entry.weckruf ? entry.angestossen : { mal: 0, zeit: 0 };
      if (before.mal >= limit || Date.now() - before.zeit < GRACE_MS) return;
      entry.angestossen = { weckruf: entry.weckruf, mal: before.mal + 1, zeit: Date.now() };
      send = true;
    }, { selbst: false });
    if (send) due.push({ sitzung: record.id, app: record.app ?? null, satz: WAKE });
  }
  return due;
}

/** Nach einem neuen Start: der Satz, dass die Uhr neu gestellt werden muss, oder null. Ist angehalten, bleibt sie aus. */
export function restartNote(ctx, record) {
  if (store.halted(ctx.harness, record) || !clockOf(ctx, record)) return null;
  const minutes = effective(ctx.settings, { sitzung: record.id, projekt: record.projekt }, "uhrMinuten").wert;
  return `Diese Sitzung ist neu gestartet, ein früher gestellter Weckruf kommt nicht mehr. Du bist der Orchestrator und hast noch offene Karten: Stell deine Uhr neu (ScheduleWakeup, in ${minutes} Minuten).`;
}
