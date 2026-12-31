// Der mitgelieferte Installer für Windows ist das Fenster für Aktualisieren, Reparieren, Neu installieren und Deinstallieren (Owner 29.12.2026: „dass dann halt immer dieser Installer aufgeht“).
// Er liegt als installer/Rootwork-Installer.exe im Plugin und bekommt „--harness <Ordner> --weg <Weg>“.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isFile } from "../lib/files.mjs";
import { pluginDir } from "./place.mjs";

export const WAYS = { aktualisieren: "zum Aktualisieren", reparieren: "zum Reparieren", neu: "zum Neuinstallieren", deinstallieren: "zum Deinstallieren" };
const FILE = "Rootwork-Installer.exe";
/** ROOTWORK_INSTALLER nennt für Tests eine andere Datei; ein Skript (.mjs) läuft dann mit diesem Node. */
const shipped = (ctx) => ctx.env.ROOTWORK_INSTALLER || path.join(pluginDir(ctx.harness), "installer", FILE);

/** Ob hier ein Fenster aufgehen kann: unter Windows, mit beiliegendem Installer und mit jemandem davor. */
export const canOpen = (ctx) => (Boolean(ctx.env.ROOTWORK_INSTALLER) || process.platform === "win32") && isFile(shipped(ctx)) && ctx.env.CLAUDE_CODE_SESSION_ATTENDED !== "0";

/** Gestartet wird eine Kopie außerhalb des Harness: Der Installer tauscht oder löscht den Ordner, in dem er liegt, und eine laufende Datei hält Windows fest. */
function copyOf(ctx, source) {
  const dir = path.join(ctx.env.TEMP || os.tmpdir(), "rootwork-installer");
  const copy = path.join(dir, FILE);
  fs.mkdirSync(dir, { recursive: true });
  // Läuft er schon, lässt sich die Kopie nicht überschreiben; sein zweiter Start sagt dann selbst, dass er schon offen ist.
  try { fs.copyFileSync(source, copy); } catch (error) { if (!isFile(copy)) throw error; }
  return copy;
}

/** Öffnet den Installer auf dem Weg `weg`, gelöst vom Harness. false: Hier gibt es kein Fenster. */
export async function openInstaller(ctx, weg) {
  if (!canOpen(ctx)) return false;
  const source = shipped(ctx);
  const [program, first] = source.endsWith(".mjs") ? [process.execPath, [source]] : [copyOf(ctx, source), []];
  const child = spawn(program, [...first, "--harness", ctx.harness, "--weg", weg], { cwd: os.tmpdir(), env: ctx.env, detached: true, stdio: "ignore" });
  await new Promise((resolve, reject) => { child.once("spawn", resolve); child.once("error", reject); });
  child.unref();
  return true;
}
