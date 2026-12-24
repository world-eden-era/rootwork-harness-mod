// Fertige Befehle für einen Menschen und die Zeilen zu einem Punkt der Selbstprüfung.
import path from "node:path";
import { pluginRoot, terminalCommand } from "../lib/root.mjs";
import { pluginDir } from "../update/place.mjs";

const slashed = (dir) => dir.replaceAll("\\", "/");

/** Wie terminalCommand, aber immer mit dem eingerichteten Plugin: Einrichten und Aktualisieren laufen aus einem anderen Ordner, den es danach nicht mehr geben muss. */
export const ownCommand = (harness, words) => terminalCommand(words).replace(slashed(pluginRoot), slashed(pluginDir(harness)));
/** Richtet diesen Harness noch einmal ein; was schon stimmt, bleibt. */
export const repairCommand = (harness) => `node "${slashed(path.join(pluginDir(harness), "core", "update", "install.mjs"))}" install --target "${slashed(harness)}"`;

export const uninstallCommand = (harness) => repairCommand(harness).replace(" install --target ", " uninstall --target ");

/** Ein Punkt der Selbstprüfung (Typ Pruefpunkt): `tun` ist der fertige Befehl oder der nächste Schritt. */
export const point = (id, stufe, satz, tun = null) => ({ id, stufe, satz, tun });
export const isError = (entry) => entry.stufe === "fehler";
/** Je Punkt der Satz und darunter, was zu tun ist. */
export const pointLines = (points) => [...points.filter(isError), ...points.filter((entry) => !isError(entry))].flatMap((entry) => [`${isError(entry) ? "Fehler" : "Hinweis"}: ${entry.satz}`, ...(entry.tun ? [`  → ${entry.tun}`] : [])]);
