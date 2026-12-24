// Jeder Skill des Plugins heißt wie sein Ordner, und worauf ein Text des Plugins verweist (Befehl, Skill), das gibt es.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { AREAS, loadArea } from "../mod/core/cli.mjs";

const mod = path.join(import.meta.dirname, "..", "mod");
const skills = fs.readdirSync(path.join(mod, "skills"));
const read = (file) => fs.readFileSync(path.join(mod, file), "utf8").replaceAll("\r", "");
const files = fs.readdirSync(mod, { recursive: true }).map(String).filter((file) => /\.(?:mjs|ts|tsx|md)$/u.test(file) && !file.startsWith("tests"));

test("Jeder Skill heißt wie sein Ordner und sagt, wann er dran ist", () => {
  for (const name of skills) assert.match(read(path.join("skills", name, "SKILL.md")), new RegExp(`^---\nname: ${name}\ndescription: .+Nimm ihn, .+\n---\n`, "u"));
  for (const name of ["projekt-anlegen", "sichern", "roadmap", "import", "arbeitsweg", "board-abarbeiten"]) assert.ok(skills.includes(name), name);
});

test("Jeder Befehl und jeder Skill, den ein Text des Plugins nennt, ist da", async () => {
  const commands = Object.fromEntries(await Promise.all(Object.keys(AREAS).map(async (area) => [area, await loadArea(area)])));
  let seen = 0;
  for (const file of files) {
    const text = read(file);
    for (const [, area, command] of text.matchAll(/[`„"]harness ([a-z]+) ([a-z][a-z-]*)/gu)) {
      seen += 1;
      assert.ok(commands[area]?.[command], `${file}: „harness ${area} ${command}“ gibt es nicht`);
    }
    // super-build, super-qa und super-review bringt super-board ins Projekt mit.
    for (const [, name] of text.matchAll(/Skill [`„]([a-z-]+)[`“]/gu)) assert.ok(skills.includes(name) || name.startsWith("super-"), `${file}: den Skill „${name}“ gibt es nicht`);
  }
  assert.ok(seen > 40, `nur ${seen} Befehle gefunden`);
});
