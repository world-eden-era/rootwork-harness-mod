// Die Quellen eines Imports lesen: Projektdatei der Roadmap, Arbeitspakete, Aufgabenlisten, Trello-Export und Markdown-Dateien. Es wird nur gelesen.
// Ergebnis: Phasen, Meilensteine, Beschreibung, Karten einer Form, dazu was nicht übernommen wird (mit Grund) und was die Vorschau sonst sagen muss (Hinweise).
import fs from "node:fs";
import path from "node:path";
import { comparable, isDirectory, isFile, isInside, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectDir, projectsDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { projektdateiFinden, projektFehler } from "../roadmap/page.mjs";
import { merken } from "./hints.mjs";
import { dateiLesen, istPaketDatei, istPaketOrdner, ordnerLesen } from "./packages.mjs";
import { istUnterbrochen } from "./target.mjs";
import { listeLesen } from "./tasks.mjs";
import { trelloLesen } from "./trello.mjs";

const AUFGABENLISTEN = ["TODO.md", "AUFGABEN.md", "docs/TODO.md", "docs/AUFGABEN.md"];
const listen = (ctx) => value(ctx.settings, "import.aufgabenlisten") ?? AUFGABENLISTEN;

/** Titel zum Vergleichen: ohne Zeichen und Vorsatz des Ticketformats, klein, nur Buchstaben und Ziffern. */
export const titelNormal = (titel) => String(titel ?? "").replace(/^[^\p{L}\p{N}[]*\[[^\]]*\]\s*(?:[^:]{1,30}:\s)?/u, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// Für Kennungen zählt der ganze Titel: Zwei Einträge, die sich nur im Vorsatz unterscheiden, sind zwei.
const schluessel = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Die Projekte, die zum Importieren zur Wahl stehen: Ordner unter user-projects, die noch nicht importiert sind (unbekannte immer, eingetragene nur mit Quellen), und jedes Projekt, dessen
 * Import unterbrochen ist, auch wenn seine Quelle oder sein Ordner woanders liegt.
 */
export function kandidaten(ctx) {
  const base = projectsDir(ctx.harness);
  const entries = isDirectory(base) ? fs.readdirSync(base, { withFileTypes: true }) : [];
  const ordnerVon = new Map(entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => [entry.name, path.join(base, entry.name)]));
  const halb = new Set([...ordnerVon.keys(), ...Object.keys(ctx.settings.projekte)].filter((id) => istUnterbrochen(ctx.harness, id)));
  for (const id of halb) if (!ordnerVon.has(id)) ordnerVon.set(id, projectDir(ctx.harness, ctx.settings, id));
  return [...ordnerVon].map(([id, ordner]) => {
    const arten = [
      halb.has(id) && "unterbrochener Import",
      projektdateiFinden(ordner) && "Roadmap",
      isDirectory(path.join(ordner, "docs", "packages")) && "Arbeitspakete",
      listen(ctx).some((name) => isFile(path.join(ordner, name))) && "Aufgabenlisten",
    ].filter(Boolean);
    return { id, name: id, ordner, arten };
  }).filter((p) => halb.has(p.id) || (!ctx.settings.projekte[p.id]?.importiert && (!ctx.settings.projekte[p.id] || p.arten.length)))
    .sort((a, b) => b.arten.length - a.arten.length || a.id.localeCompare(b.id, "de"));
}

// `kennung` hängt an der Stelle in der Quelle, `frueher` sind die Kennungen, die ältere Fassungen des Imports vergeben haben.
const karte = (felder) => ({ phase: null, spalte: "Backlog", erledigt: false, verworfen: false, problem: null, intent: null, goal: null, scope: null, auftrag: null, plan: [], issue: null, url: null, ort: null, kontext: null, angaben: [], frueher: [], hinweis: null, ...felder });

/** Die Nummer einer Karte im Repo des Projekts aus „owner/name#12“ oder einer Adresse; null, wenn sie woanders liegt oder keine ist. */
function eigeneNummer(bezug, repo) {
  const hit = /(?:^|github\.com\/|\s)([\w.-]+\/[\w.-]+)(?:#|\/issues\/)(\d+)/u.exec(bezug ?? "");
  return hit && (!repo || hit[1].toLowerCase() === repo.toLowerCase()) ? Number(hit[2]) : null;
}

const alsText = (eintrag) => (typeof eintrag === "object" && eintrag !== null ? eintrag.titel ?? eintrag.frage ?? eintrag.text ?? eintrag.name ?? JSON.stringify(eintrag) : String(eintrag));

/** Die Projektdatei der Roadmap. */
function roadmapLesen(datei, ergebnis, { repo }) {
  let daten;
  try { daten = JSON.parse(readText(datei)); } catch (error) { ergebnis.ausgelassen.push({ titel: "Projektdatei der Roadmap", grund: `Die Projektdatei der Roadmap ist nicht lesbar: ${error.message.split("\n")[0]}.` }); return; }
  const fehler = projektFehler(daten);
  if (fehler.length) { ergebnis.ausgelassen.push({ titel: "Projektdatei der Roadmap", grund: `Die Projektdatei der Roadmap kommt nicht mit, weil sie Fehler hat: ${fehler.slice(0, 3).join("; ")}.` }); return; }
  ergebnis.titel = daten.TITEL;
  ergebnis.beschreibung = daten.BESCHREIBUNG;
  ergebnis.meilensteine = (daten.MEILENSTEINE ?? []).map((m) => ({ name: m.name, datum: m.datum ?? null }));
  const name = new Map(daten.PROJEKTPHASEN.map((ph) => [ph.id, ph.name]));
  ergebnis.phasen = daten.PROJEKTPHASEN.map((ph) => ({ name: ph.name, beginn: ph.beginn, ende: ph.ende, belegt: ph.belegt !== false, meilenstein: ph.meilenstein ?? null, abnahme: ph.abnahme ?? null }));
  for (const k of daten.KARTEN) {
    const paket = /\/(?:tree|blob)\/[^#?]*?docs\/packages\/([^/#?]+?)(?:\.md)?(?:[/#?]|$)/u.exec(k.url ?? "")?.[1] ?? null;
    // Eine Nummer zählt nur, wenn sie zum Repo des Projekts gehört.
    const fremd = /github\.com\/[^/]+\/[^/]+\/issues\/\d+/u.test(k.url ?? "") && eigeneNummer(k.url, repo) === null;
    const issue = fremd ? null : Number(k.issue) || eigeneNummer(k.url, repo);
    const phase = name.get(k.phase) ?? null;
    const alt = paket ?? (issue ? `issue:${issue}` : `roadmap:${titelNormal(k.titel)}`);
    ergebnis.karten.push(karte({
      kennung: paket ? `paket:docs/packages/${paket}` : issue ? `issue:${issue}` : `roadmap:${schluessel(phase)}:${schluessel(k.titel)}`, frueher: [alt], paket, ausRoadmap: true,
      titel: k.titel, phase, spalte: k.spalte, erledigt: k.spalte === "Done",
      plan: (k.checkliste ?? []).map((item) => ({ text: item.title, done: Boolean(item.done) })), issue, url: k.url ?? null, kontext: k.stand ?? null, quelle: "docs/roadmap/projekt.json",
      angaben: [["Adresse in der Quelle", paket || issue ? null : k.url], ["Etiketten in der Quelle", (k.labels ?? []).map(alsText).join(", ")], ["Offene Fragen in der Quelle", (k.fragen ?? []).map(alsText).join("\n")]]
        .filter(([, text]) => text).map(([titel, text]) => ({ name: titel, text })),
    }));
  }
  for (const [feld, was] of [["FRAGEN", "Fragen"], ["BELEGE", "Belege"], ["ANSICHTEN", "eigene Ansichten"]]) {
    const rows = Array.isArray(daten[feld]) ? daten[feld] : [];
    if (rows.length) ergebnis.ausgelassen.push({ titel: `${rows.length} ${was}, zuerst „${alsText(rows[0])}“`, grund: "Fragen, Belege und eigene Ansichten der Projektdatei kommen nicht mit: Die neue Roadmap liest nur GitHub, die Datei bleibt liegen." });
  }
  ergebnis.quellen.push("Projektdatei der Roadmap");
}

/** Ein Arbeitspaket zu seiner Karte der Roadmap legen (gleiche Kennung, sonst gleicher Titel) oder als eigene Karte aufnehmen. Eine Karte nimmt höchstens ein Paket auf. */
function paketEinfuegen(paket, stelle, ergebnis, { repo, quelle = stelle }) {
  const frei = ergebnis.karten.filter((k) => k.ausRoadmap && !k.mitPaket);
  const amLink = frei.find((k) => k.paket === paket.kennung);
  const vorhanden = amLink ?? frei.find((k) => !k.paket && titelNormal(k.titel) === titelNormal(paket.titel));
  const { kennung, bezug, ...felder } = paket;
  const eigene = { kennung: `paket:${stelle}`, quelle, issue: eigeneNummer(bezug, repo) };
  if (!vorhanden) { ergebnis.karten.push(karte({ ...felder, ...eigene, frueher: [kennung], spalte: paket.erledigt ? "Done" : "Backlog", mitPaket: true })); return; }
  if (!amLink) merken(ergebnis.hinweise, "Ein Arbeitspaket ist nur am gleichen Titel einer Karte der Roadmap zugeordnet; beide werden eine Karte.", paket.titel);
  if (paket.erledigt && !vorhanden.erledigt) merken(ergebnis.hinweise, "Ein Arbeitspaket ist abgeschlossen, die Roadmap führt es noch als offen; die Karte kommt abgeschlossen.", vorhanden.titel);
  if (!paket.erledigt && vorhanden.erledigt) merken(ergebnis.hinweise, "Die Roadmap führt eine Karte als fertig, ihr Arbeitspaket nennt sich noch nicht abgeschlossen; die Karte kommt abgeschlossen.", vorhanden.titel);
  const erledigt = paket.erledigt || vorhanden.erledigt;
  Object.assign(vorhanden, {
    ...eigene, issue: vorhanden.issue ?? eigene.issue, frueher: [vorhanden.kennung, kennung, ...vorhanden.frueher], mitPaket: true,
    problem: paket.problem, intent: paket.intent, goal: paket.goal, scope: paket.scope, auftrag: paket.auftrag, plan: paket.plan.length ? paket.plan : vorhanden.plan,
    erledigt, verworfen: paket.verworfen, spalte: erledigt ? "Done" : vorhanden.spalte, angaben: [...vorhanden.angaben, ...paket.angaben], hinweis: erledigt ? null : paket.hinweis,
  });
}

function paketeLesen(dir, ergebnis, umfeld) {
  if (!isDirectory(dir)) return;
  const pakete = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith("."))) {
    const full = path.join(dir, entry.name);
    const ordner = isDirectory(full);
    const paket = ordner ? ordnerLesen(full, ergebnis.hinweise) : /\.md$/iu.test(entry.name) && istPaketDatei(readText(full) ?? "") ? dateiLesen(full, ergebnis.hinweise) : null;
    if (paket) pakete.push({ paket, stelle: `docs/packages/${entry.name}` });
    else ergebnis.ausgelassen.push({ titel: `docs/packages/${entry.name}`, grund: ordner ? "Ein Ordner unter docs/packages kommt nicht mit, weil weder PACKAGE.md noch KARTE.md noch ein Auftrag in OWNER.md darin steht." : "Eine Datei unter docs/packages kommt nicht mit, weil sie nicht wie ein Arbeitspaket aufgebaut ist (Problem, Goal oder Auftrag)." });
  }
  // Erst die Pakete, auf die die Roadmap verlinkt: Sonst nähme ein gleichnamiges anderes ihnen die Karte weg.
  const verlinkt = new Set(ergebnis.karten.map((k) => k.paket).filter(Boolean));
  for (const { paket, stelle } of [...pakete].sort((a, b) => verlinkt.has(b.paket.kennung) - verlinkt.has(a.paket.kennung))) paketEinfuegen(paket, stelle, ergebnis, umfeld);
  if (pakete.length) ergebnis.quellen.push(`${pakete.length} Arbeitspakete`);
}

/** Eine Aufgabenliste. `name` ist ihr Platz im Projekt; er steht in der Kennung und in der Karte. */
function aufgabenLesen(file, name, ergebnis) {
  const { aufgaben, rest } = listeLesen(readText(file));
  for (const { titel, done, ort, plan, notizen } of aufgaben) {
    if (ergebnis.karten.some((other) => titelNormal(other.titel) === titelNormal(titel))) merken(ergebnis.hinweise, "Eine Aufgabe heißt wie eine andere Karte dieses Imports und wird trotzdem eine eigene; woher sie kommt, steht in der Karte.", ort ? `${titel} (${name}, ${ort})` : `${titel} (${name})`);
    ergebnis.karten.push(karte({
      kennung: `aufgabe:${name}:${schluessel(ort)}:${schluessel(titel)}`, frueher: [...new Set([name, path.basename(file)])].map((datei) => `aufgabe:${datei}:${titelNormal(titel)}`),
      titel, erledigt: done, spalte: done ? "Done" : "Backlog", ort, plan, quelle: name, angaben: notizen ? [{ name: "Notizen", text: notizen }] : [],
    }));
    const offen = plan.filter((punkt) => !punkt.done);
    if (done && offen.length) merken(ergebnis.hinweise, "Eine abgehakte Aufgabe hat noch offene Unterpunkte; die Karte kommt abgeschlossen, die Haken bleiben offen.", titel);
  }
  if (!aufgaben.length) { ergebnis.ausgelassen.push({ titel: name, grund: "Eine Markdown-Datei kommt nicht mit, weil keine Aufgabe mit Haken („- [ ]“) darin steht." }); return; }
  ergebnis.quellen.push(`Aufgabenliste ${name}`);
  if (rest.length) merken(ergebnis.hinweise, "Zeilen einer Aufgabenliste, die zu keiner Aufgabe mit Haken gehören, kommen nicht mit.", `${rest[0].trim()} (${name})`, rest.length);
}

/** Der Name einer Datei in Kennung und Karte: ihr Platz im Projekt, sonst ihr Ordner und Name. So ist es dieselbe Quelle, ob der Import den Ordner oder nur die Datei liest. */
function platzVon(file, ordner) {
  const teile = isInside(file, ordner) ? path.relative(comparable(ordner), comparable(file)).split(path.sep).length : 2;
  return path.resolve(file).split(path.sep).filter(Boolean).slice(-teile).join("/");
}

function einzelneDatei(ctx, file, ergebnis, umfeld) {
  const name = platzVon(file, umfeld.ordner);
  if (/\.json$/iu.test(file)) {
    let daten;
    try { daten = JSON.parse(readText(file)); } catch (error) { throw new HarnessError(`Die Datei ${file} ist kein gültiges JSON: ${error.message.split("\n")[0]}`, "QUELLE_FALSCH"); }
    if (Array.isArray(daten?.cards) && Array.isArray(daten?.lists)) {
      trelloLesen(ctx, daten, file, { ...ergebnis, aufnehmen: (felder) => ergebnis.karten.push(karte(felder)) });
      ergebnis.titel ??= daten.name ?? null;
      ergebnis.quellen.push("Trello-Export");
      return;
    }
    if (Array.isArray(daten?.KARTEN)) { roadmapLesen(file, ergebnis, umfeld); return; }
    throw new HarnessError(`Die Datei ${file} ist weder ein Trello-Export noch eine Projektdatei der Roadmap.`, "QUELLE_FALSCH");
  }
  if (!/\.md$/iu.test(file)) throw new HarnessError(`Aus ${path.basename(file)} kann der Import nicht lesen; möglich sind .json und .md.`, "QUELLE_FALSCH");
  // Eine einzelne PACKAGE.md steht für ihren Ordner; der Auftrag und die Kriterien liegen daneben.
  const ordner = /^(?:PACKAGE|KARTE|OWNER)\.md$/iu.test(path.basename(file)) ? ordnerLesen(path.dirname(file), ergebnis.hinweise) : null;
  if (ordner) paketEinfuegen(ordner, name.includes("/") ? path.posix.dirname(name) : ordner.kennung, ergebnis, umfeld);
  else if (istPaketDatei(readText(file))) paketEinfuegen(dateiLesen(file, ergebnis.hinweise), name, ergebnis, umfeld);
  else { aufgabenLesen(file, name, ergebnis); return; }
  ergebnis.quellen.push("Paketdatei");
}

/** Ein genannter Ordner ohne Projektdatei, Pakete und Listen: seine Markdown- und JSON-Dateien. */
function ordnerDateien(ctx, pfad, ergebnis, umfeld) {
  if (istPaketOrdner(pfad)) { einzelneDatei(ctx, ["PACKAGE.md", "KARTE.md", "OWNER.md"].map((n) => path.join(pfad, n)).find(isFile), ergebnis, umfeld); return; }
  const names = fs.readdirSync(pfad).filter((n) => !n.startsWith(".")).sort();
  for (const name of names.filter((n) => /\.(md|json)$/iu.test(n))) {
    try { einzelneDatei(ctx, path.join(pfad, name), ergebnis, umfeld); } catch (error) { ergebnis.ausgelassen.push({ titel: name, grund: error.message }); }
  }
  const ordner = names.filter((n) => isDirectory(path.join(pfad, n)));
  for (const name of ordner.filter((n) => istPaketOrdner(path.join(pfad, n)))) ordnerDateien(ctx, path.join(pfad, name), ergebnis, umfeld);
  const unter = ordner.filter((n) => !istPaketOrdner(path.join(pfad, n)));
  merken(ergebnis.hinweise, "Unterordner eines genannten Ordners liest der Import nicht; nenne sie oder ihre Dateien einzeln.", unter[0], unter.length);
}

/** Gibt jeder Karte eine eigene Kennung: Stehen an derselben Stelle zwei gleiche Einträge, zählt ihre Reihenfolge. */
function eindeutig(karten) {
  const gezaehlt = new Map();
  for (const k of karten) {
    const mal = (gezaehlt.get(k.kennung) ?? 0) + 1;
    gezaehlt.set(k.kennung, mal);
    if (mal > 1) k.kennung += `:${mal}`;
  }
}

/**
 * Liest alle Quellen eines Ordners oder einer Datei. `repo` (owner/name) sagt, welche Kartennummern zum Projekt gehören, `ordner` ist der Ordner des Projekts.
 * Ein eigener Ordner ohne Projektdatei, Pakete und Listen wird nach seinen Markdown-Dateien gelesen.
 */
export function lesen(ctx, pfad, { repo = null, ordner = pfad, eigenerPfad = false } = {}) {
  if (!fs.existsSync(pfad)) throw new HarnessError(`Den Pfad ${pfad} gibt es nicht.`, "QUELLE_FEHLT");
  const ergebnis = { titel: null, beschreibung: null, phasen: [], meilensteine: [], karten: [], ausgelassen: [], hinweise: [], quellen: [] };
  const umfeld = { repo, ordner };
  if (!isDirectory(pfad)) einzelneDatei(ctx, pfad, ergebnis, umfeld);
  else {
    const datei = projektdateiFinden(pfad);
    if (datei) roadmapLesen(datei, ergebnis, umfeld);
    paketeLesen(path.join(pfad, "docs", "packages"), ergebnis, umfeld);
    for (const name of listen(ctx)) if (isFile(path.join(pfad, name))) aufgabenLesen(path.join(pfad, name), name, ergebnis);
    if (eigenerPfad && !ergebnis.quellen.length) ordnerDateien(ctx, pfad, ergebnis, umfeld);
  }
  eindeutig(ergebnis.karten);
  return ergebnis;
}
