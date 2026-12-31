// „Weitere Einstellungen“ im Reiter „Einstellungen“, auf der Ebene Profil: jede Einstellung für alle Profile, die sonst nirgends im Fenster steht. Welche es gibt, sagt `fenster lokal`
// (`felder`, aus core/lib/defaults.mjs); hier steht keine eigene Liste. Gezeichnet wird nach der Art des Feldes, geordnet nach dem ersten Teil des Namens in Gruppen, die am Anfang zu sind.
// Jedes Feld zeigt seinen Erklärsatz, seinen Wert und ob er mitgeliefert ist, und lässt sich zurücksetzen. Geprüft wird beim Speichern (`harness einstellung setzen`).
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Feld, Lokal } from '../types'
import { imAbschnitt, imFeld } from './breite'
import { getippterText, leereFeld, tippe } from './eingaben'
import { einstellenHarness } from './harness'
import type { langeListen } from './lange-listen'
import { type RasterEintrag, zeichneRaster } from './raster'
import { ABSCHNITT_BOX, ABSTAND, FELD_BOX, HINWEIS_STIL, MIN_BREITE, SCHRIFT } from './stil'
import { knopf, symbolFuer, titel, zustandsZeile } from './symbole'
import { W } from './woerter'
import { leseFeldFehler, setzeFeldFehler } from './zustand'

/** Steht in einem Wahlfeld für den leeren Wert, den die App als Möglichkeit nicht annimmt. */
const LEER = '__leer__'

/** Speichert und sagt am Feld, warum es nicht ging; das Getippte bleibt dann stehen. */
async function speichere($: EngineInterface, feld: string, wert: string | null): Promise<void> {
  await setzeFeldFehler($, null)
  const antwort = await einstellenHarness($, feld, wert)
  if (antwort.ok) leereFeld(`feld-${feld}`)
  else await setzeFeldFehler($, { feld, satz: antwort.satz })
}

/** `vonHand`: die Felder, die oben oder in einem anderen Reiter schon stehen. */
export async function zeichneFelder($: EngineInterface, e: RenderInput<'Pane'>, lokal: Lokal, vonHand: ReadonlySet<string>, listen: Awaited<ReturnType<typeof langeListen>>, breite: number) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const innen = imAbschnitt(breite)
  const klein = { size: SCHRIFT.klein, dimColor: true } as const
  const fehler = await leseFeldFehler($)

  const gruppen = new Map<string, Feld[]>()
  for (const f of lokal.felder ?? []) {
    if (vonHand.has(f.feld)) continue
    const gruppe = f.feld.includes('.') ? f.feld.slice(0, f.feld.indexOf('.')) : ''
    gruppen.set(gruppe, [...(gruppen.get(gruppe) ?? []), f])
  }

  const eingabe = (f: Feld) => {
    const schluessel = `feld-${f.feld}`
    if (f.art === 'jaNein' || f.art === 'werte') {
      const werte = f.art === 'jaNein' ? ['an', 'aus'] : (f.werte ?? [])
      const zurWahl = werte.includes(f.wert) ? werte : [f.wert, ...werte]
      return listen.wahl(`${schluessel}-wahl`, {
        label: W.felder.wahl,
        optionen: zurWahl.map(w => ({ value: w || LEER, label: w || W.felder.leer })),
        wert: f.wert || LEER,
        onSelect: neu => speichere($, f.feld, neu === LEER ? '' : neu),
      })
    }
    return (
      <Input
        key={`${schluessel}-text`}
        label={W.felder.neu}
        value={getippterText(schluessel) || f.wert}
        submitLabel={W.profile.speichern}
        onInput={text => tippe(schluessel, text)}
        onSubmit={text => speichere($, f.feld, text.trim())}
      />
    )
  }

  /** Was hineindarf, soweit es sich nicht von selbst versteht. */
  const hilfe = (f: Feld): string | null => {
    if (f.art === 'zahl' && f.von !== undefined && f.bis !== undefined) return W.einstellungen.bereich(f.von, f.bis)
    if (f.art === 'liste') return W.felder.liste((f.werte ?? []).join(', '))
    return f.art === 'texte' || f.art === 'farbe' || f.art === 'zuordnung' || f.art === 'daten' ? W.felder.eingabe[f.art] : null
  }

  const eintrag = (f: Feld): RasterEintrag => ({
    key: `feld-${f.feld}`,
    baue: b => {
      const platz = imFeld(b)
      const was = hilfe(f)
      return (
        <Box key={`feld-${f.feld}`} {...FELD_BOX} flexDirection="column" flexGrow={1} gap={ABSTAND.zeile}>
          <Text wrap="wrap">{f.text}</Text>
          <Text {...klein} wrap="wrap">
            {f.feld}
          </Text>
          <Text key={`feld-${f.feld}-stand`} weight={SCHRIFT.name} wrap="wrap">
            {W.felder.stand(f.wert || W.felder.leer)}
          </Text>
          <Text key={`feld-${f.feld}-herkunft`} {...klein} wrap="wrap">
            {f.eingestellt ? W.felder.eingestellt(f.mitgeliefert || W.felder.leer) : W.felder.mitgeliefert}
          </Text>
          {eingabe(f)}
          {was !== null && (
            <Text key={`feld-${f.feld}-hilfe`} {...klein} wrap="wrap">
              {was}
            </Text>
          )}
          {fehler !== null && fehler.feld === f.feld && zustandsZeile($, e, HINWEIS_STIL, fehler.satz, { schluessel: `feld-${f.feld}-fehler`, klein: true, umbrechen: true })}
          {f.eingestellt && (
            <Box key={`feld-${f.feld}-zurueck-reihe`} columnGap={ABSTAND.knoepfe}>
              {knopf($, e, `feld-${f.feld}-zurueck`, 'refresh-cw', W.felder.zurueck, () => speichere($, f.feld, null), { platz })}
            </Box>
          )}
        </Box>
      )
    },
  })

  return (
    <Box key="einst-weitere" {...ABSCHNITT_BOX} flexDirection="column" gap={ABSTAND.zeile}>
      {titel($, e, symbolFuer('einstellungen'), W.felder.titel, { schluessel: 'einst-weitere-titel', weight: SCHRIFT.abschnitt })}
      <Text key="einst-weitere-satz" {...klein} wrap="wrap">
        {lokal.felder === undefined ? W.felder.alterHarness : W.felder.satz}
      </Text>
      {[...gruppen].map(([gruppe, felder]) => {
        const key = `felder-${gruppe || 'sonstiges'}`
        const { offen, kopf } = listen.klappe(key, W.felder.klappe, false, innen)
        // Der Titel steht neben dem Knopf und nicht in ihm: Ein Knopf bricht nicht um, und im schmalen Fenster wäre der Titel gekürzt.
        return (
          <Box key={key} flexDirection="column" gap={ABSTAND.zeile}>
            <Box key={`${key}-kopf`} columnGap={ABSTAND.knoepfe} flexWrap="wrap" alignItems="center">
              <Text weight={SCHRIFT.name} wrap="wrap">
                {W.felder.gruppe(W.felder.gruppen[gruppe] ?? gruppe, felder.length)}
              </Text>
              {kopf}
            </Box>
            {offen && zeichneRaster($, e, `${key}-raster`, innen, MIN_BREITE.feld, felder.map(eintrag))}
          </Box>
        )
      })}
    </Box>
  )
}
