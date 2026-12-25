// Baut die Roadmap-Seite des Harness und die Ansicht davon, die das Fenster im Browser der App öffnet. Die Karten kommen aus GitHub. Hat ein Projekt noch
// eine Projektdatei und ist nicht importiert, kommt aus ihr dazu, was GitHub nicht kennt (model.mjs, mitProjektdatei; abschaltbar mit roadmap.uebergang). Nur wenn auf GitHub noch keine Karte
// von ihm steht, zeigt die Seite allein die Projektdatei, mit dem Hinweis „noch nicht importiert“. Die Vorlage der Seite liegt neben diesem Modul (template.html, mit
// ausgedachten Beispielwerten). Veröffentlicht wird die Seite von einer Sitzung.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isDirectory, isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { pool } from "../lib/pool.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir, runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { githubRepo, readIssues } from "./github.mjs";
import { mitProjektdatei, projektAusGithub, PUNKTE } from "./model.mjs";
import { ansichtEinsetzen, ansichtenLesen, blockEinsetzen, blockLesen, projektdateiFinden, projektFehler, seitenId } from "./page.mjs";

export const HINWEIS_NICHT_IMPORTIERT = " (noch nicht importiert)";
export const seitenDatei = (harness) => path.join(runtimeDir(harness), "roadmap", "roadmap.html");
const standDatei = (harness) => path.join(runtimeDir(harness), "roadmap", "stand.json");
const ansichtDatei = (harness) => path.join(runtimeDir(harness), "roadmap", "ansicht.html");
const zwischenDatei = (harness, id) => path.join(runtimeDir(harness), "roadmap", "projekte", `${seitenId(id)}.json`);
const alsZeit = (zeit) => `${zeit.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${zeit.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;

/** Die Vorlage: die eingestellte, sonst die mitgelieferte. So entsteht die Seite auch auf einem Rechner ohne eigenes Vorlagen-Repo. */
export function vorlageFinden(ctx) {
  const own = value(ctx.settings, "roadmap.vorlage");
  const file = own ? path.resolve(ctx.harness, own) : path.join(import.meta.dirname, "template.html");
  if (!isFile(file)) throw new HarnessError(`Die Vorlage der Roadmap-Seite fehlt (${file}). Trage unter roadmap.vorlage einen vorhandenen Pfad ein oder lass die Einstellung leer.`, "VORLAGE_FEHLT");
  return file;
}

/** Alle Projekte der Seite: die eingetragenen und die Ordner unter user-projects mit Projektdatei. */
export function projektListe(ctx) {
  const base = projectsDir(ctx.harness);
  const withFile = (isDirectory(base) ? fs.readdirSync(base, { withFileTypes: true }) : [])
    .filter((entry) => entry.isDirectory() && projektdateiFinden(path.join(base, entry.name))).map((entry) => entry.name);
  return [...new Set([...Object.keys(ctx.settings.projekte), ...withFile])].map((id) => {
    const ordner = projectDir(ctx.harness, ctx.settings, id);
    return { id, ordner, datei: isDirectory(ordner) ? projektdateiFinden(ordner) : null, importiert: ctx.settings.projekte[id]?.importiert ?? null };
  });
}

const leer = (id, titel, text) => ({ ID: id, TITEL: titel, BESCHREIBUNG: PUNKTE.map((punkt) => ({ titel: punkt, text })), PROJEKTPHASEN: [], MEILENSTEINE: [], KARTEN: [], FRAGEN: [], BELEGE: [] });

/** Ein Projekt aus seiner Projektdatei: { projekt, skripte, stand, meldungen }. */
function ausDatei(ctx, eintrag) {
  const { id, datei } = eintrag;
  let projekt;
  try { projekt = JSON.parse(readText(datei)); } catch (error) { return { stand: "fehlerhaft", grund: `kein gültiges JSON (${error.message.split("\n")[0]})` }; }
  const fehler = projektFehler(projekt);
  if (fehler.length) return { stand: "fehlerhaft", grund: fehler.join("; ") };
  if (!value(ctx.settings, "roadmap.uebergang")) return { projekt: leer(projekt.ID, projekt.TITEL, "Noch nicht importiert."), skripte: [], stand: "gelesen", meldungen: [] };
  const eigene = ansichtenLesen(projekt, datei);
  if (eigene.ansichten.length) projekt.ANSICHTEN = eigene.ansichten; else delete projekt.ANSICHTEN;
  return { projekt, skripte: eigene.skripte, stand: projekt.KARTEN.length ? "gelesen" : "leer", meldungen: eigene.bericht };
}

/** Ein Projekt aus GitHub; „nicht erreichbar“ ist nie „leer“. */
async function ausGithub(ctx, eintrag) {
  const id = seitenId(eintrag.id);
  const repo = isDirectory(eintrag.ordner) ? await githubRepo(eintrag.ordner) : null;
  if (!repo) return { stand: "leer", grund: "kein Repo auf GitHub" };
  try {
    const daten = await readIssues(ctx, repo);
    const projekt = projektAusGithub({ id, titel: daten.boards[0]?.title ?? eintrag.id, daten, settings: ctx.settings });
    return { projekt, repo, skripte: [], stand: projekt.KARTEN.length ? "gelesen" : "leer", meldungen: [] };
  } catch (error) {
    if (!(error instanceof HarnessError)) throw error;
    return { projekt: leer(id, `${eintrag.id} (GitHub nicht erreichbar)`, "GitHub war beim Bauen der Seite nicht erreichbar."), skripte: [], stand: "nicht erreichbar", grund: error.message };
  }
}

function harnessKopf(ctx) {
  let art = value(ctx.settings, "roadmap.art");
  if (!art) { try { art = readJson(path.join(ctx.harness, ".rootwork-harness.local.json"))?.firm ? "firma" : "privat"; } catch { art = "privat"; } }
  return { name: path.basename(ctx.harness), version: ctx.version, art };
}

/** Liest ein Projekt aus GitHub. Was von dort kam, bleibt liegen: `zeigen` nimmt es für die Projekte, nach denen gerade niemand fragt, und wenn GitHub nicht erreichbar ist. */
async function lesen(ctx, eintrag, jetzt) {
  const ergebnis = { quelle: "GitHub", gelesen: jetzt.toISOString(), ...(await ausGithub(ctx, eintrag)) };
  if (ergebnis.projekt && ergebnis.stand !== "nicht erreichbar") writeJson(zwischenDatei(ctx.harness, eintrag.id), { ...ergebnis, fassung: ctx.version });
  return ergebnis;
}

/** Was von einem Projekt zuletzt gelesen wurde, oder null. Eine kaputte Datei und eine aus einer anderen Fassung des Harness zählen nicht. */
function gemerkt(ctx, eintrag) {
  try {
    const alt = readJson(zwischenDatei(ctx.harness, eintrag.id));
    return alt?.fassung === ctx.version ? alt : null;
  } catch { return null; }
}

/** Zu dem, was GitHub weiß, seine Projektdatei, solange das Projekt nicht importiert ist: Sie ergänzt die Karten von dort. Allein steht sie nur da, wenn GitHub keine hat oder nicht erreichbar ist. */
function mitDatei(ctx, eintrag, ergebnis) {
  if (!eintrag.datei || eintrag.importiert) return ergebnis;
  const datei = { quelle: "Projektdatei", gelesen: ergebnis.gelesen, ...ausDatei(ctx, eintrag) };
  const zaehlt = value(ctx.settings, "roadmap.uebergang");
  if (ergebnis.stand === "gelesen") {
    if (!datei.projekt) return { ...ergebnis, meldungen: [`Die Projektdatei fehlt auf der Seite: ${datei.grund}`] };
    if (!zaehlt) return ergebnis;
    return { ...ergebnis, projekt: mitProjektdatei(ergebnis.projekt, datei.projekt, ergebnis.repo, ctx.settings), skripte: datei.skripte, meldungen: datei.meldungen };
  }
  if (ergebnis.stand === "nicht erreichbar") return datei.projekt && zaehlt ? { ...datei, stand: ergebnis.stand, grund: ergebnis.grund, veraltet: ergebnis.grund } : ergebnis;
  return datei.projekt ? { ...datei, projekt: { ...datei.projekt, TITEL: `${datei.projekt.TITEL}${HINWEIS_NICHT_IMPORTIERT}` } } : datei;
}

/** So viele Projekte werden zugleich gelesen. */
const ZUGLEICH = 8;

/** Dasselbe aus der zuletzt gebauten Seite: für einen Rechner, der noch keinen Zwischenspeicher hat. */
function ausSeite(ctx, eintrag) {
  if (eintrag.datei && !eintrag.importiert) return null; // dafür gibt es die Projektdatei
  const { datei, gebaut } = stand(ctx);
  if (!datei || !gebaut) return null;
  const projekt = blockLesen(readText(datei))?.PROJEKTE?.find((p) => p.ID === seitenId(eintrag.id) && p.KARTEN.length);
  return projekt ? { quelle: "GitHub", gelesen: gebaut, projekt, skripte: [], stand: "gelesen", meldungen: [] } : null;
}

/** Die Seite aus den gelesenen Projekten: [[eintrag, ergebnis], …]. Wer zuerst steht, behält bei gleicher Kennung den Platz. */
function seiteAus(ctx, gelesen, jetzt) {
  const projekte = [];
  const skripte = [];
  const bericht = [];
  const fragen = new Set();
  const ids = new Set();
  for (const [eintrag, ergebnis] of gelesen) {
    const zeile = { projekt: eintrag.id, stand: ergebnis.stand, quelle: ergebnis.quelle, ...(ergebnis.grund ? { grund: ergebnis.grund } : {}), ...(ergebnis.meldungen?.length ? { meldungen: ergebnis.meldungen } : {}) };
    const projekt = ergebnis.projekt;
    if (projekt) {
      const doppelt = ids.has(projekt.ID) ? `die ID „${projekt.ID}“ steht schon da` : (projekt.FRAGEN ?? []).some((f) => fragen.has(f.id)) ? "eine Fragen-Kennung ist schon vergeben" : null;
      if (doppelt) bericht.push({ ...zeile, stand: "fehlerhaft", grund: doppelt });
      else {
        ids.add(projekt.ID);
        for (const frage of projekt.FRAGEN ?? []) fragen.add(frage.id);
        projekte.push({ ...projekt, GELESEN: alsZeit(new Date(ergebnis.gelesen)) });
        skripte.push(...ergebnis.skripte);
        bericht.push({ ...zeile, karten: projekt.KARTEN.length });
      }
    } else bericht.push(zeile);
  }
  if (!projekte.some((p) => p.KARTEN.length || p.PROJEKTPHASEN.length)) {
    throw new HarnessError("Es gibt gerade nichts, was die Seite zeigen könnte; die alte Seite bleibt, wie sie ist.", "NICHTS_ZU_BAUEN", { bericht });
  }
  // Zwei Boards dürfen gleich heißen; gewählt wird auf der Seite nach dem Namen (page.mjs, PROJEKT_WAHL).
  const titles = projekte.map((p) => p.TITEL);
  for (const p of projekte) if (titles.filter((title) => title === p.TITEL).length > 1) p.TITEL = `${p.TITEL} (${p.ID})`;
  // Die Seite nennt nur Zuständige mit Namen, die in PERSONEN stehen, sonst „Frühere Person“. Von GitHub kommt der Anmeldename.
  const besitzer = projekte.flatMap((p) => [...p.KARTEN, ...p.PROJEKTPHASEN.map((phase) => phase.abnahme ?? {})]).flatMap((entry) => entry.besitzer ?? []);
  const bekannt = new Set(projekte.flatMap((p) => p.PERSONEN ?? []).map((person) => person.id));
  const personen = [...new Set(besitzer)].filter((id) => !bekannt.has(id)).sort((x, y) => x.localeCompare(y, "de")).map((id) => ({ id, name: id, admin: false }));
  // Die Seite öffnet das erste Projekt: volle zuerst, leere zuletzt.
  projekte.sort((x, y) => y.KARTEN.length - x.KARTEN.length || String(x.TITEL).localeCompare(String(y.TITEL), "de"));
  return { text: blockEinsetzen(readText(vorlageFinden(ctx)), { HARNESS: harnessKopf(ctx), GELESEN: alsZeit(jetzt), PERSONEN: personen, PROJEKTE: projekte }, skripte), projekte, bericht };
}

export async function bauen(ctx, { jetzt = new Date() } = {}) {
  vorlageFinden(ctx);
  const gelesen = await pool(projektListe(ctx), ZUGLEICH, async (eintrag) => [eintrag, mitDatei(ctx, eintrag, await lesen(ctx, eintrag, jetzt))]);
  const { text, projekte, bericht } = seiteAus(ctx, gelesen, jetzt);
  const datei = seitenDatei(ctx.harness);
  writeText(datei, text);
  writeJson(standDatei(ctx.harness), { gebaut: jetzt.toISOString(), projekte: projekte.length, karten: projekte.reduce((sum, p) => sum + p.KARTEN.length, 0) });
  return { datei, adresse: value(ctx.settings, "roadmap.adresse") || null, bericht, projekte: projekte.length, karten: projekte.reduce((sum, p) => sum + p.KARTEN.length, 0) };
}

/** Das Projekt, bei dem die Ansicht aufgehen soll. Genannt muss es sein und auf der Seite stehen; ungenannt zählt das des Ordners oder der Sitzung, wenn es dort steht. */
function wunschProjekt(liste, { genannt, hier, karte }) {
  const name = genannt ?? hier;
  const eintrag = name ? liste.find((e) => e.id.toLowerCase() === name.toLowerCase()) : null;
  if (eintrag || (!genannt && !karte)) return eintrag ?? null;
  if (!name) throw new HarnessError(`Zu welchem Projekt gehört Karte ${karte}? Ergänze „--projekt <Name>“.`, "PROJEKT_FEHLT");
  throw new HarnessError(`Das Projekt „${name}“ steht nicht auf der Roadmap. Dort stehen: ${liste.map((e) => e.id).join(", ") || "noch keine"}. Trag es im Fenster ein (Einstellungen, „Projekt eintragen“).`, "PROJEKT_UNBEKANNT");
}

/** Ob die Karte auf der Seite zu öffnen ist: { nummer, satz }. Eine, die es nicht gibt, wirft; eine, die es gibt und die nur nicht auf dem Board der Seite liegt, sagt warum. */
function wunschKarte(name, ergebnis, nummer) {
  const { projekt, quelle, veraltet } = ergebnis;
  if (projekt.KARTEN.some((k) => k.issue === nummer)) return { nummer, satz: "" };
  if (quelle === "Projektdatei") {
    return { nummer: null, satz: `Karte ${nummer} steht nicht in der Projektdatei von „${name}“${veraltet ? "." : ", und auf GitHub hat das Projekt noch keine Karte. Importiere es im Reiter „Harness“."}` };
  }
  if (projekt.PROJEKTPHASEN.some((p) => p.id === `p${nummer}` || p.abnahme?.issue === nummer)) return { nummer: null, satz: `Karte ${nummer} ist eine Projektphase oder ihre Abnahme; du findest sie in der Roadmap des Projekts.` };
  const grund = veraltet ? `${veraltet} Im letzten Stand fehlt sie noch.` : "Es gibt sie nicht, oder sie wurde verworfen.";
  throw new HarnessError(`Karte ${nummer} steht nicht auf der Roadmap von „${name}“. ${grund}`, "KARTE_UNBEKANNT");
}

/**
 * Die Roadmap als Datei für das Browser-Fenster der App, gleich beim gewünschten Projekt und bei der Karte: ohne Veröffentlichen und ohne Anmeldung. Frisch gelesen wird nur das gewünschte
 * Projekt; die übrigen kommen aus dem, was zuletzt gelesen wurde. Ist GitHub nicht erreichbar, zeigt sie den letzten Stand und sagt, von wann er ist.
 */
export async function zeigen(ctx, { projekt = null, karte = null, jetzt = new Date() } = {}) {
  vorlageFinden(ctx);
  const nummer = karte === null ? null : Number(karte);
  if (nummer !== null && !(Number.isSafeInteger(nummer) && nummer > 0)) throw new HarnessError(`„${karte}“ ist keine Kartennummer. Nenne nur die Zahl, zum Beispiel --karte 12.`, "KARTE_FALSCH");
  const liste = projektListe(ctx);
  const wunsch = wunschProjekt(liste, { genannt: projekt, hier: ctx.project, karte });
  const gelesen = await pool(wunsch ? [wunsch, ...liste.filter((e) => e !== wunsch)] : liste, ZUGLEICH, async (eintrag) => {
    let ergebnis = (eintrag !== wunsch && gemerkt(ctx, eintrag)) || (await lesen(ctx, eintrag, jetzt));
    if (ergebnis.stand === "nicht erreichbar") {
      const alt = gemerkt(ctx, eintrag) ?? ausSeite(ctx, eintrag);
      if (alt) ergebnis = { ...alt, veraltet: ergebnis.grund };
    }
    return [eintrag, mitDatei(ctx, eintrag, ergebnis)];
  });
  const [, eigenes] = wunsch ? gelesen[0] : [];
  if (eigenes?.stand === "nicht erreichbar" && !eigenes.veraltet) throw new HarnessError(`${eigenes.grund} Von „${wunsch.id}“ gibt es noch keine ältere Ansicht. Versuch es gleich noch einmal.`, "NICHT_ERREICHBAR");
  if (eigenes && !eigenes.projekt) throw new HarnessError(`Von „${wunsch.id}“ gibt es nichts zu zeigen: ${eigenes.grund}.`, "NICHTS_ZU_ZEIGEN");
  const ergebnis = eigenes ?? { quelle: "GitHub", gelesen: gelesen.map(([, e]) => e.gelesen).sort()[0] ?? jetzt.toISOString(), veraltet: gelesen.map(([, e]) => e.veraltet).find(Boolean) };
  const gefunden = nummer === null ? { nummer: null, satz: "" } : wunschKarte(wunsch.id, ergebnis, nummer);
  const zeit = alsZeit(new Date(ergebnis.gelesen));
  const { text } = seiteAus(ctx, gelesen, jetzt);
  const datei = ansichtDatei(ctx.harness);
  writeText(datei, ansichtEinsetzen(text, {
    ziel: wunsch ? [ergebnis.projekt.ID, gefunden.nummer].filter(Boolean).join("/") : "",
    hinweis: `Ansicht aus ${ergebnis.quelle === "GitHub" ? "GitHub" : "der Projektdatei"}, Stand ${zeit}. Änderungen hier werden nicht gespeichert.`,
  }));
  const alt = !ergebnis.veraltet ? "" : `${ergebnis.veraltet} Die Roadmap zeigt ${ergebnis.quelle === "Projektdatei" ? "so lange die Projektdatei" : `den Stand vom ${zeit}`}.`;
  const satz = [alt || "Die Roadmap ist bereit.", gefunden.satz].filter(Boolean).join(" ");
  // Die Zahl hinter „?“ macht jede Adresse neu: Sonst zeigt der Browser beim zweiten Klick die Seite, die er schon offen hat.
  return { satz, adresse: `${pathToFileURL(datei).href}?stand=${Date.now()}`, projekt: wunsch?.id ?? null, karte: gefunden.nummer, stand: ergebnis.gelesen, hinweis: [alt, gefunden.satz].filter(Boolean).join(" ") || null };
}

/** Was von der Seite da ist, ohne sie zu bauen (schnell, ohne Netz). */
export function stand(ctx) {
  const datei = seitenDatei(ctx.harness);
  const info = isFile(datei) ? readJson(standDatei(ctx.harness)) : null;
  return { adresse: value(ctx.settings, "roadmap.adresse") || null, datei: isFile(datei) ? datei : null, gebaut: info?.gebaut ?? null, projekte: info?.projekte ?? null, karten: info?.karten ?? null };
}

/** Die Titel der Karten eines Projekts aus dem, was zuletzt gelesen wurde, ohne Netz: Map von der Nummer zum Titel; leer, wenn noch nichts gelesen ist. */
export function bekannteTitel(harness, id) {
  try { return new Map(readJson(zwischenDatei(harness, id)).projekt.KARTEN.filter((karte) => karte.issue).map((karte) => [karte.issue, karte.titel])); } catch { return new Map(); }
}
