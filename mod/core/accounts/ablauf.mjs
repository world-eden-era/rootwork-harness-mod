// Wann eine Anmeldung abläuft, soweit es in den eigenen Dateien steht: das Alter des Jahres-Zugangs von Claude, ein Zeitfeld in der Datei der Anmeldung (register.json, `ablauf`)
// oder die Frist, die der Dienst beim Anmelden genannt hat (accounts.json). Gelesen werden nur Zeiten, nie ein Zugang. Steht nirgends etwas, sagt der Harness nichts.
import fs from "node:fs";
import path from "node:path";
import { jahresZugangStand } from "./claude-jahreszugang.mjs";
import { lesJsonDatei } from "./einstellungen.mjs";

const TAG_MS = 86_400_000;
const FELD = "ablauf";
const klein = (text) => String(text ?? "").toLowerCase();

/** Eine Zeit aus einer fremden Datei: Sekunden, Millisekunden oder ISO-Text. Rückgabe Millisekunden oder null. */
function zeitAus(wert) {
  const zahl = typeof wert === "number" ? wert : /^\d+$/u.test(String(wert ?? "")) ? Number(wert) : null;
  const zeit = zahl === null ? Date.parse(typeof wert === "string" ? wert : "") : zahl < 1e11 ? zahl * 1000 : zahl;
  return Number.isFinite(zeit) && zeit > 0 ? zeit : null;
}
const feld = (wert, name) => name.split(".").reduce((teil, schluessel) => teil?.[schluessel], wert);

/** Zeitfelder in den Dateien des Programms. `ohne` nennt den Schlüssel zum Erneuern: Liegt er da, verlängert das Programm den Zugang selbst, und die Zeit sagt nichts. */
function ausDateien(cli, ordner) {
  return (cli.ablauf ?? []).map(({ datei, feld: name, ohne, warnTage }) => {
    const { wert } = lesJsonDatei(path.join(ordner, datei));
    return wert && !(ohne && feld(wert, ohne)) ? { bis: zeitAus(feld(wert, name)), warnTage } : null;
  });
}

/** Die Fristen, die der Dienst beim Anmelden genannt hat. Eine zählt nicht mehr, wenn die Anmeldung danach auf anderem Weg ersetzt wurde. */
function ausAnmeldung(cliId, cli, ordner, kontoEintrag) {
  const herkunft = kontoEintrag?.herkunft?.[cliId] ?? [];
  return (kontoEintrag?.[FELD]?.[cliId] ?? []).map(({ name, seit, bis }) => {
    const spaeter = herkunft.some((eintrag) => klein(eintrag.adresse) === klein(name) && Date.parse(eintrag.zeit) > Date.parse(seit));
    let geschrieben = 0;
    // Der Google-Connector schreibt seine Datei bei jeder Erneuerung neu; dort zählt nur die Herkunft.
    if (!cli.google && cli.beleg?.datei) { try { geschrieben = fs.statSync(path.join(ordner, cli.beleg.datei)).mtimeMs; } catch { return null; } }
    if (spaeter || geschrieben > Date.parse(seit)) return null;
    // Ein Zugang, der ohnehin nur wenige Tage gilt, warnt erst im letzten Drittel, sonst stünde die Warnung vom ersten Tag an da.
    return { bis: zeitAus(bis), warnTage: Math.ceil((Date.parse(bis) - Date.parse(seit)) / TAG_MS / 3) };
  });
}

/**
 * Läuft die Anmeldung eines Programms bald ab? Rückgabe { bis (ISO), tage, jahr } oder null; `tage` unter 0 heißt abgelaufen, `jahr` heißt: Es ist der Jahres-Zugang von Claude.
 * Bei mehreren Zugängen zählt der, der zuerst abläuft.
 */
export function baldigerAblauf(cliId, ordner, { register, einstellungen, kontoEintrag = null, jetzt = Date.now() }) {
  const cli = register.clis[cliId];
  const gefunden = [...ausDateien(cli, ordner), ...ausAnmeldung(cliId, cli, ordner, kontoEintrag)].filter((eintrag) => eintrag?.bis)
    .map(({ bis, warnTage }) => ({ bis, tage: Math.floor((bis - jetzt) / TAG_MS), jahr: false, grenze: Math.min(einstellungen.jahreszugangWarnTage, warnTage ?? Infinity) }));
  if (cli.tokendatei?.laeuftTage && einstellungen.jahreszugang !== "aus") {
    const stand = jahresZugangStand(ordner, { register, jetzt });
    if (stand.vorhanden) gefunden.push({ bis: stand.angelegt.getTime() + cli.tokendatei.laeuftTage * TAG_MS, tage: stand.resttage, jahr: true, grenze: einstellungen.jahreszugangWarnTage });
  }
  const erster = gefunden.filter(({ tage, grenze }) => tage <= grenze).sort((a, b) => a.bis - b.bis)[0];
  return erster ? { bis: new Date(erster.bis).toISOString(), tage: erster.tage, jahr: erster.jahr } : null;
}

export const ablaufSatz = (tage) => (tage < 0 ? "ist abgelaufen" : tage === 0 ? "läuft heute ab" : tage === 1 ? "läuft morgen ab" : `läuft in ${tage} Tagen ab`);

/** Hält nach einer Anmeldung fest, wie lange der Dienst sie gelten lässt; nennt er nichts, verschwindet eine frühere Angabe. Ändert das übergebene Register. */
export function ablaufMerken(kontenRegister, konto, cliId, { name, sekunden, seit }) {
  const eintrag = kontenRegister.konten[konto];
  const andere = (eintrag[FELD]?.[cliId] ?? []).filter((alt) => klein(alt.name) !== klein(name));
  const neu = Number(sekunden) > 0 ? [{ name, seit, bis: new Date(Date.parse(seit) + Number(sekunden) * 1000).toISOString() }] : [];
  const { [cliId]: _bisher, ...uebrige } = eintrag[FELD] ?? {};
  const alle = { ...uebrige, ...(andere.length + neu.length ? { [cliId]: [...andere, ...neu] } : {}) };
  if (Object.keys(alle).length) eintrag[FELD] = alle; else delete eintrag[FELD];
  return kontenRegister;
}
