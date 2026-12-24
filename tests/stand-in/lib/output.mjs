// Ausgabe wie gh ohne Terminal: JSON in einer Zeile mit sortierten Feldern der obersten Ebene, --jq über das installierte jq.
import { spawnSync } from "node:child_process";
import { GhError } from "./store.mjs";

/** --jq wie bei gh: Zeichenketten roh, null als leere Zeile, Objekte mit sortierten Schlüsseln. */
export function jq(program, value, ctx) {
  const tool = ctx.env.GH_STANDIN_JQ || ctx.state.tools?.jq || "jq";
  const done = spawnSync(tool, ["-S", "-c", program], { input: JSON.stringify(value), encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (done.error) throw new GhError(`The stand-in needs the program jq for --jq and could not start it (${done.error.code}). Install jq or set GH_STANDIN_JQ to it.`);
  if (done.status !== 0) throw new GhError(`failed to parse jq expression: ${done.stderr.replace(/\r/gu, "").replace(/^jq: (?:error: )?/u, "").trim()}`);
  return done.stdout.split(/\r?\n/u).slice(0, -1).map((line) => {
    if (line.startsWith('"')) return JSON.parse(line);
    return line === "null" ? "" : line;
  }).map((line) => `${line}\n`).join("");
}

const sortKeys = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** Prüft --json/--jq/--template, bevor irgendetwas getan wird. */
export function checkJsonFlags(flags, available) {
  const list = available.map((name) => `  ${name}`).join("\n");
  if (flags.json === "") throw new GhError(`Specify one or more comma-separated fields for \`--json\`:\n${list}`);
  if (flags.json === undefined) {
    if (flags.jq !== undefined) throw new GhError("cannot use `--jq` without specifying `--json`");
    if (flags.template !== undefined) throw new GhError("cannot use `--template` without specifying `--json`");
    return null;
  }
  if (flags.template !== undefined) throw new GhError("The stand-in does not support --template; use --jq.");
  const wanted = flags.json.split(",").map((name) => name.trim()).filter(Boolean);
  for (const name of wanted) if (!available.includes(name)) throw new GhError(`Unknown JSON field: "${name}"\nAvailable fields:\n${list}`);
  return wanted;
}

/** `builders`: { feld: () => wert }. Gibt je Datensatz nur die gewünschten Felder aus. */
export const pick = (wanted, builders) => sortKeys(Object.fromEntries(wanted.map((name) => [name, builders[name]()])));

export function emitJson(ctx, flags, value) {
  return flags.jq !== undefined ? jq(flags.jq, value, ctx) : `${JSON.stringify(value)}\n`;
}

export const rows = (list) => list.map((columns) => `${columns.map((value) => String(value ?? "").replace(/[\t\r\n]+/gu, " ")).join("\t")}\n`).join("");
