// Orte im Harness-Ordner: Konten-Ordner, Ordner je CLI und Laufzeit-Ordner.
//
//   <Harness>/.accounts/<Konto>/<cli>/   Anmeldung eines CLI für ein Konto (Ordner = Unterordner aus register.json)
//   <Harness>/runtime/                   Laufzeit
// Der Konten-Ordner ist einstellbar (konten.ordner, siehe einstellungen.mjs); die Vorgabe liegt im Harness-Ordner.

import path from "node:path";
import {
  KontenFehler, KONTEN_ORDNER_NAME, RUNTIME_ORDNER_NAME, istText, kontenEinstellungen, kontoSlug, liesKontenRegister,
} from "./einstellungen.mjs";

/** Löst einen Pfad aus einer Einstellung auf: `%HARNESS%` und ein relativer Pfad beziehen sich auf die Wurzel; ein absoluter Pfad bleibt. */
export function imHarnessAufloesen(wurzel, text) {
  const roh = String(text ?? "").trim();
  const ersetzt = roh.replace(/%HARNESS%/giu, path.resolve(wurzel));
  return path.isAbsolute(ersetzt) ? path.resolve(ersetzt) : path.resolve(wurzel, ersetzt);
}

/** Liegt `pfad` in `ordner` (oder ist er selbst)? Unter Windows ohne Beachtung der Groß- und Kleinschreibung. */
export function liegtInnerhalb(pfad, ordner, plattform = process.platform) {
  const falte = (wert) => (plattform === "win32" ? path.resolve(wert).toLowerCase() : path.resolve(wert));
  const relativ = path.relative(falte(ordner), falte(pfad));
  return relativ === "" || (!relativ.startsWith("..") && !path.isAbsolute(relativ));
}

/** Der Konten-Ordner des Harness (Standard `<Wurzel>/.accounts`, Einstellung `konten.ordner`). */
export function kontenWurzel(wurzel, einstellungen = kontenEinstellungen(wurzel)) {
  return imHarnessAufloesen(wurzel, einstellungen.dir);
}

/**
 * Der Ordner eines Kontos: `konten.<Konto>.ordner` im Register, sonst `<Konten-Ordner>/<Konto>`. Ein Ort für alle Anmeldungen: es gibt keinen zweiten Ordner,
 * der danach gilt. Ein Konto, das es nirgends gibt, bekommt den Ort unter dem Konten-Ordner (angelegt wird er erst beim Anmelden oder Binden).
 */
export function kontenOrdner(wurzel, konto, { einstellungen, register } = {}) {
  const slug = kontoSlug(konto);
  const einst = einstellungen ?? kontenEinstellungen(wurzel);
  const basis = kontenWurzel(wurzel, einst);
  const reg = register ?? liesKontenRegister(basis);
  const ausdruecklich = reg.konten?.[slug]?.ordner;
  if (istText(ausdruecklich)) return imHarnessAufloesen(wurzel, ausdruecklich);
  return path.join(basis, slug);
}

/** Der Ordner eines CLI im Konten-Ordner: `<Konto>/<unterordner aus register.json>`. */
export function cliOrdner(kontoOrdner, cliEintrag) {
  if (!cliEintrag || !istText(cliEintrag.unterordner)) throw new KontenFehler(["das CLI hat im Register keinen Unterordner"], "REGISTER");
  return path.join(kontoOrdner, cliEintrag.unterordner);
}

/** Der Laufzeit-Ordner (`<Wurzel>/runtime`). */
export function runtimeOrdner(wurzel, einstellungen = kontenEinstellungen(wurzel)) {
  return imHarnessAufloesen(wurzel, einstellungen.runtime?.dir ?? RUNTIME_ORDNER_NAME);
}

export { KONTEN_ORDNER_NAME };
