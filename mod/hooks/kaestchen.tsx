// Die Kästchen im Plan einer Karte (übernommen aus dem alten Mod, hooks/kaestchen.tsx, auf die Schritte einer Karte umgestellt): je Schritt genau eines, alle dasselbe Zeichen in
// derselben Größe (Owner 28.11.2026: „die alle gleich groß“); die Farbe ist der Zustand des Schritts (stil.ts): grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen.
import type { ElementConstructor, TextProps, ThemeKey } from 'claude-code'

import type { Schritt, SchrittStand } from '../types'
import { KAESTCHEN_FARBE, KAESTCHEN_ZEICHEN, PULS_AUS } from './stil'

/** Läufe gleicher Zustände hintereinander: ein `Text` je Lauf statt einer je Kästchen (die Zeichnung bleibt klein, das Bild ist gleich). */
export function laeufe(plan: readonly Schritt[]): { stand: SchrittStand; zahl: number }[] {
  const aus: { stand: SchrittStand; zahl: number }[] = []
  for (const s of plan) {
    const letzter = aus[aus.length - 1]
    if (letzter !== undefined && letzter.stand === s.stand) letzter.zahl += 1
    else aus.push({ stand: s.stand, zahl: 1 })
  }
  return aus
}

/** Die Farbe eines Kästchens: „läuft“ wechselt mit `phaseAn` zwischen der Farbe des Zustands und grau (das Blinken, puls.ts). */
export const kaestchenFarbe = (stand: SchrittStand, phaseAn: boolean): ThemeKey => (stand === 'laeuft' && !phaseAn ? PULS_AUS : KAESTCHEN_FARBE[stand])

/** Die Kästchen des Plans als ein `Text` (bricht in der schmalen Spalte um). Leerer Plan: nichts zu zeichnen. */
export function kaestchenText(Text: ElementConstructor<TextProps>, plan: readonly Schritt[], phaseAn: boolean) {
  if (plan.length === 0) return null
  return (
    <Text wrap="wrap">
      {laeufe(plan).map((l, i) => (
        <Text key={`k${i}`} color={kaestchenFarbe(l.stand, phaseAn)}>
          {KAESTCHEN_ZEICHEN.repeat(l.zahl)}
        </Text>
      ))}
    </Text>
  )
}
