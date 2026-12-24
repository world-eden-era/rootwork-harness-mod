// Wofür eine Sitzung da ist. Der Harness fragt das einmal am Anfang, mit genau diesen vier Möglichkeiten (Owner 23.12.2026: „er fragt mich nicht was das für eine sitzung ist (neues projekt,
// bestehendes projekt, recherche, oder direkt“). Die Antwort steht mit dem Projekt bei den Einstellungen der Sitzung: Ab dann gelten hier die Einstellungen dieses Projekts, auch wenn die
// Sitzung im Ordner des Harness läuft. „Direkt“ heißt, dass sie Arbeit an einer Karte erledigt, die es schon gibt; darum gilt dann für diese eine Sitzung der direkte Weg.
import fs from "node:fs";
import { KINDS } from "../lib/defaults.mjs";
import { isDirectory } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir } from "../lib/root.mjs";
import { updateOwn } from "../lib/settings.mjs";
import * as store from "./store.mjs";

/** Was für die Sitzung gewählt ist: { art, projekt }, je null, solange nichts gewählt ist. */
export function kindOf(ctx, id = ctx.session) {
  const own = id ? ctx.settings.sitzungen[id] : null;
  return { art: KINDS[own?.art] ? own.art : null, projekt: own?.projekt ?? null };
}

/** Ob der Harness in dieser Sitzung noch fragen muss: nur einen Menschen, der sie selbst geöffnet hat, und nur, bis es feststeht. */
export function asks(ctx, record, id = record?.id ?? ctx.session) {
  return Boolean(ctx.settings.startfrage) && Boolean(id) && record?.bedient !== false && kindOf(ctx, id).art === null && store.startedAs(record) === null && store.givenType(record) === null;
}

/** Die Projekte, die zur Wahl stehen: die eingetragenen und jeder Ordner unter user-projects. */
export function projects(ctx) {
  let folders = [];
  try { folders = fs.readdirSync(projectsDir(ctx.harness), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name); } catch { /* noch kein Ordner */ }
  return [...new Set([...Object.keys(ctx.settings.projekte), ...folders])].sort((a, b) => a.localeCompare(b, "de"));
}

export async function setKind(ctx, { art, projekt = null }) {
  if (!ctx.session) throw new HarnessError("Diesen Befehl gibt es nur in einer Sitzung.", "KEINE_SITZUNG");
  if (!KINDS[art]) throw new HarnessError(`Die Art „${art ?? ""}“ gibt es nicht. Es gibt: ${Object.keys(KINDS).join(", ")}.`, "ART_UNBEKANNT");
  const chosen = projekt ?? (art === "neu" ? null : ctx.project);
  if (chosen && art !== "neu" && !isDirectory(projectDir(ctx.harness, ctx.settings, chosen))) throw new HarnessError(`Das Projekt „${chosen}“ gibt es nicht. Es gibt: ${projects(ctx).join(", ") || "noch keines"}.`, "PROJEKT_UNBEKANNT");
  if (!chosen && ["bestehend", "direkt"].includes(art)) throw new HarnessError(`Es fehlt, um welches Projekt es geht (--projekt <Name>). Es gibt: ${projects(ctx).join(", ") || "noch keines"}.`, "PROJEKT_FEHLT");
  await updateOwn(ctx.harness, (own) => {
    const entry = ((own.sitzungen ??= {})[ctx.session] ??= {});
    entry.art = art;
    entry.projekt = chosen;
    entry.benutzt = new Date().toISOString().slice(0, 10);
    if (art === "direkt") entry.arbeitsweg = "direkt";
    else if (entry.arbeitsweg === "direkt") delete entry.arbeitsweg;
  });
  return { art, projekt: chosen };
}
