// Der Abschnitt „Harness“: Version, Aktualisieren, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts.
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“), Entscheidung 22 („Jedes Projekt bekommt die Aktualisierung des Harness. Es braucht einen Import-Skill für
// Projekte, der Roadmap, Karten und die Arbeitspakete der Karten anlegt und sauber einsortiert.“). Der Schalter „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt
// auf jeden fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder ausstellen können.“); die Vorgabe „Aus“ ist abgeleitet.
// Die Roadmap steht in einer eigenen Karte, nicht neben dem Importieren (Owner 19.12.2026: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“): Sie sagt, wo
// Karten und Phasen stehen, in Rootwork oder in der Roadmap des Harness, nie in beiden (Entscheidung 8; Owner 19.12.2026: „Deshalb ist das entweder oder“), und öffnet genau diese. Das Importieren
// hat seinen Ablauf in abschnitt-import.tsx. Im Prototyp tut das Aktualisieren nichts außer einem Satz; die Knöpfe zum Öffnen öffnen wirklich, in der App und beim Projekt der Sitzung (oeffnen.ts).
// Aufbau nach dem Raster (raster.tsx; Owner 19.12.2026: „bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn“): die zwei schmalen Einstellungen der
// Aktualisierung, Version mit Knopf und der Schalter, stehen als Felder in einer Karte nebeneinander; Roadmap und Importieren sind Karten über die ganze Breite, weil ihr Text lang ist.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung } from '../types'
import { AKTUELL, VERSION } from './beispieldaten'
import { rootworkVerbindung } from './erbe'
import { zeichneImport } from './abschnitt-import'
import { oeffneRoadmap, oeffneRootwork, rootworkProjekt } from './oeffnen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, FELD_BOX, KARTE_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { titel } from './symbole'
import { W } from './woerter'
import { aendereWerte, leseWerte, setzeMeldung } from './zustand'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const neuer = VERSION.neuester !== VERSION.installiert
  const verbindung = rootworkVerbindung(werte, { ebene: 'harness', projekt: '', sitzung: '' })
  const importKarte = await zeichneImport($, e)
  const innen = fensterBreite(e) - RASTER.karteInnen
  const aktualisierung: RasterEintrag[] = [
    {
      key: 'harness-version',
      baue: () => (
        <Box key="harness-version" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="harness-version-text" flexDirection="column">
            <Text weight={SCHRIFT.name}>{`${W.harness.version} ${VERSION.installiert}`}</Text>
            <Text size={SCHRIFT.klein} dimColor wrap="wrap">
              {neuer ? W.harness.neuester(VERSION.neuester) : W.harness.aktuell}
            </Text>
          </Box>
          <Box key="harness-version-knopf" gap={ABSTAND.knoepfe}>
            <Button
              key="harness-aktualisieren"
              label={W.harness.aktualisieren}
              variant={neuer ? 'primary' : 'secondary'}
              onPress={() => setzeMeldung($, W.ohneWirkung(W.aktion.aktualisieren))}
            />
          </Box>
        </Box>
      ),
    },
    {
      key: 'harness-automatik',
      baue: () => (
        <Box key="harness-automatik" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Select
            key="harness-aktualisierung"
            label={W.harness.aktualisierung}
            options={ARTEN.map(a => ({ value: a, label: W.harness[a] }))}
            value={werte.aktualisierung}
            onSelect={wert => aendereWerte($, alt => ({ ...alt, aktualisierung: wert === 'automatisch' ? 'automatisch' : 'handarbeit' }))}
          />
        </Box>
      ),
    },
  ]
  return (
    <Box key="harness" flexDirection="column" gap={ABSTAND.block}>
      <Box key="harness-aktualisierung-karte" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'download', W.harness.aktualisierungTitel, { schluessel: 'harness-aktualisierung-titel', weight: SCHRIFT.abschnitt })}
        {zeichneRaster($, e, 'aktualisierung-raster', innen, MIN_BREITE.feld, aktualisierung)}
      </Box>
      <Box key="harness-roadmap" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'square-kanban', W.harness.roadmapTitel, { schluessel: 'harness-roadmap-titel', weight: SCHRIFT.abschnitt })}
        <Text wrap="wrap">{verbindung.verbunden ? W.harness.roadmapRootwork(verbindung.konto ?? '') : W.harness.roadmapOhne}</Text>
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.roadmapWie}
        </Text>
        <Box key="harness-roadmap-knopf" gap={ABSTAND.knoepfe}>
          <Button
            key="harness-roadmap-oeffnen"
            label={verbindung.verbunden ? W.harness.roadmapOeffnenRootwork : W.harness.roadmapOeffnen}
            variant="secondary"
            onPress={() => (verbindung.verbunden ? oeffneRootwork($, rootworkProjekt(AKTUELL.projekt)) : oeffneRoadmap($, AKTUELL.projekt))}
          />
        </Box>
      </Box>
      {importKarte}
    </Box>
  )
}
