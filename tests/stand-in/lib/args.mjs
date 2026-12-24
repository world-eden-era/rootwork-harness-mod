// Schalter wie bei gh (cobra): --name wert, --name=wert, -n wert, -nwert, gebündelte Kurzschalter.
import { GhError } from "./store.mjs";

/**
 * `spec`: { name: "s|v|l|b" mit optionalem Kurzzeichen, z. B. "v:R" }.
 * s = Text, l = mehrfach (auch mit Komma), v = mehrfach ohne Teilen, b = an/aus.
 */
export function parseArgs(argv, spec, usage) {
  const flags = {};
  const positionals = [];
  const long = new Map();
  const short = new Map();
  for (const [name, definition] of Object.entries(spec)) {
    const [kind, letter] = definition.split(":");
    long.set(name, kind);
    if (letter) short.set(letter, name);
  }
  const unknown = (what) => new GhError(`${what}\n\nUsage:  ${usage}\n\nThe stand-in supports these flags: ${[...long.keys()].map((name) => `--${name}`).join(" ") || "none"}`);
  const set = (name, value) => {
    const kind = long.get(name);
    if (kind === "l") (flags[name] ??= []).push(...String(value).split(",").map((part) => part.trim()).filter(Boolean));
    else if (kind === "v") (flags[name] ??= []).push(value);
    else if (kind === "b") flags[name] = value === true || value === "true";
    else flags[name] = value;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const needs = (name, label) => {
      if (index + 1 >= argv.length) {
        // gh zeigt bei --json ohne Wert die Feldliste; die kennt erst das Kommando.
        if (name === "json") return "";
        throw new GhError(`flag needs an argument: ${label}`);
      }
      return argv[(index += 1)];
    };
    if (arg === "--") { positionals.push(...argv.slice(index + 1)); break; }
    if (arg.startsWith("--")) {
      const [name, ...rest] = arg.slice(2).split("=");
      if (name === "help") { flags.help = true; continue; }
      if (!long.has(name)) throw unknown(`unknown flag: --${name}`);
      if (long.get(name) === "b") set(name, rest.length ? rest.join("=") : true);
      else set(name, rest.length ? rest.join("=") : needs(name, `--${name}`));
    } else if (arg.length > 1 && arg.startsWith("-") && !/^-\d/u.test(arg)) {
      for (let at = 1; at < arg.length; at += 1) {
        const letter = arg[at];
        const name = short.get(letter);
        if (!name) {
          if (letter === "h") { flags.help = true; continue; }
          throw unknown(`unknown shorthand flag: '${letter}' in ${arg}`);
        }
        if (long.get(name) === "b") { set(name, true); continue; }
        const rest = arg.slice(at + 1).replace(/^=/u, "");
        set(name, rest || needs(name, `'${letter}' in -${letter}`));
        break;
      }
    } else positionals.push(arg);
  }
  return { flags, positionals };
}
