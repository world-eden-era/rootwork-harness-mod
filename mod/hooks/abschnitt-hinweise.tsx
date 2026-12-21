// Die Warnungen im Wortlaut: ungesicherte Arbeit (Repo der eigenen Sitzung) und Fremdmaterial im Benutzerordner, wie `harness repo hinweise` sie nennt (bis zu drei Dateien oder Funde beim
// Namen, dann „und 4 weitere“). Sie stehen als ein Abschnitt in Gelb unter dem Kopfstreifen und nur, wenn es etwas zu warnen gibt; der Kopfstreifen zählt sie (kopfstreifen.tsx).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Hinweis } from '../types'
import { ABSTAND, HINWEIS_STIL, WARN_BOX } from './stil'
import { zustandsZeichen } from './symbole'
import { W } from './woerter'

/** Der Abschnitt mit den Warnungen; null, wenn es keine gibt. */
export function zeichneHinweise($: EngineInterface, e: RenderInput<'Pane'>, hinweise: readonly Hinweis[]) {
  const { Box, Text } = $.ui.resolve(e)
  if (hinweise.length === 0) return null
  return (
    <Box key="hinweise" {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {hinweise.map(x => (
        <Box key={`hinweis-${x.art}`} gap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, HINWEIS_STIL, W.kopf.hinweise)}
          <Text wrap="wrap">{x.satz}</Text>
        </Box>
      ))}
    </Box>
  )
}
