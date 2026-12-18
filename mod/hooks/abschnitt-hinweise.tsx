// Der Abschnitt „Hinweise“: die Helfer der Sitzungen, die der Neubau behält (Entscheidung 33): der Repo-Stand (Repo, Zweig, Sicherungsstand wie die alte Statuszeile), die Warnung bei
// ungesicherter Arbeit (nur Repo und Arbeitskopie der eigenen Sitzung) und die Warnung vor Fremdmaterial im Benutzerordner. Wo diese Meldungen im Mod stehen sollen, ist offen
// (abgeleitet: ein eigener Abschnitt; siehe docs/klaerung.md). Im Prototyp Beispieldaten.
import type { EngineInterface, RenderInput } from 'claude-code'

import { FREMDMATERIAL, REPO } from './beispieldaten'
import { ABSTAND, HINWEIS_STIL, OK_STIL, SCHRIFT } from './stil'
import { W } from './woerter'

export function zeichneHinweise($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box key="hinweise" flexDirection="column" gap={ABSTAND.zeile}>
      <Text weight={SCHRIFT.name}>{W.hinweise.repo(REPO.name, REPO.zweig)}</Text>
      {REPO.ungesichert > 0 ? (
        <Box key="hinweis-ungesichert" gap={ABSTAND.knoepfe}>
          <Text color={HINWEIS_STIL.farbe}>{HINWEIS_STIL.symbol}</Text>
          <Text wrap="wrap">{W.hinweise.ungesichert(REPO.ungesichert)}</Text>
        </Box>
      ) : (
        <Box key="hinweis-gesichert" gap={ABSTAND.knoepfe}>
          <Text color={OK_STIL.farbe}>{OK_STIL.symbol}</Text>
          <Text>{W.hinweise.gesichert}</Text>
        </Box>
      )}
      {FREMDMATERIAL.funde > 0 && (
        <Box key="hinweis-fremd" gap={ABSTAND.knoepfe}>
          <Text color={HINWEIS_STIL.farbe}>{HINWEIS_STIL.symbol}</Text>
          <Text wrap="wrap">{W.hinweise.fremd(FREMDMATERIAL.funde)}</Text>
        </Box>
      )}
    </Box>
  )
}
