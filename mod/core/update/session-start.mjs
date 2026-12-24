// Beim Start einer Sitzung: Projekte und Claude-Konten nachtragen, die dazugekommen sind, und höchstens einmal am Tag nach einer neuen Fassung sehen (bei „automatisch“ auch gleich
// einsetzen). Was dauert, läuft im Hintergrund (background.mjs), die Sitzung wartet nie darauf. Gesagt wird, was neu ist und was zuletzt gescheitert ist.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isFile, writeJson } from "../lib/files.mjs";
import { onSessionStart } from "../projects/index.mjs";
import { accountTroubles, newAccounts } from "./claude-accounts.mjs";
import { NOT_TAKEN, noteFailure, readState, stateFile, status } from "./latest.mjs";
import { installFile } from "./place.mjs";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** So lange darf das Nachsehen dauern (die Frist seiner Sperre); danach lebt der Vorgang nicht mehr. */
const LOST_MS = 15 * 60 * 1000;

/** Der Stand des letzten Nachsehens und ob es wieder Zeit ist: nach einem Fehlschlag schon nach einer Stunde, sonst nach einem Tag. */
function lookState(harness) {
  let saved = readState(harness);
  const since = Date.now() - Date.parse(saved.versucht ?? "");
  const lost = saved.begonnen === true && !(since < LOST_MS);
  if (lost) saved = noteFailure(harness, "Der letzte Versuch wurde nicht zu Ende geführt, vielleicht wurde der Rechner ausgeschaltet.", "ABGEBROCHEN");
  return { saved, due: lost || !(since < (saved.fehler ? HOUR_MS : DAY_MS)) };
}

function startBackground(ctx, tasks) {
  // Arbeitsordner ist der Harness, nie der Ordner des Plugins: Sonst ließe er sich unter Windows nicht tauschen.
  spawn(process.execPath, [fileURLToPath(new URL("./background.mjs", import.meta.url)), ctx.harness, ...tasks], { cwd: ctx.harness, env: ctx.env, detached: true, stdio: "ignore", windowsHide: true }).unref();
}

/** Was die Sitzung über die Fassung wissen muss: ein gescheiterter Versuch mit seinem Grund oder eine neuere Fassung. */
function versionSentences(ctx, saved) {
  const found = status(ctx.harness, ctx.settings);
  const automatic = found.art === "automatisch";
  const sentences = [];
  if (found.fehler && (automatic || saved.code === NOT_TAKEN)) {
    sentences.push(`${automatic ? "Die automatische Aktualisierung des Rootwork Harness ist gescheitert" : "Beim Rootwork Harness stimmt etwas mit der Fassung nicht"}: ${found.fehler} Der Harness versucht es wieder; sofort geht es mit „harness aktualisierung jetzt“. Sag das dem Menschen.`);
  }
  if (found.neuer && !automatic) {
    sentences.push(`Vom Rootwork Harness gibt es eine neuere Fassung (${found.neuester}, installiert ${found.installiert}). Sie kommt mit dem Knopf „Aktualisieren“ im Fenster des Harness oder mit „harness aktualisierung jetzt“.`);
  }
  return sentences;
}

export async function handle(input, ctx) {
  if (!isFile(installFile(ctx.harness))) return null;
  const sentences = [];
  const attempt = async (what, action) => { try { sentences.push(...await action()); } catch (error) { sentences.push(`${what}: ${error.message}`); } };
  const tasks = [];
  await attempt("Neue Projekte ließen sich nicht nachtragen", () => onSessionStart(ctx));
  await attempt("Neue Claude-Konten ließen sich nicht nachtragen", () => { if (newAccounts(ctx.harness).length) tasks.push("konten"); return accountTroubles(ctx.harness); });
  await attempt("Nach einer neuen Fassung ließ sich nicht sehen", () => {
    const { saved, due } = lookState(ctx.harness);
    if (due) {
      // Zuerst den Zeitpunkt festhalten, damit zwei Sitzungen nicht beide nachsehen.
      writeJson(stateFile(ctx.harness), { ...saved, versucht: new Date().toISOString(), begonnen: true });
      tasks.push("fassung");
    }
    return versionSentences(ctx, saved);
  });
  if (tasks.length) startBackground(ctx, tasks);
  return sentences.length ? { context: sentences.join("\n") } : null;
}
