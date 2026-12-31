// Die Regeltexte liegen neben diesem Modul: block.md (die Arbeit: bei jeder Nachricht und für jeden Agenten), antwortform.md (das Reden: ganz am Anfang jeder Sitzung, in Stichpunkten bei jeder Nachricht), checkers.md (Tester und Prüfer auf den Wegen von super-board) und readers.md (Agenten, die nur lesen).
// Je Regel eine Zeile mit „- “. Der Text einer Rolle hat genau eine Quelle: für die Agententypen ihre Datei in mod/agents, für die Sitzung des Menschen sitzung.md.
// Wann gefragt wird, sagen die Schalter: workRules setzt sie bei jeder Nachricht in block.md ein (dazu den Satz zum Model Router), filled an die Stelle von SWITCH_SENTENCE in den übrigen Texten, die der Harness ausgibt.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOARD_WAYS, ROLE_NAMES } from "../lib/defaults.mjs";
import { readText } from "../lib/files.mjs";
import { pluginRoot } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { router } from "../models/router.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ruleCount = (text) => text.split(/\r?\n/u).filter((line) => line.startsWith("- ")).length;

/** Der Text einer Regeldatei; "" wenn sie fehlt oder keine Regel mehr enthält (so schaltet eine geleerte Datei sie ab). */
export function rules(name) {
  const text = (readText(path.join(here, name)) ?? "").trim();
  return ruleCount(text) ? text : "";
}

/** Die ganze Antwortform mit ihren Beispielen, oder "", wo der Schalter „Antwortform“ aus ist. `ziel` ersetzt, was aus der Sitzung kommt. */
export const answerForm = (ctx, ziel = {}) => (effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project, ...ziel }, "antwortform").wert === true ? rules("antwortform.md") : "");

/** Ihre Stichpunkte: das fett gesetzte Stichwort jeder Regel. So steht jede Regel nur in der einen Datei. */
export function answerPoints(ctx) {
  const points = [...answerForm(ctx).matchAll(/^- \*\*(.+?)\*\*/gmu)].map(([, words]) => `- ${words}`);
  return points.length ? ["# Antwortform in Stichpunkten", ...points].join("\n") : "";
}

/** Der eine Satz zu den vier Schaltern in den Dateien, die Claude Code selbst liest (Agenten und Skills), und in den Texten, die der Harness ausgibt. */
export const SWITCH_SENTENCE = "Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja.";

/** Wie SWITCH_SENTENCE, für das, was der Orchestrator selbst darf. */
export const AUTO_SENTENCE = "Ob der Orchestrator nach Ready zieht, Fragen aus Blocked beantwortet und fertige Sitzungen ohne Rückfrage archiviert, sagen `ready`, `fragenSelbst` und `archivierenSelbst` (`harness einstellung zeigen`); ohne eigene Wahl folgen sie dem Auto-Modus.";
const READY_WORDS = { weg: "auf dem erweiterten und dem Software-Weg tut das nur der Mensch, auf dem einfachen genügt sein Auftrag im Chat", herkunft: "der Orchestrator zieht, was der Mensch selbst beauftragt hat", jeder: "der Orchestrator zieht selbst", person: "das tut nur der Mensch" };
const autoWords = (ctx) => {
  const now = (feld) => effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, feld).wert;
  const questions = now("fragenSelbst") === true ? "der Orchestrator beantwortet sie selbst und schreibt jede Antwort an die Karte" : "sie gehen an den Menschen";
  return `Nach Ready ziehen: ${READY_WORDS[now("ready")]}. Fragen aus Blocked: ${questions}. Fertige Sitzungen archivieren: ${now("archivierenSelbst") === true ? "ohne Rückfrage" : "erst fragen"}.`;
};

// Je Schalter: wie die Sache heißt, solange gefragt wird, und wie, wenn er an ist.
const SWITCHES = [["geldZugaenge", "Geld", "Kaufen"], ["nachMain", "Hochladen auf main", "Hochladen auf main"], ["liveStellen", "Veröffentlichen", "Live stellen und Veröffentlichen"], ["datenbankNetz", "Datenbank im Netz", "Datenbank im Netz"]];
const switched = (ctx) => SWITCHES.map(([feld, asked, free]) => ({ an: effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, feld).wert === true, asked, free }));
/** Ohne einen Lauf von super-board stuft niemand ein: Ist der Model Router an, tut es die Sitzung, die den Bauer startet. */
export const ROUTER_SENTENCE = "Der Model Router ist an: Startest du einen Bauer, schreib „Agententyp: Bauer (leicht)“ oder „(schwer)“ in den Auftrag, bei mittlerer Schwere ohne Zusatz, und die Stufe mit Grund als Notiz an die Karte.";
const routerWords = (ctx) => {
  const { an, weg } = router(ctx);
  // Auf den Wegen mit Board stuft nur ein Lauf von super-board selbst ein. Laufen die Rollen als sichtbare Sitzungen (Schalter „subagenten“ aus, mit Bedienung), tut es auch dort der Orchestrator.
  const run = BOARD_WAYS.includes(weg) && (ctx.env?.CLAUDE_CODE_SESSION_ATTENDED === "0" || effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, "subagenten").wert === true);
  return an && !run ? ` ${ROUTER_SENTENCE}` : "";
};
const freeWords = (names) => (names.length ? `Eingestellt, also immer ohne Rückfrage: ${names.join(", ")}.` : "");

/** Die Regeln für die Arbeit, wie sie hier gerade gelten. Löschen auf GitHub folgt seiner eigenen Einstellung; nur „aus“ nimmt die Rückfrage weg. */
export function workRules(ctx) {
  const [money, ...rest] = switched(ctx);
  const deletes = value(ctx.settings, "sperren.loeschschutz") === "aus";
  const asked = [money.an ? null : money.asked, "Zugängen", ...rest.filter(({ an }) => !an).map((row) => row.asked), deletes ? null : "Löschen auf GitHub"];
  const free = [...[money, ...rest].filter(({ an }) => an).map((row) => row.free), ...(deletes ? ["Löschen auf GitHub"] : [])];
  return rules("block.md").replace("{fragen}", asked.filter(Boolean).join(", ")).replace("{frei}", free.length ? ` ${freeWords(free)}` : "").replace("{router}", () => routerWords(ctx));
}

/** Ein fester Text, in dem statt der beiden Sätze zu den Einstellungen steht, was hier gerade gilt. */
export function filled(text, ctx) {
  return text.replaceAll(AUTO_SENTENCE, () => autoWords(ctx)).replaceAll(SWITCH_SENTENCE, () => {
    const rows = switched(ctx);
    const asked = rows.filter(({ an }) => !an).map((row) => row.asked);
    return [asked.length ? `Vorher fragen: ${asked.join(", ")}.` : "", freeWords(rows.filter(({ an }) => an).map((row) => row.free))].filter(Boolean).join(" ");
  });
}

/** Was eine Rolle zu tun hat, ohne den Kopf der Agentendatei. */
export function roleText(rolle, ctx) {
  const text = readText(rolle === "sitzung" ? path.join(here, "sitzung.md") : path.join(pluginRoot, "agents", `${rolle}.md`));
  return filled((text ?? "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, "").trim(), ctx) || `Deine Rolle ist ${ROLE_NAMES[rolle]}.`;
}

/** Der eingestellte Arbeitsweg der Sitzung mit seiner Herkunft ({ wert, ebene, id }). */
export const way = (ctx) => effective(ctx.settings, { sitzung: ctx.session, projekt: ctx.project }, "arbeitsweg");

/** Die Regeln für Tester und Prüfer, wenn super-board die Karten abarbeitet, sonst "". Sie gelten auch, wenn die Sitzung im Ordner des Harness läuft. */
export const checkerRules = (weg) => (BOARD_WAYS.includes(weg) ? rules("checkers.md") : "");
