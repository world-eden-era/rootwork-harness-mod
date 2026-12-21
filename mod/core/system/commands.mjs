// Bereich „rechner“: wie viel Arbeitsspeicher frei ist.
import { done } from "../lib/result.mjs";
import { freeGb, hasRoomFor, totalGb } from "./memory.mjs";

const de = (number) => number.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export const commands = {
  speicher: {
    hilfe: "freier und gesamter Arbeitsspeicher",
    async run(ctx) {
      const floor = ctx.settings.untergrenzeGb;
      const data = { freeGb: freeGb(), totalGb: totalGb(), untergrenzeGb: floor };
      data.genug = hasRoomFor({ floorGb: floor, free: data.freeGb });
      const low = data.genug ? "" : `, weniger als deine Untergrenze von ${de(floor)} GB`;
      return done(`Vom Arbeitsspeicher sind ${de(data.freeGb)} GB von ${de(data.totalGb)} GB frei${low}.`, data);
    },
  },
};
