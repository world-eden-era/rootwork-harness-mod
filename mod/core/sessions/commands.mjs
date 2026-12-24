// Bereich „sitzung“: wofür diese Sitzung da ist, welche Sitzungen laufen und an welcher Karte diese hier arbeitet. Eine Karte beginnt man mit „harness karte beginnen“.
import { KINDS, ROLE_NAMES } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { current, list } from "./index.mjs";
import { setKind } from "./kind.mjs";

const NEXT = {
  neu: (projekt) => `Leg ${projekt ? `das Projekt ${projekt}` : "das Projekt"} jetzt an.`,
  bestehend: () => "Seine Einstellungen gelten jetzt in dieser Sitzung.",
  recherche: () => "Hier wird gelesen und geantwortet; eine Karte braucht es erst, wenn sich Dateien ändern sollen.",
  direkt: () => "Es fehlt noch die Karte: Beginne sie mit „harness karte beginnen <Nummer>“.",
};

export const commands = {
  art: {
    hilfe: "<neu|bestehend|recherche|direkt> [--projekt <Name>]  wofür diese Sitzung da ist; danach gelten hier die Einstellungen dieses Projekts",
    async run(ctx, args) {
      const { art, projekt } = await setKind(ctx, { art: args._[0], projekt: typeof args.projekt === "string" ? args.projekt : null });
      return done(`${KINDS[art]}${projekt ? `: ${projekt}` : ""}. ${NEXT[art](projekt)}`, { art, projekt });
    },
  },
  liste: {
    hilfe: "die laufenden Sitzungen dieses Harness",
    run(ctx) {
      const rows = list(ctx);
      return { ...done(`${rows.length === 1 ? "Eine Sitzung läuft" : `${rows.length} Sitzungen laufen`}.`, { sitzungen: rows }), text: rows.map((row) => `${row.name ?? `Sitzung ${row.id.slice(0, 8)}`} (${ROLE_NAMES[row.typ]}${row.projekt ? `, ${row.projekt}` : ""})`).join("\n") || "Keine Sitzung läuft." };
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
