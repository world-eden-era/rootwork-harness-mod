// Claude-Konten, die nach dem Einrichten dazukommen: Claude merkt sich Plugins je Konfigurationsordner, darum liefe eine Sitzung unter einem neuen Konto ohne den Harness.
// Eingetragen wird gleich nach dem Anmelden (accounts/commands.mjs), sonst beim nächsten Start einer Sitzung im Hintergrund. Was nicht klappt, steht in install.json (claudeFehler).
import path from "node:path";
import { belegPruefen } from "../accounts/env.mjs";
import { jahresZugangStand } from "../accounts/claude-jahreszugang.mjs";
import { comparable } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { claudeAccounts, register } from "./claude.mjs";
import { readRecord, remember, union } from "./record.mjs";

/** Die angemeldeten Claude-Konten, bei denen das Plugin noch nicht eingetragen ist: [{ konto, ordner }]. Ist der Harness nicht eingerichtet, keine. */
export function newAccounts(harness) {
  const record = readRecord(harness);
  if (!record) return [];
  const known = new Set((record.claude ?? []).map(comparable));
  return claudeAccounts(harness).filter(({ ordner }) => !known.has(comparable(ordner)) && (belegPruefen("claude", ordner).angemeldet === true || jahresZugangStand(ordner).vorhanden));
}

/** Trägt das Plugin bei diesen Konten ein und hält fest, was ging und was nicht. Gibt { eingetragen: [Konto], fehler: { Konto: Grund } } zurück. */
export function registerAccounts(harness, env, accounts = () => newAccounts(harness)) {
  // Erst in der Sperre nachsehen: Was ein anderer Vorgang gerade eingetragen hat, ist dann schon erledigt.
  return withLock(path.join(runtimeDir(harness), "locks"), "claude-konten", async () => {
    const done = []; const failed = {};
    for (const { konto, ordner } of accounts()) {
      try { await register(harness, env, ordner); done.push({ konto, ordner }); }
      catch (error) { failed[konto] = error.message; }
    }
    await remember(harness, (record) => {
      record.claude = union(record.claude, done.map(({ ordner }) => ordner));
      const left = { ...record.claudeFehler, ...failed };
      for (const { konto } of done) delete left[konto];
      if (Object.keys(left).length) record.claudeFehler = left; else delete record.claudeFehler;
    });
    return { eingetragen: done.map(({ konto }) => konto), fehler: failed };
  }, { waitMs: 60000, staleMs: 600000 });
}

/** Nach einer Anmeldung bei Claude: das Konto gleich eintragen. Gibt den Satz zurück, wenn es nicht ging, sonst null. */
export async function registerAccount(ctx, konto) {
  if (!readRecord(ctx.harness)) return null;
  try {
    const { fehler } = await registerAccounts(ctx.harness, ctx.env, () => claudeAccounts(ctx.harness).filter((account) => account.konto === konto));
    return fehler[konto] ? accountSentence(konto, fehler[konto]) : null;
  } catch (error) { return accountSentence(konto, error.message); }
}

export const accountSentence = (konto, reason) => `Beim Claude-Konto „${konto}“ ließ sich das Plugin nicht eintragen, Sitzungen unter diesem Konto laufen darum ohne den Harness: ${reason} Der Harness versucht es beim nächsten Start einer Sitzung wieder.`;

/** Die Sätze zu Konten, bei denen es zuletzt nicht ging. */
export const accountTroubles = (harness) => Object.entries(readRecord(harness)?.claudeFehler ?? {}).map(([konto, reason]) => accountSentence(konto, reason));
