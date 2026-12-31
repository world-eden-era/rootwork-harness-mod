// Agententypen und Wege des Plugins: Jeder `harness`-Befehl, Schalter, Einstellungsname und Skill, den ein Text nennt, muss es geben.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { AREAS, loadArea } from "../mod/core/cli.mjs";
import { HARNESS_FIELDS, LEVEL_FIELDS, TYPES } from "../mod/core/lib/defaults.mjs";
import { source } from "./helpers.mjs";

const markdown = (folder) => fs.readdirSync(folder, { recursive: true }).filter((name) => name.endsWith(".md")).map((name) => path.join(folder, name));
const agents = markdown(path.join(source, "agents"));
const skills = markdown(path.join(source, "skills"));
const skillNames = fs.readdirSync(path.join(source, "skills"));
const read = (file) => fs.readFileSync(file, "utf8");
const front = (file) => Object.fromEntries((/^---\n([\s\S]*?)\n---\n/u.exec(read(file).replaceAll("\r", ""))?.[1] ?? "").split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]));

test("Je Agententyp eine Datei ohne festes Modell, je Skill eine SKILL.md mit seinem Namen", () => {
  assert.deepEqual(agents.map((file) => path.basename(file, ".md")).sort(), [...TYPES].sort());
  for (const file of agents) {
    assert.equal(front(file).name, path.basename(file, ".md"));
    assert.ok(front(file).description);
    assert.equal(front(file).model, undefined);
  }
  for (const name of skillNames) {
    const found = front(path.join(source, "skills", name, "SKILL.md"));
    assert.equal(found.name, name);
    assert.ok(found.description, name);
  }
});

test("Jeder genannte harness-Befehl mit seinen Schaltern gibt es", async () => {
  let checked = 0;
  for (const file of [...agents, ...skills]) {
    for (const [, call] of read(file).matchAll(/`(harness [^`]+)`/gu)) {
      const [, area, command, ...rest] = call.split(/\s+/u);
      assert.ok(AREAS[area], `${file}: ${call}`);
      const entry = (await loadArea(area))[command];
      assert.ok(entry, `${file}: ${call}`);
      const known = new Set([...entry.hilfe.matchAll(/--[a-z-]+/gu)].map((match) => match[0]).concat("--projekt", area === "karte" ? "--typ" : "--projekt"));
      // Hinter dem freistehenden „--“ steht ein fremdes Programm mit eigenen Schaltern.
      for (const word of rest.join(" ").split(/(?:^|\s)--(?:\s|$)/u)[0].match(/--[a-z-]+/gu) ?? []) assert.ok(known.has(word), `${file}: ${call} (${word})`);
      checked += 1;
    }
  }
  assert.ok(checked > 25);
});

test("Genannte Einstellungen und Skills gibt es", () => {
  const fields = new Set([...Object.keys(HARNESS_FIELDS), ...Object.keys(LEVEL_FIELDS)]);
  // Die Skills aus dem Archiv von super-board und seinen Zusatzpaketen, die ein Text nennen darf; `plan`, `loop` und `run` bringt Claude Code oder super-board als Befehl mit.
  const outside = new Set(["super-board", "super-build", "super-qa", "super-review", "grill-me", "grilling", "to-spec", "to-tickets", "implement-spec", "wayfinder", "plan", "loop"]);
  for (const file of [...agents, ...skills]) {
    for (const [, field] of read(file).matchAll(/--feld ([a-zA-Z.]+)/gu)) assert.ok(fields.has(field), `${file}: ${field}`);
    for (const [, name] of read(file).matchAll(/(?:(?:Skills?|von) `|`\/)([a-z-]+)/gu)) assert.ok(skillNames.includes(name) || outside.has(name), `${file}: ${name}`);
  }
});

test("Mängel an Karten fallen im Backlog auf, bevor der Mensch freigibt: „lint“ von super-board sieht nur freigegebene Karten", () => {
  const skill = read(path.join(source, "skills", "board-abarbeiten", "SKILL.md"));
  const at = (words) => { const found = skill.indexOf(words); assert.ok(found >= 0, words); return found; };
  const steps = [at("harness karte liste --spalte Backlog"), at("references/lint.md"), at("**Sind sie freigegeben?**"), at("prüft jetzt `/super-board lint`"), at("/super-board run")];
  assert.deepEqual([...steps].sort((a, b) => a - b), steps);
});
