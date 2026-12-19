// Der Abschnitt „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte: Nummer und Titel, darunter klein grau wer arbeitet, der Weg und das Projekt, dann die Kästchen mit „3 von 6“, unten ein Knopf „Mehr anzeigen“ (Owner 19.12.2026: die „komischen
// kleinen Aufklapppfeile“ gefallen nicht, darum ein Knopf mit Wort statt eines Zeigers vor dem Namen). Aufgeklappt (abgeleitet, noch nicht mit dem Owner geklärt): der Plan mit dem Wortlaut jedes
// Schritts, die Kommentare der Sitzungen an der Karte (Entscheidung 13) und der Link, der die Karte öffnet. Der Link geht entweder nach Rootwork, wenn Rootwork für das Projekt der Karte
// verbunden ist, oder in die Roadmap des Harness; nie nach GitHub (Owner 19.12.2026: „Karte auf rootwork öffnen oder wenn rootwork nicht verbunden ist, Karte auf Roadmap öffnen, weil auf GitHub
// arbeiten wir normalerweise nie“; Entscheidung 8: „Anzeige ohne Rootwork als Artefakt, mit Rootwork in Rootwork“). Ob Rootwork verbunden ist, liest der Mod aus dem Zugangs-Profil (erbe.ts).
// Die Karten stehen im Raster (raster.tsx): zu zweit nebeneinander, wenn das Fenster breit genug ist, und eine aufgeklappte Karte nimmt eine ganze Zeile, damit Plan und Kommentare Platz haben.
// Im Prototyp stehen die Karten in beispieldaten.ts; später kommen sie als Issues von GitHub (Beschluss zum Kartenmodell: das Issue ist die Karte samt Plan).
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { rootworkVerbindung } from './erbe'
import { kaestchenFarbe, kaestchenText } from './kaestchen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, KAESTCHEN_ZEICHEN, KARTE_BOX, MIN_BREITE, SCHRIFT } from './stil'
import { W, planZahlen } from './woerter'
import { leseAufgeklappt, lesePuls, leseWerte, wechsleAufgeklappt } from './zustand'

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Link } = $.ui.resolve(e)
  const offen = await leseAufgeklappt($)
  const phaseAn = await lesePuls($)
  const werte = await leseWerte($)
  if (KARTEN.length === 0) return <Text>{W.live.keine}</Text>
  const karten: RasterEintrag[] = KARTEN.map(k => {
    const kennung = `karte:${k.nummer}`
    const auf = offen[kennung] ?? false
    const z = planZahlen(k.plan)
    const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
    const verbunden = rootworkVerbindung(werte, { ebene: 'projekt', projekt: k.projekt, sitzung: '' }).verbunden
    const ziel = verbunden ? { href: k.adresse.rootwork, text: W.live.oeffnenRootwork } : { href: k.adresse.roadmap, text: W.live.oeffnenRoadmap }
    return {
      key: `karte-${k.nummer}`,
      breit: auf,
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
          {auf && (
            <Box key={`karte-${k.nummer}-detail`} flexDirection="column" gap={ABSTAND.zeile}>
              <Text weight={SCHRIFT.name}>{W.live.plan}</Text>
              {k.plan.map((s, i) => (
                <Box key={`schritt-${k.nummer}-${i}`} gap={ABSTAND.knoepfe}>
                  <Text color={kaestchenFarbe(s.stand, phaseAn)}>{KAESTCHEN_ZEICHEN}</Text>
                  <Text wrap="wrap">{s.text}</Text>
                </Box>
              ))}
              <Text weight={SCHRIFT.name}>{W.live.kommentare}</Text>
              {k.kommentare.length === 0 && <Text dimColor>{W.live.keineKommentare}</Text>}
              {k.kommentare.map((c, i) => (
                <Box key={`kommentar-${k.nummer}-${i}`} flexDirection="column">
                  <Text size={SCHRIFT.klein} dimColor>
                    {`${c.sitzung} · ${c.zeit}`}
                  </Text>
                  <Text wrap="wrap">{c.text}</Text>
                </Box>
              ))}
            </Box>
          )}
          <Box key={`karte-${k.nummer}-aktionen`} gap={ABSTAND.knoepfe} alignItems="center">
            <Button key={`karte-${k.nummer}-mehr`} label={auf ? W.live.weniger : W.live.mehr} onPress={() => wechsleAufgeklappt($, kennung, false)} />
            {auf && <Link key={`karte-${k.nummer}-link`} href={ziel.href} label={ziel.text} />}
          </Box>
        </Box>
      ),
    }
  })
  return <Box key="live">{zeichneRaster($, e, 'live-raster', fensterBreite(e), MIN_BREITE.karte, karten)}</Box>
}
