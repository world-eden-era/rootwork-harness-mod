// Was der alte Harness an Skills, Befehlen, Agenten und Regeln hatte und der neue nicht: getrennt in „heißt jetzt anders“, „bleibt“ (es gehört dem Menschen) und „gibt es nicht mehr“. Übernommen wird davon nichts von allein; eigene Regeln holt „umstellung regeln“ (rules.mjs).
import fs from "node:fs";
import path from "node:path";
import { isFile } from "../lib/files.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { placesOf } from "./old.mjs";
import { materialOf, oldParts } from "./parts.mjs";

/** Was im neuen Harness ein Regeltext tut, den jede Sitzung von selbst bekommt (rules/block.md und die Stichpunkte aus rules/antwortform.md). */
export const RULE_BLOCK = "die Regeln, die der neue Harness bei jeder Nachricht mitgibt";
// Nur, was der neue Harness nachweislich unter anderem Namen tut. Der Test hält diese Liste gegen die wirklichen Befehle, Skills und Agenten.
export const RENAMED = {
  befehle: {
    "repo-status": "harness repo stand", "save-work": "harness repo sichern", "session-map": "harness sitzung liste",
    "package-create": "harness karte anlegen", "package-status": "harness karte zeigen", "package-close": "harness karte abschliessen",
    "regeln-pruefen": "harness umstellung regeln (holt deine eigenen Regeln zum Durchsehen)",
    "package-next": "harness karte liste", "package-dispatch": "der Skill board-abarbeiten", "package-verify": "der Skill super-review von super-board",
  },
  skills: { "i-have-adhd": RULE_BLOCK, "package-standard": "harness karte anlegen", "package-execution": "der Skill board-abarbeiten" },
  agenten: {},
};
const ROLES = "docs/08-sessions-rollen.md";
const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const bare = (file) => path.posix.basename(file).replace(/\.md$/u, "");

const both = (lists) => Object.fromEntries(["skills", "befehle", "agenten", "regeln"].map((art) => [art, [...new Set(lists.flatMap((list) => list[art]))]]));

/**
 * { anders: [{ art, alt, neu }], bleibt: [{ art, alt }], weg: [{ art, alt, datei? }] }, `datei` nur bei Regeln. `old` ist der alte Harness (findOld), `pluginRoot` das Plugin des neuen. Was im Harness-Ordner
 * selbst schon liegt, fehlt nicht. `owns` sagt, solange der alte hier liegt, was mit ihm wegzieht.
 */
export function compareOld(old, { harness, pluginRoot }, owns = () => true) {
  const places = placesOf(old);
  const before = both(places.map(materialOf));
  const now = both(places.includes(harness) ? [] : [materialOf(harness)]);
  const present = {
    skills: new Set([...names(path.join(pluginRoot, "skills")), ...now.skills.map(bare)]),
    agenten: new Set([...names(path.join(pluginRoot, "agents")).map(bare), ...now.agenten.map(bare)]),
    befehle: new Set([...names(path.join(pluginRoot, "commands")).map(bare), ...now.befehle.map(bare)]),
  };
  const anders = []; const weg = []; const bleibt = [];
  for (const art of ["skills", "befehle", "agenten"]) for (const file of before[art]) {
    const alt = bare(file);
    if (!owns(art === "skills" ? `${file}/SKILL.md` : file)) { bleibt.push({ art, alt }); continue; }
    if (present[art].has(alt)) continue;
    const neu = RENAMED[art][alt];
    if (neu) anders.push({ art, alt, neu }); else weg.push({ art, alt });
  }
  // Die mitgelieferten Regeln des alten Harness (.claude/rules/rootwork-harness) ersetzt der Regelblock des neuen; eigene Regeln ersetzt nichts.
  const shipped = before.regeln.filter((file) => file.startsWith(".claude/rules/rootwork-harness/"));
  if (shipped.length) anders.push({ art: "regeln", alt: `.claude/rules/rootwork-harness (${shipped.length === 1 ? "1 Datei" : `${shipped.length} Dateien`})`, neu: RULE_BLOCK });
  for (const file of before.regeln) if (!owns(file)) bleibt.push({ art: "regeln", alt: file }); else if (!shipped.includes(file) && !now.regeln.includes(file)) weg.push({ art: "regeln", alt: file, datei: file });
  const roles = (dir) => isFile(path.join(dir, ...ROLES.split("/")));
  if (places.some(roles) && owns(ROLES) && (places.includes(harness) || !roles(harness))) weg.push({ art: "regeln", alt: `${ROLES} (die Rollentabelle der Sitzungen)`, datei: ROLES });
  return { anders, bleibt, weg };
}

/** Dasselbe mit der Frage, was beim Umstellen bliebe; kann Git sie nicht beantworten, zählt alles zum alten. */
export async function compareHere(old, ctx) {
  const parts = old.ort === "hier" ? await oldParts(old.ordner).catch(() => null) : null;
  return compareOld(old, ctx, parts?.owns);
}

const TITLES = { skills: "Skills", befehle: "Befehle", agenten: "Agenten", regeln: "Eigene Regeln" };
const shown = (art, alt) => (art === "befehle" || art === "skills" ? `/${alt}` : alt);

/** Je Zeile ein Satz für Menschen; leer, wenn nichts fehlt. `harness` ist der Ordner, in dem eigene Skills wieder liegen dürfen; `here`: Dort läuft noch der alte. */
export function compareLines({ anders, bleibt, weg }, harness, here = false) {
  const lines = [];
  if (anders.length) lines.push(`Heißt jetzt anders: ${anders.map(({ art, alt, neu }) => `${shown(art, alt)} → ${neu}`).join("; ")}.`);
  if (bleibt.length) lines.push(`Bleibt beim Umstellen, weil es nicht zum alten Harness gehört: ${bleibt.map(({ art, alt }) => shown(art, alt)).join(", ")}.`);
  for (const [art, title] of Object.entries(TITLES)) {
    const gone = weg.filter((entry) => entry.art === art).map((entry) => shown(art, entry.alt));
    if (gone.length) lines.push(`Gibt es nicht mehr (${title}): ${gone.join(", ")}.`);
  }
  if (weg.length) lines.push("Übernommen wird davon nichts von allein.");
  if (weg.some((entry) => entry.art !== "regeln")) lines.push(`Skills, die du weiter brauchst, legst du neu an, unter ${path.join(harness, ".claude", "skills")}.`);
  if (weg.some((entry) => entry.art === "regeln")) lines.push(`Deine eigenen Regeldateien holst du${here ? " nach dem Umstellen" : ""} als Kopie mit diesem Befehl, im eigenen Terminal: ${terminalCommand(["umstellung", "regeln"])}`);
  return lines;
}
