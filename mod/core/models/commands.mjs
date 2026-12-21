// Bereich „modell“: welche Modelle zur Wahl stehen.
import { done } from "../lib/result.mjs";
import { models } from "./catalog.mjs";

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
};
