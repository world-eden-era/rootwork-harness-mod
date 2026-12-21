// Löschschutz für GitHub: Lokal ist alles frei, auf GitHub wird nur gelöscht oder überschrieben, was die Person im Chat verlangt hat.
// Kopiert aus .claude/github-delete-guard.js des alten Harness; die Erlaubnis kommt jetzt aus dem Chat statt aus einer Umgebungsvariable.
// Angehalten werden: Zweige oder Tags löschen (--delete, :ref, --mirror, --prune), geteilte Zweige (freigabe.zweige) erzwungen überschreiben,
// `gh repo delete`, `gh release delete`, `gh api -X DELETE`. Grenze: Löschen über ein GitHub-MCP oder eigene Skripte sieht die Sperre nicht.
import { branchesOf, permit, refusal } from "./approval.mjs";
import { answer, commands, currentBranch, readPush } from "./shell.mjs";

const GH_VALUE_FLAGS = new Set(["-R", "--repo", "--hostname"]);

function pushDeletes(command, branches) {
  const push = readPush(command);
  if (!push || push.dryRun) return false;
  if (push.deletes || push.refspecs.some((spec) => spec.startsWith(":") || spec.startsWith("+:"))) return true;
  const forced = push.refspecs.filter((spec) => spec.startsWith("+")).map((spec) => spec.slice(1));
  if (!push.forces && !forced.length) return false;
  const shared = (spec) => {
    let target = spec.includes(":") ? spec.split(":").pop() : spec;
    if (target === "HEAD" || target === "") target = currentBranch(push.dir);
    return target === null || branches.includes(target.replace(/^refs\/heads\//u, ""));
  };
  if (forced.some(shared)) return true;
  if (!push.forces) return false;
  if (push.all) return true;
  return push.refspecs.length ? push.refspecs.some(shared) : shared("HEAD");
}

function ghDeletes({ program, words }) {
  if (program !== "gh") return false;
  const rest = words.slice(1);
  const verbs = rest.filter((word, i) => !word.startsWith("-") && !GH_VALUE_FLAGS.has(rest[i - 1]));
  if ((verbs[0] === "repo" || verbs[0] === "release") && verbs[1] === "delete") return true;
  if (verbs[0] !== "api") return false;
  return rest.some((word, i) => {
    const method = word === "-X" || word === "--method" ? rest[i + 1] : /^(?:-X|--method=)(.+)$/u.exec(word)?.[1];
    return method?.toUpperCase() === "DELETE";
  });
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.loeschschutz;
  const line = input.tool_input?.command;
  if (level === "aus" || typeof line !== "string") return null;
  const branches = branchesOf(ctx.settings);
  const actions = commands(line, ctx.cwd).filter((command) => pushDeletes(command, branches) || ghDeletes(command))
    .map((command) => ({ kind: "delete", target: command.words.join(" ") }));
  if (!actions.length) return null;
  if (level === "hinweis") return answer(level, "Dieser Befehl löscht oder überschreibt etwas auf GitHub.");
  const result = await permit(ctx, actions, { transcript: input.transcript_path });
  return result.ok ? null : answer(level, refusal(result, ctx.settings));
}
