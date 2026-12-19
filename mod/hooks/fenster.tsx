// Das Seitenfenster „Rootwork Harness“: oben ein Satz, dass es ein Prototyp mit Beispieldaten ist, dann der Kopfstreifen mit drei Kacheln (Arbeitsspeicher, Version, Hinweise), darunter die Reiter
// Live, Einstellungen, Profile und Harness, von denen immer einer sichtbar ist (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“; Auftrag: „richtig modernes Design“). Der gewählte Reiter
// steht in $.state. Die kleine Form (Desktop-App, Fenster verkleinert) zeigt eine Zeile: wie viele Karten in Arbeit sind.
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { REITER, zeichneReiter } from './abschnitte'
import { zeichneKopfstreifen } from './kopfstreifen'
import { ABSTAND, KNOPF_SYMBOL, SCHRIFT } from './stil'
import { symbol } from './symbole'
import { W } from './woerter'
import { leseMeldung, leseReiter, setzeMeldung, waehleReiter } from './zustand'

export async function baueFenster($: EngineInterface, e: RenderInput<'Pane'>) {
  // Gebaut und geprüft sind nur Desktop-App und Terminal (wie im alten Mod).
  if (e.surface !== 'desktop' && e.surface !== 'terminal') {
    const { Text: Satz } = $.ui.resolve(e)
    return <Satz>{W.prototyp}</Satz>
  }
  const { Box, Text, Button } = $.ui.resolve(e)

  // Kleine Form: eine Zeile genügt.
  if (e.props.placement === 'widget') return <Text>{W.live.anzahl(KARTEN.length)}</Text>

  const reiter = await leseReiter($)
  const meldung = await leseMeldung($)
  /** Der Knopf, der die Rückmeldung schließt: das Symbol „x“ mit dem Namen „Schließen“; auf dem Terminal das Zeichen. */
  const schliessen = symbol($, e, 'x', W.schliessen, { schluessel: 'meldung-zu-symbol' })
  const kopf = await zeichneKopfstreifen($, e)
  const inhalt = await zeichneReiter($, reiter, e)
  return (
    <Box flexDirection="column" gap={ABSTAND.fenster}>
      <Text size={SCHRIFT.klein} dimColor wrap="wrap">
        {W.prototyp}
      </Text>
      {meldung !== null && (
        <Box key="meldung" gap={ABSTAND.knoepfe} alignItems="center">
          <Text wrap="wrap">{meldung}</Text>
          {schliessen === null ? (
            <Button key="meldung-zu" onPress={() => setzeMeldung($, null)}>
              <Text>{KNOPF_SYMBOL.schliessen}</Text>
            </Button>
          ) : (
            <Button key="meldung-zu" label={W.schliessen} onPress={() => setzeMeldung($, null)}>
              {schliessen}
            </Button>
          )}
        </Box>
      )}
      {kopf}
      <Box key="reiter" gap={ABSTAND.knoepfe}>
        {REITER.map(r => (
          <Button key={`reiter-${r.kennung}`} label={r.name} variant={reiter === r.kennung ? 'primary' : 'secondary'} onPress={() => waehleReiter($, r.kennung)} />
        ))}
      </Box>
      {inhalt}
    </Box>
  )
}
