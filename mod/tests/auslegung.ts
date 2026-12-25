// Rechnet nach, wie ein gezeichneter Baum in seiner Breite liegt: wie hoch er wird und was breiter ist als sein Platz. Die Engine der Tests zeichnet kein Bild; darum steht hier die Rechnung der
// Fläche in ihrer einfachsten Form (Flexbox in Zellen): Text bricht um oder wird abgeschnitten, eine Reihe mit `flexWrap` bricht um, ein Knopf tut beides nicht. Sie ist ein Modell, kein Bild.
import { zellen } from '../hooks/breite'
import { type Knoten, kinder, schluessel, textVon } from './baum'


/** So viel braucht ein Knopf neben seinem Wort (ein flacher nur den Rand des Kastens in ihm), und so breit ist ein Symbol (16 Bildpunkte, zwei Zellen). */
const KNOPF_RAND = 4
const SYMBOL_BREITE = 2
/** Schmaler soll ein umbrechender Text neben etwas anderem nicht werden, sonst steht je Zeile nur ein Wortrest. */
const TEXT_MINDESTENS = 10

const REIHEN: Readonly<Record<string, number>> = { xs: 0, sm: 0, md: 1, lg: 1, xl: 2 }
const abstand = (wert: unknown): number => (typeof wert === 'number' ? wert : (REIHEN[String(wert)] ?? 0))
const zahl = (wert: unknown): number => (typeof wert === 'number' ? wert : 0)

const bricht = (k: Knoten): boolean => k.props?.wrap === undefined || k.props.wrap === 'wrap'
const spalte = (k: Knoten): boolean => k.props?.flexDirection === 'column'
const quer = (k: Knoten): number => abstand(k.props?.columnGap ?? k.props?.gap)

/** Die Breite, die ein Knoten ohne Grenze hätte. */
function natuerlich(k: Knoten): number {
  if (typeof k.props?.width === 'number' && k.type === 'Box') return k.props.width
  switch (k.type) {
    case 'Text':
      return Math.max(...textVon(k).split('\n').map(zellen))
    case 'Svg':
      return SYMBOL_BREITE
    case 'Button':
      return (k.props?.plain === true ? 0 : KNOPF_RAND) + (kinder(k).length > 0 ? reihe(k, natuerlich) : zellen(String(k.props?.label ?? '')))
    case 'Box':
      return Math.max(zahl(k.props?.minWidth), 2 * zahl(k.props?.paddingX) + (spalte(k) ? Math.max(0, ...kinder(k).map(natuerlich)) : reihe(k, natuerlich)))
    default:
      return 0
  }
}

/** Die engste Breite, in der ein Knoten noch lesbar steht. */
function engste(k: Knoten): number {
  if (typeof k.props?.width === 'number' && k.type === 'Box') return k.props.width
  if (k.type === 'Text') return bricht(k) ? Math.min(natuerlich(k), TEXT_MINDESTENS) : 1
  if (k.type !== 'Box') return natuerlich(k)
  const innen = kinder(k).map(engste)
  return Math.max(zahl(k.props?.minWidth), 2 * zahl(k.props?.paddingX) + (spalte(k) || k.props?.flexWrap === 'wrap' ? Math.max(0, ...innen) : reihe(k, engste)))
}

const reihe = (k: Knoten, breite: (k: Knoten) => number): number => {
  const alle = kinder(k).map(breite)
  return alle.reduce((summe, b) => summe + b, 0) + quer(k) * Math.max(0, alle.length - 1)
}

/** Wie viele Zeilen ein Text in dieser Breite braucht; ein Wort, das länger ist, bricht hart um. */
function zeilen(k: Knoten, platz: number): number {
  const absaetze = textVon(k).split('\n')
  if (!bricht(k)) return absaetze.length
  return absaetze.reduce((summe, absatz) => {
    let n = 1
    let belegt = 0
    for (const wort of absatz.split(' ')) {
      const b = zellen(wort)
      if (belegt > 0 && belegt + 1 + b > platz) {
        n += 1
        belegt = 0
      }
      belegt += (belegt > 0 ? 1 : 0) + b
      while (belegt > platz) {
        n += 1
        belegt -= platz
      }
    }
    return summe + n
  }, 0)
}

const name = (k: Knoten): string => schluessel(k) || `${String(k.type)} „${textVon(k).slice(0, 30)}“`

/** Die Höhe eines Knotens in Zeilen; was breiter ist als sein Platz, kommt mit Namen in `zuBreit`. */
export function lege(k: Knoten, platz: number, zuBreit: string[]): number {
  const eng = engste(k)
  if (eng > platz) zuBreit.push(`${name(k)}: braucht ${eng} von ${platz} Zellen`)
  if (k.type === 'Text') return zeilen(k, Math.max(1, platz))
  if (k.type === 'Button' || k.type === 'Svg') return 1
  // Wahl- und Textfelder zeichnet die Fläche selbst über ihre ganze Breite: die Beschriftung und darunter das Feld.
  if (k.type !== 'Box') return 2
  const innen = (typeof k.props?.width === 'number' ? k.props.width : platz) - 2 * zahl(k.props?.paddingX)
  const rand = 2 * zahl(k.props?.paddingY)
  const inhalt = kinder(k)
  if (inhalt.length === 0) return rand
  if (spalte(k)) {
    const nach = abstand(k.props?.rowGap ?? k.props?.gap)
    return rand + inhalt.reduce((summe, x) => summe + lege(x, innen, zuBreit), 0) + nach * (inhalt.length - 1)
  }
  const luecke = quer(k)
  if (k.props?.flexWrap === 'wrap') {
    let hoehe = 0
    let belegt = 0
    let hoch = 0
    for (const x of inhalt) {
      const b = Math.min(natuerlich(x), innen)
      if (belegt > 0 && belegt + luecke + b > innen) {
        // `gap` gilt auch nach unten, `columnGap` nicht.
        hoehe += hoch + abstand(k.props?.rowGap ?? k.props?.gap)
        belegt = 0
        hoch = 0
      }
      belegt += (belegt > 0 ? luecke : 0) + b
      hoch = Math.max(hoch, lege(x, b, zuBreit))
    }
    return rand + hoehe + hoch
  }
  // Eine Reihe ohne Umbruch: Was sich nicht verkleinern lässt, bekommt seine Breite, der Rest teilt sich, was bleibt.
  const frei = innen - luecke * (inhalt.length - 1)
  const breiten = inhalt.map(natuerlich)
  const zuviel = (): number => breiten.reduce((summe, b) => summe + b, 0) - frei
  for (const i of [...inhalt.keys()].sort((a, b) => (breiten[b] ?? 0) - (breiten[a] ?? 0))) {
    const x = inhalt[i]
    if (x !== undefined && zuviel() > 0) breiten[i] = Math.max(engste(x), (breiten[i] ?? 0) - zuviel())
  }
  return rand + Math.max(...inhalt.map((x, i) => lege(x, breiten[i] ?? 0, zuBreit)))
}

/** Die Breite der Leiste, wenn nichts umbricht und nichts abgeschnitten wird. */
export const reihenBreite = (leiste: Knoten): number => natuerlich(leiste)
