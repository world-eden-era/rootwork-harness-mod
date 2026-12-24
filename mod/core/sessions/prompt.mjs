// Bei jeder Nachricht: die Sitzung meldet sich, und mit der ersten steht fest, als was sie gestartet ist (beim Sitzungsstart kennt Claude den Startauftrag noch nicht).
import { settle } from "./kind.mjs";
import * as store from "./store.mjs";

export async function handle(input, ctx) {
  if (!ctx.session) return null;
  const record = await store.update(ctx.harness, ctx.session, (entry) => {
    store.describe(entry, input, ctx);
    store.rememberStart(entry, input.prompt);
  });
  await settle(ctx, record);
  return null;
}
