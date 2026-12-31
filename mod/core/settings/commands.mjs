// Bereich „einstellung“: zeigen, setzen, erklären. Dieselben Befehle benutzen das Fenster, eine Sitzung und ein Mensch im Terminal.
import { AGENT_NAMES, BOARD_WAYS, HARNESS_FIELDS, LEVEL_FIELDS, SUPER_BOARD, WAY_NAMES } from "../lib/defaults.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { effective, fieldOf, placeWords, setField, value } from "../lib/settings.mjs";
import { demandProject, demandSession, projectOfSession } from "../sessions/kind.mjs";
import { ownCard, read } from "../sessions/store.mjs";

const LEVELS = ["profil", "projekt", "sitzung"];

/** Ebene und Kennung aus den Schaltern: --ebene, sonst die genaueste genannte. Was es nicht gibt, ist ein Fehler: Ein Wert dafür gälte nie. */
export function targetOf(ctx, args) {
  const ebene = typeof args.ebene === "string" ? args.ebene : typeof args.sitzung === "string" ? "sitzung" : typeof args.projekt === "string" ? "projekt" : "profil";
  if (!LEVELS.includes(ebene)) throw new HarnessError(`Die Ebene „${ebene}“ gibt es nicht. Es gibt: profil, projekt, sitzung.`, "EBENE_UNBEKANNT");
  if (ebene === "sitzung") return { ebene, id: ctx.session && demandSession(ctx, ctx.session) };
  if (ebene === "projekt") return { ebene, id: typeof args.projekt === "string" ? demandProject(ctx, args.projekt) : ctx.project };
  // Das genannte Profil, sonst das, das hier gilt; ohne eines gilt der Wert dort, wo kein Profil gilt.
  const named = typeof args.profil === "string" ? args.profil : effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, "profil").wert;
  const profile = ctx.settings.profile.find((entry) => entry.id === named);
  if (typeof args.profil === "string" && !profile) throw new HarnessError(`Ein Zugangs-Profil mit der Kennung „${args.profil}“ gibt es nicht.`, "PROFIL_UNBEKANNT");
  return { ebene, id: profile?.id ?? null, ...(profile ? { name: profile.name } : {}) };
}

/**
 * Was super-board von einer Änderung mitbekommen muss, als Satz. Ein Projekt, das auf einen seiner Wege gestellt wird, bekommt es gleich eingerichtet; das Fenster ruft das Einrichten selbst auf, weil
 * es länger dauert als seine Frist fürs Speichern. Gilt der Weg für ein Profil, steht da, in welchen Projekten es noch fehlt: Alle auf einmal einzurichten dauerte zu lange.
 */
async function prepare(ctx, settings, { feld, ebene, id }, weg) {
  // Was super-board liest, bevor der Harness den Start eines Laufs sieht, steht gleich nach der Wahl in der Kopie dieses Rechners; was nur für eine Sitzung gilt, kommt erst beim Start dazu.
  if (["board.agentenkonto", "board.gleichzeitig", "board.runden"].includes(feld) || (SUPER_BOARD[feld] && ebene !== "sitzung")) return (await import("../software/commands.mjs")).refreshAll({ ...ctx, settings });
  if (feld !== "arbeitsweg" || !BOARD_WAYS.includes(weg)) return "";
  if (ebene === "profil") {
    const lack = (await import("../software/config.mjs")).lacking(ctx.harness, settings);
    return lack ? ` Dieser Weg braucht super-board, und ${lack.satz} ${lack.projekte.length === 1 ? "Einrichten" : "Ein Projekt nach dem anderen einrichten"}: harness ${lack.befehl.join(" ")}` : "";
  }
  if (ebene !== "projekt" || ctx.env.ROOTWORK_HARNESS_FENSTER === "1") return "";
  return ` ${(await (await import("../software/commands.mjs")).ensure({ ...ctx, settings, project: id }, id)).satz}`;
}
export const inWords = (wert) => (wert === null || wert === undefined ? "leer" : Array.isArray(wert) ? wert.map((entry) => (typeof entry === "string" ? entry : entry.name ?? JSON.stringify(entry))).join(", ") || "leer" : typeof wert === "boolean" ? (wert ? "an" : "aus") : typeof wert === "object" ? JSON.stringify(wert) : String(wert));

/** Der Wert eines Feldes in Worten; beim Model Router heißt „leer“, dass der Arbeitsweg entscheidet, bei einem Wert für super-board, dass seine Board-Datei gilt. */
const wordsFor = (feld, wert) => {
  if (wert !== null) return inWords(wert);
  if (feld === "modelRouter") return "nicht gewählt, also an auf dem erweiterten und dem Software-Weg und sonst aus";
  return SUPER_BOARD[feld] ? `nicht gewählt, also wie in der Board-Datei, sonst ${SUPER_BOARD[feld].standard}` : inWords(wert);
};

/** Alle Einstellungen, die es je Ebene gibt, mit dem Wert, der für dieses Ziel gilt, und der Ebene, von der er kommt. */
export function levelRows(settings, target) {
  const names = Object.keys(LEVEL_FIELDS).flatMap((name) => (name.includes("<typ>") ? Object.keys(AGENT_NAMES).map((type) => name.replace("<typ>", type)) : [name]));
  return names.map((name) => ({ feld: name, ...effective(settings, target, name) }));
}

export const commands = {
  zeigen: {
    hilfe: "[--feld <Name>] [--projekt <Name>|--sitzung <Kennung>]",
    run(ctx, args) {
      // In einer Sitzung zählt immer, was für sie selbst gewählt ist, auch wenn sie nach einem anderen Projekt fragt: So rechnen auch die Karten und Sperren.
      const target = { sitzung: typeof args.sitzung === "string" ? demandSession(ctx, args.sitzung) : ctx.session, projekt: typeof args.projekt === "string" ? demandProject(ctx, args.projekt) : projectOfSession(ctx) };
      const rows = [
        ...levelRows(ctx.settings, target),
        ...Object.keys(HARNESS_FIELDS).map((name) => ({ feld: name, wert: value(ctx.settings, name), ebene: "harness", id: null })),
      ].filter((row) => !args.feld || row.feld === args.feld);
      if (!rows.length) throw new HarnessError(`Eine Einstellung „${args.feld}“ gibt es nicht. „harness einstellung erklaeren“ nennt alle.`, "FELD_UNBEKANNT");
      // Das Etikett an der Karte, an der die Sitzung arbeitet, geht der Einstellung vor, außer sie steht selbst auf „Direkt“.
      const card = typeof args.projekt === "string" || !target.sitzung ? null : ownCard(read(ctx.harness, target.sitzung));
      const label = (row) => (row.feld === "arbeitsweg" && card?.weg && card.weg !== row.wert && !(row.wert === "direkt" && row.ebene === "sitzung") ? `. An Karte ${card.nummer} gilt aber: ${WAY_NAMES[card.weg]} (Etikett)` : "");
      const line = (row) => `${row.feld}: ${wordsFor(row.feld, row.wert)}${row.ebene ? ` (eingestellt ${placeWords(row, ctx.session)})` : ""}${label(row)}`;
      return { ...done(rows.length === 1 ? line(rows[0]) : `${rows.length} Einstellungen gelten.`, { einstellungen: rows }), text: rows.length === 1 ? undefined : rows.map(line).join("\n") };
    },
  },
  setzen: {
    hilfe: "--feld <Name> --wert <Wert> | --von-oben [--ebene profil|projekt|sitzung] [--profil <Kennung>] [--projekt <Name>] [--sitzung <Kennung>]",
    async run(ctx, args) {
      const target = targetOf(ctx, args);
      const { ebene, id } = target;
      const feld = args.feld;
      if (typeof feld !== "string") throw new HarnessError("Es fehlt, welche Einstellung geändert werden soll (--feld).", "FELD_FEHLT");
      const field = fieldOf(feld, ebene);
      // Felder ohne Ebene gelten für alle Profile, und welches Profil ohne eigene Wahl gilt, steht an keinem Profil.
      const own = HARNESS_FIELDS[feld] ? { ebene: "harness", id: null } : ebene === "profil" && feld === "profil" ? { ebene, id: null } : target;
      if (field?.person && !ctx.person) {
        const change = args["von-oben"] ? ["--von-oben"] : ["--wert", String(args.wert ?? "<Wert>")];
        throw new HarnessError(`„${feld}“ stellt nur ein Mensch um: im Fenster des Harness oder in seinem eigenen Terminal mit ${terminalCommand(["einstellung", "setzen", "--feld", feld, ...change, "--ebene", ebene, ...(own.id ? [`--${ebene}`, own.id] : [])])}`, "NUR_PERSON");
      };
      // Ein Wert für ein ausgetragenes Projekt trüge es wieder ein, aber ohne seine Sperren in Git.
      if (ebene === "projekt" && id && !ctx.settings.projekte[id]) throw new HarnessError(`Das Projekt ${id} ist im Harness nicht eingetragen. Zuerst: harness projekt eintragen --projekt ${id}`, "NICHT_EINGETRAGEN");
      const reset = Boolean(args["von-oben"]);
      if (!reset && args.wert === undefined) throw new HarnessError("Es fehlt der neue Wert (--wert) oder --von-oben.", "WERT_FEHLT");
      const settings = await setField(ctx.harness, { ebene, id, feld, wert: reset ? null : args.wert });
      const now = HARNESS_FIELDS[feld] ? { ...own, wert: value(settings, feld) } : effective(settings, ebene === "sitzung" ? { sitzung: id, projekt: projectOfSession(ctx, id) } : ebene === "projekt" ? { projekt: id } : { profil: own.id }, feld);
      const mine = ctx.env.CLAUDE_CODE_SESSION_ID ?? null;
      const what = reset && ebene !== "profil" ? `kommt jetzt von oben. Es gilt ${wordsFor(feld, now.wert)}${now.ebene ? ` (eingestellt ${placeWords(now, mine)})` : ""}` : `ist jetzt ${wordsFor(feld, now.wert)}`;
      return done(`Gespeichert ${placeWords(own, mine)}: ${feld} ${what}.${await prepare(ctx, settings, { feld, ebene, id }, now.wert)}`, { feld, ...own, ...now });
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
