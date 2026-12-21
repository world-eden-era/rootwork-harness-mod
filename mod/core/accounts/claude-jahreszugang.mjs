// Claude-Jahres-Zugang (`claude setup-token`): ein Jahr gültig, für Aufrufe ohne Bedienung (`claude -p`). Er liegt nur als Datei im Claude-Ordner des Kontos,
// angelegt vom Menschen an einem echten Terminal; kein Befehl gibt ihn aus. Aufrufe mit Bedienung bekommen ihn nie, weil es damit keine Fernsteuerung gibt.

import fs from "node:fs";
import path from "node:path";
import { tokenAusDatei, variableEntfernen } from "./env.mjs";
import { liesRegister } from "./register.mjs";

const FORM = /^[A-Za-z0-9_-]{20,}$/u;
const TAG_MS = 86_400_000;
const PROBE = Object.freeze(["-p", "Antworte nur: ok", "--model", "haiku", "--max-turns", "1", "--setting-sources", "", "--tools", "", "--output-format", "text"]);

export function zugangDatei(claudeOrdner, register = liesRegister()) {
  return path.join(claudeOrdner, register.clis.claude.tokendatei.datei);
}

/** Setzt den Jahres-Zugang aus `claudeOrdner` in `umgebung`, wenn dort einer liegt. Rückgabe: true, wenn er gesetzt ist. */
export function jahresZugangSetzen(umgebung, claudeOrdner, { register = liesRegister(), plattform = process.platform } = {}) {
  if (typeof claudeOrdner !== "string" || claudeOrdner.trim() === "") return false;
  const { variable } = register.clis.claude.tokendatei;
  const wert = tokenAusDatei(zugangDatei(claudeOrdner, register), variable);
  if (!wert) return false;
  variableEntfernen(umgebung, variable, plattform);
  umgebung[variable] = wert;
  return true;
}

/** Wie lange der Jahres-Zugang noch gilt, gemessen am Alter seiner Datei (der Wert wird nicht gelesen): { vorhanden, angelegt, resttage }. */
export function jahresZugangStand(claudeOrdner, { register = liesRegister(), jetzt = Date.now() } = {}) {
  let angelegt;
  try { angelegt = fs.statSync(zugangDatei(claudeOrdner, register)).mtimeMs; } catch { return { vorhanden: false, angelegt: null, resttage: null }; }
  const resttage = Math.floor(register.clis.claude.tokendatei.laeuftTage - (jetzt - angelegt) / TAG_MS);
  return { vorhanden: true, angelegt: new Date(angelegt), resttage };
}

const STEUERFOLGEN = /\u001b\[[0-9;?]*[ -/]*[@-~]/gu;
// So lange bleibt es nach einem Enter still, bis es als Abschluss gilt: Manche Konsolen liefern einen umgebrochenen Wert zeilenweise, dann kommt der Umbruch
// für sich allein an und der Rest gleich danach.
const RUHE_NACH_ENTER_MS = 300;

/**
 * Fragt einen Wert ab, ohne ihn zu zeigen. Er darf mit Zeilenumbrüchen eingefügt werden (ein schmales Terminal bricht ihn beim Kopieren um): Fertig ist erst
 * ein Enter für sich allein, nach dem nichts mehr kommt. Nach jedem Einfügen steht da, wie viele Zeichen angekommen sind. Leerzeichen und Umbrüche fallen weg; Strg+C bricht ab.
 */
export function verdecktFragen(text, { eingabe = process.stdin, ausgabe = process.stdout } = {}) {
  return new Promise((aufloesen, ablehnen) => {
    let wert = "";
    let abschluss;
    const ende = (fertig) => {
      eingabe.off("data", daten);
      eingabe.setRawMode?.(false);
      eingabe.pause();
      ausgabe.write("\n");
      fertig();
    };
    const daten = (stueck) => {
      clearTimeout(abschluss);
      const roh = String(stueck).replace(STEUERFOLGEN, "");
      if (roh.includes("\u0003")) { ende(() => ablehnen(new Error("abgebrochen"))); return; }
      if (/^[\r\n]+$/u.test(roh)) { if (wert) abschluss = setTimeout(() => ende(() => aufloesen(wert)), RUHE_NACH_ENTER_MS); return; }
      wert = roh === "\u007f" || roh === "\b" ? wert.slice(0, -1) : wert + roh.replace(/\s/gu, "");
      ausgabe.write(`\r${wert.length} Zeichen angekommen; mit Enter bestätigen. `);
    };
    ausgabe.write(`${text}\n`);
    eingabe.setRawMode?.(true);
    eingabe.setEncoding?.("utf8");
    eingabe.on("data", daten);
    eingabe.resume();
  });
}

/**
 * Legt den Jahres-Zugang an: startet `claude setup-token` (der Mensch bestätigt im Browser), nimmt den angezeigten Wert verdeckt entgegen, prüft ihn mit einem
 * kleinen Aufruf und schreibt ihn erst dann in den Claude-Ordner des Kontos (ein früherer Jahres-Zugang wird ersetzt).
 * `claude(argumente, { env, stdio })` startet das Programm und gibt { status } zurück; `frage(text)` liefert die Eingabe.
 * Rückgabe { ok, grund, datei }. Der Wert steht in keinem Grund.
 */
export async function jahresZugangAnlegen({ claudeOrdner, umgebung, terminal, claude, frage = verdecktFragen, register = liesRegister(), plattform = process.platform }) {
  const datei = zugangDatei(claudeOrdner, register);
  const nein = (grund) => ({ ok: false, grund, datei });
  if (!terminal) return nein("Der Jahres-Zugang wird nur von einem Menschen an einem echten Terminal angelegt; hier ist keines. Nichts wurde gespeichert.");
  fs.mkdirSync(claudeOrdner, { recursive: true });
  const { variable } = register.clis.claude.tokendatei;
  const ohneZugang = { ...umgebung };
  variableEntfernen(ohneZugang, variable, plattform);
  if (claude(["setup-token"], { env: ohneZugang, stdio: "inherit" }).status !== 0) return nein("claude setup-token wurde nicht abgeschlossen. Nichts wurde gespeichert.");
  let wert;
  try { wert = String(await frage("Den oben angezeigten Zugang hier einfügen, dann Enter (er bleibt unsichtbar):")).trim(); }
  catch { return nein("Abgebrochen. Nichts wurde gespeichert."); }
  if (!FORM.test(wert)) return nein(`Die Eingabe sieht nicht nach dem Zugang aus (${wert.length} Zeichen angekommen). Nichts wurde gespeichert.`);
  const probe = claude([...PROBE], { env: { ...ohneZugang, [variable]: wert }, stdio: "pipe", encoding: "utf8" });
  if (probe.status !== 0) {
    // Die letzte Meldung von Claude als Grund, nie mit dem Wert.
    const meldung = `${probe.stderr ?? ""}\n${probe.stdout ?? ""}`.split(/\r?\n/u).map((z) => z.split(wert).join("***").trim()).filter(Boolean).pop();
    return nein(`Claude nimmt diesen Zugang nicht an (Probeaufruf gescheitert, ${wert.length} Zeichen angekommen)${meldung ? `: ${meldung.slice(0, 200)}` : ""}. Nichts wurde gespeichert.`);
  }
  const neben = `${datei}.neu`;
  fs.writeFileSync(neben, `${variable}=${wert}\n`, { encoding: "utf8", ...(plattform === "win32" ? {} : { mode: 0o600 }) });
  fs.renameSync(neben, datei);
  return { ok: true, grund: null, datei };
}
