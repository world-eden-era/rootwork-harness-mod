// Das Blinken von „läuft“ (übernommen aus dem alten Mod, hooks/puls.ts): ein Zeitgeber wechselt `puls` in `$.state`, das Zeichnen liest ihn.
// Der Takt läuft, solange mindestens eine Karte einen Schritt hat, der läuft, unabhängig davon, ob gerade etwas gezeichnet wird: so steht `puls` nie dauerhaft auf „aus“.
// KOSTEN: ein Schreibvorgang auf den Speicher der Sitzung je Sekunde, nur solange etwas läuft; ohne Leser (Fenster zu) zeichnet er nichts neu. Gerechnet, nicht gemessen.
import type { EngineInterface } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { PULS, PULS_MS } from './stil'
import { setzePulsAn, wechslePuls } from './zustand'
import { neuerTakt, sichererZeitgeber, stoppeZeitgeber } from './zeitgeber'

const takt = neuerTakt()

/** Läuft irgendwo ein Schritt einer Karte in Arbeit. */
export const laeuftEins = (): boolean => KARTEN.some(k => k.plan.some(s => s.stand === 'laeuft'))

/** Sorgt für den Takt, solange etwas läuft, sonst hält es ihn an und stellt `puls` auf „an“. Wirft nie. */
export async function pulsPruefen($: EngineInterface): Promise<void> {
  try {
    if (PULS && laeuftEins()) {
      sichererZeitgeber($, takt, PULS_MS, () => pulsSchlag($))
      return
    }
    stoppeZeitgeber(takt)
    await setzePulsAn($)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

async function pulsSchlag($: EngineInterface): Promise<void> {
  try {
    await wechslePuls($)
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}

/** Ende der Sitzung: den Takt anhalten. */
export function pulsStopp(): void {
  stoppeZeitgeber(takt)
}
