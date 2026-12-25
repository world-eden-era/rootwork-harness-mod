// Die Symbole im Fenster und in der Leiste (Owner 19.12.2026: „Viel Schrift, keine Symboliken. … ganz wenig mit Symbolik oder ganz komisch selbstgemalter Symbolik gearbeitet wird, das ist allgemein
// komisch. Es gibt doch zu allen Sachen offizielle Symbole auch. Kann man das nicht auch einarbeiten?“). Ein Symbol ist ein Linien-Symbol aus Lucide (symbole-daten.ts), als `Svg` gezeichnet. Der
// `Svg` gibt es nur auf der Desktop-App; auf dem Terminal gibt die Funktion `null` zurück, und die Aufrufer zeigen dort wie vorher das Zeichen oder den Text. Das Symbol ist ein Bild: die Strichfarbe
// steht fest (`SYMBOL` in stil.ts), und `alt` sagt, was es bedeutet, für alles, was das Bild nicht sieht. Welches Symbol zu einer Angabe steht, sagt `ANGABEN`; die Einstellung `aussehen.symbole`
// ersetzt es je Angabe durch ein anderes aus der mitgelieferten Liste. Jeder Knopf trägt ein Symbol und sein Wort.
import type { EngineInterface, RenderInput, ThemeKey } from 'claude-code'

import { kuerze } from './breite'
import { ABSCHNITT_BOX, ABSTAND, FELD_BOX, KNOPF, SCHRIFT, SYMBOL } from './stil'
import { SYMBOL_DATEN, type SymbolName } from './symbole-daten'

/** Die Angaben mit ihrem mitgelieferten Symbol. */
const ANGABEN = {
  typ: 'bot',
  weg: 'route',
  modell: 'cpu',
  karte: 'square-kanban',
  speicher: 'memory-stick',
  harness: 'package',
  hinweise: 'triangle-alert',
  live: 'square-kanban',
  einstellungen: 'settings',
  profile: 'key-round',
  sperren: 'shield',
  agenten: 'bot',
  board: 'square-kanban',
  roadmap: 'square-kanban',
  aktualisierung: 'refresh-cw',
  import: 'download',
  start: 'circle-question-mark',
  projekt: 'folder',
  pruefung: 'shield-check',
} as const

export type Angabe = keyof typeof ANGABEN

let zuordnung: Record<string, string> = {}

/** Die eigene Zuordnung aus den Einstellungen; ein unbekannter Name gilt nicht. */
export function setzeSymbole(eigene: Record<string, string>): void {
  zuordnung = eigene
}

export const symbolFuer = (angabe: Angabe): SymbolName => {
  const eigen = zuordnung[angabe]
  return eigen !== undefined && eigen in SYMBOL_DATEN ? (eigen as SymbolName) : ANGABEN[angabe]
}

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
    <Box key={optionen.schluessel} columnGap={ABSTAND.knoepfe} alignItems="center">
      {zeichen}
      <Text color={stil.farbe} size={groesse} wrap={umbruch}>
        {text}
      </Text>
    </Box>
  )
}

/** Was ein Symbol mit seinem Abstand hier braucht (Zellen); auf dem Terminal gibt es keines. */
export const symbolRand = (e: Quelle): number => (e.surface === 'desktop' ? KNOPF.symbol : 0)
/** Was ein Knopf hier neben seinem Wort braucht (Zellen); ein flacher hat auf der Desktop-App nur seinen eigenen schmalen Rand. */
export const knopfRand = (e: Quelle, flach = false): number => (flach && e.surface === 'desktop' ? 2 * KNOPF.flach : KNOPF.rand) + symbolRand(e)

/**
 * Ein Knopf mit Symbol und Wort: auf der Desktop-App beides im Knopf, auf dem Terminal nur das Wort; `zustand` färbt ihn wie das Zeichen dieses Zustands. Ein Knopf bricht nicht um; darum
 * kürzt sich sein Wort auf `platz` (Zellen für den ganzen Knopf). Hat der Aufrufer schon gekürzt, nennt `ganz` das volle Wort; sagt das Symbol mehr als das Wort, nennt `dazu` es für ein Vorleseprogramm.
 * `flach`: auf der Desktop-App ohne den Rahmen der App, nur eine Zeile Text hoch auf grauem Grund, der unter dem Mauszeiger heller wird (die Leiste über dem Chat).
 * Ältere Fassungen von Claude (gemessen: 2.1.332) nehmen im Knopf nur Text an und zeichneten sonst die ganze Leiste nicht. Dort steht das Symbol neben dem Knopf.
 */
export function knopf(
  $: EngineInterface,
  e: Quelle,
  schluessel: string,
  icon: SymbolName,
  wort: string,
  onPress: () => unknown,
  { platz, variant, dahinter = false, zustand, ganz = wort, dazu, flach = false }: { platz: number; variant?: 'primary' | 'secondary'; dahinter?: boolean; zustand?: ZustandStil; ganz?: string; dazu?: string; flach?: boolean },
) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const text = kuerze(wort, platz - knopfRand(e, flach))
  // Sein Wort steht daneben, und ein Vorleseprogramm soll es nicht zweimal sagen; nur ein gekürztes sagt das Symbol ganz.
  const gesagt = [text === ganz ? undefined : ganz, dazu].filter(s => s !== undefined).join(', ')
  const zeichen = symbol($, e, icon, gesagt || ' ', { farbe: zustand?.iconFarbe, schluessel: `${schluessel}-symbol` })
  if (zeichen === null) {
    return (
      <Button key={schluessel} variant={variant} onPress={onPress}>
        <Text color={zustand?.farbe}>{text}</Text>
      </Button>
    )
  }
  const grund = flach ? { paddingX: KNOPF.flach, backgroundColor: ABSCHNITT_BOX.backgroundColor, hover: { backgroundColor: FELD_BOX.backgroundColor } } : {}
  const zeile = (inhalt: JSX.Element, rand: typeof grund = {}) => (
    <Box key={`${schluessel}-zeile`} columnGap={ABSTAND.knoepfe} alignItems="center" {...rand}>
      {dahinter ? inhalt : zeichen}
      {dahinter ? zeichen : inhalt}
    </Box>
  )
  try {
    return (
      <Button key={schluessel} variant={variant} plain={flach ? true : undefined} onPress={onPress}>
        {zeile(<Text color={zustand?.farbe}>{text}</Text>, grund)}
      </Button>
    )
  } catch {
    return zeile(<Button key={schluessel} label={text} variant={variant} plain={flach ? true : undefined} onPress={onPress} />)
  }
}

/** Ein Titel mit Symbol davor (Titel einer Karte oder eines Abschnitts); auf dem Terminal nur der Text, wie vorher. */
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
    <Box key={optionen.schluessel} columnGap={ABSTAND.knoepfe} alignItems="center">
      {zeichen}
      {satz}
    </Box>
  )
}
