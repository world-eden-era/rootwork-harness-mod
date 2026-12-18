// Das Seitenfenster öffnet nie von selbst, nur auf Wunsch der Person: Knopf in der Leiste oder /rootwork-harness.
import type { EngineInterface } from 'claude-code'

import { W } from './woerter'

/** Die Kennung des Fensters; register.tsx trägt dieselbe wörtlich (Test). */
export const FENSTER_ID = 'rootwork-harness-mod'

/** true, wenn das Fenster jetzt gezeichnet wird. Wirft nie. */
export async function oeffneFenster($: EngineInterface): Promise<boolean> {
  try {
    const ergebnis = await $.ui.open({ id: FENSTER_ID, title: W.fensterTitel })
    return ergebnis.isPlaced
  } catch {
    return false
  }
}
