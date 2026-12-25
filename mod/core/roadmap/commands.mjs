// Bereich „roadmap“: die Seite bauen, ihre Ansicht für den Browser der App schreiben und sagen, wo sie ist. Veröffentlicht wird sie nur auf Wunsch, von einer Sitzung unter derselben Adresse wie bisher.
import { someOf } from "../lib/names.mjs";
import { done } from "../lib/result.mjs";
import { bauen, stand, zeigen } from "./index.mjs";

const wohin = (adresse) => `Veröffentlicht ist damit nichts${adresse ? `; die geteilte Seite (${adresse}) bleibt, wie sie ist, bis der Mensch sie erneuern lässt` : ""}.`;

export const commands = {
  bauen: {
    hilfe: "baut die Seite aus GitHub und den noch nicht importierten Projektdateien",
    async run(ctx) {
      const result = await bauen(ctx);
      const text = result.bericht.map((zeile) => `${zeile.projekt}: ${zeile.stand}${zeile.karten === undefined ? "" : `, ${zeile.karten} Karten`} (${zeile.quelle})${zeile.grund ? `, ${zeile.grund}` : ""}`).join("\n");
      const fehlt = result.bericht.filter((zeile) => zeile.stand === "nicht erreichbar").map((zeile) => zeile.projekt);
      const luecke = fehlt.length ? ` Die Karten von ${someOf(fehlt)} ließen sich nicht von GitHub lesen; auf der Seite fehlen sie, oder es stehen dort nur die aus der Projektdatei.` : "";
      return { ...done(`Die Seite ist gebaut: ${result.projekte} Projekte, ${result.karten} Karten, in ${result.datei}.${luecke} ${wohin(result.adresse)}`, result), text };
    },
  },
  zeigen: {
    hilfe: "[--projekt <Name>] [--karte <Nummer>]  schreibt die Ansicht für das Browser-Fenster der App und nennt ihre Adresse; sie braucht keine Anmeldung",
    async run(ctx, args) {
      const { satz, ...daten } = await zeigen(ctx, { projekt: args.projekt ?? null, karte: args.karte ?? null });
      return { ...done(satz, daten), text: daten.adresse };
    },
  },
  stand: {
    async run(ctx) {
      const result = stand(ctx);
      return done(result.datei ? `Die Seite wurde zuletzt am ${new Date(result.gebaut).toLocaleString("de-DE")} gebaut.` : "Die Roadmap-Seite ist noch nicht gebaut.", result);
    },
  },
};
