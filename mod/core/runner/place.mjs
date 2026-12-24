// Wo der Runner eines Boards seine Dateien hat, was beim Einrichten angegeben wird und die Host-Datei. In ihr steht nur, was an diesem Rechner hängt: Projekt, Zweig, Adresse der Grenzen und
// zu jedem Konto aus Rootwork der Konten-Ordner hier. Grenzen stehen dort nie (die liefert Rootwork bei jedem Start) und nie ein Zugang.
import fs from "node:fs";
import path from "node:path";
import { kontenEinstellungen, kontoSlug, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { cliEintrag, liesRegister } from "../accounts/register.mjs";
import { isDirectory, readJson } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectsDir, runtimeDir } from "../lib/root.mjs";

/** Das Konto, unter dem der Agent auf einem Firmenrechner arbeitet, wenn es keins mit dem Namen aus Rootwork gibt; der Installer meldet es unter diesem Namen an. */
const AGENT = "agent";

const text = (value) => (typeof value === "string" ? value : "");
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Der Slug des Boards, in der Form, die auch Rootwork verlangt: Er wird zu Dateinamen, zum Namen der Aufgabe und zu einem Argument. */
export function boardOf(args) {
  const board = text(args.board);
  if (!board) throw new HarnessError("Es fehlt, um welches Board es geht (--board <Slug>).", "BOARD_FEHLT");
  if (!/^[a-z][a-z0-9-]{0,39}$/u.test(board)) throw new HarnessError(`„${board}“ ist kein Name eines Boards. Erlaubt sind Kleinbuchstaben, Ziffern und Bindestriche, höchstens 40 Zeichen, am Anfang ein Buchstabe.`, "BOARD_FORM");
  return board;
}

function repoOf(value) {
  const [org, name, ...rest] = text(value).split("/");
  const good = !rest.length && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/u.test(org ?? "") && /^[A-Za-z0-9_.-]{1,100}$/u.test(name ?? "") && !/^\.{1,2}$|\.git$/iu.test(name);
  if (!good) throw new HarnessError("Das Projekt fehlt oder hat nicht die Form Organisation/Repo (--projekt-repo <Organisation/Repo>).", "REPO_FORM");
  return { org, name };
}

function branchOf(value) {
  const branch = text(value);
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/u.test(branch) || /\.\.|\/\/|[/.]$|\.lock$/u.test(branch)) throw new HarnessError("Der Zweig fehlt oder ist kein gültiger Zweigname (--zweig <Zweig>).", "ZWEIG_FORM");
  return branch;
}

export function limitsUrlOf(value) {
  let url = null;
  try { url = new URL(text(value)); } catch { /* unten */ }
  const good = url?.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && !/\s/u.test(value) && value.length <= 300;
  if (!good) throw new HarnessError("Die Adresse, unter der Rootwork die Grenzen liefert, fehlt oder ist keine https-Adresse ohne Zugangsdaten (--grenzen-url <Adresse>).", "ADRESSE_FORM");
  return value;
}

function accountNameOf(value) {
  const name = text(value);
  if (!name || name.length > 120 || name !== name.trim() || /["$`'\\\p{Cc}]/u.test(name)) throw new HarnessError("Der Name des Kontos fehlt oder enthält Zeichen, die nicht gehen (--konto <Name>, so wie das Konto in Rootwork heißt).", "KONTO_FORM");
  return name;
}

/** Die Angaben von „einrichten“, geprüft. */
export const wishOf = (args) => ({ board: boardOf(args), repo: repoOf(args["projekt-repo"]), konto: accountNameOf(args.konto), grenzenUrl: limitsUrlOf(args["grenzen-url"]), zweig: branchOf(args.zweig) });

export const runnerDir = (harness) => path.join(runtimeDir(harness), "runner");

/** Alle Dateien eines Boards; Einrichten, Aufgabe und Lauf benutzen dieselben Namen. Die Sperre teilen sich alle Boards: super-board verträgt nur einen Runner je Rechner. */
export function filesOf(harness, board) {
  const at = (end) => path.join(runnerDir(harness), `${board}${end}`);
  return { host: at(".json"), state: at(".zustand.json"), lock: path.join(runnerDir(harness), "lauf.lock"), script: at(".aufgabe.ps1"), output: at(".aufgabe.log"), run: (when) => at(`.lauf-${when.toISOString().slice(0, 19).replace(/[:T]/gu, "-")}.log`) };
}

export const projectOf = (harness, host) => path.join(projectsDir(harness), host.projekt);

/** Die Ordner eines Kontos. `tokenFile` hält das Lesetoken von Rootwork; hier wird nur sein Ort genannt. */
export function accountPlace(harness, slug) {
  const einstellungen = kontenEinstellungen(harness);
  const folder = kontenOrdner(harness, slug, { einstellungen, register: liesKontenRegister(kontenWurzel(harness, einstellungen)) });
  const of = (cli) => cliOrdner(folder, cliEintrag(liesRegister({ wurzel: harness }), cli));
  return { slug, gh: of("gh"), claude: of("claude"), tokenFile: path.join(folder, "rootwork", "rootwork-lesetoken") };
}

/** Welches Konto des Harness zu einem Namen aus Rootwork gehört: das gemerkte, sonst das gleichnamige, sonst das des Agenten. */
export function accountFor(harness, name, host = null) {
  if (host?.konten[name]) return host.konten[name];
  try {
    const slug = kontoSlug(name);
    if (isDirectory(accountPlace(harness, slug).gh) || isDirectory(accountPlace(harness, slug).claude)) return slug;
  } catch { /* der Name ist keine Kennung eines Kontos */ }
  return AGENT;
}

function problemOf(host, board) {
  if (!isObject(host) || host.version !== 1) return "sie hat nicht die erwartete Form";
  if (host.board !== board) return `sie gehört zum Board „${host.board}“`;
  try {
    repoOf(`x/${host.projekt}`);
    branchOf(host.zweig);
    limitsUrlOf(host.grenzenUrl);
    if (!isObject(host.konten) || !Object.keys(host.konten).length) return "es steht kein Konto darin";
    for (const slug of Object.values(host.konten)) kontoSlug(slug);
  } catch (error) { return error.message; }
  return null;
}

/** Die Host-Datei des Boards oder null, wenn es noch keine gibt. Eine kaputte wird nie überschrieben und nie geraten. */
export function readHost(harness, board) {
  const { host: file } = filesOf(harness, board);
  let host;
  try { host = readJson(file); }
  catch (error) { throw new HarnessError(`Die Einrichtung des Boards ${board} (${file}) lässt sich nicht lesen: ${error.message}. „harness runner entfernen --board ${board}“ räumt sie weg.`, "HOST_KAPUTT"); }
  const problem = host && problemOf(host, board);
  if (problem) throw new HarnessError(`Die Einrichtung des Boards ${board} (${file}) stimmt nicht: ${problem}. „harness runner entfernen --board ${board}“ räumt sie weg, danach richtest du es neu ein.`, "HOST_KAPUTT");
  return host;
}

export function requireHost(harness, board) {
  const host = readHost(harness, board);
  if (!host) throw new HarnessError(`Das Board ${board} ist auf diesem Rechner nicht eingerichtet (harness runner einrichten).`, "NICHT_EINGERICHTET");
  return host;
}

/** Alle Boards, die auf diesem Rechner eingerichtet sind. */
export function knownBoards(harness) {
  try { return fs.readdirSync(runnerDir(harness)).map((name) => /^([a-z][a-z0-9-]{0,39})\.json$/u.exec(name)?.[1]).filter(Boolean).sort(); } catch { return []; }
}
