// Hilfen, um die gezeichnete Baumstruktur (`ui.drawn()`) zu lesen (übernommen aus dem alten Mod, tests/baum.ts).
/** `hover` steht in der Baumstruktur am Knoten selbst, nicht in seinen `props`. */
export type Knoten = { type?: string; props?: Record<string, unknown>; hover?: unknown; children?: unknown }

export const kinder = (k: unknown): Knoten[] => {
  const c = (k as Knoten | undefined)?.children
  return (Array.isArray(c) ? c : c === undefined ? [] : [c]).filter((x): x is Knoten => typeof x === 'object' && x !== null)
}

export const durchlaufe = (baum: unknown, f: (k: Knoten) => void): void => {
  if (Array.isArray(baum)) return baum.forEach(x => durchlaufe(x, f))
  if (typeof baum !== 'object' || baum === null) return
  f(baum as Knoten)
  const c = (baum as Knoten).children
  if (c !== undefined) durchlaufe(c, f)
}

/** Aller Text unter einem Knoten, zusammengesetzt. */
export const textVon = (k: unknown): string => {
  if (typeof k === 'string') return k
  if (Array.isArray(k)) return k.map(textVon).join('')
  if (typeof k !== 'object' || k === null) return ''
  return textVon((k as Knoten).children)
}

/**
 * Der Text jedes äußersten Text-Knotens als eine Zeile (ein Text in einem Text zählt zur Zeile des äußeren), damit „gilt: …“ und die Zeile davor nicht
 * ineinanderlaufen. Die Kinder eines Text-Knotens sind eine Liste, nie ein einzelner Satz.
 */
export const textZeilen = (baum: unknown): string[] => {
  const zeilen: string[] = []
  const gehe = (k: unknown): void => {
    if (Array.isArray(k)) return k.forEach(gehe)
    if (typeof k !== 'object' || k === null) return
    const knoten = k as Knoten
    if (knoten.type === 'Text') {
      const t = textVon(knoten)
      if (t !== '') zeilen.push(t)
      return
    }
    if (knoten.children !== undefined) gehe(knoten.children)
  }
  gehe(baum)
  return zeilen
}

export const alleKnoten = (baum: unknown, wahl: (k: Knoten) => boolean): Knoten[] => {
  const treffer: Knoten[] = []
  durchlaufe(baum, k => {
    if (wahl(k)) treffer.push(k)
  })
  return treffer
}

export const schluessel = (k: Knoten): string => String(k.props?.key ?? '')

/** Der eine Knoten mit diesem `key`; sonst fällt der Test. */
export const mitSchluessel = (baum: unknown, key: string): Knoten => {
  const treffer = alleKnoten(baum, k => schluessel(k) === key)
  if (treffer.length !== 1) throw new Error(`Knoten „${key}“: ${treffer.length} statt 1 gefunden`)
  return treffer[0] as Knoten
}

/** Der eine Link unter einem Knoten (ein Link trägt seinen `key` nicht im gezeichneten Baum, darum wird er nach dem Typ gesucht); sonst fällt der Test. */
export const einzigerLink = (baum: unknown): Knoten => {
  const treffer = alleKnoten(baum, k => k.type === 'Link')
  if (treffer.length !== 1) throw new Error(`Links: ${treffer.length} statt 1 gefunden`)
  return treffer[0] as Knoten
}

/** Gibt es einen Knoten mit diesem `key`. */
export const gibt = (baum: unknown, key: string): boolean => alleKnoten(baum, k => schluessel(k) === key).length > 0
