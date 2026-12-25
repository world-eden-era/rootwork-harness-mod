// Das Importieren eines Projekts, in drei Schritten: ein Projekt wählen oder einen Ordner oder eine Datei nennen, die Vorschau ansehen, bestätigen und das Ergebnis lesen (Owner 19.12.2026:
// „Projekte importieren würde ich mal gerne dann sehen, was passiert.“). Alles kommt aus `harness import quellen | vorschau | ausfuehren`; angelegt wird erst nach „Importieren“.
// Steht in der Quelle keine Projektphase, sortiert Claude die Karten nach dem Import nach ihrem Inhalt ein; darum geht danach ein Auftrag an die Sitzung, sobald das Projekt Phasen hat.
// Die Karten der Vorschau stehen als graue Felder im Raster (raster.tsx): je nach Breite zu zweit nebeneinander, statt als lange Liste untereinander; zuerst die mit Fehler, dann die neuen,
// und nur die ersten, damit „Importieren“ zu sehen bleibt.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { ImportArbeit, ImportKarte, ImportQuelle, Lokal } from '../types'
import { fensterBreite, imAbschnitt } from './breite'
import { getippterPfad, getippterText, leereFeld, tippe } from './eingaben'
import { verbindungFuer } from './erbe'
import { aendern, befehl, gibAuftrag } from './harness'
import { langeListen } from './lange-listen'
import { oeffne } from './oeffnen'
import { zeichneOeffnung } from './oeffnung'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FEHLER_STIL, FELD_BOX, HINWEIS_STIL, MIN_BREITE, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W } from './woerter'
import { aendereImportArbeit, leseImportArbeit, leseOeffnung, setzeMeldung } from './zustand'

/** Der Wert der Auswahl „Projekt wählen …“, solange nichts gewählt ist. */
const KEINES = '__keines__'
const FELD = 'import-pfad'

/** Was der Mensch zuerst sehen soll. */
const REIHENFOLGE: readonly ImportKarte['status'][] = ['fehler', 'neu', 'schonDa']

const zaehle = (karten: readonly ImportKarte[], status: ImportKarte['status']): number => karten.filter(k => k.status === status).length

/** Worum es im Befehl geht: das gewählte Projekt und, falls genannt, der eigene Ordner oder die eigene Datei. Leer: nichts von beidem. */
const ziel = ({ quelle }: ImportArbeit): string[] => {
  const pfad = getippterPfad(FELD)
  return [...(quelle === '' ? [] : ['--projekt', quelle]), ...(pfad === '' ? [] : ['--pfad', pfad])]
}

export async function zeigeVorschau($: EngineInterface): Promise<void> {
  const worum = ziel(await leseImportArbeit($))
  if (worum.length === 0) {
    await setzeMeldung($, W.import.quelleFehlt)
    return
  }
  await setzeMeldung($, W.laeuft)
  const antwort = await befehl($, ['import', 'vorschau', ...worum], 'langSek')
  await setzeMeldung($, antwort.satz)
  if (antwort.ok) await aendereImportArbeit($, { schritt: 'vorschau', vorschau: antwort.daten as ImportQuelle })
}

async function vorschauMit($: EngineInterface, pfad: string): Promise<void> {
  tippe(FELD, pfad)
  await zeigeVorschau($)
}

/** Importiert, was die Vorschau gelesen hat. Beim Weitermachen nennt das Fenster keinen Pfad: Der Harness hat sich gemerkt, welche Quelle offen ist, auch wenn es eine andere als die der Vorschau ist. */
export async function importiere($: EngineInterface, weitermachen = false): Promise<void> {
  const vorschau: ImportQuelle | null = (await leseImportArbeit($)).vorschau
  if (vorschau === null) return
  const pfad = weitermachen ? null : vorschau.pfad
  const antwort = await aendern($, ['import', 'ausfuehren', '--projekt', vorschau.id, ...(pfad ? ['--pfad', pfad] : [])], 'langSek')
  const daten = (antwort.daten ?? {}) as { angelegt?: unknown; fehler?: { titel: string; grund: string }[]; phasen?: number; ohnePhase?: unknown[]; weiter?: string | null }
  // Auch ein halber Import ist ein Fehler, hat aber schon Karten angelegt; ohne sein Ergebnis fehlte der Knopf zum Weitermachen.
  if (!antwort.ok && daten.angelegt === undefined) return
  const weiter = daten.weiter != null
  const zeilen = (daten.fehler ?? []).map(f => W.import.fehlerZeile(f.titel, f.grund))
  // Ohne eine Projektphase im Projekt gibt es nichts, worunter Claude die Karten hängen könnte.
  const offen = weiter || daten.phasen === 0 ? 0 : (daten.ohnePhase?.length ?? 0)
  await aendereImportArbeit($, { schritt: 'fertig', ergebnis: { projekt: vorschau.id, satz: antwort.satz, zeilen: offen > 0 ? [...zeilen, W.import.sortiert] : zeilen, weiter } })
  if (offen > 0) gibAuftrag($, W.import.sortierAuftrag(vorschau.id, offen))
}

export async function zeichneImport($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const arbeit = await leseImportArbeit($)
  const listen = await langeListen($, e)
  const oeffnung = await leseOeffnung($)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  const innen = imAbschnitt(fensterBreite(e))
  // Ganz von vorn, auch ohne das alte Projekt und den alten Pfad: Sonst kämen die nächsten Karten in das falsche Projekt.
  const vonVorne = () => {
    leereFeld(FELD)
    return aendereImportArbeit($, { schritt: 'wahl', quelle: '', vorschau: null, ergebnis: null })
  }

  const inhalt = () => {
    const { schritt, vorschau, ergebnis } = arbeit
    if (schritt === 'vorschau' && vorschau !== null) {
      const verbindung = verbindungFuer(lokal, vorschau.id)
      const { gezeigte, mehr } = listen.anfang('import-karten', [...vorschau.karten].sort((a, b) => REIHENFOLGE.indexOf(a.status) - REIHENFOLGE.indexOf(b.status)), innen, { von: W.live.gezeigt })
      const hinweise = listen.anfang('import-hinweise', vorschau.hinweise ?? [], innen)
      const karten: RasterEintrag[] = gezeigte.map((k, i) => ({
        key: `import-karte-${i}`,
        baue: () => (
          <Box key={`import-karte-${i}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
            <Text wrap="wrap">{k.titel}</Text>
            <Text {...klein} wrap="wrap">
              {`${k.phase ?? W.import.ohnePhase(k.vorschlag)} · ${W.import.planpunkte(k.planpunkte)}`}
            </Text>
            {k.quelle !== undefined && (
              <Text {...klein} wrap="wrap">
                {W.import.aus(k.quelle)}
              </Text>
            )}
            {k.status === 'fehler' ? (
              zustandsZeile($, e, FEHLER_STIL, `${W.import.status.fehler}: ${k.hinweis ?? ''}`, { schluessel: `import-karte-${i}-fehler`, klein: true, umbrechen: true })
            ) : (
              <Text {...klein}>{W.import.status[k.status]}</Text>
            )}
            {k.status !== 'fehler' && k.hinweis !== null && (
              <Text {...klein} wrap="wrap">
                {k.hinweis}
              </Text>
            )}
          </Box>
        ),
      }))
      return (
        <Box key="import-vorschau-inhalt" flexDirection="column" gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">
            {vorschau.name}
          </Text>
          {hinweise.gezeigte.map((satz, i) => zustandsZeile($, e, HINWEIS_STIL, satz, { schluessel: `import-hinweis-${i}`, umbrechen: true }))}
          {hinweise.mehr}
          <Text {...klein} wrap="wrap">
            {W.import.ziel(verbindung.adresse !== null ? W.import.zielRootwork(verbindung.adresse) : W.import.zielRoadmap)}
          </Text>
          <Text {...klein} wrap="wrap">
            {W.import.phasen(W.listen.namen(vorschau.phasen))}
          </Text>
          {zeichneRaster($, e, 'import-raster', innen, MIN_BREITE.feld, karten)}
          {mehr}
          <Text weight={SCHRIFT.name} wrap="wrap">
            {W.import.zusammenfassung(vorschau.karten.length, zaehle(vorschau.karten, 'neu'), zaehle(vorschau.karten, 'schonDa'), zaehle(vorschau.karten, 'fehler'))}
          </Text>
          <Box key="import-knoepfe" columnGap={ABSTAND.knoepfe} flexWrap="wrap">
            {knopf($, e, 'import-ja', 'import', W.import.importieren, () => importiere($), { platz: innen, variant: 'primary' })}
            {knopf($, e, 'import-abbrechen', 'x', W.import.abbrechen, vonVorne, { platz: innen })}
          </Box>
        </Box>
      )
    }
    if (schritt === 'fertig' && ergebnis !== null) {
      const zeilen = listen.anfang('import-zeilen', ergebnis.zeilen, innen)
      return (
        <Box key="import-ergebnis" flexDirection="column" gap={ABSTAND.zeile}>
          <Text weight={SCHRIFT.name} wrap="wrap">{`${W.import.ergebnisTitel}: ${ergebnis.projekt}`}</Text>
          <Text wrap="wrap">{ergebnis.satz}</Text>
          {zeilen.gezeigte.map((z, i) => (
            <Text key={`import-fehler-${i}`} {...klein} wrap="wrap">
              {z}
            </Text>
          ))}
          {zeilen.mehr}
          <Box key="import-ende" columnGap={ABSTAND.knoepfe} alignItems="center" flexWrap="wrap">
            {ergebnis.weiter && knopf($, e, 'import-weiter', 'import', W.import.weitermachen, () => importiere($, true), { platz: innen, variant: 'primary' })}
            {knopf($, e, 'import-oeffnen', 'external-link', W.oeffnen.wo(verbindungFuer(lokal, ergebnis.projekt).verbunden), () => oeffne($, lokal, { projekt: ergebnis.projekt }, 'import-oeffnen'), { platz: innen })}
            {knopf($, e, 'import-nochmal', 'plus', W.import.nochEins, vonVorne, { platz: innen })}
          </Box>
          {zeichneOeffnung($, e, oeffnung, 'import-oeffnen', innen)}
        </Box>
      )
    }
    if (lokal.quellen === null) return <Text dimColor>{W.import.liest}</Text>
    return (
      <Box key="import-wahl" flexDirection="column" gap={ABSTAND.zeile}>
        {lokal.quellen.length === 0 ? (
          <Text dimColor wrap="wrap">
            {W.import.keine}
          </Text>
        ) : (
          listen.wahl('import-quelle', {
            label: W.import.projekt,
            optionen: [{ value: KEINES, label: W.import.projektWaehlen }, ...lokal.quellen.map(q => ({ value: q.id, label: q.name }))],
            wert: arbeit.quelle === '' ? KEINES : arbeit.quelle,
            onSelect: wert => aendereImportArbeit($, { quelle: wert === KEINES ? '' : wert }),
          })
        )}
        <Input
          key={FELD}
          label={W.import.pfad}
          placeholder={W.import.pfadFeld}
          value={getippterText(FELD)}
          submitLabel={W.import.vorschau}
          onInput={text => tippe(FELD, text)}
          onSubmit={text => vorschauMit($, text)}
        />
        <Box key="import-vorschau-reihe" columnGap={ABSTAND.knoepfe}>
          {knopf($, e, 'import-vorschau', 'eye', W.import.vorschau, () => zeigeVorschau($), { platz: innen, variant: 'primary' })}
        </Box>
      </Box>
    )
  }

  return (
    <Box key="import" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('import'), W.import.titel, { schluessel: 'import-titel', weight: SCHRIFT.abschnitt })}
      {inhalt()}
    </Box>
  )
}
