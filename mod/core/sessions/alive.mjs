// Vor jedem Werkzeug meldet sich die Sitzung, höchstens einmal je Takt: So gilt sie auch während einer langen Antwort als laufend (store.mjs).
import * as store from "./store.mjs";

export async function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  if (record && Date.now() - (record.benutzt ?? 0) >= ctx.settings.live.taktSekunden * 1000) await store.update(ctx.harness, ctx.session, (entry) => { entry.prozess = Number(ctx.env.CLAUDE_PID) || null; });
  return null;
}
