// Ein Lauf ohne offene Sitzung: prüfen, ob jetzt gearbeitet werden darf, super-board starten und dabeibleiben. Die geplante Aufgabe ruft das alle paar Minuten auf; meist heißt die Antwort
// „jetzt nicht“ und kostet wenig. Beendet wird nur, was dieser Lauf selbst gestartet hat, und zuerst immer sauber über das Stop-Skript von super-board.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDirectory, readJson, writeJson } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { terminalCommand } from "../lib/root.mjs";
import { effective, value } from "../lib/settings.mjs";
import { bashProgram } from "../software/super-board.mjs";
import { boardForRun, requireBoard, RUN_SCRIPT, STOP_SCRIPT, tickSeconds } from "./board.mjs";
import { boardValues } from "../software/local.mjs";
import { accountEnvironment, claudeIdentity, githubIdentity, runEnvironment } from "./environment.mjs";
import { mayUpload, obstacles } from "./inspect.mjs";
import { chooseAccount, fetchLimits, probe } from "./limits.mjs";
import { outside } from "./outside.mjs";
import { accountPlace, boardOf, filesOf, projectOf, requireHost, runnerDir } from "./place.mjs";

/** So viele Protokolle von Läufen, die etwas getan haben, bleiben je Board liegen. */
const KEPT_LOGS = 20;
// Der Runner von super-board und seine Arbeiter, an ihrer Befehlszeile erkannt; die Hülle einer Sitzung, die das Skript nur nennt, zählt nicht. Beide Formen der Arbeiter: bis und ab 3.3.0.
const RUNNER = /^"?[^"]*bash(\.exe)?"?\s+(?!-)\S*super-board-run\.sh(\s|$)/u;
const WORKER = /^"?[^"]*(sh|claude)(\.exe)?"?\s+(?:\S*\/claude\s+)?-p\s+"?(?:First operation:.*?)?Run super-[a-z]+ .*super-board run/u;

export const inWords = (iso) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const readState = (files) => { try { return readJson(files.state) ?? {}; } catch { return {}; } };

/** Der laufende Lauf dieses Harness, { board, pid, seit }, oder null. Nach einem Neustart gehört dieselbe Nummer einem anderen Programm; eine Sperre von davor gilt nicht mehr. */
export function running(out, files) {
  let lock = null;
  try { lock = readJson(files.lock); } catch { /* halb geschrieben: der Lauf ist abgebrochen */ }
  if (!lock?.pid || lock.pid === out.pid || new Date(lock.seit) < out.bootedAt()) return null;
  return out.alive(lock.pid) ? lock : null;
}

/** Nimmt die Sperre: null, sonst wer sie hat. */
function take(out, files, board) {
  const busy = running(out, files);
  if (busy) return busy;
  fs.rmSync(files.lock, { force: true });
  try { fs.writeFileSync(files.lock, `${JSON.stringify({ board, pid: out.pid, seit: out.now().toISOString() })}\n`, { flag: "wx" }); return null; }
  catch (error) { if (error.code === "EEXIST") return { board }; throw error; }
}

/** Ob ein Runner arbeitet, den nicht dieser Harness gestartet hat: von Hand oder aus einem anderen Harness. */
async function otherRunner(out) {
  const asked = out.platform === "win32"
    ? await out.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }"], { timeoutMs: 60000 })
    : await out.run("ps", ["-eo", "args"], { timeoutMs: 60000 });
  if (asked.code !== 0) throw new HarnessError("Es lässt sich nicht feststellen, ob auf diesem Rechner schon ein Agent arbeitet. Darum startet keiner.", "PROZESSE");
  return asked.stdout.split("\n").map((line) => line.trim()).some((line) => RUNNER.test(line) || WORKER.test(line));
}

const notNow = (satz) => ({ satz });

/** Alles, was vor dem Start stimmen muss: gibt { satz }, wenn es nur jetzt nicht geht, sonst, womit gestartet wird. Was ein Mensch beheben muss, ist ein Fehler. */
async function prepare({ ctx, out, board, host, dir, state, save }) {
  if (!isDirectory(dir)) throw new HarnessError(`Das Projekt ${dir} fehlt. Richte den Agenten noch einmal ein.`, "PROJEKT_FEHLT");
  const config = requireBoard(dir, board);
  const laufart = effective(ctx.settings, { projekt: host.projekt }, "laufart").wert;
  if (laufart !== "claude-p") throw new HarnessError(`Im Projekt ${host.projekt} steht die Laufart auf ${laufart}, der Agent arbeitet aber ohne Sitzung. Umstellen: ${terminalCommand(["einstellung", "setzen", "--feld", "laufart", "--wert", "claude-p", "--projekt", host.projekt])}`, "LAUFART");
  if (!mayUpload(ctx, host.projekt)) throw new HarnessError(`Im Projekt ${host.projekt} darf der Agent seine Zweige nicht hochladen, dann bliebe jede Karte bei ihm liegen. Erlauben: ${terminalCommand(["einstellung", "setzen", "--feld", "zweigeHochladen", "--wert", "ja", "--projekt", host.projekt])}`, "HOCHLADEN");
  if (await otherRunner(out)) return notNow("Auf diesem Rechner arbeitet schon ein Agent an einem Board. Es geht immer nur einer.");

  // Jedes Konto dieses Rechners hat sein eigenes Lesetoken; für alle gilt dasselbe Board, also genügt das erste, das es gibt.
  const places = [...new Set(Object.values(host.konten))].map((slug) => accountPlace(ctx.harness, slug));
  const { tokenFile } = places.find((place) => fs.existsSync(place.tokenFile)) ?? places[0];
  const account = chooseAccount(await fetchLimits(ctx, out, { host, board, tokenFile }), host);
  const { slug } = account;

  // Ein Halt gilt für das Konto und die Schwelle, bei denen er entstand; ändert jemand eins davon in Rootwork, wird neu gefragt.
  const { halt } = state;
  const same = halt?.konto === account.name && halt.schwelle === account.schwelle;
  if (same && halt.bis && new Date(halt.bis) > out.now()) return notNow(`${halt.grund}. Weiter geht es ab ${inWords(halt.bis)}.`);

  const inTheWay = obstacles(ctx, { repo: host.projekt, slug });
  if (inTheWay.length) throw new HarnessError(inTheWay.join(" "), "NICHT_BEREIT");
  const agent = value(ctx.settings, "board.agentenkonto");
  const identity = await githubIdentity(out, accountEnvironment(ctx, out, slug));
  if (identity.login.toLowerCase() !== agent.toLowerCase()) throw new HarnessError(`Im Konto ${slug} ist bei GitHub ${identity.login} angemeldet, der Agent heißt aber ${agent}.`, "FALSCHES_GITHUB");
  const claude = await claudeIdentity(ctx, out, slug, os.tmpdir());
  if (!claude.angemeldet) throw new HarnessError(`Im Konto ${slug} ist niemand bei Claude angemeldet: ${terminalCommand(["konto", "login", "claude", "--konto", slug])}`, "CLAUDE_ANMELDUNG");
  if (claude.email?.toLowerCase() !== account.anmeldung.toLowerCase()) throw new HarnessError(`Im Konto ${slug} ist bei Claude ${claude.email ?? "ein unbekanntes Konto"} angemeldet, in Rootwork steht ${account.anmeldung}. Mit einem anderen Abo startet der Agent nicht.`, "FALSCHES_CLAUDE");

  const bash = bashProgram(ctx.env);
  const env = runEnvironment(ctx, out, { slug, identity, bash });
  // Die Aufgabe fragt öfter, als sich das Limit ändert: Höchstens einmal je Takt des Boards kostet das eine Anfrage.
  const fresh = !halt && state.limit?.konto === account.name && out.now() - new Date(state.limit.gelesenAm) < tickSeconds(config) * 1000;
  if (!fresh) {
    const seen = await probe(ctx, out, env, account.schwelle);
    if (seen.fehler) throw new HarnessError(`Claude antwortet im Konto ${slug} nicht: ${seen.fehler}`, "PROBE");
    state.limit = { gelesenAm: out.now().toISOString(), konto: account.name };
    state.halt = seen.halt && { ...seen.halt, konto: account.name, schwelle: account.schwelle };
    save();
    if (seen.halt) return notNow(`${seen.halt.grund}.${seen.halt.bis ? ` Weiter geht es ab ${inWords(seen.halt.bis)}.` : ""}`);
  }
  return { account, config, env, bash, slug: boardForRun(dir, board, config, agent, effective(ctx.settings, { projekt: host.projekt }, "nachMain").wert === true, boardValues(ctx.settings, { projekt: host.projekt })) };
}

/** Startet super-board und bleibt, bis es fertig ist. In jedem Takt kommt die Frage nach dem Limit; ist Schluss, hält es an. */
async function work({ ctx, out, files, dir, state, save }, { account, config, env, bash, slug }) {
  const started = out.now();
  const logFile = files.run(started);
  // Mit „w“ geöffnet, nie mit „a“: Ein Handle, das nur anhängen darf, lässt die Git-Bash still scheitern.
  const log = fs.openSync(logFile, "w");
  const say = (text) => fs.writeSync(log, `=== ${out.now().toISOString()} ${text}\n`);
  const start = (script) => out.spawn(bash, [script, slug], { cwd: dir, env, stdio: ["ignore", log, log], windowsHide: true, detached: out.platform !== "win32" });
  let halt = null; let grace = null; let asking = false; let over = false;

  say(`Lauf für das Konto ${account.name}`);
  state.letzterLauf = { start: started.toISOString() };
  save();
  const child = start(RUN_SCRIPT);
  const stop = (why) => {
    halt = why;
    state.halt = { ...why, konto: account.name, schwelle: account.schwelle };
    save();
    say(`Halt: ${why.grund}`);
    grace = out.timer.setTimeout(() => { say("Das Anhalten dauert zu lange, der Lauf wird beendet."); out.end(child); }, value(ctx.settings, "runner.fristMinuten") * 60000);
    start(STOP_SCRIPT).once("error", (error) => { if (!over) say(`Das Stop-Skript startet nicht: ${error.message}`); });
  };
  const watch = out.timer.setInterval(async () => {
    if (halt || asking) return;
    asking = true;
    const seen = await probe(ctx, out, env, account.schwelle);
    asking = false;
    if (over || halt) return;
    if (seen.fehler) say(`Die Frage nach dem Limit ging nicht: ${seen.fehler}`);
    else { state.limit = { gelesenAm: out.now().toISOString(), konto: account.name }; save(); }
    if (seen.halt) stop(seen.halt);
    // Ohne Anmeldung scheitert jeder weitere Auftrag; besser halten, als alle Karten einmal vergeblich anzufassen.
    else if (seen.abgemeldet) stop({ grund: `${seen.fehler} (Konto ${account.slug})`, bis: null });
  }, tickSeconds(config) * 1000);
  const ended = await new Promise((resolve) => { child.once("error", (error) => resolve({ code: null, error })); child.once("close", (code) => resolve({ code })); });
  over = true;
  out.timer.clearInterval(watch);
  if (grace) out.timer.clearTimeout(grace);
  fs.closeSync(log);

  const cards = (fs.readFileSync(logFile, "utf8").match(/\] dispatch lane=/gu) ?? []).length;
  // Ein Lauf, der nichts zu tun fand, hinterlässt nichts.
  const quiet = !cards && !halt && ended.code === 0;
  if (quiet) fs.rmSync(logFile, { force: true });
  state.letzterLauf = { ...state.letzterLauf, ende: out.now().toISOString(), auftraege: cards, ausgang: ended.code, ...(halt ? { halt: halt.grund } : {}), ...(quiet ? {} : { protokoll: logFile }) };
  save();
  tidy(files);
  const daten = { gestartet: true, auftraege: cards, ausgang: ended.code, protokoll: quiet ? null : logFile, halt: halt?.grund ?? null };
  if (halt) return done(`Angehalten: ${halt.grund}.${halt.bis ? ` Weiter geht es ab ${inWords(halt.bis)}.` : ""}`, daten);
  if (ended.code !== 0) throw new HarnessError(`super-board ist mit einem Fehler geendet (${ended.error?.message ?? `Ausgang ${ended.code}`}). Was geschah, steht in ${logFile}.`, "SUPER_BOARD", daten);
  return done(cards ? `Der Lauf ist fertig, ${cards === 1 ? "ein Auftrag wurde" : `${cards} Aufträge wurden`} vergeben.` : "Auf dem Board war nichts zu tun.", daten);
}

/** Behält die neuesten Protokolle; der Name trägt die Zeit. */
function tidy(files) {
  const prefix = path.basename(files.run(new Date(0))).split(".lauf-")[0];
  const dir = path.dirname(files.state);
  const logs = fs.readdirSync(dir).filter((name) => name.startsWith(`${prefix}.lauf-`) && name.endsWith(".log")).sort();
  for (const name of logs.slice(0, -KEPT_LOGS)) fs.rmSync(path.join(dir, name), { force: true });
}

export async function runBoard(ctx, args) {
  const out = outside(ctx);
  const board = boardOf(args);
  const files = filesOf(ctx.harness, board);
  const host = requireHost(ctx.harness, board);
  fs.mkdirSync(runnerDir(ctx.harness), { recursive: true });
  const busy = take(out, files, board);
  if (busy) return done(`Der Agent arbeitet gerade am Board ${busy.board}. Auf einem Rechner geht immer nur ein Lauf.`, { gestartet: false });
  const state = readState(files);
  const save = () => writeJson(files.state, state);
  // Das Fenster der Aufgabe ist verborgen: Was der letzte Versuch ergab, steht darum im Stand.
  const remember = (satz, ok) => { state.letzterVersuch = { um: out.now().toISOString(), ok, satz }; save(); };
  const job = { ctx, out, board, files, host, dir: projectOf(ctx.harness, host), state, save };
  try {
    const ready = await prepare(job);
    const result = ready.satz ? done(ready.satz, { gestartet: false }) : await work(job, ready);
    remember(result.satz, true);
    return result;
  } catch (error) {
    remember(error.message, false);
    throw error;
  } finally {
    fs.rmSync(files.lock, { force: true });
  }
}
