// SessionStart: die Sitzung merken, ihre Einstellungen als benutzt markieren und Merker und Einstellungen wegräumen, die länger als `sitzungenTage` unbenutzt sind.
import { readOwn, updateOwn } from "../lib/settings.mjs";
import { restartNote } from "./clock.mjs";
import { inherit, settle } from "./kind.mjs";
import * as store from "./store.mjs";

const DAY = 24 * 60 * 60 * 1000;

async function cleanUp(ctx, id) {
  const days = ctx.settings.sitzungenTage;
  const limit = Date.now() - days * DAY;
  if (days > 0) for (const record of store.remembered(ctx.harness)) if (record.id !== id && (record.benutzt ?? 0) < limit) store.remove(ctx.harness, record.id);
  const today = new Date().toISOString().slice(0, 10);
  const stale = (entry) => days > 0 && entry.benutzt && Date.parse(entry.benutzt) < limit;
  const entries = Object.entries(readOwn(ctx.harness).sitzungen ?? {});
  if (!entries.some(([key, entry]) => key === id ? entry.benutzt !== today : !entry.benutzt || stale(entry))) return;
  await updateOwn(ctx.harness, (own) => {
    for (const [key, entry] of Object.entries(own.sitzungen ?? {})) {
      if (key === id || !entry.benutzt) entry.benutzt = today;
      else if (stale(entry)) delete own.sitzungen[key];
    }
  });
}

export async function handle(input, ctx) {
  const id = input.session_id;
  if (!id) return null;
  // Vor dem Merker und vor dem Aufräumen: Er soll das übernommene Projekt nennen, und die Vorlage soll noch stehen.
  await inherit(ctx, input.transcript_path);
  // Ein neuer Prozess: Ein Weckruf aus dem alten kommt nicht mehr. Nach einer Zusammenfassung läuft derselbe weiter.
  const restarted = ["startup", "resume"].includes(input.source);
  const record = await store.update(ctx.harness, id, (entry) => {
    if (restarted) delete entry.weckruf;
    store.describe(entry, input, ctx);
    entry.agentType = input.agent_type ?? entry.agentType;
  });
  await cleanUp(ctx, id);
  await settle(ctx, record);
  const card = store.cardOf(record);
  const context = [card ? `Diese Sitzung arbeitet an Karte ${card.nummer}: ${card.titel}${card.projekt ? ` (${card.projekt})` : ""}.` : null, restarted ? restartNote(ctx, record) : null].filter(Boolean).join(" ");
  return context ? { context } : null;
}
