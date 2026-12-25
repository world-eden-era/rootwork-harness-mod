// Was das Einrichten im Projekt angelegt oder geändert hat: vorher und nachher ansehen, damit „entfernen“ genau das zurücknimmt und nichts anderes.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/exec.mjs";

const PLACES = [".claude", ".agents", ".codex", ".opencode", "AGENTS.md", "CLAUDE.md", "skills-lock.json", ".gitignore", "docs/agents/issue-tracker.md", "docs/super-board"];
const SKIP = new Set(["worktrees", "node_modules", "__pycache__"]);

const look = (file) => {
  let stat;
  try { stat = fs.lstatSync(file); } catch { return null; }
  if (stat.isSymbolicLink()) return { link: fs.readlinkSync(file) };
  return stat.isFile() ? { data: fs.readFileSync(file) } : { folder: true };
};
const mark = (entry) => entry.link !== undefined ? `link:${entry.link}` : createHash("sha256").update(entry.data).digest("hex");

export function snapshot(dir) {
  const files = new Map();
  const folders = new Set();
  const visit = (rel) => {
    const entry = look(path.join(dir, rel));
    if (!entry) return;
    if (!entry.folder) { files.set(rel, entry); return; }
    folders.add(rel);
    for (const name of fs.readdirSync(path.join(dir, rel))) if (!SKIP.has(name)) visit(`${rel}/${name}`);
  };
  for (const place of PLACES) {
    // Auch die Ordner darüber: Entstehen sie erst beim Einrichten, gehen sie beim Entfernen wieder.
    const parts = place.split("/");
    for (let depth = 1; depth < parts.length; depth += 1) if (look(path.join(dir, ...parts.slice(0, depth)))?.folder) folders.add(parts.slice(0, depth).join("/"));
    visit(place);
  }
  return { files, folders };
}

export const emptyRecord = () => ({ installed: null, created: {}, changed: {}, folders: [], excluded: [] });

/** Trägt in `record` ein, was sich seit `before` getan hat. Wer eine Datei selbst geändert hat, behält sie: Ihr alter Vermerk bleibt stehen. */
export function note(record, before, dir) {
  const after = snapshot(dir);
  let changes = 0;
  for (const [rel, entry] of after.files) {
    const old = before.files.get(rel);
    if (old && mark(old) === mark(entry)) continue;
    changes += 1;
    if (!old) record.created[rel] = mark(entry);
    else if (record.created[rel] !== undefined) { if (record.created[rel] === mark(old)) record.created[rel] = mark(entry); }
    else if (record.changed[rel]) { if (record.changed[rel].after === mark(old)) record.changed[rel].after = mark(entry); }
    else record.changed[rel] = { after: mark(entry), before: old.link !== undefined ? { link: old.link } : { data: old.data.toString("base64") } };
  }
  record.folders = [...new Set([...record.folders, ...[...after.folders].filter((rel) => !before.folders.has(rel))])];
  return changes;
}

/** Die Dateien aus dem Vermerk, die noch in keinem Commit stehen: Mit ihnen hält super-board jeden Lauf an. */
export async function unsaved(dir, record) {
  const own = new Set([...Object.keys(record?.created ?? {}), ...Object.keys(record?.changed ?? {})]);
  if (!own.size) return [];
  const ran = await run("git", ["-C", dir, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", ...PLACES.filter((place) => look(path.join(dir, place)))]);
  return ran.code === 0 ? ran.stdout.split("\0").map((line) => line.slice(3)).filter((rel) => own.has(rel)) : [];
}
/** Der Satz dazu, oder null. */
export const unsavedSentence = (files) => files.length ? `${files.length === 1 ? "Eine Datei" : `${files.length} Dateien`} der Einrichtung ${files.length === 1 ? "ist" : "sind"} noch nicht eingecheckt; so lange beginnt super-board keinen Lauf. Sie gehören ins Git des Projekts.` : null;

/** Nimmt zurück, was im Vermerk steht; liefert die Dateien, die seitdem jemand geändert hat und die darum bleiben. */
export function undo(dir, record) {
  const kept = [];
  const restore = (rel, expected, before) => {
    const file = path.join(dir, rel);
    const now = look(file);
    if (!now) return;
    if (now.folder || mark(now) !== expected) { kept.push(rel); return; }
    fs.unlinkSync(file);
    if (before?.link !== undefined) fs.symlinkSync(before.link, file);
    else if (before) fs.writeFileSync(file, Buffer.from(before.data, "base64"));
  };
  for (const [rel, hash] of Object.entries(record.created)) restore(rel, hash, null);
  for (const [rel, { after, before }] of Object.entries(record.changed)) restore(rel, after, before);
  for (const rel of [...record.folders].sort((a, b) => b.length - a.length)) {
    try { fs.rmdirSync(path.join(dir, rel)); } catch { /* nicht leer: dort liegt noch etwas anderes */ }
  }
  return kept;
}
