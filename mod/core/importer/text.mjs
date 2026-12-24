// Titel und Text der Karten, die der Import anlegt: das Ticketformat von super-board mit dem Abschnitt „Auftrag“ davor. Am Ende steht ein Marker, an dem ein
// zweiter Import die Karte wiedererkennt. Übernommen aus dem alten Harness (harness-core/importer/karte.mjs: titelBauen, markerFuer, auftragSchuetzen).

const einzeilig = (text) => String(text ?? "").replace(/!\[[^\]]*\]\([^)]*\)/gu, "").replace(/\s+/gu, " ").trim();
const FORM = /^\p{Extended_Pictographic}\S*\s+\[[^\]]+\]\s/u;

/** `<Vorsatz><Was>`, höchstens `max` Zeichen; ein Titel, der schon im Ticketformat steht, bleibt ohne Vorsatz. */
export function titelBauen(was, { vorsatz = "✨ [feature] import: ", max = 70 } = {}) {
  const text = einzeilig(was) || "Karte ohne Titel";
  const head = FORM.test(text) ? "" : vorsatz;
  if ([...head + text].length <= max) return head + text;
  return head + [...text].slice(0, Math.max(1, max - [...head].length - 1)).join("").trimEnd() + "…";
}

export const markerFuer = (kennung, herkunft) => `<!-- rootwork-importer:quelle=${einzeilig(kennung).replaceAll("-->", "")} herkunft=${einzeilig(herkunft)} -->`;

/** { kennung, herkunft } aus dem Marker im Kartentext, sonst null. Es zählt der letzte: Ein übernommener Text kann selbst einen enthalten. */
export function markerLesen(body) {
  const hit = [...String(body ?? "").matchAll(/<!--\s*rootwork-importer:quelle=(.+?)(?:\s+herkunft=(.+?))?\s*-->/gu)].at(-1);
  return hit ? { kennung: hit[1], herkunft: hit[2] ?? null } : null;
}

/** Der Abschnitt der Quelle, den eine Karte früherer Fassungen nennt; damit lassen sich gleichnamige Aufgaben auseinanderhalten. */
export const standLesen = (body) => /^- \*\*Stand in der Quelle:\*\* (.+)$/mu.exec(String(body ?? ""))?.[1].trim() ?? null;

// Der Auftrag steht wörtlich im Text; enthält er Überschriften oder Codezäune, kommt er in einen längeren Zaun.
function auftragSchuetzen(auftrag) {
  const lines = String(auftrag).split("\n");
  if (!lines.some((line) => /^## \S/u.test(line) || /^( {0,3})(`{3,}|~{3,})/u.test(line))) return auftrag;
  const longest = Math.max(0, ...lines.map((line) => /^\s*(`{3,})/u.exec(line)?.[1].length ?? 0));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${auftrag}\n${fence}`;
}

const haken = ({ text, done }) => `- [${done ? "x" : " "}] ${einzeilig(text)}`;

// Eine Angabe der Quelle im Abschnitt „Context“. Mehrere Zeilen stehen als Zitat darunter: So zählt kein Haken und keine Überschrift darin als Teil der Karte.
const angabe = ({ name, text }) => text.includes("\n") ? `- **${name}:**\n\n${text.split("\n").map((line) => `  > ${line}`.trimEnd()).join("\n")}\n` : `- **${name}:** ${text}`;

function bauen(karte, herkunft, max) {
  const kurz = (text) => (text.length > max ? `${text.slice(0, max)}\n… (gekürzt, vollständig in der Quelle)` : text);
  const kopf = [["Problem", karte.problem], ["Intent", karte.intent], ["Goal", karte.goal], ["Scope", karte.scope]].filter(([, v]) => v).map(([n, v]) => `**${n}:** ${kurz(v)}`);
  const auftrag = [...kopf, ...(karte.auftrag ? [auftragSchuetzen(kurz(karte.auftrag))] : [])];
  let plan = karte.plan.map(haken);
  while (plan.length > 1 && plan.join("\n").length > max * 2) plan = [...plan.slice(0, Math.floor(plan.length / 2) - 1), `- [ ] Weitere Punkte stehen in der Quelle (${karte.plan.length} insgesamt)`];
  return [
    "## Auftrag", auftrag.length ? auftrag.join("\n\n") : `Aus ${karte.quelle} übernommen; die Quelle nennt keinen Auftrag.`, "",
    "## Problem", karte.problem ? kurz(karte.problem) : `Aus ${karte.quelle} übernommen; die Quelle nennt kein Problem.`, "",
    "## Context", `- **Where:** Import aus \`${karte.quelle}\`${karte.ort ? `, Abschnitt „${einzeilig(karte.ort)}“` : ""}`,
    ...(karte.kontext ? [`- **Stand in der Quelle:** ${einzeilig(karte.kontext)}`] : []), ...karte.angaben.map((a) => angabe({ ...a, text: kurz(a.text) })), "",
    "## Fix", karte.goal ? kurz(karte.goal) : einzeilig(karte.titel), "",
    "## Acceptance Criteria", plan.length ? plan.join("\n") : "Noch kein Plan in der Quelle.", "",
    "## Risk", "🟡 **Medium** · aus einer vorhandenen Quelle importiert, nicht eingeschätzt", "",
    "## Blocked by", "- None.", "",
    markerFuer(karte.kennung, herkunft), "",
  ].join("\n");
}

// GitHub nimmt höchstens 65536 Zeichen je Karte. Passt nicht alles hinein, werden die langen Teile gleichmäßig gekürzt; die Quelle steht im Text.
const GRENZE = 65000;
/** Der Text einer Arbeitskarte. Was die Quelle nicht nennt, wird nicht erfunden. */
export function kartenText(karte, herkunft) {
  let text = "";
  for (const max of [Infinity, 40000, 20000, 8000, 3000, 1000, 300]) {
    text = bauen(karte, herkunft, max);
    if (text.length <= GRENZE) break;
  }
  return text;
}
/** Ob der Text einer Karte gekürzt werden muss; die Vorschau sagt es. */
export const wirdGekuerzt = (karte, herkunft) => bauen(karte, herkunft, Infinity).length > GRENZE;

/** Projektphase und Abnahme sind eigene Karten. Die Daten stehen nur im Text, wenn das Konto keine Datumsfelder hat. */
export function phasenText(phase, { herkunft, art, mitDaten }) {
  const daten = mitDaten && phase.belegt ? [`**Beginn:** ${phase.beginn}`, `**Ende:** ${phase.ende}`, ""] : [];
  const was = art === "abnahme" ? `Abnahme der Projektphase „${phase.name}“: Sind ihre Karten erledigt und abgenommen?` : `Projektphase „${phase.name}“. Ihre Karten hängen als Unterkarten daran.`;
  return [was, "", ...daten, markerFuer(`${art}:${phase.name}`, herkunft), ""].join("\n");
}
