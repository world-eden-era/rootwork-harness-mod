// Die Regeltexte liegen neben diesem Modul: block.md (bei jeder Nachricht und für jeden Agenten) und checkers.md (Tester und Prüfer im Software-Weg). Je Regel eine Zeile mit „- “.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readText } from "../lib/files.mjs";
import { effective } from "../lib/settings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ruleCount = (text) => text.split(/\r?\n/u).filter((line) => line.startsWith("- ")).length;

/** Der Text einer Regeldatei; "" wenn sie fehlt oder keine Regel mehr enthält (so schaltet eine geleerte Datei sie ab). */
export function rules(name) {
  const text = (readText(path.join(here, name)) ?? "").trim();
  return ruleCount(text) ? text : "";
}

/** Der geltende Arbeitsweg der Sitzung mit seiner Herkunft ({ wert, ebene, id }). */
export const way = (ctx) => effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, "arbeitsweg");

/** Die Regeln für Tester und Prüfer, wenn in diesem Projekt der Software-Weg gilt, sonst "". */
export const checkerRules = (ctx) => (ctx.project && way(ctx).wert === "software" ? rules("checkers.md") : "");
