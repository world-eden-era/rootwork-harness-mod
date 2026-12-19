// Die Hinweise: die Helfer der Sitzungen, die der Neubau behält (Entscheidung 33): die Warnung bei ungesicherter Arbeit (nur Repo und Arbeitskopie der eigenen Sitzung) und die Warnung vor
// Fremdmaterial im Benutzerordner. Sie stehen als eine Karte mit Warnrahmen unter dem Kopfstreifen und nur, wenn es etwas zu warnen gibt; der Kopfstreifen zählt sie (kopfstreifen.tsx).
// Wo diese Meldungen im Mod stehen, ist abgeleitet und noch nicht mit dem Owner geklärt (docs/klaerung.md). Im Prototyp Beispieldaten.
import type { EngineInterface, RenderInput } from 'claude-code'

import { FREMDMATERIAL, REPO } from './beispieldaten'
import { ABSTAND, HINWEIS_STIL, WARN_KARTE_BOX } from './stil'
import { zustandsZeichen } from './symbole'
import { W } from './woerter'

/** Wie viele Hinweise es gibt. */
export const zaehleHinweise = (): number => (REPO.ungesichert > 0 ? 1 : 0) + (FREMDMATERIAL.funde > 0 ? 1 : 0)

/** Die Karte mit den Warnungen; null, wenn es keine gibt. */
export function zeichneHinweise($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text } = $.ui.resolve(e)
  if (zaehleHinweise() === 0) return null
  return (
    <Box key="hinweise" {...WARN_KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {REPO.ungesichert > 0 && (
        <Box key="hinweis-ungesichert" gap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, HINWEIS_STIL, W.kopf.hinweise)}
          <Text wrap="wrap">{W.hinweise.ungesichert(REPO.ungesichert)}</Text>
        </Box>
      )}
      {FREMDMATERIAL.funde > 0 && (
        <Box key="hinweis-fremd" gap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, HINWEIS_STIL, W.kopf.hinweise)}
          <Text wrap="wrap">{W.hinweise.fremd(FREMDMATERIAL.funde)}</Text>
        </Box>
      )}
    </Box>
  )
}
