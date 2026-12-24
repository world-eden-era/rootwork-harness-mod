// Vor einem PowerShell-Befehl die Konten des Zugangs-Profils setzen und fremde Zugänge aus der Umgebung nehmen. Claude lässt in diesem Werkzeug jeden Wert aus CLAUDE_ENV_FILE weg, in dem ein Schrägstrich steht,
// also jeden Pfad (gemessen am 21.12.2026); in Bash kommen sie an. Es gelten die Pfade vom Start der Sitzung, damit beide Werkzeuge dasselbe Konto nehmen.
import { read } from "../sessions/store.mjs";

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function handle(input, ctx) {
  const command = input.tool_input?.command;
  const { konten = {}, ohne = [] } = (ctx.session && read(ctx.harness, ctx.session)) || {};
  const first = [...ohne.map((name) => `$env:${name} = $null; `), ...Object.entries(konten).map(([name, value]) => `$env:${name} = ${quote(value)}; `)].join("");
  if (!first || typeof command !== "string" || !command.trim()) return null;
  // `using` und `param` müssen ganz vorn stehen, davor passt nichts.
  if (/^\s*(?:using\s|param\s*\()/iu.test(command)) return { hint: "In diesem Befehl gilt das Zugangs-Profil nicht, weil er mit „using“ oder „param“ beginnt. Braucht er ein Konto, führe ihn mit Bash aus." };
  return { updatedInput: { ...input.tool_input, command: `${first}${command}` } };
}
