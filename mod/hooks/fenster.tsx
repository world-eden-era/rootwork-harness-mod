// Das Seitenfenster „Rootwork Harness“: oben ein Satz, dass es ein Prototyp mit Beispieldaten ist, dann die Abschnitte einer unter dem anderen (abschnitte.ts). Jeder Abschnitt hat eine Kopfzeile, einen
// Knopf ohne `label` mit ▸ (zu) oder ▾ (auf) und dem Namen (Muster des alten Mods, hooks/fenster.tsx); darunter steht sein Inhalt, wenn er aufgeklappt ist. Offen oder zu steht in $.state.
// Die kleine Form (Desktop-App, Fenster verkleinert) zeigt eine Zeile: wie viele Karten in Arbeit sind.
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { ABSCHNITTE, abschnittSchluessel, druckeKopf, zeichneAbschnitt } from './abschnitte'
import { ABSTAND, KNOPF_SYMBOL, SCHRIFT, ZEIGER } from './stil'
import { W } from './woerter'
import { leseAufgeklappt, leseMeldung, setzeMeldung } from './zustand'

export async function baueFenster($: EngineInterface, e: RenderInput<'Pane'>) {
  // Gebaut und geprüft sind nur Desktop-App und Terminal (wie im alten Mod).
  if (e.surface !== 'desktop' && e.surface !== 'terminal') {
    const { Text: Satz } = $.ui.resolve(e)
    return <Satz>{W.prototyp}</Satz>
  }
  const { Box, Text, Button } = $.ui.resolve(e)

  // Kleine Form: eine Zeile genügt.
  if (e.props.placement === 'widget') return <Text>{W.live.anzahl(KARTEN.length)}</Text>

  const offen = await leseAufgeklappt($)
  const meldung = await leseMeldung($)
  const teile = []
  for (const abschnitt of ABSCHNITTE) {
    const auf = offen[abschnittSchluessel(abschnitt.kennung)] ?? abschnitt.standardAuf
    const inhalt = auf ? await zeichneAbschnitt($, abschnitt.kennung, e) : null
    teile.push(
      <Box key={`bereich-${abschnitt.kennung}`} flexDirection="column" gap={ABSTAND.abschnitt}>
        <Button key={`abschnitt-${abschnitt.kennung}`} plain onPress={() => druckeKopf($, abschnitt)}>
          <Text weight={SCHRIFT.abschnitt}>{`${auf ? ZEIGER.auf : ZEIGER.zu} ${abschnitt.name}`}</Text>
        </Button>
        {inhalt}
      </Box>,
    )
  }
  return (
    <Box flexDirection="column" gap={ABSTAND.fenster}>
      <Text size={SCHRIFT.klein} dimColor wrap="wrap">
        {W.prototyp}
      </Text>
      {meldung !== null && (
        <Box key="meldung" gap={ABSTAND.knoepfe} alignItems="center">
          <Text wrap="wrap">{meldung}</Text>
          <Button key="meldung-zu" onPress={() => setzeMeldung($, null)}>
            <Text>{KNOPF_SYMBOL.schliessen}</Text>
          </Button>
        </Box>
      )}
      {teile}
    </Box>
  )
}
