// Wofür eine Sitzung da ist. Der Harness fragt das einmal am Anfang, mit genau diesen vier Möglichkeiten (Owner 23.12.2026: „er fragt mich nicht was das für eine sitzung ist (neues projekt,
// bestehendes projekt, recherche, oder direkt“). Die Antwort steht mit dem Projekt bei den Einstellungen der Sitzung: Ab dann gelten hier die Einstellungen dieses Projekts, auch wenn die
// Sitzung im Ordner des Harness läuft. „Direkt“ heißt, dass sie Arbeit an einer Karte erledigt, die es schon gibt; darum gilt dann für diese eine Sitzung der direkte Weg.
import fs from "node:fs";
import { KINDS } from "../lib/defaults.mjs";
import { comparable, isDirectory, isInside } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectOf, projectsDir, repoRoot } from "../lib/root.mjs";
import { updateOwn } from "../lib/settings.mjs";
import { readRecord } from "../update/record.mjs";
import * as store from "./store.mjs";

/** Was für die Sitzung gewählt ist: { art, projekt }, je null, solange nichts gewählt ist. */
export function kindOf(ctx, id = ctx.session) {
  const own = id ? ctx.settings.sitzungen[id] : null;
  return { art: KINDS[own?.art] ? own.art : null, projekt: own?.projekt ?? null };
}

const undecided = (ctx, record, id) => Boolean(ctx.settings.startfrage) && Boolean(id) && record?.bedient !== false && kindOf(ctx, id).art === null && store.startedAs(record) === null && store.givenType(record) === null;
/** Ob der Harness in dieser Sitzung noch fragen muss: nur einen Menschen, der sie selbst geöffnet hat, und nur, bis es feststeht. Arbeitet sie schon an einer Karte, steht es fest. */
export const asks = (ctx, record, id = record?.id ?? ctx.session) => undecided(ctx, record, id) && !store.ownCard(record);

/** Eine Sitzung, die schon an einer Karte arbeitet, gehört zum Projekt dieser Karte: Das wird ohne Frage gemerkt, damit dessen Einstellungen auch im Ordner des Harness gelten. */
export async function settle(ctx, record) {
  const card = store.ownCard(record);
  if (!card) return;
  const art = undecided(ctx, record, ctx.session) ? "bestehend" : null;
  if (!art && (kindOf(ctx).projekt || !card.projekt)) return;
  const settings = await updateOwn(ctx.harness, (own) => {
    const entry = entryOf(own, ctx.session);
    if (art) entry.art = art;
    entry.projekt ??= card.projekt ?? null;
  });
  // Der Befehl liest die Einstellungen neu, der Hook bekommt sie hier.
  if (ctx.reload) { ctx.reload(); return; }
  ctx.settings = settings;
  ctx.project ??= settings.sitzungen[ctx.session].projekt;
}

/** Die Projekte, die zur Wahl stehen: die eingetragenen und jeder Ordner unter user-projects, soweit es sie auf diesem Rechner gibt. */
export function projects(ctx) {
  let folders = [];
  try { folders = fs.readdirSync(projectsDir(ctx.harness), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name); } catch { /* noch kein Ordner */ }
  return [...new Set([...Object.keys(ctx.settings.projekte), ...folders])].filter((id) => isDirectory(projectDir(ctx.harness, ctx.settings, id))).sort((a, b) => a.localeCompare(b, "de"));
}
const listed = (names) => names.join(", ") || "noch keines";

/** Das genannte Projekt in seiner richtigen Schreibweise oder null: Unter Windows öffnet „Alpha“ denselben Ordner wie „alpha“, die Einstellungen kennen aber nur einen Namen. */
export function spelled(ctx, name) {
  if (!name) return null;
  const all = projects(ctx);
  return all.find((id) => id === name) ?? all.find((id) => id.toLowerCase() === String(name).toLowerCase()) ?? null;
}
export function demandProject(ctx, name) {
  const found = spelled(ctx, name);
  if (!found) throw new HarnessError(`Das Projekt „${name}“ gibt es nicht. Es gibt: ${listed(projects(ctx))}.`, "PROJEKT_UNBEKANNT");
  return found;
}

/** Eine Sitzung, die es gibt: diese hier oder eine, die sich beim Harness gemeldet hat. Das Fenster nennt nur Sitzungen, die es kennt. */
export function demandSession(ctx, id) {
  if (id === ctx.env.CLAUDE_CODE_SESSION_ID || ctx.env.ROOTWORK_HARNESS_FENSTER === "1" || store.read(ctx.harness, id)) return id;
  const running = store.all(ctx.harness).filter((record) => !record.ende).map((record) => `${record.id}${record.projekt ? ` (${record.projekt})` : ""}`);
  throw new HarnessError(`Die Sitzung „${id}“ gibt es nicht. Es gibt: ${running.join(", ") || "keine laufende"}.`, "SITZUNG_UNBEKANNT");
}

/** Das Projekt einer Sitzung: das ihres Ordners, sonst das gewählte. Für eine andere Sitzung zählt ihr Ordner, nicht der des Aufrufs. */
export function projectOfSession(ctx, id = ctx.session) {
  if (!id || id === ctx.env.CLAUDE_CODE_SESSION_ID) return ctx.project;
  const cwd = store.read(ctx.harness, id)?.cwd;
  return (cwd && isInside(cwd, ctx.harness) ? projectOf(ctx.harness, cwd) : null) ?? ctx.settings.sitzungen[id]?.projekt ?? null;
}

/** Ob der Harness ein Projekt von selbst anbietet: eine Arbeitskopie eines anderen Repos ist kein eigenes Projekt, und ein ausgetragenes hat jemand mit Absicht herausgenommen. */
function offered(ctx) {
  let known = [];
  try { known = readRecord(ctx.harness)?.projekte ?? []; } catch { /* Die Selbstprüfung meldet die kaputte Datei; die Frage kommt trotzdem. */ }
  return (id) => {
    if (ctx.settings.projekte[id]) return true;
    const dir = projectDir(ctx.harness, ctx.settings, id);
    return !known.includes(id) && comparable(repoRoot(dir, dir) ?? dir) === comparable(dir);
  };
}

/** Die Projekte für die Startfrage: das des Ordners zuerst, dann die zuletzt benutzten, dann der Rest. */
export function recentProjects(ctx) {
  const used = store.remembered(ctx.harness).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0)).flatMap((record) => [store.cardOf(record)?.projekt, record.projekt]);
  const all = projects(ctx).filter(offered(ctx));
  return [...new Set([ctx.project, ...used, ...all])].filter((id) => all.includes(id));
}

const entryOf = (own, id) => { const entry = ((own.sitzungen ??= {})[id] ??= {}); entry.benutzt = new Date().toISOString().slice(0, 10); return entry; };

/** Was nach der Wahl zu tun ist. */
export const NEXT = {
  neu: (projekt) => `Leg ${projekt ? `das Projekt ${projekt}` : "das Projekt"} jetzt an, wie es der Skill „projekt-anlegen“ beschreibt.`,
  bestehend: () => "Seine Einstellungen gelten jetzt in dieser Sitzung.",
  recherche: () => "Hier wird gelesen und geantwortet; eine Karte braucht es erst, wenn sich Dateien ändern sollen.",
  direkt: (projekt, card) => (card ? `Erledige Karte ${card.nummer} mit allen Unterpunkten.` : "Es fehlt noch die Karte: Beginne sie mit „harness karte beginnen <Nummer>“."),
};

export async function setKind(ctx, { art, projekt = null }) {
  if (!ctx.session) throw new HarnessError("Diesen Befehl gibt es nur in einer Sitzung.", "KEINE_SITZUNG");
  demandSession(ctx, ctx.session);
  if (!KINDS[art]) throw new HarnessError(`Die Art „${art ?? ""}“ gibt es nicht. Es gibt: ${Object.keys(KINDS).join(", ")}.`, "ART_UNBEKANNT");
  const chosen = art === "neu" ? projekt : projekt ? demandProject(ctx, projekt) : ctx.project;
  if (!chosen && ["bestehend", "direkt"].includes(art)) throw new HarnessError(`Es fehlt, um welches Projekt es geht (--projekt <Name>). Es gibt: ${listed(projects(ctx))}.`, "PROJEKT_FEHLT");
  await updateOwn(ctx.harness, (own) => {
    const entry = entryOf(own, ctx.session);
    entry.art = art;
    entry.projekt = chosen;
    if (art === "direkt") entry.arbeitsweg = "direkt";
    else if (entry.arbeitsweg === "direkt") delete entry.arbeitsweg;
  });
  return { art, projekt: chosen };
}
