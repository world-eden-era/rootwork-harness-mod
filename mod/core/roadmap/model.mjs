// Aus den Karten eines Repos die Daten eines Projekts für die Roadmap-Seite, in der Form der Projektdatei (docs/roadmap/projekt.json).
// Projektphasen sind eigene Karten, ihre Karten hängen als Unterkarten daran; die Abnahme ist eine Unterkarte mit Meilenstein (Konzept 4b).
import { titelDort, titelForm, titelNormal } from "../importer/text.mjs";
import { COLUMNS } from "../lib/defaults.mjs";
import { value } from "../lib/settings.mjs";
import { ABNAHME_VORSILBE, artVon } from "./github.mjs";
import { abschnitteVon, datumAus, haken } from "./markdown.mjs";

export const PUNKTE = ["Problem", "Intent", "Goal", "Scope"];
const OHNE_PHASE = "ohne-phase";
const OHNE_TEXT = "Noch nicht beschrieben.";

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
  return PUNKTE.map((titel) => ({ titel, text: sections.get(titel.toLowerCase()) || OHNE_TEXT }));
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

/**
 * Ein Projekt, dessen Karten auf GitHub stehen und das noch eine Projektdatei hat. Jede Karte kommt von GitHub, mit dem Stand von dort; aus der Datei kommt nur, was GitHub nicht kennt:
 * Projektphasen, Fragen, Belege, eigene Ansichten und Karten, die es nur dort gibt (Owner 25.12.2026: „das projekt wird doch auch bei dir deutlich in der roadmap als noch nicht importiert
 * angezeigt. blödsinn“; die Datei kannte 67 Karten, GitHub 108).
 */
export function mitProjektdatei(github, datei, repo, settings) {
  const dort = (karte) => Boolean(karte.issue) && (!karte.url || karte.url.toLowerCase().includes(`/${repo.toLowerCase()}/`));
  const alte = new Map(datei.KARTEN.filter(dort).map((karte) => [karte.issue, karte]));
  const phasen = github.PROJEKTPHASEN.filter((phase) => phase.id !== OHNE_PHASE);
  // Eine Phase, die auf GitHub schon eine Karte ist, steht nur einmal da.
  const neueId = new Map(datei.PROJEKTPHASEN.map((phase) => [phase.id, phasen.find((other) => other.name === phase.name)?.id ?? (phasen.some((other) => other.id === phase.id) ? `datei-${phase.id}` : phase.id)]));
  phasen.push(...datei.PROJEKTPHASEN.filter((phase) => !phasen.some((other) => other.name === phase.name)).map((phase) => ({ ...phase, id: neueId.get(phase.id) })));
  // Ein Import legt die Karten der Datei nach und nach an: Was er dort an seinem Titel wiedererkennt, steht hier nicht noch einmal. Jede Karte auf GitHub steht für höchstens eine der Datei.
  const form = titelForm(settings);
  const titelOhneDatei = github.KARTEN.filter((karte) => !alte.has(karte.issue)).map((karte) => titelNormal(karte.titel));
  const schonDort = (karte) => {
    const namen = titelDort(karte.titel, form);
    const platz = titelOhneDatei.findIndex((titel) => namen.has(titel));
    if (platz >= 0) titelOhneDatei.splice(platz, 1);
    return platz >= 0;
  };
  const karten = [
    ...github.KARTEN.map((karte) => {
      const alt = alte.get(karte.issue);
      return alt ? { ...karte, ...(karte.phase === OHNE_PHASE ? { phase: neueId.get(alt.phase) } : {}), ...(alt.fragen ? { fragen: alt.fragen } : {}) } : karte;
    }),
    ...datei.KARTEN.filter((karte) => !dort(karte) && !schonDort(karte)).map((karte) => ({ ...karte, phase: neueId.get(karte.phase) })),
  ];
  if (karten.some((karte) => karte.phase === OHNE_PHASE)) phasen.push(github.PROJEKTPHASEN.find((phase) => phase.id === OHNE_PHASE));
  const meilensteine = [...(datei.MEILENSTEINE ?? [])];
  for (const stein of github.MEILENSTEINE) if (!meilensteine.some((other) => other.name === stein.name)) meilensteine.push(stein);
  return {
    ...datei,
    BESCHREIBUNG: github.BESCHREIBUNG.map((punkt, i) => (punkt.text === OHNE_TEXT ? datei.BESCHREIBUNG[i] : punkt)),
    PROJEKTPHASEN: phasen, MEILENSTEINE: meilensteine, KARTEN: karten,
  };
}
