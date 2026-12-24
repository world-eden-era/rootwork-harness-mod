// Beim Start einer Sitzung: die Konten ihres Zugangs-Profils setzen (in Bash über CLAUDE_ENV_FILE, in PowerShell über pre-tool.mjs), auf Wunsch die Zugänge
// nennen und vor einem ablaufenden oder fehlenden Zugang warnen. Nur Namen und Pfade, nie ein Wert. Neben dem alten Harness nur die Konten.
import fs from "node:fs";
import { ablaufSatz } from "../accounts/ablauf.mjs";
import { update } from "../sessions/store.mjs";
import { loggedIn, profileFor, profileVariables, state } from "./index.mjs";

const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

/** Die Konten des Profils: für Bash als Zeilen in CLAUDE_ENV_FILE, für PowerShell in der Datei der Sitzung. Fremde Zugänge aus der Umgebung fallen dabei weg. */
async function exportAccounts(ctx, profile) {
  const { set, unset } = profileVariables(ctx, profile, "settings");
  if (ctx.session) await update(ctx.harness, ctx.session, (entry) => { entry.konten = set; entry.ohne = unset; });
  const file = ctx.env.CLAUDE_ENV_FILE;
  if (!file) return;
  // Ohne PYTHONUTF8 lesen die Python-Skripte von super-board unter Windows Umlaute aus gh und git falsch (gemessen am 24.12.2026: cp1252).
  const lines = ["export PYTHONUTF8=1\n", ...(unset.length ? [`unset ${unset.join(" ")}\n`] : []), ...Object.entries(set).map(([name, value]) => `export ${name}=${quote(value)}\n`)];
  fs.appendFileSync(file, lines.join(""));
}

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
    .map(([service, value]) => {
      if (value.anmelden === "adresse") return `Im Zugangs-Profil „${shown.name}“ fehlt die Adresse für ${service}.`;
      const what = value.zustand === "laeuftAb" ? `: Die Anmeldung bei ${service} (${value.konto}) ${ablaufSatz(value.tage)}. Neu anmelden` : ` ist ${service} (${value.konto ?? "kein Konto"}) nicht angemeldet. Anmelden`;
      return `Im Zugangs-Profil „${shown.name}“${what}: harness konto login ${service} --profil ${shown.id}. Sag dem Menschen Bescheid.`;
    });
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
