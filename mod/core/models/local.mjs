// Ein Agent in einer Sitzung kann kein lokales Modell benutzen. Darum startet der Harness für ihn einen eigenen Lauf im Hintergrund (Frage 31): Claude Code selbst,
// das über die Anthropic-Schnittstelle von Ollama (ab Fassung 0.14) mit dem lokalen Modell spricht. So hat der Lauf Werkzeuge und Sperren wie ein Agent.
// Vor dem Start gilt die Prüfkette aus harness-core/lokal/arbeit.mjs: Ollama auf diesem Rechner, Modell installiert, genug freier Speicher; sonst übernimmt Claude mit dem Grund.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claudeProgram } from "../lib/exec.mjs";
import { readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { ownEnvironment } from "../profiles/index.mjs";
import { freeGb, hasRoomFor } from "../system/memory.mjs";
import { localEndpoint, serverModels } from "./ollama.mjs";

const runsFolder = (harness) => path.join(runtimeDir(harness), "lokal");
const readState = (folder) => { try { return readJson(path.join(folder, "stand.json")); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; } };
// Solange der Lauf seine Prozessnummer noch nicht eingetragen hat, gilt er eine halbe Minute als im Start.
const running = (state) => state?.status === "laeuft" && (state.pid ? alive(state.pid) : Date.now() - Date.parse(state.gestartet) < 30000);
const de = (number) => number.toLocaleString("de-DE", { maximumFractionDigits: 1 });

// Die Rechte der rufenden Sitzung, nie mehr: „auto“ braucht eine Prüfung durch ein Claude-Modell und wird zu „Änderungen annehmen“.
const MODES = { default: "manual", acceptEdits: "acceptEdits", auto: "acceptEdits", plan: "plan", dontAsk: "dontAsk", bypassPermissions: "bypassPermissions" };

/** Alles, was den Lauf auf das lokale Modell festlegt. „ollama“ ist der Platzhalter, den Ollama als Anmeldung erwartet und nicht prüft. */
const pinned = (endpoint, model) => ({
  ANTHROPIC_BASE_URL: endpoint, ANTHROPIC_AUTH_TOKEN: "ollama", ANTHROPIC_API_KEY: "",
  ANTHROPIC_DEFAULT_OPUS_MODEL: model, ANTHROPIC_DEFAULT_SONNET_MODEL: model, ANTHROPIC_DEFAULT_HAIKU_MODEL: model, CLAUDE_CODE_SUBAGENT_MODEL: model,
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ROOTWORK_HARNESS_LOKAL: "1",
});

function environment(base, values) {
  const env = { ...base };
  // Nichts von der rufenden Sitzung und keine Anmeldung bei Claude; nur der Konfigurationsordner bleibt, damit Plugin und Sperren gelten.
  for (const name of Object.keys(env)) if (/^(?:CLAUDE|ANTHROPIC)/iu.test(name) && !/^CLAUDE_(?:CONFIG_DIR|CODE_GIT_BASH_PATH)$/iu.test(name)) delete env[name];
  return { ...env, ...values };
}

const roleText = (pluginRoot, type) => (readText(path.join(pluginRoot, "agents", `${type}.md`)) ?? "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, "").trim();

/** Räumt Läufe weg, die älter sind als die Einstellungen unbenutzter Sitzungen (sitzungenTage; 0 heißt nie). */
function removeOld(harness, days) {
  if (!days) return;
  let list = [];
  try { list = fs.readdirSync(runsFolder(harness)); } catch { return; }
  for (const name of list) {
    const folder = path.join(runsFolder(harness), name);
    const state = readState(folder);
    if (!running(state) && Date.now() - Date.parse(state?.gestartet ?? 0) > days * 86400000) fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Startet den Lauf und gibt { id, model, already } zurück, oder { reason }, wenn er nicht möglich ist. */
export async function startLocalRun(ctx, { type, model, prompt, permissionMode, isolation }) {
  if (isolation) return { reason: "Ein lokaler Lauf kann noch keine eigene Arbeitskopie anlegen." };
  const endpoint = localEndpoint(ctx.env);
  if (!endpoint) return { reason: "OLLAMA_HOST zeigt nicht auf diesen Rechner, und an einen anderen schickt der Harness keinen Auftrag." };
  const installed = await serverModels(ctx.env);
  if (!installed) return { reason: "Ollama läuft auf diesem Rechner nicht; starte die Ollama-App." };
  const found = installed.find((entry) => entry.name === model) ?? installed.find((entry) => entry.name === `${model}:latest`);
  if (!found) return { reason: `Das Modell ${model} ist in Ollama nicht installiert.` };

  const floorGb = ctx.settings.untergrenzeGb;
  const needGb = found.bytes / 1024 ** 3 + value(ctx.settings, "speicher.sitzungGb");
  const free = freeGb();
  if (!hasRoomFor({ needGb, floorGb, free })) return { reason: `Für ${found.name} reicht der freie Arbeitsspeicher nicht: Frei sind ${de(free)} GB, gebraucht werden etwa ${de(needGb)} GB, und ${de(floorGb)} GB sollen frei bleiben.` };

  // Derselbe Auftrag noch einmal, während er läuft, startet keinen zweiten Lauf.
  const mode = MODES[permissionMode] ?? "manual";
  const id = createHash("sha256").update([type, found.name, ctx.cwd, mode, prompt].join("\0")).digest("hex").slice(0, 8);
  const folder = path.join(runsFolder(ctx.harness), id);
  if (running(readState(folder))) return { id, model: found.name, already: true };
  removeOld(ctx.harness, value(ctx.settings, "sitzungenTage"));
  fs.rmSync(folder, { recursive: true, force: true });

  const values = pinned(endpoint, found.name);
  const env = environment(ownEnvironment(ctx), values);
  // Die Einstellungen des Aufrufs gehen denen des Projekts vor: So lenkt keine Datei den Lauf zu einem anderen Anbieter um.
  const settingsFile = path.join(folder, "einstellungen.json");
  writeJson(settingsFile, { env: values });
  const role = roleText(ctx.pluginRoot, type);
  const args = ["-p", "--model", found.name, "--permission-mode", mode, "--settings", settingsFile, "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    ...(role ? ["--append-system-prompt", role] : [])];
  writeText(path.join(folder, "auftrag.md"), prompt);
  writeJson(path.join(folder, "job.json"), { program: claudeProgram(env), args, cwd: ctx.cwd });
  writeJson(path.join(folder, "stand.json"), { id, typ: type, modell: found.name, status: "laeuft", gestartet: new Date().toISOString() });
  spawn(process.execPath, [fileURLToPath(new URL("./local-run.mjs", import.meta.url)), folder], { cwd: ctx.cwd, env, detached: true, stdio: "ignore", windowsHide: true }).unref();
  return { id, model: found.name, already: false };
}

const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

/** Liest das Ergebnis aus dem, was claude ausgegeben hat: die letzte Zeile vom Typ result. */
export function readOutcome(ran, log) {
  if (ran.hung) return { ok: false, reason: "Der Lauf hing (keine Ausgabe und keine Rechenarbeit) und wurde beendet.", text: "" };
  if (ran.spawnError) return { ok: false, reason: "Claude Code ließ sich nicht starten.", text: "" };
  const result = log.split(/\r?\n/u).reverse().map(parse).find((entry) => entry?.type === "result");
  const firstLine = (text) => String(text ?? "").trim().split("\n")[0];
  if (!result) return { ok: false, reason: `Der Lauf endete ohne Ergebnis: ${firstLine(ran.stderr) || `Ende-Code ${ran.code}`}`, text: "" };
  const text = typeof result.result === "string" ? result.result : "";
  const denied = [...new Set((result.permission_denials ?? []).map((entry) => String(entry?.tool_name ?? "")).filter(Boolean))];
  if (ran.code !== 0 || result.is_error === true || result.subtype !== "success") return { ok: false, reason: `Der Lauf ist gescheitert: ${firstLine(text) || firstLine(ran.stderr) || `Ende-Code ${ran.code}`}`, text, denied };
  return { ok: true, text, denied };
}

/** Wartet, bis der Lauf fertig ist. Ob er hängt, prüft er selbst; hier zählt nur, ob es seinen Prozess noch gibt. */
export async function waitForRun(harness, id, { pollMs = 1000 } = {}) {
  const folder = path.join(runsFolder(harness), String(id));
  if (!/^[0-9a-f]{8}$/u.test(String(id)) || !readState(folder)) throw new HarnessError(`Den Lauf „${id}“ gibt es nicht.`, "LAUF_UNBEKANNT");
  const finished = (state) => ({ abgelehnt: [], ...state, ergebnis: readText(path.join(folder, "ergebnis.md")) ?? "" });
  for (;;) {
    const state = readState(folder);
    if (state.status !== "laeuft") return finished(state);
    // Ein Prozess kann zwischen Lesen und Prüfen fertig geworden sein: dann zählt der neu gelesene Stand.
    if (!running(state) && readState(folder).status === "laeuft") return finished({ ...state, status: "gescheitert", grund: "Der Lauf wurde von außen beendet." });
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}
