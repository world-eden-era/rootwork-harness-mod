// Welche Projekte es auf diesem Rechner gibt und wie sie heißen. Braucht nur den Harness-Ordner und die Einstellungen, damit auch der Eingang der Befehle (cli.mjs) sie kennt.
import fs from "node:fs";
import { isDirectory } from "./files.mjs";
import { projectDir, projectsDir } from "./root.mjs";

/** Die Projekte, die zur Wahl stehen: die eingetragenen und jeder Ordner unter user-projects, soweit es sie auf diesem Rechner gibt. */
export function projects({ harness, settings }) {
  let folders = [];
  try { folders = fs.readdirSync(projectsDir(harness), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name); } catch { /* noch kein Ordner */ }
  return [...new Set([...Object.keys(settings.projekte), ...folders])].filter((id) => isDirectory(projectDir(harness, settings, id))).sort((a, b) => a.localeCompare(b, "de"));
}

/** Das genannte Projekt in seiner richtigen Schreibweise oder null: Unter Windows öffnet „Alpha“ denselben Ordner wie „alpha“, die Einstellungen kennen aber nur einen Namen. */
export function spelled(ctx, name) {
  if (!name) return null;
  const all = projects(ctx);
  return all.find((id) => id === name) ?? all.find((id) => id.toLowerCase() === String(name).toLowerCase()) ?? null;
}
