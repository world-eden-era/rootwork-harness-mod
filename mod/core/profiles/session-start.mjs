// Beim Start einer Sitzung: die Konten ihres Zugangs-Profils setzen (in Bash über CLAUDE_ENV_FILE, in PowerShell über pre-tool.mjs), auf Wunsch die Zugänge
// nennen und vor einem ablaufenden oder fehlenden Zugang warnen. Nur Namen und Pfade, nie ein Wert. Neben dem alten Harness nur die Konten.
import fs from "node:fs";
import { update } from "../sessions/store.mjs";
import { loggedIn, profileFor, profileVariables, state } from "./index.mjs";

const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

/** Die Konten des Profils: für Bash als Zeilen in CLAUDE_ENV_FILE, für PowerShell in der Datei der Sitzung. */
async function exportAccounts(ctx, profile) {
  const { set } = profileVariables(ctx, profile, "settings");
  if (ctx.session) await update(ctx.harness, ctx.session, (entry) => { entry.konten = set; });
  const file = ctx.env.CLAUDE_ENV_FILE;
  if (!file) return;
  const lines = Object.entries(set).map(([name, value]) => `export ${name}=${quote(value)}\n`);
  if (lines.length) fs.appendFileSync(file, lines.join(""));
}

const WORTE = { angemeldet: "angemeldet", laeuftAb: "läuft bald ab", fehlt: "nicht angemeldet" };

function overview(ctx, profile) {
  const shown = profile ? state(ctx).profile.find((entry) => entry.id === profile.id) : null;
  const byAccount = loggedIn(ctx).map(({ slug, dienste }) => `- Konto ${slug}: ${dienste.join(", ")}`);
  if (!shown && !byAccount.length) return null;
  return [
    "Zugänge dieses Harness (nur Namen): Jede Anmeldung liegt im Harness-Ordner unter .accounts.",
    ...(shown ? [`Zugangs-Profil dieser Sitzung: ${shown.name}. ${Object.entries(shown.dienste).map(([service, value]) => `${service}: ${value.konto ?? "kein Konto"}`).join(", ")}.`] : []),
    ...byAccount,
    "Ein Programm unter einem anderen Konto: harness konto run --konto <Konto> -- <Befehl>. Nie global anmelden.",
  ].join("\n");
}

/** Fehlende oder ablaufende Anmeldungen der Dienste im Profil. */
function warnings(ctx, profile) {
  const shown = state(ctx).profile.find((entry) => entry.id === profile?.id);
  if (!shown) return [];
  return Object.entries(shown.dienste)
    .filter(([, value]) => value.zustand !== "angemeldet" && value.anmelden !== "claude")
    .map(([service, value]) => (value.zustand === "fehlt" && value.anmelden === "adresse"
      ? `Im Zugangs-Profil „${shown.name}“ fehlt die Adresse für ${service}.`
      : `Im Zugangs-Profil „${shown.name}“ ist ${service} (${value.konto ?? "kein Konto"}) ${WORTE[value.zustand]}. Anmelden: harness konto login ${service} --profil ${shown.id}. Sag dem Menschen Bescheid.`));
}

export async function handle(input, ctx) {
  const profile = profileFor(ctx);
  await exportAccounts(ctx, profile);
  if (ctx.oldHarness) return null;
  const parts = [...warnings(ctx, profile)];
  if (ctx.settings.zugaengeUebersicht !== false) {
    const text = overview(ctx, profile);
    if (text) parts.push(text);
  }
  return parts.length ? { context: parts.join("\n\n") } : null;
}
