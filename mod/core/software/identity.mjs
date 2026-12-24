// Wer auf GitHub schreibt und unter welchem Namen super-board seine Karten nimmt. super-board erkennt daran, welche Karten seine sind und welcher Kommentar eine Freigabe vom Menschen ist;
// sind beide dasselbe Konto, gibt es sich seine Freigaben selbst.
import { ghBenutzerLesen } from "../accounts/env.mjs";
import { value } from "../lib/settings.mjs";
import { environment, profileFor } from "../profiles/index.mjs";
import { accountsOf } from "../system/accounts.mjs";
import { botIdentity } from "./local.mjs";

export const agentAccount = (ctx, board) => String(value(ctx.settings, "board.agentenkonto") || botIdentity(board?.config) || "").trim();

/** Das GitHub-Konto, das für ein Projekt gilt, aus der Anmeldung auf diesem Rechner, ohne Netz; null, wenn keins angemeldet ist. */
export function localLogin(ctx, projekt) {
  try {
    const folder = environment(ctx, profileFor(ctx, { sitzung: ctx.session, projekt })).GH_CONFIG_DIR;
    return folder ? ghBenutzerLesen(folder) : null;
  } catch { return null; }
}

/** Ein Satz, wenn der Mensch und die Agenten dasselbe Konto benutzen, sonst null. Auf einem Firmenrechner ist nur der Agent angemeldet; dort ist sein eigenes Konto das richtige. */
export function sharedAccount(ctx, login, agent) {
  if (!login || !agent || login.toLowerCase() !== agent.toLowerCase()) return null;
  try { if (accountsOf(ctx.harness).konten.some((account) => account.agent && account.github?.toLowerCase() === login.toLowerCase())) return null; } catch { /* ein beschädigtes Konten-Register meldet die Selbstprüfung */ }
  return `Das Agentenkonto ${agent} ist dein eigenes GitHub-Konto. super-board könnte dann deine Karten und Freigaben nicht von seinen unterscheiden. Trage als Agentenkonto ein zweites GitHub-Konto ein.`;
}
