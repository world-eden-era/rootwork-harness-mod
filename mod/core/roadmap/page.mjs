// Die Roadmap-Seite aus Vorlage und Daten. Übernommen aus sammeln.mjs der Roadmap-Vorlage des alten Harness:
// Datenblock, Prüfung einer Projektdatei, eigene Ansichten, Fundort der Projektdatei. Neu sind die Karte im Wunsch und die Fassung der Seite für den Browser der App.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { COLUMNS } from "../lib/defaults.mjs";
import { HarnessError } from "../lib/result.mjs";

export const BLOCK_ANFANG = '<script type="application/json" id="projekt-daten">';
export const BLOCK_ENDE = "</script>";
export const PROJEKTDATEI = path.join("docs", "roadmap", "projekt.json");

/** Prüft eine Projektdatei gegen den Vertrag der Seite; gibt die Fehler als Sätze zurück. */
export function projektFehler(p) {
  const fehler = [];
  if (!p || typeof p !== "object") return ["kein JSON-Objekt"];
  if (typeof p.ID !== "string" || !/^[a-z0-9][a-z0-9._-]*$/u.test(p.ID)) fehler.push("ID fehlt oder ist kein Repo-Name (Kleinbuchstaben, Ziffern, Punkt, Bindestrich)");
  if (typeof p.TITEL !== "string" || !p.TITEL.trim()) fehler.push("TITEL fehlt");
  if (!Array.isArray(p.BESCHREIBUNG) || p.BESCHREIBUNG.map((b) => b?.titel).join(",") !== "Problem,Intent,Goal,Scope") fehler.push("BESCHREIBUNG braucht genau Problem, Intent, Goal, Scope");
  if (!Array.isArray(p.PROJEKTPHASEN)) fehler.push("PROJEKTPHASEN fehlt");
  if (!Array.isArray(p.KARTEN)) fehler.push("KARTEN fehlt");
  if (!Array.isArray(p.FRAGEN)) fehler.push("FRAGEN fehlt");
  const phasen = new Set((p.PROJEKTPHASEN ?? []).map((ph) => ph?.id));
  for (const ph of p.PROJEKTPHASEN ?? []) {
    if (!ph?.id || !ph?.name) fehler.push("eine Projektphase ohne id oder name");
    else if (!/^\d{4}-\d{2}-\d{2}$/u.test(ph.beginn ?? "") || !/^\d{4}-\d{2}-\d{2}$/u.test(ph.ende ?? "")) fehler.push(`Projektphase „${ph.name}“: beginn und ende als JJJJ-MM-TT`);
    if (ph?.meilenstein && !(p.MEILENSTEINE ?? []).some((m) => m?.name === ph.meilenstein)) fehler.push(`Projektphase „${ph?.name}“: Meilenstein „${ph.meilenstein}“ steht nicht in MEILENSTEINE`);
  }
  (p.KARTEN ?? []).forEach((k, i) => {
    if (!phasen.has(k?.phase)) fehler.push(`Karte ${i + 1} „${k?.titel ?? ""}“: phase „${k?.phase}“ steht nicht in PROJEKTPHASEN`);
    if (!COLUMNS.includes(k?.spalte)) fehler.push(`Karte ${i + 1} „${k?.titel ?? ""}“: spalte muss eine von ${COLUMNS.join(", ")} sein`);
  });
  return fehler;
}

/** Eigene Ansichten eines Projekts aus docs/roadmap/; ein Fehler trifft nur diese Ansicht. */
export function ansichtenLesen(p, datei) {
  const ordner = path.dirname(path.resolve(datei));
  const bericht = [];
  const skripte = [];
  const ansichten = [];
  const lies = (rel) => {
    const ziel = path.resolve(ordner, String(rel));
    if (!ziel.startsWith(ordner + path.sep)) throw new Error(`${rel} liegt nicht unter docs/roadmap/`);
    return fs.readFileSync(ziel, "utf8");
  };
  for (const a of Array.isArray(p.ANSICHTEN) ? p.ANSICHTEN : []) {
    const name = `${p.ID}, Ansicht „${a?.titel ?? a?.id ?? ""}“`;
    if (!/^[a-z0-9][a-z0-9-]*$/u.test(a?.id ?? "") || a.id === "board" || !a?.titel || ansichten.some((x) => x.id === a.id)) { bericht.push(`Ansicht fehlerhaft: ${name}: id (Kleinbuchstaben, Ziffern, Bindestrich, einmalig, nicht „board“) und titel angeben`); continue; }
    const eintrag = { id: a.id, titel: a.titel };
    try {
      if (a.daten !== undefined) eintrag.daten = typeof a.daten === "string" ? JSON.parse(lies(a.daten)) : a.daten;
      const code = lies(a.code);
      new vm.Script(`(function(ansicht){${code}\n})`, { filename: String(a.code) });
      const sicher = code.replace(/<\/script/giu, "<\\/script").replace(/<!--/gu, "<\\!--");
      skripte.push(`<script>(function(ansicht){${sicher}\n})(function(a){(window.__RW_ANSICHTEN__=window.__RW_ANSICHTEN__||[]).push(Object.assign({},a,{projekt:${JSON.stringify(p.ID)},id:${JSON.stringify(a.id)}}));});</script>`);
    } catch (e) { bericht.push(`Ansicht fehlerhaft: ${name}: ${String(e?.message ?? e).split("\n")[0]}`); }
    ansichten.push(eintrag);
  }
  return { ansichten, skripte, bericht };
}

/** Die ID eines Projekts auf der Seite: wie der Ordner, klein, nur Zeichen eines Repo-Namens. */
export const seitenId = (id) => id.toLowerCase().replace(/[^a-z0-9._-]/gu, "-").replace(/^[^a-z0-9]+/u, "") || "projekt";

/**
 * Die Seite öffnet gleich beim gewünschten Projekt und, wenn genannt, bei der Karte; der Wunsch steht in der Adresse: „…#<Projekt-ID>“ oder „…#<Projekt-ID>/<Nummer der Karte auf GitHub>“.
 * Gewählt wird mit einem Klick auf den Projektknopf; die Karte öffnet die Eingabetaste auf ihrem Feld im Board. Das Board zählt seine Karten durch: Ihr Feld heißt nach dem Platz in KARTEN, nicht
 * nach der Nummer auf GitHub. Gibt es die Karte dort nicht, bleibt das Board offen. Das Feld steht schon da, bevor die Seite Tasten annimmt; darum wird gedrückt, bis die Karte wirklich offen ist.
 */
export const PROJEKT_WAHL = `<script data-projekt-wahl>
(function () {
  var norm = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9-]/g, "-"); };
  var spaeter = function (versuch, ende, pause) { if (Date.now() < ende) setTimeout(versuch, pause || 100); };
  var oeffne = function (projekt, karte) {
    var platz = projekt.KARTEN.findIndex(function (k) { return k.issue === Number(karte); }) + 1;
    if (!platz) return;
    var ende = Date.now() + 15000, offen = false;
    (function versuch() {
      var schon = offen;
      offen = !!document.querySelector('[role="dialog"][aria-modal="true"]');
      if (offen) return schon || spaeter(versuch, ende);
      var feld = document.querySelector('[data-kanban-card="' + projekt.ID + ':karte-' + platz + '"]');
      if (!feld) return spaeter(versuch, ende);
      feld.focus();
      feld.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
      spaeter(versuch, ende, 400);
    })();
  };
  var waehle = function (name, karte) {
    if (!name) return;
    var daten = JSON.parse(document.getElementById("projekt-daten").textContent);
    // Erst die genaue Kennung: „wee.org“ und „wee-org“ sind zwei Projekte.
    var gleich = function (form) { return daten.PROJEKTE.filter(function (p) { return form(p.ID) === form(name); })[0]; };
    var projekt = gleich(String) || gleich(function (s) { return String(s).toLowerCase(); }) || gleich(norm);
    if (!projekt) return;
    var ende = Date.now() + 15000;
    (function versuch() {
      var knoepfe = document.querySelectorAll('[role="group"][aria-label="Projekte"] button');
      for (var i = 0; i < knoepfe.length; i++) {
        var titel = knoepfe[i].querySelector("span span");
        if (titel && titel.textContent === projekt.TITEL) { knoepfe[i].click(); if (karte) oeffne(projekt, karte); return; }
      }
      spaeter(versuch, ende);
    })();
  };
  // Eine Adresse zählt einmal: Wer sie beim Laden setzt, löst sonst beide Ereignisse aus.
  var gewaehlt = "";
  var ausAdresse = function () {
    if (location.hash === gewaehlt) return;
    gewaehlt = location.hash;
    var teile = decodeURIComponent(location.hash.slice(1)).split("/");
    waehle(teile[0], teile[1]);
  };
  addEventListener("DOMContentLoaded", ausAdresse);
  addEventListener("hashchange", ausAdresse);
})();
</script>`;

/** Setzt den Datenblock und dahinter die Projektwahl und die Skripte der eigenen Ansichten in die Vorlage; der Code darunter bleibt, wie er ist. */
export function blockEinsetzen(seite, daten, skripte = []) {
  // Eine Vorlage, die schon eine ältere Projektwahl trägt, bekommt an ihrer Stelle die aktuelle.
  const ohne = seite.replace(/\n?<script data-projekt-wahl>[\s\S]*?<\/script>/u, "");
  const a = ohne.indexOf(BLOCK_ANFANG);
  const e = a < 0 ? -1 : ohne.indexOf(BLOCK_ENDE, a);
  if (a < 0 || e < 0) throw new HarnessError("Die Vorlage der Roadmap hat keinen Datenblock „projekt-daten“.", "VORLAGE_FALSCH");
  // Titel und Haken kommen von GitHub: Weder „</script>“ noch ein HTML-Kommentar darf den Datenblock verlassen.
  const block = JSON.stringify(daten, null, 2).replace(/<\//gu, "<\\/").replace(/<!--/gu, "\\u003c!--");
  const ende = e + BLOCK_ENDE.length;
  return `${ohne.slice(0, a)}${BLOCK_ANFANG}\n${block}\n${BLOCK_ENDE}${[PROJEKT_WAHL, ...skripte].map((s) => `\n${s}`).join("")}${ohne.slice(ende)}`;
}

/** Der Datenblock einer gebauten Seite oder null. */
export function blockLesen(seite) {
  const a = seite.indexOf(BLOCK_ANFANG);
  if (a < 0) return null;
  try { return JSON.parse(seite.slice(a + BLOCK_ANFANG.length, seite.indexOf(BLOCK_ENDE, a))); } catch { return null; }
}

/**
 * Macht aus der Seite eine Datei für den Browser der App. Dort läuft sie nicht in einem sicheren Umfeld: `crypto.randomUUID` fehlt, und ohne Ersatz bleibt sie leer. `ziel` ist „<Projekt-ID>[/<Nummer>]“,
 * `hinweis` der Satz ganz oben. Die Werte kommen als JSON ins Skript; ohne „<“ darin kann keiner es verlassen.
 */
export function ansichtEinsetzen(seite, { ziel, hinweis }) {
  const sicher = (wert) => JSON.stringify(wert).replace(/</gu, "\\u003c");
  const skript = `<script data-ansicht>
if (!crypto.randomUUID) crypto.randomUUID = function () {
  var b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return Array.from(b, function (x, i) { return ([4, 6, 8, 10].indexOf(i) < 0 ? "" : "-") + x.toString(16).padStart(2, "0"); }).join("");
};
(function (ziel, hinweis) {
  if (ziel) location.hash = "#" + ziel;
  addEventListener("DOMContentLoaded", function () {
    var zeile = document.createElement("p");
    zeile.textContent = hinweis;
    // Fest am oberen Rand: Auch über einer geöffneten Karte, in der man schreiben kann, steht, dass hier nichts gespeichert wird.
    zeile.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none;margin:0;padding:3px 12px;font:12px/18px system-ui,sans-serif;text-align:center;color:#57534e;background:#fafaf9";
    document.body.style.paddingTop = "24px";
    document.body.prepend(zeile);
  });
})(${sicher(ziel)}, ${sicher(hinweis)});
</script>`;
  const stelle = [/<meta charset="utf-8">/iu, /<head[^>]*>/iu, /<!doctype[^>]*>/iu].map((muster) => muster.exec(seite)).find(Boolean);
  const an = stelle ? stelle.index + stelle[0].length : 0;
  return `${seite.slice(0, an)}${skript}${seite.slice(an)}`;
}

/** Sortierwert von GELESEN („11.12.2026, 14:30 Uhr“), damit die zuletzt gelesene Fassung gewinnt. */
function gelesenWert(datei) {
  try {
    const m = /(\d{2})\.(\d{2})\.(\d{4})(?:, (\d{2}:\d{2}))?/u.exec(JSON.parse(fs.readFileSync(datei, "utf8")).GELESEN ?? "");
    return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4] ?? "00:00"}` : "";
  } catch { return ""; }
}

/** Die Projektdatei eines Projekts: die im Hauptordner; fehlt sie dort (sie liegt noch auf einem Zweig), die zuletzt gelesene aus .claude/worktrees/*. */
export function projektdateiFinden(projekt) {
  const haupt = path.join(projekt, PROJEKTDATEI);
  if (fs.existsSync(haupt)) return haupt;
  const ordner = path.join(projekt, ".claude", "worktrees");
  if (!fs.existsSync(ordner)) return null;
  return fs.readdirSync(ordner).map((name) => path.join(ordner, name, PROJEKTDATEI)).filter((f) => fs.existsSync(f))
    .map((datei) => ({ datei, wert: gelesenWert(datei) })).sort((a, b) => b.wert.localeCompare(a.wert) || a.datei.localeCompare(b.datei))[0]?.datei ?? null;
}
