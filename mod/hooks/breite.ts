// Was in eine Zeile passt. Die App sagt dem Mod nur die Breite seiner Fläche in Zellen (`bodyColumns`); was breiter ist, läuft über den Rand oder über das Nachbarfeld (Owner 24.12.2026: „beim mod
// mehrere ansichten überlappend“). Darum rechnet der Mod selbst: Text bricht um, Knöpfe und die Zeilen der Leiste kürzen sich hier. Reine Rechnung, ohne `$`.
import type { RenderInput } from 'claude-code'

import { ABSCHNITT_BOX, FELD_BOX, RASTER } from './stil'

/** Wie viele Zellen ein Text auf dem Bildschirm braucht: Bildzeichen („✨“) und ostasiatische Zeichen zwei, Verbinder keine. */
export function zellen(text: string): number {
  let summe = 0
  for (const zeichen of text) {
    if (/\p{M}|\u200d|[\ufe00-\ufe0f]/u.test(zeichen)) continue
    summe += /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/u.test(zeichen) ? 2 : 1
  }
  return summe
}

/** Der Text in höchstens so vielen Zellen; was fehlt, zeigt „…“ an. */
export function kuerze(text: string, platz: number): string {
  if (zellen(text) <= platz) return text
  let kurz = ''
  for (const zeichen of text) {
    if (zellen(kurz + zeichen) > platz - 1) break
    kurz += zeichen
  }
  return platz < 1 ? '' : `${kurz.trimEnd()}…`
}

/** Wie `kuerze`, aber nur um ganze Wörter: „Harness reparieren…“, nie „Harness repar…“. Bliebe so nur eine Nummer stehen („#12…“, „3…“), steht das erste Wort lieber angefangen da. */
export function kuerzeWorte(text: string, platz: number): string {
  const kurz = kuerze(text, platz)
  const stamm = kurz.slice(0, -1)
  if (kurz === text || !stamm.includes(' ') || text[stamm.length] === ' ') return kurz
  const worte = stamm.slice(0, stamm.lastIndexOf(' ')).trimEnd()
  return /\p{L}/u.test(worte) ? `${worte}…` : kurz
}

/** Ein Stück einer Zeile: sein Text, was es daneben noch braucht (Symbol, Rand eines Knopfes), wann es dran ist, wenn es eng wird (0 zuerst), und wie viel von ihm stehen bleibt (0: ganz oder gar nicht). */
export type Stueck = { text: string; rand: number; rang: number; mindestens: number }

/**
 * Passt eine Zeile in ihren Platz: Erst kürzt sich das Stück mit dem kleinsten Rang bis auf sein Mindestes, dann das nächste. Reicht das nicht, fallen sie in derselben Reihenfolge weg (null);
 * das letzte bleibt immer stehen, notfalls gekürzt. Was danach frei ist, bekommen die Stücke zurück, das mit dem größten Rang zuerst.
 */
export function passeEin(stuecke: readonly Stueck[], platz: number, abstand: number): (string | null)[] {
  const texte: (string | null)[] = stuecke.map(s => s.text)
  const zuviel = (): number => {
    const da = stuecke.flatMap((s, i) => (texte[i] === null ? [] : [zellen(texte[i] ?? '') + s.rand]))
    return da.reduce((summe, b) => summe + b, 0) + abstand * Math.max(0, da.length - 1) - platz
  }
  const reihe = stuecke.map((s, i) => ({ i, rang: s.rang, mindestens: s.mindestens })).sort((a, b) => a.rang - b.rang)
  const kuerzen = (i: number, mindestens: number): void => {
    const text = texte[i] ?? ''
    if (zuviel() > 0) texte[i] = mindestens === 0 ? null : kuerzeWorte(text, Math.max(mindestens, zellen(text) - zuviel()))
  }
  for (const { i, mindestens } of reihe) kuerzen(i, mindestens)
  for (const { i } of reihe.slice(0, -1)) if (zuviel() > 0) texte[i] = null
  const letztes = reihe.at(-1)
  if (letztes !== undefined) kuerzen(letztes.i, 1)
  for (const { i, mindestens } of [...reihe].reverse()) {
    const { text, rand } = stuecke[i]!
    const jetzt = texte[i] ?? null
    const platzDafuer = jetzt === null ? -zuviel() - abstand - rand : zellen(jetzt) - zuviel()
    if (zellen(text) <= platzDafuer || (mindestens > 0 && platzDafuer >= mindestens)) texte[i] = kuerzeWorte(text, platzDafuer)
  }
  return texte
}

/** Die Zellen, die das Fenster für Blöcke hat: seine Breite ohne Rand, nie weniger als die kleinste. */
export const fensterBreite = (e: RenderInput<'Pane'>): number => Math.max(RASTER.kleinste, e.props.bodyColumns - RASTER.rand)
/** Die Breite im Inneren eines Abschnitts und im Inneren eines Feldes: ohne ihren Rand. */
export const imAbschnitt = (breite: number): number => breite - 2 * ABSCHNITT_BOX.paddingX
export const imFeld = (breite: number): number => breite - 2 * FELD_BOX.paddingX
