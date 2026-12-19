// Das Feld „Arbeitsspeicher“ in den Einstellungen (Karte „Allgemein“): die Untergrenze (wählbar von 2 bis 4 GB, alte Einstellung `overrides.freeRamFloorGb`, Vorgabe 4 GB) und der Satz, was der
// Zustand heißt (Owner 16.12.2026: das alte Dashboard „prüft, wie viel RAM uns so frei ist“, damit große Prozesse „nicht den kompletten Rechner zum Abschmieren bringen“). Der freie Arbeitsspeicher
// selbst steht als Kachel im Kopfstreifen (kopfstreifen.tsx; Owner 18.12.2026: „Reiter und Kopfstreifen“). Die Zahlen sind im Prototyp Beispieldaten in der Form von `measure.mjs ram`.
// Das Feld steht im Raster neben Arbeitsweg und Zugangs-Profil (raster.tsx) und wächst auf die Höhe seiner Zeile.
import type { EngineInterface, RenderInput } from 'claude-code'

import { RECHNER } from './beispieldaten'
import { ABSTAND, FEHLER_STIL, FELD_BOX, OK_STIL, SCHRIFT } from './stil'
import { titel, zustandsZeichen } from './symbole'
import { W } from './woerter'
import { aendereWerte, leseWerte } from './zustand'

/** Die wählbaren Untergrenzen (alte Einstellung `overrides.freeRamFloorGb`: 2 bis 4 GB); die Kachel „Arbeitsspeicher“ im Kopfstreifen wählt aus derselben Liste. */
export const GRENZEN_GB = [2, 3, 4] as const

export async function zeichneRechner($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const genug = RECHNER.freeGb >= werte.untergrenzeGb
  const stil = genug ? OK_STIL : FEHLER_STIL
  return (
    <Box key="rechner" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
      {titel($, e, 'memory-stick', W.rechner.titel, { schluessel: 'rechner-titel', weight: SCHRIFT.name })}
      <Select
        key="rechner-untergrenze"
        label={W.rechner.untergrenze}
        options={GRENZEN_GB.map(n => ({ value: String(n), label: W.rechner.gbGanz(n) }))}
        value={String(werte.untergrenzeGb)}
        onSelect={wert => aendereWerte($, alt => ({ ...alt, untergrenzeGb: Number(wert) }))}
      />
      <Box key="rechner-zustand" gap={ABSTAND.knoepfe}>
        {zustandsZeichen($, e, stil, genug ? W.rechner.genug : W.rechner.zuWenig)}
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {genug ? W.rechner.genug : W.rechner.zuWenig}
        </Text>
      </Box>
    </Box>
  )
}
