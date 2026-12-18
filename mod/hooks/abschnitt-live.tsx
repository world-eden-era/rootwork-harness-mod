// Der Abschnitt „Live“: die Karten, an denen gerade gearbeitet wird, mit dem Plan als Kästchen (Owner 18.12.2026 im Auswahlfenster: „Karten in Arbeit mit Plan (Empfehlung)“).
// Je Karte: Nummer und Titel (klappt auf), darunter klein grau wer arbeitet, der Weg und das Projekt, dann die Kästchen mit „3 von 6“. Aufgeklappt (abgeleitet, noch nicht mit dem
// Owner geklärt): der Plan mit dem Wortlaut jedes Schritts, die Kommentare der Sitzungen an der Karte (Entscheidung 13) und der Link auf die Karte bei GitHub.
// Im Prototyp stehen die Karten in beispieldaten.ts; später kommen sie als Issues von GitHub (Beschluss zum Kartenmodell: das Issue ist die Karte samt Plan).
import type { EngineInterface, RenderInput } from 'claude-code'

import { KARTEN } from './beispieldaten'
import { kaestchenFarbe, kaestchenText } from './kaestchen'
import { ABSTAND, KAESTCHEN_ZEICHEN, KARTE_BOX, SCHRIFT, ZEIGER } from './stil'
import { W, planZahlen } from './woerter'
import { leseAufgeklappt, lesePuls, wechsleAufgeklappt } from './zustand'

export async function zeichneLive($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Link } = $.ui.resolve(e)
  const offen = await leseAufgeklappt($)
  const phaseAn = await lesePuls($)
  if (KARTEN.length === 0) return <Text>{W.live.keine}</Text>
  return (
    <Box key="live" flexDirection="column" gap={ABSTAND.block}>
      {KARTEN.map(k => {
        const kennung = `karte:${k.nummer}`
        const auf = offen[kennung] ?? false
        const z = planZahlen(k.plan)
        const wer = k.agententyp === null ? W.live.sitzungArbeitet : W.live.arbeitet(W.agent[k.agententyp])
        return (
          <Box key={`karte-${k.nummer}`} {...KARTE_BOX} flexDirection="column">
            <Button key={`karte-${k.nummer}-kopf`} plain onPress={() => wechsleAufgeklappt($, kennung, false)}>
              <Text weight={SCHRIFT.name}>{`${auf ? ZEIGER.auf : ZEIGER.zu} #${k.nummer} ${k.titel}`}</Text>
            </Button>
            <Box key={`karte-${k.nummer}-inhalt`} paddingLeft={ABSTAND.einzug} flexDirection="column" gap={ABSTAND.zeile}>
              <Text size={SCHRIFT.klein} dimColor>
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
                  <Link href={k.adresse} label={W.live.oeffnen} />
                </Box>
              )}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
