// Der abgetrennte Lauf mit einem lokalen Modell (gestartet von local.mjs): claude starten, über Stille wachen, Stand und Ergebnis ablegen.
import fs from "node:fs";
import path from "node:path";
import { readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { runWatched } from "../lib/watch/silence-watch.mjs";
import { readOutcome } from "./local.mjs";

const folder = process.argv[2];
const file = (name) => path.join(folder, name);
const state = { ...readJson(file("stand.json")), pid: process.pid };
writeJson(file("stand.json"), state);

let outcome;
try {
  const { program, args, cwd } = readJson(file("job.json"));
  // Ein Skript statt eines Programms (Tests) läuft mit diesem Node.
  const [command, first] = program.endsWith(".mjs") ? [process.execPath, [program]] : [program, []];
  const output = file("ausgabe.jsonl");
  const ran = await runWatched(command, [...first, ...args], { cwd, env: process.env, input: readText(file("auftrag.md")), outputFile: output });
  outcome = readOutcome(ran, readText(output) ?? "");
  // Der Mitschnitt ist groß und wird nur gebraucht, um einen Fehler zu finden.
  if (outcome.ok) for (const name of [output, `${output}.stderr`]) fs.rmSync(name, { force: true });
} catch (error) {
  outcome = { ok: false, reason: `Der Lauf ist abgebrochen: ${error.message}`, text: "" };
}
writeText(file("ergebnis.md"), outcome.text);
writeJson(file("stand.json"), { ...state, status: outcome.ok ? "fertig" : "gescheitert", grund: outcome.reason ?? null, abgelehnt: outcome.denied ?? [], beendet: new Date().toISOString() });
