// Vor jedem Werkzeug meldet sich die Sitzung, höchstens einmal je Takt: So gilt sie auch während einer langen Antwort als laufend (store.mjs).
// Meldet sich ein Agent aus einem Lauf von super-board zum ersten Mal, bekommt er hier seine Karte; er muss sie nicht selbst beginnen.
import * as store from "./store.mjs";

/** Karte und Rolle aus der ersten Zeile, die ihm die Hülle in den Auftrag schreibt (models/workflow.mjs). */
const LANE = /^Karte #(\d+), Rolle (bauer|tester|pruefer)\.$/mu;

export async function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  if (!record) return null;
  const unseen = (entry) => store.runsOf(entry).filter((lauf) => !lauf.gesehen.includes(ctx.agent));
  const fresh = Boolean(ctx.agent && unseen(record).length === store.runsOf(record).length && record.lauf);
  if (!fresh && Date.now() - (record.benutzt ?? 0) < ctx.settings.live.taktSekunden * 1000) return null;
  const lane = fresh ? LANE.exec(store.startPrompt(store.agentFile(input.transcript_path ?? record.transcript, ctx.agent))) : null;
  await store.update(ctx.harness, ctx.session, (entry) => {
    store.seeProcess(entry, ctx.env);
    if (!fresh || !entry.lauf) return;
    const nummer = Number(lane?.[1]);
    // Laufen zwei Läufe in zwei Projekten, sagt der Ordner des Agenten, zu welchem er gehört.
    const mine = store.runsOf(entry).filter((lauf) => lauf.karten.includes(nummer));
    const lauf = mine.find((run) => run.projekt === ctx.project) ?? mine[0] ?? entry.lauf;
    lauf.gesehen = [...new Set([...lauf.gesehen, ctx.agent])];
    const { projekt, repo, titel } = lauf;
    // Nach einem Neustart steht die Karte vielleicht noch an der früheren Runde: Begonnen ist sie für beide.
    for (const run of mine.filter((one) => one.projekt === lauf.projekt)) run.begonnen = [...new Set([...(run.begonnen ?? []), nummer])];
    if (mine.length) store.openCard(entry, { projekt, repo, nummer, titel: titel[nummer], agent: ctx.agent, typ: lane[2], seit: Date.now() });
  });
  return null;
}
