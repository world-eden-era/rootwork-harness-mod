// Bei jeder Nachricht: der Regelblock (Frage 39).
import { workRules } from "./text.mjs";

export function handle(input, ctx) {
  const block = workRules(ctx);
  return block ? { context: block } : null;
}
