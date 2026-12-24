// Löschschutz für GitHub: Lokal ist alles frei, auf GitHub wird nur gelöscht oder überschrieben, was die Person im Chat verlangt hat.
// Kopiert aus .claude/github-delete-guard.js des alten Harness; die Erlaubnis kommt jetzt aus dem Chat statt aus einer Umgebungsvariable.
// Angehalten werden: Zweige oder Tags löschen (--delete, :ref, --mirror, --prune), geteilte Zweige (freigabe.zweige) erzwungen überschreiben,
// jedes `gh … delete` (Repo, Release, Karte, Board, Etikett …), `gh pr close --delete-branch`, `gh api -X DELETE` und die Löschbefehle über graphql. Verbindungen zu Diensten: Repos,
// Dateien, Zweige und Projekte. Beim Zusammenführen den fertigen Zweig zu löschen gehört zum Zusammenführen (release.mjs). Grenze: Löschen in eigenen Skripten sieht die Sperre nicht.
import { branchesOf, permit, refusal } from "./approval.mjs";
import { gitOf } from "./release.mjs";
import { answer, commands, currentBranch, readGh, readPush, withAliases } from "./shell.mjs";

const GH_VALUE_FLAGS = ["-X", "--method", "-f", "-F", "--field", "--raw-field", "-H", "--header", "-q", "--jq", "--input", "-c", "--comment", "--owner", "--id"];
// Zwischenspeicher und Protokolle von Abläufen sind keine Arbeit.
const GH_TRASH = new Set(["cache", "run"]);
const DELETING_TOOL = /__(?:delete_(?:branch|project|repository|repo|file|ref|issue|release|tag)|pause_project)$/u;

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

function ghDeletes(command) {
  const call = readGh(command, GH_VALUE_FLAGS);
  if (!call) return false;
  const [area, verb] = call.verbs;
  if (/(?:^|-)delete$/u.test(verb ?? "") && !GH_TRASH.has(area)) return true;
  if (area === "pr" && verb === "close") return call.has("-d", "--delete-branch");
  if (verb === "comment") return call.has("--delete-last");
  if (area !== "api") return false;
  return call.flag("-X", "--method")?.toUpperCase() === "DELETE" || (verb === "graphql" && /\bdelete[A-Z]/u.test(call.rest.join(" ")));
}

export async function handle(input, ctx) {
  const level = ctx.settings.sperren.loeschschutz;
  const line = input.tool_input?.command;
  if (level === "aus") return null;
  const branches = branchesOf(ctx.settings);
  const actions = typeof line === "string"
    ? (await withAliases(commands(line, ctx.cwd), gitOf(ctx.env).alias)).filter((command) => pushDeletes(command, branches) || ghDeletes(command)).map((command) => ({ kind: "delete", target: command.words.join(" ") }))
    : DELETING_TOOL.test(input.tool_name ?? "") ? [{ kind: "delete", target: `${input.tool_name} ${JSON.stringify(input.tool_input ?? {})}` }] : [];
  if (!actions.length) return null;
  if (level === "hinweis") return answer(level, "Hinweis: Dieser Schritt löscht oder überschreibt etwas auf GitHub oder bei einem Dienst.");
  const result = await permit(ctx, actions, { transcript: input.transcript_path });
  return result.ok ? null : answer(level, refusal(result, ctx.settings));
}
