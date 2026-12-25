// Das Seitenfenster „Rootwork Harness“: oben der Satz zur letzten Aktion, die Frage „Was für eine Sitzung?“, solange sie offen ist, der Kopf mit Arbeitsspeicher, Version, Repo und Art der
// Sitzung, die Hinweise und darunter die Reiter Live, Einstellungen, Profile und Harness, von denen immer einer sichtbar ist (Owner 18.12.2026: „Reiter und Kopfstreifen (Empfehlung)“). Der
// gewählte Reiter steht in $.state. Alles kommt aus dem letzten Stand des Harness (`lokal`, harness.ts); solange keiner gelesen ist, steht das da, lässt er sich nicht lesen, steht der Grund mit
// „Neu laden“, und ein Teil, der sich nicht lesen ließ, steht als Satz. Kein Element ist breiter als das Fenster: Reihen brechen um, Knöpfe kürzen sich (breite.ts). Die kleine Form
// (Desktop-App, Fenster verkleinert) zeigt Karten in Arbeit, freien Arbeitsspeicher und Hinweise.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal } from '../types'
import { zeichneHinweise } from './abschnitt-hinweise'
import { zeichneStart } from './abschnitt-start'
import { REITER, waehleReiter, zeichneReiter } from './abschnitte'
import { fensterBreite } from './breite'
import { neuLaden } from './harness'
import { speicherKnapp } from './hinweise'
import { zeichneKopfstreifen } from './kopfstreifen'
import { LEISTE_KNOPF } from './oeffnen'
import { zeichneOeffnung } from './oeffnung'
import { ABSTAND, FEHLER_STIL, HINWEIS_STIL, OK_STIL, SCHRIFT, setzeAussehen, setzeRand } from './stil'
import { knopf, setzeSymbole, symbol, symbolFuer, titel, zustandsZeichen } from './symbole'
import { W } from './woerter'
import { leseKarten, leseLokal, leseMeldung, leseOeffnung, leseReiter, leseStandFehler, setzeMeldung } from './zustand'

export async function baueFenster($: EngineInterface, e: RenderInput<'Pane'>) {
  // Gebaut und geprüft sind nur Desktop-App und Terminal (wie im alten Mod).
  if (e.surface !== 'desktop' && e.surface !== 'terminal') {
    const { Text: Satz } = $.ui.resolve(e)
    return <Satz>{W.fensterTitel}</Satz>
  }
  const { Box, Text } = $.ui.resolve(e)
  setzeRand(e.props.bodyColumns)
  const lokal = await leseLokal($)
  if (lokal !== null) {
    setzeAussehen(lokal.werte.aussehen)
    setzeSymbole(lokal.werte.aussehen.symbole)
  }

  // Kleine Form (das Fenster verkleinert, ein schmaler Streifen): was auf einen Blick zu lesen ist. Klicks erreichen sie nicht unbedingt (Typen der App), darum steht hier kein Knopf.
  if (e.props.placement === 'widget') return zeichneKleineForm($, e, lokal)

  const platz = fensterBreite(e)
  const meldung = await leseMeldung($)
  const standFehler = await leseStandFehler($)
  const oben = [
    standFehler !== null && (
      <Box key="stand-fehler" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
        <Box key="stand-fehler-satz" columnGap={ABSTAND.knoepfe}>
          {zustandsZeichen($, e, FEHLER_STIL, W.hinweise.titel)}
          <Text wrap="wrap">{W.leiste.standFehlt(standFehler)}</Text>
        </Box>
        {knopf($, e, 'neu-laden', 'refresh-cw', W.leiste.neuLaden, () => neuLaden($), { platz, variant: 'primary' })}
      </Box>
    ),
    meldung !== null && (
      <Box key="meldung" columnGap={ABSTAND.angaben} flexWrap="wrap" alignItems="center">
        <Text key="meldung-satz" wrap="wrap">
          {meldung}
        </Text>
        {knopf($, e, 'meldung-zu-knopf', 'x', W.schliessen, () => setzeMeldung($, null), { platz })}
      </Box>
    ),
    // Aus der Leiste über dem Chat geöffnet: Dort ist für die Antwort kein Platz.
    zeichneOeffnung($, e, await leseOeffnung($), LEISTE_KNOPF, platz),
  ]
  if (lokal === null) {
    return (
      <Box flexDirection="column" gap={ABSTAND.fenster}>
        {oben}
        {standFehler === null && <Text dimColor>{W.liest}</Text>}
      </Box>
    )
  }

  const reiter = await leseReiter($)
  const frage = await zeichneStart($, e, lokal)
  const inhalt = await zeichneReiter($, reiter, e, lokal)
  return (
    <Box flexDirection="column" gap={ABSTAND.fenster}>
      {oben}
      {frage}
      {zeichneKopfstreifen($, e, lokal)}
      {lokal.meldungen.length > 0 && (
        <Text key="teile" size={SCHRIFT.klein} dimColor wrap="wrap">
          {lokal.meldungen.join(' ')}
        </Text>
      )}
      {zeichneHinweise($, e, lokal, reiter)}
      <Box key="reiter" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
        {REITER.map(r => knopf($, e, `reiter-${r.kennung}`, symbolFuer(r.angabe), r.name, () => waehleReiter($, r.kennung), { platz, variant: reiter === r.kennung ? 'primary' : 'secondary' }))}
      </Box>
      {inhalt}
    </Box>
  )
}

/**
 * Die kleine Form des Fensters: je mit seinem Symbol: Karten in Arbeit, freier Arbeitsspeicher (rot, wenn zu wenig frei) und die Zahl der Hinweise mit dem ersten Grund,
 * solange es welche gibt. Auf dem Terminal, das keine Bilder zeichnet, bleibt es die eine Zeile.
 */
async function zeichneKleineForm($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal | null) {
  const { Box, Text } = $.ui.resolve(e)
  const karten = (await leseKarten($))?.liste.length ?? 0
  if (e.surface !== 'desktop') return <Text>{W.live.anzahl(karten)}</Text>
  if (lokal === null) return <Text>{W.liest}</Text>
  const { speicher, hinweise } = lokal
  const stil = speicherKnapp(lokal) ? FEHLER_STIL : OK_STIL
  const erster = hinweise[0]
  return (
    <Box key="klein" flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('live'), W.live.anzahl(karten), { schluessel: 'klein-karten' })}
      {speicher !== null && (
        <Box key="klein-speicher" columnGap={ABSTAND.knoepfe} alignItems="center">
          {symbol($, e, symbolFuer('speicher'), W.kopf.arbeitsspeicher, { farbe: stil.iconFarbe, schluessel: 'klein-speicher-symbol' })}
          <Text color={stil.farbe}>{W.kopf.frei(W.rechner.gb(speicher.freeGb))}</Text>
        </Box>
      )}
      {erster !== undefined && (
        <Box key="klein-hinweise" columnGap={ABSTAND.knoepfe} alignItems="center">
          {symbol($, e, symbolFuer('hinweise'), W.hinweise.titel, { farbe: HINWEIS_STIL.iconFarbe, schluessel: 'klein-hinweise-symbol' })}
          <Text color={HINWEIS_STIL.farbe} wrap="wrap">
            {W.hinweise.anzahlMitGrund(hinweise.length, erster.grund)}
          </Text>
        </Box>
      )}
    </Box>
  )
}
