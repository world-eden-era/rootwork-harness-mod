// Beim Start einer Sitzung: höchstens einmal am Tag im Hintergrund nachsehen (bei „automatisch“ auch gleich einsetzen), die Sitzung wartet nie. Sonst nur ein Hinweis, wenn es eine neuere gibt.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isFile, writeJson } from "../lib/files.mjs";
import { installFile } from "./place.mjs";
import { readState, stateFile, status } from "./latest.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function handle(input, ctx) {
  if (!isFile(installFile(ctx.harness))) return null;
  const saved = readState(ctx.harness);
  const last = Date.parse(saved.versucht ?? "");
  if (!(Date.now() - last < DAY_MS)) {
    // Zuerst den Zeitpunkt festhalten, damit zwei Sitzungen nicht beide nachsehen.
    writeJson(stateFile(ctx.harness), { ...saved, versucht: new Date().toISOString() });
    // Arbeitsordner ist der Harness, nie der Ordner des Plugins: Sonst ließe er sich unter Windows nicht tauschen.
    spawn(process.execPath, [fileURLToPath(new URL("./background.mjs", import.meta.url)), ctx.harness], { cwd: ctx.harness, env: ctx.env, detached: true, stdio: "ignore", windowsHide: true }).unref();
  }
  const found = status(ctx.harness, ctx.settings);
  if (!found.neuer || found.art === "automatisch") return null;
  return { context: `Vom Rootwork Harness gibt es eine neuere Fassung (${found.neuester}, installiert ${found.installiert}). Sie kommt mit dem Knopf „Aktualisieren“ im Fenster des Harness oder mit „harness aktualisierung jetzt“.` };
}
