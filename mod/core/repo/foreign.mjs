// Fremdmaterial im Benutzerordner und Gedächtnis-Einträge, die regeln, was der Harness regelt. Nur melden: nichts löschen, nichts ändern, nie den Inhalt einer
// Notiz ausgeben. Übernommen aus .claude/pollution-warn.js des alten Harness: ~/.claude/{rules,agents,commands,skills} lädt Claude in jede Sitzung des Rechners.
// Eigene, bewusst überall geladene Skills nennt der Mensch in <Harness>/.claude/state/pollution-warn.json oder ~/.claude/pollution-warn.json: { "eigeneSkills": [...] }.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readJson, readText } from "../lib/files.mjs";
import { repoRoot } from "../lib/root.mjs";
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

function markdownFiles(dir) {
  let count = 0; let bytes = 0;
  for (const entry of entries(dir)) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { const inner = markdownFiles(file); count += inner.count; bytes += inner.bytes; }
    else if (entry.name.endsWith(".md")) { count += 1; bytes += fs.statSync(file).size; }
  }
  return { count, bytes };
}

/** Je Fund ein Satz und der Ordner, in dem er liegt. */
export function foreignMaterial({ harness, env, settings }) {
  const user = userFolder(env);
  const found = [];
  for (const [folder, one, many] of [["rules", "Regeldatei", "Regeldateien"], ["agents", "Agent", "Agenten"], ["commands", "Befehl", "Befehle"]]) {
    const { count, bytes } = markdownFiles(path.join(user, folder));
    if (count) found.push({ satz: `~/.claude/${folder}: ${count} ${count === 1 ? one : many} (${Math.max(1, Math.round(bytes / 1024))} KB)`, ordner: path.join(user, folder) });
  }
  const own = ownSkills(harness, env);
  const strange = entries(path.join(user, "skills")).filter((entry) => !own.has(entry.name) && !entry.name.startsWith(".")).map((entry) => entry.name);
  if (strange.length) {
    const shown = value(settings, "hinweise.namen");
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

// Das Gedächtnis eines Projekts in einem Konfigurationsordner von Claude: <Ordner>/projects/<Kennung>/memory.
function memoryOf(config, slug, label) {
  const folder = path.join(config, "projects", slug, "memory");
  const found = [];
  const index = readText(path.join(folder, "MEMORY.md"));
  for (const [at, line] of (index ?? "").split(/\r?\n/u).entries()) {
    const link = /^\s*-\s*\[[^\]]*\]\(([^)]+\.md)\)/u.exec(line);
    if (link && !fs.existsSync(path.join(folder, link[1]))) found.push(`${label}MEMORY.md Zeile ${at + 1}: ${link[1]} fehlt`);
    const hit = topics(line);
    if (hit.length) found.push(`${label}MEMORY.md Zeile ${at + 1}: ${hit.join(", ")}`);
  }
  for (const entry of entries(folder)) {
    if (!entry.isFile() || entry.name === "MEMORY.md" || !entry.name.endsWith(".md")) continue;
    const hit = topics(readText(path.join(folder, entry.name)) ?? "");
    if (hit.length) found.push(`${label}${entry.name}: ${hit.join(", ")}`);
  }
  return found;
}

/** Die Funde im Gedächtnis dieses Projekts: im Benutzerordner und in den Claude-Ordnern der Konten des Harness. */
export function memoryNotes({ harness, env, cwd }) {
  const slug = String(env.CLAUDE_PROJECT_DIR ?? repoRoot(cwd) ?? cwd).replace(/[^A-Za-z0-9]/gu, "-");
  const configs = [["", userFolder(env)]];
  const accounts = path.join(harness, ".accounts");
  for (const entry of entries(accounts)) if (entry.isDirectory()) configs.push([`[Konto ${entry.name}] `, path.join(accounts, entry.name, "claude")]);
  return configs.flatMap(([label, config]) => { try { return memoryOf(config, slug, label); } catch { return []; } });
}
