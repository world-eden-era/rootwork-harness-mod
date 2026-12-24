// Was der alte Harness an Skills, Befehlen, Agenten und Regeln hatte und der neue nicht: getrennt in „heißt jetzt anders“ und „gibt es nicht mehr“. Übernommen wird davon nichts von allein; eigene Regeln holt „umstellung regeln“ (rules.mjs).
import fs from "node:fs";
import path from "node:path";
import { isFile } from "../lib/files.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { materialOf } from "./parts.mjs";

// Nur, was der neue Harness nachweislich unter anderem Namen tut. Der Test hält diese Liste gegen die wirklichen Befehle, Skills und Agenten.
export const RENAMED = {
  befehle: {
    "repo-status": "harness repo stand", "save-work": "harness repo sichern", "session-map": "harness sitzung liste",
    "package-create": "harness karte anlegen", "package-status": "harness karte zeigen", "package-close": "harness karte abschliessen",
    "package-next": "harness karte liste", "package-dispatch": "der Skill board-abarbeiten", "package-verify": "der Skill super-review von super-board",
  },
  skills: { "package-standard": "harness karte anlegen", "package-execution": "der Skill board-abarbeiten" },
  agenten: {},
};
const ROLES = "docs/08-sessions-rollen.md";
const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const bare = (file) => path.posix.basename(file).replace(/\.md$/u, "");

/** { anders: [{ art, alt, neu }], weg: [{ art, alt, datei? }] }, `datei` nur bei Regeln; `old` ist der Ordner des alten Harness, `pluginRoot` das Plugin des neuen. Was im Harness-Ordner selbst schon liegt, fehlt nicht. */
export function compareOld(old, { harness, pluginRoot }) {
  const before = materialOf(old);
  const now = old === harness ? { skills: [], befehle: [], agenten: [], regeln: [] } : materialOf(harness);
  const present = {
    skills: new Set([...names(path.join(pluginRoot, "skills")), ...now.skills.map(bare)]),
    agenten: new Set([...names(path.join(pluginRoot, "agents")).map(bare), ...now.agenten.map(bare)]),
    befehle: new Set([...names(path.join(pluginRoot, "commands")).map(bare), ...now.befehle.map(bare)]),
  };
  const anders = []; const weg = [];
  for (const art of ["skills", "befehle", "agenten"]) for (const file of before[art]) {
    const alt = bare(file);
    if (present[art].has(alt)) continue;
    const neu = RENAMED[art][alt];
    if (neu) anders.push({ art, alt, neu }); else weg.push({ art, alt });
  }
  // Die mitgelieferten Regeln des alten Harness (.claude/rules/rootwork-harness) ersetzt der Regelblock des neuen; eigene Regeln ersetzt nichts.
  const shipped = before.regeln.filter((file) => file.startsWith(".claude/rules/rootwork-harness/"));
  if (shipped.length) anders.push({ art: "regeln", alt: `.claude/rules/rootwork-harness (${shipped.length} Dateien)`, neu: "die Regeln, die der neue Harness bei jeder Nachricht mitgibt" });
  for (const file of before.regeln) if (!shipped.includes(file) && !now.regeln.includes(file)) weg.push({ art: "regeln", alt: file, datei: file });
  if (isFile(path.join(old, ...ROLES.split("/"))) && (old === harness || !isFile(path.join(harness, ...ROLES.split("/"))))) weg.push({ art: "regeln", alt: `${ROLES} (die Rollentabelle der Sitzungen)`, datei: ROLES });
  return { anders, weg };
}

const TITLES = { skills: "Skills", befehle: "Befehle", agenten: "Agenten", regeln: "Eigene Regeln" };
const shown = (art, alt) => (art === "befehle" || art === "skills" ? `/${alt}` : alt);

/** Je Zeile ein Satz für Menschen; leer, wenn nichts fehlt. `harness` ist der Ordner, in dem eigene Skills wieder liegen dürfen; `here`: Dort läuft noch der alte. */
export function compareLines({ anders, weg }, harness, here = false) {
  const lines = [];
  if (anders.length) lines.push(`Heißt jetzt anders: ${anders.map(({ art, alt, neu }) => `${shown(art, alt)} → ${neu}`).join("; ")}.`);
  for (const [art, title] of Object.entries(TITLES)) {
    const gone = weg.filter((entry) => entry.art === art).map((entry) => shown(art, entry.alt));
    if (gone.length) lines.push(`Gibt es nicht mehr (${title}): ${gone.join(", ")}.`);
  }
  if (weg.length) lines.push("Übernommen wird davon nichts von allein.");
  if (weg.some((entry) => entry.art !== "regeln")) lines.push(`Skills, die du weiter brauchst, legst du neu an, unter ${path.join(harness, ".claude", "skills")}.`);
  if (weg.some((entry) => entry.art === "regeln")) lines.push(`Deine eigenen Regeldateien holst du${here ? " nach dem Umstellen" : ""} als Kopie mit diesem Befehl, im eigenen Terminal: ${terminalCommand(["umstellung", "regeln"])}`);
  return lines;
}
