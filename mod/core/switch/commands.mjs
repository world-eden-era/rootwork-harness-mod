// Bereich „umstellung“: in diesem Harness-Ordner vom alten Harness auf das Plugin wechseln und zurück. Ein- und Zurückschalten nur ein Mensch.
import { done } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { status, switchBack, switchOn } from "./switch.mjs";

export const commands = {
  stand: {
    hilfe: "ob hier noch der alte Harness läuft",
    run(ctx) {
      const found = status(ctx.harness);
      const sentence = found.alterHarnessAktiv
        ? `In diesem Ordner läuft noch der alte Harness (${found.alteAufrufe} Aufrufe). Solange halten sich Sperren und Regeln des neuen zurück.`
        : found.umgestellt ? "Dieser Ordner ist auf den neuen Harness umgestellt." : "Hier läuft kein alter Harness.";
      return done(sentence, { ...found, befehl: terminalCommand(["umstellung", "einschalten"]) });
    },
  },
  einschalten: {
    hilfe: "schaltet die Aufrufe des alten Harness ab, übernimmt seine Einstellungen und sichert vorher",
    person: true,
    async run(ctx) {
      const result = await switchOn(ctx);
      if (!result.geaendert) return done("Hier läuft kein alter Harness. Es war nichts zu tun.", result);
      const parts = [`Umgestellt: ${result.aufrufe} Aufrufe des alten Harness sind abgeschaltet und gesichert.`];
      if (result.einstellungen.length) parts.push(`Übernommene Einstellungen: ${result.einstellungen.join(", ")}.`);
      if (result.nichtUebernommen.length) parts.push(`Nicht übernommen: ${result.nichtUebernommen.map((entry) => entry.feld).join(", ")}.`);
      parts.push(`Neue Sitzungen arbeiten mit dem neuen Harness. Rückgängig: ${terminalCommand(["umstellung", "zurueck"])}`);
      return done(parts.join(" "), result);
    },
  },
  zurueck: {
    hilfe: "stellt die Aufrufe des alten Harness wieder her",
    person: true,
    async run(ctx) {
      const result = await switchBack(ctx);
      return done(result.geaendert ? "Zurückgestellt: Der alte Harness läuft in diesem Ordner wieder. Neue Sitzungen arbeiten mit ihm." : "Hier ist nichts umgestellt.", result);
    },
  },
};
