// Bereich „repo“: der Stand des eigenen Repos, die Hinweise der Kachel, „so lassen“ und der Auftrag zum Knopf „Jetzt sichern“.
import { done } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { foreignMaterial, readLeft, rememberState } from "./foreign.mjs";
import { countFiles, naming, repoState } from "./state.mjs";

// Frage 30: Ein Befehl, der alles sichert, nähme fremde Arbeit mit. Welche Dateien zu ihr gehören, weiß nur die Sitzung selbst.
export const SAVE_TASK = "Sichere jetzt deine Arbeit mit einem Git-Commit: nur die Dateien, die zu dieser Sitzung gehören. Sag mir danach, was ungesichert liegen bleibt. Lade nichts hoch. Wie es geht, steht im Skill „sichern“.";

async function notices(ctx) {
  const list = [];
  const state = await repoState(ctx.cwd, ctx.settings);
  if (state?.ungesichert) {
    const grund = `${countFiles(state.ungesichert)} nicht gesichert`;
    list.push({ art: "ungesichert", grund, satz: `${grund}: ${naming(state.namen, state.weitere)}.`, namen: state.namen, weitere: state.weitere });
  }
  const found = foreignMaterial(ctx, readLeft(ctx.harness).gelassen);
  if (found.length) {
    const shown = value(ctx.settings, "hinweise.namen");
    const namen = found.slice(0, shown).map((entry) => entry.satz);
    const weitere = found.length - namen.length;
    const grund = `${found.length === 1 ? "1 Fund" : `${found.length} Funde`} im Benutzerordner`;
    list.push({ art: "fremdmaterial", grund, satz: `Im Benutzerordner liegt Fremdmaterial, das nicht zum Harness gehört: ${naming(namen, weitere)}.`, namen, weitere, funde: found });
  }
  return list;
}

export const commands = {
  stand: {
    hilfe: "Zweig und nicht gesicherte Dateien des Repos dieses Ordners",
    async run(ctx) {
      const state = await repoState(ctx.cwd, ctx.settings);
      if (!state) return done("Dieser Ordner ist kein Git-Repo.", null);
      return done(`${state.name}, Zweig ${state.zweig}: ${state.ungesichert ? `${countFiles(state.ungesichert)} nicht gesichert` : "alles gesichert"}.`, state);
    },
  },
  hinweise: {
    hilfe: "ungesicherte Arbeit und Fremdmaterial im Benutzerordner",
    async run(ctx) {
      const list = await notices(ctx);
      return { ...done(list.length ? `${list.length === 1 ? "1 Hinweis" : `${list.length} Hinweise`}.` : "Keine Hinweise.", { hinweise: list }), text: list.flatMap((entry) => (entry.art === "fremdmaterial" ? [entry.satz, `  → Den Ordner öffnen: ${terminalCommand(["fenster", "ordner"])}`, `  → So lassen, bis etwas dazukommt: ${terminalCommand(["repo", "so-lassen"])}`] : [entry.satz])).join("\n") };
    },
  },
  "so-lassen": {
    hilfe: "merkt sich fremde Skills, Regeln und Gedächtnis-Einträge, wie sie jetzt sind; gemeldet wird erst wieder, was dazukommt. Gelöscht wird nichts",
    run(ctx) {
      const number = rememberState(ctx, { gelassen: true });
      return done(number ? `${number === 1 ? "Ein Fund bleibt" : `${number} Funde bleiben`}, wie ${number === 1 ? "er ist" : "sie sind"}. Der Harness meldet sich erst wieder, wenn etwas dazukommt.` : "Es gibt gerade nichts, was gemeldet würde.", { gelassen: number });
    },
  },
  sichern: {
    hilfe: "der Auftrag, den das Fenster der Sitzung gibt; der Befehl selbst ändert nichts",
    async run() {
      return { ...done("Das ist der Auftrag zum Sichern.", { auftrag: SAVE_TASK }), text: SAVE_TASK };
    },
  },
};
