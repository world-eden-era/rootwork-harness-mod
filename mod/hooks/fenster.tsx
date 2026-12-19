// Das Seitenfenster „Rootwork Harness“: oben ein Satz, dass es ein Prototyp mit Beispieldaten ist, dann der Kopfstreifen mit drei Kacheln (Arbeitsspeicher, Version, Hinweise), darunter die Reiter
// Live, Einstellungen, Profile und Harness, von denen immer einer sichtbar ist (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“; Auftrag: „richtig modernes Design“). Der gewählte Reiter
// steht in $.state. Die kleine Form (Desktop-App, Fenster verkleinert) zeigt eine Zeile: wie viele Karten in Arbeit sind.
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN, RECHNER } from './beispieldaten'
import { REITER, zeichneReiter } from './abschnitte'
import { zaehleHinweise } from './abschnitt-hinweise'
import { zeichneKopfstreifen } from './kopfstreifen'
import { ABSTAND, FEHLER_STIL, HINWEIS_STIL, KNOPF_SYMBOL, OK_STIL, SCHRIFT } from './stil'
import { symbol, titel } from './symbole'
import { W } from './woerter'
import { leseMeldung, leseReiter, leseWerte, setzeMeldung, waehleReiter } from './zustand'

export async function baueFenster($: EngineInterface, e: RenderInput<'Pane'>) {
  // Gebaut und geprüft sind nur Desktop-App und Terminal (wie im alten Mod).
  if (e.surface !== 'desktop' && e.surface !== 'terminal') {
    const { Text: Satz } = $.ui.resolve(e)
    return <Satz>{W.prototyp}</Satz>
  }
  const { Box, Text, Button } = $.ui.resolve(e)

  // Kleine Form (das Fenster verkleinert, ein schmaler Streifen): was auf einen Blick zu lesen ist, mit denselben Symbolen wie das große Fenster: Karten in Arbeit, freier Arbeitsspeicher,
  // Hinweise. Klicks erreichen sie nicht unbedingt (Typen der App), darum steht hier kein Knopf. Auf dem Terminal bleibt es die eine Zeile.
  if (e.props.placement === 'widget') return zeichneKleineForm($, e)

  const reiter = await leseReiter($)
  const meldung = await leseMeldung($)
  /** Der Knopf, der die Rückmeldung schließt: das Wort „Schließen“ mit dem Symbol „x“ davor; auf dem Terminal das Zeichen. Das Symbol steht neben dem Knopf, nicht in ihm (leiste.tsx). */
  const schliessen = symbol($, e, 'x', W.schliessen, { schluessel: 'meldung-zu-symbol' })
  const kopf = await zeichneKopfstreifen($, e)
  const inhalt = await zeichneReiter($, reiter, e)
  return (
    <Box flexDirection="column" gap={ABSTAND.fenster}>
      <Text size={SCHRIFT.klein} dimColor wrap="wrap">
        {W.prototyp}
      </Text>
      <Text key="messzeile" size={SCHRIFT.klein} dimColor>
        {W.messzeile(e.surface, e.props.placement, e.props.bodyColumns)}
      </Text>
      {meldung !== null && (
        <Box key="meldung" gap={ABSTAND.knoepfe} alignItems="center">
          <Text wrap="wrap">{meldung}</Text>
          {schliessen}
          {schliessen === null ? (
            <Button key="meldung-zu-knopf" onPress={() => setzeMeldung($, null)}>
              <Text>{KNOPF_SYMBOL.schliessen}</Text>
            </Button>
          ) : (
            <Button key="meldung-zu-knopf" label={W.schliessen} onPress={() => setzeMeldung($, null)} />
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

/**
 * Die kleine Form des Fensters: was auf einen Blick zu lesen ist, je mit dem Symbol der großen Kachel: Karten in Arbeit, freier Arbeitsspeicher (rot, wenn zu wenig frei) und die Zahl der Hinweise,
 * solange es welche gibt. Auf dem Terminal, das keine Bilder zeichnet, bleibt es die eine Zeile.
 */
async function zeichneKleineForm($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text } = $.ui.resolve(e)
  if (e.surface !== 'desktop') return <Text>{W.live.anzahl(KARTEN.length)}</Text>
  const werte = await leseWerte($)
  const speicher = RECHNER.freeGb >= werte.untergrenzeGb ? OK_STIL : FEHLER_STIL
  const hinweise = zaehleHinweise()
  return (
    <Box key="klein" flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, 'square-kanban', W.live.anzahl(KARTEN.length), { schluessel: 'klein-karten' })}
      <Box key="klein-speicher" gap={ABSTAND.knoepfe} alignItems="center">
        {symbol($, e, 'memory-stick', W.kopf.arbeitsspeicher, { farbe: speicher.iconFarbe, schluessel: 'klein-speicher-symbol' })}
        <Text color={speicher.farbe}>{W.kopf.frei(W.rechner.gb(RECHNER.freeGb))}</Text>
      </Box>
      {hinweise > 0 && (
        <Box key="klein-hinweise" gap={ABSTAND.knoepfe} alignItems="center">
          {symbol($, e, HINWEIS_STIL.icon, W.kopf.anzahl(hinweise), { farbe: HINWEIS_STIL.iconFarbe, schluessel: 'klein-hinweise-symbol' })}
          <Text color={HINWEIS_STIL.farbe}>{W.kopf.anzahl(hinweise)}</Text>
        </Box>
      )}
    </Box>
  )
}
