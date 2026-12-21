// Bereich „sitzung“: welche Sitzungen laufen und an welcher Karte diese hier arbeitet. Eine Karte beginnt man mit „harness karte beginnen“.
import { AGENT_NAMES } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { current, list } from "./index.mjs";

export const commands = {
  liste: {
    hilfe: "die laufenden Sitzungen dieses Harness",
    run(ctx) {
      const rows = list(ctx);
      return { ...done(`${rows.length === 1 ? "Eine Sitzung läuft" : `${rows.length} Sitzungen laufen`}.`, { sitzungen: rows }), text: rows.map((row) => `${row.name ?? `Sitzung ${row.id.slice(0, 8)}`} (${AGENT_NAMES[row.typ]}${row.projekt ? `, ${row.projekt}` : ""})`).join("\n") || "Keine Sitzung läuft." };
    },
  },
  aktiv: {
    hilfe: "die Karte dieser Sitzung mit ihrem Plan",
    async run(ctx) {
      if (!ctx.session) throw new HarnessError("Diesen Befehl gibt es nur in einer Sitzung.", "KEINE_SITZUNG");
      const card = await current(ctx);
      if (!card) return done("Diese Sitzung arbeitet an keiner Karte. Beginne eine mit „harness karte beginnen <Nummer>“.", { karte: null });
      const open = card.plan.filter((step) => step.stand !== "erledigt").length;
      return done(`Karte ${card.nummer}: ${card.titel}. ${open ? `Noch ${open} von ${card.plan.length} Schritten offen.` : "Alle Schritte sind erledigt."}`, { karte: card });
    },
  },
};
