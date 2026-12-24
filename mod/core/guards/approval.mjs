// Das Ja der Person, direkt aus dem Protokoll der Sitzung: nur ihre eigenen Nachrichten und ihre Wahl im Auswahlfenster zählen, nie Werkzeugergebnisse,
// Benachrichtigungen oder andere Sitzungen. Ein Ja gilt für einen Push, ein Release oder einen Löschbefehl. Lesen des Protokolls nach dem alten Harness
// (harness-core/freigabe/protokoll.mjs, harness-core/arbeitsweg/choice.cjs).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDirectory, isFile, readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";

/** Wortanfänge (auch als Muster), an denen die Sperre erkennt, worum es geht; einstellbar unter freigabe.woerter. */
export const WORDS = {
  hochladen: ["push", "hochlad", "hochläd", "hochzulad", "hochgeladen", "(?:lad|läd)\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?hoch(?!\\p{L})", "upload"],
  zusammenfuehren: ["merg", "gemergt", "zusammenführ", "zusammenzuführ", "zusammengeführ", "führ\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?zusammen(?!\\p{L})"],
  veroeffentlichen: ["release", "veröffentlich", "ausliefer", "ausgeliefert", "auszuliefern", "liefer\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?aus(?!\\p{L})"],
  live: ["deploy", "publish", "freischalt", "(?:stell|schalt|setz|nimm|nehm|bring|geh)\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:live|online)(?!\\p{L})", "(?:live|online)\\s(?:stell|schalt|setz|nehm|bring|geh)", "(?:kann|soll|darf)\\s(?:[^.!?\\n]{0,40}\\s)?live(?!\\p{L})"],
  datenbank: ["migration", "migrier", "einspiel", "einzuspiel", "eingespielt", "spiel\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?ein(?!\\p{L})", "datenbank", "(?:führ|änder|aktualisier|schreib|setz|leer)\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:datenbank|sql)"],
  loeschen: ["lösch", "loesch", "gelösch", "geloesch", "entfern", "delete", "force", "erzwing", "erzwung", "überschreib", "weg damit", "kann weg", "muss weg"],
  ja: ["ja", "jo", "jup", "jep", "jap", "jawohl", "yes", "ok", "okay", "genau", "klar", "gerne", "passt", "einverstanden", "weiter", "los", "go", "mach(?= (?:das|es|mal|einfach|so|weiter)(?!\\p{L}))"],
  nein: ["nicht", "nichts", "nie", "niemals", "niemand", "vergiss", "vergessen", "weglassen", "überspring\\p{L}*", "lass\\p{L}*\\s(?:[^.!?\\n]{0,40}\\s)?(?:weg|sein|bleiben)", "morgen", "nachher", "kein\\p{L}*", "nein", "nee", "nö", "stopp", "stop", "warte", "später", "abbrechen", "erst (?:auf|nach) (?:mein|dein)\\p{L}*", "erst wenn ich", "bevor (?:du|ich)"],
};
// Wer veröffentlichen sagt, meint das Hochladen mit; umgekehrt nicht.
const KINDS = {
  push: ["hochladen", "veroeffentlichen"], branch: ["hochladen", "veroeffentlichen"], merge: ["zusammenfuehren", "hochladen", "veroeffentlichen"], release: ["veroeffentlichen"],
  live: ["live", "veroeffentlichen"], database: ["datenbank", "veroeffentlichen"], delete: ["loeschen"],
};
// Diese Handlungen ändern einen geschützten Zweig: Ein Ja nur zum eigenen Zweig einer Karte deckt sie nicht.
const ON_GUARDED = new Set(["push", "merge"]);

/** Die Zweige, auf die Hochladen nur mit einem Ja geht und die vor dem Überschreiben geschützt sind (freigabe.zweige). */
export function branchesOf(settings) {
  const own = settings ? value(settings, "freigabe.zweige") : null;
  // Eine leere Liste würde die Sperre still abschalten; dafür gibt es die Stufe „aus“.
  return Array.isArray(own) && own.length ? own : ["main", "master"];
}
export const either = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} oder ${names.at(-1)}`);

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
// „Bring das auf main“ und „ab auf main“ meinen Hochladen; „der Stand auf main ist alt“ nicht, darum zählt der Zweig nur mit einem Tun.
function intoBranch(branches) {
  const to = `auf\\s(?:${branches.map(literal).join("|")})(?![\\p{L}\\p{N}_/-])`;
  const verb = "(?:bring|schieb|spiel|hau|stell|pack|zieh)";
  return [`${verb}e?\\s(?:es|das|den|die|sie|ihn|alles)\\s(?:[^.!?\\n]{0,40}\\s)?${to}`, `${to}\\s(?:damit|${verb}en)`, `(?:ab|rauf)\\s${to}`,
    `(?:kann|soll|darf)\\s(?:[^.!?\\n]{0,40}\\s)?${to}(?=\\s*[.!?;]*$)`];
}

function patterns(settings) {
  const own = value(settings, "freigabe.woerter") ?? {};
  const list = (name) => (Array.isArray(own[name]) && own[name].length ? own[name] : WORDS[name]).join("|");
  const branches = branchesOf(settings);
  const into = intoBranch(branches);
  const guarded = new RegExp(`(?<![\\p{L}\\p{N}_/-])(?:hauptzweig|${branches.map(literal).join("|")})(?![\\p{L}\\p{N}_/-])`, "iu");
  return {
    about: (kind) => new RegExp(`(?<!\\p{L})(?:${[...KINDS[kind].map(list), ...(ON_GUARDED.has(kind) ? into : [])].join("|")})`, "iu"),
    into: new RegExp(`(?<!\\p{L})(?:${into.join("|")})`, "iu"),
    /** „Push den Zweig der Karte“ meint nicht den geschützten Zweig. Fürs Zusammenführen muss ein Satz, der nur vom Hochladen spricht, ihn sogar nennen. */
    elsewhere: (kind, text) => ON_GUARDED.has(kind) && !guarded.test(text)
      && (/(?<!\p{L})(?:zweig|branch)\p{L}*/iu.test(text) || (kind === "merge" && !new RegExp(`(?<!\\p{L})(?:${[list("zusammenfuehren"), list("veroeffentlichen")].join("|")})`, "iu").test(text))),
    no: new RegExp(`(?<!\\p{L})(?:${list("nein")})(?!\\p{L})`, "iu"),
    yes: new RegExp(`^\\s*(?:${list("ja")})(?!\\p{L})`, "iu"),
  };
}

const clauses = (text) => (String(text ?? "").match(/[^.!?;\n]+[.!?;]*/gu) ?? []).flatMap((sentence) => sentence.split(/,\s*(?=(?:aber|jedoch|sondern)\b)|\s+(?=aber\b)/u)).map((part) => part.trim()).filter(Boolean);
const isQuestion = (clause) => /\?[.!?;]*$/u.test(clause);

// Ein Satz, der die Handlung nennt, ist noch kein Auftrag: „Der Push ist gescheitert.“ berichtet, „Sag mir, ob der Push durch ist.“ fragt. Als Ja zählt nur, was verlangt oder erlaubt.
const word = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "iu");
const REPORTS = word("(?:ge)?scheiter\\p{L}*|fehlgeschlagen|abgebrochen|schiefgegangen|misslungen|kaputt|geklappt|klappt\\p{L}*|fehlt\\p{L}*|funktioniert\\p{L}*|ob|warum|wieso|weshalb|wann|gestern|vorhin|bisher");
const ALLOWS = word("bitte|darfst|darf|dürft|kannst|kann|könnt|sollst|soll|sollt|musst|muss|müssen|freigegeben|freigeb\\p{L}*|freigabe|erlaub\\p{L}*|genehmig\\p{L}*|mach\\p{L}*|dass du|ich (?:will|möchte|hätte gern\\p{L}*)");
const TELLS = word("ist|sind|war|waren|hat|hast|habt|habe|hab|haben|hatte\\p{L}*|wurde\\p{L}*|wird|wirst|werde|willst|wollt\\p{L}*|konnt\\p{L}*|musst\\p{L}*|sollte\\p{L}*|durft\\p{L}*|gab|gibt|ging|kam|kommt|lief|läuft|steht|dauert\\p{L}*|ich");
const LEADING = /^(?:[\s,:–-]|(?:und|dann|jetzt|nun|also|gut|so|danach|anschließend|einfach|noch|auch|ja|jo|ok|okay|genau|klar|gerne|passt|los|das|den|die|der|es|alles|danke|super|perfekt|top|prima|erst|sofort|nur|direkt|gleich)(?!\p{L}))+/iu;
const NOMINAL = word("dem|beim|zum|vom|des|nach|vor|fürs|am|im|zu");

/** Ob ein Satzteil, der die Handlung nennt, sie verlangt oder erlaubt. */
function demands(part, about, { yes, into }) {
  if (REPORTS.test(part)) return false;
  if (ALLOWS.test(part)) return true;
  if (TELLS.test(part)) return false;
  if (into.test(part) || yes.test(part) || about.exec(part.replace(LEADING, ""))?.index === 0) return true;
  // „Alles auf main pushen“: die Grundform verlangt, „nach dem Hochladen“ nicht.
  const found = about.exec(part);
  const whole = /^\p{L}+/u.exec(part.slice(found.index))?.[0] ?? "";
  return /(?:en|ern|eln)$/iu.test(whole) && !NOMINAL.test(part.slice(0, found.index).trim().split(/\s+/u).at(-1) ?? "");
}

// ---------- Protokoll ----------

const withoutQuoted = (text) => text.replace(/<(system-reminder|pasted_content)\b[^>]*>[\s\S]*?<\/\1\b[^>]*>/gu, " ").trim();

function humanText(entry) {
  let content;
  if (entry.type === "user" && entry.origin?.kind === "human" && !entry.isMeta && !entry.isCompactSummary) content = entry.message?.content;
  else if (entry.type === "attachment" && entry.attachment?.type === "queued_command" && entry.attachment.origin?.kind === "human") content = entry.attachment.prompt;
  else return null;
  if (typeof content === "string") return withoutQuoted(content);
  if (!Array.isArray(content) || content.some((block) => block?.type === "tool_result")) return null;
  return withoutQuoted(content.filter((block) => block?.type === "text").map((block) => block.text).join("\n"));
}

/** Die letzten `limit` Äußerungen der Person, die neueste zuerst: Nachrichten und Antworten im Auswahlfenster, je mit dem, was Claude davor gesagt oder gefragt hat. */
export function ownerEvents(protocol, limit) {
  const events = [];
  const lines = protocol.split("\n");
  let open = null; // die jüngst gefundene Äußerung, deren Vorgeschichte noch gelesen wird
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    let entry;
    try { entry = JSON.parse(lines[i]); } catch { continue; }
    if (!entry || entry.isSidechain) continue;
    const result = entry.toolUseResult;
    const window = entry.type === "user" && result?.answers && result?.questions
      ? (Array.isArray(entry.message?.content) ? entry.message.content.find((block) => block?.type === "tool_result")?.tool_use_id : null)
      : null;
    const text = humanText(entry);
    if (text !== null || window) {
      if (events.length >= limit) break;
      open = window
        ? { id: entry.uuid, window: true, call: window, questions: result.questions, answers: result.answers, notes: result.annotations ?? {} }
        : { id: entry.uuid, text, before: "", ask: "" };
      events.push(open);
      continue;
    }
    if (entry.type !== "assistant" || !Array.isArray(entry.message?.content)) continue;
    for (const block of entry.message.content) {
      // Ein Fenster zählt nur, wenn sein Aufruf wirklich das Auswahlfenster war.
      if (block?.type === "tool_use" && block.name === "AskUserQuestion") for (const event of events) if (event.call === block.id) event.asked = true;
    }
    if (!open || open.window) continue;
    for (const block of entry.message.content) {
      if (block?.type === "text" && !open.before) open.before = block.text;
      if (block?.type === "tool_use" && /wrap_up$/u.test(block.name) && !open.ask) open.ask = String(block.input?.ask ?? "");
    }
  }
  return events.filter((event) => !event.window || event.asked);
}

/** „yes“, „no“ oder null, wenn die Äußerung nichts dazu sagt. */
export function verdict(event, kind, match) {
  const { yes, no } = match;
  const about = match.about(kind);
  if (event.window) {
    let found = null;
    for (const question of event.questions) {
      const given = [event.answers[question.question] ?? ""].flat().join(", ");
      const asked = `${question.header ?? ""} ${question.question}`;
      if ((!about.test(asked) && !about.test(given)) || match.elsewhere(kind, `${asked} ${given}`)) continue;
      if (no.test(`${given} ${event.notes[question.question]?.notes ?? ""}`) || !(about.test(given) || yes.test(given))) return "no";
      found = "yes";
    }
    return found;
  }
  const named = clauses(event.text).filter((clause) => about.test(clause));
  const without = new RegExp(`(?<!\\p{L})(?:ohne|(?:an)?statt)\\s(?:[^,:;.!?\\n]{0,40}\\s)?${about.source}`, "iu");
  if (named.some((clause) => no.test(clause) || without.test(clause))) return "no";
  if (named.some((clause) => !isQuestion(clause) && !match.elsewhere(kind, clause) && clause.split(/,\s*|:\s+/u).some((part) => about.test(part) && demands(part, about, match)))) return "yes";
  // Sonst zählt nur eine kurze Antwort auf eine Frage danach.
  if (!clauses(`${event.before}\n${event.ask}`).some((clause) => isQuestion(clause) && about.test(clause) && !match.elsewhere(kind, clause))) return null;
  const reply = event.text.trim();
  if (reply.length > 70) return null;
  if (no.test(reply)) return "no";
  return yes.test(reply) && !reply.endsWith("?") ? "yes" : null;
}

/** Das Protokoll einer Sitzung in den Claude-Ordnern dieses Rechners und der Konten des Harness, oder null. */
export function findTranscript(ctx, session) {
  if (!/^[A-Za-z0-9_-]{1,100}$/u.test(session ?? "")) return null;
  const roots = [];
  if (ctx.env.CLAUDE_CONFIG_DIR) roots.push(path.join(ctx.env.CLAUDE_CONFIG_DIR, "projects"));
  roots.push(path.join(ctx.env.USERPROFILE || ctx.env.HOME || os.homedir(), ".claude", "projects"));
  const accounts = path.join(ctx.harness, ".accounts");
  if (isDirectory(accounts)) for (const name of fs.readdirSync(accounts)) roots.push(path.join(accounts, name, "claude", "projects"));
  for (const root of roots) {
    if (!isDirectory(root)) continue;
    for (const folder of fs.readdirSync(root)) {
      const file = path.join(root, folder, `${session}.jsonl`);
      if (isFile(file)) return file;
    }
  }
  return null;
}

// ---------- Verbrauch ----------

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
export const storeFile = (harness) => path.join(runtimeDir(harness), "freigaben.json");
const REPEAT_MS = 10 * 60 * 1000;
/** Ob ein schon verwendetes Ja diese Handlung noch deckt. */
function covered(used, { target, commit = null, after = null, parents = [], once = false }, fromGit) {
  if (used.target !== target) return false;
  if (commit) {
    // Der Git-Hook sieht nur die Zweige, die sich wirklich ändern; ein Teil des freigegebenen Stands ist damit gedeckt.
    if (used.commit) return commit.split(" ").every((sha) => used.commit.split(" ").includes(sha));
    // Erlaubt war ein Befehl, der den Stand erst macht: Gedeckt ist genau dieser. Im Git-Hook steht er fest, sonst ist es der eine Commit danach.
    return fromGit || (Boolean(used.after) && (commit === used.after || parents.includes(used.after)));
  }
  if (after || used.after) return !used.commit && used.after === after;
  // Ohne festen Stand gilt das Ja noch für einen neuen Versuch, nicht für spätere Inhalte.
  return !once || Date.now() - Date.parse(used.at) < REPEAT_MS;
}

/**
 * Ob jede der Handlungen `{ kind, target, commit, after, parents, once }` durch ein Wort der Person gedeckt ist; wenn ja, ist dieses Wort damit verbraucht. `kind` steht in KINDS,
 * `commit` ist der Stand, der hinausgeht, `after` der Stand vor einem Befehl, der ihn erst macht, `once` heißt: die Handlung sagt nicht, welcher Inhalt hinausgeht.
 * Dieselbe Handlung am selben Stand darf wiederholt werden, damit die Sperre vor dem Befehl und der Git-Hook (`git`) sich nicht gegenseitig das Ja wegnehmen.
 */
export async function permit(ctx, actions, { transcript = null, session = ctx.session, git = false } = {}) {
  const file = transcript && isFile(transcript) ? transcript : findTranscript(ctx, session);
  if (!file) return { ok: false, why: "unreadable", kind: actions[0].kind };
  const events = ownerEvents(fs.readFileSync(file, "utf8"), ctx.settings.freigabe?.nachrichten ?? 6);
  const match = patterns(ctx.settings);
  return withLock(path.join(runtimeDir(ctx.harness), "locks"), "freigaben", () => {
    const spent = readJson(storeFile(ctx.harness)) ?? {};
    const taken = {};
    for (const action of actions) {
      const { kind, target, commit = null, after = null } = action;
      let decision = null; let word = null;
      for (const event of events) if ((word = verdict(event, kind, match))) { decision = event; break; }
      if (word !== "yes") return { ok: false, why: "none", kind };
      const key = `${decision.id} ${kind}`;
      const used = taken[key] ?? spent[key];
      if (used && !covered(used, action, git)) return { ok: false, why: "spent", kind };
      const settled = used?.commit ?? commit;
      taken[key] = { target, commit: settled, after: settled ? null : after, at: used?.at ?? new Date().toISOString() };
    }
    const fresh = Object.fromEntries(Object.entries(spent).filter(([, value]) => Date.now() - Date.parse(value.at) < KEEP_MS));
    writeJson(storeFile(ctx.harness), { ...fresh, ...taken });
    return { ok: true };
  });
}

/** Der Anfang des Satzes je Art der Handlung. */
export const WHAT = {
  push: (branches) => `Angehalten: Auf ${either(branches)} wird nur mit einem Ja im Chat hochgeladen`,
  branch: () => "Angehalten: Zweige einzelner Karten gehen in diesem Projekt nur mit einem Ja im Chat hoch, weil „Zweige hochladen“ aus ist",
  merge: (branches) => `Angehalten: In ${either(branches)} wird nur mit einem Ja im Chat zusammengeführt`,
  release: () => "Angehalten: Ein Release oder ein Versionsstand geht nur mit einem Ja dazu im Chat hinaus",
  live: () => "Angehalten: Live gestellt oder veröffentlicht wird nur mit einem Ja im Chat",
  database: () => "Angehalten: Eine Datenbank im Netz wird nur mit einem Ja im Chat geändert",
  delete: () => "Angehalten: Auf GitHub wird nur gelöscht oder überschrieben, wenn es im Chat verlangt ist",
};
const MISSING = {
  none: "in den letzten Nachrichten steht keins, also erst im Chat danach fragen und den Befehl nach dem Ja noch einmal ausführen",
  spent: "das letzte ist schon für einen früheren Befehl verbraucht, also neu im Chat fragen und den Befehl nach dem neuen Ja ausführen",
  unreadable: "das Protokoll dieser Sitzung ließ sich nicht lesen, darum führt den Befehl nur ein Mensch in seinem eigenen Terminal aus",
};
/** Der eine Satz zu einer Ablehnung. */
export const refusal = ({ why, kind }, settings) => `${WHAT[kind](branchesOf(settings))}, und ${MISSING[why]}.`;
