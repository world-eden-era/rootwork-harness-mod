// Der Text einer Karte und die Kommentare des Harness daran. Gelesen werden das Ticketformat von super-board (Checkliste unter „Acceptance Criteria“) und die Form
// von Rootwork (eigene Abschnitte, „Checkliste“); geschrieben wird das Ticketformat mit dem Abschnitt „Auftrag“ davor. Beim Abhaken ändert sich genau eine Zeile.
// Übernommen aus harness-core/karten/ticket.mjs (Abschnitte, ticketBauen) und card-model.mjs (Checklisten-Zeile).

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

export function tickLine(body, zeile) {
  const lines = String(body).split("\n");
  lines[zeile] = lines[zeile].replace("[ ]", "[x]");
  return lines.join("\n");
}

const PLACEHOLDER = /die Quelle nennt kein/u;
const clean = (text) => (text && !PLACEHOLDER.test(text) ? text.trim() : "");

/** Problem, Intent, Goal und Scope, wenn die Form der Karte sie trägt (leer, wenn sie fehlen), sonst {}. */
export function points(body) {
  const order = section(body, "auftrag");
  const rootwork = /^<!-- rootwork-karte:\d+ -->/u.test(String(body ?? ""));
  if ((order === null && !rootwork) || /Spec mit ## Auftrag:/u.test(order ?? "")) return {};
  return Object.fromEntries(POINTS.map((name) => {
    const inline = order && new RegExp(`^[ \\t]*(?:[-*][ \\t]+)?\\*\\*${name}:?\\*\\*:?[ \\t]*(.+)$`, "imu").exec(order)?.[1];
    const sub = order && new RegExp(`^###[ \\t]+${name}[^\\n]*\\n+([^\\n#]+)`, "imu").exec(order)?.[1];
    return [name, clean(inline ?? sub ?? section(body, name))];
  }));
}

/** Ob die Karte aus einem Auftrag des Owners stammt (Regel „Nach Herkunft“ für Ready). */
export function fromOwner(body, labels = []) {
  const order = section(body, "auftrag");
  return labels.includes("herkunft:owner") || Boolean(order && !/die Quelle nennt keinen Auftrag/u.test(order));
}

const oneLine = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
const quote = (text) => String(text).trim().split("\n").map((line) => `> ${line.trim()}`).join("\n");

/** Der Text einer neuen Karte: Ticketformat von super-board, davor der Auftrag. */
export function buildText({ problem, intent, goal, scope, zitat, kontext, fix, plan, risiko }) {
  const order = [["Problem", problem], ["Intent", intent], ["Goal", goal], ["Scope", scope]].map(([name, text]) => `**${name}:** ${oneLine(text)}`);
  if (zitat) order.push(`**Wortlaut:**\n\n${quote(zitat)}`);
  return [
    "## Auftrag", order.join("\n\n"), "",
    "## Problem", oneLine(problem), "",
    "## Context", kontext ? oneLine(kontext) : "- **Where:** nicht angegeben", "",
    "## Fix", oneLine(fix) || oneLine(goal), "",
    "## Acceptance Criteria", plan.map((step) => `- [ ] ${oneLine(step)}`).join("\n"), "",
    "## Risk", oneLine(risiko) || "🟡 **Medium** · nicht eingeschätzt", "",
    "## Blocked by", "- None.", "",
  ].join("\n");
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
