// super-board liest seine Board-Datei nicht nur in den Agenten eines Ablaufs (software/launch.mjs): Die Wache für das Volumen liest sie vor jeder Welle, und der Läufer ohne Sitzung (Laufart
// claude-p) liest sie selbst. Beide Aufrufe bekommen hier dieselbe Kopie je Sitzung, sonst gälte dort nicht, was für diese Sitzung eingestellt ist.
import path from "node:path";
import { invisible } from "../guards/visible.mjs";
import { isDirectory, readText } from "../lib/files.mjs";
import { effective } from "../lib/settings.mjs";
import { projectDir } from "../lib/root.mjs";
import { mayMergeAlone } from "../runner/board.mjs";
import { boardValues, runCopy } from "./local.mjs";

const BOARD = ".claude/super-board";
const USAGE = /(\b(?:bash|sh)\s+["']?[^\s"';&|]*super-board-usage\.sh["']?\s+check\b[^;&|\n]*?--config\s+["']?)([^\s"';&|]+)/u;
// Nur der Aufruf selbst: Hinter dem Namen des Boards kommt nichts mehr außer dem Ende des Befehls oder einer Umleitung.
const RUN = /(\b(?:bash|sh)\s+["']?[^\s"';&|]*super-board-run\.sh["']?)([ \t]+(?![0-9]*>)[A-Za-z0-9][A-Za-z0-9_.-]*)?(?=[ \t]*(?:$|[;&|\n)]|[0-9]*>))/u;

export async function handle(input, ctx) {
  const command = input.tool_input?.command;
  if (typeof command !== "string" || !ctx.project) return null;
  const run = RUN.exec(command);
  const usage = run ? null : USAGE.exec(command);
  if (!run && !usage) return null;
  // Der Läufer ohne Sitzung (Laufart claude-p) ist derselbe Ablauf von super-board, nur außerhalb des Werkzeugs „Workflow“.
  const stop = run ? invisible(ctx, ctx.project) : null;
  if (stop) return { block: stop };
  const target = { projekt: ctx.project, sitzung: ctx.session };
  const dir = [ctx.cwd, projectDir(ctx.harness, ctx.settings, ctx.project)].find((place) => isDirectory(path.join(place, BOARD, "configs")));
  if (!dir) return null;
  const slug = run && (run[2]?.trim() ?? (readText(path.join(dir, BOARD, "active")) ?? "").trim().replace(/\.json$/u, ""));
  const merge = effective(ctx.settings, target, "nachMain").wert === true;
  const file = await runCopy(dir, { configPath: run ? `${BOARD}/configs/${slug}.json` : usage[2], session: ctx.session, direkt: (config) => merge && mayMergeAlone(dir, config), werte: boardValues(ctx.settings, target) });
  if (!file) return null;
  const next = run
    ? command.replace(RUN, (whole, call) => `${call} ${path.basename(file, ".json")}`)
    : command.replace(USAGE, (whole, head, named) => `${head}${named.replace(/[^/\\]+$/u, path.basename(file))}`);
  return next === command ? null : { updatedInput: { ...input.tool_input, command: next }, hint: `super-board bekommt hier die Board-Datei dieser Sitzung (${file}); darin steht, was für sie eingestellt ist.` };
}
