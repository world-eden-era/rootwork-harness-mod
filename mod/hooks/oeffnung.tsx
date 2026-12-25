// Was zum letzten Klick auf „öffnen“ zu sagen ist, direkt unter dem Knopf, auf den geklickt wurde: dass die Roadmap lädt, warum die Seite nicht aufging, oder welcher Reiter für sie zugehen soll.
// Gibt es den Knopf inzwischen nicht mehr (die Karte ist nicht mehr in Arbeit, oder ein anderer Reiter ist vorne), steht es oben im Fenster (fenster.tsx), nie nirgends.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Oeffnung } from '../types'
import { imAbschnitt } from './breite'
import { machePlatz } from './oeffnen'
import { ABSTAND, HINWEIS_STIL, WARN_BOX } from './stil'
import { knopf, zustandsZeichen } from './symbole'
import { W } from './woerter'
import { setzeOeffnung } from './zustand'

/** Die Zeichnungen, in denen die Antwort schon an ihrem Knopf steht. Die App ruft mehrere Zeichnungen mit demselben `e`, darum fängt jede mit `beginneZeichnung` an. */
const amKnopf = new WeakSet<object>()
export const beginneZeichnung = (e: RenderInput<'Pane'>): void => void amKnopf.delete(e)

/** Die Antwort oben im Fenster, wenn sie in dieser Zeichnung an keinem Knopf steht; darum als Letztes gerufen. */
export function zeichneOhneKnopf($: EngineInterface, e: RenderInput<'Pane'>, oeffnung: Oeffnung, platz: number) {
  return oeffnung === null || amKnopf.has(e) ? null : zeichneOeffnung($, e, oeffnung, oeffnung.bei, platz)
}

/** Die Meldung zum Knopf `bei`, oder null, wenn es zu ihm nichts zu sagen gibt. `platz`: Zellen für die ganze Meldung. */
export function zeichneOeffnung($: EngineInterface, e: RenderInput<'Pane'>, oeffnung: Oeffnung, bei: string, platz: number) {
  if (oeffnung?.bei !== bei) return null
  amKnopf.add(e)
  const { Box, Text } = $.ui.resolve(e)
  if (oeffnung.laedt) {
    return (
      <Text key="oeffnung" dimColor wrap="wrap">
        {oeffnung.satz}
      </Text>
    )
  }
  const innen = imAbschnitt(platz)
  return (
    <Box key="oeffnung" {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      <Box key="oeffnung-satz" columnGap={ABSTAND.knoepfe}>
        {zustandsZeichen($, e, HINWEIS_STIL, W.hinweise.titel)}
        <Text wrap="wrap">{oeffnung.satz}</Text>
      </Box>
      <Box key="oeffnung-wahl" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
        {oeffnung.reiter.map(r => knopf($, e, `oeffnung-${r.id}`, 'x', r.name, () => machePlatz($, oeffnung, r), { platz: innen }))}
        {knopf($, e, 'oeffnung-zu', 'check', oeffnung.reiter.length > 0 ? W.oeffnen.keinen : W.schliessen, () => setzeOeffnung($, null), { platz: innen })}
      </Box>
    </Box>
  )
}
