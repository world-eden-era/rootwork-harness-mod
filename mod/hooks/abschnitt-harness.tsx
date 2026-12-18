// Der Abschnitt „Harness“: Version, Aktualisieren, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts.
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“), Entscheidung 22 („Jedes Projekt bekommt die Aktualisierung des Harness. Es braucht einen Import-Skill für
// Projekte, der Roadmap, Karten und die Arbeitspakete der Karten anlegt und sauber einsortiert.“). Wie diese Knöpfe aussehen, ist abgeleitet und noch nicht mit dem Owner geklärt (docs/klaerung.md). Der Schalter
// „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt auf jeden fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder
// ausstellen können.“); die Vorgabe „Aus“ ist abgeleitet. Die Karten (Rahmen) gehören zum neuen Aufbau vom 18.12.2026 („Reiter und Kopfstreifen“). Im Prototyp tun die zwei Knöpfe nichts außer einem Satz; die Roadmap öffnet der Link wirklich.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung } from '../types'
import { ROADMAP_ADRESSE, VERSION } from './beispieldaten'
import { ABSTAND, KARTE_BOX, SCHRIFT } from './stil'
import { W } from './woerter'
import { aendereWerte, leseWerte, setzeMeldung } from './zustand'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select, Link } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const neuer = VERSION.neuester !== VERSION.installiert
  return (
    <Box key="harness" flexDirection="column" gap={ABSTAND.block}>
      <Box key="harness-version" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        <Box key="harness-version-text" flexDirection="column">
          <Text weight={SCHRIFT.name}>{`${W.harness.version} ${VERSION.installiert}`}</Text>
          <Text size={SCHRIFT.klein} dimColor>
            {neuer ? W.harness.neuester(VERSION.neuester) : W.harness.aktuell}
          </Text>
        </Box>
        <Button
          key="harness-aktualisieren"
          label={W.harness.aktualisieren}
          variant={neuer ? 'primary' : 'secondary'}
          onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.aktualisieren))}
        />
      </Box>
      <Box key="harness-automatik" {...KARTE_BOX} flexDirection="column">
        <Select
          key="harness-aktualisierung"
          label={W.harness.aktualisierung}
          options={ARTEN.map(a => ({ value: a, label: W.harness[a] }))}
          value={werte.aktualisierung}
          onSelect={wert => aendereWerte($, alt => ({ ...alt, aktualisierung: wert === 'automatisch' ? 'automatisch' : 'handarbeit' }))}
        />
      </Box>
      <Box key="harness-weitere" {...KARTE_BOX} gap={ABSTAND.knoepfe} alignItems="center">
        <Link href={ROADMAP_ADRESSE} label={W.harness.roadmap} />
        <Button key="harness-importieren" label={W.harness.importieren} onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.importieren))} />
      </Box>
    </Box>
  )
}
