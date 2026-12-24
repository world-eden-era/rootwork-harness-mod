// Ein Agent ist fertig: Die Karte, an der er gearbeitet hat, zählt nicht mehr als seine, sonst bliebe sie bis zum Ende der Sitzung als laufend stehen.
import { cardsOf, leave, read, update } from "./store.mjs";

export async function handle(input, ctx) {
  if (ctx.session && ctx.agent && cardsOf(read(ctx.harness, ctx.session)).some((entry) => entry.agent === ctx.agent)) await update(ctx.harness, ctx.session, (record) => leave(record, ctx.agent));
  return null;
}
