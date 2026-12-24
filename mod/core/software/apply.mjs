// Was der Harness an super-board in einem Projekt ändert: die technischen Korrekturen, den Lesebefehl für gekennzeichnete Abkürzungen und ponytail als Eintrag in der
// Einstellungsdatei des Projekts. Modelle, Aufwand und Rollen stehen in keiner Datei; sie kommen beim Start des Ablaufs dazu (core/models/workflow.mjs).
import fs from "node:fs";
import path from "node:path";
import { isFile, readText, writeJson } from "../lib/files.mjs";
import { ANKERZEILE, FREIGABE_PFAD, wendeAn as approval } from "./fixes/approval.mjs";
import { FIXE, wendeAn as runner } from "./fixes/runner.mjs";
import { WAECHTER_PFAD, wendeAn as guard } from "./fixes/worktree-guard.mjs";

const SHORTCUTS = ".claude/bin/rootwork-shortcuts.mjs";
const PONYTAIL = { plugin: "ponytail@ponytail", market: "ponytail", source: { source: "github", repo: "DietrichGebert/ponytail", ref: "v5.1.0" } };

/** Jede Änderung mit ihrer Datei; `names` sagt einem Menschen, was fehlt, wenn super-board dort anders aussieht. */
const CHANGES = [
  { file: WAECHTER_PFAD, name: "Arbeitskopien unter Windows", apply: guard },
  { file: FREIGABE_PFAD, name: "Freigaben von Agentenkonten zählen nicht", apply: approval },
  ...FIXE.map((fix) => ({ file: fix.pfad, name: fix.name, apply: (text) => runner(text, fix) })),
];

/** Setzt alle Korrekturen; `write: false` sieht nur nach. Ergebnis je Stelle: art „geaendert“, „schon“, „abweichend“ oder „fehlt“. */
export function correct(dir, { write = true } = {}) {
  return CHANGES.map(({ file, name, apply }) => {
    const target = path.join(dir, file);
    if (!isFile(target)) return { name, file, art: "fehlt" };
    // latin1: jedes Byte bleibt ein Zeichen, auch Sonderzeichen in den Skripten.
    const result = apply(fs.readFileSync(target, "latin1"));
    if (write && result.art === "geaendert") fs.writeFileSync(target, result.text, "latin1");
    return { name, file, art: result.art };
  });
}

export function addShortcuts(dir) {
  const target = path.join(dir, SHORTCUTS);
  if (isFile(target)) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(import.meta.dirname, "files", "rootwork-shortcuts.mjs"), target);
}

/** ponytail bleibt aus, wenn das Projekt es ausgeschaltet hat; Claude Code holt das Plugin selbst. Liefert einen Satz, wenn nichts ging. */
export function addPonytail(dir) {
  const file = path.join(dir, ".claude", "settings.json");
  let settings;
  try { settings = JSON.parse(readText(file) ?? "{}"); }
  catch { return "ponytail ist nicht eingetragen, weil .claude/settings.json kein gültiges JSON ist."; }
  if (settings.enabledPlugins?.[PONYTAIL.plugin] === false) return null;
  const next = {
    ...settings,
    extraKnownMarketplaces: { ...settings.extraKnownMarketplaces, [PONYTAIL.market]: { source: PONYTAIL.source } },
    enabledPlugins: { ...settings.enabledPlugins, [PONYTAIL.plugin]: true },
    // PYTHONUTF8 auch hier, weil die Hooks von super-board nicht über Bash laufen (core/profiles/session-start.mjs).
    env: { PONYTAIL_DEFAULT_MODE: "full", PYTHONUTF8: "1", ...settings.env },
  };
  if (JSON.stringify(next) !== JSON.stringify(settings)) writeJson(file, next);
  return null;
}
