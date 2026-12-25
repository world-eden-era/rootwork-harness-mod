// Das Ja der Person, direkt aus dem Protokoll der Sitzung: nur ihre eigenen Nachrichten und ihre Wahl im Auswahlfenster zählen, nie Werkzeugergebnisse,
// Benachrichtigungen oder andere Sitzungen. Was ein Satz erlaubt, entscheidet consent.mjs. Ein Ja gilt einmal und für den Inhalt, für den es verwendet wurde. Lesen des Protokolls nach dem
// alten Harness (harness-core/freigabe/protokoll.mjs, harness-core/arbeitsweg/choice.cjs).
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDirectory, isFile, readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { reader, WORDS } from "./consent.mjs";

export { WORDS };

/** Die Zweige, auf die Hochladen nur mit einem Ja geht und die vor dem Überschreiben geschützt sind (freigabe.zweige). */
export function branchesOf(settings) {
  const own = settings ? value(settings, "freigabe.zweige") : null;
  // Eine leere Liste würde die Sperre still abschalten; dafür gibt es die Stufe „aus“.
  return Array.isArray(own) && own.length ? own : ["main", "master"];
}
export const either = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} oder ${names.at(-1)}`);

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

// Antwortet die Person auf eine Stelle, stehen unter „<!-- reply … -->“ eingerückt (> …) Worte von Claude: Sie sind die Frage und nicht ihr Text.
const MARK = /^<!-- (?:reply|attach)\b[^>]*-->[^\S\n]*$/gmu;
const QUOTED = /^[^\S\n]*>[^\S\n]?(.*)$/gmu;
const ownWords = (text) => text.replace(MARK, "").replace(QUOTED, "").trim();

/** Jeder eigene Text einer Äußerung mit dem, worauf er antwortet: [{ before, text }]. */
function repliesOf(event) {
  if (event.window) {
    return event.questions.map(({ header, question }) => ({ before: `${header ?? ""}\n${question}${/\?\s*$/u.test(question) ? "" : "?"}`, text: [[event.answers[question] ?? ""].flat().join(", "), event.notes[question]?.notes ?? ""].join("\n") }));
  }
  const [first, ...marked] = event.raw.split(MARK);
  return [{ before: `${event.before}\n${event.ask}`, text: ownWords(first) }, ...marked.map((part) => ({ before: [...part.matchAll(QUOTED)].map((line) => line[1]).join("\n"), text: ownWords(part) }))];
}

/** Die letzten `limit` Äußerungen der Person, die neueste zuerst: Nachrichten und Antworten im Auswahlfenster, je mit dem, was Claude davor gesagt oder gefragt hat (`replies`). */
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
        : { id: entry.uuid, text: ownWords(text), raw: text, before: "", ask: "" };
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
  return events.filter((event) => !event.window || event.asked).map((event) => ({ ...event, replies: repliesOf(event) }));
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
const digest = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);

/** Wie ein früherer Aufruf laut Protokoll ausging: „ok“, „error“ oder null, wenn sein Ergebnis dort nicht steht. */
function outcome(protocol, call) {
  for (const line of call ? protocol.split("\n") : []) {
    if (!line.includes(call) || !line.includes("tool_result")) continue;
    let content;
    try { content = JSON.parse(line).message?.content; } catch { continue; }
    const result = Array.isArray(content) ? content.find((block) => block?.type === "tool_result" && block.tool_use_id === call) : null;
    if (result) return result.is_error ? "error" : "ok";
  }
  return null;
}

/** Ob ein schon verwendetes Ja diese Handlung noch deckt. */
function covered(used, { kind, target, commit = null, after = null, parents = [], content = null, head = null }, { git, protocol }) {
  if (used.target !== target) return false;
  // Ein neuer Commit im selben Pull Request ist etwas anderes; sagt GitHub den Stand nicht, ist es auch nicht belegt.
  if (kind === "merge" && (!head || used.head !== head)) return false;
  // Den Versionsstand hochladen und das Release anlegen ist zusammen eine Sache; nur einer der beiden Befehle kennt den Commit.
  if (kind === "release" && content === null) return !commit || !used.commit || commit === used.commit;
  if (commit) {
    // Der Git-Hook sieht nur die Zweige, die sich wirklich ändern; ein Teil des freigegebenen Stands ist damit gedeckt.
    if (used.commit) return commit.split(" ").every((sha) => used.commit.split(" ").includes(sha));
    // Erlaubt war ein Befehl, der den Stand erst macht: Gedeckt ist genau dieser. Im Git-Hook steht er fest, sonst ist es der eine Commit danach.
    return git || (Boolean(used.after) && (commit === used.after || parents.includes(used.after)));
  }
  if (after || used.after) return !used.commit && used.after === after;
  if (content === null) return true;
  const recent = Date.now() - Date.parse(used.at) < REPEAT_MS;
  // Der Git-Hook sieht denselben Push in anderer Form; beim ersten Mal gehört er zum Befehl davor, danach zählt sein eigener Inhalt.
  if (git) return used.git ? used.git === digest(content) : recent;
  // Derselbe Inhalt darf nach einem Fehlschlag noch einmal; ist er schon gelungen, ist das Ja eingelöst.
  const last = outcome(protocol, used.call);
  return used.content === digest(content) && (last === null ? recent : last === "error");
}

/** Ob ein schon verwendetes Ja denselben Commit auf dem anderen Weg deckt: erst hochgeladen, dann als Pull Request zusammengeführt, oder umgekehrt. `head` ist der letzte Commit des Pull Requests. */
const sameContent = (used, { commit = null, head = null }) => Boolean((head && used.commit?.split(" ").includes(head)) || (commit && commit === used.head));

/**
 * Ob jede der Handlungen `{ kind, target, commit, after, parents, content, head, pull, version, thing }` durch ein Wort der Person gedeckt ist; wenn ja, ist dieses Wort damit verbraucht, außer
 * `book` ist aus: Dann wird nur gefragt. `kind` steht in consent-words.mjs (KINDS), `commit` ist der Stand, der hinausgeht, `after` der Stand vor einem Befehl, der ihn erst macht, `content` der Inhalt, wenn `target` ihn nicht schon sagt (SQL, Befehl),
 * `head` der letzte Commit eines Pull Requests, `thing` beim Löschen und Kaufen die Sache. `call` ist die Kennung des Werkzeugaufrufs. Dieselbe Handlung am selben Stand darf wiederholt werden,
 * damit die Sperre vor dem Befehl und der Git-Hook (`git`) sich nicht gegenseitig das Ja wegnehmen.
 */
export async function permit(ctx, actions, { transcript = null, session = ctx.session, call = null, git = false, book = true } = {}) {
  const file = transcript && isFile(transcript) ? transcript : findTranscript(ctx, session);
  if (!file) return { ok: false, why: "unreadable", action: actions[0] };
  const protocol = fs.readFileSync(file, "utf8");
  const events = ownerEvents(protocol, ctx.settings.freigabe?.nachrichten ?? 6);
  const verdict = reader(ctx.settings, branchesOf(ctx.settings));
  return withLock(path.join(runtimeDir(ctx.harness), "locks"), "freigaben", () => {
    const spent = readJson(storeFile(ctx.harness)) ?? {};
    const taken = {};
    for (const given of actions) {
      // Was ein Aufruf auf einmal ändert, ist zusammen ein Inhalt.
      const alike = actions.filter((other) => other.kind === given.kind && other.target === given.target).map((other) => other.content ?? null);
      const action = { ...given, content: alike.includes(null) ? null : alike.join("\n") };
      const { kind, target, commit = null, after = null, content, head = null } = action;
      let decision = null; let said = null;
      for (const event of events) if ((said = verdict(event, action)).word) { decision = event; break; }
      if (said?.word !== "yes") return { ok: false, why: "none", action: given };
      // Nennt die Person jede Sache einzeln, gilt ihr Wort für jede einmal. Kann es das Hochladen und das Zusammenführen meinen, gilt es für einen Inhalt und nicht für jedes einmal.
      const key = `${decision.id} ${said.both === false ? "push/merge" : kind}${said.how === "each" ? ` ${target}` : ""}`;
      const used = taken[key] ?? spent[key];
      if (used && sameContent(used, action)) { taken[key] = used; continue; }
      if (used && !covered(used, action, { git, protocol })) return { ok: false, why: "spent", action: given };
      const settled = used?.commit ?? commit;
      taken[key] = { target, commit: settled, after: settled ? null : after, at: used?.at ?? new Date().toISOString(), ...(used?.head ?? head ? { head: used?.head ?? head } : {}),
        ...(content === null ? {} : git ? { ...used, git: digest(content) } : { ...used, content: digest(content), call }) };
    }
    const fresh = Object.fromEntries(Object.entries(spent).filter(([, value]) => Date.now() - Date.parse(value.at) < KEEP_MS));
    if (book) writeJson(storeFile(ctx.harness), { ...fresh, ...taken });
    return { ok: true };
  });
}

/**
 * Die Frage der Sperren vor einem Befehl: null, wenn alles gedeckt ist, sonst der Satz, der ihn anhält. Führt hook.mjs die Sperren aus (`ctx.booking`), wird erst gebucht, wenn auch keine
 * danach angehalten hat: Ein Befehl, der nicht läuft, verbraucht kein Ja. Gebucht wird mit einer neuen Prüfung, damit zwei gleichzeitige Aufrufe nicht dasselbe Ja bekommen.
 */
export async function ask(ctx, actions, options) {
  const all = [...(ctx.booking?.actions ?? []), ...actions];
  const decide = async (book) => { const result = await permit(ctx, all, { ...options, book }); return result.ok ? null : refusal(result, ctx.settings); };
  const why = await decide(!ctx.booking);
  if (ctx.booking && !why) Object.assign(ctx.booking, { actions: all, run: () => decide(true) });
  return why;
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
  overwrite: () => "Angehalten: Auf GitHub wird nur gelöscht oder überschrieben, wenn es im Chat verlangt ist",
  buy: () => "Angehalten: Gekauft wird nur mit einem Ja im Chat",
};
// Die Frage, auf die ein Ja reicht; beim Löschen und Kaufen sagt sie die Sache selbst (github-delete.mjs, release.mjs).
const QUESTION = {
  push: ([branch]) => `Soll ich auf ${branch} hochladen?`, branch: () => "Soll ich den Zweig der Karte hochladen?", merge: ([branch], { pull }) => `Soll ich ${pull?.nummer ? `Pull Request ${pull.nummer} ` : ""}in ${branch} zusammenführen?`,
  release: (branches, { version }) => `Soll ich das Release ${version ? `${version} ` : ""}veröffentlichen?`, live: () => "Soll ich das live stellen?", database: () => "Soll ich die Datenbank ändern?", buy: () => "Soll ich das kaufen?",
};
const MISSING = {
  none: "und in den letzten Nachrichten steht keins",
  spent: "und das letzte ist schon für einen früheren Befehl oder einen anderen Inhalt verbraucht",
};
/** Der eine Satz zu einer Ablehnung: was fehlt und wie es weitergeht. */
export function refusal({ why, action }, settings) {
  const branches = branchesOf(settings);
  const start = WHAT[action.kind](branches);
  if (why === "unreadable") return `${start}, und das Protokoll dieser Sitzung ließ sich nicht lesen, darum führt den Befehl nur ein Mensch in seinem eigenen Terminal aus.`;
  return `${start}, ${MISSING[why]}: Frag im Chat „${action.thing?.question ?? QUESTION[action.kind](branches, action)}“, sag dazu, was sich ändert, und führ den Befehl nach dem Ja noch einmal aus.`;
}
