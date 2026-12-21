// Der Abschnitt „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte nur kurz plus „öffnen“ (Owner 21.12.2026 auf den Vorschlag, statt aufzuklappen: „Ja, umbauen“): Nummer und Titel, darunter klein grau wer arbeitet, der Weg und das Projekt, dann die
// Kästchen mit „3 von 6“, unten der Knopf, der die Karte öffnet (in der App, oeffnen.ts), und die Zahl der Kommentare. Die Planschritte im Wortlaut und die Kommentare stehen nur in Rootwork oder in der Roadmap; der Mod
// baut die Karte nicht nach. Der Knopf führt entweder nach Rootwork, wenn Rootwork für das Projekt der Karte verbunden ist, oder in die Roadmap des Harness; nie nach GitHub
// (Owner 19.12.2026: „Karte auf rootwork öffnen oder wenn rootwork nicht verbunden ist, Karte auf Roadmap öffnen, weil auf GitHub arbeiten wir normalerweise nie“; Entscheidung 8: „Anzeige ohne
// Rootwork als Artefakt, mit Rootwork in Rootwork“). Ob Rootwork verbunden ist, liest der Mod aus dem Zugangs-Profil (erbe.ts).
// Die Karten stehen im Raster (raster.tsx): zu zweit nebeneinander, wenn das Fenster breit genug ist.
// Im Prototyp stehen die Karten in beispieldaten.ts; später kommen sie als Issues von GitHub (Beschluss zum Kartenmodell: das Issue ist die Karte samt Plan).
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { rootworkVerbindung } from './erbe'
import { kaestchenText } from './kaestchen'
import { oeffneRoadmap, oeffneRootwork } from './oeffnen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, KARTE_BOX, MIN_BREITE, SCHRIFT } from './stil'
import { W, planZahlen } from './woerter'
import { lesePuls, leseWerte } from './zustand'

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const phaseAn = await lesePuls($)
  const werte = await leseWerte($)
  if (KARTEN.length === 0) return <Text>{W.live.keine}</Text>
  const karten: RasterEintrag[] = KARTEN.map(k => {
    const z = planZahlen(k.plan)
    const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
    const verbunden = rootworkVerbindung(werte, { ebene: 'projekt', projekt: k.projekt, sitzung: '' }).verbunden
    const oeffnen = () => (verbunden ? oeffneRootwork($, k.adresse.rootwork) : oeffneRoadmap($, k.projekt))
    return {
      key: `karte-${k.nummer}`,
      baue: () => (
        <Box key={`karte-${k.nummer}`} {...KARTE_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">{`#${k.nummer} ${k.titel}`}</Text>
          <Text size={SCHRIFT.klein} dimColor wrap="wrap">
            {`${wer} · ${W.weg[k.weg]} · ${k.projekt}`}
          </Text>
          <Box key={`karte-${k.nummer}-plan`} gap={ABSTAND.knoepfe}>
            {kaestchenText(Text, k.plan, phaseAn)}
            <Text dimColor>{W.live.von(z.erledigt, z.gesamt)}</Text>
          </Box>
          <Box key={`karte-${k.nummer}-aktionen`} gap={ABSTAND.knoepfe} alignItems="center">
            <Button key={`karte-${k.nummer}-oeffnen`} label={verbunden ? W.live.oeffnenRootwork : W.live.oeffnenRoadmap} variant="secondary" onPress={oeffnen} />
            <Text size={SCHRIFT.klein} dimColor>
              {W.live.kommentare(k.kommentare.length)}
            </Text>
          </Box>
        </Box>
      ),
    }
  })
  return <Box key="live">{zeichneRaster($, e, 'live-raster', fensterBreite(e), MIN_BREITE.karte, karten)}</Box>
}
