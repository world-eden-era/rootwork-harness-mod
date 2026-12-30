// Jeder Weg, auf dem eine Karte geschlossen oder verschoben wird, ohne dass die Kartenbefehle es tun: `gh issue close`, `gh api` (REST und GraphQL), `gh project item-edit`, das Skript
// super-board-card.sh und die Werkzeuge der Verbindungen zu GitHub. Schließen und Done gehen durch dieselbe Prüfung wie „harness karte abschliessen“, Ready durch dieselbe wie „harness karte
// spalte … Ready“. Nach Building, QA und Review kommt nur, was schon freigegeben war; so arbeitet super-board weiter, wie seine Anleitungen es sagen. Backlog und Blocked sind frei.
// Grenze: Was ein eigenes Skript an GitHub schickt, sieht diese Datei nicht, und welche Karte erst beim Lauf feststeht ($ITEM), auch nicht.
import path from "node:path";
import { readJson } from "../lib/files.mjs";
import { projectDir } from "../lib/root.mjs";
import * as store from "../sessions/store.mjs";
import { fileAt, namedFiles, placeOf, textOf, values } from "./board-reports.mjs";
import { nativePath, onlyGets, onlyShows, readGh } from "./shell.mjs";

const load = (file) => import(new URL(file, import.meta.url).href);

const VALUED = ["-c", "--comment", "-r", "--reason", "--duplicate-of", "-f", "-F", "--field", "--raw-field", "-X", "--method", "-H", "--header", "-q", "--jq", "--input", "-t", "--template", "-p", "--preview", "--cache",
  "--id", "--project-id", "--field-id", "--single-select-option-id"];
const HTTP = new Set(["curl", "wget", "http", "https", "xh", "invoke-restmethod", "irm", "invoke-webrequest", "iwr"]);
const CARD_SCRIPT = /(?:^|[\\/])super-board-card\.sh$/u;
const WITHOUT_RESULT = /not.?planned|duplicate/iu;
// Aus diesen Spalten zurück nach Ready: Freigegeben war die Karte schon. So geben Tester und Prüfer sie zurück.
const RELEASED = ["Ready", "Building", "QA", "Review"];
const FORWARD = RELEASED.slice(1);
const OPEN_END = /[$`]|;\(/u;
const known = (word) => (word && !OPEN_END.test(word) ? word : null);
const isNode = (id) => /^[A-Za-z]/u.test(id ?? "");

// ---------- Lesen, was ein Aufruf will ----------
// Ein Eintrag ist { art: "schliessen", nummer, repo, karte, ohneErgebnis } oder { art: "spalte", nummer, repo, karte, spalte, wahl }: `karte` ist die Kennung bei GitHub statt der Nummer, `wahl` die der Spalte.

/** Die Felder eines Aufrufs von `gh api` als Objekt; „i[id]=x“ wird verschachtelt, „@datei“ gelesen. */
function fieldsOf(rest, place) {
  const typed = values(rest, "-F", "--field");
  const found = {};
  for (const field of [...values(rest, "-f", "--raw-field"), ...typed]) {
    const at = field.indexOf("=");
    if (at < 1) continue;
    const names = field.slice(0, at).split(/[[\]]+/u).filter(Boolean);
    const given = field.slice(at + 1);
    let into = found;
    for (const name of names.slice(0, -1)) into = into[name] = typeof into[name] === "object" ? into[name] : {};
    into[names.at(-1)] = typed.includes(field) && given.startsWith("@") ? textOf(fileAt(given.slice(1), place)) ?? "" : given;
  }
  return found;
}

const parsed = (text) => { try { const json = JSON.parse(text); return json && typeof json === "object" ? json : null; } catch { return null; } };

/** Was ein Aufruf an die Schnittstelle von GitHub schickt: { address, body, loose }. `loose`: Steht der Inhalt nicht als JSON da, zählt die ganze Zeile mit jeder Datei, die sie nennt. */
function request(command, { line, list, env }) {
  const call = readGh(command, VALUED);
  const address = call ? (call.verbs[0] === "api" ? call.verbs[1] : null) : HTTP.has(command.program) ? command.words.find((word) => /api\.github\.com\//iu.test(word)) : null;
  // Wer nur holt, ändert keine Karte, auch wenn die Zeile danach nach „closed“ sucht.
  if (!address || (!call && onlyGets(command))) return null;
  // Nur eine einzige Angabe der Methode, und sie ist GET: Sonst gilt die letzte, und die kann ändern.
  const methods = values(command.words, "-X", "--method");
  if (call && address !== "graphql" && command.words.filter((word) => /^-[a-zA-Z]*X|^--method/u.test(word)).length === 1 && /^get$/iu.test(methods[0] ?? "")) return null;
  const place = { cwd: command.cwd, env };
  const rest = command.words.slice(1);
  const everything = () => [line, ...namedFiles(list, place).map(textOf)].join("\n");
  if (call) {
    const file = call.flag("--input");
    const text = file && file !== "-" ? textOf(fileAt(file, place)) : null;
    const fields = fieldsOf(rest, place);
    // query="$(cat datei)": Die Frage selbst steht woanders in der Zeile.
    const elsewhere = file ? !parsed(text) : /^\s*(?:[$`]|;\()/u.test(fields.query ?? "");
    return { address, body: { ...fields, ...parsed(text) }, loose: elsewhere ? everything() : "" };
  }
  const json = rest.map((word) => parsed(word) ?? parsed(textOf(word.startsWith("@") ? fileAt(word.slice(1), place) : null))).find(Boolean);
  return { address, body: json ?? {}, loose: json ? "" : everything() };
}

const MUTATION = /\b(closeIssue|updateIssue|updateProjectV2ItemFieldValue)\s*\(\s*input\s*:\s*/gu;
const deep = (value, name) => (value && typeof value === "object" ? value[name] ?? Object.values(value).map((inner) => deep(inner, name)).find((inner) => inner !== undefined) : undefined);

/** Die Änderungen einer GraphQL-Anfrage; `vars` sind ihre Variablen. In doppelten Anführungszeichen bleibt vor jedem inneren ein „\“ stehen. */
function mutations(query, vars) {
  const found = [...query.matchAll(MUTATION)];
  return found.map((match, i) => {
    const text = query.slice(match.index + match[0].length, found[i + 1]?.index);
    const whole = /^\$(\w+)/u.exec(text)?.[1];
    const read = (name) => {
      if (whole) return deep(vars[whole], name);
      const given = new RegExp(`\\b${name}\\s*:[\\s\\\\"']*(\\$?)([^\\s\\\\"',(){}]+)`, "u").exec(text);
      return given ? (given[1] ? vars[given[2]] : given[2]) : undefined;
    };
    if (match[1] === "updateProjectV2ItemFieldValue") return { art: "spalte", karte: known(read("itemId")), wahl: read("singleSelectOptionId") ?? (/singleSelectOptionId|^\$/u.test(text) && !(whole && vars[whole]) ? "$" : null) };
    if (match[1] === "updateIssue" && !/^closed$/iu.test(read("state") ?? (whole && !vars[whole] ? "closed" : ""))) return null;
    return { art: "schliessen", karte: known(match[1] === "closeIssue" ? read("issueId") : read("id")), ohneErgebnis: WITHOUT_RESULT.test(read("stateReason") ?? "") };
  }).filter((entry) => entry && (entry.art === "schliessen" || entry.wahl));
}

const CLOSED = /\bstate[\\"']*\s*[:=]\s*[\\"']*closed\b/iu;

function viaApi({ address, body, loose }) {
  if (/(?:^|\/)graphql\/?$/u.test(address)) {
    return mutations(loose || String(body.query ?? ""), { ...body, ...body.variables, ...(loose ? parsed(/\{[\s\S]*\}/u.exec(loose)?.[0] ?? "")?.variables : {}) });
  }
  // Der Platz einer Karte auf dem Board: „orgs/<Name>/projectsV2/<Nummer>/items/<Kennung>“ mit den Feldern und ihren neuen Werten.
  const item = /(?:orgs|users)\/[^/\s]+\/projectsV2\/[^/\s]+\/items\/([^/\s?#]+)/iu.exec(address)?.[1];
  if (item) {
    const wahl = deep(body.fields ?? body, "value") ?? /\bvalue[\\"']*\s*[:=]\s*[\\"']*([\w-]+)/iu.exec(loose)?.[1] ?? (loose ? "$" : undefined);
    return wahl === undefined || wahl === null ? [] : [{ art: "spalte", karte: known(item), wahl: String(wahl) }];
  }
  const [, repo, nummer] = /repos\/([^/\s]+\/[^/\s]+)\/issues\/([^/\s?#]+)\/?(?:[?#].*)?$/u.exec(address) ?? [];
  // Steht der Zustand erst beim Lauf fest ($STATE), kann er „closed“ sein.
  const state = String(body.state ?? "");
  if (!repo || !(/^closed$/iu.test(state) || OPEN_END.test(state) || CLOSED.test(loose))) return [];
  return [{ art: "schliessen", repo, nummer: Number(/^\d+$/u.exec(nummer)?.[0]) || null, ohneErgebnis: WITHOUT_RESULT.test(body.state_reason ?? loose) }];
}

/** `super-board-card.sh [--config f] [--repo o/n] move <Nummer> <Spalte>`, auch hinter `bash`. */
function viaScript({ words, cwd }) {
  const at = words.findIndex((word) => CARD_SCRIPT.test(word));
  const move = at < 0 ? -1 : words.indexOf("move", at + 1);
  if (move < 0) return [];
  const flag = (name) => { const i = words.indexOf(name, at); return i > 0 && i < move ? words[i + 1] : null; };
  let repo = flag("--repo");
  if (!repo && known(flag("--config"))) try { repo = readJson(path.resolve(cwd, nativePath(flag("--config"))))?.repo?.remote ?? null; } catch { /* Dann gilt das Repo des Ordners. */ }
  return [{ art: "spalte", repo, nummer: Number(/^#?(\d+)$/u.exec(words[move + 1] ?? "")?.[1]) || null, spalte: known(words.slice(move + 2).join(" ")) ?? undefined, wahl: "$" }];
}

/** Was ein Aufruf aus `commands` an Karten schließt oder verschiebt. `where`: { line, list, env }, die Zeile, in der er steht. */
export function boardWrites(command, where) {
  const call = readGh(command, VALUED);
  const [area, verb, target = ""] = call?.verbs ?? [];
  if (area === "issue" && verb === "close") {
    const link = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/iu.exec(target);
    const reason = call.flag("-r", "--reason") ?? (call.flag("--duplicate-of") ? "duplicate" : "");
    return [{ art: "schliessen", nummer: Number(link?.[2] ?? /^#?(\d+)$/u.exec(target)?.[1]) || null, repo: link?.[1] ?? call.flag("-R", "--repo"), ohneErgebnis: WITHOUT_RESULT.test(reason) }];
  }
  if (area === "project" && verb === "item-edit") {
    const wahl = call.flag("--single-select-option-id");
    // „--id "$(super-board-card.sh item-id 5)"“: Die Nummer steht in der eingesetzten Abfrage; was in „`…`“ steht, zerfällt in mehrere Wörter. Steht dort eine Variable, zählt die eine Abfrage der Zeile.
    const asks = (text) => [...new Set([...text.matchAll(/super-board-card\.sh\b[^;|&]*?\sitem-id\s+["']?#?(\d+)/gu)].map(([, nummer]) => nummer))];
    const inLine = known(call.flag("--id")) ? [] : asks(where?.line ?? "");
    const asked = asks(command.words.join(" "))[0] ?? (inLine.length === 1 ? inLine[0] : undefined);
    return wahl ? [asked ? { art: "spalte", nummer: Number(asked), wahl } : { art: "spalte", karte: known(call.flag("--id")), wahl }] : [];
  }
  const sent = request(command, where);
  if (sent) return viaApi(sent);
  return onlyShows(command, where?.line ?? "|") ? [] : viaScript(command);
}

/** Dasselbe für das Werkzeug einer Verbindung. Wie es heißt, ist je Verbindung anders; darum entscheidet, was es bekommt. */
export function toolWrites(input) {
  if (typeof input?.query === "string") return mutations(input.query, { ...parsed(input.variables), ...input.variables });
  const first = (value, name) => (value && typeof value === "object" ? Object.entries(value).map(([key, inner]) => (name.test(key) && ["string", "number"].includes(typeof inner) ? inner : first(inner, name))).find((inner) => inner !== undefined) : undefined);
  const repo = String(input?.repo ?? "").includes("/") ? input.repo : input?.owner && input.repo ? `${input.owner}/${input.repo}` : null;
  const nummer = Number(first(input, /^(?:issue_?)?number$/iu)) || null;
  if (repo && nummer && /^closed$/iu.test(first(input, /^state$/iu) ?? "")) return [{ art: "schliessen", repo, nummer, ohneErgebnis: WITHOUT_RESULT.test(first(input, /^state_?reason$/iu) ?? "") }];
  const item = first(input, /^(?:project_?)?item_?id$/iu);
  // Statt des Platzes auf dem Board nennt der Aufruf auch die Karte selbst (item_owner, item_repo, issue_number).
  const named = item === undefined && nummer && Object.keys(input ?? {}).some((name) => /^updated_?field$/iu.test(name));
  const wahl = item === undefined && !named ? undefined : String(first(input, /^(?:value|(?:single_?select_?)?option_?id)$/iu) ?? "");
  if (!/^[\w-]+$/u.test(wahl ?? "")) return [];
  return [{ art: "spalte", wahl, ...(named ? { nummer, repo: input.item_owner && input.item_repo ? `${input.item_owner}/${input.item_repo}` : repo } : { karte: String(item) }) }];
}

// ---------- Prüfen ----------

const FIELD = "field(name:$status){... on ProjectV2SingleSelectField{options{id name}}}";
const NAMED = "... on Issue{number repository{nameWithOwner}}";
/** Was hinter der Kennung einer Karte oder ihres Platzes auf dem Board steckt: { nummer, repo, spalten }; null, wenn dieses Konto sie nicht kennt. */
async function lookUp(ctx, id, projekt) {
  const github = await load("../cards/github.mjs");
  try {
    const { node } = await github.graphql(ctx, `query($id:ID!,$status:String!){node(id:$id){${NAMED} ... on ProjectV2Item{project{${FIELD}} content{${NAMED}}}}}`, { id, status: github.statusField(ctx) }, { projekt });
    const issue = node?.content ?? node;
    return node ? { nummer: issue.number ?? null, repo: issue.repository?.nameWithOwner ?? null, spalten: node.project?.field?.options ?? [] } : null;
  } catch (error) { if (error.code === "NICHT_DA") return null; throw error; }
}

/** Der Name der Spalte zu einer Kennung; "" für ein anderes Auswahlfeld. Gelesen wird einmal, danach weiß es die Sitzung. */
async function columnOf(ctx, { wahl, karte }, { repo, projekt }) {
  const seen = store.read(ctx.harness, ctx.session)?.spalten?.[wahl];
  if (seen !== undefined) return seen;
  const github = await load("../cards/github.mjs");
  const options = isNode(karte) ? (await lookUp(ctx, karte, projekt))?.spalten ?? [] : (await github.boardsOf(ctx, repo, { projekt })).flatMap((board) => board.field?.options ?? []);
  // Kennt dieses Konto die Karte nicht, sagt das nichts über die Spalte.
  if (!options.length) return "";
  const names = { [wahl]: "", ...Object.fromEntries(options.map(({ id, name }) => [id, name])) };
  await store.update(ctx.harness, ctx.session, (record) => { record.spalten = { ...record.spalten, ...names }; });
  return names[wahl];
}

const NO_NUMBER = "Karten schließt der Befehl „harness karte abschliessen <Nummer>“; er prüft, ob alles erledigt, getestet und geprüft ist.";

/** Warum diese Karte nicht geschlossen und nicht nach Done geschoben wird, oder null. */
async function finishing(ctx, place, { nummer, ohneErgebnis }) {
  if (ohneErgebnis) {
    const { dropsCard } = await load("../cards/owner.mjs");
    return dropsCard(ctx, nummer) ? null : `Karte ${nummer} ohne Ergebnis zu schließen entscheidet der Mensch: Frag ihn im Chat danach und nenn die Kartennummer.`;
  }
  const [github, cards] = await Promise.all([load("../cards/github.mjs"), load("../cards/index.mjs")]);
  try {
    const raw = await github.readIssue(ctx, place.repo, nummer, { projekt: place.projekt });
    if (raw.offen) await cards.demandDone(ctx, { projekt: place.projekt, raw });
    return null;
  } catch (error) { return `${error.message} Danach schließt „harness karte abschliessen ${nummer}“ die Karte.`; }
}

/** Ob eine Karte in Blocked nur auf andere Karten wartete und alle davon zu sind: Dann holt super-board sie vor einer Welle selbst zurück (super-board-deps.sh: Die letzte Zeile „blocked-by:“ geht dem Abschnitt vor). */
async function freed(ctx, { repo, projekt }, raw) {
  const [github, { markOf, section }] = await Promise.all([load("../cards/github.mjs"), load("../cards/text.mjs")]);
  let waits = [...(section(raw.text, "blocked by") ?? "").matchAll(/^\s*-\s*#(\d+)/gmu)].map((match) => match[1]);
  for (const { body } of raw.kommentare) {
    const line = [...String(body ?? "").matchAll(/^[ \t]*blocked-by:([^\r\n]*)/gimu)].at(-1)?.[1].replace(/\s/gu, "");
    if (line !== undefined) waits = /^\d+(?:,\d+)*$/u.test(line) ? line.split(",") : [];
    // Nach der letzten Runde hat der Harness die Karte selbst angehalten; das löst nur ein Mensch.
    if (markOf(body)?.blockiert === "ja") waits = [];
  }
  for (const nummer of waits) if ((await github.readIssue(ctx, repo, Number(nummer), { projekt })).offen) return false;
  return waits.length > 0;
}

/** Warum diese Karte nicht nach Ready oder weiter nach vorn kommt, oder null. */
async function releasing(ctx, place, { nummer, karte, column }) {
  const [github, cards] = await Promise.all([load("../cards/github.mjs"), load("../cards/index.mjs")]);
  try {
    const raw = await github.readIssue(ctx, place.repo, nummer, { projekt: place.projekt });
    const { spalte = null } = raw.felder.find((field) => field.id === karte) ?? raw.felder[0] ?? {};
    const at = cards.columnKey(ctx, spalte);
    if (raw.offen && (RELEASED.includes(at) || (at === "Blocked" && await freed(ctx, place, raw)))) return null;
    // Derselbe Maßstab wie in „harness karte spalte“ (cards/index.mjs, move).
    if (column !== "Ready" && at === "Blocked") return `Karte ${nummer} liegt in Blocked und wartet auf den Owner. Ist die Frage geklärt, geht sie über Ready weiter.`;
    cards.demandRelease(ctx, { projekt: place.projekt, card: raw, column: spalte });
    return null;
  } catch (error) { return error.message; }
}

/** Warum ein Aufruf nicht geht, oder null. `cwd` ist sein Ordner; `gone` sammelt, was dieselbe Zeile schon schließt. */
async function refusal(ctx, write, cwd, gone) {
  let place = await placeOf(ctx, write.repo, cwd);
  // Eine Kennung gilt überall, auch aus dem Ordner des Harness; dann zählt das Projekt der Sitzung, und wozu die Karte gehört, sagt GitHub.
  if (!place && "karte" in write) place = (ctx.project && await placeOf(ctx, null, projectDir(ctx.harness, ctx.settings, ctx.project))) || (isNode(write.karte) ? { repo: null, projekt: null } : null);
  // Ein Repo, das kein Projekt dieses Harness ist, hat hier keine Karten.
  if (!place) return null;
  const { columnKey } = await load("../cards/index.mjs");
  let column = "Done";
  try {
    if (write.art === "spalte") {
      if (write.spalte === undefined && !known(write.wahl)) return "Welche Spalte dieser Befehl setzt, ist vorher nicht zu erkennen, und nach Done und Ready kommt nicht jede Karte. Nimm „harness karte spalte <Nummer> <Spalte>“ oder schreib die Spalte im Befehl aus.";
      column = columnKey(ctx, write.spalte ?? await columnOf(ctx, write, place));
      if (!["Done", ...RELEASED].includes(column)) return null;
    }
    let { nummer = null } = write;
    if (!nummer && isNode(write.karte)) {
      const found = await lookUp(ctx, write.karte, place.projekt);
      place = found?.repo ? await placeOf(ctx, found.repo, cwd) : null;
      if (!place) return null;
      nummer = found.nummer;
    }
    // super-collect legt Karten in einer Schleife ab; welche es ist, steht dort erst beim Lauf fest. Eine Kennung, die dasteht und zu der sich keine Karte finden lässt, ist etwas anderes.
    if (!nummer && !write.karte && FORWARD.includes(column)) return null;
    if (!nummer) return column === "Done" ? NO_NUMBER : `Welche Karte dieser Befehl nach ${column} schiebt, ist nicht zu erkennen. Nimm „harness karte spalte <Nummer> ${column}“; der Befehl sieht nach, ob sie freigegeben ist.`;
    if (RELEASED.includes(column)) return await releasing(ctx, place, { ...write, nummer, column });
    const key = `${place.repo}#${nummer}`.toLowerCase();
    const reason = gone.has(key) ? null : await finishing(ctx, place, { ...write, nummer });
    if (!reason) gone.add(key);
    return reason;
  } catch (error) { return `${error.message} Darum ist nicht zu sehen, ob die Karte fertig oder freigegeben ist. Versuch es danach noch einmal.`; }
}

/** Warum ein Befehl oder ein Werkzeug eine Karte so nicht schließen oder verschieben darf, oder null. */
export async function boardRefusal(ctx, { line, list, input }) {
  const writes = list.length ? list.flatMap((command) => boardWrites(command, { line, list, env: ctx.env }).map((write) => ({ write, cwd: command.cwd }))) : toolWrites(input).map((write) => ({ write, cwd: ctx.cwd }));
  const gone = new Set();
  // Erst das Schließen, dann die Spalte: „gh issue close 5 … && super-board-card.sh move 5 Done“ ist ein Schritt.
  for (const { write, cwd } of [...writes.filter(({ write: { art } }) => art === "schliessen"), ...writes.filter(({ write: { art } }) => art === "spalte")]) {
    const reason = await refusal(ctx, write, cwd, gone);
    if (reason) return reason;
  }
  return null;
}
