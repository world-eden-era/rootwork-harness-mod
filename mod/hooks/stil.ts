// Alle Symbole, Farben und Abstände des Mods an einer Stelle; die Wörter stehen in woerter.ts.
// Übernommen aus dem alten Mod (world-eden-era/rootwork-mod, hooks/stil.ts) und auf das gekürzt, was der Neubau braucht. Die Regeln des Owners dazu:
// - Ein Zeichen hat genau eine Bedeutung, die Farbe trägt den Zustand (grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen), nie einen Füllgrad
//   (Owner 28.11.2026: „eine einheitliche Farbskala … so wie das halt auch in Claude Code angezeigt wird“).
// - Schriftfarben sind Theme-Schlüssel: sie folgen so hell und dunkel der App. Rohe Farben gibt es nur dort, wo das Thema keinen Schlüssel hat: der graue Grund der Karten und Felder und die Strichfarbe
//   der Symbole (ein Symbol ist ein Bild und kann die Schriftfarbe nicht erben). Beide stehen unten, gemessen an den Bildschirmfotos der App (Owner 19.12.2026).
// - Symbole sind die Linien-Symbole aus Lucide (symbole.tsx), nie Zeichen aus dem Zeichensatz und nie selbst gemalt; auf dem Terminal, das keine Bilder zeichnet, steht das Zeichen als Text.
// - Keine eigenen Maße ohne Grund: Abstände nehmen die Schritte der App (`xs` bis `lg`), Schriften die Stufen der App.
// Farben, Durchsicht, Mindestbreiten und Beschriftungen stehen als „Aussehen“ in den Einstellungen (core/lib/defaults.mjs); `setzeAussehen` legt sie auf die Werte hier, sobald der Stand
// gelesen ist. Die Werte unten sind dieselben Vorgaben und gelten nur bis dahin.
import type { Space, ThemeKey } from 'claude-code'

import type { Aussehen, DienstZustand, ProfilDienst, SchrittStand } from '../types'
import type { SymbolName } from './symbole-daten'

/** Ein Zustandszeichen: das Symbol der Desktop-App mit seiner Strichfarbe, das Zeichen fürs Terminal und die Schriftfarbe des Zustands. */
type Stil = { readonly symbol: string; readonly farbe: ThemeKey; readonly icon: SymbolName; readonly iconFarbe: string }

/**
 * Die Symbole: Größe in CSS-Pixeln, Strichstärke und die Strichfarben. Ein Symbol ist ein Bild, es kann die Schriftfarbe der App nicht erben, und ob die Einstellung `theme` dem
 * entspricht, was die App zeigt, ist nicht geprüft; darum stehen die Farben fest. Grau und Grün sind etwas dunkler als die Nebentexte der App, damit sie auf hellem und dunklem Grund zu sehen sind;
 * Gelb ist das Gelb der Anzeige „Dein Verbrauch“ der App (gemessen am Bildschirmfoto des Owners vom 19.12.2026).
 */
export const SYMBOL = { groesse: 16, strich: 1.75, grau: '#8a8a8a', gruen: '#3f9c60', rot: '#e5534b', gelb: '#fbb315' }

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
export const OK_STIL: Stil = { symbol: '✓', farbe: 'success', icon: 'circle-check', get iconFarbe() { return SYMBOL.gruen } }
export const FEHLER_STIL: Stil = { symbol: '✘', farbe: 'error', icon: 'circle-x', get iconFarbe() { return SYMBOL.rot } }
export const ABLAUF_STIL: Stil = { symbol: '⧖', farbe: 'warning', icon: 'clock-alert', get iconFarbe() { return SYMBOL.gelb } }
export const HINWEIS_STIL: Stil = { symbol: '!', farbe: 'warning', icon: 'triangle-alert', get iconFarbe() { return SYMBOL.gelb } }

const DIENST_STIL: Readonly<Record<DienstZustand, Stil>> = {
  angemeldet: OK_STIL,
  fehlt: FEHLER_STIL,
  laeuftAb: ABLAUF_STIL,
}
/** Das Zeichen eines Zugangs. Ein abgelaufener geht so wenig wie einer, der fehlt. */
export const dienstStil = ({ zustand, tage = 0 }: Pick<ProfilDienst, 'zustand' | 'tage'>): Stil => (tage < 0 ? FEHLER_STIL : DIENST_STIL[zustand])

export const SCHRIFT = {
  /** Kopfzeile eines Abschnitts. */
  abschnitt: 'semibold',
  /** Name einer Einstellung oder einer Karte. */
  name: 'medium',
  /** Zusatzzeilen („gilt: …“, Version): die kleinste Stufe der App, grau. */
  klein: 'caption',
} as const

/** Das Zeichen vor einem Projekt auf dem Terminal, das keine Symbole zeichnet: auf- oder zugeklappt. */
export const KLAPPE = { offen: '▾', zu: '▸' } as const

/** Lange Listen (lange-listen.tsx): So viele Einträge stehen zuerst da und kommen je Klick dazu; so viele Möglichkeiten hat ein Wahlfeld höchstens (die App nimmt 64). */
export const LISTE = { schritt: 12, wahl: 60, saetze: 3, sitzungsKarten: 6 } as const

/** So lange ruht das Tippen im Suchfeld, bevor gesucht wird. */
export const SUCHE_WARTET_MS = 300

/** Blinken von „läuft“: ein Wechsel je Sekunde (Auftrag E3b des alten Mods: höchstens ein Wechsel je Sekunde). */
export const PULS = true
export const PULS_MS = 1000

/**
 * Das Grau der Abschnitte und Felder. Es soll das Grau der App sein (Owner 19.12.2026: „richtig schön mit diesem gleichen Claude-Grau … dass das halt auch wirklich zu dem originalen Claude-Design
 * passt“). Der Mod kennt das Thema nicht (alle Schlüssel sind Schriftfarben) und nimmt darum ein durchscheinendes Grau statt eines festen Wertes: #808080 mit 12 Prozent ergibt auf der Leiste
 * der App etwa #2f2f2f (der Abschnitt), mit 32 Prozent darauf etwa #494949 (das Feld), nahe am Grau eines Knopfes; auf hellem Grund ergibt dasselbe ein helles Grau. Die Deckkraft in Prozent
 * steht in den Einstellungen (`aussehen.durchsicht`).
 */
const GRAU = '#808080'
/** Eine Farbe mit Deckkraft in Prozent als #rrggbbaa. */
export const mitDurchsicht = (farbe: string, prozent: number): string => `${farbe}${Math.round((prozent * 255) / 100).toString(16).padStart(2, '0')}`

/**
 * Ein Abschnitt: eine graue Fläche ohne Umriss, mit Rand innen: zwei Zellen seitlich, eine oben und unten (Owner 19.12.2026 auf die Frage, ob die Kacheln mit Umriss, die es damals gab,
 * auch graue Flächen werden: „Ja, genau, mit den offiziellen, auch mit richtig schön mit diesem gleichen Claude-Grau“; vorher: „nicht von diesen komischen anderen Kacheln mit den
 * Umrissen“). Die Felder darin liegen heller darauf (`FELD_BOX`). Abgerundete Ecken gibt es für eine gefüllte Fläche nicht.
 */
export const ABSCHNITT_BOX = { backgroundColor: mitDurchsicht(GRAU, 12), paddingX: 2, paddingY: 1 }
/** Ein Abschnitt, der auf etwas hinweist (Warnung): dieselbe Fläche in Gelb. */
export const WARN_BOX = { backgroundColor: mitDurchsicht(SYMBOL.gelb, 16), paddingX: 2, paddingY: 1 }

/**
 * Ein Feld in einem Abschnitt: heller grau hinterlegt, ohne Umriss (Owner 19.12.2026: „in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene
 * grau hinterlegte Felder nochmal zu legen“). Der Abschnitt trägt den Titel, die Felder tragen je eine Einstellung oder einen Eintrag der Liste.
 * Abstand im grauen Feld: zwei Zellen links und rechts, eine oben und unten (Owner 19.12.2026: „Schrift ist sehr an den Rand geklatscht von den Karten. Also oben und unten auf jeden Fall.“;
 * gemeint sind die grauen Felder). In einem engen Fenster bleibt seitlich je eine Zelle (`setzeRand`), sonst nähme der Rand dem Inhalt ein Drittel der Breite.
 */
export const FELD_BOX = { backgroundColor: mitDurchsicht(GRAU, 32), paddingX: 2, paddingY: 1 }

/**
 * Das Raster des Fensters (raster.tsx): wie viele Zellen breit ein Block mindestens sein muss, damit er neben einem anderen stehen darf. Die Breite des Fensters kennt das Fenster selbst
 * (`bodyColumns`), die Spalten rechnet der Mod daraus (Owner 19.12.2026: „bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn“). Die Werte stehen in den
 * Einstellungen (`aussehen.mindestbreiten`).
 */
export const MIN_BREITE = {
  /** Eine Angabe im Kopf des Fensters, Text und Knopf; daneben steht die nächste, solange beide in die Zeile passen. */
  kachel: 22,
  /** Ein Feld mit einem Wahlfeld, einem Zugang, einer Sperre oder einem Eintrag der Vorschau beim Importieren. */
  feld: 30,
  /** Ein Block der Live-Anzeige mit Titel, Zeile und Kästchen. */
  karte: 44,
  /** Der Umschalter der Ebene und das Wahlfeld daneben. */
  leiste: 36,
}

/** Legt das Aussehen aus den Einstellungen auf die Werte oben. */
export function setzeAussehen(a: Aussehen): void {
  Object.assign(SYMBOL, a.farben)
  ABSCHNITT_BOX.backgroundColor = mitDurchsicht(GRAU, a.durchsicht.flaeche)
  FELD_BOX.backgroundColor = mitDurchsicht(GRAU, a.durchsicht.feld)
  WARN_BOX.backgroundColor = mitDurchsicht(a.farben.gelb, a.durchsicht.hinweis)
  Object.assign(MIN_BREITE, { kachel: a.mindestbreiten.kachel, feld: a.mindestbreiten.feld, karte: a.mindestbreiten.karte, leiste: a.mindestbreiten.umschalter })
}

/** Der seitliche Rand der Flächen und Felder: zwei Zellen, in einem Fenster unter `eng` Zellen eine. */
const SEITENRAND = { weit: 2, schmal: 1, eng: 40 }
export function setzeRand(bodyColumns: number): void {
  const rand = bodyColumns < SEITENRAND.eng ? SEITENRAND.schmal : SEITENRAND.weit
  for (const box of [ABSCHNITT_BOX, FELD_BOX, WARN_BOX]) box.paddingX = rand
}

export const RASTER = {
  /** Zellen zwischen zwei Blöcken einer Zeile; die Breite jedes Blocks rechnet damit. */
  luecke: 1,
  /** Zwischen den Zeilen eines Rasters. */
  zeilenabstand: 'sm',
  /** Zellen, die das Fenster von seiner Breite für Rand und Rollbalken abzieht, damit keine Zeile über den Rand läuft. */
  rand: 2,
  /** Die kleinste Breite, mit der das Fenster rechnet, wenn es sehr schmal wird. */
  kleinste: 16,
} as const

/** Was ein Knopf neben seinem Wort braucht (Zellen): sein eigener Rand („[ … ]“ auf dem Terminal), auf der Desktop-App das Symbol mit seinem Abstand, und der schmale Rand je Seite eines flachen Knopfs. */
export const KNOPF = { rand: 4, symbol: 3, flach: 1 } as const

/**
 * Die Leiste über dem Eingabefeld: genau eine flache Zeile (Owner 25.12.2026 zu den zwei Zeilen davor: „das nimmt immer noch zuviel platz ein“). `abstand`: Zellen zwischen ihren Angaben,
 * immer nur nebeneinander (`columnGap`). `rest`: So viele Zeichen bleiben von einem gekürzten Wort mindestens stehen.
 */
export const LEISTE = { abstand: 2, rest: 6 } as const

export const ABSTAND: {
  readonly zeile: Space
  readonly fenster: number
  readonly knoepfe: number
  readonly angaben: number
  readonly gruppen: number
  readonly block: Space
} = {
  /** Zwischen zwei Zeilen einer Liste: kleiner Schritt der App. */
  zeile: 'sm',
  /** Zwischen den Abschnitten des Fensters: eine Zeile. */
  fenster: 1,
  /** Zwischen Knöpfen und Feldern einer Reihe: eine Zelle. */
  knoepfe: 1,
  /** Zwischen einem Text und den Knöpfen dahinter. */
  angaben: 2,
  /** Zwischen zwei Angaben des Kopfes, je Text und Knopf. */
  gruppen: 4,
  /** Zwischen den Blöcken innerhalb eines Abschnitts. */
  block: 'md',
}
