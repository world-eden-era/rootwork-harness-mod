// Fremdmaterial im Benutzerordner und Gedächtnis-Einträge, die regeln, was der Harness regelt. Nur melden: nichts löschen, nichts ändern, nie den Inhalt einer
// Notiz ausgeben. Übernommen aus .claude/pollution-warn.js des alten Harness: ~/.claude/{rules,agents,commands,skills} lädt Claude in jede Sitzung des Rechners.
// Eigene, bewusst überall geladene Skills nennt der Mensch in <Harness>/.claude/state/pollution-warn.json oder ~/.claude/pollution-warn.json: { "eigeneSkills": [...] }.
// Gemeldet wird nur, was neu ist: Was der Harness schon einmal genannt hat oder was der Mensch so lassen will („harness repo so-lassen“), steht in runtime/harness/repo-hinweise.json.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readJson, readText, writeJson } from "../lib/files.mjs";
import { repoRoot, runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { naming } from "./state.mjs";

const userFolder = (env) => path.join(env.USERPROFILE ?? env.HOME ?? os.homedir(), ".claude");
const entries = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

function ownSkills(harness, env) {
  for (const file of [path.join(harness, ".claude", "state", "pollution-warn.json"), path.join(userFolder(env), "pollution-warn.json")]) {
    try {
      const own = readJson(file);
      if (own === null) continue;
      return new Set((Array.isArray(own.eigeneSkills) ? own.eigeneSkills : []).map((name) => String(name).trim()));
    } catch { return new Set(); }
  }
  return new Set();
}

function markdownFiles(dir, base = dir) {
  return entries(dir).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(file, base);
    return entry.name.endsWith(".md") ? [{ name: path.relative(base, file).split(path.sep).join("/"), bytes: fs.statSync(file).size }] : [];
  });
}

/** „synced“ legt Claude selbst an: Darin liegen je Konto die Skills von claude.ai, mit einem Verzeichnis (manifest.json). Ein eigener Skill mit diesem Namen hat seine SKILL.md gleich im Ordner. */
const claudesOwn = (dir) => path.basename(dir) === "synced" && !fs.existsSync(path.join(dir, "SKILL.md"));

const FOLDERS = [["rules", "Regeldatei", "Regeldateien"], ["agents", "Agent", "Agenten"], ["commands", "Befehl", "Befehle"]];
/** Jeder einzelne Fund mit einem Schlüssel, an dem er sich wiedererkennen lässt; nie sein Inhalt. */
function materialEntries({ harness, env }) {
  const user = userFolder(env);
  const own = ownSkills(harness, env);
  return [
    ...FOLDERS.flatMap(([folder]) => markdownFiles(path.join(user, folder)).map((file) => ({ folder, key: `${folder}/${file.name}`, ...file }))),
    ...entries(path.join(user, "skills")).filter((entry) => !own.has(entry.name) && !entry.name.startsWith(".") && !claudesOwn(path.join(user, "skills", entry.name))).map((entry) => ({ folder: "skills", key: `skills/${entry.name}`, name: entry.name })),
  ];
}

/** Je Fund ein Satz und der Ordner, in dem er liegt. Was in `known` steht, zählt nicht mit. */
export function foreignMaterial(ctx, known = new Set()) {
  const user = userFolder(ctx.env);
  const all = materialEntries(ctx).filter((entry) => !known.has(entry.key));
  const found = [];
  for (const [folder, one, many] of FOLDERS) {
    const files = all.filter((entry) => entry.folder === folder);
    const bytes = files.reduce((sum, entry) => sum + entry.bytes, 0);
    if (files.length) found.push({ satz: `~/.claude/${folder}: ${files.length} ${files.length === 1 ? one : many} (${Math.max(1, Math.round(bytes / 1024))} KB)`, ordner: path.join(user, folder) });
  }
  const strange = all.filter((entry) => entry.folder === "skills").map((entry) => entry.name);
  if (strange.length) {
    const shown = value(ctx.settings, "hinweise.namen");
    found.push({ satz: `~/.claude/skills: fremde Skills ${naming(strange.slice(0, shown), Math.max(0, strange.length - shown))}`, ordner: path.join(user, "skills") });
  }
  return found;
}

// Was der Harness regelt; ein Gedächtnis-Eintrag, der darauf passt, wird gemeldet.
const MEMORY_TOPICS = [
  ["Modell", /\b(?:opus|sonnet|haiku)\b|\bgpt-\d|\bclaude-(?:opus|sonnet|haiku)/iu],
  ["Aufwand", /\beffort\b/iu],
  ["Git-Weg", /\b(?:force-push|push|merge|rebase|cherry-pick|commit|worktree)\b|arbeitsb(?:a|ä)um/iu],
  ["Arbeitsablauf", /\b(?:welle|wellen|subagent\w*|unteragent\w*|orchestrator\w*)\b/iu],
];
const topics = (text) => MEMORY_TOPICS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

// Das Gedächtnis eines Projekts in einem Konfigurationsordner von Claude: <Ordner>/projects/<Kennung>/memory. Je Fund { key, satz }; der Schlüssel nennt die Datei hinter der Zeile, nie ihre Nummer:
// Die ändert sich mit jedem Eintrag davor. Eine Zeile ohne Datei erkennt er an ihrer Prüfsumme.
function memoryOf(config, slug, label) {
  const folder = path.join(config, "projects", slug, "memory");
  const found = [];
  const add = (what, satz) => found.push({ key: `gedaechtnis/${slug}/${label}${what}`, satz: `${label}${satz}` });
  const index = readText(path.join(folder, "MEMORY.md"));
  for (const [at, line] of (index ?? "").split(/\r?\n/u).entries()) {
    const link = /^\s*-\s*\[[^\]]*\]\(([^)]+\.md)\)/u.exec(line);
    const name = link?.[1] ?? crypto.createHash("sha256").update(line).digest("hex").slice(0, 16);
    if (link && !fs.existsSync(path.join(folder, link[1]))) add(`MEMORY.md/${name}/fehlt`, `MEMORY.md Zeile ${at + 1}: ${link[1]} fehlt`);
    const hit = topics(line);
    if (hit.length) add(`MEMORY.md/${name}/${hit.join("+")}`, `MEMORY.md Zeile ${at + 1}: ${hit.join(", ")}`);
  }
  for (const entry of entries(folder)) {
    if (!entry.isFile() || entry.name === "MEMORY.md" || !entry.name.endsWith(".md")) continue;
    const hit = topics(readText(path.join(folder, entry.name)) ?? "");
    if (hit.length) add(`${entry.name}/${hit.join("+")}`, `${entry.name}: ${hit.join(", ")}`);
  }
  return found;
}

const projectSlug = ({ env, cwd }) => String(env.CLAUDE_PROJECT_DIR ?? repoRoot(cwd) ?? cwd).replace(/[^A-Za-z0-9]/gu, "-");
function memoryEntries(ctx) {
  const configs = [["", userFolder(ctx.env)]];
  const accounts = path.join(ctx.harness, ".accounts");
  for (const entry of entries(accounts)) if (entry.isDirectory()) configs.push([`[Konto ${entry.name}] `, path.join(accounts, entry.name, "claude")]);
  return configs.flatMap(([label, config]) => { try { return memoryOf(config, projectSlug(ctx), label); } catch { return []; } });
}

/** Die Funde im Gedächtnis dieses Projekts: im Benutzerordner und in den Claude-Ordnern der Konten des Harness. Was in `known` steht, zählt nicht mit. */
export const memoryNotes = (ctx, known = new Set()) => memoryEntries(ctx).filter((entry) => !known.has(entry.key)).map((entry) => entry.satz);

export const leftFile = (harness) => path.join(runtimeDir(harness), "repo-hinweise.json");
/** { gelassen, gemeldet }: was der Mensch so lassen will und was schon einmal genannt wurde. Ist die Datei beschädigt, wird alles noch einmal genannt; verloren geht dabei nichts. */
export function readLeft(harness) {
  let own = null;
  try { own = readJson(leftFile(harness)); } catch { /* siehe oben */ }
  const list = (name) => new Set(Array.isArray(own?.[name]) ? own[name] : []);
  return { gelassen: list("gelassen"), gemeldet: list("gemeldet") };
}

/**
 * Hält den jetzigen Stand fest, unter „gelassen“ (der Mensch will es so) oder nur unter „gemeldet“ (es wurde gesagt). Was es nicht mehr gibt, fällt heraus: Kommt es wieder, ist es neu.
 * Das Gedächtnis anderer Projekte sieht dieser Aufruf nicht, darum bleiben deren Einträge stehen. Gibt zurück, wie viele Funde es jetzt sind.
 */
export function rememberState(ctx, { gelassen }) {
  const before = readLeft(ctx.harness);
  const now = [...materialEntries(ctx), ...memoryEntries(ctx)].map((entry) => entry.key);
  const mine = `gedaechtnis/${projectSlug(ctx)}/`;
  const kept = (list) => [...list].filter((key) => now.includes(key) || (key.startsWith("gedaechtnis/") && !key.startsWith(mine)));
  const next = { gelassen: [...new Set([...kept(before.gelassen), ...(gelassen ? now : [])])].sort(), gemeldet: [...new Set([...kept(before.gemeldet), ...now])].sort() };
  const same = (left, right) => left.length === right.size && left.every((key) => right.has(key));
  if (!same(next.gelassen, before.gelassen) || !same(next.gemeldet, before.gemeldet)) writeJson(leftFile(ctx.harness), next);
  return now.length;
}
