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

/** { kennung, herkunft } aus dem Marker im Kartentext, sonst null. */
export function markerLesen(body) {
  const hit = /<!--\s*rootwork-importer:quelle=(.+?)(?:\s+herkunft=(.+?))?\s*-->/u.exec(String(body ?? ""));
  return hit ? { kennung: hit[1], herkunft: hit[2] ?? null } : null;
}

// Der Auftrag steht wörtlich im Text; enthält er Überschriften oder Codezäune, kommt er in einen längeren Zaun.
function auftragSchuetzen(auftrag) {
  const lines = String(auftrag).split("\n");
  if (!lines.some((line) => /^## \S/u.test(line) || /^( {0,3})(`{3,}|~{3,})/u.test(line))) return auftrag;
  const longest = Math.max(0, ...lines.map((line) => /^\s*(`{3,})/u.exec(line)?.[1].length ?? 0));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${auftrag}\n${fence}`;
}

const haken = ({ text, done }) => `- [${done ? "x" : " "}] ${einzeilig(text)}`;
const punkte = (karte) => [["Problem", karte.problem], ["Intent", karte.intent], ["Goal", karte.goal], ["Scope", karte.scope]].filter(([, v]) => v).map(([n, v]) => `**${n}:** ${v}`);

// GitHub nimmt höchstens 65536 Zeichen je Karte; ein sehr langer Auftrag wird gekürzt, die Quelle steht darunter.
const kurz = (text) => text.length > 50000 ? `${text.slice(0, 50000)}\n… (gekürzt, vollständig in der Quelle)` : text;

/** Der Text einer Arbeitskarte. Was die Quelle nicht nennt, wird nicht erfunden. */
export function kartenText(karte, herkunft) {
  const auftrag = [...punkte(karte), ...(karte.auftrag ? [auftragSchuetzen(kurz(karte.auftrag))] : [])];
  return [
    "## Auftrag", auftrag.length ? auftrag.join("\n\n") : `Aus ${karte.quelle} übernommen; die Quelle nennt keinen Auftrag.`, "",
    "## Problem", karte.problem || `Aus ${karte.quelle} übernommen; die Quelle nennt kein Problem.`, "",
    "## Context", `- **Where:** Import aus \`${karte.quelle}\``, ...(karte.kontext ? [`- **Stand in der Quelle:** ${einzeilig(karte.kontext)}`] : []), "",
    "## Fix", karte.goal || einzeilig(karte.titel), "",
    "## Acceptance Criteria", karte.plan.length ? karte.plan.map(haken).join("\n") : "Noch kein Plan in der Quelle.", "",
    "## Risk", "🟡 **Medium** · aus einer vorhandenen Quelle importiert, nicht eingeschätzt", "",
    "## Blocked by", "- None.", "",
    markerFuer(karte.kennung, herkunft), "",
  ].join("\n");
}

/** Projektphase und Abnahme sind eigene Karten. Die Daten stehen nur im Text, wenn das Konto keine Datumsfelder hat. */
export function phasenText(phase, { herkunft, art, mitDaten }) {
  const daten = mitDaten && phase.belegt ? [`**Beginn:** ${phase.beginn}`, `**Ende:** ${phase.ende}`, ""] : [];
  const was = art === "abnahme" ? `Abnahme der Projektphase „${phase.name}“: Sind ihre Karten erledigt und abgenommen?` : `Projektphase „${phase.name}“. Ihre Karten hängen als Unterkarten daran.`;
  return [was, "", ...daten, markerFuer(`${art}:${phase.name}`, herkunft), ""].join("\n");
}
