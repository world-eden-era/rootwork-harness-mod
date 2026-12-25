// Beim Start einer Sitzung: Fehler der Selbstprüfung einmal nennen, jeden mit dem Weg zur Lösung. Die lange Prüfung läuft im Hintergrund, die Sitzung wartet nie.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isFile } from "../lib/files.mjs";
import { value } from "../lib/settings.mjs";
import { installFile } from "../update/place.mjs";
import { checkDue, currentPoints } from "./check.mjs";
import { isError, ownCommand } from "./words.mjs";

export function handle(input, ctx) {
  // Fortgesetzt oder zusammengefasst ist es dieselbe Sitzung; sie weiß es schon.
  if (["resume", "compact"].includes(input.source) || !isFile(installFile(ctx.harness))) return null;
  const errors = currentPoints(ctx).filter(isError);
  const older = errors.find((entry) => entry.zeit)?.zeit;
  if (checkDue(ctx.harness, ctx.settings, Boolean(older))) {
    // Arbeitsordner ist der Harness, nie der Ordner des Plugins: Sonst ließe er sich unter Windows nicht tauschen.
    spawn(process.execPath, [fileURLToPath(new URL("./background.mjs", import.meta.url)), ctx.harness], { cwd: ctx.harness, env: ctx.env, detached: true, stdio: "ignore", windowsHide: true }).unref();
  }
  if (!errors.length) return null;
  const most = value(ctx.settings, "selbstpruefung.nennen");
  const rest = errors.length > most ? `\nUnd ${errors.length - most} weitere: ${ownCommand(ctx.harness, ["rechner", "pruefen"])}` : "";
  const lines = errors.slice(0, most).map((entry) => `- ${entry.satz}${entry.tun ? ` Lösung: ${entry.tun}` : ""}`);
  const when = older ? `\nZum Teil von der letzten Prüfung (${new Date(older).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}); was seitdem behoben ist, steht in der nächsten Sitzung nicht mehr da.` : "";
  return { context: `Die Selbstprüfung des Harness hat ${errors.length === 1 ? "einen Fehler" : `${errors.length} Fehler`} gefunden. Sag das dem Menschen kurz, mit dem Weg zur Lösung:\n${lines.join("\n")}${rest}${when}` };
}
