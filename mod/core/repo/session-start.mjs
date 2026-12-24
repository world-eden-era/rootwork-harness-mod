// Beim Start einer Sitzung: neues Fremdmaterial im Benutzerordner und neue widersprüchliche Gedächtnis-Einträge melden, damit Claude es dem Menschen sagt. Was schon einmal gemeldet ist, steht nicht bei
// jedem Start wieder da; das Fremdmaterial bleibt im Fenster und bei „harness repo hinweise“, bis der Mensch es wegräumt oder so lässt.
import { ownCommand } from "../system/words.mjs";
import { value } from "../lib/settings.mjs";
import { foreignMaterial, memoryNotes, readLeft, rememberState } from "./foreign.mjs";

export function handle(input, ctx) {
  const { gelassen, gemeldet } = readLeft(ctx.harness);
  const known = new Set([...gelassen, ...gemeldet]);
  const parts = [];
  const found = foreignMaterial(ctx, known);
  if (found.length) parts.push(`Neu im Benutzerordner liegt Material, das nicht zum Harness gehört und in jede Sitzung auf diesem Rechner geladen wird: ${found.map((entry) => entry.satz).join("; ")}. Sag es dem Menschen; gelöscht wird nichts ohne sein Wort. Den Ordner öffnet er mit: ${ownCommand(ctx.harness, ["fenster", "ordner"])}`);
  const notes = memoryNotes(ctx, known);
  const most = value(ctx.settings, "hinweise.gedaechtnis");
  if (notes.length) parts.push(`Neu im Gedächtnis zu diesem Projekt sind Einträge, die festlegen, was der Harness regelt, oder fehlende Dateien nennen: ${notes.slice(0, most).join(" | ")}${notes.length > most ? ` | und ${notes.length - most} weitere` : ""}. Bei Widerspruch gilt der Harness; sag es dem Menschen und lösche nichts ohne sein Wort.`);
  rememberState(ctx, { gelassen: false });
  if (!parts.length) return null;
  parts.push("Will er es so lassen, ruf „harness repo so-lassen“ auf; dann meldet sich der Harness erst wieder, wenn etwas dazukommt.");
  return { context: parts.join("\n\n") };
}
