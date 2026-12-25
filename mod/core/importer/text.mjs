// Titel und Text der Karten, die der Import anlegt: das Ticketformat von super-board mit dem Abschnitt „Auftrag“ davor. Am Ende steht ein Marker, an dem ein
// zweiter Import die Karte wiedererkennt. Übernommen aus dem alten Harness (harness-core/importer/karte.mjs: titelBauen, markerFuer, auftragSchuetzen).

import { value } from "../lib/settings.mjs";
import { zeilenMitZaun } from "../roadmap/markdown.mjs";

const einzeilig = (text) => String(text ?? "").replace(/!\[[^\]]*\]\([^)]*\)/gu, "").replace(/\s+/gu, " ").trim();

// Was GitHub liest: @Name als Konto, das eine Nachricht bekommt; #12 und GH-12 als Karte dieses Repos. Zuerst kommt, was dort nichts auslöst und Zeichen für Zeichen stimmen muss: Code,
// Adressen und Kommentare. Eine E-Mail-Adresse, „owner/name#12“ und ein Farbwert sind weder ein Name noch eine Nummer dieses Repos; „_@name_“ ist ein Name in Schrägschrift.
const RUF = /(`+)(?!`).*?(?<!`)\1(?!`)|(?:https?:\/\/|www\.)[^\s<>()]+|<!--.*?-->|((?<![a-z0-9]|[a-z0-9]_)(?:@(?=[a-z0-9])|GH-(?=\d{1,5}\b))|(?<!&|[\w.-]\/[\w.-]+)#(?=\d{1,5}\b))/giu;
/** Der Text einer Quelle, der auf GitHub niemanden ruft und auf keine fremde Karte zeigt. Ein unsichtbares Zeichen hinter @ und # trennt Name und Nummer ab; lesen lässt sich alles wie vorher. */
export const ohneRuf = (text) => zeilenMitZaun(text).map(({ line, inFence }) => (inFence ? line : line.replace(RUF, (hit, _, ruf) => (ruf ? `${hit}\u2060` : hit)))).join("\n");
const FORM = /^\p{Extended_Pictographic}\S*\s+\[[^\]]+\]\s/u;

const titelTeile = (was, { vorsatz = "✨ [feature] import: ", max = 70 } = {}) => {
  const text = einzeilig(was) || "Karte ohne Titel";
  const head = FORM.test(text) ? "" : vorsatz;
  return { text, head, max, passt: [...head + text].length <= max };
};
/** Wie ein Titel hier auf eine Karte kommt: mit welchem Vorsatz und wie lang höchstens. */
export const titelForm = (settings) => ({ vorsatz: value(settings, "import.titelVorsatz") ?? "✨ [feature] import: ", max: value(settings, "board.titelMax") ?? 70 });
/** `<Vorsatz><Was>`, höchstens `max` Zeichen; ein Titel, der schon im Ticketformat steht, bleibt ohne Vorsatz. */
export function titelBauen(was, format) {
  const { text, head, max, passt } = titelTeile(was, format);
  return passt ? head + text : head + [...text].slice(0, Math.max(1, max - [...head].length - 1)).join("").trimEnd() + "…";
}
/** Ob der Titel nicht ganz auf die Karte passt; dann steht er voll in ihrem Text, und die Vorschau sagt es. */
export const titelZuLang = (was, format) => !titelTeile(was, format).passt;

/** Titel zum Vergleichen: ohne Zeichen und Vorsatz des Ticketformats, klein, nur Buchstaben und Ziffern. */
export const titelNormal = (titel) => String(titel ?? "").replace(/^[^\p{L}\p{N}[]*\[[^\]]*\]\s*(?:[^:]{1,30}:\s)?/u, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Wie der Titel `was` auf GitHub heißen kann, wenn es die Karte dort schon gibt: so wie er ist oder so, wie der Import ihn baut (mit Vorsatz, vielleicht gekürzt). */
export const titelDort = (was, format) => new Set([titelNormal(was), titelNormal(titelBauen(was, format))].filter(Boolean));

export const markerFuer = (kennung, herkunft) => `<!-- rootwork-importer:quelle=${einzeilig(kennung).replaceAll("-->", "")} herkunft=${einzeilig(herkunft)} -->`;

/** { kennung, herkunft } aus dem Marker im Kartentext, sonst null. Es zählt der letzte: Ein übernommener Text kann selbst einen enthalten. */
export function markerLesen(body) {
  const hit = [...String(body ?? "").matchAll(/<!--\s*rootwork-importer:quelle=(.+?)(?:\s+herkunft=(.+?))?\s*-->/gu)].at(-1);
  return hit ? { kennung: hit[1], herkunft: hit[2] ?? null } : null;
}

/** Der Abschnitt der Quelle, den eine Karte früherer Fassungen nennt; damit lassen sich gleichnamige Aufgaben auseinanderhalten. */
export const standLesen = (body) => /^- \*\*Stand in der Quelle:\*\* (.+)$/mu.exec(String(body ?? ""))?.[1].trim() ?? null;

// Der Auftrag steht wörtlich im Text; enthält er Überschriften oder Codezäune, kommt er in einen längeren Zaun. Dort liest GitHub weder Namen noch Nummern.
function auftragSchuetzen(auftrag) {
  const lines = String(auftrag).split("\n");
  if (!lines.some((line) => /^## \S/u.test(line) || /^( {0,3})(`{3,}|~{3,})/u.test(line))) return ohneRuf(auftrag);
  const longest = Math.max(0, ...lines.map((line) => /^\s*(`{3,})/u.exec(line)?.[1].length ?? 0));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${auftrag}\n${fence}`;
}

const haken = ({ text, done }) => `- [${done ? "x" : " "}] ${ohneRuf(einzeilig(text))}`;

// Eine Angabe der Quelle im Abschnitt „Context“. Mehrere Zeilen stehen als Zitat darunter: So zählt kein Haken und keine Überschrift darin als Teil der Karte.
const angabe = (name, text) => text.includes("\n") ? `- **${name}:**\n\n${text.split("\n").map((line) => `  > ${line}`.trimEnd()).join("\n")}\n` : `- **${name}:** ${text}`;

function bauen(karte, { herkunft, format }, max) {
  const kuerzen = (text) => (text.length > max ? `${text.slice(0, max)}\n… (gekürzt, vollständig in der Quelle)` : text);
  const kurz = (text) => ohneRuf(kuerzen(text));
  const quelle = ohneRuf(karte.quelle);
  const titel = ohneRuf(einzeilig(karte.titel));
  const kopf = [["Problem", karte.problem], ["Intent", karte.intent], ["Goal", karte.goal], ["Scope", karte.scope]].filter(([, v]) => v).map(([n, v]) => `**${n}:** ${kurz(v)}`);
  const auftrag = [...kopf, ...(karte.auftrag ? [auftragSchuetzen(kuerzen(karte.auftrag))] : [])];
  let plan = karte.plan.map(haken);
  while (plan.length > 1 && plan.join("\n").length > max * 2) plan = [...plan.slice(0, Math.floor(plan.length / 2) - 1), `- [ ] Weitere Punkte stehen in der Quelle (${karte.plan.length} insgesamt)`];
  return [
    "## Auftrag", ...(titelZuLang(karte.titel, format) ? [`**Voller Titel:** ${titel}`, ""] : []), auftrag.length ? auftrag.join("\n\n") : `Aus ${quelle} übernommen; die Quelle nennt keinen Auftrag.`, "",
    "## Problem", karte.problem ? kurz(karte.problem) : `Aus ${quelle} übernommen; die Quelle nennt kein Problem.`, "",
    "## Context", `- **Where:** Import aus \`${karte.quelle}\`${karte.ort ? `, Abschnitt „${ohneRuf(einzeilig(karte.ort))}“` : ""}`,
    ...(karte.kontext ? [`- **Stand in der Quelle:** ${ohneRuf(einzeilig(karte.kontext))}`] : []), ...karte.angaben.map((a) => angabe(ohneRuf(a.name), kurz(a.text))), "",
    "## Fix", karte.goal ? kurz(karte.goal) : titel, "",
    "## Acceptance Criteria", plan.length ? plan.join("\n") : "Noch kein Plan in der Quelle.", "",
    "## Risk", "🟡 **Medium** · aus einer vorhandenen Quelle importiert, nicht eingeschätzt", "",
    "## Blocked by", "- None.", "",
    markerFuer(karte.kennung, herkunft), "",
  ].join("\n");
}

// GitHub nimmt höchstens 65536 Zeichen je Karte. Passt nicht alles hinein, werden die langen Teile gleichmäßig gekürzt; die Quelle steht im Text.
const GRENZE = 65000;
/** Der Text einer Arbeitskarte. Was die Quelle nicht nennt, wird nicht erfunden. `umfeld`: { herkunft, format } (das Projekt und die Form der Titel). */
export function kartenText(karte, umfeld) {
  let text = "";
  for (const max of [Infinity, 40000, 20000, 8000, 3000, 1000, 300]) {
    text = bauen(karte, umfeld, max);
    if (text.length <= GRENZE) break;
  }
  return text;
}
/** Ob der Text einer Karte gekürzt werden muss; die Vorschau sagt es. */
export const wirdGekuerzt = (karte, umfeld) => bauen(karte, umfeld, Infinity).length > GRENZE;

/** Projektphase und Abnahme sind eigene Karten. Die Daten stehen nur im Text, wenn das Konto keine Datumsfelder hat. */
export function phasenText(phase, { herkunft, art, mitDaten }) {
  const daten = mitDaten && phase.belegt ? [`**Beginn:** ${phase.beginn}`, `**Ende:** ${phase.ende}`, ""] : [];
  const name = ohneRuf(phase.name);
  const was = art === "abnahme" ? `Abnahme der Projektphase „${name}“: Sind ihre Karten erledigt und abgenommen?` : `Projektphase „${name}“. Ihre Karten hängen als Unterkarten daran.`;
  return [was, "", ...daten, markerFuer(`${art}:${phase.name}`, herkunft), ""].join("\n");
}
