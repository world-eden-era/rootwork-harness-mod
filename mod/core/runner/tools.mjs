// Die Programme, die super-board unter Windows braucht und Git für Windows nicht mitbringt: python3, jq und pgrep. Geprüft wird in derselben Git-Bash, in der es später läuft.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isFile, readText, writeText } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { value } from "../lib/settings.mjs";
import { bashProgram } from "../software/super-board.mjs";
import { withPath } from "./environment.mjs";
import { lastLine, outside } from "./outside.mjs";

const PGREP = path.join(path.dirname(fileURLToPath(import.meta.url)), "files", "pgrep");
// `[g]`: So findet die Probe nicht sich selbst. pgrep endet ohne Treffer mit 1, ein kaputter Ersatz mit 2.
const CHECKS = {
  python3: { command: "python3 -c 'import sys; print(sys.version_info[0])'", good: (ran) => ran.code === 0 && ran.stdout.trim() === "3" },
  jq: { command: "jq --version", good: (ran) => ran.code === 0 },
  pgrep: { command: "pgrep -f 'rootwork-harness-[g]ibt-es-nicht'", good: (ran) => ran.code === 1 },
};

/** Die Umgebung mit dem Suchpfad, den Windows neuen Programmen gibt: Was eben installiert wurde, kennt dieser Prozess sonst nicht. */
export async function freshEnvironment(ctx, out, env = ctx.env) {
  if (out.platform !== "win32") return env;
  const asked = await out.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }; [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"], { timeoutMs: 60000 });
  return withPath(env, { last: asked.code === 0 ? asked.stdout.trim().split(";") : [] }, out);
}

/** Welche der drei Programme in der Git-Bash fehlen; ohne Git-Bash steht nur sie da. */
export async function missingPrograms(ctx, out, env) {
  const bash = bashProgram(env);
  if (!bash) return ["Git für Windows"];
  const missing = [];
  // Als Anmelde-Shell: Nur sie nimmt den Ordner bin des Benutzers dazu, in dem der Ersatz für pgrep liegt.
  for (const [name, { command, good }] of Object.entries(CHECKS)) if (!good(await out.run(bash, ["-lc", command], { env, timeoutMs: 60000 }))) missing.push(name);
  return missing;
}

async function winget(ctx, out, id, name) {
  out.note(`installiere ${name} …`);
  const ran = await out.run("winget", ["install", "--id", id, "-e", "--silent", "--accept-package-agreements", "--accept-source-agreements"], { env: ctx.env, timeoutMs: value(ctx.settings, "runner.installierenMinuten") * 60000 });
  if (ran.missing) return `${name}: Das Installationsprogramm von Windows (winget) gibt es auf diesem Rechner nicht.`;
  return ran.code === 0 ? null : `${name}: ${lastLine(ran)}`;
}

/** python3 ist unter Windows eine Kopie von python.exe daneben. Der Verweis auf den Microsoft Store zählt nicht: Er startet kein Python. */
async function placePython(ctx, out, env) {
  const real = async () => {
    const found = await out.run("where.exe", ["python"], { env, timeoutMs: 60000 });
    for (const file of found.stdout.split(/\r?\n/u).map((line) => line.trim()).filter((line) => line && !/\\WindowsApps\\/iu.test(line))) if ((await out.run(file, ["--version"], { env, timeoutMs: 60000 })).code === 0) return file;
    const installed = path.join(out.home, "AppData", "Local", "Programs", "Python", "Python312", "python.exe");
    return isFile(installed) ? installed : null;
  };
  let python = await real();
  const problem = python ? null : await winget(ctx, out, "Python.Python.3.12", "Python");
  if (problem) return problem;
  python ??= await real();
  if (!python) return "Python: Nach dem Installieren ist das Programm nicht zu finden.";
  const copy = path.join(path.dirname(python), "python3.exe");
  if (!isFile(copy)) fs.copyFileSync(python, copy);
  return null;
}

function placePgrep(out) {
  writeText(path.join(out.home, "bin", "pgrep"), readText(PGREP).replaceAll("\r\n", "\n"));
  return null;
}

/** „harness runner werkzeuge“: legt an, was fehlt, und prüft danach noch einmal. */
export async function setUpTools(ctx) {
  const out = outside(ctx);
  if (out.platform !== "win32") return done("Unter macOS und Linux kommen python3, jq und pgrep aus der Paketverwaltung; hier ist nichts anzulegen.", { ergebnis: "nicht-windows", angelegt: [], fehlt: [] });
  const before = await missingPrograms(ctx, out, await freshEnvironment(ctx, out));
  if (before.includes("Git für Windows")) throw new HarnessError("Auf diesem Rechner fehlt Git für Windows. Installiere es und versuch es noch einmal.", "GIT_FEHLT", { fehlt: before });
  const problems = [];
  for (const name of before) {
    const env = await freshEnvironment(ctx, out);
    problems.push(name === "python3" ? await placePython(ctx, out, env) : name === "jq" ? await winget(ctx, out, "jqlang.jq", "jq") : placePgrep(out));
  }
  const missing = before.length ? await missingPrograms(ctx, out, await freshEnvironment(ctx, out)) : [];
  if (missing.length) throw new HarnessError(`Es fehlt noch: ${missing.join(", ")}. ${problems.filter(Boolean).join(" ")}`.trim(), "WERKZEUG_FEHLT", { angelegt: before.filter((name) => !missing.includes(name)), fehlt: missing });
  return done(before.length ? `Angelegt: ${before.join(", ")}. Alle Programme für den Agenten sind da.` : "Alle Programme für den Agenten sind schon da.", { ergebnis: before.length ? "angelegt" : "vorhanden", angelegt: before, fehlt: [] });
}
