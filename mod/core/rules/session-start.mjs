// Beim Start einer Sitzung und wenn Claude ihren Verlauf zusammengefasst hat: der geltende Arbeitsweg, ihre Rolle, die Startfrage, solange sie offen ist, neue Notizen an ihrer Karte, das
// Konzept des Projekts, die Rollentabelle des Harness, ein Hinweis, wenn der Regelblock zu lang geworden ist, und im Lauf ohne Bedienung die Regeln für Tester und Prüfer. Die Tabelle wird
// gelesen wie in .claude/session-roles.js des alten Harness.
import path from "node:path";
import { readIssue } from "../cards/github.mjs";
import { markOf } from "../cards/text.mjs";
import { ROLE_NAMES } from "../lib/defaults.mjs";
import { readText } from "../lib/files.mjs";
import { value } from "../lib/settings.mjs";
import { when } from "../sessions/index.mjs";
import * as store from "../sessions/store.mjs";
import { leaderWords, teamWords } from "../sessions/team.mjs";
import { question } from "./question.mjs";
import { brief, conceptLine, introduction, soon, stateOf } from "./state.mjs";
import { checkerRules, ruleCount, rules } from "./text.mjs";

const ROLES = "docs/08-sessions-rollen.md";

/** Was andere seit dem letzten Mal an die Karte dieser Sitzung geschrieben haben: nur wie viel und von wem, nie der Inhalt. */
function notes(ctx, record, card, raw) {
  const since = Math.max(record.notizenBis?.[`${card.repo}#${card.nummer}`] ?? 0, card.seit ?? 0);
  const fresh = (raw?.kommentare ?? []).map((comment) => ({ time: Date.parse(comment.createdAt), mark: markOf(comment.body), author: comment.author?.login }))
    .filter(({ time, mark }) => time > since && mark?.art !== "status" && (mark?.sitzung ?? null) !== ctx.session);
  const last = fresh.at(-1);
  if (!last) return null;
  const who = ROLE_NAMES[last.mark?.typ] ?? last.author;
  return { bis: last.time, text: `An Karte ${card.nummer} ${fresh.length === 1 ? "steht eine neue Notiz" : `stehen ${fresh.length} neue Notizen`} von anderen, die letzte vom ${when(last.time)}${who ? ` (${who})` : ""}. Lies sie, bevor du weitermachst: „harness karte zeigen ${card.nummer}“.` };
}

/** Die Zeilen der Tabelle „| Sitzung | Rolle | seit |“ als Liste; null, wenn es keine Tabelle gibt. */
function roleTable(ctx) {
  let text;
  try { text = readText(path.join(ctx.harness, ...ROLES.split("/"))); }
  catch (error) { return `Die Rollentabelle ${ROLES} gibt es, sie lässt sich aber nicht lesen (${error.code ?? error.message}).`; }
  if (text === null) return null;
  const width = value(ctx.settings, "regeln.rolleZeichen") ?? 110;
  const clean = (cell) => cell.replace(/\*\*|`/gu, "").trim();
  const rows = [];
  const lines = text.split(/\r?\n/u);
  const rule = (line) => /^\|[\s:|-]*-[\s:|-]*$/u.test(line ?? "");
  for (const [index, line] of lines.entries()) {
    // Die Kopfzeile ist die über dem Strich, wie sie auch heißt.
    if (!line.startsWith("|") || rule(line) || rule(lines[index + 1])) continue;
    const cells = line.trim().replace(/^\||\|$/gu, "").split("|").map((cell) => cell.trim());
    if (cells.length < 3) continue;
    const title = clean(cells[0]).replace(/\s*\(diese[^)]*\)/u, "");
    let role = clean(cells[1]);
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

export async function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  const card = store.ownCard(record);
  const raw = card ? await soon(ctx, () => readIssue(ctx, card.repo, card.nummer, { projekt: card.projekt })) : null;
  // Vor der ersten Nachricht weiß niemand, ob ein Mensch sie schreibt oder eine andere Sitzung einen Auftrag gibt: Rolle und Startfrage kommen dann erst mit ihr (news.mjs).
  const early = !store.typeOf(record) && record?.auftrag === undefined && !store.startPrompt(record?.transcript);
  const all = stateOf(ctx, record, raw?.labels ?? null);
  const state = early ? { ...all, rolle: null } : all;
  const note = card ? notes(ctx, record, card, raw) : null;
  if (record) {
    await store.update(ctx.harness, ctx.session, (entry) => {
      entry.angesagt = brief(state);
      if (note) entry.notizenBis = { ...entry.notizenBis, [`${card.repo}#${card.nummer}`]: note.bis };
    });
  }
  // super-board startet ohne Workflow je Karte ein eigenes `claude -p`; das hat keine Agenten-Starts, darum bekommt die Sitzung selbst die Prüfregeln.
  const unattended = ctx.env.CLAUDE_CODE_SESSION_ATTENDED === "0" ? checkerRules(state.weg.wert) : "";
  return { context: [...introduction(ctx, state), leaderWords(ctx, record), teamWords(ctx), note?.text, conceptLine(ctx), roleTable(ctx), tooLong(input, ctx), unattended, early ? null : question(ctx, record)].filter(Boolean).join("\n\n") };
}
