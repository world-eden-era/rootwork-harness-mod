// Ein Zeitgeber, der sich nicht verdoppelt und nach einem stillen Tod neu startet (übernommen aus dem alten Mod, hooks/zeitgeber.ts): für das Blinken (puls.ts).
import type { EngineInterface } from 'claude-code'

/** Der Zustand eines Zeitgebers: sein Griff und wann er zuletzt geschlagen hat (Uhr des Rechners). */
export type Takt = { griff: { cancel: () => void } | null; letzterSchlag: number }

export const neuerTakt = (): Takt => ({ griff: null, letzterSchlag: 0 })

/**
 * Sorgt für genau einen Zeitgeber je `Takt`, der alle `ms` Millisekunden `schlag` ruft. Nach /clear gibt es kein neues session.start,
 * und ob ein Zeitgeber das überlebt, ist nicht belegt: darum prüft, wer diese Funktion ruft, ob der Zeitgeber noch schlägt (jünger als
 * drei Abstände), und sonst startet sie ihn neu.
 */
export function sichererZeitgeber($: EngineInterface, takt: Takt, ms: number, schlag: () => unknown): void {
  const jetzt = Date.now()
  if (takt.griff !== null && jetzt - takt.letzterSchlag < ms * 3) return
  stoppeZeitgeber(takt)
  takt.letzterSchlag = jetzt
  takt.griff = $.clock.every(ms, () => {
    takt.letzterSchlag = Date.now()
    return schlag()
  })
}

/** Hält den Zeitgeber an; ein toter lässt sich nicht mehr anhalten: egal. */
export function stoppeZeitgeber(takt: Takt): void {
  try {
    takt.griff?.cancel()
  } catch {
    // egal
  }
  takt.griff = null
}
