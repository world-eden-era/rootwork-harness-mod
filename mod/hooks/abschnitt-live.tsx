// Der Reiter „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte nur kurz plus „öffnen“ (Owner 21.12.2026 auf den Vorschlag, statt aufzuklappen: „Ja, umbauen“): Nummer und Titel, darunter klein grau wer arbeitet, der Weg und das Projekt, dann die
// Kästchen mit „3 von 6“, unten der Knopf, der die Karte öffnet (in der App, oeffnen.ts), und die Zahl der Kommentare. Die Planschritte im Wortlaut und die Kommentare stehen nur in Rootwork
// oder in der Roadmap; der Mod baut die Karte nicht nach. Der Knopf führt entweder nach Rootwork, wenn Rootwork für das Projekt der Karte verbunden ist, oder in die Roadmap des Harness; nie
// nach GitHub (Owner 19.12.2026: „Karte auf rootwork öffnen oder wenn rootwork nicht verbunden ist, Karte auf Roadmap öffnen, weil auf GitHub arbeiten wir normalerweise nie“).
// Ist der Statuskommentar der Sitzung älter als eingestellt (`live.stillMinuten`), blinkt nichts mehr, und darunter steht „keine Meldung seit …“.
// Die Karten stehen im Raster (raster.tsx): zu zweit nebeneinander, wenn das Fenster breit genug ist.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Lokal, Schritt } from '../types'
import { rootworkVerbindung } from './erbe'
import { kaestchenText } from './kaestchen'
import { oeffneRoadmap, oeffneRootwork, rootworkProjekt } from './oeffnen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, HINWEIS_STIL, MIN_BREITE, SCHRIFT } from './stil'
import { knopf, zustandsZeile } from './symbole'
import { W, planZahlen } from './woerter'
import { leseKarten, lesePuls } from './zustand'

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text } = $.ui.resolve(e)
  const stand = await leseKarten($)
  if (stand === null) return <Text dimColor>{W.liest}</Text>
  const phaseAn = await lesePuls($)
  const jetzt = await $.clock.now()
  const karten: RasterEintrag[] = stand.liste.map(k => {
    const z = planZahlen(k.plan)
    const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
    const verbindung = rootworkVerbindung(lokal, { ebene: 'projekt', projekt: k.projekt, sitzung: '' })
    const stilleMinuten = k.zuletzt === undefined || !k.plan.some(s => s.stand === 'laeuft') ? 0 : Math.floor((jetzt - k.zuletzt) / 60_000)
    const still = stilleMinuten > lokal.werte.live.stillMinuten
    const plan: readonly Schritt[] = still ? k.plan.map(s => (s.stand === 'laeuft' ? { ...s, stand: 'offen' as const } : s)) : k.plan
    const oeffnen = () =>
      verbindung.adresse !== null ? oeffneRootwork($, k.adresse.rootwork || rootworkProjekt(verbindung.adresse, k.projekt)) : oeffneRoadmap($, lokal.roadmap, k.projekt, k.nummer)
    const schluessel = `karte-${k.projekt}-${k.nummer}`
    return {
      key: schluessel,
      baue: () => (
        <Box key={schluessel} {...ABSCHNITT_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">{`#${k.nummer} ${k.titel}`}</Text>
          <Text size={SCHRIFT.klein} dimColor wrap="wrap">
            {`${wer} · ${W.weg[k.weg]} · ${k.projekt}`}
          </Text>
          <Box key={`${schluessel}-plan`} gap={ABSTAND.knoepfe}>
            {kaestchenText(Text, plan, phaseAn)}
            <Text dimColor>{W.live.von(z.erledigt, z.gesamt)}</Text>
          </Box>
          {still && zustandsZeile($, e, HINWEIS_STIL, W.live.still(W.live.minuten(stilleMinuten)), { schluessel: `${schluessel}-still`, klein: true })}
          <Box key={`${schluessel}-aktionen`} gap={ABSTAND.knoepfe} alignItems="center">
            {knopf($, e, `${schluessel}-oeffnen`, 'external-link', verbindung.verbunden ? W.live.oeffnenRootwork : W.live.oeffnenRoadmap, oeffnen, { variant: 'secondary' })}
            <Text size={SCHRIFT.klein} dimColor>
              {W.live.kommentare(k.kommentare.length)}
            </Text>
          </Box>
        </Box>
      ),
    }
  })
  const saetze = [...(stand.fehler === null ? [] : [stand.fehler]), ...stand.meldungen]
  return (
    <Box key="live" flexDirection="column" gap={ABSTAND.block}>
      {saetze.length > 0 && (
        <Text key="live-saetze" size={SCHRIFT.klein} dimColor wrap="wrap">
          {saetze.join(' ')}
        </Text>
      )}
      {karten.length === 0 ? stand.fehler === null && <Text>{W.live.keine}</Text> : zeichneRaster($, e, 'live-raster', fensterBreite(e), MIN_BREITE.karte, karten)}
    </Box>
  )
}
