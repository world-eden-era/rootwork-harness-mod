// Der Text einer Karte und die Kommentare des Harness daran. Gelesen werden das Ticketformat von super-board (Checkliste unter „Acceptance Criteria“) und die Form
// von Rootwork (eigene Abschnitte, „Checkliste“); geschrieben wird das Ticketformat mit dem Abschnitt „Auftrag“ davor. Beim Abhaken ändert sich je Schritt seine Zeile, und darunter kommt
// sein Beleg dazu; beim Ergänzen kommen nur Zeilen dazu; ersetzt wird allein ein Punkt des Auftrags, der zu wenig sagt.
// Übernommen aus harness-core/karten/ticket.mjs (Abschnitte, ticketBauen) und card-model.mjs (Checklisten-Zeile).
import { isOrder } from "./order.mjs";

const HEADING = /^##[ \t]+(.+?)[ \t#]*$/u;
const FENCE = /^ {0,3}(`{3,}|~{3,})/u;
const BOX = /^\s*[-*+] \[([ xX])\][ \t]?(.*)$/u;
const PLAN_SECTIONS = ["acceptance criteria", "checkliste", "plan"];
const POINTS = ["problem", "intent", "goal", "scope"];

/** Je Zeile ihr Abschnitt („## Name“, klein geschrieben) und ob sie in einem Codeblock steht. */
function scan(body) {
  let section = null;
  let fence = null;
  return String(body ?? "").split("\n").map((raw, index) => {
    const line = raw.replace(/\r$/u, "");
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      return { index, line, section, code: true };
    }
    if (mark) { fence = mark; return { index, line, section, code: true }; }
    const heading = HEADING.exec(line)?.[1];
    if (heading) section = heading.toLowerCase();
    return { index, line, section, code: false, heading: Boolean(heading) };
  });
}

/** Der Text unter „## Name“, oder null, wenn es den Abschnitt nicht gibt. */
export function section(body, name) {
  const rows = scan(body).filter((row) => row.section === name.toLowerCase());
  return rows.length ? rows.filter((row) => !row.heading).map((row) => row.line).join("\n").trim() : null;
}

const stepText = (rest) => rest.replace(/ · @[\w-]+/gu, "").replace(/ · bis \d{4}-\d{2}-\d{2}/gu, "").trim();

/** Die Schritte der Karte: [{ zeile, done, text }]. Ohne Plan-Abschnitt zählt jedes Häkchen außerhalb von Codeblöcken. */
export function checklist(body) {
  const rows = scan(body).filter((row) => !row.code && BOX.test(row.line));
  const name = PLAN_SECTIONS.find((plan) => rows.some((row) => row.section === plan));
  return rows.filter((row) => !name || row.section === name).map((row) => {
    const [, mark, rest] = BOX.exec(row.line);
    return { zeile: row.index, done: mark !== " ", text: stepText(rest) };
  });
}

const indent = (line) => /^\s*/u.exec(line)[0].length;
const PROOF = /^\s*↳ Beleg:/u;
/** Der Beleg zu einem Schritt, wie er unter ihm steht. Ein Kommentarzeichen bliebe offen und machte den Rest der Karte auf GitHub unsichtbar. */
export const proofLine = ({ was, wo }) => `↳ Beleg: ${oneLine(was)} · Wo: ${oneLine(wo)}`.replaceAll("<!--", "<! --");

/** Die Belege direkt unter dem Schritt in Zeile `zeile`, ohne Einrückung. */
export function proofsAt(body, zeile) {
  const found = [];
  for (const line of String(body ?? "").split("\n").slice(zeile + 1)) {
    if (!PROOF.test(line)) break;
    found.push(line.trim());
  }
  return found;
}

/** Hakt die Zeilen ab und setzt unter jede ihren Beleg, hinter schon vorhandene: `ticks` ist [{ zeile, beleg }], `beleg` eine Zeile aus proofLine. */
export function tickLines(body, ticks) {
  const lines = String(body).split("\n");
  const cr = String(body).includes("\r\n") ? "\r" : "";
  // Von unten nach oben, damit die Zeilennummern darüber stimmen.
  for (const { zeile, beleg } of [...ticks].sort((a, b) => b.zeile - a.zeile)) {
    lines[zeile] = lines[zeile].replace("[ ]", "[x]");
    lines.splice(zeile + 1 + proofsAt(body, zeile).length, 0, `${" ".repeat(indent(lines[zeile]) + 2)}${beleg}${cr}`);
  }
  return lines.join("\n");
}

const PLACEHOLDER = /die Quelle nennt kein/u;
const clean = (text) => (text && !PLACEHOLDER.test(text) ? text.trim() : "");

const isRootwork = (body) => /^<!-- rootwork-karte:\d+ -->/u.test(String(body ?? ""));
const SPEC = /Spec mit ## Auftrag:/u;
/** Steht im Auftrag hinter einem Wortlaut, der nicht vom Menschen selbst kommt oder sich in keinem Protokoll findet. */
export const ADDED = "<!-- harness-nachgetragen -->";

/** Einer der vier Punkte: als Zeile oder Unterabschnitt im Auftrag, sonst sein eigener Abschnitt; leer, wenn er fehlt. */
function point(body, order, name) {
  const inline = order && new RegExp(`^[ \\t]*(?:[-*][ \\t]+)?\\*\\*${name}:?\\*\\*:?[ \\t]*(.+)$`, "imu").exec(order)?.[1];
  const sub = order && new RegExp(`^###[ \\t]+${name}[^\\n]*\\n+([^\\n#]+)`, "imu").exec(order)?.[1];
  return clean(inline ?? sub ?? section(body, name));
}

/** Wörter, die offenlassen, was gemeint ist. */
export const OPEN = /(?<![\p{L}\d])(?:TODO|TBD|FIXME|etc|usw|und so weiter|and so on)(?![\p{L}\d])|(?:\.\.\.|…)\s*$/iu;
export const countWords = (text) => text.split(/\s+/u).filter((word) => /[\p{L}\d]/u.test(word)).length;
/** Ob ein Punkt des Auftrags zu wenig sagt, um danach zu arbeiten: ein einzelnes Wort oder ein offenes Ende. Als Scope genügt eine Datei oder ein Ordner. */
export const tooShort = (name, text) => Boolean(text) && (OPEN.test(text) || (countWords(text) < 2 && !(name === "scope" && /[\p{L}\d][\\/]|\.[a-z]\w{0,4}`?$/iu.test(text))));

/** Problem, Intent, Goal und Scope, wenn die Form der Karte sie trägt (leer, wenn sie fehlen), sonst {}. */
export function points(body) {
  const order = section(body, "auftrag");
  if ((order === null && !isRootwork(body)) || SPEC.test(order ?? "")) return {};
  return Object.fromEntries(POINTS.map((name) => [name, point(body, order, name)]));
}

/** Was an der Karte für die Arbeit fehlt. Ein Ticket mit Verweis auf eine Spec hat seinen Auftrag dort. */
export function missing(body) {
  const order = section(body, "auftrag");
  const inSpec = SPEC.test(order ?? "");
  const words = (order ?? "").split("\n").filter((line) => line.trim() && !/^\s*(?:[-*]\s+)?\*\*(?:problem|intent|goal|scope):?\*\*|^<!--/iu.test(line) && !PLACEHOLDER.test(line));
  return { inSpec, punkte: inSpec ? [] : POINTS.filter((name) => !point(body, order, name)), wortlaut: !inSpec && !words.length, plan: !checklist(body).length };
}

/**
 * Ob die Karte aus einem Auftrag des Owners stammt (Regel „Nach Herkunft“ für Ready): Sein Wortlaut steht im Auftrag und verlangt etwas (order.mjs). Problem, Intent, Goal und Scope
 * allein genügen nicht, die leitet eine Sitzung selbst ab. Was vor der Kennung für ungeprüften Wortlaut steht, zählt nicht; was danach kam, ist nachgesehen.
 */
export function fromOwner(body, labels = []) {
  const order = section(body, "auftrag") ?? "";
  const told = order.slice(order.includes(ADDED) ? order.lastIndexOf(ADDED) + ADDED.length : 0);
  return labels.includes("herkunft:owner") || SPEC.test(told) || isOrder(wordsIn(told).join("\n"));
}

const wordsIn = (order) => order.split("\n").filter((line) => !/^\s*(?:[-*]\s+)?\*\*(?:problem|intent|goal|scope):?\*\*|^\s*<!--/iu.test(line) && !PLACEHOLDER.test(line))
  .map((line) => line.replace(/^\s*(?:[-*]\s+)?\*\*wortlaut:?\*\*:?/iu, "").replace(/^\s*>\s?/u, "").trim()).join("\n").split(/\n{2,}/u).map((part) => part.trim()).filter(Boolean);
/** Der Wortlaut im Auftrag, absatzweise und ohne Zitatzeichen. */
export const ownerWords = (body) => wordsIn(section(body, "auftrag") ?? "");

// „Nichts offen“ ist nur, was ganz aus diesen Wörtern besteht: „keine offenen Punkte“, „nichts, alles erledigt“. „Nichts unter Safari getestet“ und „nichts erledigt“ sagen, dass etwas fehlt.
const OF_NOTHING = /^(?:es|ist|sind|steht|stehen|bleibt|bleiben|gibt|nichts|nix|gar|keine?[ns]?|nein|none|nothing|no|mehr|weiter|weitere[ns]?|sonst|noch|offen|offene[ns]?|übrig|fehlt|punkte?|fragen?|aufgaben?|schritte?|alles|alle|erledigt|fertig|getan|abgehakt|bekannt|bekannte[ns]?|restpunkte|zu|tun|leer|left|open|items?|todo|n|a)$/u;
export function saysNothing(said) {
  const words = said.toLowerCase().match(/\p{L}+/gu) ?? [];
  const has = (...names) => names.some((name) => words.includes(name));
  const line = words.join(" ");
  if (!words.length) return !/[1-9]/u.test(said);
  if (words.some((word) => !OF_NOTHING.test(word)) || /\d/u.test(said) || /(?:nichts|nix|keine?[ns]?)(?: \p{L}+){0,3} (?:erledigt|fertig|getan|abgehakt)/u.test(line.replace(/alle[s]?.*/u, "")) || /alles (?:ist |noch )*offen|alle(?: \p{L}+)? offen|alles fehlt/u.test(line)) return false;
  return has("nichts", "nix", "nein", "none", "nothing", "no") || words.some((word) => /^keine?[ns]?$/u.test(word)) || (has("alles", "alle") && has("erledigt", "fertig", "getan", "abgehakt")) || ["n a", "leer"].includes(line);
}

/** Schreibt an den Auftrag, dass sein Wortlaut nicht belegt ist: Die Karte zählt dann nicht als Auftrag des Menschen. */
export function unproven(body) {
  const lines = String(body).split("\n");
  append(lines, "auftrag", [ADDED], String(body).includes("\r\n") ? "\r" : "");
  return lines.join("\n");
}

const oneLine = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
const quote = (text) => String(text).trim().split("\n").map((line) => `> ${line.trim()}`).join("\n");

const waits = (nach) => (nach.length ? nach.map((nummer) => `- #${nummer} — muss vorher fertig sein`) : ["- None."]);

/** Der Text einer neuen Karte: Ticketformat von super-board, davor der Auftrag. `belegt`: der Wortlaut stammt nachweislich vom Menschen; `nach`: die Karten, die vorher fertig sein müssen; `spec`: der Text einer Spec, der zwischen Lösung und Kriterien steht. */
export function buildText({ problem, intent, goal, scope, zitat, kontext, fix, spec = "", plan, risiko, nach = [], belegt = true }) {
  const order = [["Problem", problem], ["Intent", intent], ["Goal", goal], ["Scope", scope]].map(([name, text]) => `**${name}:** ${oneLine(text)}`);
  if (zitat) order.push(`**Wortlaut:**\n\n${quote(zitat)}`);
  if (zitat && !belegt) order.push(ADDED);
  return [
    "## Auftrag", order.join("\n\n"), "",
    "## Problem", oneLine(problem), "",
    "## Context", kontext ? oneLine(kontext) : "- **Where:** nicht angegeben", "",
    "## Fix", oneLine(fix) || oneLine(goal), "",
    ...(spec.trim() ? [spec.trim(), ""] : []),
    "## Acceptance Criteria", plan.map((step) => `- [ ] ${oneLine(step)}`).join("\n"), "",
    "## Risk", oneLine(risiko) || "🟡 **Medium** · nicht eingeschätzt", "",
    "## Blocked by", ...waits(nach), "",
  ].join("\n");
}

// --- Nachtragen --------------------------------------------------------------

/** Die Zeilen eines Abschnitts: Überschrift und erste Zeile danach; null, wenn es ihn nicht gibt. */
function bounds(body, name) {
  const rows = scan(body);
  const start = rows.findIndex((row) => row.heading && row.section === name.toLowerCase());
  if (start < 0) return null;
  const next = rows.findIndex((row, index) => index > start && row.heading);
  return { start, end: next < 0 ? rows.length : next };
}

/** Setzt `block` vor die Zeile `at`, mit einer Leerzeile dort, wo sonst Text anstieße. Vorhandene Zeilen bleiben, wie sie sind. */
function insert(lines, at, block, cr) {
  const filled = (line) => line !== undefined && line.trim() !== "";
  const all = [...(filled(lines[at - 1]) ? [""] : []), ...block, ...(filled(lines[at]) ? [""] : [])];
  lines.splice(at, 0, ...all.map((line) => line + cr));
}

/** Hängt `block` an das Ende eines vorhandenen Abschnitts. */
function append(lines, name, block, cr) {
  const { start, end } = bounds(lines.join("\n"), name);
  let at = end;
  while (at > start + 1 && !lines[at - 1].trim()) at -= 1;
  insert(lines, at, block, cr);
}

/** Legt einen neuen Abschnitt an: vor dem ersten der genannten, sonst ans Ende (vor eine Kennung in der letzten Zeile). */
function create(lines, before, block, cr) {
  const found = scan(lines.join("\n")).find((row) => row.heading && before(row.section));
  let at = found ? found.index : lines.length;
  if (!found) while (at > 1 && /^\s*(?:<!--.*-->)?\s*$/u.test(lines[at - 1])) at -= 1;
  insert(lines, at, block, cr);
}

/** Schreibt einen vorhandenen Punkt neu: seine Zeile im Auftrag, sonst die erste unter seiner Überschrift. */
function rewrite(lines, name, value) {
  const inline = new RegExp(`^([ \\t]*(?:[-*][ \\t]+)?\\*\\*${name}:?\\*\\*:?[ \\t]*)[^\\r]+`, "iu");
  const rows = scan(lines.join("\n"));
  let at = rows.findIndex((row) => row.section === "auftrag" && !row.code && inline.test(row.line));
  if (at >= 0) { lines[at] = lines[at].replace(inline, (_, head) => `${head}${value}`); return; }
  at = rows.findIndex((row) => !row.code && new RegExp(`^###?[ \\t]+${name}(?!\\p{L})`, "iu").test(row.line));
  at = rows.findIndex((row, index) => index > at && row.line.trim());
  lines[at] = lines[at].replace(/^[^\r]+/u, () => value);
}

// Die Reihenfolge der festen Abschnitte einer Rootwork-Karte; eigene Abschnitte stehen danach, vor Checkliste und Personenblock.
const ROOTWORK = ["beschreibung", ...POINTS];
const title = (name) => name[0].toUpperCase() + name.slice(1);

/**
 * Trägt nach, was fehlt, und ändert keine vorhandene Zeile außer einem Punkt, der zu wenig sagt (tooShort): `{ text, dazu }`. `dazu` nennt, was dazukam.
 * `belegt`: ob der Wortlaut nachweislich vom Menschen stammt; sonst zählt die Karte dadurch nicht als sein Auftrag. `nach`: die Karten, die vorher fertig sein müssen (leer: keine).
 */
export function supplement(body, { werte = {}, zitat = "", plan = [], labels = [], belegt = false, nach = null }) {
  const lines = String(body ?? "").split("\n");
  const cr = String(body ?? "").includes("\r\n") ? "\r" : "";
  const rootwork = isRootwork(body);
  const gaps = missing(body);
  const fill = gaps.punkte.filter((name) => oneLine(werte[name]));
  const better = Object.entries(points(body)).filter(([name, text]) => tooShort(name, text) && oneLine(werte[name]) && !tooShort(name, oneLine(werte[name]))).map(([name]) => name);
  for (const name of better) rewrite(lines, name, oneLine(werte[name]));
  const steps = gaps.plan ? plan.map(oneLine).filter(Boolean) : [];
  // Steht dort ein Wortlaut, der nicht zählt, kommt der belegte dahinter; sonst käme die Karte nie frei.
  const wanted = gaps.wortlaut || (belegt && !gaps.inSpec && !fromOwner(body, labels) && isOrder(zitat));
  const words = wanted && zitat.trim() ? [`**Wortlaut:**`, "", ...quote(zitat).split("\n")] : [];
  const spaced = (blocks) => blocks.flatMap((block, index) => (index ? ["", ...block] : block));
  const inOrder = [];
  for (const name of fill) {
    const own = rootwork ? bounds(lines.join("\n"), name) : null;
    // In einer Rootwork-Karte steht jeder Punkt in seinem eigenen Abschnitt; steht dort schon etwas Unbrauchbares, kommt er in den Auftrag.
    if (rootwork && !own) create(lines, (heading) => !ROOTWORK.slice(0, ROOTWORK.indexOf(name)).includes(heading), [`## ${title(name)}`, oneLine(werte[name])], cr);
    else if (rootwork && !section(lines.join("\n"), name)) append(lines, name, [oneLine(werte[name])], cr);
    else inOrder.push([`**${title(name)}:** ${oneLine(werte[name])}`]);
  }
  if (words.length) inOrder.push(words);
  if (inOrder.length) {
    if (bounds(lines.join("\n"), "auftrag")) append(lines, "auftrag", spaced(inOrder), cr);
    else create(lines, rootwork ? (heading) => ["checkliste", "personenblock"].includes(heading) : () => true, ["## Auftrag", ...spaced(inOrder)], cr);
  }
  if (steps.length) {
    const boxes = steps.map((step) => `- [ ] ${step}`);
    const existing = PLAN_SECTIONS.find((name) => bounds(lines.join("\n"), name));
    if (existing) append(lines, existing, boxes, cr);
    else if (rootwork) create(lines, (heading) => heading === "personenblock", ["## Checkliste", ...boxes], cr);
    else create(lines, (heading) => ["risk", "blocked by"].includes(heading), ["## Acceptance Criteria", ...boxes], cr);
  }
  const order = nach !== null && !section(body, "blocked by");
  if (order && bounds(lines.join("\n"), "blocked by")) append(lines, "blocked by", waits(nach), cr);
  else if (order) create(lines, (heading) => heading === "personenblock", ["## Blocked by", ...waits(nach)], cr);
  let text = lines.join("\n");
  if (!belegt && !fromOwner(body, labels) && fromOwner(text, labels)) {
    append(lines, "auftrag", [ADDED], cr);
    text = lines.join("\n");
  }
  return { text, dazu: [...POINTS.filter((name) => fill.includes(name) || better.includes(name)).map(title), ...(words.length ? ["Wortlaut"] : []), ...(steps.length ? [steps.length === 1 ? "1 Schritt" : `${steps.length} Schritte`] : []), ...(order ? ["Reihenfolge"] : [])] };
}

/** Hängt Unterpunkte unter den Schritt in Zeile `zeile` (eingerückt, hinter seine vorhandenen Unterpunkte), ohne Zeile ans Ende des Plans. */
export function addSteps(body, steps, zeile = null) {
  const lines = String(body ?? "").split("\n");
  const cr = String(body ?? "").includes("\r\n") ? "\r" : "";
  const plan = checklist(body);
  const at = zeile ?? plan.at(-1).zeile;
  const depth = indent(lines[at]);
  let end = at;
  for (const step of plan.filter((entry) => entry.zeile > at)) { if (indent(lines[step.zeile]) <= depth) break; end = step.zeile; }
  // Der Beleg bleibt bei seinem Schritt: Neues kommt erst dahinter.
  end += proofsAt(body, end).length;
  lines.splice(end + 1, 0, ...steps.map((step) => `${" ".repeat(zeile === null ? depth : depth + 2)}- [ ] ${oneLine(step)}${cr}`));
  return lines.join("\n");
}

const MARK = /^<!-- harness-(\w+)((?: [\w-]+=[\w.:-]+)*) -->\n?/u;

/** Die Kennung in der ersten Zeile eines Kommentars des Harness: { art, ...Werte } oder null. */
export function markOf(body) {
  const found = MARK.exec(String(body ?? ""));
  if (!found) return null;
  return { art: found[1], ...Object.fromEntries(found[2].trim().split(" ").filter(Boolean).map((pair) => pair.split("="))) };
}

export const withMark = (art, values, text) => `<!-- harness-${art} ${Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k}=${String(v).replace(/[^\w.:-]/gu, "-")}`).join(" ")} -->\n${text}`;

export const withoutMarks = (body) => String(body ?? "").replace(/<!--[\s\S]*?-->\n?/gu, "").trim();

/**
 * Trennt die offenen Schritte in den Zeilen `zeilen` samt ihren offenen Unterpunkten vom Plan: { moved: ihre Zeilen für den Plan der neuen Karte, rest: der Text ohne sie, texte }.
 * Abgehakte Unterpunkte bleiben stehen und rücken auf die Ebene des Schritts, unter dem sie standen.
 */
export function splitSteps(body, zeilen) {
  const lines = String(body).split("\n");
  const cr = String(body).includes("\r\n") ? "\r" : "";
  const plan = checklist(body);
  const gone = new Set();
  const moved = [];
  const texte = [];
  for (const zeile of [...zeilen].sort((a, b) => a - b)) {
    if (gone.has(zeile)) continue;
    const depth = indent(lines[zeile]);
    const family = [plan.find((step) => step.zeile === zeile)];
    for (const step of plan.filter((entry) => entry.zeile > zeile)) { if (indent(lines[step.zeile]) <= depth) break; family.push(step); }
    for (const step of family) {
      const rows = Array.from({ length: 1 + proofsAt(body, step.zeile).length }, (_, at) => step.zeile + at);
      if (step.done) {
        const shift = indent(lines[step.zeile]) - depth;
        for (const at of rows) lines[at] = lines[at].slice(Math.min(shift, indent(lines[at])));
        continue;
      }
      texte.push(step.text);
      for (const at of rows) { moved.push(lines[at].slice(Math.min(depth, indent(lines[at]))).replace(/\r$/u, "")); gone.add(at); }
    }
  }
  return { moved, texte, rest: lines.filter((_, at) => !gone.has(at)).join("\n") };
}

/** Derselbe Kartentext mit `zeilen` als ganzem Plan: Auftrag, Entscheidungen und alles andere bleiben, wie sie sind. */
export function withPlan(body, zeilen) {
  const cr = String(body).includes("\r\n") ? "\r" : "";
  const plan = checklist(body);
  const gone = new Set(plan.flatMap((step) => Array.from({ length: 1 + proofsAt(body, step.zeile).length }, (_, at) => step.zeile + at)));
  const lines = String(body).split("\n").filter((_, at) => !gone.has(at));
  lines.splice(plan[0].zeile, 0, ...zeilen.map((line) => line + cr));
  return lines.join("\n");
}

/** Hängt eine Zeile an den Abschnitt `name`; gibt es ihn nicht, entsteht er am Ende. */
export function addLine(body, name, line) {
  const lines = String(body).split("\n");
  const cr = String(body).includes("\r\n") ? "\r" : "";
  if (bounds(body, name)) append(lines, name, [line], cr);
  else create(lines, () => false, [`## ${name}`, "", line], cr);
  return lines.join("\n");
}

/** Der Text ohne den Abschnitt `name`. */
export function withoutSection(body, name) {
  const found = bounds(body, name);
  if (!found) return String(body);
  const lines = String(body).split("\n");
  lines.splice(found.start, found.end - found.start);
  return lines.join("\n");
}
