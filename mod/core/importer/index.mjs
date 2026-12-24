// Der Import eines Projekts: Vorschau aus den Quellen und aus GitHub, dann auf einen Klick anlegen, was noch fehlt (run.mjs). Ein zweiter Lauf legt nichts doppelt an und holt nach,
// was ein abgebrochener offen gelassen hat: Er erkennt Karten am Marker im Text, an ihrer Nummer, am Titel und an dem, was unter runtime/harness/import/ notiert ist (match.mjs).
import { boardOf, demandBoard } from "../cards/github.mjs";
import { columnName } from "../cards/index.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { ABNAHME_VORSILBE, githubRepo } from "../roadmap/github.mjs";
import { haken } from "../roadmap/markdown.mjs";
import * as github from "./cards.mjs";
import { merken, saetze } from "./hints.mjs";
import { alleKarten, eineKarte } from "./issues.mjs";
import { fehlendes, zuordnen } from "./match.mjs";
import { kandidaten, lesen, titelNormal } from "./sources.mjs";
import { demandEigeneQuelle, fortsetzen, stateOf } from "./target.mjs";
import { kartenText, phasenText, titelBauen, titelZuLang, wirdGekuerzt } from "./text.mjs";

export { stateOf, ziel } from "./target.mjs";

/**
 * Derselbe Kontext für ein bestimmtes Projekt: Die Zugänge richten sich nach dessen Profil. Der Weg, den die Sitzung gerade geht, zählt hier nicht: Auf dem direkten Weg legt sie
 * keine neuen Karten an, der Import eines Menschen aber schon.
 */
export const fuer = (ctx, id) => Object.create(ctx, {
  project: { value: id },
  settings: { get: () => {
    const { settings, session } = ctx;
    return session && settings.sitzungen[session]?.arbeitsweg ? { ...settings, sitzungen: { ...settings.sitzungen, [session]: { ...settings.sitzungen[session], arbeitsweg: null } } } : settings;
  } },
});
export const format = (ctx) => ({ vorsatz: value(ctx.settings, "import.titelVorsatz") ?? "✨ [feature] import: ", max: value(ctx.settings, "board.titelMax") ?? 70 });

/** Was frühere Läufe zu diesem Projekt notiert haben. Nummern aus einem anderen Repo gelten nicht: Unter demselben Namen kann inzwischen ein anderes Projekt liegen. */
export function notizen(ctx, id, repo) {
  const alt = stateOf(ctx.harness, id);
  const gilt = alt && (!alt.repo || !repo || alt.repo.toLowerCase() === repo.toLowerCase());
  return { projekt: id, repo, quellen: [], angelegt: {}, erkannt: {}, phasen: {}, abnahmen: {}, offen: {}, texte: {}, unterbrochen: [], ...(gilt ? alt : {}) };
}

/** Das Ziel eines Laufs samt der Quelle: der genannten oder, ohne Angabe, der eines unterbrochenen Imports. */
export const mitQuelle = async (ctx, target) => fortsetzen(target, notizen(ctx, target.id, await githubRepo(target.ordner)).unterbrochen);

/** Das Board und was dort fehlt: { board, hindernisse }. Ein Hindernis hält das Anlegen auf, bevor die erste Karte entsteht. */
async function boardLesen(ctx, repo, id) {
  try { return { board: demandBoard(repo, await boardOf(ctx, repo, { projekt: id })), hindernisse: [] }; }
  catch (error) {
    if (["BOARD_WEG", "BOARD_UNKLAR"].includes(error.code)) return { board: null, hindernisse: [error] };
    throw error;
  }
}

/** Karten, die ein früherer Lauf notiert hat und die in der Liste fehlen, werden einzeln nachgelesen; gibt es sie nicht mehr, zählt die Notiz nicht. */
async function nachlesen(ctx, repo, karten, stand, daten, hinweise) {
  const da = new Set(daten.issues.map((issue) => issue.nummer));
  for (const karte of karten) {
    for (const nummer of [stand.angelegt[karte.kennung], stand.erkannt[karte.kennung]].filter((n) => n && !da.has(n))) {
      const issue = await eineKarte(ctx, repo, nummer);
      da.add(nummer);
      if (issue) daten.issues.push(issue);
      else merken(hinweise, "Eine Karte aus einem früheren Import gibt es auf GitHub nicht mehr; sie wird neu angelegt.", `${karte.titel} (Karte ${nummer})`);
    }
  }
}

const phaseVon = (issues, art, name, vorsilbe, format) => {
  const titel = new Set([titelNormal(vorsilbe + name), titelNormal(titelBauen(vorsilbe + name, { ...format, vorsatz: "" }))]);
  return issues.find((i) => i.art === art && (i.marker?.kennung === `${art}:${name}` || titel.has(titelNormal(i.titel)))) ?? null;
};

/**
 * Was der Import herstellen soll, in der Reihenfolge des Anlegens: erst die Projektphasen, dann die Karten, dann die Abnahmen, damit eine Abnahme in ihrer Phase unten steht.
 * Je Eintrag { art, kennung, name, titel, soll, vorhanden, eigen, schritte }; `schritte` sind an einer vorhandenen Karte die, die ihr fehlen.
 */
function eintraege(ctx, plan) {
  const form = format(ctx);
  const herkunft = plan.id;
  const { stand, board, felder } = plan;
  const issues = plan.daten?.issues ?? [];
  const namen = Object.values(felder.namen ?? {});
  const liste = [];
  const dazu = (art, name, kennung, titel, soll, vorhanden, eigen, extra = {}) => liste.push({
    art, name, kennung, titel, soll, vorhanden, eigen, ...extra,
    schritte: vorhanden ? fehlendes(soll, vorhanden, { eigen, offen: stand.offen[kennung], summe: stand.texte[kennung], boardId: board?.id, spaltenname: (spalte) => columnName(ctx, spalte) }) : [],
  });
  const phasen = plan.phasen.map((phase) => ({ ...phase, fertig: phase.abnahme?.spalte === "Done", nummer: stand.phasen[titelNormal(phase.name)] }));
  const nachNummer = (nummer) => issues.find((i) => i.nummer === nummer) ?? null;

  for (const phase of phasen) {
    phase.issue = nachNummer(phase.nummer) ?? phaseVon(issues, "projektphase", phase.name, "", form);
    const kennung = `projektphase:${phase.name}`;
    dazu("projektphase", phase.name, kennung, titelBauen(phase.name, { ...form, vorsatz: "" }), {
      text: phasenText(phase, { herkunft, art: "projektphase", mitDaten: !felder.beginn }), spalte: phase.fertig ? "Done" : "Backlog", etikett: "projektphase", datum: phase.belegt && felder.beginn ? { beginn: phase.beginn, ende: phase.ende, namen } : null, zu: phase.fertig, immerZu: true,
    }, phase.issue, phase.issue?.marker?.kennung === kennung);
  }
  for (const k of plan.karten) {
    dazu("karte", k.titel, k.kennung, titelBauen(k.titel, form), { text: kartenText(k, { herkunft, format: form }), spalte: k.spalte, eltern: k.phase, zu: k.erledigt, grund: k.verworfen ? "not planned" : "completed" }, k.vorhanden, k.woran === "kennung", { karte: k });
  }
  for (const phase of phasen) {
    if (!phase.abnahme && !plan.karten.some((k) => k.phase === phase.name && !k.erledigt)) continue;
    const kennung = `abnahme:${phase.name}`;
    const issue = nachNummer(stand.abnahmen[titelNormal(phase.name)]) ?? (phase.issue && issues.find((i) => i.art === "abnahme" && i.eltern === phase.issue.nummer)) ?? phaseVon(issues, "abnahme", phase.name, ABNAHME_VORSILBE, form);
    dazu("abnahme", `${ABNAHME_VORSILBE}${phase.name}`, kennung, titelBauen(`${ABNAHME_VORSILBE}${phase.name}`, { ...form, vorsatz: "" }), {
      text: phasenText(phase, { herkunft, art: "abnahme" }), spalte: phase.fertig ? "Done" : "Backlog", etikett: "abnahme", eltern: phase.name, meilenstein: phase.meilenstein, zu: phase.fertig, immerZu: true,
    }, issue, issue?.marker?.kennung === kennung);
  }
  return liste;
}

/** Was ein Import vorfindet. `online` fragt GitHub, was schon da ist. */
export async function planen(ctx, target, { online = true } = {}) {
  const pctx = fuer(ctx, target.id);
  const repo = online ? await githubRepo(target.ordner) : null;
  const found = lesen(ctx, target.quelle, { repo, ordner: target.ordner, eigenerPfad: target.eigenerPfad });
  demandEigeneQuelle(ctx, target, found.karten);
  const erledigte = value(ctx.settings, "import.erledigte") ?? true;
  const daten = repo ? await alleKarten(pctx, repo) : null;
  const { board, hindernisse } = repo ? await boardLesen(pctx, repo, target.id) : { board: null, hindernisse: [] };
  const stand = notizen(ctx, target.id, repo);
  if (daten) {
    await nachlesen(pctx, repo, found.karten, stand, daten, found.hinweise);
    zuordnen(found.karten, daten.issues, { id: target.id, stand, format: format(ctx) });
  } else {
    // Ohne GitHub zählt, was frühere Läufe notiert haben.
    for (const karte of found.karten) {
      const nummer = [karte.kennung, ...karte.frueher].map((kennung) => stand.angelegt[kennung]).find(Boolean) ?? stand.erkannt[karte.kennung];
      Object.assign(karte, { vorhanden: nummer ? { nummer, offen: !karte.erledigt } : null, woran: nummer ? "kennung" : null });
    }
  }

  const karten = [];
  for (const karte of found.karten) {
    if (karte.erledigt && !erledigte && !karte.vorhanden) found.ausgelassen.push({ titel: karte.titel, grund: "Erledigtes kommt nicht mit, weil die Einstellung import.erledigte aus ist." });
    else karten.push(karte);
  }
  // Karten, die schon auf GitHub liegen und in keiner Quelle stehen, bleiben, wie sie sind; die Vorschau zeigt sie mit.
  const matched = new Set(karten.map((k) => k.vorhanden?.nummer).filter(Boolean));
  const phaseOfIssue = new Map((daten?.issues ?? []).filter((i) => i.art === "projektphase").map((i) => [i.nummer, i.titel]));
  const nurGithub = (daten?.issues ?? []).filter((i) => i.offen && !i.art && !matched.has(i.nummer))
    .map((i) => ({ titel: i.titel, phase: phaseOfIssue.get(i.eltern) ?? null, plan: haken(i.text), nummer: i.nummer }));
  const felder = repo && found.phasen.length ? await github.datumsFelder(pctx, repo) : {};
  const plan = { ...found, id: target.id, ordner: target.ordner, quelle: target.quelle, repo, daten, board, felder, hindernisse, stand, karten, nurGithub };
  plan.eintraege = daten ? eintraege(pctx, plan) : [];

  const noetig = new Set(plan.eintraege.filter((e) => !e.vorhanden || e.schritte.includes("spalte")).map((e) => columnName(pctx, e.soll.spalte)));
  const fehlt = board ? [...noetig].filter((name) => !board.feld.options.some((option) => option.name.toLowerCase() === name.toLowerCase())) : [];
  if (fehlt.length) hindernisse.push(new HarnessError(`Dem Board „${board.titel}“ ${fehlt.length === 1 ? "fehlt die Spalte" : "fehlen die Spalten"} ${fehlt.join(", ")}. Lege sie auf GitHub an oder trage eigene Namen unter board.spalten ein, dann starte den Import.`, "SPALTE_FEHLT"));
  return plan;
}

const NACHGEHOLT = { text: "Text", spalte: "Spalte", etikett: "Etikett", datum: "Datum", eltern: "Projektphase", meilenstein: "Meilenstein", zustand: "Abschluss" };
const nachgeholt = (eintrag) => eintrag?.schritte.map((schritt) => NACHGEHOLT[schritt]).join(", ") ?? "";

/** Alles, was die Vorschau über die Zahlen hinaus sagen muss, je Art ein Satz mit Anzahl und Beispiel. */
export function hinweiseVon(ctx, plan) {
  const umfeld = { herkunft: plan.id, format: format(ctx) };
  const liste = plan.hindernisse.map((error) => ({ satz: error.message, beispiel: null, anzahl: 1 }));
  if (plan.repo && !plan.board && !plan.hindernisse.length) merken(liste, "Das Projekt hat noch kein Board auf GitHub; der Import legt eins an und verbindet es.");
  for (const { titel, grund } of plan.ausgelassen) merken(liste, grund, titel);
  liste.push(...plan.hinweise);
  for (const k of plan.karten) {
    if (k.hinweis) merken(liste, k.hinweis, k.titel);
    if (k.woran === "titel") merken(liste, "Eine Karte auf GitHub ist nur am gleichen Titel erkannt; sie gilt als dieselbe, und es entsteht keine neue.", `${k.titel} (Karte ${k.vorhanden.nummer})`);
    if (k.vorhanden && plan.karten.some((other) => other !== k && other.vorhanden === k.vorhanden)) merken(liste, "Mehrere Einträge der Quelle nennen dieselbe Karte auf GitHub; es entsteht keine weitere.", `${k.titel} (Karte ${k.vorhanden.nummer})`);
    if (k.vorhanden?.offen && k.erledigt && !plan.eintraege.find((e) => e.karte === k)?.schritte.includes("zustand")) merken(liste, "Eine Karte ist in der Quelle erledigt und auf GitHub noch offen; sie bleibt offen, weil dort schon jemand daran war oder sie nicht vom Import stammt.", `${k.titel} (Karte ${k.vorhanden.nummer})`);
    if (k.vorhanden && !k.vorhanden.offen && !k.erledigt) merken(liste, "Eine Karte ist auf GitHub schon geschlossen und in der Quelle noch offen; sie bleibt geschlossen.", `${k.titel} (Karte ${k.vorhanden.nummer})`);
    if (!k.vorhanden && titelZuLang(k.titel, umfeld.format)) merken(liste, "Ein Titel ist länger, als er auf einer Karte sein darf (board.titelMax), und wird dort gekürzt; voll steht er im Text der Karte.", k.titel);
    if (!k.vorhanden && wirdGekuerzt(k, umfeld)) merken(liste, "Der Text einer Karte ist länger, als GitHub erlaubt, und wird gekürzt; vollständig steht er in der Quelle.", k.titel);
  }
  for (const eintrag of plan.eintraege) if (eintrag.schritte.length) merken(liste, "Eine vorhandene Karte ist noch nicht vollständig; der Import holt es nach.", `${eintrag.name}: ${nachgeholt(eintrag)}`);
  return saetze(liste);
}

/** Die Form, die das Fenster zeigt (ImportQuelle). */
export function alsQuelle(ctx, plan) {
  const phasen = [...plan.phasen.map((p) => p.name)];
  for (const issue of plan.daten?.issues ?? []) if (issue.art === "projektphase" && !phasen.some((n) => titelNormal(n) === titelNormal(issue.titel))) phasen.push(issue.titel);
  const form = (k, status, hinweis) => ({ titel: k.titel, phase: k.phase, vorschlag: null, planpunkte: k.plan.length, status, hinweis, ...(k.quelle ? { quelle: k.ort ? `${k.quelle}, ${k.ort}` : k.quelle } : {}) });
  const vonKarte = (k) => {
    const eintrag = plan.eintraege.find((e) => e.karte === k);
    return form(k, k.vorhanden ? "schonDa" : "neu", eintrag?.schritte.length ? `Wird nachgeholt: ${nachgeholt(eintrag)}.` : k.woran === "titel" ? "Am gleichen Titel erkannt." : k.erledigt && !k.vorhanden ? "Kommt abgeschlossen." : k.hinweis);
  };
  return {
    id: plan.id, name: plan.titel ?? plan.id, phasen, hinweise: hinweiseVon(ctx, plan),
    karten: [...plan.karten.map(vonKarte), ...plan.nurGithub.map((k) => form(k, "schonDa", "Liegt schon auf GitHub."))],
  };
}

/** Alle Projekte, die zur Wahl stehen, mit ihrer Vorschau aus den Dateien (ohne Netz). */
export async function quellen(ctx) {
  const result = [];
  for (const k of kandidaten(ctx)) {
    try {
      const target = await mitQuelle(ctx, { id: k.id, ordner: k.ordner, quelle: k.ordner, eigenerPfad: false });
      const quelle = alsQuelle(ctx, await planen(ctx, target, { online: false }));
      // Auch wenn die gemerkte Quelle ein Trello-Board mit eigenem Namen ist: Zur Wahl steht das Projekt.
      result.push(target.eigenerPfad ? { ...quelle, name: k.name } : quelle);
    }
    catch (error) { result.push({ id: k.id, name: k.name, phasen: [], hinweise: [error.message], karten: [{ titel: k.name, phase: null, vorschlag: null, planpunkte: 0, status: "fehler", hinweis: error.message }] }); }
  }
  return result;
}

/** Stand eines Imports: ob er fertig ist, was angelegt ist und welche offenen Karten noch keine Projektphase haben (die sortiert Claude ein). */
export async function stand(ctx, id) {
  const repo = await githubRepo(projectDir(ctx.harness, ctx.settings, id));
  const issues = repo ? (await alleKarten(fuer(ctx, id), repo)).issues : [];
  const notiert = notizen(ctx, id, repo);
  const importiert = ctx.settings.projekte[id]?.importiert ?? null;
  return {
    projekt: id, repo, importiert, angelegt: Object.keys(notiert.angelegt).length, unterbrochen: notiert.unterbrochen[0] ?? null,
    phasen: issues.filter((i) => i.art === "projektphase").map((i) => i.titel),
    ohnePhase: issues.filter((i) => i.offen && !i.eltern && !i.art).map((i) => ({ nummer: i.nummer, titel: i.titel })),
  };
}

/** Hängt Karten unter eine Projektphase; ihre Abnahme bleibt unten. */
export async function einsortieren(ctx, id, nummern, phaseName) {
  const pctx = fuer(ctx, id);
  const repo = await githubRepo(projectDir(ctx.harness, ctx.settings, id));
  if (!repo) throw new HarnessError(`Das Projekt ${id} hat kein Repo auf GitHub.`, "REPO_FEHLT");
  const { issues } = await alleKarten(pctx, repo);
  const phasen = issues.filter((i) => i.art === "projektphase");
  const phase = phasen.find((i) => titelNormal(i.titel) === titelNormal(phaseName));
  if (!phase) throw new HarnessError(`Die Projektphase „${phaseName}“ gibt es nicht. Vorhanden: ${phasen.map((i) => i.titel).join(", ") || "keine"}.`, "PHASE_UNBEKANNT");
  const karten = nummern.map((nummer) => {
    const karte = issues.find((i) => i.nummer === nummer && !i.art);
    if (!karte) throw new HarnessError(`Die Karte ${nummer} gibt es in ${repo} nicht.`, "KARTE_UNBEKANNT");
    return karte;
  });
  const abnahme = issues.find((i) => i.art === "abnahme" && i.eltern === phase.nummer);
  for (const karte of karten) {
    await github.unterkarte(pctx, phase.id, karte.id);
    if (abnahme) await github.nachUnten(pctx, phase.id, abnahme.id, karte.id);
  }
  return { projekt: id, phase: phase.titel, karten: karten.map((k) => k.nummer) };
}
