// Jeder Agent bekommt beim Start den Regelblock; im Projekt mit Software-Weg dazu die Regeln für Tester und Prüfer (Frage 43). Das gilt für jede Art Agent,
// auch „workflow-subagent“: so startet super-board seine Tester und Prüfer im Normalfall.
import { checkerRules, rules } from "./text.mjs";

export function handle(input, ctx) {
  const text = [rules("block.md"), checkerRules(ctx)].filter(Boolean).join("\n\n");
  return text ? { context: text } : null;
}
