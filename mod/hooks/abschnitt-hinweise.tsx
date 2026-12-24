// Die Hinweise im Wortlaut, jeder genau einmal und jeder mit dem, was man dagegen tun kann: der alte Harness, der noch läuft, zu wenig Arbeitsspeicher, ungesicherte Arbeit im Repo der Sitzung,
// Fremdes im Benutzerordner (Ordner öffnen oder so lassen, dann meldet der Harness erst wieder, was dazukommt) und die Fehler der Selbstprüfung mit dem Weg zu ihrer Liste. Sie stehen als ein
// Abschnitt in Gelb unter dem Kopf und nur, wenn es etwas zu sagen gibt. Was an der Karte der Sitzung fehlt, steht bei den Karten (abschnitt-live.tsx).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Reiter } from '../types'
import { waehleReiter } from './abschnitte'
import { fensterBreite, imAbschnitt } from './breite'
import { aendern, sichern, zeigeOrdner } from './harness'
import { fehlerZahl, speicherKnapp } from './hinweise'
import { ABSTAND, FEHLER_STIL, HINWEIS_STIL, WARN_BOX } from './stil'
import { knopf, zustandsZeichen } from './symbole'
import { W } from './woerter'

/** Der Abschnitt mit den Hinweisen; null, wenn es keine gibt. `reiter`: der offene; die Fehler der Selbstprüfung stehen im Reiter „Harness“ selbst. */
export function zeichneHinweise($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal, reiter: Reiter) {
  const { Box, Text } = $.ui.resolve(e)
  const platz = imAbschnitt(fensterBreite(e))
  const fehler = reiter === 'harness' ? 0 : fehlerZahl(lokal)
  const zeilen: { key: string; satz: string; stil?: typeof FEHLER_STIL; knoepfe?: JSX.Element[] }[] = [
    ...(lokal.alterHarness ? [{ key: 'hinweis-alter-harness', satz: W.alterHarness(lokal.umstellen) }] : []),
    ...(speicherKnapp(lokal) ? [{ key: 'hinweis-speicher', satz: W.hinweise.speicher }] : []),
    ...(fehler > 0
      ? [
          {
            key: 'hinweis-selbstpruefung',
            satz: W.hinweise.selbstpruefung(fehler),
            stil: FEHLER_STIL,
            knoepfe: [knopf($, e, 'hinweis-pruefung-ansehen', 'eye', W.hinweise.ansehen, () => waehleReiter($, 'harness'), { platz })],
          },
        ]
      : []),
    ...lokal.hinweise.map(x => ({
      key: `hinweis-${x.art}`,
      satz: x.satz,
      knoepfe:
        x.art === 'ungesichert'
          ? [knopf($, e, 'hinweis-sichern', 'save', W.hinweise.sichern, () => sichern($), { variant: 'primary', platz })]
          : [
              knopf($, e, 'hinweis-ordner', 'folder-open', W.hinweise.ordner, () => zeigeOrdner($), { platz }),
              knopf($, e, 'hinweis-so-lassen', 'check', W.hinweise.soLassen, () => aendern($, ['repo', 'so-lassen']), { platz }),
            ],
    })),
  ]
  if (zeilen.length === 0) return null
  return (
    <Box key="hinweise" {...WARN_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {zeilen.map(z => (
        <Box key={z.key} columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
          <Box key={`${z.key}-satz`} columnGap={ABSTAND.knoepfe}>
            {zustandsZeichen($, e, z.stil ?? HINWEIS_STIL, W.hinweise.titel)}
            <Text wrap="wrap">{z.satz}</Text>
          </Box>
          {z.knoepfe}
        </Box>
      ))}
    </Box>
  )
}
