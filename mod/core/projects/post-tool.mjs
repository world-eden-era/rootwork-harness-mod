// Nach einem Befehl: Hat er unter user-projects ein Repo angelegt (git clone, git init), gehört es gleich zum Harness und nicht erst beim nächsten Start einer Sitzung. Sonst öffnete
// jemand das Projekt vorher, und dort gälte keine Sperre. Verglichen werden die Ordner, nicht der Befehlstext: So zählt auch, was ein Skript anlegt, und was ein Befehl im Hintergrund klont, spätestens nach dem nächsten Befehl.
import * as store from "../sessions/store.mjs";
import { afterCommand } from "./index.mjs";

export async function handle(input, ctx) {
  const sentences = await afterCommand(ctx);
  // Was nicht ging, versucht der nächste Befehl wieder; gesagt wird derselbe Grund je Sitzung einmal.
  const said = store.read(ctx.harness, ctx.session)?.gesagt ?? {};
  const fresh = sentences.filter((sentence) => !said[sentence]);
  if (!fresh.length) return null;
  await store.update(ctx.harness, ctx.session, (record) => { record.gesagt = { ...record.gesagt, ...Object.fromEntries(fresh.map((sentence) => [sentence, Date.now()])) }; });
  return { context: fresh.join("\n") };
}
