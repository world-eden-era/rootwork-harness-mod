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
 * Ein Feld in einer Karte: grau hinterlegt, ohne Rahmen (Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene grau
 * hinterlegte Felder nochmal zu legen“). Die Karte trägt den Titel und den Rahmen, die Felder tragen je eine Einstellung oder einen Eintrag der Liste.
 * Der Grund ist ein durchscheinendes Grau und kein Schlüssel des Themas, weil das Thema keinen Hintergrund für ein Feld kennt (alle Schlüssel sind Schriftfarben): es liegt über dem hellen wie
 * über dem dunklen Grund der App. Er steht nur hier. Ob die Fläche der App den Wert mit Durchsicht zeichnet, sieht nur der Owner dort; zeichnet sie ihn nicht, fehlt das Grau, und das Feld
 * steht trotzdem richtig.
 */
export const FELD_GRUND = '#80808026'
/**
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
  /** Was ein Rahmen mit Rand innen von der Breite der Karte nimmt: zwei Zellen Linie und zwei Zellen Rand. */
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
