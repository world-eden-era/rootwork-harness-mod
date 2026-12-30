// Was an der eigenen Karte nicht geht (gerufen von way.mjs): Projektdateien ändern, solange sie niemand freigegeben hat, und aus der Arbeit an ihr auf GitHub eine neue Karte machen. Den Befehl
// „harness karte anlegen“ hält dieselbe Regel selbst an (sessions/index.mjs, noNewCard). Netz braucht es hier nur, um das Repo eines Ordners zu nennen, und das steht in .git.
// Grenze: Was ein eigenes Skript anlegt, sieht das nicht; die Skripte von super-board legen so ihre Folgekarten an.
import path from "node:path";
import { comparable, isInside } from "../lib/files.mjs";
import * as store from "../sessions/store.mjs";
import { onlyAsks, readGh } from "./shell.mjs";

const load = (file) => import(new URL(file, import.meta.url).href);
const VALUED = ["-t", "--title", "-b", "--body", "-F", "--body-file", "-l", "--label", "-a", "--assignee", "-m", "--milestone", "-p", "--project", "-T", "--template", "--parent", "--blocked-by", "--blocking", "--type",
  "-f", "--field", "--raw-field", "-X", "--method", "-H", "--header", "-q", "--jq", "--input", "--hostname", "--cache", "--preview"];
/** Was super-board beim Planen selbst schreibt: Entscheidungen, Begriffe, der Stand vor dem Lauf. */
const NOTES = /(?:^|\/)(?:docs\/(?:adr|agents|super-board|super-qa)\/|\.(?:out-of-scope|scratch)\/|context(?:-map)?\.md$)/iu;
const CREATES = /\bcreateIssue\b/u;

/** Das Repo, in dem ein Aufruf von gh eine Karte anlegt: { repo, cwd }, `repo` leer heißt: das des Ordners. Sonst null. */
function creation(command) {
  const call = readGh(command, VALUED);
  if (!call || call.has("--help", "-h")) return null;
  const [area, verb] = call.verbs;
  if (area === "issue" && ["create", "new"].includes(verb)) return { repo: call.flag("-R", "--repo") ?? null, cwd: command.cwd };
  if (area !== "api") return null;
  if (verb === "graphql") return CREATES.test(command.words.join(" ")) && !onlyAsks(command.words.join(" ")) ? { repo: null, cwd: command.cwd } : null;
  const found = /^(?:https:\/\/api\.github\.com)?\/?repos\/([^/\s]+\/[^/\s]+)\/issues\/?$/u.exec(verb ?? "");
  // Mit Feldern oder einer Eingabe schickt gh api von selbst POST.
  const method = call.flag("-X", "--method") ?? (call.flag("-f", "-F", "--field", "--raw-field", "--input") === null ? "GET" : "POST");
  return found && method.toUpperCase() === "POST" ? { repo: /[{:]/u.test(found[1]) ? null : found[1], cwd: command.cwd } : null;
}

/** Dasselbe für die GitHub-Werkzeuge eines MCP-Servers. */
const toolCreation = ({ tool_name: name, tool_input: given = {} }, cwd) => (/^mcp__.*__(?:create_issue|issue_write)$/u.test(name ?? "") && given.owner && given.repo && (given.method ?? "create") === "create" ? { repo: `${given.owner}/${given.repo}`, cwd } : null);

async function newCard(ctx, input, list) {
  const found = [toolCreation(input, ctx.cwd), ...list.map(creation)].filter(Boolean);
  if (!found.length) return null;
  const { noNewCard } = await load("../sessions/index.mjs");
  const no = noNewCard(ctx);
  if (!no) return null;
  const github = await load("../cards/github.mjs");
  // Ein Repo, das kein Projekt dieses Harness ist, hat hier keine Karten.
  for (const { repo, cwd } of found) if (await github.projectOfRepo(ctx, repo ?? (await github.githubRepo(cwd))) !== undefined) return no;
  return null;
}

/** Wer an einer Karte ohne Freigabe arbeitet, weil er sie schreibt oder ansieht, ändert keine Projektdatei. */
function unreleased(ctx, files, free) {
  // Ein Helfer ohne eigene Karte arbeitet auf denen der Sitzung.
  const all = store.cardsOf(store.read(ctx.harness, ctx.session));
  const own = all.filter((entry) => entry.agent === (ctx.agent ?? null));
  const cards = own.length ? own : all.filter((entry) => entry.agent === null);
  const place = (file) => path.relative(comparable(ctx.harness), comparable(file)).replaceAll("\\", "/");
  if (!cards.length || !cards.every((entry) => entry.nichtFrei) || !files.some((file) => isInside(file, ctx.harness) && ![free, NOTES].some((kind) => kind.test(place(file))))) return null;
  const [card] = cards;
  const type = store.pluginType(ctx.agentType);
  return `Karte ${card.nummer} ist noch nicht freigegeben, und bis dahin ändert niemand Projektdateien für sie; ein Planer schreibt die Karte, er baut nicht. Fehlt etwas an ihr, trag es mit „harness karte ergaenzen ${card.nummer} …“ nach.${
    type && type !== "bauer" ? " Dann ist deine Arbeit fertig: Gebaut wird sie nach der Freigabe von einem Bauer." : ` Ist sie freigegeben, baut sie auf dem erweiterten Weg und dem Software-Weg ein Bauer im Lauf, sonst du: „harness karte beginnen ${card.nummer} --typ bauer“.`}`;
}

/** Ein Satz, warum das nicht geht und wie es weitergeht, oder null. `free`: was im Harness-Ordner jeder ändern darf. */
export async function wrongWork(ctx, { input, list, files, free }) {
  return (await newCard(ctx, input, list)) ?? unreleased(ctx, files, free);
}
