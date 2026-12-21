// Die Quellen eines Imports lesen: Projektdatei der Roadmap, Arbeitspakete, Aufgabenlisten, Trello-Export und Markdown-Dateien. Es wird nur gelesen.
// Ergebnis: Phasen, Meilensteine, Beschreibung, Karten einer Form und eine Liste dessen, was nicht übernommen wird, mit Grund.
import fs from "node:fs";
import path from "node:path";
import { isDirectory, isFile, readText } from "../lib/files.mjs";
import { HarnessError } from "../lib/result.mjs";
import { projectsDir } from "../lib/root.mjs";
import { value } from "../lib/settings.mjs";
import { haken, zeilenMitZaun } from "../roadmap/markdown.mjs";
import { projektdateiFinden, projektFehler } from "../roadmap/page.mjs";
import { dateiLesen, istPaketDatei, ordnerLesen } from "./packages.mjs";

const AUFGABENLISTEN = ["TODO.md", "AUFGABEN.md", "docs/TODO.md", "docs/AUFGABEN.md"];
const listen = (ctx) => value(ctx.settings, "import.aufgabenlisten") ?? AUFGABENLISTEN;

/** Titel zum Vergleichen: ohne Zeichen und Vorsatz des Ticketformats, klein, nur Buchstaben und Ziffern. */
export const titelNormal = (titel) => String(titel ?? "").replace(/^[^\p{L}\p{N}[]*\[[^\]]*\]\s*(?:[^:]{1,30}:\s)?/u, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Die Projekte, die zum Importieren zur Wahl stehen: Ordner unter user-projects, die noch nicht importiert sind (unbekannte immer, eingetragene nur mit Quellen). */
export function kandidaten(ctx) {
  const base = projectsDir(ctx.harness);
  const entries = isDirectory(base) ? fs.readdirSync(base, { withFileTypes: true }) : [];
  return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => {
    const ordner = path.join(base, entry.name);
    const arten = [
      projektdateiFinden(ordner) && "Roadmap",
      isDirectory(path.join(ordner, "docs", "packages")) && "Arbeitspakete",
      listen(ctx).some((name) => isFile(path.join(ordner, name))) && "Aufgabenlisten",
    ].filter(Boolean);
    return { id: entry.name, name: entry.name, ordner, arten };
  }).filter((p) => !ctx.settings.projekte[p.id]?.importiert && (!ctx.settings.projekte[p.id] || p.arten.length))
    .sort((a, b) => b.arten.length - a.arten.length || a.id.localeCompare(b.id, "de"));
}

const karte = (felder) => ({ phase: null, spalte: "Backlog", erledigt: false, problem: null, intent: null, goal: null, scope: null, auftrag: null, plan: [], issue: null, url: null, kontext: null, hinweis: null, ...felder });

/** Die Projektdatei der Roadmap. */
function roadmapLesen(datei, ergebnis, repo) {
  let daten;
  try { daten = JSON.parse(readText(datei)); } catch (error) { ergebnis.ausgelassen.push({ titel: "Projektdatei der Roadmap", grund: `nicht lesbar: ${error.message.split("\n")[0]}` }); return; }
  const fehler = projektFehler(daten);
  if (fehler.length) { ergebnis.ausgelassen.push({ titel: "Projektdatei der Roadmap", grund: fehler.slice(0, 3).join("; ") }); return; }
  ergebnis.titel = daten.TITEL;
  ergebnis.beschreibung = daten.BESCHREIBUNG;
  ergebnis.meilensteine = (daten.MEILENSTEINE ?? []).map((m) => ({ name: m.name, datum: m.datum ?? null }));
  const name = new Map(daten.PROJEKTPHASEN.map((ph) => [ph.id, ph.name]));
  ergebnis.phasen = daten.PROJEKTPHASEN.map((ph) => ({ name: ph.name, beginn: ph.beginn, ende: ph.ende, belegt: ph.belegt !== false, meilenstein: ph.meilenstein ?? null, abnahme: ph.abnahme ?? null }));
  for (const k of daten.KARTEN) {
    const kennung = /\/(?:tree|blob)\/[^#?]*?docs\/packages\/([^/#?]+?)(?:\.md)?(?:[/#?]|$)/u.exec(k.url ?? "")?.[1] ?? null;
    const link = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/u.exec(k.url ?? "");
    // Eine Nummer zählt nur, wenn sie zum Repo des Projekts gehört.
    const fremd = link && repo && link[1].toLowerCase() !== repo.toLowerCase();
    const issue = fremd ? null : Number(k.issue ?? link?.[2]) || null;
    ergebnis.karten.push(karte({
      kennung: kennung ?? (issue ? `issue:${issue}` : `roadmap:${titelNormal(k.titel)}`), paket: kennung, titel: k.titel, phase: name.get(k.phase) ?? null, spalte: k.spalte, erledigt: k.spalte === "Done",
      plan: (k.checkliste ?? []).map((item) => ({ text: item.title, done: Boolean(item.done) })), issue, url: k.url ?? null, kontext: k.stand ?? null, quelle: "docs/roadmap/projekt.json",
    }));
  }
  for (const [feld, grund] of [["FRAGEN", "offene Fragen"], ["BELEGE", "Belege"], ["ANSICHTEN", "eigene Ansichten"]]) {
    if (daten[feld]?.length) ergebnis.ausgelassen.push({ titel: `${daten[feld].length} Einträge „${grund}“ aus der Projektdatei`, grund: "Die neue Roadmap liest nur GitHub; die Datei bleibt liegen." });
  }
  ergebnis.quellen.push("Projektdatei der Roadmap");
}

/** Ein Arbeitspaket zur Karte der Roadmap legen (gleiche Kennung) oder als eigene Karte aufnehmen. */
function paketEinfuegen(paket, quelle, ergebnis) {
  const vorhanden = ergebnis.karten.find((k) => k.paket === paket.kennung || titelNormal(k.titel) === titelNormal(paket.titel));
  if (vorhanden) {
    Object.assign(vorhanden, { problem: paket.problem, intent: paket.intent, goal: paket.goal, scope: paket.scope, auftrag: paket.auftrag, plan: paket.plan.length ? paket.plan : vorhanden.plan, hinweis: paket.hinweis, quelle });
    return;
  }
  if (paket.erledigt) { ergebnis.ausgelassen.push({ titel: paket.titel, grund: "Das Arbeitspaket ist abgeschlossen und steht nicht auf der Roadmap." }); return; }
  ergebnis.karten.push(karte({ ...paket, quelle }));
}

function paketeLesen(dir, ergebnis) {
  if (!isDirectory(dir)) return;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const paket = entry.isDirectory() ? ordnerLesen(full) : /\.md$/iu.test(entry.name) && istPaketDatei(readText(full) ?? "") ? dateiLesen(full) : null;
    if (!paket) continue;
    count += 1;
    paketEinfuegen(paket, `docs/packages/${entry.name}`, ergebnis);
  }
  if (count) ergebnis.quellen.push(`${count} Arbeitspakete`);
}

/** Eine Aufgabenliste: jeder Haken der obersten Ebene ist eine Karte, eingerückte Haken darunter sind ihr Plan. */
function aufgabenLesen(file, name, ergebnis) {
  const karten = [];
  let abschnitt = null;
  let current = null;
  for (const { line, inFence } of zeilenMitZaun(readText(file))) {
    if (inFence) continue;
    const head = /^#{1,6}\s+(\S.*)$/u.exec(line);
    if (head) { abschnitt = head[1].trim(); current = null; continue; }
    const [item] = haken(line);
    if (item && (!current || !item.indent)) {
      current = karte({ kennung: `aufgabe:${name}:${titelNormal(item.title)}`, titel: item.title, erledigt: item.done, spalte: item.done ? "Done" : "Backlog", kontext: abschnitt, quelle: name });
      karten.push(current);
    } else if (item) current.plan.push({ text: item.title, done: item.done });
    else if (line.trim() && !/^\s/u.test(line)) current = null;
  }
  for (const k of karten) {
    if (ergebnis.karten.some((other) => titelNormal(other.titel) === titelNormal(k.titel))) continue;
    if (k.erledigt) ergebnis.ausgelassen.push({ titel: k.titel, grund: `In ${name} schon abgehakt.` });
    else ergebnis.karten.push(k);
  }
  if (karten.length) ergebnis.quellen.push(`Aufgabenliste ${name}`);
  else ergebnis.ausgelassen.push({ titel: name, grund: "Keine Aufgaben mit Haken („- [ ]“) in der Datei." });
}

// Listennamen von Trello, die eine Spalte meinen; eigene Zuordnungen stehen unter import.trelloListen.
const TRELLO = { Backlog: ["backlog", "ideen", "offen", "to do", "todo", "to-do"], Ready: ["ready", "bereit", "als nächstes", "next"], Building: ["building", "doing", "in arbeit", "in progress"], QA: ["qa", "test", "testen"], Review: ["review", "prüfung", "abnahme"], Blocked: ["blocked", "blockiert", "wartet"], Done: ["done", "fertig", "erledigt"] };

function trelloLesen(ctx, daten, datei, ergebnis) {
  const eigene = Object.fromEntries(Object.entries(value(ctx.settings, "import.trelloListen") ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const spalteVon = (liste) => eigene[liste.toLowerCase()] ?? Object.keys(TRELLO).find((column) => TRELLO[column].includes(liste.trim().toLowerCase())) ?? null;
  const lists = new Map((daten.lists ?? []).map((list) => [list.id, list]));
  const checklists = [...(daten.checklists ?? [])].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
  for (const card of [...(daten.cards ?? [])].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))) {
    const list = lists.get(card.idList);
    if (card.closed || list?.closed) { ergebnis.ausgelassen.push({ titel: card.name, grund: "In Trello archiviert." }); continue; }
    const spalte = spalteVon(list?.name ?? "");
    ergebnis.karten.push(karte({
      kennung: `trello:${card.id}`, titel: card.name, spalte: spalte ?? "Backlog", erledigt: spalte === "Done", auftrag: card.desc?.trim() || null,
      plan: checklists.filter((c) => c.idCard === card.id).flatMap((c) => [...(c.checkItems ?? [])].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)).map((i) => ({ text: i.name, done: i.state === "complete" }))),
      kontext: spalte ? null : `Trello-Liste „${list?.name ?? "?"}“`, quelle: `Trello-Export ${path.basename(datei)}`,
    }));
  }
  ergebnis.titel ??= daten.name ?? null;
  ergebnis.quellen.push("Trello-Export");
}

function einzelneDatei(ctx, file, ergebnis, repo) {
  if (/\.json$/iu.test(file)) {
    let daten;
    try { daten = JSON.parse(readText(file)); } catch (error) { throw new HarnessError(`Die Datei ${file} ist kein gültiges JSON: ${error.message.split("\n")[0]}`, "QUELLE_FALSCH"); }
    if (Array.isArray(daten?.cards) && Array.isArray(daten?.lists)) return trelloLesen(ctx, daten, file, ergebnis);
    if (Array.isArray(daten?.KARTEN)) return roadmapLesen(file, ergebnis, repo);
    throw new HarnessError(`Die Datei ${file} ist weder ein Trello-Export noch eine Projektdatei der Roadmap.`, "QUELLE_FALSCH");
  }
  if (!/\.md$/iu.test(file)) throw new HarnessError(`Aus ${path.basename(file)} kann der Import nicht lesen; möglich sind .json und .md.`, "QUELLE_FALSCH");
  if (istPaketDatei(readText(file))) { paketEinfuegen(dateiLesen(file), path.basename(file), ergebnis); ergebnis.quellen.push("Paketdatei"); return; }
  return aufgabenLesen(file, path.basename(file), ergebnis);
}

const leer = () => ({ titel: null, beschreibung: null, phasen: [], meilensteine: [], karten: [], ausgelassen: [], quellen: [] });

/**
 * Liest alle Quellen eines Ordners oder einer Datei. `repo` (owner/name) sagt, welche Kartennummern der Roadmap zum Projekt gehören.
 * Ein eigener Ordner ohne Projektdatei, Pakete und Listen wird nach seinen Markdown-Dateien gelesen.
 */
export function lesen(ctx, pfad, { repo = null, eigenerPfad = false } = {}) {
  if (!fs.existsSync(pfad)) throw new HarnessError(`Den Pfad ${pfad} gibt es nicht.`, "QUELLE_FEHLT");
  const ergebnis = leer();
  if (!isDirectory(pfad)) { einzelneDatei(ctx, pfad, ergebnis, repo); return ergebnis; }
  const datei = projektdateiFinden(pfad);
  if (datei) roadmapLesen(datei, ergebnis, repo);
  paketeLesen(path.join(pfad, "docs", "packages"), ergebnis);
  for (const name of listen(ctx)) if (isFile(path.join(pfad, name))) aufgabenLesen(path.join(pfad, name), name, ergebnis);
  if (eigenerPfad && !ergebnis.quellen.length) {
    for (const name of fs.readdirSync(pfad).filter((n) => /\.(md|json)$/iu.test(n)).sort()) {
      try { einzelneDatei(ctx, path.join(pfad, name), ergebnis, repo); } catch (error) { ergebnis.ausgelassen.push({ titel: name, grund: error.message }); }
    }
  }
  return ergebnis;
}
