// Speicherprüfung vor großen Prozessen, vor Untersitzungen und vor Servern der App-Vorschau: Bleibt nach dem bekannten Bedarf weniger als die
// Untergrenze frei, wird angehalten. Rechenregel aus harness-core/system/ram-floor.mjs des alten Harness. Fremde Programme beendet der Harness nie.
// Die Liste steht in den Einstellungen (speicher.befehle); eine leere Liste schaltet die Prüfung der Befehle ab.
import path from "node:path";
import { readJson } from "../lib/files.mjs";
import { withoutMentions } from "./mentions.mjs";
import { commands, runsInside } from "./shell.mjs";

// Programme, die nichts Großes starten, auch wenn ihre Argumente es nennen (`grep vite`, `git commit -m "npm test"`).
const HARMLESS = new Set(["echo", "printf", "write-output", "write-host", "grep", "egrep", "rg", "findstr", "select-string", "sls", "cat", "type", "get-content", "gc", "head", "tail", "less", "more", "ls", "dir", "get-childitem", "gci", "test-path", "find", "cp", "mv", "rm", "mkdir", "copy-item", "move-item", "remove-item", "new-item", "git", "gh", "sed", "awk", "which", "where", "get-command", "stat", "wc"]);
// Nachsehen ebenso, aber nur, wenn in den Wörtern nichts läuft („test -z "$(npm test)"“).
const LOOKS = new Set(["get-process", "gps", "pgrep", "ps", "tasklist", "du", "jq", "diff", "sort", "uniq", "test", "[", "[[", "tree", "realpath", "get-item", "gi", "select-object", "where-object", "file", "basename", "dirname"]);
const INSTALLERS = new Set(["npm", "pnpm", "yarn", "pip", "pip3", "uv", "winget", "choco", "brew"]);
const INSTALLS = /^(?:i|install|add|uninstall|remove|list|show|view|info|ls|why|outdated|explain)$/u;
// „ffmpeg -version“ nennt nur seinen Stand.
const ASKS = /^(?:--version|-version|--help)$/u;

const rulesFor = (settings, text) => settings.speicher.befehle.filter((rule) => new RegExp(rule.muster, "iu").test(text));

// Größe eines installierten Modells; 0, wenn es noch nicht da ist. `ollama list` würde die Ollama-App starten, darum core/models/ollama.mjs.
async function modelGb(words, env, models) {
  const name = words.slice(words.indexOf("run") + 1).find((word) => !word.startsWith("-"));
  if (!name) return 0;
  const installed = await (models ?? (await import("../models/ollama.mjs")).installedModels)(env);
  const found = installed.find((model) => model.name === name || model.name === `${name}:latest`);
  return found ? Math.round((found.bytes / 1024 ** 3) * 10) / 10 : 0;
}

/** Was der Aufruf starten will: { name, needGb } oder null. */
async function wanted(input, ctx, models) {
  const args = input.tool_input ?? {};
  if (input.tool_name === "mcp__ccd_session__start_session") {
    // Ein Vorschlag startet noch nichts; Cloud und SSH laufen nicht auf diesem Rechner.
    if (args.initiation === "own_initiative" || args.target === "cloud" || args.target === "ssh") return null;
    return { name: "Die neue Sitzung", needGb: ctx.settings.speicher.sitzungGb };
  }
  let calls;
  if (input.tool_name === "mcp__Claude_Browser__preview_start") {
    const found = [ctx.cwd, ctx.harness].flatMap((dir) => { try { return readJson(path.join(dir, ".claude", "launch.json"))?.configurations ?? []; } catch { return []; } })
      .find((config) => config.name === args.name);
    if (!args.name) return null;
    calls = [{ program: "", words: [args.name, found?.runtimeExecutable ?? "", ...(found?.runtimeArgs ?? [])] }];
  } else {
    if (typeof args.command !== "string") return null;
    calls = commands(withoutMentions(args.command, input.tool_name), ctx.cwd).filter((call) => !HARMLESS.has(call.program) && !(LOOKS.has(call.program) && !runsInside(call)) && !ASKS.test(call.words[1] ?? "") && !(INSTALLERS.has(call.program) && call.words.some((word) => INSTALLS.test(word))));
  }
  let largest = null;
  for (const call of calls) {
    for (const rule of rulesFor(ctx.settings, call.words.join(" "))) {
      const needGb = rule.bedarfGb === "modell" ? await modelGb(call.words, ctx.env, models) : Number(rule.bedarfGb) || 0;
      if (!largest || needGb > largest.needGb) largest = { name: rule.name, needGb };
    }
  }
  return largest;
}

export async function handle(input, ctx, { freeGb = null, installedModels = null } = {}) {
  const target = await wanted(input, ctx, installedModels);
  if (!target) return null;
  const memory = await import("../system/memory.mjs");
  const block = memory.shortage(ctx.settings, { ...target, free: await (freeGb ?? memory.freeGb)() });
  return block ? { block } : null;
}
