// Die Werte in $.state. Sie überstehen ein Neuladen des Mods; der Vertrag steht in types/index.d.ts.
// Alle Zugriffe stehen in dieser einen Datei, und jede Funktion ist eine Funktionsdeklaration: `claude plugin validate` liest eine Quelle nur, wenn sie in derselben
// Datei mit `atom` angelegt ist, und folgt `$` über eine Importgrenze nur in Funktionsdeklarationen (Stolperstein des alten Mods). Lesen beim Zeichnen meldet die
// Zeichnung an; geschrieben wird nur aus einem Ereignis oder einem Knopf, nie beim Zeichnen.
import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { FeldFehler, ImportArbeit, KartenStand, Lauf, ListenAnsicht, Lokal, Oeffnung, ProfilArbeit, Reiter, SperreWartet, StartArbeit, Wahl } from '../types'

// Ändert sich die Form eines Wertes, wird die Kennung hochgezählt: eine frühere Fassung gespeicherter Werte gilt dann als nicht vorhanden.
const lokalAtom = atom({ plugin: 'rootwork-harness', key: 'lokal' } as const, null as Lokal | null, { shape: 'lokal-2' })
const kartenAtom = atom({ plugin: 'rootwork-harness', key: 'karten' } as const, null as KartenStand | null, { shape: 'karten-2' })
const wahlAtom = atom({ plugin: 'rootwork-harness', key: 'wahl' } as const, { ebene: 'profil', projekt: '', sitzung: '', profil: '' } as Wahl, { shape: 'wahl-3' })
// Je Projekt, ob es ein Board hat; ein Projekt ohne Eintrag ist noch nicht nachgesehen.
const boardsAtom = atom({ plugin: 'rootwork-harness', key: 'boards' } as const, {} as Record<string, boolean>)
// Je Projekt der Satz, ob beim Hochladen eines Zweigs Prüfläufe starten.
const zweigeSaetzeAtom = atom({ plugin: 'rootwork-harness', key: 'zweigeSaetze' } as const, {} as Record<string, string>)
// Der Wechsel des Blinkens: true = die Farbe des Zustands, false = grau. Nur der Takt in puls.ts schreibt ihn.
const pulsAtom = atom({ plugin: 'rootwork-harness', key: 'puls' } as const, true)
const reiterAtom = atom({ plugin: 'rootwork-harness', key: 'reiter' } as const, 'live' as Reiter)
const meldungAtom = atom({ plugin: 'rootwork-harness', key: 'meldung' } as const, null as string | null, { shape: 'meldung-1' })
const oeffnungAtom = atom({ plugin: 'rootwork-harness', key: 'oeffnung' } as const, null as Oeffnung, { shape: 'oeffnung-1' })
const profilArbeitAtom = atom({ plugin: 'rootwork-harness', key: 'profilArbeit' } as const, { modus: 'keiner', id: null } as ProfilArbeit, { shape: 'profilarbeit-1' })
const importArbeitAtom = atom({ plugin: 'rootwork-harness', key: 'importArbeit' } as const, { schritt: 'wahl', quelle: '', vorschau: null, ergebnis: null } as ImportArbeit, { shape: 'importarbeit-3' })
const sperreWartetAtom = atom({ plugin: 'rootwork-harness', key: 'sperreWartet' } as const, null as SperreWartet, { shape: 'sperrewartet-2' })
const laufAtom = atom({ plugin: 'rootwork-harness', key: 'lauf' } as const, null as Lauf, { shape: 'lauf-1' })
const standFehlerAtom = atom({ plugin: 'rootwork-harness', key: 'standFehler' } as const, null as string | null, { shape: 'standfehler-1' })
const feldFehlerAtom = atom({ plugin: 'rootwork-harness', key: 'feldFehler' } as const, null as FeldFehler, { shape: 'feldfehler-1' })
const listenAtom = atom({ plugin: 'rootwork-harness', key: 'listen' } as const, { mehr: {}, klapp: {}, suche: {} } as ListenAnsicht, { shape: 'listen-1' })
const startArbeitAtom = atom({ plugin: 'rootwork-harness', key: 'startArbeit' } as const, { offen: false, art: null, projekt: '' } as StartArbeit, { shape: 'startarbeit-1' })
const kontoDienstAtom = atom({ plugin: 'rootwork-harness', key: 'kontoDienst' } as const, '')
const kontoProfilAtom = atom({ plugin: 'rootwork-harness', key: 'kontoProfil' } as const, '')
const eintragOrdnerAtom = atom({ plugin: 'rootwork-harness', key: 'eintragOrdner' } as const, '')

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

export function leseFeldFehler($: EngineInterface): Promise<FeldFehler> {
  return read($, feldFehlerAtom)
}

export function setzeFeldFehler($: EngineInterface, fehler: FeldFehler): Promise<unknown> {
  return update($, feldFehlerAtom, () => fehler)
}

export function leseOeffnung($: EngineInterface): Promise<Oeffnung> {
  return read($, oeffnungAtom)
}

export function setzeOeffnung($: EngineInterface, oeffnung: Oeffnung): Promise<unknown> {
  return update($, oeffnungAtom, () => oeffnung)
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

export function leseStandFehler($: EngineInterface): Promise<string | null> {
  return read($, standFehlerAtom)
}

export function setzeStandFehler($: EngineInterface, satz: string | null): Promise<unknown> {
  return update($, standFehlerAtom, () => satz)
}

export function leseListen($: EngineInterface): Promise<ListenAnsicht> {
  return read($, listenAtom)
}

/** `teil` rechnet mit dem Stand beim Schreiben, nicht mit dem gezeichneten: Zwei schnelle Klicks zählen beide. */
export function aendereListen($: EngineInterface, teil: (alt: ListenAnsicht) => Partial<ListenAnsicht>): Promise<unknown> {
  return update($, listenAtom, alt => ({ ...alt, ...teil(alt) }))
}

export function leseStartArbeit($: EngineInterface): Promise<StartArbeit> {
  return read($, startArbeitAtom)
}

export function aendereStartArbeit($: EngineInterface, teil: Partial<StartArbeit>): Promise<unknown> {
  return update($, startArbeitAtom, alt => ({ ...alt, ...teil }))
}

export function leseKontoDienst($: EngineInterface): Promise<string> {
  return read($, kontoDienstAtom)
}

export function setzeKontoDienst($: EngineInterface, dienst: string): Promise<unknown> {
  return update($, kontoDienstAtom, () => dienst)
}

export function leseKontoProfil($: EngineInterface): Promise<string> {
  return read($, kontoProfilAtom)
}

export function setzeKontoProfil($: EngineInterface, profil: string): Promise<unknown> {
  return update($, kontoProfilAtom, () => profil)
}

export function leseEintragOrdner($: EngineInterface): Promise<string> {
  return read($, eintragOrdnerAtom)
}

export function setzeEintragOrdner($: EngineInterface, ordner: string): Promise<unknown> {
  return update($, eintragOrdnerAtom, () => ordner)
}
