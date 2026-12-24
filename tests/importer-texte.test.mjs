// Was Anleitung und Unterlagen zum Import sagen: Veröffentlicht wird nie nebenbei, und die Vorlage der Arbeitswege liegt im Repo, wo die Entscheidungen sie nennen.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { repo, source } from "./helpers.mjs";

const read = (...parts) => fs.readFileSync(path.join(...parts), "utf8").replaceAll("\r", "");

test("Die Import-Anleitung veröffentlicht nichts von selbst; sie verweist auf den Skill, der vorher fragt", () => {
  const text = read(source, "skills", "import", "SKILL.md");
  const zeilen = text.split("\n").filter((zeile) => /veröffentlich/iu.test(zeile));
  assert.equal(zeilen.length, 1);
  assert.match(zeilen[0], /Veröffentlicht wird dabei nichts.*Skill `roadmap`/u);
  assert.doesNotMatch(text, /roadmap\.adresse/u);
  assert.match(read(source, "skills", "roadmap", "SKILL.md"), /\*\*Veröffentlichen:\*\* Nur wenn der Mensch es will/u);
});

test("Die Grafik der Arbeitswege liegt dort, wo die Entscheidungen auf sie verweisen", () => {
  const teil5 = read(repo, "docs", "entscheidungen-orchestrator.md").split("\n# Teil 5")[1];
  const ziele = [...teil5.matchAll(/\]\((grafik\/[^)]+)\)/gu)].map((hit) => hit[1]);
  assert.ok(ziele.includes("grafik/vier-arbeitswege.png") && ziele.includes("grafik/vier-arbeitswege.html"), ziele.join());
  for (const ziel of ziele) assert.ok(fs.statSync(path.join(repo, "docs", ziel)).size > 1000, ziel);
});
