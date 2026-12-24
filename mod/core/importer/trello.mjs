// Ein Export aus Trello (Menü des Boards, „Als JSON exportieren“). Was eine Karte auf GitHub tragen kann, kommt mit: Beschreibung, Checklisten als Haken, der Rest als Text im Abschnitt
// „Context“. Was nicht mitkommt oder nicht sicher ist, wird für die Vorschau gemerkt. Es wird nur gelesen.
import path from "node:path";
import { columnKey } from "../cards/index.mjs";
import { value } from "../lib/settings.mjs";
import { merken } from "./hints.mjs";

// Listennamen von Trello, die eine Spalte meinen; eigene Zuordnungen stehen unter import.trelloListen.
const TRELLO = { Backlog: ["backlog", "ideen", "offen", "to do", "todo", "to-do"], Ready: ["ready", "bereit", "als nächstes", "next"], Building: ["building", "doing", "in arbeit", "in progress"], QA: ["qa", "test", "testen"], Review: ["review", "prüfung", "abnahme"], Blocked: ["blocked", "blockiert", "wartet"], Done: ["done", "fertig", "erledigt"] };

const nachPlatz = (rows) => [...(rows ?? [])].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
const tag = (zeit) => (zeit ? String(zeit).slice(0, 10) : null);
// Ein @Name aus Trello ist auf GitHub ein fremdes Konto, das eine Nachricht bekäme; das unsichtbare Zeichen verhindert es.
const ohneRuf = (text) => String(text).replace(/@(?=[\p{L}\p{N}])/gu, "@\u2060");

function spalten(ctx, hinweise) {
  const eigene = new Map();
  for (const [liste, wert] of Object.entries(value(ctx.settings, "import.trelloListen") ?? {})) {
    const spalte = columnKey(ctx, wert);
    if (spalte) eigene.set(liste.trim().toLowerCase(), spalte);
    else merken(hinweise, "Unter import.trelloListen steht eine Spalte, die es nicht gibt; die Liste wird nach ihrem Namen eingeordnet.", `${liste} = ${wert}`);
  }
  return (liste) => { const name = String(liste).trim().toLowerCase(); return eigene.get(name) ?? Object.keys(TRELLO).find((column) => TRELLO[column].includes(name)) ?? null; };
}

/** Der Wert eines eigenen Feldes als Text. */
function feldwert(item, feld) {
  if (item.idValue) return feld.options?.find((option) => option.id === item.idValue)?.value?.text ?? null;
  const wert = item.value ?? {};
  return wert.text ?? wert.number ?? tag(wert.date) ?? (wert.checked === "true" ? "ja" : null);
}

/** Legt die Karten des Exports mit `aufnehmen(felder)` an und merkt in `hinweise` und `ausgelassen`, was fehlt. */
export function trelloLesen(ctx, daten, datei, { aufnehmen, hinweise, ausgelassen }) {
  const spalteVon = spalten(ctx, hinweise);
  const lists = new Map((daten.lists ?? []).map((list) => [list.id, list]));
  const personen = new Map((daten.members ?? []).map((person) => [person.id, person.fullName || person.username]));
  const felder = new Map((daten.customFields ?? []).map((feld) => [feld.id, feld]));
  const checklists = nachPlatz(daten.checklists);
  const kommentare = (daten.actions ?? []).filter((action) => action.type === "commentCard" && action.data?.text).reverse();

  for (const card of nachPlatz(daten.cards)) {
    const list = lists.get(card.idList);
    const spalte = spalteVon(list?.name ?? "");
    const erledigt = spalte === "Done" || card.dueComplete === true;
    if (card.isTemplate) { ausgelassen.push({ titel: card.name, grund: "Kartenvorlagen aus Trello kommen nicht mit." }); continue; }
    if ((card.closed || list?.closed) && !erledigt) { ausgelassen.push({ titel: card.name, grund: "In Trello archivierte Karten kommen nur mit, wenn sie dort als erledigt gelten." }); continue; }
    if (erledigt && spalte !== "Done") merken(hinweise, "In Trello als erledigt markiert, liegt aber nicht in einer Liste für Fertiges; die Karte kommt abgeschlossen.", card.name);
    if (!spalte && !erledigt) merken(hinweise, "Der Name der Trello-Liste sagt nicht, welche Spalte gemeint ist; die Karten kommen nach Backlog (eigene Zuordnung: import.trelloListen).", list?.name ?? "ohne Liste");

    const eigene = checklists.filter((c) => c.idCard === card.id);
    const plan = eigene.flatMap((c) => nachPlatz(c.checkItems).map((item) => ({ text: ohneRuf(`${eigene.length > 1 ? `${c.name}: ` : ""}${item.name}${item.due ? ` · bis ${tag(item.due)}` : ""}`), done: item.state === "complete" })));
    const wer = [...(card.idMembers ?? []), ...eigene.flatMap((c) => (c.checkItems ?? []).map((item) => item.idMember).filter(Boolean))];
    const namen = [...new Set(wer.map((id) => personen.get(id) ?? "unbekannt"))];
    const anhaenge = card.attachments ?? [];
    const worte = kommentare.filter((action) => action.data.card?.id === card.id);
    const fehlend = Math.max(0, (card.badges?.comments ?? 0) - worte.length);
    const weitere = (card.customFieldItems ?? []).map((item) => [felder.get(item.idCustomField)?.name, feldwert(item, felder.get(item.idCustomField) ?? {})]).filter(([name, wert]) => name && wert !== null);

    merken(hinweise, "Wer in Trello zuständig ist, steht nur als Name im Kartentext; zugewiesen wird auf GitHub niemand.", namen[0], namen.length);
    merken(hinweise, "Dateien bleiben bei Trello; im Kartentext steht der Link.", anhaenge[0]?.name ?? anhaenge[0]?.url, anhaenge.length);
    merken(hinweise, "Kommentare fehlen schon im Export von Trello und kommen darum nicht mit.", card.name, fehlend);
    if (card.cover?.idAttachment || card.stickers?.length || card.idMembersVoted?.length || card.locationName || card.address) merken(hinweise, "Titelbild, Aufkleber, Stimmen und Ort einer Trello-Karte kommen nicht mit.", card.name);

    aufnehmen({
      kennung: `trello:${card.id}`, titel: card.name, spalte: erledigt ? "Done" : spalte ?? "Backlog", erledigt, auftrag: card.desc?.trim() ? ohneRuf(card.desc.trim()) : null, plan,
      kontext: spalte ? null : `Trello-Liste „${list?.name ?? "?"}“`, quelle: `Trello-Export ${path.basename(datei)}`,
      angaben: [
        ["Fällig", card.due && `${tag(card.due)}${card.dueComplete ? " (erledigt)" : ""}`], ["Beginn", tag(card.start)],
        ["Etiketten in Trello", (card.labels ?? []).map((label) => label.name || label.color).filter(Boolean).join(", ")], ["Zuständig in Trello", ohneRuf(namen.join(", "))],
        ...weitere.map(([name, wert]) => [name, String(wert)]),
        ["Dateien in Trello", anhaenge.map((a) => (a.url ? `[${String(a.name || a.url).replace(/[[\]]/gu, " ").trim()}](${a.url})` : a.name)).join(", ")],
        ["Kommentare aus Trello", worte.map((action) => `${tag(action.date)}, ${action.memberCreator?.fullName ?? action.memberCreator?.username ?? "unbekannt"}: ${ohneRuf(action.data.text)}`).join("\n\n")],
      ].filter(([, text]) => text).map(([name, text]) => ({ name, text })),
    });
  }
  if ((daten.actions ?? []).some((action) => action.type !== "commentCard")) merken(hinweise, "Der Verlauf aus Trello (wer wann was geändert hat) kommt nicht mit.");
  if (daten.desc?.trim()) merken(hinweise, "Die Beschreibung des Trello-Boards kommt nicht mit.", daten.desc);
}
