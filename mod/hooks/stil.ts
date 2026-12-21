// Alle Symbole, Farben und Abstände des Mods an einer Stelle; die Wörter stehen in woerter.ts.
// Übernommen aus dem alten Mod (world-eden-era/rootwork-mod, hooks/stil.ts) und auf das gekürzt, was der Neubau braucht. Die Regeln des Owners dazu:
// - Ein Zeichen hat genau eine Bedeutung, die Farbe trägt den Zustand (grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen), nie einen Füllgrad
//   (Owner 28.11.2026: „eine einheitliche Farbskala … so wie das halt auch in Claude Code angezeigt wird“).
// - Schriftfarben sind Theme-Schlüssel: sie folgen so hell und dunkel der App. Rohe Farben gibt es nur dort, wo das Thema keinen Schlüssel hat: der graue Grund der Karten und Felder und die Strichfarbe
//   der Symbole (ein Symbol ist ein Bild und kann die Schriftfarbe nicht erben). Beide stehen unten, gemessen an den Bildschirmfotos der App (Owner 19.12.2026).
// - Symbole sind die Linien-Symbole aus Lucide (symbole.tsx), nie Zeichen aus dem Zeichensatz und nie selbst gemalt; auf dem Terminal, das keine Bilder zeichnet, steht das Zeichen als Text.
// - Keine eigenen Maße ohne Grund: Abstände nehmen die Schritte der App (`xs` bis `lg`), Schriften die Stufen der App.
import type { Space, ThemeKey } from 'claude-code'

import type { DienstZustand, SchrittStand } from '../types'
import type { SymbolName } from './symbole-daten'

/** Ein Zustandszeichen: das Symbol der Desktop-App mit seiner Strichfarbe, das Zeichen fürs Terminal und die Schriftfarbe des Zustands. */
type Stil = { readonly symbol: string; readonly farbe: ThemeKey; readonly icon: SymbolName; readonly iconFarbe: string }

/** Das Zeichen des Knopfes, der einen Satz schließt, auf dem Terminal; die Desktop-App zeichnet dafür das Symbol „x“. */
export const KNOPF_SYMBOL = { schliessen: '✕' } as const

/**
 * Die Symbole: Größe in CSS-Pixeln, Strichstärke und die Strichfarben. Ein Symbol ist ein Bild, es kann die Schriftfarbe der App nicht erben, und ob die Einstellung `theme` dem
 * entspricht, was die App zeigt, ist nicht geprüft; darum stehen die Farben fest. Das Grau ist das Grau der Nebentexte der App (gemessen am Bildschirmfoto des Owners vom 19.12.2026: #9e9e9e) und liest sich auf hell und dunkel; Gelb ist das Gelb
 * der Anzeige „Dein Verbrauch“ der App (gemessen: #fbb315). Grün und Rot sind gewählt, nicht gemessen. Ist ein Symbol zu blass oder zu grell, ändert man es nur hier.
 */
export const SYMBOL = { groesse: 16, strich: 1.75, grau: '#9e9e9e', gruen: '#4caf6e', rot: '#e5534b', gelb: '#fbb315' } as const

/** Die Kästchen im Plan einer Karte: ein Zeichen, eine Größe; die Farbe ist der Zustand des Schritts. */
export const KAESTCHEN_ZEICHEN = '■'
export const KAESTCHEN_FARBE: Readonly<Record<SchrittStand, ThemeKey>> = {
  erledigt: 'success',
  laeuft: 'suggestion',
  fehlgeschlagen: 'error',
  offen: 'inactive',
}
/** Der andere Wert des Blinkens von „läuft“: grau. */
export const PULS_AUS: ThemeKey = 'inactive'

/** Ein Haken im Kreis heißt in Ordnung (angemeldet, genug frei), ein Kreuz im Kreis Fehler (fehlt, zu wenig frei), eine Uhr mit Ausrufezeichen läuft bald ab, ein Warndreieck ist ein Hinweis. */
export const OK_STIL: Stil = { symbol: '✓', farbe: 'success', icon: 'circle-check', iconFarbe: SYMBOL.gruen }
export const FEHLER_STIL: Stil = { symbol: '✘', farbe: 'error', icon: 'circle-x', iconFarbe: SYMBOL.rot }
export const ABLAUF_STIL: Stil = { symbol: '⧖', farbe: 'warning', icon: 'clock-alert', iconFarbe: SYMBOL.gelb }
export const HINWEIS_STIL: Stil = { symbol: '!', farbe: 'warning', icon: 'triangle-alert', iconFarbe: SYMBOL.gelb }

export const DIENST_STIL: Readonly<Record<DienstZustand, Stil>> = {
  angemeldet: OK_STIL,
  fehlt: FEHLER_STIL,
  laeuftAb: ABLAUF_STIL,
}

export const SCHRIFT = {
  /** Kopfzeile eines Abschnitts. */
  abschnitt: 'semibold',
  /** Name einer Einstellung oder Karte. */
  name: 'medium',
  /** Zusatzzeilen („gilt: …“, Version): die kleinste Stufe der App, grau. */
  klein: 'caption',
} as const

/** Blinken von „läuft“: ein Wechsel je Sekunde (Auftrag E3b des alten Mods: höchstens ein Wechsel je Sekunde). */
export const PULS = true
export const PULS_MS = 1000

/**
 * Das Grau der Karten und Felder. Es soll das Grau der App sein (Owner 19.12.2026: „richtig schön mit diesem gleichen Claude-Grau … dass das halt auch wirklich zu dem originalen Claude-Design
 * passt“). Gemessen am Bildschirmfoto der App (dunkles Thema): die Fläche ist #1f1f1f, die Leiste #242424, ein Knopf #444444, die gewählte Zeile der Einstellungen #3b3b3b. Der Mod kennt das Thema nicht
 * (alle Schlüssel sind Schriftfarben) und nimmt darum ein durchscheinendes Grau statt eines festen Wertes: #808080 mit 12 Prozent ergibt auf #242424 etwa #2f2f2f (die Karte), mit 32 Prozent auf der
 * Karte etwa #494949 (das Feld in der Karte), nahe am Grau eines Knopfes der App; auf hellem Grund ergibt dasselbe ein helles Grau. Ob die App den Wert mit Durchsicht zeichnet, sieht nur der Owner dort.
 */
export const KARTE_GRUND = '#8080801f'
export const FELD_GRUND = '#80808052'
/** Das Gelb einer Karte, die auf etwas hinweist: das Gelb der App (#fbb315) mit 16 Prozent. */
export const WARN_GRUND = '#fbb31529'

/**
 * Eine Karte: eine graue Fläche ohne Umriss, mit Rand innen (zwei Zellen seitlich, eine oben und unten). Kacheln im Kopfstreifen und Karten in den Reitern sehen so gleich aus (Owner 19.12.2026 auf
 * die Frage, ob die Kacheln mit Umriss auch graue Karten werden: „Ja, genau, mit den offiziellen, auch mit richtig schön mit diesem gleichen Claude-Grau“; vorher: „nicht von diesen komischen anderen
 * Kacheln mit den Umrissen“). Die Felder in einer Karte liegen heller darauf (`FELD_BOX`). Abgerundete Ecken gibt es für eine gefüllte Fläche nicht: die Box kennt nur einen Umriss mit runden Ecken.
 */
export const KARTE_BOX = { backgroundColor: KARTE_GRUND, paddingX: 2, paddingY: 1 } as const
/** Eine Karte, die auf etwas hinweist (Warnung): dieselbe Fläche in Gelb. */
export const WARN_KARTE_BOX = { backgroundColor: WARN_GRUND, paddingX: 2, paddingY: 1 } as const

/**
 * Ein Feld in einer Karte: heller grau hinterlegt als die Karte, ohne Umriss (Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene
 * grau hinterlegte Felder nochmal zu legen“). Die Karte trägt den Titel, die Felder tragen je eine Einstellung oder einen Eintrag der Liste. Der Grund steht oben (`FELD_GRUND`); zeichnet die App den
 * Wert nicht mit Durchsicht, fehlt das Grau, und das Feld steht trotzdem richtig.
 * Abstand im grauen Feld: zwei Zellen links und rechts, eine oben und unten. Vorher stand nur der seitliche Rand, und die Schrift klebte oben und unten am Rand des Grau
 * (Owner 19.12.2026: „Schrift ist sehr an den Rand geklatscht von den Karten. Also oben und unten auf jeden Fall. Das muss ein bisschen breiter.“; gemeint sind die grauen Felder,
 * nicht die Kacheln mit Umriss). Das Feld rechnet seine Breite selbst (das Raster gibt sie vor); der Abstand liegt darin und ändert keine Breite eines Blocks.
 */
export const FELD_BOX = { backgroundColor: FELD_GRUND, paddingX: 2, paddingY: 1 } as const

/**
 * Das Raster des Fensters (raster.tsx): wie viele Zellen breit ein Block mindestens sein muss, damit er neben einem anderen stehen darf. Die Breite des Fensters kennt das Fenster selbst
 * (`bodyColumns`), die Spalten rechnet der Mod daraus und verlässt sich nicht darauf, dass die Fläche Reihen von selbst umbricht (Owner 19.12.2026: „bei so schmalen Sachen, das alleine zu
 * stellen nach links, das ist totaler Schwachsinn“). Schmale Dinge (ein Wahlfeld) haben eine kleine Mindestbreite und stehen zu dritt oder zu viert nebeneinander, breite (eine Karte mit Plan)
 * eine große; ein langer Inhalt steht in einer Karte über die ganze Breite und trägt seine Felder darin wieder im Raster.
 */
export const MIN_BREITE = {
  /** Eine Kachel im Kopfstreifen: drei Zeilen Text. */
  kachel: 22,
  /** Ein Feld mit einem Wahlfeld, einem Zugang, einer Sperre oder einem Eintrag der Vorschau beim Importieren. */
  feld: 30,
  /** Eine Karte der Live-Anzeige mit Titel, Zeile und Kästchen. */
  karte: 44,
  /** Der Umschalter der Ebene und das Wahlfeld daneben. */
  leiste: 36,
} as const

export const RASTER = {
  /** Zellen zwischen zwei Blöcken einer Zeile; die Breite jedes Blocks rechnet damit. */
  luecke: 1,
  /** Zwischen den Zeilen eines Rasters. */
  zeilenabstand: 'sm',
  /** Zellen, die das Fenster von seiner Breite für Rand und Rollbalken abzieht, damit keine Zeile über den Rand läuft. */
  rand: 2,
  /** Die kleinste Breite, mit der das Fenster rechnet, wenn es sehr schmal wird. */
  kleinste: 24,
  /** Was eine Karte innen von ihrer Breite nimmt: je zwei Zellen Rand links und rechts (`KARTE_BOX`), keine Linie mehr. */
  karteInnen: 4,
  /** Was ein Feld innen von seiner Breite nimmt: je zwei Zellen Rand links und rechts (`FELD_BOX`). */
  feldInnen: 4,
} as const

/** Die Leiste über dem Eingabefeld: der Abstand zwischen ihren Angaben (Zellen) und die Breite der Angabe „Karte“, deren Titel danach abgeschnitten wird. */
export const LEISTE = { abstand: 2, karteBreite: 30 } as const

export const ABSTAND: {
  readonly zeile: Space
  readonly fenster: number
  readonly abschnitt: Space
  readonly knoepfe: number
  readonly einzug: number
  readonly block: Space
} = {
  /** Zwischen zwei Zeilen einer Liste: kleiner Schritt der App. */
  zeile: 'sm',
  /** Zwischen den Abschnitten des Fensters: eine Zeile. */
  fenster: 1,
  /** Zwischen der Kopfzeile eines Abschnitts und seinem Inhalt. */
  abschnitt: 'sm',
  /** Zwischen Knöpfen und Feldern einer Reihe: eine Zelle. */
  knoepfe: 1,
  /** Einzug unter einer aufgeklappten Zeile: zwei Zellen, so breit wie Zeiger und Leerzeichen. */
  einzug: 2,
  /** Zwischen den Blöcken innerhalb eines Abschnitts. */
  block: 'md',
}
