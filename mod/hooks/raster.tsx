// Das Raster des Fensters: wie viele Blöcke nebeneinander stehen und wie breit jeder ist, rechnet der Mod aus der Breite des Fensters (`bodyColumns`), nicht die Fläche. So steht ein schmaler
// Block (ein Wahlfeld) nie allein links in einer ganzen Zeile, solange daneben noch einer Platz hat, und eine lange Liste liegt in einer Karte als Felder, die je nach Breite zu zweit, dritt
// oder viert stehen (Owner 19.12.2026: „bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn. … in so einem riesen Fenster wie Sperren, so eine lange
// Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder nochmal zu legen. Sowas macht Sinn.“).
//
// Regeln des Rasters (jede Zeile ein Satz, die Zahlen stehen in stil.ts):
// 1. Jeder Block nennt eine Mindestbreite; die Zahl der Spalten ist, wie viele davon mit Lücke in die Breite passen, mindestens eine.
// 2. Die Blöcke werden gleichmäßig auf die nötigen Zeilen verteilt (fünf Blöcke bei drei Spalten stehen als drei und zwei, nie als drei, eins und eins); jede Zeile füllt ihre Breite ganz aus,
//    darum steht auch ein einzelner Block der letzten Zeile nicht schmal links, sondern über die ganze Zeile.
// 3. Ein Block darf eine ganze Zeile für sich verlangen (`breit`): ein Eintrag mit langem Text (zurzeit verlangt das kein Block). Er schließt die Zeile davor ab und steht allein.
// 4. Ein Block bekommt seine Breite in Zellen genannt und rechnet damit für das, was in ihm steht (ein Feld in einer Karte hat die Breite der Karte abzüglich Rahmen und Rand).
import type { EngineInterface, RenderInput } from 'claude-code'

import { RASTER } from './stil'

/** Ein Block im Raster. */
export type RasterEintrag = {
  /** Der Schlüssel des Blocks, wie er im gezeichneten Baum steht. */
  readonly key: string
  /** Der Block verlangt eine ganze Zeile für sich. */
  readonly breit?: boolean
  /** Zeichnet den Block in der Breite, die das Raster ihm zuteilt (in Zellen). Er trägt seinen Schlüssel und wächst auf die Höhe seiner Zeile (`flexGrow={1}`). */
  readonly baue: (breite: number) => JSX.Element
}

/** Die Zellen, die das Fenster für Blöcke hat: seine Breite ohne Rand, nie weniger als die kleinste. */
export const fensterBreite = (e: RenderInput<'Pane'>): number => Math.max(RASTER.kleinste, e.props.bodyColumns - RASTER.rand)

/** Wie viele Blöcke mit dieser Mindestbreite und der Lücke in diese Breite passen; mindestens einer. */
export const spaltenFuer = (breite: number, mindestbreite: number): number => Math.max(1, Math.floor((breite + RASTER.luecke) / (mindestbreite + RASTER.luecke)))

/** Die Breite eines Blocks in einer Zeile mit `anzahl` Blöcken, wenn die Zeile `breite` Zellen hat. */
export const zellenBreite = (anzahl: number, breite: number): number => Math.floor((breite - (anzahl - 1) * RASTER.luecke) / anzahl)

/**
 * Verteilt die Blöcke auf Zeilen mit höchstens `spalten` Blöcken: gleichmäßig (die ersten Zeilen bekommen den Rest), und ein breiter Block steht allein und trennt die Läufe davor und danach.
 */
export function teileInZeilen<T extends { readonly breit?: boolean }>(eintraege: readonly T[], spalten: number): T[][] {
  const zeilen: T[][] = []
  let lauf: T[] = []
  const schliesse = (): void => {
    if (lauf.length === 0) return
    const anzahl = Math.ceil(lauf.length / Math.max(1, spalten))
    const grund = Math.floor(lauf.length / anzahl)
    const rest = lauf.length % anzahl
    let von = 0
    for (let i = 0; i < anzahl; i += 1) {
      const n = grund + (i < rest ? 1 : 0)
      zeilen.push(lauf.slice(von, von + n))
      von += n
    }
    lauf = []
  }
  for (const x of eintraege) {
    if (x.breit === true) {
      schliesse()
      zeilen.push([x])
    } else {
      lauf.push(x)
    }
  }
  schliesse()
  return zeilen
}

/**
 * Zeichnet die Blöcke im Raster: eine Spalte von Zeilen, jede Zeile eine Reihe von Plätzen mit fester Breite in Zellen. Der Platz (`<key>-platz`) trägt die Breite, der Block darin
 * wächst auf die Höhe der Zeile, damit die Blöcke einer Zeile gleich hoch stehen.
 */
export function zeichneRaster($: EngineInterface, e: RenderInput<'Pane'>, schluessel: string, breite: number, mindestbreite: number, eintraege: readonly RasterEintrag[]) {
  const { Box } = $.ui.resolve(e)
  const zeilen = teileInZeilen(eintraege, spaltenFuer(breite, mindestbreite))
  return (
    <Box key={schluessel} flexDirection="column" rowGap={RASTER.zeilenabstand}>
      {zeilen.map((zeile, i) => {
        const b = zellenBreite(zeile.length, breite)
        return (
          <Box key={`${schluessel}-zeile-${i}`} flexDirection="row" columnGap={RASTER.luecke}>
            {zeile.map(x => (
              <Box key={`${x.key}-platz`} width={b} flexDirection="column">
                {x.baue(b)}
              </Box>
            ))}
          </Box>
        )
      })}
    </Box>
  )
}
