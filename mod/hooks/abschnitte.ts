// Die Abschnitte des Seitenfensters (Muster aus dem alten Mod, hooks/abschnitte.ts). Jeder Abschnitt hat eine Kennung, einen Namen (woerter.ts) und eine Funktion, die seinen Inhalt zeichnet;
// das Fenster zeichnet je Abschnitt eine Kopfzeile (Knopf ▸ oder ▾ mit dem Namen) und darunter, wenn er aufgeklappt ist, den Inhalt.
// Ein weiterer Abschnitt: ein Eintrag in `ABSCHNITTE` und ein `case` in `zeichneAbschnitt`; die Funktion hängt nicht selbst im Eintrag, weil `claude plugin validate` verlangt, dass `$` nur an
// benannte Funktionsdeklarationen geht, nie an eine Funktion, die aus einer Liste geholt wird (gemessen im alten Mod: „$ itself is passed as an argument“).
import type { EngineInterface, RenderInput } from 'claude-code'

import { zeichneEinstellungen } from './abschnitt-einstellungen'
import { zeichneHarness } from './abschnitt-harness'
import { zeichneHinweise } from './abschnitt-hinweise'
import { zeichneLive } from './abschnitt-live'
import { zeichneProfile } from './abschnitt-profile'
import { zeichneRechner } from './abschnitt-rechner'
import { ABSCHNITT_AUF_STANDARD } from './stil'
import { W } from './woerter'
import { wechsleAufgeklappt } from './zustand'

export type Abschnitt = {
  /** Schlüssel für offen oder zu in $.state und für die `key` der Elemente; nie angezeigt. */
  kennung: string
  /** Der Name in der Kopfzeile, aus woerter.ts. */
  name: string
  /** Ob der Abschnitt aufgeklappt ist, solange die Person ihn nicht angefasst hat. */
  standardAuf: boolean
}

export const ABSCHNITTE: readonly Abschnitt[] = [
  { kennung: 'live', name: W.abschnitte.live, standardAuf: ABSCHNITT_AUF_STANDARD },
  { kennung: 'rechner', name: W.abschnitte.rechner, standardAuf: ABSCHNITT_AUF_STANDARD },
  { kennung: 'hinweise', name: W.abschnitte.hinweise, standardAuf: ABSCHNITT_AUF_STANDARD },
  { kennung: 'einstellungen', name: W.abschnitte.einstellungen, standardAuf: ABSCHNITT_AUF_STANDARD },
  { kennung: 'profile', name: W.abschnitte.profile, standardAuf: ABSCHNITT_AUF_STANDARD },
  { kennung: 'harness', name: W.abschnitte.harness, standardAuf: ABSCHNITT_AUF_STANDARD },
]

/** Der Schlüssel in `aufgeklappt` für einen Abschnitt (Karten haben `karte:<Nummer>`). */
export const abschnittSchluessel = (kennung: string): string => `abschnitt:${kennung}`

/** Der Knopf in der Kopfzeile: klappt den Abschnitt auf oder zu. */
export function druckeKopf($: EngineInterface, abschnitt: Abschnitt): Promise<unknown> {
  return wechsleAufgeklappt($, abschnittSchluessel(abschnitt.kennung), abschnitt.standardAuf)
}

/** Zeichnet den Inhalt eines Abschnitts (die Kopfzeile zeichnet das Fenster); null für eine Kennung ohne Inhalt. */
export async function zeichneAbschnitt($: EngineInterface, kennung: string, e: RenderInput<'Pane'>) {
  switch (kennung) {
    case 'live':
      return zeichneLive($, e)
    case 'rechner':
      return zeichneRechner($, e)
    case 'hinweise':
      return zeichneHinweise($, e)
    case 'einstellungen':
      return zeichneEinstellungen($, e)
    case 'profile':
      return zeichneProfile($, e)
    case 'harness':
      return zeichneHarness($, e)
    default:
      return null
  }
}
