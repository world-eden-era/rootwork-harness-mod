// An „[qa] [report] …“ und „[reviewer] [report] …“ erkennt der Harness, dass super-board eine Karte getestet und geprüft hat (cards/proof.mjs). Schreiben darf sie darum nur, wer testen und
// prüfen darf. Sonst baut eine Sitzung und bescheinigt sich danach selbst, dass alles passt. Was `gh` an eine Karte schreibt, wird hier gelesen, und wer es war, merkt sich die Sitzung:
// Beim Abschließen steht das sonst nirgends. Ein Agent, dessen Typ der Hook nicht kennt und der nicht gebaut hat, darf weiter; so schreiben die Agenten eines Laufs von super-board.
// Ebenso liest der Harness seine eigenen Kommentare an versteckten Kennzeichen (cards/text.mjs, withMark). Die schreibt nur er selbst, sonst stünde dort ein Test, den es nie gab (forgedMark).
// Grenze: Was ein eigenes Skript an GitHub schickt, sieht diese Sperre nicht. Kommt so ein Bericht von einem Konto dieses Rechners, zählt er beim Abschließen nicht (proof.mjs, `ungesehen`).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENT_NAMES } from "../lib/defaults.mjs";
import { isFile } from "../lib/files.mjs";
import { repoRoot } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { nativePath, onlyAsks, onlyGets, onlyShows, readGh, writtenFiles } from "./shell.mjs";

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
const KEPT = 400;

const load = (file) => import(new URL(file, import.meta.url).href);

/** Alle Werte dieser Schalter, in jeder Schreibweise von gh: -b x, -bx, --body x, --body=x. */
export const values = (words, ...names) => words.flatMap((word, i) => {
  if (names.includes(word)) return [words[i + 1] ?? ""];
  const name = names.find((entry) => (entry.startsWith("--") ? word.startsWith(`${entry}=`) : !word.startsWith("--") && word.startsWith(entry)));
  return name ? [word.slice(name.length).replace(/^=/u, "")] : [];
});

/** Was ein Aufruf als Kommentar an eine Karte oder einen Pull Request (`pull`) schreibt: { repo, nummer, pull, texte, dateien, spaeter } oder null. `dateien` nennt „-“ für die Standardeingabe; `spaeter`: Der Text steckt woanders im Befehl. */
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
  if (area === "pr" && ["comment", "review", "close", "reopen"].includes(verb)) {
    const link = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/iu.exec(target);
    const place = { repo: link?.[1] ?? call.flag("-R", "--repo"), nummer: null, pull: Number(link?.[2] ?? /^#?(\d+)$/u.exec(target)?.[1]) || null };
    return ["close", "reopen"].includes(verb) ? { ...place, texte: values(rest, "-c", "--comment"), dateien: [] } : { ...place, texte: values(rest, "-b", "--body"), dateien: values(rest, "-F", "--body-file") };
  }
  if (area !== "api") return null;
  const graphql = verb === "graphql" && /\b(?:addComment|updateIssueComment|addPullRequestReview\w*|submitPullRequestReview)\b/u.test(rest.join(" "));
  const at = /\/issues\/(?:([^/\s]+)\/comments|comments\/[^/\s]+)\/?(?:\?.*)?$/u.exec(verb);
  const review = /\/pulls\/(\d+)\/(?:reviews|comments)(?:\/[^\s?]*)?(?:\?.*)?$/u.exec(verb);
  if (!graphql && !at && !review) return null;
  // Nur -F und --field lesen eine Datei hinter „@“; -f nimmt den Text, wie er dasteht.
  const typed = values(rest, "-F", "--field");
  const given = [...typed, ...values(rest, "-f", "--raw-field")].map((field) => ({ name: field.slice(0, field.indexOf("=")), wert: field.slice(field.indexOf("=") + 1), datei: typed.includes(field) && /^[^=]*=@/u.test(field) }))
    .filter(({ name }) => graphql || name === "body");
  return {
    repo: /repos\/([\w.-]+\/[\w.-]+)\/(?:issues|pulls)\//u.exec(verb)?.[1] ?? null, nummer: Number(at?.[1]) || null, ...(review ? { pull: Number(review[1]) } : {}), spaeter: graphql,
    texte: given.filter((field) => !field.datei).map((field) => field.wert), dateien: [...given.filter((field) => field.datei).map((field) => field.wert.slice(1)), ...values(rest, "--input")],
  };
}

/** Die Datei, die ein Wort im Befehl meint, oder null. „/tmp“ ist in Git Bash der Temp-Ordner des Benutzers. */
export function fileAt(word, { cwd, env }) {
  const name = String(word ?? "").replace(/\$(?:\{(\w+)\}|(\w+))/gu, (whole, braced, bare) => env[braced ?? bare] ?? whole);
  if (!name || name === "-" || LATER.test(name)) return null;
  return [path.resolve(cwd, nativePath(name)), ...(name.startsWith("/tmp/") ? [path.join(os.tmpdir(), name.slice(5))] : [])].find(isFile) ?? null;
}

/** Der Text einer Datei; null, wenn sie fehlt, zu groß oder nicht zu lesen ist. */
export function textOf(file) {
  try { return file && fs.statSync(file).size <= BIG ? fs.readFileSync(file, "utf8").replace(/^\uFEFF/u, "") : null; } catch { return null; }
}

/** Was in so einer Datei als Kommentar steht; hinter `--input` ist es JSON. */
function contents(file) {
  const text = textOf(file);
  let json = null;
  if (/^\s*\{/u.test(text ?? "")) try { json = JSON.parse(text); } catch { /* ein gewöhnlicher Text */ }
  return json ? [json.body, ...Object.values(json.variables ?? {})].filter((part) => typeof part === "string") : text === null ? [] : [text];
}

/** Jede Datei, die ein Befehl nennt: Aus einer davon kann kommen, was ein Aufruf aus der Standardeingabe liest. */
export const namedFiles = (list, place) => list.flatMap(({ words }) => words.slice(1)).flatMap((word) => word.split(/[\s;()<>|"']+/u)).map((word) => fileAt(word, place)).filter(Boolean);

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
  if (later) files.push(...namedFiles(list, { cwd, env }));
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

const OF_REPO = /([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/u;
/** Zu welchem Projekt des Harness ein Aufruf gehört: { repo, projekt } oder null. Nennt er kein Repo oder nur einen Platzhalter ({owner}/{repo}, $REPO), gilt das seines Ordners. */
export async function placeOf(ctx, repo, cwd) {
  const github = await load("../cards/github.mjs");
  const name = OF_REPO.exec(repo ?? "")?.[1] ?? await github.githubRepo(repoRoot(cwd, ctx.harness) ?? cwd);
  const projekt = await github.projectOfRepo(ctx, name);
  return projekt === undefined ? null : { repo: name, projekt };
}

const texts = (value) => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(texts) : []);
/** Dasselbe wie `posting` für das Werkzeug einer Verbindung zu GitHub. Wie es und seine Felder heißen, ist je Verbindung anders; darum zählt jeder Text, den es bekommt. */
function toolPosting(tool, input) {
  if (!/^mcp__/u.test(tool ?? "") || READS.test(tool) || !input || typeof input !== "object") return null;
  const field = (name) => Object.entries(input).find(([key]) => name.test(key))?.[1];
  // Eine Abfrage ohne „mutation“ liest nur; dasselbe Feld heißt bei Datenbanken auch so.
  const query = typeof input.query === "string" && /\bmutation\b/u.test(input.query) ? input.query : null;
  const link = /github\.com\/([^/\s]+\/[^/\s]+)\/(issues|pull)\/(\d+)/iu.exec(String(field(/(?:^|_)(?:url|link)$/iu) ?? ""));
  const name = field(/^(?:item_?)?repo(?:sitory)?(?:_?name)?$/iu);
  const repo = link?.[1] ?? (typeof name !== "string" ? null : name.includes("/") ? name : input.owner ? `${input.owner}/${name}` : null);
  if (!repo && !query) return null;
  let given = input.variables;
  if (typeof given === "string") try { given = JSON.parse(given); } catch { /* dann zählt er als Text */ }
  const nummer = Number(field(/^(?:issue_?)?number$/iu) ?? (link?.[2] === "issues" ? link[3] : 0)) || null;
  const pull = Number(field(/^pull_?(?:request_?)?number$/iu) ?? (link?.[2] === "pull" ? link[3] : 0)) || null;
  return { repo, nummer, ...(pull ? { pull } : {}), spaeter: false, texte: [...texts({ ...input, variables: given }), ...[...(query ?? "").matchAll(QUOTED)].map((match) => match[1])], dateien: [] };
}

/** Prüft jeden Kommentar, den ein Befehl oder das Werkzeug einer Verbindung schreibt, und merkt sich die Berichte, die durchgehen. Liefert den Satz, warum einer nicht geht, oder null. */
export async function wrongReport(ctx, { line, list, tool, input, level }) {
  let wrong = null;
  const posts = list.length ? list.map((command) => ({ command, post: posting(command) })) : [{ command: { cwd: ctx.cwd }, post: toolPosting(tool, input) }];
  for (const { command, post } of posts) {
    if (!post) continue;
    const [{ builtBy, reportRole }, { withoutMarks }] = await Promise.all([load("../cards/proof.mjs"), load("../cards/text.mjs")]);
    const reports = reportsIn(post, { line, list, cwd: command.cwd, env: ctx.env, head: reportRole, plain: withoutMarks });
    if (!reports.length) continue;
    const [github, ways] = await Promise.all([load("../cards/github.mjs"), load("../cards/way.mjs")]);
    // Ein Repo, das kein Projekt dieses Harness ist, hat hier keine Karten.
    const place = await placeOf(ctx, post.repo, command.cwd);
    if (!place) continue;
    const { repo, projekt } = place;
    const record = store.read(ctx.harness, ctx.session);
    const mine = store.cardOf(record, ctx.agent);
    // Ein Pull Request nennt seine Karte selbst; dort steht der Bericht des Prüfers von super-board.
    const ofPull = post.pull ? await github.readPull(ctx, repo, post.pull, { cwd: command.cwd, projekt }).then(({ karten }) => karten[0] ?? null, () => null) : null;
    const nummer = post.nummer ?? ofPull ?? (mine?.repo?.toLowerCase() === repo.toLowerCase() ? mine.nummer : null);
    let card = null;
    if (nummer) try { card = await github.readIssue(ctx, repo, nummer, { projekt }); } catch { /* Dann gilt der eingestellte Weg. */ }
    // Nur auf den Wegen von super-board müssen Test und Prüfung von eigenen Agenten kommen.
    if (!ways.onBoard(ways.wayOf(ctx, { labels: card?.labels, eltern: card?.eltern?.labels, projekt }).danach)) continue;
    const gebaut = builtBy(record, { repo, nummer: post.nummer ?? ofPull }, ctx.agent);
    for (const { rolle, zeile } of reports) {
      const text = objection(ctx, { rolle, nummer, record, gebaut });
      wrong ??= text;
      if (text && level === "sperre") continue;
      await store.update(ctx.harness, ctx.session, (entry) => { entry.berichte = [{ repo: repo.toLowerCase(), nummer, rolle, zeile, agent: ctx.agent ?? null, zeit: Date.now() }, ...(entry.berichte ?? []).filter((old) => !(old.nummer === nummer && old.zeile === zeile && old.agent === (ctx.agent ?? null)))].slice(0, KEPT); });
    }
  }
  return wrong;
}

// ---------- Die versteckten Kennzeichen ----------

// „nachgetragen“ steht im Text einer Karte und nimmt ihr nur etwas; wer den Text bearbeitet, behält es darin.
const HIDDEN = /<!--\s*harness-(?!nachgetragen\b)\w/iu;
const WRITES = /^(?:comment|create|edit|close|reopen|review)$/u;
const READS = /(?:^|_)(?:get|list|search|read|find|fetch|view)(?:_|$)/iu;
const FORGED = "Kommentare mit dem versteckten Kennzeichen des Harness (<!-- harness-…) schreibt nur der Harness selbst: Daran erkennt er Stand, Test und Prüfung. Einen Bericht schreibst du mit „harness karte bericht <Nummer> …“, eine Notiz mit „harness karte notiz <Nummer> <Text>“.";

// Dieses Etikett sagt, dass der Mensch die Karte beauftragt hat; belegt wird das mit seinem Wortlaut.
const ORDERED = /(?:^|[,=\s"'\[])herkunft:owner(?=$|[,\s"'\]])/iu;
const ORDERED_TEXT = "Das Etikett „herkunft:owner“ heißt, dass der Mensch die Karte beauftragt hat; das setzt nur er selbst. Seinen Auftrag belegst du mit seinem Wortlaut: „harness karte ergaenzen <Nummer> --zitat \"<Wortlaut>\"“.";
/** Ob ein Aufruf einer Karte dieses Etikett gibt; dann { repo }. */
function orders(command) {
  const call = readGh(command, [...VALUED, "-l", "--label", "--add-label", "--remove-label"]);
  if (!call) return null;
  const [area, verb = ""] = call.verbs;
  if (area === "issue") return ["create", "new", "edit"].includes(verb) && values(call.rest, "-l", "--label", "--add-label").some((label) => ORDERED.test(label)) ? { repo: call.flag("-R", "--repo") } : null;
  if (area !== "api" || /^(?:get|delete)$/iu.test(call.flag("-X", "--method") ?? "")) return null;
  return values(call.rest, "-f", "--raw-field", "-F", "--field").some((field) => /^labels\b/iu.test(field) && ORDERED.test(field)) ? { repo: /repos\/([^/\s]+\/[^/\s]+)\//u.exec(verb)?.[1] ?? null } : null;
}

/** Was ein Aufruf nach GitHub schreibt: { texte, dateien, repo }; null, wenn er nur liest. */
function sending(command) {
  const call = readGh(command, VALUED);
  if (!call && onlyGets(command)) return null;
  if (!call) return command.words.some((word) => /api\.github\.com\//iu.test(word)) ? { texte: command.words, dateien: [], repo: null } : null;
  const [area, verb = ""] = call.verbs;
  const { rest } = call;
  if (["issue", "pr"].includes(area)) return WRITES.test(verb) ? { texte: values(rest, "-b", "--body", "-c", "--comment", "-t", "--title"), dateien: values(rest, "-F", "--body-file"), repo: call.flag("-R", "--repo") } : null;
  if (area !== "api" || /^get$/iu.test(call.flag("-X", "--method") ?? "") || (verb === "graphql" && onlyAsks(command.words.join(" ")))) return null;
  const typed = values(rest, "-F", "--field").map((field) => field.slice(field.indexOf("=") + 1));
  return { texte: [...values(rest, "-f", "--raw-field"), ...typed], dateien: [...typed.filter((value) => value.startsWith("@")).map((value) => value.slice(1)), ...values(rest, "--input")], repo: /repos\/([^/\s]+\/[^/\s]+)\//u.exec(verb)?.[1] ?? null };
}

/** Ob ein Aufruf ein Kennzeichen des Harness schreibt. Kommt sein Text aus einem anderen Aufruf der Zeile, zählt die ganze Zeile mit jeder Datei, die sie nennt. */
function hides(command, { line, list, env }) {
  if (onlyShows(command, line)) return null;
  const sent = sending(command);
  if (!sent) return null;
  const place = { cwd: command.cwd, env };
  const written = new Set(list.flatMap(writtenFiles).map((file) => path.basename(file).toLowerCase()));
  const files = sent.dateien.map((name) => fileAt(name, place));
  const later = sent.texte.some((text) => LATER.test(text)) || files.some((file) => !file || written.has(path.basename(file).toLowerCase()));
  if (later) files.push(...namedFiles(list, place));
  return [...sent.texte, ...files.map(textOf), ...(later ? [line] : [])].some((text) => HIDDEN.test(text ?? "")) ? sent : null;
}

const NEVER_SAID = "Im Auftrag dieser Karte steht ein Satz als Wortlaut des Menschen, den er in keinem Gespräch dieses Harness geschrieben hat. Damit gälte sie als von ihm beauftragt. Nimm seinen genauen Wortlaut, oder lass den Satz weg: Dann bleibt die Karte im Backlog, bis er sie freigibt.";
/** Was ein Aufruf als Text einer Karte schreibt: { texte, repo, nummer }; `nummer` ist null bei einer neuen. */
function cardText(command, { line, list, env }) {
  const call = readGh(command, VALUED);
  const [area, verb = "", target = ""] = call?.verbs ?? [];
  const at = area === "api" ? /repos\/([^/\s]+\/[^/\s]+)\/issues(?:\/(\d+))?\/?$/u.exec(verb) : null;
  if (!(area === "issue" && ["create", "new", "edit"].includes(verb)) && !at) return null;
  const sent = sending(command);
  if (!sent) return null;
  const place = { cwd: command.cwd, env };
  const files = sent.dateien.map((name) => fileAt(name, place));
  const later = sent.texte.some((text) => LATER.test(text)) || files.some((file) => !file);
  const texte = [...sent.texte.map((text) => text.replace(/^body=/u, "")), ...files.filter(Boolean).flatMap(contents), ...(later ? inCommand(line, list) : [])];
  return { texte, repo: at?.[1] ?? sent.repo, nummer: Number(at?.[2] ?? /(?:^#?|\/issues\/)(\d+)$/u.exec(verb === "edit" ? target : "")?.[1]) || null };
}

/** Ob dieser Text eine Karte mit einem Auftrag freigäbe, den der Mensch nie geschrieben hat. Steht er an der Karte schon, ändert das Schreiben daran nichts. */
async function invented(ctx, { texte, repo, nummer }, cwd) {
  const [{ fromOwner, ownerWords }, { isOrder }, { saidByOwner }] = await Promise.all([load("../cards/text.mjs"), load("../cards/order.mjs"), load("../cards/owner.mjs")]);
  const claims = texte.filter((text) => fromOwner(text)).map((text) => ownerWords(text).filter(isOrder)).filter((words) => words.length && !words.some((word) => saidByOwner(ctx, word)));
  if (!claims.length) return false;
  const place = await placeOf(ctx, repo, cwd);
  if (!place) return false;
  const github = await load("../cards/github.mjs");
  const card = nummer ? await github.readIssue(ctx, place.repo, nummer, { projekt: place.projekt }).catch(() => null) : null;
  return !(card && fromOwner(card.text, card.labels));
}

/** Warum ein Befehl oder das Werkzeug einer Verbindung so nichts an eine Karte schreiben darf, oder null. */
export async function forgedMark(ctx, { line, list, tool, input }) {
  for (const command of list) {
    const sent = hides(command, { line, list, env: ctx.env });
    if (sent && await placeOf(ctx, sent.repo, command.cwd)) return FORGED;
    const label = orders(command);
    if (label && await placeOf(ctx, label.repo, command.cwd)) return ORDERED_TEXT;
    const card = cardText(command, { line, list, env: ctx.env });
    if (card && await invented(ctx, card, command.cwd)) return NEVER_SAID;
  }
  if (list.length || !input?.repo || READS.test(tool ?? "")) return null;
  const reason = HIDDEN.test(JSON.stringify(input)) ? FORGED : [input.labels].flat().some((label) => ORDERED.test(label?.name ?? label ?? "")) ? ORDERED_TEXT : null;
  const repo = String(input.repo).includes("/") ? input.repo : `${input.owner}/${input.repo}`;
  if (reason && await placeOf(ctx, repo, ctx.cwd)) return reason;
  return typeof input.body === "string" && await invented(ctx, { texte: [input.body], repo, nummer: Number(input.issue_number ?? input.issueNumber ?? input.number) || null }, ctx.cwd) ? NEVER_SAID : null;
}
