// Der Abschnitt „Rechner“: der freie Arbeitsspeicher, die Untergrenze und der Zustand (Owner 16.12.2026: das alte Dashboard „prüft, wie viel RAM uns so frei ist“, damit große Prozesse „nicht
// den kompletten Rechner zum Abschmieren bringen“; Owner 18.12.2026 im Auswahlfenster: „Abschnitt „Rechner“ im Seitenfenster“). Die Untergrenze ist einstellbar von 2 bis 4 GB (alte Einstellung
// `overrides.freeRamFloorGb`, Vorgabe 4 GB). Zustand: genug frei (grün ✓), zu wenig frei (rot ✘). Die Zahlen sind im Prototyp Beispieldaten in der Form von `measure.mjs ram`.
import type { EngineInterface, RenderInput } from 'claude-code'

import { RECHNER } from './beispieldaten'
import { ABSTAND, FEHLER_STIL, OK_STIL, SCHRIFT } from './stil'
import { W } from './woerter'
import { aendereWerte, leseWerte } from './zustand'

const GRENZEN_GB = [2, 3, 4] as const

export async function zeichneRechner($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const genug = RECHNER.freeGb >= werte.untergrenzeGb
  const stil = genug ? OK_STIL : FEHLER_STIL
  return (
    <Box key="rechner" flexDirection="column" gap={ABSTAND.zeile}>
      <Box key="rechner-frei" flexDirection="column">
        <Text weight={SCHRIFT.name}>{W.rechner.frei}</Text>
        <Text>{W.rechner.von(W.rechner.gb(RECHNER.freeGb), W.rechner.gb(RECHNER.totalGb))}</Text>
      </Box>
      <Box key="rechner-zustand" gap={ABSTAND.knoepfe}>
        <Text color={stil.farbe}>{stil.symbol}</Text>
        <Text wrap="wrap">{genug ? W.rechner.genug : W.rechner.zuWenig}</Text>
      </Box>
      <Select
        key="rechner-untergrenze"
        label={W.rechner.untergrenze}
        options={GRENZEN_GB.map(n => ({ value: String(n), label: W.rechner.gbGanz(n) }))}
        value={String(werte.untergrenzeGb)}
        onSelect={wert => aendereWerte($, alt => ({ ...alt, untergrenzeGb: Number(wert) }))}
      />
    </Box>
  )
}
