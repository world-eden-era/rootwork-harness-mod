// Die Skills von super-board und seinen Zusatzpaketen im Original, auch dort, wo das Projekt super-board nicht eingerichtet hat: Die Sitzung liest die Datei und richtet sich danach.
// Eigene Fassungen davon gibt es im Harness nicht.
import path from "node:path";
import { isFile } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, runtimeDir } from "../lib/root.mjs";
import { packsOf, unpack } from "./helpers.mjs";
import { pinOf } from "./super-board.mjs";

const TICKET = "ticketformat";
const inside = (name) => (name === TICKET ? path.join("super-board", "references", "ticket-format.md") : path.join(name, "SKILL.md"));

/** Alle Pakete, die Skills von super-board zuerst: Wo zwei denselben Namen haben, gilt seiner. */
const packs = (ctx) => [{ ...pinOf(ctx), skills: /^skills\/([a-z][a-z0-9-]*)\/(.+)$/u }, ...packsOf(ctx)];

/** Der Ort der Anleitung: die Fassung im Projekt, sonst eine Kopie aus der festen Fassung im Harness-Ordner. */
export async function original(ctx, name) {
  const wanted = String(name ?? "").trim().toLowerCase().replace(/^\//u, "");
  if (!/^[a-z][a-z0-9-]*$/u.test(wanted)) throw new HarnessError("Es fehlt, welche Anleitung gemeint ist, zum Beispiel: harness software anleitung grilling", "SKILL_FEHLT");
  const project = ctx.project ? path.join(projectDir(ctx.harness, ctx.settings, ctx.project), ".claude", "skills", inside(wanted)) : null;
  if (project && isFile(project)) return { skill: wanted, datei: project, ausProjekt: true };
  const folder = path.join(runtimeDir(ctx.harness), "super-board", "skills");
  for (const pack of packs(ctx)) {
    // Je Fassung ein eigener Ordner: Eine neue feste Fassung findet nie die Dateien der alten vor.
    const target = path.join(folder, pack.commit);
    const file = path.join(target, inside(wanted));
    if (!isFile(file)) await unpack(ctx, pack, target);
    if (isFile(file)) return { skill: wanted, datei: file, ausProjekt: false };
  }
  throw new HarnessError(`Die Anleitung „${wanted}“ gibt es weder bei super-board noch in seinen Zusatzpaketen.`, "SKILL_UNBEKANNT");
}
