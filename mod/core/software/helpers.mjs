// Die Skills anderer Autoren, die super-board vor jedem Lauf verlangt (super-board-skills-ready.py). Sein eigenes get.sh holt sie über npx in der gerade neuesten Fassung und lässt zwei
// Pflicht-Skills aus; dann hält „/super-board run“ sofort an (gemessen am 24.12.2026 an einer frischen Einrichtung). Hier sind es feste Fassungen mit Prüfsumme, aus der Liste der
// Fremdpakete des alten Harness (einrichtung-fremdpakete.mjs, dort gelesen und bewertet).
import fs from "node:fs";
import path from "node:path";
import { isFile } from "../lib/files.mjs";
import { archive, files } from "./packs.mjs";

const pack = (repo, commit, sha256, skills) => Object.freeze({ name: repo, commit, sha256, skills, url: `https://codeload.github.com/${repo}/tar.gz/${commit}` });
/** `skills`: Der erste Treffer ist der Name des Skills, der zweite der Weg darin. */
export const HELPERS = Object.freeze([
  pack("mattpocock/skills", "b0618bc436ad893b3c5e84e55fba86586d34a404", "ad9a18f18a387c691e715dc5a3f303ce5951697d42a97702b71fa30f1eec547f", /^skills\/(?:engineering|productivity)\/([^/]+)\/(.+)$/u),
  pack("obra/superpowers", "8ca22dba9a94f28898bbce59f2537ff4d87c747d", "29714b2c4c727ecc6600f9e5982a0dcbb829860ba79626f1941a0f233e85331a", /^skills\/(verification-before-completion)\/(.+)$/u),
  pack("anthropics/knowledge-work-plugins", "ae1513ea94dcb74a7f1505ddcf3b0ec3fab327f1", "6cc0a190c0d563e86aae199c5b07999a7e2d0bcbc640a348b725012388ef9baf", /^engineering\/skills\/(testing-strategy)\/(.+)$/u),
]);

/** Was super-board immer braucht (REGISTRY in super-board-skills-ready.py) und was die Wege zum Fragen, Planen und Zerlegen nehmen. */
export const NEEDED = ["implement", "tdd", "codebase-design", "code-review", "diagnosing-bugs", "verification-before-completion", "testing-strategy", "grilling", "to-spec", "to-tickets"];

export const packsOf = (ctx) => ctx.superBoard?.helpers ?? HELPERS;

/** Schreibt die Skills eines Pakets in `target`; einen Skill, den es dort schon gibt, lässt es, wie er ist. Liefert die neuen Namen. */
export async function unpack(ctx, entry, target) {
  const file = await archive(ctx, entry);
  const own = new Set();
  const added = new Set();
  for (const { name, data, ausfuehrbar } of files(file)) {
    const [, skill, rest] = entry.skills.exec(name) ?? [];
    if (!skill || own.has(skill)) continue;
    const folder = path.join(target, skill);
    if (!added.has(skill) && fs.existsSync(folder)) { own.add(skill); continue; }
    added.add(skill);
    fs.mkdirSync(path.dirname(path.join(folder, rest)), { recursive: true });
    fs.writeFileSync(path.join(folder, rest), data, { mode: ausfuehrbar ? 0o755 : 0o644 });
  }
  return [...added];
}

/** Legt im Projekt an, was an Zusatz-Skills fehlt, mit den Lizenztexten der Pakete. */
export async function addHelpers(ctx, dir) {
  const added = [];
  for (const entry of packsOf(ctx)) {
    const fresh = await unpack(ctx, entry, path.join(dir, ".claude", "skills"));
    if (!fresh.length) continue;
    added.push(...fresh);
    for (const { name, data } of files(await archive(ctx, entry))) {
      if (!/^LICEN[CS]E(?:\.\w+)?$/iu.test(name)) continue;
      const target = path.join(dir, ".claude", "super-board", "lizenzen", `${entry.name.replaceAll("/", "-")}.txt`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
    }
  }
  return added;
}

/** Die Skills aus NEEDED, die weder im Projekt noch im Benutzerordner von Claude liegen. */
export function helpersMissing(ctx, dir) {
  const user = ctx.env.CLAUDE_CONFIG_DIR || path.join(ctx.env.USERPROFILE || ctx.env.HOME || "", ".claude");
  return NEEDED.filter((name) => ![path.join(dir, ".claude"), user].some((base) => isFile(path.join(base, "skills", name, "SKILL.md"))));
}
