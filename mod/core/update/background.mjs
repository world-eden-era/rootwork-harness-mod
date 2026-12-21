// Läuft nach dem Start einer Sitzung für sich: nachsehen und bei „automatisch“ aktualisieren. `node background.mjs <Harness>`.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { pluginRoot } from "../lib/root.mjs";
import { readSettings } from "../lib/settings.mjs";
import { update } from "./latest.mjs";

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const harness = process.argv[2];
  try {
    const settings = readSettings(harness);
    const ctx = { harness, env: process.env, pluginRoot, settings, session: process.env.CLAUDE_CODE_SESSION_ID ?? null, project: null };
    await update(ctx, { apply: settings.aktualisierung === "automatisch" });
  } catch { /* der Grund steht in runtime/harness/update.json und im Fenster */ }
}
