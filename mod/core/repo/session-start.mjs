// Beim Start einer Sitzung: Fremdmaterial im Benutzerordner und widersprüchliche Gedächtnis-Einträge melden, damit Claude es dem Menschen sagt.
import { value } from "../lib/settings.mjs";
import { foreignMaterial, memoryNotes } from "./foreign.mjs";

export function handle(input, ctx) {
  const parts = [];
  const found = foreignMaterial(ctx);
  if (found.length) parts.push(`Im Benutzerordner liegt Material, das nicht zum Harness gehört und in jede Sitzung auf diesem Rechner geladen wird: ${found.map((entry) => entry.satz).join("; ")}. Sag es dem Menschen; gelöscht wird nichts ohne sein Wort.`);
  const notes = memoryNotes(ctx);
  const most = value(ctx.settings, "hinweise.gedaechtnis") ?? 10;
  if (notes.length) parts.push(`Gedächtnis-Einträge zu diesem Projekt legen fest, was der Harness regelt, oder nennen fehlende Dateien: ${notes.slice(0, most).join(" | ")}${notes.length > most ? ` | und ${notes.length - most} weitere` : ""}. Bei Widerspruch gilt der Harness; sag es dem Menschen und lösche nichts ohne sein Wort.`);
  return parts.length ? { context: parts.join("\n\n") } : null;
}
