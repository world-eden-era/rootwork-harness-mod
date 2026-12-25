// Die Frage am Anfang einer Sitzung: „Was für eine Sitzung?“ mit genau vier Möglichkeiten (Owner 23.12.2026: „er fragt mich nicht was das für eine sitzung ist (neues projekt, bestehendes
// projekt, recherche, oder direkt“). Sie steht oben im Fenster, solange der Harness keine Antwort hat, und wieder nach „Ändern“ im Kopf. Erst die Art, dann das Projekt; gespeichert wird mit
// `harness sitzung art`, derselben Stelle, an der Claude die Antwort aus dem Chat einträgt.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Sitzungsart } from '../types'
import { fensterBreite, imAbschnitt } from './breite'
import { getippterText, leereFeld, tippe } from './eingaben'
import { aendern } from './harness'
import { ART_SYMBOL } from './kopfstreifen'
import { langeListen } from './lange-listen'
import { ABSCHNITT_BOX, ABSTAND, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel } from './symbole'
import { W } from './woerter'
import { aendereStartArbeit, leseStartArbeit } from './zustand'

const ARTEN: readonly Sitzungsart[] = ['neu', 'bestehend', 'recherche', 'direkt']
const FELD = 'start-name'
/** Der Wert der Auswahl, solange kein Projekt gewählt ist. */
const KEINES = '__keines__'

async function schliesse($: EngineInterface): Promise<void> {
  leereFeld(FELD)
  await aendereStartArbeit($, { offen: false, art: null, projekt: '' })
}

async function speichere($: EngineInterface): Promise<void> {
  const { art, projekt } = await leseStartArbeit($)
  if (art === null) return
  const name = art === 'neu' ? getippterText(FELD).trim() : projekt
  if ((await aendern($, ['sitzung', 'art', art, ...(name === '' ? [] : ['--projekt', name])])).ok) await schliesse($)
}

async function speichereMit($: EngineInterface, name: string): Promise<void> {
  tippe(FELD, name)
  await speichere($)
}

/** Der Abschnitt mit der Frage; null, wenn sie beantwortet ist. */
export async function zeichneStart($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const arbeit = await leseStartArbeit($)
  if (!lokal.start.fragen && !arbeit.offen) return null
  const { Box, Text, Input } = $.ui.resolve(e)
  const listen = await langeListen($, e)
  const platz = imAbschnitt(fensterBreite(e))
  const { art } = arbeit
  const { projekte } = lokal.start
  const ohneWahl = art !== null && art !== 'neu' && art !== 'recherche' && projekte.length === 0
  return (
    <Box key="start" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('start'), W.start.frage, { schluessel: 'start-titel', weight: SCHRIFT.abschnitt })}
      <Box key="start-arten" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
        {ARTEN.map(a =>
          knopf($, e, `start-${a}`, ART_SYMBOL[a], W.start.art[a], () => aendereStartArbeit($, { art: a, projekt: lokal.start.projekt ?? lokal.projekt ?? '' }), {
            platz,
            variant: a === art ? 'primary' : 'secondary',
          }),
        )}
      </Box>
      {art !== null && (
        <Text key="start-satz" size={SCHRIFT.klein} dimColor wrap="wrap">
          {ohneWahl ? W.start.keineProjekte : W.start.satz[art]}
        </Text>
      )}
      {art === 'neu' && (
        <Input key={FELD} label={W.start.name} value={getippterText(FELD)} submitLabel={W.start.uebernehmen} onInput={text => tippe(FELD, text)} onSubmit={text => speichereMit($, text)} />
      )}
      {art !== null &&
        art !== 'neu' &&
        projekte.length > 0 &&
        listen.wahl('start-projekt', {
          label: W.start.projekt,
          optionen: [{ value: KEINES, label: art === 'recherche' ? W.start.ohneProjekt : W.start.projektWaehlen }, ...projekte.map(p => ({ value: p, label: p }))],
          wert: projekte.includes(arbeit.projekt) ? arbeit.projekt : KEINES,
          onSelect: wert => aendereStartArbeit($, { projekt: wert === KEINES ? '' : wert }),
        })}
      {(art !== null || arbeit.offen) && (
        <Box key="start-knoepfe" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
          {art !== null && !ohneWahl && knopf($, e, 'start-uebernehmen', 'check', W.start.uebernehmen, () => speichere($), { platz, variant: 'primary' })}
          {knopf($, e, 'start-abbrechen', 'x', W.profile.abbrechen, () => schliesse($), { platz })}
        </Box>
      )}
    </Box>
  )
}
