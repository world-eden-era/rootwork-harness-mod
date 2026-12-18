// Der Abschnitt „Harness“: Version, Aktualisieren, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts.
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“), Entscheidung 22 („Jedes Projekt bekommt die Aktualisierung des Harness. Es braucht einen Import-Skill für
// Projekte, der Roadmap, Karten und die Arbeitspakete der Karten anlegt und sauber einsortiert.“). Der Schalter „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt
// auf jeden fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder ausstellen können.“); die Vorgabe „Aus“ ist abgeleitet.
// Die Roadmap steht in einer eigenen Karte, nicht mehr neben dem Importieren (Owner 19.12.2026: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“): Sie sagt, wo
// Karten und Phasen stehen, in Rootwork oder in der Roadmap des Harness, nie in beiden (Entscheidung 8; Owner 19.12.2026: „Deshalb ist das entweder oder“), und öffnet genau diese. Das Importieren
// hat seinen Ablauf in abschnitt-import.tsx. Im Prototyp tut das Aktualisieren nichts außer einem Satz; die Links öffnen wirklich.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung } from '../types'
import { ROADMAP_ADRESSE, ROOTWORK_ADRESSE, VERSION } from './beispieldaten'
import { rootworkVerbindung } from './erbe'
import { zeichneImport } from './abschnitt-import'
import { ABSTAND, KARTE_BOX, SCHRIFT } from './stil'
import { W } from './woerter'
import { aendereWerte, leseWerte, setzeMeldung } from './zustand'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select, Link } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const neuer = VERSION.neuester !== VERSION.installiert
  const verbindung = rootworkVerbindung(werte, { ebene: 'harness', projekt: '', sitzung: '' })
  const importKarte = await zeichneImport($, e)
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
      <Box key="harness-roadmap" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        <Text weight={SCHRIFT.name}>{W.harness.roadmapTitel}</Text>
        <Text wrap="wrap">{verbindung.verbunden ? W.harness.roadmapRootwork(verbindung.konto ?? '') : W.harness.roadmapOhne}</Text>
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.roadmapWie}
        </Text>
        <Link
          key="harness-roadmap-link"
          href={verbindung.verbunden ? ROOTWORK_ADRESSE : ROADMAP_ADRESSE}
          label={verbindung.verbunden ? W.harness.roadmapOeffnenRootwork : W.harness.roadmapOeffnen}
        />
      </Box>
      {importKarte}
    </Box>
  )
}
