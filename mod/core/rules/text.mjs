// Die Regeltexte liegen neben diesem Modul: block.md (bei jeder Nachricht und für jeden Agenten), checkers.md (Tester und Prüfer auf den Wegen von super-board) und readers.md (Agenten, die nur lesen).
// Je Regel eine Zeile mit „- “. Der Text einer Rolle hat genau eine Quelle: für die Agententypen ihre Datei in mod/agents, für die Sitzung des Menschen sitzung.md.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOARD_WAYS, ROLE_NAMES } from "../lib/defaults.mjs";
import { readText } from "../lib/files.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { effective } from "../lib/settings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ruleCount = (text) => text.split(/\r?\n/u).filter((line) => line.startsWith("- ")).length;

/** Der Text einer Regeldatei; "" wenn sie fehlt oder keine Regel mehr enthält (so schaltet eine geleerte Datei sie ab). */
export function rules(name) {
  const text = (readText(path.join(here, name)) ?? "").trim();
  return ruleCount(text) ? text : "";
}

/** Was eine Rolle zu tun hat, ohne den Kopf der Agentendatei. */
export function roleText(rolle) {
  const text = readText(rolle === "sitzung" ? path.join(here, "sitzung.md") : path.join(pluginRoot, "agents", `${rolle}.md`));
  return (text ?? "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, "").trim() || `Deine Rolle ist ${ROLE_NAMES[rolle]}.`;
}

/** Der eingestellte Arbeitsweg der Sitzung mit seiner Herkunft ({ wert, ebene, id }). */
export const way = (ctx) => effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, "arbeitsweg");

/** Die Regeln für Tester und Prüfer, wenn super-board die Karten abarbeitet, sonst "". Sie gelten auch, wenn die Sitzung im Ordner des Harness läuft. */
export const checkerRules = (weg) => (BOARD_WAYS.includes(weg) ? rules("checkers.md") : "");
