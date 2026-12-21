// Der Reiter „Harness“: Version, Aktualisieren, die Wahl der Aktualisierung, die Roadmap und das Importieren eines Projekts.
// Quellen: Owner 15.12.2026 („den abgedatet hält“, „diese Roadmap-Seite anzeigt“). Der Schalter „Automatisch aktualisieren: An | Aus“ bleibt (Owner 18.12.2026: „nein das bleibt auf jeden
// fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ und „Das soll man an- oder ausstellen können.“).
// Die Roadmap steht in einem eigenen Abschnitt, nicht neben dem Importieren (Owner 19.12.2026: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“): Er sagt, wo
// Karten und Phasen stehen, in Rootwork oder in der Roadmap des Harness, nie in beiden (Owner 19.12.2026: „Deshalb ist das entweder oder“), und öffnet genau diese, beim Projekt der Sitzung.
// Das Importieren hat seinen Ablauf in abschnitt-import.tsx.
// Aufbau nach dem Raster (raster.tsx): die zwei schmalen Einstellungen der Aktualisierung stehen als Felder nebeneinander, Roadmap und Importieren sind Abschnitte über die ganze Breite.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Aktualisierung, Lokal } from '../types'
import { rootworkVerbindung } from './erbe'
import { zeichneImport } from './abschnitt-import'
import { aendern, einstellenHarness } from './harness'
import { oeffneRoadmap, oeffneRootwork, rootworkProjekt } from './oeffnen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FELD_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel } from './symbole'
import { W } from './woerter'

const ARTEN: readonly Aktualisierung[] = ['automatisch', 'handarbeit']

export async function zeichneHarness($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Select } = $.ui.resolve(e)
  const { fassung, werte } = lokal
  const neuer = fassung?.neuer === true
  const projekt = lokal.projekt
  const verbindung = rootworkVerbindung(lokal, projekt === null ? { ebene: 'harness', projekt: '', sitzung: '' } : { ebene: 'projekt', projekt, sitzung: '' })
  const oeffnen = () => {
    if (verbindung.adresse === null) return oeffneRoadmap($, lokal.roadmap, projekt)
    return oeffneRootwork($, projekt === null ? verbindung.adresse : rootworkProjekt(verbindung.adresse, projekt))
  }
  const importAbschnitt = await zeichneImport($, e, lokal)
  const innen = fensterBreite(e) - RASTER.abschnittInnen
  const aktualisierung: RasterEintrag[] = [
    {
      key: 'harness-version',
      baue: () => (
        <Box key="harness-version" {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Box key="harness-version-text" flexDirection="column">
            <Text weight={SCHRIFT.name}>{fassung?.installiert == null ? W.harness.unbekannt : `${W.harness.version} ${fassung.installiert}`}</Text>
            {fassung?.installiert != null && (
              <Text size={SCHRIFT.klein} dimColor wrap="wrap">
                {neuer ? W.harness.neuester(fassung.neuester ?? '') : W.harness.aktuell}
              </Text>
            )}
            {fassung?.fehler != null && (
              <Text color="error" size={SCHRIFT.klein} wrap="wrap">
                {W.kopf.fehler(fassung.fehler)}
              </Text>
            )}
          </Box>
          <Box key="harness-version-knopf" gap={ABSTAND.knoepfe}>
            {knopf($, e, 'harness-aktualisieren', 'refresh-cw', W.harness.aktualisieren, () => aendern($, ['aktualisierung', 'jetzt'], 'langSek'), { variant: neuer ? 'primary' : 'secondary' })}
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
            onSelect={wert => einstellenHarness($, 'aktualisierung', wert)}
          />
        </Box>
      ),
    },
  ]
  return (
    <Box key="harness" flexDirection="column" gap={ABSTAND.block}>
      <Box key="harness-aktualisierung-abschnitt" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('aktualisierung'), W.harness.aktualisierungTitel, { schluessel: 'harness-aktualisierung-titel', weight: SCHRIFT.abschnitt })}
        {zeichneRaster($, e, 'aktualisierung-raster', innen, MIN_BREITE.feld, aktualisierung)}
      </Box>
      <Box key="harness-roadmap" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, symbolFuer('roadmap'), W.harness.roadmapTitel, { schluessel: 'harness-roadmap-titel', weight: SCHRIFT.abschnitt })}
        <Text wrap="wrap">{verbindung.adresse !== null ? W.harness.roadmapRootwork(verbindung.adresse) : W.harness.roadmapOhne}</Text>
        <Text size={SCHRIFT.klein} dimColor wrap="wrap">
          {W.harness.roadmapWie}
        </Text>
        <Box key="harness-roadmap-knopf" gap={ABSTAND.knoepfe}>
          {knopf($, e, 'harness-roadmap-oeffnen', 'external-link', verbindung.verbunden ? W.harness.roadmapOeffnenRootwork : W.harness.roadmapOeffnen, oeffnen, { variant: 'secondary' })}
        </Box>
      </Box>
      {importAbschnitt}
    </Box>
  )
}
