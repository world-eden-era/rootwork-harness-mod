// Läuft nach dem Start einer Sitzung für sich, damit sie nie wartet: `node background.mjs <Harness> [konten] [fassung]`.
//   konten   neuen Claude-Konten das Plugin eintragen (claude-accounts.mjs)
//   fassung  nachsehen, ob es eine neuere Fassung gibt, und bei „automatisch“ den Installer öffnen (installer.mjs), ohne ihn die Fassung selbst einsetzen (latest.mjs); ohne Angabe nur das
// Was scheitert, hält der jeweilige Schritt fest; der nächste Start einer Sitzung sagt es (session-start.mjs).
import path from "node:path";
import { pathToFileURL } from "node:url";
import { logError } from "../hook.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { readSettings } from "../lib/settings.mjs";
import { registerAccounts } from "./claude-accounts.mjs";
import { canOpen, openInstaller } from "./installer.mjs";
import { childEnv, noteFailure, readState, update } from "./latest.mjs";

// Ist die Sperre belegt, tut gerade ein anderer Vorgang dasselbe; er hält sein Ergebnis selbst fest.
const busy = (error) => error.code === "BELEGT";

async function accounts(ctx) {
  try { await registerAccounts(ctx.harness, await childEnv(ctx)); }
  catch (error) { if (!busy(error)) logError(ctx.harness, "Claude-Konten eintragen", error); }
}

async function version(ctx) {
  const automatic = ctx.settings.aktualisierung === "automatisch";
  // Mit Installer wird nichts still eingesetzt: Gibt es Neues, geht sein Fenster auf.
  const window = automatic && canOpen(ctx);
  try {
    const found = await update(ctx, { apply: automatic && !window });
    if (window && found.neuer) await openInstaller(ctx, "aktualisieren");
  }
  catch (error) {
    // Was schon beim Holen oder Einsetzen scheiterte, steht dort bereits; hier kommt an, was davor nicht ging.
    if (!busy(error) && readState(ctx.harness).fehler !== error.message && error.code !== "CLAUDE_NICHT_UEBERNOMMEN") noteFailure(ctx.harness, error.message, error.code);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [harness, ...tasks] = process.argv.slice(2);
  let settings = null;
  try { settings = readSettings(harness); } catch (error) { noteFailure(harness, error.message, error.code); }
  const ctx = { harness, cwd: harness, env: process.env, pluginRoot, settings, session: process.env.CLAUDE_CODE_SESSION_ID ?? null, project: null };
  if (settings && tasks.includes("konten")) await accounts(ctx);
  if (settings && (!tasks.length || tasks.includes("fassung"))) await version(ctx);
}
