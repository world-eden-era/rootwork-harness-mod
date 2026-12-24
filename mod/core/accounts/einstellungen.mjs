// Konten im Harness-Ordner: die Einstellungen (Block `konten` der Harness-Einstellungen) und das Konten-Register <Konten-Ordner>/accounts.json.
// Außer den Werkzeugen liegt alles im Harness-Ordner, damit mehrere Harnesse nebeneinander laufen. In accounts.json steht nie ein Geheimnis.
import fs from "node:fs";
import path from "node:path";
import { HarnessError } from "../lib/result.mjs";
import { readSettings } from "../lib/settings.mjs";

export const KONTEN_ORDNER_NAME = ".accounts";
export const RUNTIME_ORDNER_NAME = "runtime";
export const KONTEN_REGISTER_DATEI = "accounts.json";
export const MODI = Object.freeze(["uebergang", "strikt"]);
// Orte im Harness-Ordner, die Git nie sehen darf (Konten, Schlüssel, MCP-Einträge mit Pfaden, Laufzeitdaten).
export const GESCHUETZTE_ORTE = Object.freeze([".accounts/", ".secrets/", ".mcp.json", "runtime/"]);

// Vorgaben des Blocks `konten`; die Warnfrist und die Übersicht stehen als `anmeldungWarnTage` und `zugaengeUebersicht` in defaults.mjs.
export const KONTEN_VORGABEN = Object.freeze({
  ordner: KONTEN_ORDNER_NAME, standard: null, modus: "uebergang", bindung: {}, behalte: [], jahreszugang: true, anmeldepruefung: true, anmeldefristMin: 10,
  mcp: { port: 8001, pakete: {} }, alle: { wurzeln: ["user-projects"], tiefe: 3 },
});

export class KontenFehler extends HarnessError {
  constructor(probleme, code = "KONTEN") {
    const liste = Array.isArray(probleme) ? probleme : [String(probleme)];
    super(liste.join("; "), code);
    this.name = "KontenFehler";
    this.probleme = liste;
  }
}

export const istText = (wert) => typeof wert === "string" && wert.trim() !== "";
export const istObjekt = (wert) => wert !== null && typeof wert === "object" && !Array.isArray(wert);

const SLUG = /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u;

/** Prüft und normalisiert den Namen eines Kontos (Ordnername: klein, Ziffern, `-`, `_`). Wirft KontenFehler. */
export function kontoSlug(konto) {
  const text = typeof konto === "string" ? konto.trim().toLowerCase() : "";
  if (!SLUG.test(text)) {
    throw new KontenFehler([`Konto ${JSON.stringify(String(konto ?? ""))}: erlaubt sind 1 bis 40 Zeichen aus Kleinbuchstaben, Ziffern, - und _ (nicht am Anfang oder Ende - oder _), zum Beispiel person oder wee`], "KONTO_NAME");
  }
  return text;
}

// Unter Windows sind das Geräte, keine Ordnernamen.
const GERAETENAME = /^(?:con|prn|aux|nul|com\d|lpt\d)$/u;

/** Eine Kennung aus normaler Eingabe: „Zweites GitHub“ wird zu zweites-github. `sonst` gilt, wenn vom Namen nichts übrig bleibt. */
export function kennungAus(name, sonst, laenge = 40) {
  const klein = String(name ?? "").toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss").normalize("NFKD").replace(/\p{M}/gu, "");
  const kennung = klein.replace(/[^a-z0-9]+/gu, "-").slice(0, laenge).replace(/^-|-$/gu, "") || sonst;
  return GERAETENAME.test(kennung) ? `${kennung}-${sonst}` : kennung;
}

/** Welches Konto ein Mensch meint: die Kennung selbst oder der Name, unter dem er es angelegt hat. Wirft KontenFehler, wenn es keines von beiden ist. */
export function kontoNennen(kontenRegister, eingabe) {
  const gesucht = String(eingabe ?? "").trim().toLowerCase();
  if (SLUG.test(gesucht)) return gesucht;
  return Object.entries(kontenRegister.konten ?? {}).find(([, konto]) => konto.name?.toLowerCase() === gesucht)?.[0] ?? kontoSlug(eingabe);
}

export function lesJsonDatei(datei) {
  let text;
  try { text = fs.readFileSync(datei, "utf8"); } catch { return { text: null, wert: null }; }
  try { return { text, wert: JSON.parse(text.replace(/^\uFEFF/u, "")) }; } catch (fehler) { return { text, wert: null, fehler: fehler.message }; }
}

/** Die Konten-Einstellungen mit allen Vorgaben, in der Form, die die Konten-Module lesen. */
export function kontenEinstellungen(wurzel) {
  const alle = readSettings(wurzel);
  const eigen = istObjekt(alle.konten) ? alle.konten : {};
  const wert = { ...KONTEN_VORGABEN, ...eigen, mcp: { ...KONTEN_VORGABEN.mcp, ...eigen.mcp }, alle: { ...KONTEN_VORGABEN.alle, ...eigen.alle } };
  if (!MODI.includes(wert.modus)) throw new KontenFehler([`Die Einstellung konten.modus muss ${MODI.join(" oder ")} sein.`], "EINSTELLUNGEN");
  const anAus = (schalter) => (schalter === false || schalter === "aus" ? "aus" : "an");
  return {
    dir: wert.ordner,
    standard: wert.standard ? kontoSlug(wert.standard) : "person",
    standardGesetzt: Boolean(wert.standard),
    modus: wert.modus,
    bind: wert.bindung,
    behalte: wert.behalte,
    runtime: { dir: RUNTIME_ORDNER_NAME },
    mcp: wert.mcp,
    alle: wert.alle,
    jahreszugang: anAus(wert.jahreszugang),
    jahreszugangWarnTage: alle.anmeldungWarnTage ?? 30,
    anmeldefristMin: wert.anmeldefristMin,
    anmeldepruefung: anAus(wert.anmeldepruefung),
    uebersicht: anAus(alle.zugaengeUebersicht),
  };
}

// ---- Konten-Register (accounts.json) --------------------------------------------------------------------------------------------------

/** Ein leeres Register (nichts angelegt): kein Konto, Standard und Modus aus den Einstellungen. */
export function leeresKontenRegister() {
  return { schemaVersion: 1, standard: null, modus: null, konten: {}, bindung: null };
}

/** Prüft ein Konten-Register; gibt die Probleme zurück (leer = gültig). Nie ein Geheimnis: unbekannte Schlüssel mit Namen `token`, `secret`, `passwort` sind ein Problem. */
export function kontenRegisterProbleme(register) {
  const probleme = [];
  if (!istObjekt(register)) return ["accounts.json muss ein Objekt sein"];
  if (register.schemaVersion !== 1) probleme.push("schemaVersion muss 1 sein");
  if (register.standard !== undefined && register.standard !== null) { try { kontoSlug(register.standard); } catch (fehler) { probleme.push(`standard: ${fehler.probleme[0]}`); } }
  if (register.modus !== undefined && register.modus !== null && !MODI.includes(register.modus)) probleme.push(`modus muss ${MODI.join(" oder ")} sein`);
  if (!istObjekt(register.konten)) { probleme.push("konten muss ein Objekt sein"); return probleme; }
  const verboten = /token|secret|passw|geheim|apikey|api_key/iu;
  const durchsuche = (wert, pfad) => {
    if (istObjekt(wert)) for (const [name, inhalt] of Object.entries(wert)) { if (verboten.test(name)) probleme.push(`${pfad}.${name}: ein Geheimnis gehört nie in accounts.json`); durchsuche(inhalt, `${pfad}.${name}`); }
  };
  for (const [name, konto] of Object.entries(register.konten)) {
    try { kontoSlug(name); } catch (fehler) { probleme.push(fehler.probleme[0]); continue; }
    if (!istObjekt(konto)) { probleme.push(`konten.${name} muss ein Objekt sein`); continue; }
    if (konto.name !== undefined && !istText(konto.name)) probleme.push(`konten.${name}.name muss ein Text sein`);
    if (konto.art !== undefined && !istText(konto.art)) probleme.push(`konten.${name}.art muss ein Text sein`);
    if (konto.ordner !== undefined && !istText(konto.ordner)) probleme.push(`konten.${name}.ordner muss ein Text sein`);
    if (konto.benutzt !== undefined && (!Array.isArray(konto.benutzt) || konto.benutzt.some((cli) => !istText(cli)))) probleme.push(`konten.${name}.benutzt muss eine Liste von CLI-Namen sein`);
    if (konto.erwartet !== undefined && (!istObjekt(konto.erwartet) || Object.values(konto.erwartet).some((wert) => !istText(wert)))) probleme.push(`konten.${name}.erwartet muss ein Objekt {cli: Kontoname} sein`);
    if (konto.git !== undefined) {
      if (!istObjekt(konto.git)) probleme.push(`konten.${name}.git muss ein Objekt sein`);
      else {
        for (const feld of ["name", "email"]) if (konto.git[feld] !== undefined && (!istText(konto.git[feld]) || /[\r\n]/u.test(konto.git[feld]))) probleme.push(`konten.${name}.git.${feld} muss ein Text in einer Zeile sein`);
        if (konto.git.extra !== undefined && (!istObjekt(konto.git.extra) || Object.values(konto.git.extra).some((wert) => typeof wert !== "string" || /[\r\n]/u.test(wert)))) probleme.push(`konten.${name}.git.extra muss ein Objekt {"abschnitt.schluessel": "wert"} sein`);
      }
    }
    if (konto.altnamen !== undefined) {
      if (!Array.isArray(konto.altnamen)) probleme.push(`konten.${name}.altnamen muss eine Liste von Kontonamen sein`);
      else for (const alter of konto.altnamen) { try { kontoSlug(alter); } catch { probleme.push(`konten.${name}.altnamen: ${JSON.stringify(alter)} ist kein gültiger Kontoname`); } }
    }
    if (konto.mcp !== undefined && !istObjekt(konto.mcp)) probleme.push(`konten.${name}.mcp muss ein Objekt sein`);
    durchsuche(konto, `konten.${name}`);
  }
  return probleme;
}

/** Liest `<Konten-Ordner>/accounts.json`. Fehlt die Datei, kommt das leere Register zurück; eine kaputte Datei wirft KontenFehler (nie überschreiben). */
export function liesKontenRegister(kontenWurzel) {
  const datei = path.join(kontenWurzel, KONTEN_REGISTER_DATEI);
  const gelesen = lesJsonDatei(datei);
  if (gelesen.text === null) return leeresKontenRegister();
  if (gelesen.wert === null) throw new KontenFehler([`${datei} ist kein JSON (${gelesen.fehler ?? "leer"}); die Datei wird nicht überschrieben`], "REGISTER_JSON");
  const probleme = kontenRegisterProbleme(gelesen.wert);
  if (probleme.length) throw new KontenFehler(probleme.map((problem) => `${datei}: ${problem}`), "REGISTER");
  return { ...leeresKontenRegister(), ...gelesen.wert };
}

/** Der Text, der in accounts.json steht: leere Felder (null) werden nicht geschrieben. */
export function kontenRegisterText(register) {
  const sauber = Object.fromEntries(Object.entries(register).filter(([, wert]) => wert !== null && wert !== undefined));
  return `${JSON.stringify(sauber, null, 2)}\n`;
}

/** Schreibt das Register atomar (Temp-Datei daneben, dann umbenennen), nur bei geändertem Inhalt. Prüft es vorher; nichts Ungültiges kommt auf die Platte. Rückgabe: die Datei. */
export function schreibeKontenRegister(kontenWurzel, register) {
  const probleme = kontenRegisterProbleme(register);
  if (probleme.length) throw new KontenFehler(probleme, "REGISTER");
  const datei = path.join(kontenWurzel, KONTEN_REGISTER_DATEI);
  const text = kontenRegisterText(register);
  try { if (fs.readFileSync(datei, "utf8") === text) return datei; } catch { /* neu */ }
  fs.mkdirSync(kontenWurzel, { recursive: true });
  const temp = `${datei}.neu-${process.pid}`;
  try {
    fs.writeFileSync(temp, text);
    fs.renameSync(temp, datei);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return datei;
}

/** Eine Kopie des Registers mit einem Eintrag für das Konto `slug` (ein vorhandener Eintrag bleibt); Standardkonto (`standard`) und Modus werden nur gesetzt, wenn sie noch fehlen. */
export function kontoEintragSichern(kontenRegister, slug, standard = slug) {
  const neu = kontenRegister.schemaVersion ? { ...kontenRegister } : leeresKontenRegister();
  neu.konten = { ...neu.konten, [slug]: { ...(neu.konten?.[slug] ?? {}) } };
  neu.standard ??= standard;
  neu.modus ??= null;
  return neu;
}
