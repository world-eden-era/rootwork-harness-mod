// Bereich „rechner“: wie viel Arbeitsspeicher frei ist, ob der Harness fertig eingerichtet ist und was ihm dazu fehlt.
import { done } from "../lib/result.mjs";
import { checkAfter, selfCheck } from "./check.mjs";
import { connect } from "./connect.mjs";
import { freeGb, hasRoomFor, totalGb } from "./memory.mjs";
import { isError, pointLines } from "./words.mjs";

const de = (number) => number.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const several = (number, one, many) => `${number} ${number === 1 ? one : many}`;

/** Der Satz zu den Punkten der Selbstprüfung. „Alles in Ordnung.“ steht nur da, wenn kein Fehler offen ist. */
export function verdict(points) {
  const errors = points.filter(isError).length;
  const hints = points.length - errors;
  const beside = hints ? ` Dazu ${hints === 1 ? "kommt ein Hinweis" : `kommen ${hints} Hinweise`}.` : "";
  return errors ? `Die Selbstprüfung hat ${several(errors, "Fehler", "Fehler")} gefunden.${beside}` : `Alles in Ordnung.${beside}`;
}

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
  pruefen: {
    hilfe: "ob der Harness fertig eingerichtet ist: je Punkt ein Satz und der Befehl, der ihn behebt",
    async run(ctx) {
      const points = await selfCheck(ctx);
      return { ...done(verdict(points), { punkte: points }), text: pointLines(points).join("\n"), ausgang: points.some(isError) ? 1 : 0 };
    },
  },
  anschliessen: {
    hilfe: "[--konto <Name>] [--git-konto <Name>] [--git-name <Name>] [--git-email <Adresse>] [--rootwork <Adresse>] [--roadmap <Adresse>] [--agentenkonto <GitHub-Name>] [--aus <alter Harness>]  (schließt vorhandene Anmeldungen an und trägt ein, was fehlt)",
    async run(ctx, args) {
      const result = await connect(ctx, givenFrom(args));
      ctx.reload();
      const points = await checkAfter(ctx, result.punkte);
      const first = result.geaendert ? `${result.schritte.join(". ")}.` : "Es gab nichts Neues anzuschließen.";
      return { ...done(`${first} ${verdict(points)}`, { schritte: result.schritte, hinweise: result.hinweise, fehlt: points, geaendert: result.geaendert }), text: [...result.hinweise, ...pointLines(points)].join("\n") };
    },
  },
};

/** Die Angaben aus den Schaltern; Einrichten und „anschliessen“ nehmen dieselben. */
export const givenFrom = (args) => ({
  konto: args.konto, gitKonto: args["git-konto"], gitName: args["git-name"], gitEmail: args["git-email"], rootwork: args.rootwork, roadmap: args.roadmap, agentenkonto: args.agentenkonto, aus: args.aus,
});
