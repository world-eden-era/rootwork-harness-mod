// Vor jedem Werkzeug meldet sich die Sitzung, höchstens einmal je Takt: So gilt sie auch während einer langen Antwort als laufend (store.mjs).
// Meldet sich ein Agent aus einem Lauf von super-board zum ersten Mal, bekommt er hier seine Karte; er muss sie nicht selbst beginnen.
import * as store from "./store.mjs";

/** Karte und Rolle aus der ersten Zeile, die ihm die Hülle in den Auftrag schreibt (models/workflow.mjs). */
const LANE = /^Karte #(\d+), Rolle (bauer|tester|pruefer)\.$/mu;

export async function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  if (!record) return null;
  const fresh = Boolean(ctx.agent && record.lauf && !record.lauf.gesehen.includes(ctx.agent));
  if (!fresh && Date.now() - (record.benutzt ?? 0) < ctx.settings.live.taktSekunden * 1000) return null;
  const lane = fresh ? LANE.exec(store.startPrompt(store.agentFile(input.transcript_path ?? record.transcript, ctx.agent))) : null;
  await store.update(ctx.harness, ctx.session, (entry) => {
    entry.prozess = Number(ctx.env.CLAUDE_PID) || null;
    if (!fresh || !entry.lauf) return;
    const { projekt, repo, titel } = entry.lauf;
    entry.lauf.gesehen = [...new Set([...entry.lauf.gesehen, ctx.agent])];
    const nummer = Number(lane?.[1]);
    if (store.inRun(entry, { projekt, nummer })) store.openCard(entry, { projekt, repo, nummer, titel: titel[nummer], agent: ctx.agent, typ: lane[2], seit: Date.now() });
  });
  return null;
}
