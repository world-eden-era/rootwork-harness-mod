// Alle Symbole, Farben und Abstände des Mods an einer Stelle; die Wörter stehen in woerter.ts.
// Übernommen aus dem alten Mod (world-eden-era/rootwork-mod, hooks/stil.ts) und auf das gekürzt, was der Neubau braucht. Die Regeln des Owners dazu:
// - Ein Zeichen hat genau eine Bedeutung, die Farbe trägt den Zustand (grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen), nie einen Füllgrad
//   (Owner 28.11.2026: „eine einheitliche Farbskala … so wie das halt auch in Claude Code angezeigt wird“).
// - Farben sind nur Theme-Schlüssel, nie eine rohe Farbe: sie folgen so hell und dunkel der App.
// - Symbolknöpfe haben kein `label` (die Desktop-App zeigt bei `label` und Kind das Wort statt des Zeichens, gemessen im alten Mod).
// - Keine eigenen Maße ohne Grund: Abstände nehmen die Schritte der App (`xs` bis `lg`), Schriften die Stufen der App.
import type { Space, ThemeKey } from 'claude-code'

import type { DienstZustand, SchrittStand } from '../types'

type Stil = { readonly symbol: string; readonly farbe: ThemeKey }

/** Der Knopf der Leiste, der das Seitenfenster öffnet (Owner 08.12.2026: „dieses Fenster öffnen Icon“), und der Knopf, der einen Satz schließt. */
export const KNOPF_SYMBOL = { fensterOeffnen: '⬈', schliessen: '✕' } as const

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

/** ✓ heißt in Ordnung (angemeldet, genug frei), ✘ heißt Fehler (fehlt, zu wenig frei), ⧖ heißt läuft bald ab, ! heißt Hinweis. */
export const OK_STIL: Stil = { symbol: '✓', farbe: 'success' }
export const FEHLER_STIL: Stil = { symbol: '✘', farbe: 'error' }
export const ABLAUF_STIL: Stil = { symbol: '⧖', farbe: 'warning' }
export const HINWEIS_STIL: Stil = { symbol: '!', farbe: 'warning' }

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
 * Eine Karte: ein Rahmen mit abgerundeter Linie in der ruhigen Farbe der App und Rand innen. Kacheln im Kopfstreifen und Karten in den Reitern sehen so gleich aus
 * (Owner 18.12.2026: „richtig modernes Design“). Nur Theme-Schlüssel, keine rohe Farbe.
 */
export const KARTE_BOX = { borderStyle: 'round', borderColor: 'subtle', paddingX: 1 } as const
/** Eine Karte, die auf etwas hinweist (Warnung): derselbe Rahmen in der Farbe der Warnung. */
export const WARN_KARTE_BOX = { borderStyle: 'round', borderColor: 'warning', paddingX: 1 } as const

/**
 * Mindestbreiten in Zellen für Kacheln und Karten, die nebeneinander stehen, solange der Platz reicht, und sonst untereinander (Owner 19.12.2026: „wenn genug Platz ist, könnten die
 * nebeneinander stacken. Die ziehen sich aktuell irgendwie alle nur lang“). Dazu trägt die Reihe `flexWrap="wrap"` und jede Karte `flexGrow={1}`: das Fenster rechnet, wie viele in eine Zeile passen.
 */
export const MIN_BREITE = { kachel: 20, karte: 34 } as const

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
