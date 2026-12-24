// An „[qa] [report] …“ und „[reviewer] [report] …“ erkennt der Harness, dass super-board eine Karte getestet und geprüft hat (cards/proof.mjs). Schreiben darf sie darum nur, wer testen und
// prüfen darf. Sonst baut eine Sitzung und bescheinigt sich danach selbst, dass alles passt. Was `gh` an eine Karte schreibt, wird hier gelesen, und wer es war, merkt sich die Sitzung:
// Beim Abschließen steht das sonst nirgends. Ein Agent, dessen Typ der Hook nicht kennt und der nicht gebaut hat, darf weiter; so schreiben die Agenten eines Laufs von super-board.
// Grenze: Was ein eigenes Skript oder ein Werkzeug eines Connectors an GitHub schickt, sieht diese Sperre nicht; so ein Bericht zählt weiter.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENT_NAMES } from "../lib/defaults.mjs";
import { isFile } from "../lib/files.mjs";
import * as store from "../sessions/store.mjs";
import { nativePath, readGh, writtenFiles } from "./shell.mjs";

const KINDS = { qa: { typ: "tester", tut: "getestet" }, reviewer: { typ: "pruefer", tut: "geprüft" } };
const LONG = { "-b": "--body", "-F": "--body-file", "-c": "--comment" };
const VALUED = [...Object.entries(LONG).flat(), "-r", "--reason", "--duplicate-of", "-f", "--field", "--raw-field", "-X", "--method", "-H", "--header", "-q", "--jq", "-t", "--template", "-p", "--preview", "--cache", "--input"];
// Erst beim Lauf steht fest, was hier hinkommt: $(…) (so zerlegt es shell.mjs), eine Variable, ein Backtick.
const LATER = /;\(|[$`]/u;
const HEREDOC = /<<-?\s*(["']?)([A-Za-z_]\w*)\1[^\n]*\n([\s\S]*?)\n[ \t]*\2(?![\w-])/gu;
const HERE_STRING = /@(["'])\n([\s\S]*?)\n\1@/gu;
const QUOTED = /["'][ \t]*(\[(?:qa|reviewer)\] \[report\][^\n"'\\]*)/gu;
const PRINTS = new Set(["echo", "printf", "write-output"]);
const BIG = 1024 * 1024;
const KEPT = 40;

const load = (file) => import(new URL(file, import.meta.url).href);

/** Alle Werte dieser Schalter, in jeder Schreibweise von gh: -b x, -bx, --body x, --body=x. */
const values = (words, ...names) => words.flatMap((word, i) => {
  if (names.includes(word)) return [words[i + 1] ?? ""];
  const name = names.find((entry) => (entry.startsWith("--") ? word.startsWith(`${entry}=`) : !word.startsWith("--") && word.startsWith(entry)));
  return name ? [word.slice(name.length).replace(/^=/u, "")] : [];
});

/** Was ein Aufruf als Kommentar an eine Karte schreibt: { repo, nummer, texte, dateien, spaeter } oder null. `dateien` nennt „-“ für die Standardeingabe; `spaeter`: Der Text steckt woanders im Befehl. */
function posting(command) {
  const call = readGh(command, VALUED);
  if (!call) return null;
  const [area, verb = "", target = ""] = call.verbs;
  const { rest } = call;
  if (area === "issue" && ["comment", "close", "reopen"].includes(verb)) {
    const link = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/iu.exec(target);
    const place = { repo: link?.[1] ?? call.flag("-R", "--repo"), nummer: Number(link?.[2] ?? /^#?(\d+)$/u.exec(target)?.[1]) || null };
    return verb === "comment" ? { ...place, texte: values(rest, "-b", "--body"), dateien: values(rest, "-F", "--body-file") } : { ...place, texte: values(rest, "-c", "--comment"), dateien: [] };
  }
  if (area !== "api") return null;
  const graphql = verb === "graphql" && /\b(?:addComment|updateIssueComment)\b/u.test(rest.join(" "));
  const at = /\/issues\/(?:([^/\s]+)\/comments|comments\/[^/\s]+)\/?(?:\?.*)?$/u.exec(verb);
  if (!graphql && !at) return null;
  // Nur -F und --field lesen eine Datei hinter „@“; -f nimmt den Text, wie er dasteht.
  const typed = values(rest, "-F", "--field");
  const given = [...typed, ...values(rest, "-f", "--raw-field")].map((field) => ({ name: field.slice(0, field.indexOf("=")), wert: field.slice(field.indexOf("=") + 1), datei: typed.includes(field) && /^[^=]*=@/u.test(field) }))
    .filter(({ name }) => graphql || name === "body");
  return {
    repo: /repos\/([\w.-]+\/[\w.-]+)\/issues\//u.exec(verb)?.[1] ?? null, nummer: Number(at?.[1]) || null, spaeter: graphql,
    texte: given.filter((field) => !field.datei).map((field) => field.wert), dateien: [...given.filter((field) => field.datei).map((field) => field.wert.slice(1)), ...values(rest, "--input")],
  };
}

/** Die Datei, die ein Wort im Befehl meint, oder null. „/tmp“ ist in Git Bash der Temp-Ordner des Benutzers. */
function fileAt(word, { cwd, env }) {
  const name = word.replace(/\$(?:\{(\w+)\}|(\w+))/gu, (whole, braced, bare) => env[braced ?? bare] ?? whole);
  if (!name || name === "-" || LATER.test(name)) return null;
  return [path.resolve(cwd, nativePath(name)), ...(name.startsWith("/tmp/") ? [path.join(os.tmpdir(), name.slice(5))] : [])].find(isFile) ?? null;
}

/** Was in so einer Datei als Kommentar steht; hinter `--input` ist es JSON. */
function contents(file) {
  try {
    if (fs.statSync(file).size > BIG) return [];
    const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/u, "");
    let json = null;
    if (/^\s*\{/u.test(text)) try { json = JSON.parse(text); } catch { /* ein gewöhnlicher Text */ }
    return json ? [json.body, ...Object.values(json.variables ?? {})].filter((part) => typeof part === "string") : [text];
  } catch { return []; }
}

/** Die Texte, die ein Befehl selbst mitbringt: jedes Heredoc, jeder Here-String von PowerShell, jede Ausgabe von echo und jedes Stück, das hinter seinem Anführungszeichen mit einem Bericht beginnt. */
function inCommand(line, list) {
  const found = [];
  const rest = line.replaceAll("\r\n", "\n").replace(HEREDOC, (_, quote, word, text) => { found.push(text); return ""; }).replace(HERE_STRING, (_, quote, text) => { found.push(text); return ""; });
  for (const { program, words } of list) if (PRINTS.has(program)) found.push(words.slice(1).filter((word) => !/^-[a-z]$/iu.test(word)).join(" ").replaceAll("\\n", "\n"));
  return [...found, ...[...rest.matchAll(QUOTED)].map((match) => match[1])];
}

/** Die Berichte in einem solchen Kommentar: [{ rolle, zeile }]; `zeile` ist ihr Anfang, soweit er feststeht. */
function reportsIn(post, { line, list, cwd, env, head, plain }) {
  const written = new Set(list.flatMap(writtenFiles).map((file) => path.basename(file).toLowerCase()));
  const files = post.dateien.map((name) => fileAt(name, { cwd, env }));
  // Beginnt der Text fest, entscheidet dieser Anfang; was danach erst beim Lauf dazukommt, ändert nichts.
  const later = post.spaeter || post.texte.some((text) => !plain(text).split(LATER)[0].trim()) || files.some((file) => !file || written.has(path.basename(file).toLowerCase()));
  // cat bericht.md | gh … -F - und --body "$(cat bericht.md)": Jede Datei, die der Befehl nennt, kann der Text sein.
  if (later) files.push(...list.flatMap((entry) => entry.words.slice(1)).flatMap((word) => word.split(/[\s;()<>|"']+/u)).map((word) => fileAt(word, { cwd, env })));
  const texts = [...post.texte, ...[...new Set(files.filter(Boolean))].flatMap(contents), ...(later ? inCommand(line, list) : [])];
  const found = texts.map((text) => ({ rolle: head(text), text })).filter(({ rolle }) => rolle);
  return found.map(({ rolle, text }) => ({ rolle, zeile: text.slice(text.indexOf(`[${rolle}]`)).split("\n")[0].split(LATER)[0].slice(0, 200).trimEnd() }))
    .filter((entry, i, all) => all.findIndex((other) => other.rolle === entry.rolle) === i);
}

/** Warum dieser Schreiber diesen Bericht nicht schreiben darf, oder null. */
function objection(ctx, { rolle, nummer, record, gebaut }) {
  const { typ, tut } = KINDS[rolle];
  const start = `An „[${rolle}] [report]“ erkennt der Harness, dass ${nummer ? `Karte ${nummer}` : "die Karte"} ${tut} ist.`;
  if (!ctx.agent) return `${start} Diese Sitzung schreibt ihn nicht selbst: Test und Prüfung kommen von eigenen Agenten. Starte dafür erst einen Tester (tester), danach einen Prüfer (pruefer); jeder schreibt seinen Bericht selbst.`;
  const other = `Den Bericht schreibt ein eigener Agent (${typ}); was du getan hast, steht unter „[builder] [report]“.`;
  if (gebaut) return `${start} Du hast an ${nummer ? `Karte ${nummer}` : "dieser Karte"} gebaut, darum bist du dafür der Falsche. ${other}`;
  // Der Typ vom Start geht vor; sonst zählt die Rolle, die ihm der Lauf gegeben hat (sessions/alive.mjs).
  const mine = store.pluginType(ctx.agentType) ?? store.cardsOf(record).find((entry) => entry.agent === ctx.agent)?.typ ?? null;
  if (mine === null || mine === typ) return null;
  const role = Object.keys(KINDS).find((name) => KINDS[name].typ === mine);
  if (role) return `${start} Ein ${AGENT_NAMES[mine]} schreibt nur „[${role}] [report]“; diesen Bericht schreibt ein eigener Agent (${typ}).`;
  return `${start} Du bist hier der ${AGENT_NAMES[mine]}. ${other}`;
}

/** Prüft jeden Kommentar, den ein Befehl schreibt, und merkt sich die Berichte, die durchgehen. Liefert den Satz, warum einer nicht geht, oder null. */
export async function wrongReport(line, list, ctx, level) {
  let wrong = null;
  for (const command of list) {
    const post = posting(command);
    if (!post) continue;
    const [{ builtBy, reportRole }, { withoutMarks }] = await Promise.all([load("../cards/proof.mjs"), load("../cards/text.mjs")]);
    const reports = reportsIn(post, { line, list, cwd: command.cwd, env: ctx.env, head: reportRole, plain: withoutMarks });
    if (!reports.length) continue;
    const [github, ways] = await Promise.all([load("../cards/github.mjs"), load("../cards/way.mjs")]);
    const repo = /([\w.-]+\/[\w.-]+)$/u.exec(post.repo ?? "")?.[1] ?? await github.githubRepo(command.cwd);
    // Ein Repo, das kein Projekt dieses Harness ist, hat hier keine Karten.
    const projekt = await github.projectOfRepo(ctx, repo);
    if (projekt === undefined) continue;
    const record = store.read(ctx.harness, ctx.session);
    const mine = store.cardOf(record, ctx.agent);
    const nummer = post.nummer ?? (mine?.repo?.toLowerCase() === repo.toLowerCase() ? mine.nummer : null);
    let card = null;
    if (nummer) try { card = await github.readIssue(ctx, repo, nummer, { projekt }); } catch { /* Dann gilt der eingestellte Weg. */ }
    // Nur auf den Wegen von super-board müssen Test und Prüfung von eigenen Agenten kommen.
    if (!ways.onBoard(ways.wayOf(ctx, { labels: card?.labels, eltern: card?.eltern?.labels, projekt }).danach)) continue;
    const gebaut = builtBy(record, { repo, nummer: post.nummer }, ctx.agent);
    for (const { rolle, zeile } of reports) {
      const text = objection(ctx, { rolle, nummer, record, gebaut });
      wrong ??= text;
      if (text && level === "sperre") continue;
      await store.update(ctx.harness, ctx.session, (entry) => { entry.berichte = [{ repo: repo.toLowerCase(), nummer, rolle, zeile, agent: ctx.agent ?? null, zeit: Date.now() }, ...(entry.berichte ?? [])].slice(0, KEPT); });
    }
  }
  return wrong;
}
