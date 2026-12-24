// Schalter eines Befehls. Welche es gibt und ob sie einen Wert nehmen, steht nur im Hilfetext des Befehls (bis zum ersten doppelten Leerzeichen):
// `--name <Wert>` oder `--name …` nimmt einen Wert, `--name [<Wert>]` kann einen nehmen, `--name` allein ist ein Ja. Ein unbekannter Schalter ist ein Fehler.
import { HarnessError } from "./result.mjs";

/** Schalter, die jeder Befehl versteht. */
export const GLOBAL = { json: "ja", hilfe: "ja", help: "ja", projekt: "wert", sitzung: "wert" };

const NAME = "[a-zäöüß][\\wäöüß-]*";
const SWITCH = new RegExp(`^--(${NAME})(?:=([\\s\\S]*))?$`, "iu");

export function switchesOf(hilfe = "") {
  const usage = String(hilfe).split(/ {2,}/u)[0];
  const kinds = {};
  for (const [, name, optional, word] of usage.matchAll(new RegExp(`--(${NAME})(?: (\\[)?([^\\s\\[\\](|-][^\\s|\\])]*))?`, "giu"))) kinds[name] ??= word ? (optional ? "kann" : "wert") : "ja";
  return kinds;
}

/**
 * `--name wert`, `--name=wert`, `--name` (true); alles andere ist eine Angabe ohne Namen (`_`). `--` beendet die Schalter, der Rest steht in `rest`.
 * `kinds` sagt je Schalter „ja“, „wert“, „kann“ oder „liste“ (mehrfach, ergibt ein Array); ohne `kinds` nimmt jeder Schalter das nächste Wort.
 */
export function parseArgs(argv, kinds = null, befehl = "Der Befehl") {
  const args = { _: [], rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const part = argv[i];
    if (part === "--") { args.rest = argv.slice(i + 1); break; }
    const match = SWITCH.exec(part);
    if (!match) {
      if (kinds && /^--\S/u.test(part)) throw new HarnessError(`Den Schalter ${part} versteht der Harness nicht.`, "SCHALTER_UNBEKANNT");
      args._.push(part);
      continue;
    }
    const [, name, given] = match;
    const kind = kinds ? (Object.hasOwn(kinds, name) ? kinds[name] : null) : "kann";
    if (!kind) throw new HarnessError(`${befehl} kennt den Schalter --${name} nicht. Es gibt: ${Object.keys(kinds).filter((entry) => entry !== "help").map((entry) => `--${entry}`).join(", ")}.`, "SCHALTER_UNBEKANNT");
    const next = argv[i + 1];
    let wert = given;
    if (kind === "ja") {
      if (given !== undefined) throw new HarnessError(`Der Schalter --${name} nimmt keinen Wert.`, "SCHALTER_WERT");
      wert = true;
    } else if (given === undefined) {
      if (next !== undefined && !next.startsWith("--")) { wert = next; i += 1; }
      else if (kind === "kann") wert = true;
      else throw new HarnessError(`Dem Schalter --${name} fehlt sein Wert. Beginnt der Wert mit zwei Strichen, schreib --${name}=<Wert>.`, "SCHALTER_WERT");
    }
    if (kind === "liste") args[name] = [...(args[name] ?? []), wert];
    else if (kinds && Object.hasOwn(args, name)) throw new HarnessError(`Der Schalter --${name} steht zweimal da.`, "SCHALTER_DOPPELT");
    else args[name] = wert;
  }
  return args;
}

/** Bereich und Befehl vorne in der Zeile (davor höchstens allgemeine Schalter) und die Zeile ohne sie. */
export function splitCommand(argv) {
  const words = []; const others = [];
  let i = 0;
  for (; i < argv.length && words.length < 2 && argv[i] !== "--"; i += 1) {
    const name = SWITCH.exec(argv[i])?.[1];
    if (!name) { words.push(argv[i]); continue; }
    if (!GLOBAL[name]) break;
    others.push(argv[i]);
    if (GLOBAL[name] === "wert" && !argv[i].includes("=") && i + 1 < argv.length) { i += 1; others.push(argv[i]); }
  }
  return { area: words[0], command: words[1], line: [...others, ...argv.slice(i)] };
}
