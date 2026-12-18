// Die Werte in $.state. Sie überstehen ein Neuladen des Mods; der Vertrag steht in types/index.d.ts.
// Alle Zugriffe stehen in dieser einen Datei, und jede Funktion ist eine Funktionsdeklaration: `claude plugin validate` liest eine Quelle nur, wenn sie in derselben
// Datei mit `atom` angelegt ist, und folgt `$` über eine Importgrenze nur in Funktionsdeklarationen (Stolperstein des alten Mods). Lesen beim Zeichnen meldet die
// Zeichnung an; geschrieben wird nur aus einem Ereignis oder einem Knopf, nie beim Zeichnen.
import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { ImportArbeit, ProfilArbeit, Reiter, Wahl, Werte } from '../types'
import { AKTUELL, IMPORT_QUELLEN, START_WERTE } from './beispieldaten'

// Ändert sich die Form eines Wertes, wird die Kennung hochgezählt: eine frühere Fassung gespeicherter Werte gilt dann als nicht vorhanden.
// werte-2: Die Zugänge eines Profils sind ein offener Katalog (vorher genau vier), und das Projekt rootwork nimmt das Profil „Firma“.
const werteAtom = atom({ plugin: 'rootwork-harness-mod', key: 'werte' } as const, START_WERTE, { shape: 'werte-2' })
const wahlAtom = atom({ plugin: 'rootwork-harness-mod', key: 'wahl' } as const, { ebene: 'harness', projekt: AKTUELL.projekt, sitzung: AKTUELL.sitzung } as Wahl, { shape: 'wahl-1' })
const aufgeklapptAtom = atom({ plugin: 'rootwork-harness-mod', key: 'aufgeklappt' } as const, {} as Record<string, boolean>, { shape: 'aufgeklappt-1' })
// Der Wechsel des Blinkens: true = die Farbe des Zustands, false = grau. Nur der Takt in puls.ts schreibt ihn.
const pulsAtom = atom({ plugin: 'rootwork-harness-mod', key: 'puls' } as const, true)
const reiterAtom = atom({ plugin: 'rootwork-harness-mod', key: 'reiter' } as const, 'live' as Reiter)
const meldungAtom =atom({ plugin: 'rootwork-harness-mod', key: 'meldung' } as const, null as string | null, { shape: 'meldung-1' })
const profilArbeitAtom = atom({ plugin: 'rootwork-harness-mod', key: 'profilArbeit' } as const, { modus: 'keiner', id: null } as ProfilArbeit, { shape: 'profilarbeit-1' })
const importArbeitAtom = atom({ plugin: 'rootwork-harness-mod', key: 'importArbeit' } as const, { schritt: 'wahl', quelle: IMPORT_QUELLEN[0]?.id ?? '' } as ImportArbeit, { shape: 'importarbeit-1' })

export function leseWerte($: EngineInterface): Promise<Werte> {
  return read($, werteAtom)
}

/** Ändert die Werte; die Funktion bekommt die alten und gibt die neuen zurück. */
export function aendereWerte($: EngineInterface, aendere: (alt: Werte) => Werte): Promise<unknown> {
  return update($, werteAtom, aendere)
}

export function leseWahl($: EngineInterface): Promise<Wahl> {
  return read($, wahlAtom)
}

export function aendereWahl($: EngineInterface, teil: Partial<Wahl>): Promise<unknown> {
  return update($, wahlAtom, alt => ({ ...alt, ...teil }))
}

/** Offen oder zu je Abschnitt und je Karte (nur, was die Person geändert hat). Lesen beim Zeichnen meldet die Zeichnung an. */
export function leseAufgeklappt($: EngineInterface): Promise<Record<string, boolean>> {
  return read($, aufgeklapptAtom)
}

/** Klappt auf oder zu; `standard` gilt, solange die Person es noch nicht angefasst hat. */
export function wechsleAufgeklappt($: EngineInterface, kennung: string, standard: boolean): Promise<unknown> {
  return update($, aufgeklapptAtom, offen => ({ ...offen, [kennung]: !(offen[kennung] ?? standard) }))
}

/** Lesen beim Zeichnen meldet die Zeichnung an: der nächste Wechsel zeichnet sie neu. Nur lesen, wer etwas Laufendes zeichnet. */
export function lesePuls($: EngineInterface): Promise<boolean> {
  return read($, pulsAtom)
}

export function wechslePuls($: EngineInterface): Promise<unknown> {
  return update($, pulsAtom, an => !an)
}

/** Stellt den Wechsel auf „an“ zurück, wenn das Blinken endet; schreibt nur, wenn er „aus“ ist. */
export async function setzePulsAn($: EngineInterface): Promise<unknown> {
  if (await read($, pulsAtom)) return undefined
  return update($, pulsAtom, () => true)
}

export function leseReiter($: EngineInterface): Promise<Reiter> {
  return read($, reiterAtom)
}

export function waehleReiter($: EngineInterface, reiter: Reiter): Promise<unknown> {
  return update($, reiterAtom, () => reiter)
}

export function leseMeldung($: EngineInterface): Promise<string | null> {
  return read($, meldungAtom)
}

export function setzeMeldung($: EngineInterface, text: string | null): Promise<unknown> {
  return update($, meldungAtom, () => text)
}

export function leseProfilArbeit($: EngineInterface): Promise<ProfilArbeit> {
  return read($, profilArbeitAtom)
}

export function setzeProfilArbeit($: EngineInterface, arbeit: ProfilArbeit): Promise<unknown> {
  return update($, profilArbeitAtom, () => arbeit)
}

export function leseImportArbeit($: EngineInterface): Promise<ImportArbeit> {
  return read($, importArbeitAtom)
}

export function setzeImportArbeit($: EngineInterface, arbeit: ImportArbeit): Promise<unknown> {
  return update($, importArbeitAtom, () => arbeit)
}
