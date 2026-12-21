// Bereich „roadmap“: die Seite bauen und sagen, wo sie ist. Veröffentlicht wird sie von einer Sitzung unter derselben Adresse wie bisher.
import { done } from "../lib/result.mjs";
import { bauen, stand } from "./index.mjs";

const wohin = (adresse) => adresse ? `Veröffentliche die Datei unter ${adresse}.` : "Nach dem ersten Veröffentlichen gehört die Adresse der Seite in die Einstellung roadmap.adresse.";

export const commands = {
  bauen: {
    hilfe: "baut die Seite aus GitHub und den noch nicht importierten Projektdateien",
    async run(ctx) {
      const result = await bauen(ctx);
      const text = result.bericht.map((zeile) => `${zeile.projekt}: ${zeile.stand}${zeile.karten === undefined ? "" : `, ${zeile.karten} Karten`} (${zeile.quelle})${zeile.grund ? `, ${zeile.grund}` : ""}`).join("\n");
      return { ...done(`Die Seite ist gebaut: ${result.projekte} Projekte, ${result.karten} Karten, in ${result.datei}. ${wohin(result.adresse)}`, result), text };
    },
  },
  stand: {
    async run(ctx) {
      const result = stand(ctx);
      return done(result.datei ? `Die Seite wurde zuletzt am ${new Date(result.gebaut).toLocaleString("de-DE")} gebaut.` : "Die Roadmap-Seite ist noch nicht gebaut.", result);
    },
  },
};
