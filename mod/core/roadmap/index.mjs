// Baut die Roadmap-Seite des Harness. Ein importiertes Projekt kommt nur aus GitHub; ein noch nicht importiertes zeigt bis dahin seine Projektdatei mit dem Hinweis
// „noch nicht importiert“ (abschaltbar mit roadmap.uebergang). Je Projekt gilt immer genau eine Quelle. Die Vorlage der Seite liegt nicht im Plugin, sondern wie bisher
// im Vorlagen-Repo des Harness. Veröffentlicht wird die Seite von einer Sitzung.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, isFile, readJson, readText, writeJson, writeText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir, runtimeDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { githubRepo, readIssues } from "./github.mjs";
import { projektAusGithub, PUNKTE } from "./model.mjs";
import { ansichtenLesen, blockEinsetzen, projektdateiFinden, projektFehler } from "./page.mjs";

export const HINWEIS_NICHT_IMPORTIERT = " (noch nicht importiert)";
export const seitenDatei = (harness) => path.join(runtimeDir(harness), "roadmap", "roadmap.html");
const standDatei = (harness) => path.join(runtimeDir(harness), "roadmap", "stand.json");

/** Die Vorlage: die eingestellte, sonst die aus dem Vorlagen-Repo, sonst die in der Werkbank. */
export function vorlageFinden(ctx) {
  const own = value(ctx.settings, "roadmap.vorlage");
  const places = own ? [path.resolve(ctx.harness, own)] : [
    path.join(projectsDir(ctx.harness), "roadmap-vorlage", "roadmap-vorlage.html"),
    path.join(ctx.harness, "runtime", "roadmap", "vorlage.html"),
  ];
  const found = places.find(isFile);
  if (!found) throw new HarnessError(`Die Vorlage der Roadmap-Seite fehlt (${places[0]}). Lege das Vorlagen-Repo unter user-projects an oder trage den Pfad unter roadmap.vorlage ein.`, "VORLAGE_FEHLT");
  return found;
}

/** Die ID eines Projekts auf der Seite: wie der Ordner, klein, nur Zeichen eines Repo-Namens. */
export const seitenId = (id) => id.toLowerCase().replace(/[^a-z0-9._-]/gu, "-").replace(/^[^a-z0-9]+/u, "") || "projekt";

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
  if (!value(ctx.settings, "roadmap.uebergang")) return { projekt: leer(projekt.ID, `${projekt.TITEL}${HINWEIS_NICHT_IMPORTIERT}`, "Noch nicht importiert."), skripte: [], stand: "gelesen", meldungen: [] };
  const eigene = ansichtenLesen(projekt, datei);
  if (eigene.ansichten.length) projekt.ANSICHTEN = eigene.ansichten; else delete projekt.ANSICHTEN;
  projekt.TITEL = `${projekt.TITEL}${HINWEIS_NICHT_IMPORTIERT}`;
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
    return { projekt, skripte: [], stand: daten.truncated ? "abgeschnitten" : projekt.KARTEN.length ? "gelesen" : "leer", meldungen: [] };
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

export async function bauen(ctx, { jetzt = new Date() } = {}) {
  const vorlage = vorlageFinden(ctx);
  const gelesen = `${jetzt.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${jetzt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
  const projekte = [];
  const skripte = [];
  const bericht = [];
  const fragen = new Set();
  const ids = new Set();
  for (const eintrag of projektListe(ctx)) {
    const ergebnis = eintrag.datei && !eintrag.importiert ? ausDatei(ctx, eintrag) : await ausGithub(ctx, eintrag);
    const zeile = { projekt: eintrag.id, stand: ergebnis.stand, quelle: eintrag.datei && !eintrag.importiert ? "Projektdatei" : "GitHub", ...(ergebnis.grund ? { grund: ergebnis.grund } : {}), ...(ergebnis.meldungen?.length ? { meldungen: ergebnis.meldungen } : {}) };
    const projekt = ergebnis.projekt;
    if (projekt) {
      const doppelt = ids.has(projekt.ID) ? `die ID „${projekt.ID}“ steht schon da` : (projekt.FRAGEN ?? []).some((f) => fragen.has(f.id)) ? "eine Fragen-Kennung ist schon vergeben" : null;
      if (doppelt) bericht.push({ ...zeile, stand: "fehlerhaft", grund: doppelt });
      else {
        ids.add(projekt.ID);
        for (const frage of projekt.FRAGEN ?? []) fragen.add(frage.id);
        projekte.push({ ...projekt, GELESEN: gelesen });
        skripte.push(...ergebnis.skripte);
        bericht.push({ ...zeile, karten: projekt.KARTEN.length });
      }
    } else bericht.push(zeile);
  }
  if (!projekte.some((p) => p.KARTEN.length || p.PROJEKTPHASEN.length)) {
    throw new HarnessError("Es gibt gerade nichts, was die Seite zeigen könnte; die alte Seite bleibt, wie sie ist.", "NICHTS_ZU_BAUEN", { bericht });
  }
  // Die Seite öffnet das erste Projekt: volle zuerst, leere zuletzt.
  projekte.sort((x, y) => y.KARTEN.length - x.KARTEN.length || String(x.TITEL).localeCompare(String(y.TITEL), "de"));
  const datei = seitenDatei(ctx.harness);
  writeText(datei, blockEinsetzen(readText(vorlage), { HARNESS: harnessKopf(ctx), GELESEN: gelesen, PERSONEN: [], PROJEKTE: projekte }, skripte));
  writeJson(standDatei(ctx.harness), { gebaut: jetzt.toISOString(), projekte: projekte.length, karten: projekte.reduce((sum, p) => sum + p.KARTEN.length, 0) });
  return { datei, adresse: value(ctx.settings, "roadmap.adresse") || null, bericht, projekte: projekte.length, karten: projekte.reduce((sum, p) => sum + p.KARTEN.length, 0) };
}

/** Was von der Seite da ist, ohne sie zu bauen (schnell, ohne Netz). */
export function stand(ctx) {
  const datei = seitenDatei(ctx.harness);
  const info = isFile(datei) ? readJson(standDatei(ctx.harness)) : null;
  return { adresse: value(ctx.settings, "roadmap.adresse") || null, datei: isFile(datei) ? datei : null, gebaut: info?.gebaut ?? null, projekte: info?.projekte ?? null, karten: info?.karten ?? null };
}
