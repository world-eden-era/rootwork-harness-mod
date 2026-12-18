// Die Vererbung der Einstellungen über Harness, Projekt und Sitzung (Entscheidung 16, 19 und 29; Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist
// trotzdem alles variabel für mich.“). Reine Funktionen ohne `$`: ein Wert, der auf einer Ebene leer (null) ist, kommt von der Ebene darüber; auf der Ebene Harness steht
// immer ein Wert. Eine Sitzung gehört zu genau einem Projekt; die Kette einer Sitzung ist Sitzung, Projekt, Harness.
import type { AgentenWahl, Agententyp, Aufwand, Ebene, Ebenenwerte, Sitzung, Werte } from '../types'
import { PROJEKTE, ROOTWORK_ZUGANG, SITZUNGEN } from './beispieldaten'

/** Das Ziel einer Einstellung: die Ebene, dazu das Projekt und die Sitzung, falls die Ebene sie braucht. */
export type Ziel = { ebene: Ebene; projekt: string; sitzung: string }

type Glied = { ebene: Ebene; name: string; werte: Ebenenwerte }

/** Ein geltender Wert mit der Ebene und dem Namen der Ebene, von der er kommt; alles null: keine Ebene der Kette hat einen. */
export type Geltend<T> = { wert: T | null; ebene: Ebene | null; name: string | null }

export const projektDerSitzung = (id: string, sitzungen: readonly Sitzung[] = SITZUNGEN): string | null => sitzungen.find(s => s.id === id)?.projekt ?? null

/** Die Kette von der Ebene des Ziels nach oben bis zum Harness; ein unbekanntes Projekt oder eine unbekannte Sitzung fehlt in der Kette, nie erfunden. */
export function kette(werte: Werte, ziel: Ziel, sitzungen: readonly Sitzung[] = SITZUNGEN): Glied[] {
  const glieder: Glied[] = []
  if (ziel.ebene === 'sitzung') {
    const eigene = werte.sitzungen[ziel.sitzung]
    const s = sitzungen.find(x => x.id === ziel.sitzung)
    if (eigene !== undefined && s !== undefined) glieder.push({ ebene: 'sitzung', name: s.name, werte: eigene })
    const projekt = s?.projekt ?? ziel.projekt
    const p = werte.projekte[projekt]
    if (p !== undefined) glieder.push({ ebene: 'projekt', name: PROJEKTE.find(x => x.id === projekt)?.name ?? projekt, werte: p })
  } else if (ziel.ebene === 'projekt') {
    const p = werte.projekte[ziel.projekt]
    if (p !== undefined) glieder.push({ ebene: 'projekt', name: PROJEKTE.find(x => x.id === ziel.projekt)?.name ?? ziel.projekt, werte: p })
  }
  glieder.push({ ebene: 'harness', name: 'Harness', werte: werte.harness })
  return glieder
}

/** Die Werte genau der Ebene des Ziels (nicht die geerbten). */
export function eigene(werte: Werte, ziel: Ziel): Ebenenwerte {
  if (ziel.ebene === 'harness') return werte.harness
  if (ziel.ebene === 'projekt') return werte.projekte[ziel.projekt] ?? werte.harness
  return werte.sitzungen[ziel.sitzung] ?? werte.harness
}

/** Der geltende Wert eines Feldes mit der Ebene, von der er kommt; `wert` null, wenn keine Ebene der Kette einen hat. */
export function geltend<T>(werte: Werte, ziel: Ziel, lies: (e: Ebenenwerte) => T | null): Geltend<T> {
  for (const g of kette(werte, ziel)) {
    const w = lies(g.werte)
    if (w !== null) return { wert: w, ebene: g.ebene, name: g.name }
  }
  return { wert: null, ebene: null, name: null }
}

/** Der geltende Wert, ohne die Ebene des Ziels selbst: das, was „von oben“ käme, wenn das Feld hier leer wäre. */
export function vonOben<T>(werte: Werte, ziel: Ziel, lies: (e: Ebenenwerte) => T | null): Geltend<T> {
  if (ziel.ebene === 'harness') return { wert: null, ebene: null, name: null }
  const oben: Ziel = ziel.ebene === 'sitzung' ? { ebene: 'projekt', projekt: projektDerSitzung(ziel.sitzung) ?? ziel.projekt, sitzung: ziel.sitzung } : { ...ziel, ebene: 'harness' }
  return geltend(werte, oben, lies)
}

/** Schreibt einen Wert auf die Ebene des Ziels; nichts anderes ändert sich. */
export function setze(werte: Werte, ziel: Ziel, aendere: (e: Ebenenwerte) => Ebenenwerte): Werte {
  if (ziel.ebene === 'harness') return { ...werte, harness: aendere(werte.harness) }
  if (ziel.ebene === 'projekt') {
    const alt = werte.projekte[ziel.projekt]
    return alt === undefined ? werte : { ...werte, projekte: { ...werte.projekte, [ziel.projekt]: aendere(alt) } }
  }
  const alt = werte.sitzungen[ziel.sitzung]
  return alt === undefined ? werte : { ...werte, sitzungen: { ...werte.sitzungen, [ziel.sitzung]: aendere(alt) } }
}

/** Modell und Aufwand eines Agententyps, je Feld einzeln geerbt (Modell und Aufwand sind beide „von oben“ möglich). */
export function geltendAgent(werte: Werte, ziel: Ziel, typ: Agententyp): { modell: Geltend<string>; aufwand: Geltend<Aufwand> } {
  return {
    modell: geltend<string>(werte, ziel, e => e.agenten[typ].modell),
    aufwand: geltend<Aufwand>(werte, ziel, e => e.agenten[typ].aufwand),
  }
}

export const setzeAgent = (e: Ebenenwerte, typ: Agententyp, teil: Partial<AgentenWahl>): Ebenenwerte => ({ ...e, agenten: { ...e.agenten, [typ]: { ...e.agenten[typ], ...teil } } })

/** Ob Rootwork für ein Ziel verbunden ist, und mit welchem Konto. */
export type Verbindung = { verbunden: boolean; konto: string | null }

/**
 * Rootwork ist für ein Ziel verbunden, wenn das Zugangs-Profil, das dort gilt (mit Vererbung), den Zugang Rootwork mit einem Konto hat, das nicht fehlt. Abgeleitet, noch nicht mit dem Owner geklärt
 * (docs/klaerung.md): Der Register des Harness führt „rootwork (Lese- und Verbindungstoken)“ als Zugang, und jede Instanz von Rootwork heißt `<name>-rootwork`, so kann ein Projekt in einer
 * anderen Instanz liegen als ein anderes.
 */
export function rootworkVerbindung(werte: Werte, ziel: Ziel): Verbindung {
  const profil = geltend<string>(werte, ziel, e => e.profil).wert
  const zugang = werte.profile.find(p => p.id === profil)?.dienste[ROOTWORK_ZUGANG]
  return zugang !== undefined && zugang.konto !== null && zugang.zustand !== 'fehlt' ? { verbunden: true, konto: zugang.konto } : { verbunden: false, konto: null }
}

/** Wo ein Profil noch gilt (eingestellt ist): die Namen der Ebenen, für die es gewählt ist. Leer: es wird nirgends gebraucht. */
export function profilGiltFuer(werte: Werte, profil: string): string[] {
  const orte: string[] = []
  if (werte.harness.profil === profil) orte.push('den Harness')
  for (const p of PROJEKTE) if (werte.projekte[p.id]?.profil === profil) orte.push(`das Projekt ${p.name}`)
  for (const s of SITZUNGEN) if (werte.sitzungen[s.id]?.profil === profil) orte.push(`die Sitzung ${s.name}`)
  return orte
}
