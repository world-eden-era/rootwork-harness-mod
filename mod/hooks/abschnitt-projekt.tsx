// „Projekt eintragen“: ein Projekt in den Harness aufnehmen, ohne einen Befehl zu kennen (Fehler 108). Zur Wahl stehen die Ordner unter user-projects, die noch nicht eingetragen sind, oder ein
// anderer Ordner auf diesem Rechner. Eingetragen wird mit `harness projekt eintragen`; ein Projekt heißt dort wie sein Ordner. Danach zeigt der Reiter gleich die Einstellungen des Projekts.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal } from '../types'
import { fensterBreite, imAbschnitt } from './breite'
import { getippterPfad, getippterText, leereFeld, tippe } from './eingaben'
import { aendern, pruefeBoard } from './harness'
import { langeListen } from './lange-listen'
import { ABSCHNITT_BOX, ABSTAND, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel } from './symbole'
import { W } from './woerter'
import { aendereWahl, leseEintragOrdner, setzeEintragOrdner, setzeMeldung } from './zustand'

const FELD = 'eintrag-pfad'
/** Der Wert der Auswahl, solange kein Ordner gewählt ist. */
const KEINER = '__keiner__'

/** Ein getippter Pfad geht vor: Er steht noch im Feld, wenn daneben ein Ordner gewählt wird. */
async function trageEin($: EngineInterface): Promise<void> {
  const pfad = getippterPfad(FELD)
  const projekt = pfad === '' ? await leseEintragOrdner($) : (pfad.split(/[\\/]+/).filter(Boolean).pop() ?? '')
  if (projekt === '') {
    await setzeMeldung($, W.projekt.fehlt)
    return
  }
  if (!(await aendern($, ['projekt', 'eintragen', '--projekt', projekt, ...(pfad === '' ? [] : ['--ordner', pfad])])).ok) return
  leereFeld(FELD)
  await setzeEintragOrdner($, '')
  await aendereWahl($, { ebene: 'projekt', projekt })
  await pruefeBoard($)
}

export async function zeichneEintragen($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const listen = await langeListen($, e)
  const ordner = await leseEintragOrdner($)
  const zurWahl = lokal.nichtEingetragen.map(p => ({ value: p.id, label: p.id }))
  return (
    <Box key="eintragen" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('projekt'), W.projekt.titel, { schluessel: 'eintragen-titel', weight: SCHRIFT.abschnitt })}
      <Text key="eintragen-satz" size={SCHRIFT.klein} dimColor wrap="wrap">
        {W.projekt.satz}
      </Text>
      {zurWahl.length > 0 &&
        listen.wahl('eintrag-ordner', {
          label: W.projekt.ordner,
          optionen: [{ value: KEINER, label: W.projekt.ordnerWaehlen }, ...zurWahl],
          wert: zurWahl.some(o => o.value === ordner) ? ordner : KEINER,
          onSelect: wert => setzeEintragOrdner($, wert === KEINER ? '' : wert),
        })}
      <Input
        key={FELD}
        label={zurWahl.length > 0 ? W.projekt.pfad : W.projekt.pfadAllein}
        placeholder={W.projekt.pfadFeld}
        value={getippterText(FELD)}
        submitLabel={W.projekt.eintragen}
        onInput={text => tippe(FELD, text)}
        onSubmit={text => eintragenMit($, text)}
      />
      <Box key="eintragen-reihe" columnGap={ABSTAND.knoepfe}>
        {knopf($, e, 'eintragen-knopf', 'plus', W.projekt.eintragen, () => trageEin($), { platz: imAbschnitt(fensterBreite(e)), variant: 'primary' })}
      </Box>
    </Box>
  )
}

async function eintragenMit($: EngineInterface, text: string): Promise<void> {
  tippe(FELD, text)
  await trageEin($)
}
