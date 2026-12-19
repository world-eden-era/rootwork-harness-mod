// Die Symbole im Fenster und in der Leiste (Owner 19.12.2026: „Viel Schrift, keine Symboliken. … ganz wenig mit Symbolik oder ganz komisch selbstgemalter Symbolik gearbeitet wird, das ist allgemein
// komisch. Es gibt doch zu allen Sachen offizielle Symbole auch. Kann man das nicht auch einarbeiten?“). Ein Symbol ist ein Linien-Symbol aus Lucide (symbole-daten.ts), als `Svg` gezeichnet. Der
// `Svg` gibt es nur auf der Desktop-App; auf dem Terminal gibt die Funktion `null` zurück, und die Aufrufer zeigen dort wie vorher das Zeichen oder den Text. Das Symbol ist ein Bild: die Strichfarbe
// steht fest (`SYMBOL` in stil.ts), und `alt` sagt, was es bedeutet, für alles, was das Bild nicht sieht.
import type { EngineInterface, RenderInput, ThemeKey } from 'claude-code'

import { ABSTAND, SCHRIFT, SYMBOL } from './stil'
import { SYMBOL_DATEN, type SymbolName } from './symbole-daten'

type Quelle = RenderInput<'Pane'> | RenderInput<'AbovePrompt'>

/** Ein Zustandszeichen: Zeichen fürs Terminal, Schriftfarbe, Symbol und seine Strichfarbe (stil.ts, `OK_STIL` und die anderen). */
type ZustandStil = { readonly symbol: string; readonly farbe: ThemeKey; readonly icon: SymbolName; readonly iconFarbe: string }

/** Die SVG-Hülle um das Innere eines Symbols. */
export const svgQuelle = (name: SymbolName, farbe: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${farbe}" stroke-width="${SYMBOL.strich}" stroke-linecap="round" stroke-linejoin="round">${SYMBOL_DATEN[name]}</svg>`

/** Das Symbol als Element; `null`, wo die Fläche keine Bilder zeichnet (Terminal). */
export function symbol($: EngineInterface, e: Quelle, name: SymbolName, alt: string, optionen: { farbe?: string; schluessel?: string } = {}) {
  if (e.surface !== 'desktop') return null
  const { Svg } = $.ui.resolve(e)
  return <Svg key={optionen.schluessel} source={svgQuelle(name, optionen.farbe ?? SYMBOL.grau)} alt={alt} width={SYMBOL.groesse} height={SYMBOL.groesse} />
}

/** Das Zeichen eines Zustands: das Symbol in der Farbe des Zustands, auf dem Terminal das Zeichen als Text. */
export function zustandsZeichen($: EngineInterface, e: Quelle, stil: ZustandStil, alt: string, schluessel?: string) {
  const { Text } = $.ui.resolve(e)
  return symbol($, e, stil.icon, alt, { farbe: stil.iconFarbe, schluessel }) ?? <Text key={schluessel} color={stil.farbe}>{stil.symbol}</Text>
}

/** Eine Zeile mit Zustand: Symbol und Text in der Farbe des Zustands; auf dem Terminal wie vorher ein Text mit dem Zeichen davor. */
export function zustandsZeile(
  $: EngineInterface,
  e: Quelle,
  stil: ZustandStil,
  text: string,
  optionen: { schluessel?: string; klein?: boolean; umbrechen?: boolean } = {},
) {
  const { Box, Text } = $.ui.resolve(e)
  const groesse = optionen.klein === true ? SCHRIFT.klein : undefined
  const umbruch = optionen.umbrechen === true ? 'wrap' : undefined
  const zeichen = symbol($, e, stil.icon, text, { farbe: stil.iconFarbe, schluessel: optionen.schluessel === undefined ? undefined : `${optionen.schluessel}-symbol` })
  if (zeichen === null) {
    return (
      <Text key={optionen.schluessel} color={stil.farbe} size={groesse} wrap={umbruch}>{`${stil.symbol} ${text}`}</Text>
    )
  }
  return (
    <Box key={optionen.schluessel} gap={ABSTAND.knoepfe} alignItems="center">
      {zeichen}
      <Text color={stil.farbe} size={groesse} wrap={umbruch}>
        {text}
      </Text>
    </Box>
  )
}

/** Ein Titel mit Symbol davor (Titel einer Karte, Überschrift einer Kachel); auf dem Terminal nur der Text, wie vorher. */
export function titel(
  $: EngineInterface,
  e: Quelle,
  name: SymbolName,
  text: string,
  optionen: { schluessel?: string; weight?: (typeof SCHRIFT)['abschnitt' | 'name']; klein?: boolean } = {},
) {
  const { Box, Text } = $.ui.resolve(e)
  const zeichen = symbol($, e, name, text, { schluessel: optionen.schluessel === undefined ? undefined : `${optionen.schluessel}-symbol` })
  const satz = (
    <Text key={optionen.schluessel === undefined ? undefined : `${optionen.schluessel}-text`} weight={optionen.weight} size={optionen.klein === true ? SCHRIFT.klein : undefined} dimColor={optionen.klein === true ? true : undefined}>
      {text}
    </Text>
  )
  if (zeichen === null) return satz
  return (
    <Box key={optionen.schluessel} gap={ABSTAND.knoepfe} alignItems="center">
      {zeichen}
      {satz}
    </Box>
  )
}
