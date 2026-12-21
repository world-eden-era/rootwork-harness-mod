// Nach einer Antwort: an ungesicherte Arbeit im eigenen Repo erinnern, je Sitzung höchstens alle paar Minuten (wie .claude/uncommitted-warn.js). Geändert wird nichts.
import path from "node:path";
import { readJson, writeJson } from "../lib/files.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { countFiles, naming, repoState } from "./state.mjs";

export function age(minutes) {
  if (minutes < 2) return minutes < 1 ? "weniger als eine Minute" : "eine Minute";
  if (minutes < 60) return `${minutes} Minuten`;
  if (minutes < 2880) return minutes < 120 ? "eine Stunde" : `${Math.floor(minutes / 60)} Stunden`;
  return `${Math.floor(minutes / 1440)} Tage`;
}

/** Ob diese Sitzung wieder erinnert werden darf; merkt sich dann den Zeitpunkt. Alte Einträge fallen dabei weg. */
function due(ctx, now) {
  const file = path.join(runtimeDir(ctx.harness), "repo-erinnert.json");
  const rest = (value(ctx.settings, "hinweise.ruheMinuten") ?? 15) * 60000;
  let seen = {};
  try { seen = readJson(file) ?? {}; } catch { /* eine kaputte Merkdatei wird neu geschrieben */ }
  const recent = Object.fromEntries(Object.entries(seen).filter(([, at]) => now - at < rest));
  if (recent[ctx.session ?? ""]) return false;
  writeJson(file, { ...recent, [ctx.session ?? ""]: now });
  return true;
}

export async function handle(input, ctx) {
  const state = await repoState(ctx.cwd, ctx.settings);
  if (!state?.erinnern || !due(ctx, Date.now())) return null;
  const since = state.minuten === null ? " Es gab noch keine Sicherung." : ` Die letzte Sicherung ist ${age(state.minuten)} her.`;
  return { hint: `Noch nicht gesichert in ${state.name} (Zweig ${state.zweig}): ${countFiles(state.ungesichert)} – ${naming(state.namen, state.weitere)}.${since}` };
}
