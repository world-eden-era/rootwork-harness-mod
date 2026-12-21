// Die Vererbung der Einstellungen über Harness, Projekt und Sitzung (Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Reine
// Funktionen ohne `$`, dieselbe Kette wie im Kern (core/lib/settings.mjs, `effective`): ein Wert, der auf einer Ebene leer (null) ist, kommt von der Ebene darüber. Eine Sitzung gehört zu
// einem Projekt. Geschrieben wird nie hier, sondern mit `harness einstellung setzen`.
import type { AgentenWahl, Agententyp, Aufwand, Ebene, Ebenenwerte, Lokal, Profil, Wahl } from '../types'

/** Das Ziel einer Einstellung: die Ebene, dazu das Projekt und die Sitzung, falls die Ebene sie braucht. */
export type Ziel = { ebene: Ebene; projekt: string; sitzung: string }

type Glied = { ebene: Ebene; name: string; werte: Ebenenwerte }

/** Ein geltender Wert mit der Ebene und dem Namen der Ebene, von der er kommt; alles null: keine Ebene der Kette hat einen. */
export type Geltend<T> = { wert: T | null; ebene: Ebene | null; name: string | null }

/** Eine Ebene ohne eigene Werte: alles kommt von oben. */
export const leereEbene = (): Ebenenwerte => ({
  arbeitsweg: null,
  profil: null,
  ready: null,
  readyAus: null,
  zweigeHochladen: null,
  agenten: Object.fromEntries(['orchestrator', 'planer', 'bauer', 'pruefer', 'tester'].map(t => [t, { modell: null, aufwand: null } as AgentenWahl])) as Ebenenwerte['agenten'],
})

export const projektDerSitzung = (lokal: Lokal, id: string): string | null => lokal.sitzungen.find(s => s.id === id)?.projekt ?? lokal.werte.sitzungen[id]?.projekt ?? null

/** Das Projekt, um dessen Board es geht: auf den Ebenen Projekt und Sitzung das gewählte, auf dem Harness das des Fensters; null: keines. */
export function boardProjekt(lokal: Lokal, wahl: Wahl): string | null {
  if (wahl.ebene === 'projekt') return wahl.projekt || (lokal.projekt ?? lokal.projekte[0]?.id ?? null)
  if (wahl.ebene === 'sitzung') return projektDerSitzung(lokal, wahl.sitzung || (lokal.sitzung ?? ''))
  return lokal.projekt
}

/** Ob für das Projekt der Software-Weg gilt. */
export const softwareWeg = (lokal: Lokal, projekt: string): boolean => geltend(lokal, { ebene: 'projekt', projekt, sitzung: '' }, e => e.arbeitsweg).wert === 'software'

/** Die Kette von der Ebene des Ziels nach oben bis zum Harness. */
export function kette(lokal: Lokal, ziel: Ziel): Glied[] {
  const { werte } = lokal
  const glieder: Glied[] = []
  let projekt: string | null = null
  if (ziel.ebene === 'sitzung') {
    const eigene = werte.sitzungen[ziel.sitzung]
    if (eigene !== undefined) glieder.push({ ebene: 'sitzung', name: lokal.sitzungen.find(s => s.id === ziel.sitzung)?.name ?? ziel.sitzung, werte: eigene })
    projekt = projektDerSitzung(lokal, ziel.sitzung) ?? ziel.projekt
  } else if (ziel.ebene === 'projekt') {
    projekt = ziel.projekt
  }
  const p = projekt === null ? undefined : werte.projekte[projekt]
  if (p !== undefined && projekt !== null) glieder.push({ ebene: 'projekt', name: projekt, werte: p })
  glieder.push({ ebene: 'harness', name: 'Harness', werte: werte.harness })
  return glieder
}

/** Die Werte genau der Ebene des Ziels (nicht die geerbten). */
export function eigene(lokal: Lokal, ziel: Ziel): Ebenenwerte {
  if (ziel.ebene === 'harness') return lokal.werte.harness
  if (ziel.ebene === 'projekt') return lokal.werte.projekte[ziel.projekt] ?? leereEbene()
  return lokal.werte.sitzungen[ziel.sitzung] ?? leereEbene()
}

/** Der geltende Wert eines Feldes mit der Ebene, von der er kommt; `wert` null, wenn keine Ebene der Kette einen hat. */
export function geltend<T>(lokal: Lokal, ziel: Ziel, lies: (e: Ebenenwerte) => T | null): Geltend<T> {
  for (const g of kette(lokal, ziel)) {
    const w = lies(g.werte)
    if (w !== null) return { wert: w, ebene: g.ebene, name: g.name }
  }
  return { wert: null, ebene: null, name: null }
}

/** Der geltende Wert, ohne die Ebene des Ziels selbst: das, was „von oben“ käme, wenn das Feld hier leer wäre. */
export function vonOben<T>(lokal: Lokal, ziel: Ziel, lies: (e: Ebenenwerte) => T | null): Geltend<T> {
  if (ziel.ebene === 'harness') return { wert: null, ebene: null, name: null }
  const oben: Ziel = ziel.ebene === 'sitzung' ? { ebene: 'projekt', projekt: projektDerSitzung(lokal, ziel.sitzung) ?? ziel.projekt, sitzung: ziel.sitzung } : { ...ziel, ebene: 'harness' }
  return geltend(lokal, oben, lies)
}

/** Modell und Aufwand eines Agententyps, je Feld einzeln geerbt. */
export function geltendAgent(lokal: Lokal, ziel: Ziel, typ: Agententyp): { modell: Geltend<string>; aufwand: Geltend<Aufwand> } {
  return {
    modell: geltend<string>(lokal, ziel, e => e.agenten[typ].modell),
    aufwand: geltend<Aufwand>(lokal, ziel, e => e.agenten[typ].aufwand),
  }
}

/** Das Zugangs-Profil, das am Ziel gilt. */
export const profilAm = (lokal: Lokal, ziel: Ziel): Profil | null => {
  const id = geltend<string>(lokal, ziel, e => e.profil).wert
  return lokal.profile.find(p => p.id === id) ?? null
}

/** Ob Rootwork für ein Ziel verbunden ist, und unter welcher Adresse. */
export type Verbindung = { verbunden: boolean; adresse: string | null }

/** Rootwork ist verbunden, wenn das geltende Zugangs-Profil (mit Vererbung) den Zugang „Rootwork“ mit einer Adresse nennt. */
export function rootworkVerbindung(lokal: Lokal, ziel: Ziel): Verbindung {
  const adresse = profilAm(lokal, ziel)?.dienste.rootwork?.konto ?? null
  return { verbunden: adresse !== null, adresse }
}

/** Wo ein Profil gewählt ist: die Namen der Ebenen. Leer: es wird nirgends gebraucht. */
export function profilGiltFuer(lokal: Lokal, profil: string): string[] {
  const { werte } = lokal
  const orte: string[] = []
  if (werte.harness.profil === profil) orte.push('den Harness')
  for (const [id, p] of Object.entries(werte.projekte)) if (p.profil === profil) orte.push(`das Projekt ${id}`)
  for (const [id, s] of Object.entries(werte.sitzungen)) if (s.profil === profil) orte.push(`die Sitzung ${lokal.sitzungen.find(x => x.id === id)?.name ?? id}`)
  return orte
}
