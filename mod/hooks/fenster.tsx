// Das Seitenfenster „Rootwork Harness“: oben der Satz zur letzten Aktion, dann der Kopfstreifen mit drei Kacheln (Arbeitsspeicher, Version, Hinweise), darunter die Reiter Live,
// Einstellungen, Profile und Harness, von denen immer einer sichtbar ist (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“). Der gewählte Reiter steht in $.state. Alles kommt aus
// dem letzten Stand des Harness (`lokal`, harness.ts); solange keiner gelesen ist, steht das da, und ein Teil, der sich nicht lesen ließ, steht als Satz. Die kleine Form (Desktop-App,
// Fenster verkleinert) zeigt Karten in Arbeit, freien Arbeitsspeicher und Hinweise.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal } from '../types'
import { REITER, waehleReiter, zeichneReiter } from './abschnitte'
import { zeichneKopfstreifen } from './kopfstreifen'
import { ABSTAND, FEHLER_STIL, HINWEIS_STIL, KNOPF_SYMBOL, OK_STIL, SCHRIFT, setzeAussehen } from './stil'
import { knopf, setzeSymbole, symbol, symbolFuer, titel, zustandsZeile } from './symbole'
import { W } from './woerter'
import { leseKarten, leseLokal, leseMeldung, leseReiter, setzeMeldung } from './zustand'

export async function baueFenster($: EngineInterface, e: RenderInput<'Pane'>) {
  // Gebaut und geprüft sind nur Desktop-App und Terminal (wie im alten Mod).
  if (e.surface !== 'desktop' && e.surface !== 'terminal') {
    const { Text: Satz } = $.ui.resolve(e)
    return <Satz>{W.fensterTitel}</Satz>
  }
  const { Box, Text, Button } = $.ui.resolve(e)
  const lokal = await leseLokal($)
  if (lokal !== null) {
    setzeAussehen(lokal.werte.aussehen)
    setzeSymbole(lokal.werte.aussehen.symbole)
  }

  // Kleine Form (das Fenster verkleinert, ein schmaler Streifen): was auf einen Blick zu lesen ist. Klicks erreichen sie nicht unbedingt (Typen der App), darum steht hier kein Knopf.
  if (e.props.placement === 'widget') return zeichneKleineForm($, e, lokal)

  const meldung = await leseMeldung($)
  const meldungZeile = meldung !== null && (
    <Box key="meldung" gap={ABSTAND.knoepfe} alignItems="center">
      <Text wrap="wrap">{meldung}</Text>
      {e.surface === 'desktop' ? (
        knopf($, e, 'meldung-zu-knopf', 'x', W.schliessen, () => setzeMeldung($, null))
      ) : (
        <Button key="meldung-zu-knopf" onPress={() => setzeMeldung($, null)}>
          <Text>{KNOPF_SYMBOL.schliessen}</Text>
        </Button>
      )}
    </Box>
  )
  if (lokal === null) {
    return (
      <Box flexDirection="column" gap={ABSTAND.fenster}>
        {meldungZeile}
        {meldung === null && <Text dimColor>{W.liest}</Text>}
      </Box>
    )
  }

  const reiter = await leseReiter($)
  const kopf = await zeichneKopfstreifen($, e, lokal)
  const inhalt = await zeichneReiter($, reiter, e, lokal)
  return (
    <Box flexDirection="column" gap={ABSTAND.fenster}>
      {meldungZeile}
      {lokal.alterHarness && zustandsZeile($, e, HINWEIS_STIL, W.alterHarness(lokal.umstellen), { schluessel: 'alter-harness', umbrechen: true })}
      {lokal.meldungen.length > 0 && (
        <Text key="teile" size={SCHRIFT.klein} dimColor wrap="wrap">
          {lokal.meldungen.join(' ')}
        </Text>
      )}
      {kopf}
      <Box key="reiter" gap={ABSTAND.knoepfe}>
        {REITER.map(r => knopf($, e, `reiter-${r.kennung}`, symbolFuer(r.angabe), r.name, () => waehleReiter($, r.kennung), { variant: reiter === r.kennung ? 'primary' : 'secondary' }))}
      </Box>
      {inhalt}
    </Box>
  )
}

/**
 * Die kleine Form des Fensters: je mit dem Symbol der großen Kachel: Karten in Arbeit, freier Arbeitsspeicher (rot, wenn zu wenig frei) und die Zahl der Hinweise mit dem ersten Grund,
 * solange es welche gibt. Auf dem Terminal, das keine Bilder zeichnet, bleibt es die eine Zeile.
 */
async function zeichneKleineForm($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal | null) {
  const { Box, Text } = $.ui.resolve(e)
  const karten = (await leseKarten($))?.liste.length ?? 0
  if (e.surface !== 'desktop') return <Text>{W.live.anzahl(karten)}</Text>
  if (lokal === null) return <Text>{W.liest}</Text>
  const { speicher, hinweise } = lokal
  const stil = speicher !== null && speicher.freeGb < lokal.werte.untergrenzeGb ? FEHLER_STIL : OK_STIL
  const erster = hinweise[0]
  return (
    <Box key="klein" flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('live'), W.live.anzahl(karten), { schluessel: 'klein-karten' })}
      {speicher !== null && (
        <Box key="klein-speicher" gap={ABSTAND.knoepfe} alignItems="center">
          {symbol($, e, symbolFuer('speicher'), W.kopf.arbeitsspeicher, { farbe: stil.iconFarbe, schluessel: 'klein-speicher-symbol' })}
          <Text color={stil.farbe}>{W.kopf.frei(W.rechner.gb(speicher.freeGb))}</Text>
        </Box>
      )}
      {erster !== undefined && (
        <Box key="klein-hinweise" gap={ABSTAND.knoepfe} alignItems="center">
          {symbol($, e, symbolFuer('hinweise'), W.kopf.hinweise, { farbe: HINWEIS_STIL.iconFarbe, schluessel: 'klein-hinweise-symbol' })}
          <Text color={HINWEIS_STIL.farbe} wrap="wrap">
            {W.kopf.anzahlMitGrund(hinweise.length, erster.grund)}
          </Text>
        </Box>
      )}
    </Box>
  )
}
