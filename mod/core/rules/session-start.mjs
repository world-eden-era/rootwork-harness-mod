// Beim Start einer Sitzung: der geltende Arbeitsweg, die Rollentabelle des Harness, ein Hinweis, wenn der Regelblock zu lang geworden ist, und im Lauf ohne
// Bedienung die Regeln für Tester und Prüfer. Die Tabelle wird gelesen wie in .claude/session-roles.js des alten Harness.
import path from "node:path";
import { readText } from "../lib/files.mjs";
import { value } from "../lib/settings.mjs";
import { checkerRules, ruleCount, rules, way } from "./text.mjs";

const WAYS = {
  direkt: ["der direkte Weg", "du erledigst die Arbeit an einer Karte, die es schon gibt: selbst planen, jeden Unterpunkt selbst ausarbeiten und auf dieser Karte abhaken, keine neue Karte"],
  einfach: ["der einfache Weg", "du klärst mit dem Menschen den Auftrag, hältst ihn auf einer Karte mit Checkliste fest, arbeitest sie ab, prüfst sie mit Belegen und schließt sie"],
  erweitert: ["der erweiterte Weg", "super-board arbeitet die Karten eines Boards ab, mit Planer, Bauer, Tester und Prüfer"],
  software: ["der Software-Weg", "super-board baut den Code, Karte für Karte mit Änderungsanfrage und Prüfgate"],
};
const ROLES = "docs/08-sessions-rollen.md";

function waySentence(ctx) {
  const { wert, ebene, id } = way(ctx);
  const [name, what] = WAYS[wert] ?? WAYS.erweitert;
  const where = ebene === "sitzung" ? "für diese Sitzung" : ebene === "projekt" ? `für das Projekt ${id}` : "für den ganzen Harness";
  return `Hier gilt ${name} (eingestellt ${where}): ${what}. Trägt eine Karte ein Etikett weg:…, gilt für sie das Etikett; nennt der Mensch im Chat einen anderen Weg, gilt der.`;
}

/** Die Zeilen der Tabelle „| Sitzung | Rolle | seit |“ als Liste; null, wenn es keine Tabelle gibt. */
function roleTable(ctx) {
  let text;
  try { text = readText(path.join(ctx.harness, ...ROLES.split("/"))); }
  catch (error) { return `Die Rollentabelle ${ROLES} gibt es, sie lässt sich aber nicht lesen (${error.code ?? error.message}).`; }
  if (text === null) return null;
  const width = value(ctx.settings, "regeln.rolleZeichen") ?? 110;
  const clean = (cell) => cell.replace(/\*\*|`/gu, "").trim();
  const bare = (cell) => cell.toLocaleLowerCase("de-DE").replace(/[()\s_-]+/gu, "");
  const rows = [];
  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith("|") || line.includes("---")) continue;
    const cells = line.trim().replace(/^\||\|$/gu, "").split("|").map((cell) => cell.trim());
    if (cells.length < 3) continue;
    const title = clean(cells[0]).replace(/\s*\(diese[^)]*\)/u, "");
    let role = clean(cells[1]);
    if (bare(title) === "sessiontitel" && /^(rolle|ebene|zweck)$/u.test(bare(role))) continue; // die Kopfzeile
    if (role.length > width) role = `${role.slice(0, width).replace(/\s\S*$/u, "")} …`;
    const since = clean(cells[2]).replace(/^seit\s+/iu, "");
    if (title && role) rows.push(`- ${title}: ${role}${since ? ` (seit ${since})` : ""}`);
  }
  if (!rows.length) return null;
  return [`Rollen der Sitzungen dieses Harness (aus ${ROLES}); was eine andere Sitzung wissen muss, steht als Kommentar an ihrer Karte:`, ...rows].join("\n");
}

function tooLong(input, ctx) {
  const max = value(ctx.settings, "regeln.hoechstens");
  const count = ruleCount(rules("block.md"));
  if (count <= max || (input.source ?? "startup") !== "startup") return null;
  return `Der Regelblock hat ${count} Regeln, eingestellt sind höchstens ${max} (Einstellung regeln.hoechstens). Er wird weiter ganz mitgegeben; sag das dem Menschen einmal.`;
}

export function handle(input, ctx) {
  // super-board startet ohne Workflow je Karte ein eigenes `claude -p`; das hat keine Agenten-Starts, darum bekommt die Sitzung selbst die Prüfregeln.
  const unattended = ctx.env.CLAUDE_CODE_SESSION_ATTENDED === "0" ? checkerRules(ctx) : "";
  return { context: [waySentence(ctx), roleTable(ctx), tooLong(input, ctx), unattended].filter(Boolean).join("\n\n") };
}
