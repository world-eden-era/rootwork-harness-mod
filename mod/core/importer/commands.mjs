// Bereich „import“: ein Projekt mit Roadmap, Arbeitspaketen und Aufgaben nach GitHub übernehmen. Angelegt wird nur nach dem Klick eines Menschen.
import { done, HarnessError } from "../lib/result.mjs";
import { alsQuelle, ausfuehren, einsortieren, planen, quellen, stand, ziel } from "./index.mjs";

const text = (args, name) => typeof args[name] === "string" ? args[name] : null;
const zielAus = (ctx, args) => ziel(ctx, { projekt: text(args, "projekt"), pfad: text(args, "pfad") });
const zahlen = (karten, status) => karten.filter((k) => k.status === status).length;
const gruende = (rows) => rows.map((row) => `- ${row.titel}: ${row.grund}`).join("\n");

export const commands = {
  quellen: {
    hilfe: "welche Projekte sich importieren lassen, mit Vorschau aus den Dateien",
    async run(ctx) {
      const result = await quellen(ctx);
      return { ...done(`${result.length} Projekte stehen zum Importieren bereit.`, { quellen: result }), text: result.map((q) => `${q.id}: ${q.karten.length} Karten, ${q.phasen.length} Projektphasen`).join("\n") };
    },
  },
  vorschau: {
    hilfe: "--projekt <Name> | --pfad <Ordner oder Datei>  (legt nichts an)",
    async run(ctx, args) {
      const plan = await planen(ctx, zielAus(ctx, args));
      const quelle = alsQuelle(plan);
      const fehlt = plan.repo ? "" : " Das Projekt hat noch kein Repo auf GitHub; ohne Repo lässt sich nichts anlegen.";
      const satz = `${plan.id}: ${quelle.karten.length} Karten, davon ${zahlen(quelle.karten, "neu")} neu und ${zahlen(quelle.karten, "schonDa")} schon da, in ${quelle.phasen.length} Projektphasen.${fehlt}`;
      const lines = quelle.karten.map((k) => `${k.status === "neu" ? "+" : "="} ${k.titel} (${k.phase ?? "ohne Projektphase"}, ${k.planpunkte} Planpunkte)`);
      return { ...done(satz, { ...quelle, ausgelassen: plan.ausgelassen, gelesen: plan.quellen, repo: plan.repo }), text: [...lines, ...(plan.ausgelassen.length ? ["Nicht übernommen:", gruende(plan.ausgelassen)] : [])].join("\n") };
    },
  },
  ausfuehren: {
    hilfe: "--projekt <Name> | --pfad <Ordner oder Datei>  (legt Karten, Projektphasen und Abnahmen an)",
    person: true,
    async run(ctx, args) {
      const result = await ausfuehren(ctx, zielAus(ctx, args));
      const { karten, phasen, abnahmen } = result.angelegt;
      const rest = result.unterbrochen ? ` Der Import ist unterbrochen: ${result.unterbrochen} Ein neuer Lauf macht dort weiter.` : result.fehler.length ? ` ${result.fehler.length} Einträge ließen sich nicht anlegen.` : "";
      const sortieren = result.ohnePhase.length ? ` ${result.ohnePhase.length} Karten haben noch keine Projektphase; Claude sortiert sie jetzt nach ihrem Inhalt ein.` : "";
      const satz = `${karten} Karten, ${phasen} Projektphasen und ${abnahmen} Abnahmen angelegt, ${result.schonDa} waren schon da.${rest}${sortieren}`;
      const lines = [...(result.fehler.length ? ["Fehler:", gruende(result.fehler)] : []), ...(result.ausgelassen.length ? ["Nicht übernommen:", gruende(result.ausgelassen)] : [])];
      return { ...done(satz, result), ...(lines.length ? { text: lines.join("\n") } : {}) };
    },
  },
  stand: {
    hilfe: "--projekt <Name>  (was angelegt ist und was noch ohne Projektphase ist)",
    async run(ctx, args) {
      const { id } = zielAus(ctx, args);
      const result = await stand(ctx, id);
      const satz = `${id}: ${result.importiert ? `importiert am ${result.importiert}` : "noch nicht importiert"}, ${result.ohnePhase.length} offene Karten ohne Projektphase.`;
      return { ...done(satz, result), text: [`Projektphasen: ${result.phasen.join(", ") || "keine"}`, ...result.ohnePhase.map((k) => `${k.nummer}: ${k.titel}`)].join("\n") };
    },
  },
  einsortieren: {
    hilfe: "--projekt <Name> --karte <Nummer,…> --phase <Name>",
    async run(ctx, args) {
      const { id } = zielAus(ctx, args);
      const nummern = String(text(args, "karte") ?? "").split(",").map((n) => Number(n.trim())).filter((n) => Number.isInteger(n) && n > 0);
      if (!nummern.length || !text(args, "phase")) throw new HarnessError("Es fehlen die Karte (--karte <Nummer>) und die Projektphase (--phase <Name>).", "ANGABE_FEHLT");
      const result = await einsortieren(ctx, id, nummern, text(args, "phase"));
      return done(`${result.karten.length} Karten hängen jetzt unter „${result.phase}“.`, result);
    },
  },
};
