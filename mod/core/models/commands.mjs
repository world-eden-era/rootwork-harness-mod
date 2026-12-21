// Bereich „modell“: welche Modelle zur Wahl stehen und das Ergebnis eines Laufs mit lokalem Modell.
import { done, HarnessError } from "../lib/result.mjs";
import { models } from "./catalog.mjs";
import { waitForRun } from "./local.mjs";

export const commands = {
  liste: {
    hilfe: "die Claude-Modelle und die installierten Ollama-Modelle",
    async run(ctx) {
      const data = await models(ctx.settings, ctx.env);
      const local = data.modelle.filter((entry) => entry.wert.startsWith("ollama:")).length;
      const localText = local === 0 ? "kein lokales Modell" : local === 1 ? "1 lokales Modell" : `${local} lokale Modelle`;
      return { ...done(`Zur Wahl stehen drei Claude-Modelle und ${localText}.`, data), text: data.modelle.map((entry) => `${entry.wert}: ${entry.name}`).join("\n") };
    },
  },
  warten: {
    hilfe: "--lauf <Kennung>   wartet auf einen Lauf mit lokalem Modell und gibt sein Ergebnis aus",
    async run(ctx, args) {
      if (typeof args.lauf !== "string") throw new HarnessError("Nenne den Lauf: --lauf <Kennung>.", "AUFRUF");
      const found = await waitForRun(ctx.harness, args.lauf);
      const denied = found.abgelehnt.length ? ` Nicht erlaubt war ihm: ${found.abgelehnt.join(", ")}; ein Lauf im Hintergrund kann nicht nachfragen.` : "";
      if (found.status !== "fertig") throw new HarnessError(`${found.grund}${denied}`, "LAUF_GESCHEITERT");
      return { ...done(`Der Lauf mit ${found.modell} ist fertig.${denied}`, found), text: found.ergebnis };
    },
  },
};
