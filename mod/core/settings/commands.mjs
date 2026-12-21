// Bereich „einstellung“: zeigen, setzen, erklären. Dieselben Befehle benutzen das Fenster, eine Sitzung und ein Mensch im Terminal.
import { AGENT_NAMES, HARNESS_FIELDS, LEVEL_FIELDS } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { effective, fieldOf, setField, value } from "../lib/settings.mjs";

const LEVEL_NAMES = { harness: "für den ganzen Harness", projekt: "für das Projekt", sitzung: "für die Sitzung" };

/** Ebene und Kennung aus den Schaltern: --ebene, sonst die genaueste genannte. */
export function targetOf(ctx, args) {
  const ebene = typeof args.ebene === "string" ? args.ebene : typeof args.sitzung === "string" ? "sitzung" : typeof args.projekt === "string" ? "projekt" : "harness";
  if (!LEVEL_NAMES[ebene]) throw new HarnessError(`Die Ebene „${ebene}“ gibt es nicht. Es gibt: harness, projekt, sitzung.`, "EBENE_UNBEKANNT");
  const id = ebene === "sitzung" ? ctx.session : ebene === "projekt" ? ctx.project : null;
  return { ebene, id };
}
const inWords = (wert) => (wert === null || wert === undefined ? "leer" : Array.isArray(wert) ? wert.map((entry) => (typeof entry === "string" ? entry : entry.name ?? JSON.stringify(entry))).join(", ") || "leer" : typeof wert === "boolean" ? (wert ? "an" : "aus") : typeof wert === "object" ? JSON.stringify(wert) : String(wert));

export const commands = {
  zeigen: {
    hilfe: "[--feld <Name>] [--projekt <Name>|--sitzung <Kennung>]",
    run(ctx, args) {
      const target = { sitzung: typeof args.sitzung === "string" ? args.sitzung : null, projekt: typeof args.projekt === "string" ? args.projekt : null };
      const names = Object.keys(LEVEL_FIELDS).flatMap((name) => (name.includes("<typ>") ? Object.keys(AGENT_NAMES).map((type) => name.replace("<typ>", type)) : [name]));
      const rows = [
        ...names.map((name) => ({ feld: name, ...effective(ctx.settings, target, name) })),
        ...Object.keys(HARNESS_FIELDS).map((name) => ({ feld: name, wert: value(ctx.settings, name), ebene: "harness", id: null })),
      ].filter((row) => !args.feld || row.feld === args.feld);
      if (!rows.length) throw new HarnessError(`Eine Einstellung „${args.feld}“ gibt es nicht. „harness einstellung erklaeren“ nennt alle.`, "FELD_UNBEKANNT");
      return { ...done(rows.length === 1 ? `${rows[0].feld}: ${inWords(rows[0].wert)}` : `${rows.length} Einstellungen gelten.`, { einstellungen: rows }), text: rows.length === 1 ? undefined : rows.map((row) => `${row.feld}: ${inWords(row.wert)}`).join("\n") };
    },
  },
  setzen: {
    hilfe: "--feld <Name> --wert <Wert> | --von-oben  [--ebene harness|projekt|sitzung] [--projekt <Name>] [--sitzung <Kennung>]",
    async run(ctx, args) {
      const { ebene, id } = targetOf(ctx, args);
      const feld = args.feld;
      if (typeof feld !== "string") throw new HarnessError("Es fehlt, welche Einstellung geändert werden soll (--feld).", "FELD_FEHLT");
      const field = fieldOf(feld, ebene);
      if (field?.person && !ctx.person) {
        const change = args["von-oben"] ? ["--von-oben"] : ["--wert", String(args.wert ?? "<Wert>")];
        throw new HarnessError(`„${feld}“ stellt nur ein Mensch um: im Fenster des Harness oder in seinem eigenen Terminal mit ${terminalCommand(["einstellung", "setzen", "--feld", feld, ...change, "--ebene", ebene, ...(id ? [`--${ebene}`, id] : [])])}`, "NUR_PERSON");
      };
      const reset = Boolean(args["von-oben"]);
      if (!reset && args.wert === undefined) throw new HarnessError("Es fehlt der neue Wert (--wert) oder --von-oben.", "WERT_FEHLT");
      const settings = await setField(ctx.harness, { ebene, id, feld, wert: reset ? null : args.wert });
      const now = HARNESS_FIELDS[feld] ? { wert: value(settings, feld) } : effective(settings, ebene === "harness" ? {} : { [ebene]: id }, feld);
      return done(`Gespeichert ${LEVEL_NAMES[ebene]}${id && ebene === "projekt" ? ` ${id}` : ""}: ${feld} ist jetzt ${inWords(now.wert)}${reset && ebene !== "harness" ? " (von oben)" : ""}.`, { feld, ebene, id, ...now });
    },
  },
  erklaeren: {
    hilfe: "nennt jede Einstellung mit Erklärung und erlaubten Werten",
    run() {
      const rows = Object.entries({ ...LEVEL_FIELDS, ...HARNESS_FIELDS }).map(([feld, field]) => ({ feld, text: field.text, werte: field.werte ?? null, nurMensch: Boolean(field.person), jeEbene: Boolean(LEVEL_FIELDS[feld]) }));
      return { ...done(`Es gibt ${rows.length} Einstellungen.`, { einstellungen: rows }), text: rows.map((row) => `${row.feld}: ${row.text}${row.werte ? ` Möglich: ${row.werte.join(", ")}.` : ""}${row.nurMensch ? " Stellt nur ein Mensch um." : ""}`).join("\n") };
    },
  },
};
