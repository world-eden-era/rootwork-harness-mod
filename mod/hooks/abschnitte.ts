// Die Reiter des Seitenfensters. Immer ist genau einer sichtbar (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“); der Kopfstreifen mit den drei Kacheln steht über allen
// (kopfstreifen.tsx). Ein weiterer Reiter: ein Eintrag in `REITER`, ein Wert in `Reiter` (types/index.d.ts) und ein `case` in `zeichneReiter`; die Funktion hängt nicht selbst im
// Eintrag, weil `claude plugin validate` verlangt, dass `$` nur an benannte Funktionsdeklarationen geht, nie an eine Funktion, die aus einer Liste geholt wird (gemessen im alten Mod).
// Reiter tragen keine Zahlen (Regel der Werkbank „Keine Zähler an Reitern“).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Reiter } from '../types'
import { zeichneEinstellungen } from './abschnitt-einstellungen'
import { zeichneHarness } from './abschnitt-harness'
import { zeichneLive } from './abschnitt-live'
import { zeichneProfile } from './abschnitt-profile'
import { W } from './woerter'

export const REITER: readonly { kennung: Reiter; name: string }[] = [
  { kennung: 'live', name: W.reiter.live },
  { kennung: 'einstellungen', name: W.reiter.einstellungen },
  { kennung: 'profile', name: W.reiter.profile },
  { kennung: 'harness', name: W.reiter.harness },
]

/** Zeichnet den Inhalt des gewählten Reiters. */
export async function zeichneReiter($: EngineInterface, reiter: Reiter, e: RenderInput<'Pane'>) {
  switch (reiter) {
    case 'live':
      return zeichneLive($, e)
    case 'einstellungen':
      return zeichneEinstellungen($, e)
    case 'profile':
      return zeichneProfile($, e)
    case 'harness':
      return zeichneHarness($, e)
  }
}
