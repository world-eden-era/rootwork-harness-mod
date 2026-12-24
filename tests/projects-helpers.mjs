// Helfer für Projekte und Claude-Konten, die nach dem Einrichten dazukommen oder wieder gehen. Alles im Wegwerf-Harness.
import fs from "node:fs";
import path from "node:path";
import { pluginOf } from "./install-helpers.mjs";
import { read, write } from "./helpers.mjs";
import { claudeKnows } from "./update-helpers.mjs";

export const HOOKS = ["post-checkout", "pre-push"];
export const projekt = (box, name) => path.join(box.harness, "user-projects", name);
/** Die Hooks des Harness, die in diesem Ordner liegen. */
export const hooks = (dir) => HOOKS.filter((name) => { try { return fs.readFileSync(path.join(dir, name), "utf8").includes("# rootwork-harness"); } catch { return false; } });
export const hooksOf = (repo) => hooks(path.join(repo, ".git", "hooks"));
export const enabled = (dir) => { try { return Object.values(read(path.join(dir, ".claude", "settings.local.json")).enabledPlugins ?? {}).includes(true); } catch { return false; } };
export const registered = (box) => Object.keys(read(path.join(box.harness, ".rootwork-harness", "settings.json")).projekte ?? {}).sort();
/** Im Harness wird heute nicht mehr nachgesehen: So läuft neben dem Test kein Hintergrundprozess für die Fassung. */
export const quiet = (box) => write(path.join(box.harness, "runtime", "harness", "update.json"), { versucht: new Date().toISOString() });

/** Welche Projekte der Start als neu eingetragen nennt. */
export const added = (text) => /(?:ein neues Projekt|neue Projekte) \(([^)]*)\)/u.exec(text)?.[1] ?? "";

export const kontoOrdner = (box, name) => path.join(box.harness, ".accounts", name, "claude");
/** Legt den Nachweis einer Claude-Anmeldung an, wie ihn das Verzeichnis der Dienste erwartet; der Inhalt ist ausgedacht. */
export const angemeldet = (box, name) => {
  const [datei] = read(path.join(pluginOf(box.harness), "core", "accounts", "register.json")).clis.claude.beleg.dateien;
  return write(path.join(kontoOrdner(box, name), datei), { ausgedacht: true });
};
export const traegt = (box, name) => claudeKnows(box, kontoOrdner(box, name)).installed.length === 1;
