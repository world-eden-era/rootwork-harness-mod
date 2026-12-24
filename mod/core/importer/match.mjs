// Welcher Eintrag der Quelle welche Karte auf GitHub ist, und was an einer vorhandenen Karte noch fehlt. Jede Karte gehört höchstens einem Eintrag: Zwei gleichnamige Aufgaben
// teilen sich nie eine. Darum läuft die Suche in Durchgängen, die sicheren zuerst: Kennung, Kennung einer früheren Fassung, ausdrückliche Nummer, Titel.
import crypto from "node:crypto";
import { titelNormal } from "./sources.mjs";
import { standLesen, titelBauen } from "./text.mjs";

/** Woher eine Kennung stammt; am Titel wird eine Karte des Imports nur in derselben Quelle wiedererkannt. Karten aus Trello haben feste Kennungen, die genügen. */
const gruppe = (kennung) => /^aufgabe:[^:]+(?=:)/u.exec(kennung)?.[0] ?? (/^(?:issue|roadmap):/u.test(kennung) ? "roadmap" : kennung.startsWith("trello:") ? kennung : "paket");
const ortPasst = (karte, issue) => { const stand = standLesen(issue.text); return stand !== null && stand === karte.ort?.split(" › ").at(-1); };

/** Setzt an jeder Karte `vorhanden` (die Karte auf GitHub oder null) und `woran` („kennung“, „nummer“ oder „titel“). */
export function zuordnen(karten, issues, { id, stand, format }) {
  const arbeit = issues.filter((issue) => !issue.art);
  const frei = new Set(arbeit);
  const nach = new Map(arbeit.map((issue) => [issue.nummer, issue]));
  const eigen = arbeit.filter((issue) => issue.marker && (issue.marker.herkunft ?? id).toLowerCase() === id.toLowerCase());
  const mitMarker = new Map();
  for (const issue of eigen) mitMarker.set(issue.marker.kennung, [...(mitMarker.get(issue.marker.kennung) ?? []), issue]);
  for (const karte of karten) Object.assign(karte, { vorhanden: null, woran: null });

  const durchgang = (woran, finden) => {
    for (const karte of karten) {
      if (karte.vorhanden) continue;
      const issue = finden(karte);
      if (!issue) continue;
      frei.delete(issue);
      Object.assign(karte, { vorhanden: issue, woran });
    }
  };
  const mit = (kennung, passt = () => true) => [nach.get(stand.angelegt[kennung]), ...(mitMarker.get(kennung) ?? [])].find((issue) => issue && frei.has(issue) && passt(issue));

  durchgang("kennung", (karte) => mit(karte.kennung));
  durchgang("kennung", (karte) => karte.frueher.map((alt) => mit(alt, (issue) => ortPasst(karte, issue))).find(Boolean));
  durchgang("kennung", (karte) => karte.frueher.map((alt) => mit(alt)).find(Boolean));
  durchgang("titel", (karte) => { const issue = nach.get(stand.erkannt[karte.kennung]); return issue && frei.has(issue) ? issue : null; });
  // Nennt die Quelle eine Nummer, gilt sie, auch wenn zwei Einträge dieselbe nennen.
  durchgang("nummer", (karte) => arbeit.find((issue) => issue.nummer === karte.issue || issue.url === karte.url));
  durchgang("titel", (karte) => {
    const titel = new Set([titelNormal(karte.titel), titelNormal(titelBauen(karte.titel, format))]);
    const passend = [...frei].filter((issue) => titel.has(titelNormal(issue.titel)) && (!issue.marker || (gruppe(issue.marker.kennung) === gruppe(karte.kennung) && (issue.offen || karte.erledigt))));
    return passend.find((issue) => issue.marker) ?? passend.find((issue) => issue.offen) ?? passend[0];
  });
}

export const textSumme = (text) => crypto.createHash("sha256").update(String(text).replace(/\r\n?/gu, "\n").trim()).digest("hex").slice(0, 16);

/**
 * Die Schritte, die einer vorhandenen Karte noch fehlen. `soll`: { text, spalte, etikett, datum, eltern, meilenstein, zu }. `offen`: was ein abgebrochener Lauf als offen notiert hat; [] heißt fertig,
 * undefined heißt unbekannt (andere Fassung, anderer Rechner), dann zählt, was auf GitHub zu sehen ist. Was seither jemand geändert hat, bleibt: Der Import überschreibt keine Arbeit.
 */
export function fehlendes(soll, issue, { eigen, offen, summe, boardId, spaltenname }) {
  const platz = boardId ? issue.plaetze[boardId] : undefined;
  const steht = (spalte) => platz?.toLowerCase() === spaltenname(spalte).toLowerCase();
  const notiert = (schritt) => Boolean(offen?.includes(schritt));
  const unberuehrt = !issue.bearbeitet || summe === textSumme(issue.text);
  const amAnfang = !platz || steht("Backlog");
  const schritte = [];
  if (eigen && unberuehrt && (issue.offen || soll.zu) && textSumme(issue.text) !== textSumme(soll.text)) schritte.push("text");
  const schliessen = soll.zu && issue.offen && !issue.wiederGeoeffnet && (!eigen ? soll.immerZu : notiert("zustand") || steht("Done") || (unberuehrt && amAnfang));
  // Eine Karte, die auf GitHub anders steht als in der Quelle (dort erledigt oder wieder geöffnet), bekommt keine Spalte der Quelle.
  const einig = soll.zu ? !issue.offen || schliessen : issue.offen;
  if (eigen && boardId && einig && !steht(soll.spalte) && amAnfang && (notiert("spalte") || (!platz && offen === undefined) || schliessen)) schritte.push("spalte");
  if (eigen && soll.etikett && !issue.labels.some((name) => name.toLowerCase() === soll.etikett)) schritte.push("etikett");
  if (eigen && soll.datum && !soll.datum.namen.some((name) => issue.daten[name]) && (offen === undefined || notiert("datum"))) schritte.push("datum");
  if (soll.eltern && !issue.eltern) schritte.push("eltern");
  if (soll.meilenstein && !issue.meilenstein) schritte.push("meilenstein");
  if (schliessen) schritte.push("zustand");
  return schritte;
}
