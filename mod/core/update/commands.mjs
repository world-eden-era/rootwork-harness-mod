// Bereich „aktualisierung“: welche Fassung hier liegt und die neueste holen. Ob beim Start einer Sitzung von selbst aktualisiert wird, ist die Einstellung „aktualisierung“.
import { done } from "../lib/result.mjs";
import { status, update } from "./latest.mjs";

export const commands = {
  stand: {
    hilfe: "welche Fassung installiert ist und ob beim letzten Nachsehen eine neuere da war",
    run(ctx) {
      const found = status(ctx.harness, ctx.settings);
      const parts = [found.installiert ? `Installiert ist Version ${found.installiert}.` : "Hier ist keine Fassung eingerichtet."];
      if (found.neuer) parts.push(`Es gibt eine neuere (${found.neuester}).`);
      else if (found.geprueft) parts.push("Du hast die neueste Version.");
      if (found.fehler) parts.push(`Beim letzten Versuch ging etwas nicht: ${found.fehler}`);
      return done(parts.join(" "), found);
    },
  },
  jetzt: {
    hilfe: "holt die neueste Fassung und setzt sie ein",
    async run(ctx) {
      const result = await update(ctx, { apply: true });
      const sentence = result.aktualisiert
        ? `Der Harness ist jetzt auf Version ${result.fassung}${result.vorher && result.vorher !== result.fassung ? ` (vorher ${result.vorher})` : ""}. Neue Sitzungen laden sie.`
        : `Du hast die neueste Version (${result.vorher}).`;
      return done(sentence, result);
    },
  },
};
