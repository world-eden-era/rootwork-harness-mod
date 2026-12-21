// SessionEnd: die Sitzung läuft nicht mehr. Nur hier vermerkt, ohne GitHub: der Statuskommentar an der Karte bleibt und gilt nicht mehr als „läuft“.
import * as store from "./store.mjs";

export async function handle(input, ctx) {
  const id = input.session_id;
  if (id && store.read(ctx.harness, id)) await store.update(ctx.harness, id, (entry) => { entry.ende = Date.now(); });
  return null;
}
