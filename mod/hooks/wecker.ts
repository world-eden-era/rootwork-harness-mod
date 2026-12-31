// Ausgefallene Weckrufe: In jeder laufenden Sitzung sieht der Mod alle fünf Minuten nach und stößt den Orchestrator an, sich selbst mit einem Auftrag, eine andere Sitzung mit einer Nachricht.
// Läuft keine Sitzung mehr, merkt es niemand; dann steht es beim nächsten Öffnen im Fenster unter „Live“.
import type { EngineInterface } from 'claude-code'

import { befehl } from './harness'
import { neuerTakt, sichererZeitgeber, stoppeZeitgeber } from './zeitgeber'

export const WECKER_MS = 5 * 60_000

type Faellig = { sitzung: string; app: string | null; satz: string }

const takt = neuerTakt()

export function weckerPruefen($: EngineInterface): void {
  sichererZeitgeber($, takt, WECKER_MS, () => weckerSchlag($))
}

export function weckerStopp(): void {
  stoppeZeitgeber(takt)
}

async function weckerSchlag($: EngineInterface): Promise<void> {
  try {
    const antwort = await befehl($, ['sitzung', 'wecken'])
    const faellig = (antwort.daten as { faellig?: Faellig[] } | undefined)?.faellig ?? []
    if (faellig.length === 0) return
    const eigene = await $.session.id()
    for (const { sitzung, app, satz } of faellig) {
      if (sitzung === eigene) await $.prompt.submit({ text: satz })
      else await $.session.send({ to: app ?? { sessionId: sitzung }, text: satz })
    }
  } catch {
    // Der Mod stört die Sitzung nie.
  }
}
