// Die Reiter des Seitenfensters. Immer ist genau einer sichtbar (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“); der Kopf des Fensters steht über allen
// (kopfstreifen.tsx). Ein weiterer Reiter: ein Eintrag in `REITER`, ein Wert in `Reiter` (types/index.d.ts) und ein `case` in `zeichneReiter`; die Funktion hängt nicht selbst im
// Eintrag, weil `claude plugin validate` verlangt, dass `$` nur an benannte Funktionsdeklarationen geht, nie an eine Funktion, die aus einer Liste geholt wird (gemessen im alten Mod).
// Reiter tragen keine Zahlen (Regel der Werkbank „Keine Zähler an Reitern“).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Reiter } from '../types'
import { zeichneEinstellungen } from './abschnitt-einstellungen'
import { zeichneHarness } from './abschnitt-harness'
import { zeichneLive } from './abschnitt-live'
import { zeichneProfile } from './abschnitt-profile'
import { ladeLokal, pruefeBoard } from './harness'
import { laedtGerade } from './oeffnen'
import type { Angabe } from './symbole'
import { W } from './woerter'
import { setzeOeffnung, setzeReiter } from './zustand'

export const REITER: readonly { kennung: Reiter; name: string; angabe: Angabe }[] = [
  { kennung: 'live', name: W.reiter.live, angabe: 'live' },
  { kennung: 'einstellungen', name: W.reiter.einstellungen, angabe: 'einstellungen' },
  { kennung: 'profile', name: W.reiter.profile, angabe: 'profile' },
  { kennung: 'harness', name: W.reiter.harness, angabe: 'harness' },
]

/** Wechselt den Reiter. Was nur ein Reiter braucht (die Import-Liste, ob es ein Board gibt), wird beim Wechsel dorthin gelesen. */
export async function waehleReiter($: EngineInterface, reiter: Reiter): Promise<void> {
  await setzeReiter($, reiter)
  // Was zum letzten Klick auf „öffnen“ dastand, ist gelesen; lädt die Seite noch, kommt die Antwort erst.
  if (!laedtGerade()) await setzeOeffnung($, null)
  if (reiter === 'harness') $.clock.after(0, () => ladeLokal($))
  if (reiter === 'einstellungen') $.clock.after(0, () => pruefeBoard($))
}

/** Zeichnet den Inhalt des gewählten Reiters. */
export async function zeichneReiter($: EngineInterface, reiter: Reiter, e: RenderInput<'Pane'>, lokal: Lokal) {
  switch (reiter) {
    case 'live':
      return zeichneLive($, e, lokal)
    case 'einstellungen':
      return zeichneEinstellungen($, e, lokal)
    case 'profile':
      return zeichneProfile($, e, lokal)
    case 'harness':
      return zeichneHarness($, e, lokal)
  }
}
