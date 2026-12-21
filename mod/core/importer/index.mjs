// Der Import eines Projekts: Vorschau aus den Quellen und aus GitHub, dann auf einen Klick anlegen, was noch fehlt. Ein zweiter Lauf legt nichts doppelt an:
// Er erkennt Karten am Marker im Text, an ihrer Nummer, am Titel und an dem, was ein früherer Lauf unter runtime/harness/import/ notiert hat.
// Die Abnahme wird nach den Karten verknüpft, damit sie in ihrer Projektphase unten steht.
import path from "node:path";
import { isDirectory, readJson, writeJson } from "../lib/files.mjs";
import { withLock } from "../lib/lock.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, runtimeDir } from "../lib/root.mjs";
import { updateOwn, value } from "../lib/settings.mjs";
import { registerProject } from "../projects/commands.mjs";
import { ABNAHME_VORSILBE, artVon, githubRepo, readIssues } from "../roadmap/github.mjs";
import { haken } from "../roadmap/markdown.mjs";
import * as github from "./cards.mjs";
import { kandidaten, lesen, titelNormal } from "./sources.mjs";
import { kartenText, markerLesen, phasenText, titelBauen } from "./text.mjs";

// Bei diesen Fehlern hat Weitermachen keinen Sinn; der nächste Lauf macht dort weiter.
const STOPP = new Set(["GRENZE", "NICHT_ANGEMELDET", "KEIN_RECHT", "KEIN_NETZ", "GH_FEHLT"]);
const folder = (harness) => path.join(runtimeDir(harness), "import");
const stateFile = (harness, id) => path.join(folder(harness), `${id}.json`);
export const stateOf = (harness, id) => readJson(stateFile(harness, id));

// Die Zugänge richten sich nach dem Profil des Projekts, um das es geht.
const fuer = (ctx, id) => Object.assign(Object.create(ctx), { project: id });
const format = (ctx) => ({ vorsatz: value(ctx.settings, "import.titelVorsatz") ?? "✨ [feature] import: ", max: value(ctx.settings, "board.titelMax") ?? 70 });

/** Welches Projekt aus welcher Quelle: --projekt, --pfad oder beides. */
export function ziel(ctx, { projekt, pfad } = {}) {
  const quelle = pfad ? path.resolve(ctx.cwd, pfad) : null;
  const id = projekt ?? (quelle && isDirectory(quelle) ? path.basename(quelle) : null);
  if (!id) throw new HarnessError(pfad ? "Für eine einzelne Datei braucht der Import das Projekt, in das die Karten gehören (--projekt <Name>)." : "Es fehlt, um welches Projekt es geht (--projekt <Name>).", "PROJEKT_FEHLT");
  const ordner = !projekt && quelle ? quelle : projectDir(ctx.harness, ctx.settings, id);
  if (!isDirectory(ordner)) throw new HarnessError(`Den Ordner ${ordner} gibt es nicht.`, "ORDNER_FEHLT");
  return { id, ordner, quelle: quelle ?? ordner, eigenerPfad: Boolean(quelle) };
}

/** Findet zu einer Karte der Quelle die Karte, die es schon gibt. */
function sucher(ctx, id, issues, stand) {
  const work = issues.filter((issue) => !artVon(issue));
  const marked = work.map((issue) => ({ issue, marker: markerLesen(issue.text) }));
  return (karte) => {
    const known = stand?.angelegt?.[karte.kennung];
    if (known) return work.find((i) => i.nummer === known) ?? { nummer: known };
    const titles = new Set([titelNormal(karte.titel), titelNormal(titelBauen(karte.titel, format(ctx)))]);
    return marked.find(({ marker }) => marker && marker.kennung === karte.kennung && (marker.herkunft ?? id).toLowerCase() === id.toLowerCase())?.issue
      ?? work.find((i) => i.nummer === karte.issue || i.url === karte.url)
      ?? work.find((i) => titles.has(titelNormal(i.titel)))
      ?? null;
  };
}

/** Was ein Import vorfindet. `online` fragt GitHub, was schon da ist. */
export async function planen(ctx, target, { online = true } = {}) {
  const repo = online ? await githubRepo(target.ordner) : null;
  const daten = repo ? await readIssues(fuer(ctx, target.id), repo) : null;
  const found = lesen(ctx, target.quelle, { repo, eigenerPfad: target.eigenerPfad });
  const find = sucher(ctx, target.id, daten?.issues ?? [], stateOf(ctx.harness, target.id));
  const erledigte = value(ctx.settings, "import.erledigte") ?? true;
  const karten = [];
  for (const karte of found.karten) {
    const vorhanden = find(karte);
    if (karte.erledigt && !erledigte && !vorhanden) found.ausgelassen.push({ titel: karte.titel, grund: "Schon erledigt, und die Einstellung import.erledigte ist aus." });
    else karten.push({ ...karte, vorhanden });
  }
  // Karten, die schon auf GitHub liegen und in keiner Quelle stehen, bleiben, wie sie sind; die Vorschau zeigt sie mit.
  const matched = new Set(karten.map((k) => k.vorhanden?.nummer).filter(Boolean));
  const phaseOfIssue = new Map((daten?.issues ?? []).filter((i) => artVon(i) === "projektphase").map((i) => [i.nummer, i.titel]));
  const nurGithub = (daten?.issues ?? []).filter((i) => i.offen && !artVon(i) && !matched.has(i.nummer))
    .map((i) => ({ titel: i.titel, phase: phaseOfIssue.get(i.eltern) ?? null, plan: haken(i.text), nummer: i.nummer }));
  return { ...found, id: target.id, ordner: target.ordner, repo, daten, karten, nurGithub };
}

/** Die Form, die das Fenster zeigt (ImportQuelle). */
export function alsQuelle(plan) {
  const phasen = [...plan.phasen.map((p) => p.name)];
  for (const issue of plan.daten?.issues ?? []) if (artVon(issue) === "projektphase" && !phasen.some((n) => titelNormal(n) === titelNormal(issue.titel))) phasen.push(issue.titel);
  const form = (k, status, hinweis) => ({ titel: k.titel, phase: k.phase, vorschlag: null, planpunkte: k.plan.length, status, hinweis });
  return {
    id: plan.id, name: plan.titel ?? plan.id, phasen,
    karten: [...plan.karten.map((k) => form(k, k.vorhanden ? "schonDa" : "neu", k.hinweis)), ...plan.nurGithub.map((k) => form(k, "schonDa", "Liegt schon auf GitHub."))],
  };
}

/** Alle Projekte, die zur Wahl stehen, mit ihrer Vorschau aus den Dateien (ohne Netz). */
export async function quellen(ctx) {
  const result = [];
  for (const k of kandidaten(ctx)) {
    try { result.push(alsQuelle(await planen(ctx, { id: k.id, ordner: k.ordner, quelle: k.ordner, eigenerPfad: false }, { online: false }))); }
    catch (error) { result.push({ id: k.id, name: k.name, phasen: [], karten: [{ titel: k.name, phase: null, vorschlag: null, planpunkte: 0, status: "fehler", hinweis: error.message }] }); }
  }
  return result;
}

/** Legt an, was noch fehlt. Nur nach dem Klick eines Menschen (commands.mjs). */
export function ausfuehren(ctx, target) {
  return withLock(folder(ctx.harness), target.id, () => anlegen(ctx, target), { waitMs: 1000, staleMs: 3600000 });
}

async function anlegen(ctx, target) {
  const pctx = fuer(ctx, target.id);
  const repo = await githubRepo(target.ordner);
  if (!repo) throw new HarnessError(`Das Projekt ${target.id} hat noch kein Repo auf GitHub. Der Harness legt keins an; lege es an und starte den Import dann noch einmal.`, "REPO_FEHLT");
  const teil = await github.kartenTeil(pctx);
  let plan = await planen(ctx, target);
  await registerProject(ctx, target.id, target.ordner);
  ctx.reload();
  if (!plan.daten.boards.length && teil.board) {
    await teil.board(target.id);
    plan = await planen(ctx, target);
  }

  const stand = { projekt: target.id, angelegt: {}, phasen: {}, abnahmen: {}, ...(stateOf(ctx.harness, target.id) ?? {}) };
  const save = () => writeJson(stateFile(ctx.harness, target.id), { ...stand, am: new Date().toISOString() });
  const result = { projekt: target.id, repo, angelegt: { karten: 0, phasen: 0, abnahmen: 0 }, schonDa: plan.nurGithub.length, fehler: [], ausgelassen: plan.ausgelassen, ohnePhase: [], unterbrochen: null };
  const ids = new Map(plan.daten.issues.map((i) => [i.nummer, i.id]));
  const idOf = async (nummer) => ids.get(nummer) ?? ids.set(nummer, await github.issueId(pctx, repo, nummer)).get(nummer);
  const verknuepfen = async (eltern, kind) => github.unterkarte(pctx, await idOf(eltern), await idOf(kind));
  const pause = () => new Promise((resolve) => setTimeout(resolve, (value(ctx.settings, "import.pauseSek") ?? 1) * 1000));
  const anlegenKarte = async (input) => { const nummer = await teil.createCard({ projekt: target.id, spalte: "Backlog", ...input }); await pause(); return nummer; };
  const einzeln = async (titel, fn) => {
    try { await fn(); } catch (error) {
      if (STOPP.has(error.code) || !(error instanceof HarnessError)) throw error;
      result.fehler.push({ titel, grund: error.message });
    }
  };
  const issueArt = (art, name, eltern) => plan.daten.issues.find((i) => artVon(i) === art && (art === "abnahme" ? (eltern && i.eltern === eltern) || titelNormal(i.titel) === titelNormal(ABNAHME_VORSILBE + name) : titelNormal(i.titel) === titelNormal(name)));

  try {
    const board = plan.daten.boards[0];
    if (board && plan.beschreibung && !String(board.readme ?? "").trim()) await einzeln("Beschreibung des Projekts", () => github.boardText(pctx, board.id, { titel: plan.titel, beschreibung: plan.beschreibung }));
    const felder = plan.phasen.length ? await github.datumsFelder(pctx, repo) : {};
    const meilensteine = new Set(plan.daten.milestones.map((m) => titelNormal(m.titel)));
    for (const stein of plan.meilensteine) {
      if (!meilensteine.has(titelNormal(stein.name))) await einzeln(stein.name, () => github.meilensteinAnlegen(pctx, repo, stein));
    }

    for (const phase of plan.phasen) {
      await einzeln(phase.name, async () => {
        const key = titelNormal(phase.name);
        stand.phasen[key] ??= issueArt("projektphase", phase.name)?.nummer;
        if (stand.phasen[key]) return;
        const nummer = await anlegenKarte({ titel: titelBauen(phase.name, { ...format(ctx), vorsatz: "" }), text: phasenText(phase, { herkunft: target.id, art: "projektphase", mitDaten: !felder.beginn }) });
        stand.phasen[key] = nummer;
        result.angelegt.phasen += 1;
        save();
        await github.etikett(pctx, repo, nummer, "projektphase");
        if (phase.belegt) await github.datumSetzen(pctx, await idOf(nummer), felder, phase);
      });
    }

    for (const karte of plan.karten) {
      await einzeln(karte.titel, async () => {
        const phase = karte.phase ? stand.phasen[titelNormal(karte.phase)] : null;
        let nummer = karte.vorhanden?.nummer;
        if (nummer) {
          result.schonDa += 1;
          // Ein abgebrochener Lauf kann die Karte angelegt, aber noch nicht geschlossen haben.
          if (karte.erledigt && karte.vorhanden.offen && stand.angelegt[karte.kennung] === nummer) await github.schliessen(pctx, repo, nummer);
          if (phase && !karte.vorhanden.eltern) await verknuepfen(phase, nummer);
          return;
        }
        nummer = await anlegenKarte({ titel: titelBauen(karte.titel, format(ctx)), text: kartenText(karte, target.id), spalte: karte.spalte });
        stand.angelegt[karte.kennung] = nummer;
        result.angelegt.karten += 1;
        save();
        if (karte.erledigt) await github.schliessen(pctx, repo, nummer);
        if (phase) await verknuepfen(phase, nummer);
        else if (!karte.erledigt) result.ohnePhase.push({ nummer, titel: karte.titel });
      });
    }

    for (const phase of plan.phasen) {
      const nummer = stand.phasen[titelNormal(phase.name)];
      const offen = plan.karten.some((k) => k.phase === phase.name && !k.erledigt);
      if (!nummer || !(phase.abnahme || offen)) continue;
      await einzeln(`${ABNAHME_VORSILBE}${phase.name}`, async () => {
        const key = titelNormal(phase.name);
        const vorhanden = issueArt("abnahme", phase.name, nummer);
        let abnahme = stand.abnahmen[key] ?? vorhanden?.nummer;
        if (!abnahme) {
          abnahme = await anlegenKarte({ titel: titelBauen(`${ABNAHME_VORSILBE}${phase.name}`, { ...format(ctx), vorsatz: "" }), text: phasenText(phase, { herkunft: target.id, art: "abnahme" }) });
          stand.abnahmen[key] = abnahme;
          result.angelegt.abnahmen += 1;
          save();
          await github.etikett(pctx, repo, abnahme, "abnahme");
        }
        if (!vorhanden?.eltern) await verknuepfen(nummer, abnahme);
        if (phase.meilenstein) await github.meilensteinAn(pctx, repo, abnahme, phase.meilenstein);
        if (phase.abnahme?.spalte === "Done") {
          await github.schliessen(pctx, repo, abnahme);
          await github.schliessen(pctx, repo, nummer);
        }
      });
    }
  } catch (error) {
    if (!(error instanceof HarnessError)) throw error;
    result.unterbrochen = error.message;
  }

  save();
  if (!result.unterbrochen && !result.fehler.length) {
    await updateOwn(ctx.harness, (own) => { own.projekte[target.id].importiert = new Date().toISOString().slice(0, 10); });
    ctx.reload();
  }
  return result;
}

/** Stand eines Imports: was angelegt ist und welche offenen Karten noch keine Projektphase haben (die sortiert Claude ein). */
export async function stand(ctx, id) {
  const pctx = fuer(ctx, id);
  const repo = await githubRepo(projectDir(ctx.harness, ctx.settings, id));
  const issues = repo ? (await readIssues(pctx, repo)).issues : [];
  const notiert = stateOf(ctx.harness, id);
  return {
    projekt: id, repo, importiert: ctx.settings.projekte[id]?.importiert ?? null, angelegt: Object.keys(notiert?.angelegt ?? {}).length,
    phasen: issues.filter((i) => artVon(i) === "projektphase").map((i) => i.titel),
    ohnePhase: issues.filter((i) => i.offen && !i.eltern && !artVon(i)).map((i) => ({ nummer: i.nummer, titel: i.titel })),
  };
}

/** Hängt Karten unter eine Projektphase; ihre Abnahme bleibt unten. */
export async function einsortieren(ctx, id, nummern, phaseName) {
  const pctx = fuer(ctx, id);
  const repo = await githubRepo(projectDir(ctx.harness, ctx.settings, id));
  if (!repo) throw new HarnessError(`Das Projekt ${id} hat kein Repo auf GitHub.`, "REPO_FEHLT");
  const { issues } = await readIssues(pctx, repo);
  const phasen = issues.filter((i) => artVon(i) === "projektphase");
  const phase = phasen.find((i) => titelNormal(i.titel) === titelNormal(phaseName));
  if (!phase) throw new HarnessError(`Die Projektphase „${phaseName}“ gibt es nicht. Vorhanden: ${phasen.map((i) => i.titel).join(", ") || "keine"}.`, "PHASE_UNBEKANNT");
  const karten = nummern.map((nummer) => {
    const karte = issues.find((i) => i.nummer === nummer && !artVon(i));
    if (!karte) throw new HarnessError(`Die Karte ${nummer} gibt es in ${repo} nicht.`, "KARTE_UNBEKANNT");
    return karte;
  });
  const abnahme = issues.find((i) => artVon(i) === "abnahme" && i.eltern === phase.nummer);
  for (const karte of karten) {
    await github.unterkarte(pctx, phase.id, karte.id);
    if (abnahme) await github.nachUnten(pctx, phase.id, abnahme.id, karte.id);
  }
  return { projekt: id, phase: phase.titel, karten: karten.map((k) => k.nummer) };
}
