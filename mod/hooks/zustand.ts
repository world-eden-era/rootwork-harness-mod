// Die Werte in $.state. Sie überstehen ein Neuladen des Mods; der Vertrag steht in types/index.d.ts.
// Alle Zugriffe stehen in dieser einen Datei, und jede Funktion ist eine Funktionsdeklaration: `claude plugin validate` liest eine Quelle nur, wenn sie in derselben
// Datei mit `atom` angelegt ist, und folgt `$` über eine Importgrenze nur in Funktionsdeklarationen (Stolperstein des alten Mods). Lesen beim Zeichnen meldet die
// Zeichnung an; geschrieben wird nur aus einem Ereignis oder einem Knopf, nie beim Zeichnen.
import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { ImportArbeit, KartenStand, Lauf, Lokal, ProfilArbeit, Reiter, SperreWartet, Wahl } from '../types'

// Ändert sich die Form eines Wertes, wird die Kennung hochgezählt: eine frühere Fassung gespeicherter Werte gilt dann als nicht vorhanden.
const lokalAtom = atom({ plugin: 'rootwork-harness', key: 'lokal' } as const, null as Lokal | null, { shape: 'lokal-1' })
const kartenAtom = atom({ plugin: 'rootwork-harness', key: 'karten' } as const, null as KartenStand | null, { shape: 'karten-1' })
const wahlAtom = atom({ plugin: 'rootwork-harness', key: 'wahl' } as const, { ebene: 'harness', projekt: '', sitzung: '' } as Wahl, { shape: 'wahl-2' })
// Je Projekt, ob es ein Board hat; ein Projekt ohne Eintrag ist noch nicht nachgesehen.
const boardsAtom = atom({ plugin: 'rootwork-harness', key: 'boards' } as const, {} as Record<string, boolean>)
// Je Projekt der Satz, ob beim Hochladen eines Zweigs Prüfläufe starten.
const zweigeSaetzeAtom = atom({ plugin: 'rootwork-harness', key: 'zweigeSaetze' } as const, {} as Record<string, string>)
// Der Wechsel des Blinkens: true = die Farbe des Zustands, false = grau. Nur der Takt in puls.ts schreibt ihn.
const pulsAtom = atom({ plugin: 'rootwork-harness', key: 'puls' } as const, true)
const reiterAtom = atom({ plugin: 'rootwork-harness', key: 'reiter' } as const, 'live' as Reiter)
const meldungAtom = atom({ plugin: 'rootwork-harness', key: 'meldung' } as const, null as string | null, { shape: 'meldung-1' })
const profilArbeitAtom = atom({ plugin: 'rootwork-harness', key: 'profilArbeit' } as const, { modus: 'keiner', id: null } as ProfilArbeit, { shape: 'profilarbeit-1' })
const importArbeitAtom = atom({ plugin: 'rootwork-harness', key: 'importArbeit' } as const, { schritt: 'wahl', quelle: '', pfad: '', vorschau: null, ergebnis: null } as ImportArbeit, { shape: 'importarbeit-2' })
const sperreWartetAtom = atom({ plugin: 'rootwork-harness', key: 'sperreWartet' } as const, null as SperreWartet, { shape: 'sperrewartet-1' })
const laufAtom = atom({ plugin: 'rootwork-harness', key: 'lauf' } as const, null as Lauf, { shape: 'lauf-1' })

export function leseLokal($: EngineInterface): Promise<Lokal | null> {
  return read($, lokalAtom)
}

/** Ersetzt den Stand; die Importquellen bleiben, wenn der neue sie nicht mitgelesen hat. */
export function setzeLokal($: EngineInterface, neu: Lokal): Promise<unknown> {
  return update($, lokalAtom, alt => ({ ...neu, quellen: neu.quellen ?? alt?.quellen ?? null }))
}

export function leseKarten($: EngineInterface): Promise<KartenStand | null> {
  return read($, kartenAtom)
}

export function setzeKarten($: EngineInterface, neu: KartenStand): Promise<unknown> {
  return update($, kartenAtom, () => neu)
}

export function leseBoards($: EngineInterface): Promise<Record<string, boolean>> {
  return read($, boardsAtom)
}

export function setzeBoard($: EngineInterface, projekt: string, hatBoard: boolean): Promise<unknown> {
  return update($, boardsAtom, alt => ({ ...alt, [projekt]: hatBoard }))
}

export function leseZweigeSaetze($: EngineInterface): Promise<Record<string, string>> {
  return read($, zweigeSaetzeAtom)
}

export function setzeZweigeSatz($: EngineInterface, projekt: string, satz: string): Promise<unknown> {
  return update($, zweigeSaetzeAtom, alt => ({ ...alt, [projekt]: satz }))
}

export function leseWahl($: EngineInterface): Promise<Wahl> {
  return read($, wahlAtom)
}

export function aendereWahl($: EngineInterface, teil: Partial<Wahl>): Promise<unknown> {
  return update($, wahlAtom, alt => ({ ...alt, ...teil }))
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

export function setzeReiter($: EngineInterface, reiter: Reiter): Promise<unknown> {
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

export function aendereImportArbeit($: EngineInterface, teil: Partial<ImportArbeit>): Promise<unknown> {
  return update($, importArbeitAtom, alt => ({ ...alt, ...teil }))
}

export function leseSperreWartet($: EngineInterface): Promise<SperreWartet> {
  return read($, sperreWartetAtom)
}

export function setzeSperreWartet($: EngineInterface, wartet: SperreWartet): Promise<unknown> {
  return update($, sperreWartetAtom, () => wartet)
}

export function leseLauf($: EngineInterface): Promise<Lauf> {
  return read($, laufAtom)
}

export function setzeLauf($: EngineInterface, lauf: Lauf): Promise<unknown> {
  return update($, laufAtom, () => lauf)
}
