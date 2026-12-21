// Das Importieren eines Projekts, in drei Schritten: ein Projekt wählen, die Vorschau ansehen, bestätigen und das Ergebnis lesen. Quelle: Entscheidung 22 („Es braucht einen Import-Skill für
// Projekte, der Roadmap, Karten und die Arbeitspakete der Karten anlegt und sauber einsortiert.“) und die Empfehlung in docs/klaerung.md („Ordnerwahl vor dem Knopf, zuerst die Vorschau, dann
// das Ja“); Owner 19.12.2026: „Projekte importieren würde ich mal gerne dann sehen, was passiert.“ Die Vorschau folgt der des alten Importers (`node harness-core/importer/cli.mjs vorschau <pfad>`,
// ohne `--bestaetigt` legt er nichts an): je Karte Titel, Plan und Hinweis, am Ende die Zusammenfassung. Karten ohne Projektphase bekommen eine Phase vorgeschlagen und werden einsortiert.
// Das Ziel ist Rootwork, wenn es für den Harness verbunden ist, sonst die Roadmap des Harness. Im Prototyp ist alles ausgedacht und es wird nichts angelegt.
// Die Karten der Vorschau stehen als graue Felder im Raster (raster.tsx): je nach Breite zu zweit nebeneinander, statt als lange Liste untereinander.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { ImportKarte } from '../types'
import { IMPORT_QUELLEN } from './beispieldaten'
import { rootworkVerbindung } from './erbe'
import { oeffneRoadmap, oeffneRootwork, rootworkProjekt } from './oeffnen'
import { type RasterEintrag, fensterBreite, zeichneRaster } from './raster'
import { ABSTAND, FEHLER_STIL, FELD_BOX, KARTE_BOX, MIN_BREITE, RASTER, SCHRIFT } from './stil'
import { titel, zustandsZeile } from './symbole'
import { W } from './woerter'
import { leseImportArbeit, leseWerte, setzeImportArbeit } from './zustand'

const zaehle = (karten: readonly ImportKarte[], status: ImportKarte['status']): number => karten.filter(k => k.status === status).length

export async function zeichneImport($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const werte = await leseWerte($)
  const arbeit = await leseImportArbeit($)
  const quelle = IMPORT_QUELLEN.find(q => q.id === arbeit.quelle) ?? IMPORT_QUELLEN[0]
  if (quelle === undefined) {
    return (
      <Box key="import" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
        {titel($, e, 'download', W.import.titel, { schluessel: 'import-titel', weight: SCHRIFT.abschnitt })}
        <Text dimColor>{W.import.keine}</Text>
      </Box>
    )
  }
  const verbindung = rootworkVerbindung(werte, { ebene: 'harness', projekt: '', sitzung: '' })
  const ziel = verbindung.verbunden ? W.import.zielRootwork(verbindung.konto ?? '') : W.import.zielRoadmap
  const neu = zaehle(quelle.karten, 'neu')
  const schonDa = zaehle(quelle.karten, 'schonDa')
  const fehler = zaehle(quelle.karten, 'fehler')
  const einsortiert = quelle.karten.filter(k => k.status === 'neu' && k.phase === null && k.vorschlag !== null).length
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  const innen = fensterBreite(e) - RASTER.karteInnen
  const karten: RasterEintrag[] = quelle.karten.map((k, i) => ({
    key: `import-karte-${i}`,
    baue: () => (
      <Box key={`import-karte-${i}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
        <Text wrap="wrap">{k.titel}</Text>
        <Text {...klein} wrap="wrap">
          {`${k.phase ?? W.import.ohnePhase(k.vorschlag)} · ${W.import.planpunkte(k.planpunkte)}`}
        </Text>
        {k.status === 'fehler' ? (
          zustandsZeile($, e, FEHLER_STIL, `${W.import.status.fehler}: ${k.hinweis ?? ''}`, { schluessel: `import-karte-${i}-fehler`, klein: true, umbrechen: true })
        ) : (
          <Text {...klein}>{W.import.status[k.status]}</Text>
        )}
      </Box>
    ),
  }))
  return (
    <Box key="import" {...KARTE_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, 'download', W.import.titel, { schluessel: 'import-titel', weight: SCHRIFT.abschnitt })}
      {arbeit.schritt === 'wahl' && (
        <Box key="import-wahl" gap={ABSTAND.block} alignItems="flex-end">
          <Select
            key="import-quelle"
            label={W.import.projekt}
            options={IMPORT_QUELLEN.map(q => ({ value: q.id, label: q.name }))}
            value={quelle.id}
            onSelect={wert => setzeImportArbeit($, { schritt: 'wahl', quelle: wert })}
          />
          <Button key="import-vorschau" label={W.import.vorschau} variant="primary" onPress={() => setzeImportArbeit($, { schritt: 'vorschau', quelle: quelle.id })} />
        </Box>
      )}
      {arbeit.schritt === 'vorschau' && (
        <Box key="import-vorschau-inhalt" flexDirection="column" gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name}>{quelle.name}</Text>
          <Text {...klein}>{W.import.ziel(ziel)}</Text>
          <Text {...klein} wrap="wrap">
            {W.import.phasen(quelle.phasen.join(', '))}
          </Text>
          {zeichneRaster($, e, 'import-raster', innen, MIN_BREITE.feld, karten)}
          <Text weight={SCHRIFT.name}>{W.import.zusammenfassung(quelle.karten.length, neu, schonDa, fehler)}</Text>
          <Box key="import-knoepfe" gap={ABSTAND.knoepfe}>
            <Button key="import-ja" label={W.import.importieren} variant="primary" onPress={() => setzeImportArbeit($, { schritt: 'fertig', quelle: quelle.id })} />
            <Button key="import-abbrechen" label={W.import.abbrechen} onPress={() => setzeImportArbeit($, { schritt: 'wahl', quelle: quelle.id })} />
          </Box>
        </Box>
      )}
      {arbeit.schritt === 'fertig' && (
        <Box key="import-ergebnis" flexDirection="column" gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name}>{`${W.import.ergebnisTitel}: ${quelle.name}`}</Text>
          <Text wrap="wrap">{W.import.angelegt(neu, ziel)}</Text>
          {einsortiert > 0 && <Text wrap="wrap">{W.import.einsortiert(einsortiert)}</Text>}
          {schonDa + fehler > 0 && (
            <Text {...klein} wrap="wrap">
              {W.import.uebersprungen(schonDa, fehler)}
            </Text>
          )}
          <Text {...klein}>{W.import.nichtAngelegt}</Text>
          <Box key="import-ende" gap={ABSTAND.knoepfe} alignItems="center">
            <Button
              key="import-oeffnen"
              label={verbindung.verbunden ? W.harness.roadmapOeffnenRootwork : W.harness.roadmapOeffnen}
              variant="secondary"
              onPress={() => (verbindung.verbunden ? oeffneRootwork($, rootworkProjekt(quelle.id)) : oeffneRoadmap($, quelle.id))}
            />
            <Button key="import-nochmal" label={W.import.nochEins} onPress={() => setzeImportArbeit($, { schritt: 'wahl', quelle: quelle.id })} />
          </Box>
        </Box>
      )}
    </Box>
  )
}
