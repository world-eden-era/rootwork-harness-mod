// Datenschutz: Geschützte Quellen liest nur die Anmeldung der Firma. Die Prüfung selbst steht in core/privacy/guard.mjs; ohne Quellenliste schweigt sie.
export async function handle(input, ctx) {
  const level = ctx.settings.sperren.datenschutz;
  if (level === "aus") return null;
  const result = await (await import("../privacy/guard.mjs")).handle(input, ctx);
  return level === "hinweis" && result?.block ? { hint: result.block } : result ?? null;
}
