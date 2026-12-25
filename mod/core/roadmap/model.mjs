// Aus den Karten eines Repos die Daten eines Projekts für die Roadmap-Seite, in der Form der Projektdatei (docs/roadmap/projekt.json).
// Projektphasen sind eigene Karten, ihre Karten hängen als Unterkarten daran; die Abnahme ist eine Unterkarte mit Meilenstein (Konzept 4b).
import { COLUMNS } from "../lib/defaults.mjs";
import { value } from "../lib/settings.mjs";
import { ABNAHME_VORSILBE, artVon } from "./github.mjs";
import { abschnitteVon, datumAus, haken } from "./markdown.mjs";

export const PUNKTE = ["Problem", "Intent", "Goal", "Scope"];
const OHNE_PHASE = "ohne-phase";

/** Die Spalte nach unseren Namen: geschlossen heißt Done; sonst der Stand auf dem Board (auch mit eigenen Spaltennamen), sonst Backlog. */
export function spalteVon(issue, settings) {
  if (!issue.offen) return "Done";
  const own = value(settings, "board.spalten") ?? {};
  const wanted = String(issue.status ?? "").toLowerCase();
  return COLUMNS.find((column) => [column, own[column]].some((name) => name?.toLowerCase() === wanted)) ?? "Backlog";
}
const verworfen = (issue) => !issue.offen && ["NOT_PLANNED", "DUPLICATE"].includes(issue.grund);

function phasenDaten(issue, settings, heute) {
  const names = value(settings, "board.felder") ?? {};
  const beginn = issue.daten[names.beginn ?? "Start date"] ?? datumAus(issue.text, "Beginn");
  const ende = issue.daten[names.frist ?? "Target date"] ?? datumAus(issue.text, "Ende");
  return { beginn: beginn ?? ende ?? heute, ende: ende ?? beginn ?? heute, belegt: Boolean(beginn && ende) };
}

/** Problem, Intent, Goal, Scope aus dem Text des Boards; was fehlt, heißt so. */
export function beschreibungVon(readme) {
  const sections = new Map([...abschnitteVon(readme ?? "")].map(([name, text]) => [name.toLowerCase(), text]));
  return PUNKTE.map((titel) => ({ titel, text: sections.get(titel.toLowerCase()) || "Noch nicht beschrieben." }));
}

function karte(issue, phase, settings) {
  const spalte = spalteVon(issue, settings);
  const liste = haken(issue.text).map(({ title, done }) => ({ title, done: done || !issue.offen }));
  const erledigt = liste.filter((item) => item.done).length;
  return {
    issue: issue.nummer, titel: issue.titel, url: issue.url, phase, spalte,
    stand: !issue.offen ? "Abgeschlossen" : liste.length ? `${erledigt} von ${liste.length} Punkten erledigt` : "Noch ohne Plan",
    ...(issue.besitzer.length ? { besitzer: issue.besitzer } : {}),
    ...(liste.length ? { checkliste: liste } : {}),
    ...(issue.labels.length ? { labels: issue.labels } : {}),
  };
}

export function projektAusGithub({ id, titel, daten, settings, heute = new Date().toISOString().slice(0, 10) }) {
  const issues = daten.issues.filter((issue) => !verworfen(issue));
  const byNumber = new Map(issues.map((issue) => [issue.nummer, issue]));
  const phasen = issues.filter((issue) => artVon(issue) === "projektphase");
  const abnahmen = issues.filter((issue) => artVon(issue) === "abnahme");
  /** Die Phase über der Karte, über bis zu acht Ebenen Unterkarten. */
  const phaseVon = (issue) => {
    let at = issue;
    for (let depth = 0; at?.eltern && depth < 8; depth += 1) {
      at = byNumber.get(at.eltern);
      if (at && artVon(at) === "projektphase") return at.nummer;
    }
    return null;
  };

  const projektphasen = phasen.map((issue) => {
    const abnahme = abnahmen.find((a) => a.eltern === issue.nummer);
    return {
      id: `p${issue.nummer}`, name: issue.titel, ...phasenDaten(issue, settings, heute),
      ...(abnahme?.meilenstein ? { meilenstein: abnahme.meilenstein } : {}),
      ...(abnahme ? { abnahme: { spalte: spalteVon(abnahme, settings), ...(abnahme.besitzer.length ? { besitzer: abnahme.besitzer } : {}), issue: abnahme.nummer, url: abnahme.url } } : {}),
    };
  }).sort((a, b) => a.beginn.localeCompare(b.beginn) || a.ende.localeCompare(b.ende));

  const karten = issues.filter((issue) => !artVon(issue) && !issue.titel.startsWith(ABNAHME_VORSILBE))
    .map((issue) => { const phase = phaseVon(issue); return karte(issue, phase ? `p${phase}` : OHNE_PHASE, settings); });
  if (karten.some((k) => k.phase === OHNE_PHASE)) projektphasen.push({ id: OHNE_PHASE, name: "Ohne Projektphase", beginn: heute, ende: heute, belegt: false });

  const used = new Set(projektphasen.map((p) => p.meilenstein).filter(Boolean));
  return {
    ID: id, TITEL: titel, BESCHREIBUNG: beschreibungVon(daten.boards[0]?.readme),
    PROJEKTPHASEN: projektphasen,
    MEILENSTEINE: daten.milestones.filter((m) => used.has(m.titel) && m.datum).map((m) => ({ id: `m${m.nummer}`, name: m.titel, datum: m.datum })),
    KARTEN: karten, FRAGEN: [], BELEGE: [],
  };
}
