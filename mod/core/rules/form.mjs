// Am Anfang jeder Sitzung und jedes Agenten, der arbeitet, und nach jeder Zusammenfassung: die ganze Antwortform. Sie kommt mit einem eigenen Hook-Aufruf (hook.mjs antwortform), denn Claude misst
// jeden Text für sich und zeigt ab 10.000 Zeichen nur eine Vorschau (Doku von Claude Code zu Hooks). Wer nur liest, redet nicht mit dem Menschen.
import { answerForm } from "./text.mjs";

export function handle(input, ctx) {
  if (ctx.settings.regeln.leseagenten.includes(input.agent_type)) return null;
  const text = answerForm(ctx);
  return text ? { context: text } : null;
}
