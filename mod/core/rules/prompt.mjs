// Bei jeder Nachricht: der Regelblock für die Arbeit (Frage 39) und die Stichpunkte zum Reden.
import { answerPoints, workRules } from "./text.mjs";

export function handle(input, ctx) {
  const context = [workRules(ctx), answerPoints(ctx)].filter(Boolean).join("\n\n");
  return context ? { context } : null;
}
