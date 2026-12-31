// Am Anfang jeder Sitzung mit Karte und nach jeder Zusammenfassung: der Inhalt der Karte, denn für die Arbeit zählt nur sie. Er kommt mit einem eigenen Hook-Aufruf (hook.mjs karte), weil Claude
// jeden Text für sich misst und ab 10.000 Zeichen nur eine Vorschau zeigt (form.mjs). Darum steht hier nur das Nötige und der Befehl für den Rest.
// Bis der Inhalt da ist, steht bei der Sitzung `karteFehlt`: Bleibt es stehen (kein Netz, Abbruch), hält guards/card-read.mjs sie einmal an, bevor sie etwas ändert.
import { allComments, readIssue } from "../cards/github.mjs";
import { ADDED, checklist, markOf, section } from "../cards/text.mjs";
import * as store from "../sessions/store.mjs";
import { soon } from "./state.mjs";

const HOECHSTENS = 9000;
const cut = (text, max) => (text.length > max ? `${text.slice(0, max).trimEnd()} … (gekürzt)` : text);
const plain = (body) => String(body ?? "").replaceAll("\r\n", "\n").replaceAll(ADDED, "(Der Wortlaut darüber ist nicht als Wort des Owners belegt.)").replace(/<!--[\s\S]*?-->/gu, "").trim();

/** Der Auftrag, wie er an der Karte steht: der Abschnitt „Auftrag“, sonst die vier Punkte als eigene Abschnitte, sonst der ganze Text. */
function order(body) {
  const own = section(body, "auftrag");
  if (own !== null) return plain(own);
  const parts = ["beschreibung", "problem", "intent", "goal", "scope"].map((name) => [name, section(body, name)]).filter(([, text]) => text);
  return plain(parts.length ? parts.map(([name, text]) => `${name[0].toUpperCase()}${name.slice(1)}: ${text}`).join("\n") : body);
}

const day = (time) => new Date(time).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const entry = (comment, max) => `— ${day(comment.createdAt)}: ${cut(plain(comment.body), max)}`;

/** Entscheidungen sind, was so überschrieben ist oder ein Wort des Owners nennt; Berichte und Rückgaben zählen zu den Notizen. */
export function isDecision(comment) {
  const mark = markOf(comment.body);
  if (mark?.entscheidung) return true;
  return !["bericht", "rueckgabe"].includes(mark?.art) && /^##[ \t]+Entscheidung|Wort des Owners/mu.test(comment.body);
}

/** Die jüngsten Einträge, die zusammen in `max` Zeichen passen, in ihrer Reihenfolge. */
function latest(entries, max) {
  const kept = [];
  let length = 0;
  for (const text of [...entries].reverse()) {
    length += text.length + 1;
    if (kept.length && length > max) return [`(${entries.length - kept.length} ältere stehen an der Karte)`, ...kept];
    kept.unshift(text);
  }
  return kept;
}

export function cardText(raw, comments, { nummer, projekt }) {
  const shown = comments.filter((comment) => markOf(comment.body)?.art !== "status");
  const decisions = shown.filter(isDecision);
  const notes = shown.filter((comment) => !isDecision(comment)).slice(-3);
  const steps = checklist(raw.text).map((step, index) => ({ ...step, nummer: index + 1 })).filter((step) => !step.done).map((step) => `[ ] ${step.nummer}. ${step.text}`);
  const written = section(raw.text, "entscheidungen");
  const all = [...(written ? [plain(written)] : []), ...decisions.map((comment) => entry(comment, 1200))];
  const sub = raw.unterkarten?.gesamt ? `Unterkarten: ${raw.unterkarten.fertig} von ${raw.unterkarten.gesamt} fertig` : null;
  const blocks = [
    `Karte ${nummer}: ${raw.titel}${raw.offen ? "" : " (geschlossen)"}. Das ist ihr Inhalt jetzt, von GitHub gelesen; danach arbeitest du.`,
    `Auftrag:\n${cut(order(raw.text), 3000) || "An der Karte steht keiner."}`,
    raw.eltern?.text ? `Auftrag der Auftragskarte ${raw.eltern.nummer}:\n${cut(order(raw.eltern.text), 2000)}` : null,
    `Offene Schritte:\n${[cut(steps.join("\n"), 2000) || "Keine.", sub].filter(Boolean).join("\n")}`,
    all.length ? `Entscheidungen:\n${cut(latest(all, 2000).join("\n"), 2400)}` : "Entscheidungen: keine an der Karte.",
    notes.length ? `Letzte Notizen:\n${notes.map((comment) => entry(comment, 500)).join("\n")}` : null,
  ].filter(Boolean).join("\n\n");
  return `${cut(blocks, HOECHSTENS)}\n\nAlles Weitere: „harness karte zeigen ${nummer}${projekt ? ` --projekt ${projekt}` : ""}“.`;
}

export async function handle(input, ctx) {
  const record = ctx.session ? store.read(ctx.harness, ctx.session) : null;
  const card = store.ownCard(record);
  if (!card) return null;
  const ref = { repo: card.repo, nummer: card.nummer, projekt: card.projekt ?? null };
  await store.update(ctx.harness, ctx.session, (entry) => { entry.karteFehlt = ref; });
  const found = await soon(ctx, async () => {
    const raw = await readIssue(ctx, ref.repo, ref.nummer, { projekt: ref.projekt });
    return { raw, comments: raw.mehrKommentare ? await allComments(ctx, ref.repo, ref.nummer, { projekt: ref.projekt }) : raw.kommentare };
  });
  const command = `„harness karte zeigen ${ref.nummer}${ref.projekt ? ` --projekt ${ref.projekt}` : ""}“`;
  if (!found) return { context: `Der Inhalt von Karte ${ref.nummer} ließ sich gerade nicht lesen. Lies sie mit ${command}, bevor du etwas änderst oder eine Sitzung startest.` };
  await store.update(ctx.harness, ctx.session, (entry) => { delete entry.karteFehlt; });
  return { context: cardText(found.raw, found.comments, ref) };
}
