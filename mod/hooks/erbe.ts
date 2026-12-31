// Die Vererbung der Einstellungen über Zugangs-Profil, Projekt und Sitzung (Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“). Reine
// Funktionen ohne `$`, dieselbe Rechnung wie im Kern (core/lib/settings.mjs, `effective` und `effectiveAgent`; tests/window-erbe.test.mjs schickt dieselben Fälle durch beide): ein Wert, der
// auf einer Ebene leer ist, kommt von der Ebene darüber. Eine Sitzung erbt von ihrem Projekt, dieses vom Profil, das am Ziel gilt; gilt keines, ist die oberste Ebene `werte.harness`.
// Geschrieben wird nie hier, sondern mit `harness einstellung setzen`.
import type { AgentenWahl, Agententyp, Aufwand, Ebene, Ebenenwerte, Lokal, Profil, Schwere, Wahl, Weg } from '../types'

/** Das Ziel einer Einstellung: die Ebene, dazu das Projekt, die Sitzung oder das Profil, falls die Ebene sie braucht; '': es gibt keines. */
export type Ziel = { ebene: Ebene; projekt: string; sitzung: string; profil?: string }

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
  kartenInRootwork: null,
  nachMain: null,
  liveStellen: null,
  datenbankNetz: null,
  geldZugaenge: null,
  modelRouter: null,
  antwortform: null,
  karteLesen: null,
  rueckmeldung: null,
  subagenten: null,
  autoModus: null,
  fragenSelbst: null,
  archivierenSelbst: null,
  uhrMinuten: null,
  stillMinuten: null,
  anstoesse: null,
  laufart: null,
  volumenGrenze: null,
  gegenpruefung: null,
  pruefSchwelle: null,
  agenten: Object.fromEntries(['orchestrator', 'planer', 'bauer', 'pruefer', 'tester'].map(t => [t, { modell: null, aufwand: null } as AgentenWahl])) as Ebenenwerte['agenten'],
})

/**
 * Das Ziel zur Wahl im Fenster: das gewählte Projekt, die gewählte Sitzung und das gewählte Profil, sonst die des Fensters. Gibt es sie nicht (mehr), bleibt es leer; nie steht dort das erstbeste andere,
 * dessen Werte hier nicht gelten.
 */
export function zielDerWahl(lokal: Lokal, wahl: Wahl): Ziel {
  const projekt = lokal.projekte.some(p => p.id === wahl.projekt) ? wahl.projekt : (lokal.projekt ?? '')
  const sitzung = lokal.sitzungen.some(s => s.id === wahl.sitzung) ? wahl.sitzung : (lokal.sitzung ?? '')
  const profil = lokal.profile.some(p => p.id === wahl.profil) ? wahl.profil : (profilAm(lokal, zielDerSitzung(lokal))?.id ?? '')
  return { ebene: wahl.ebene, projekt, sitzung, profil }
}

/** Das Ziel dieser Sitzung: was in ihr gilt, samt dem, was nur für sie gewählt ist. */
export const zielDerSitzung = (lokal: Lokal): Ziel => ({ ebene: 'sitzung', projekt: lokal.projekt ?? '', sitzung: lokal.sitzung ?? '' })

/**
 * Das Projekt, das in dieser Sitzung dran ist: das ihrer Karte, sonst das für sie gewählte, sonst das des Ordners, in dem sie gerade steht; null: keines. Der Ordner allein genügt nicht, er
 * wechselt, sobald die Sitzung in einem anderen Projekt nachsieht.
 */
export const eigenesProjekt = (lokal: Lokal): string | null => lokal.karte?.projekt ?? lokal.start.projekt ?? lokal.projekt

export const projektDerSitzung = (lokal: Lokal, id: string): string | null => lokal.sitzungen.find(s => s.id === id)?.projekt ?? lokal.werte.sitzungen[id]?.projekt ?? null

/** Das Projekt, um dessen Board es geht: auf den Ebenen Projekt und Sitzung das gewählte, auf der Ebene Profil das des Fensters; null: keines. */
export function boardProjekt(lokal: Lokal, ziel: Ziel): string | null {
  if (ziel.ebene === 'projekt') return ziel.projekt || null
  if (ziel.ebene === 'sitzung') return projektDerSitzung(lokal, ziel.sitzung)
  return lokal.projekt
}

/** Ob am Ziel der Software-Weg gilt; gilt er nur für eine Sitzung, dann nur dort. */
export const softwareWeg = (lokal: Lokal, ziel: Ziel): boolean => geltend(lokal, ziel, e => e.arbeitsweg).wert === 'software'

/** Die Kette von der Ebene des Ziels nach oben bis zum Profil. */
export function kette(lokal: Lokal, ziel: Ziel): Glied[] {
  const { werte } = lokal
  const glieder: Glied[] = []
  let projekt: string | null = null
  if (ziel.ebene === 'sitzung') {
    const eigene = werte.sitzungen[ziel.sitzung]
    if (eigene !== undefined) glieder.push({ ebene: 'sitzung', name: lokal.sitzungen.find(s => s.id === ziel.sitzung)?.name ?? ziel.sitzung, werte: eigene })
    projekt = projektDerSitzung(lokal, ziel.sitzung)
  } else if (ziel.ebene === 'projekt') {
    projekt = ziel.projekt
  }
  const p = projekt === null ? undefined : werte.projekte[projekt]
  if (p !== undefined && projekt !== null) glieder.push({ ebene: 'projekt', name: projekt, werte: p })
  // Die oberste Ebene: auf der Ebene Profil das gewählte Profil, darunter das, das hier gilt.
  const gewaehlt = ziel.ebene === 'profil' && ziel.profil ? ziel.profil : (glieder.find(g => g.werte.profil !== null)?.werte.profil ?? werte.harness.profil)
  const profil = werte.profile.find(x => x.id === gewaehlt)
  // Welches Profil ohne eigene Wahl gilt, steht an keinem Profil.
  glieder.push({ ebene: 'profil', name: profil?.name ?? '', werte: { ...(profil?.werte ?? werte.harness), profil: werte.harness.profil } })
  return glieder
}

/** Die Werte genau der Ebene des Ziels (nicht die geerbten). */
export function eigene(lokal: Lokal, ziel: Ziel): Ebenenwerte {
  if (ziel.ebene === 'profil') return kette(lokal, ziel)[0]!.werte
  if (ziel.ebene === 'projekt') return lokal.werte.projekte[ziel.projekt] ?? leereEbene()
  return lokal.werte.sitzungen[ziel.sitzung] ?? leereEbene()
}

/** Der geltende Wert eines Feldes mit der Ebene, von der er kommt; `wert` null, wenn keine Ebene der Kette einen hat. */
export const geltend = <T>(lokal: Lokal, ziel: Ziel, lies: (e: Ebenenwerte) => T | null | undefined): Geltend<T> => erster(kette(lokal, ziel), lies)

function erster<T>(glieder: readonly Glied[], lies: (e: Ebenenwerte) => T | null | undefined): Geltend<T> {
  for (const g of glieder) {
    const w = lies(g.werte)
    if (w !== null && w !== undefined) return { wert: w, ebene: g.ebene, name: g.name }
  }
  return { wert: null, ebene: null, name: null }
}

/** Der geltende Wert, ohne die Ebene des Ziels selbst: das, was „von oben“ käme, wenn das Feld hier leer wäre. */
export function vonOben<T>(lokal: Lokal, ziel: Ziel, lies: (e: Ebenenwerte) => T | null | undefined): Geltend<T> {
  return erster(
    kette(lokal, ziel).filter(g => g.ebene !== ziel.ebene),
    lies,
  )
}

/** Was ohne eigene Wahl dem Auto-Modus folgt (core/lib/settings.mjs, `FOLGT_AUTO`): je Feld der Wert mit ihm und der ohne ihn. */
export const FOLGT_AUTO = { ready: ['jeder', 'weg'], fragenSelbst: [true, false], archivierenSelbst: [true, false] } as const

/** Der geltende Wert eines Feldes, das dem Auto-Modus folgt; `folgt`: Nirgends ist etwas gewählt, die Herkunft ist dann die des Auto-Modus. */
export function mitAuto<T>(lokal: Lokal, ziel: Ziel, lies: (e: Ebenenwerte) => T | null | undefined, [an, aus]: readonly [T, T]): Geltend<T> & { wert: T; folgt: boolean } {
  const gewaehlt = geltend<T>(lokal, ziel, lies)
  if (gewaehlt.wert !== null) return { ...gewaehlt, wert: gewaehlt.wert, folgt: false }
  const auto = geltend<boolean>(lokal, ziel, e => e.autoModus)
  return auto.wert === true ? { ...auto, wert: an, folgt: true } : { wert: aus, ebene: null, name: null, folgt: true }
}

/** Der mitgelieferte Wert des Model Routers für einen Arbeitsweg: an auf den Wegen von super-board (core/lib/settings.mjs, `routerOn`). */
export const routerMitgeliefert = (weg: Weg | null): boolean => weg === 'erweitert' || weg === 'software'

/** Die Werte, die die Zahlen je Ebene annehmen (core/lib/defaults.mjs, `LEVEL_FIELDS`). */
export const ZAHL_BEREICH = { volumenGrenze: { von: 1, bis: 100 }, pruefSchwelle: { von: 0, bis: 100 }, uhrMinuten: { von: 1, bis: 60 }, stillMinuten: { von: 1, bis: 1440 }, anstoesse: { von: 1, bis: 20 } } as const

/** Modell und Aufwand eines Agententyps, je Feld einzeln geerbt. Eine Schwere gibt es nur beim Bauer: Sein Modell dafür geht vor, sonst gilt sein gewöhnliches. */
export function geltendAgent(lokal: Lokal, ziel: Ziel, typ: Agententyp, schwere: Schwere | null = null): { modell: Geltend<string>; aufwand: Geltend<Aufwand> } {
  const nachSchwere = typ === 'bauer' && schwere !== null ? geltend<string>(lokal, ziel, e => e.agenten.bauer[schwere]) : null
  return {
    modell: nachSchwere !== null && nachSchwere.wert !== null ? nachSchwere : geltend<string>(lokal, ziel, e => e.agenten[typ].modell),
    aufwand: geltend<Aufwand>(lokal, ziel, e => e.agenten[typ].aufwand),
  }
}

/** Das Zugangs-Profil, das am Ziel gilt. */
export const profilAm = (lokal: Lokal, ziel: Ziel): Profil | null => {
  // Auf der Ebene Profil geht es um das gewählte Profil, auch wenn ein anderes ohne eigene Wahl gilt.
  const id = ziel.ebene === 'profil' && ziel.profil ? ziel.profil : geltend<string>(lokal, ziel, e => e.profil).wert
  return lokal.profile.find(p => p.id === id) ?? null
}

/** Ob Rootwork für ein Ziel verbunden ist, und unter welcher Adresse. */
export type Verbindung = { verbunden: boolean; adresse: string | null }

/**
 * Karten öffnen in Rootwork, wenn beides gilt: Das Zugangs-Profil nennt seine Adresse, und das Board des Projekts ist dort angebunden (Einstellung „kartenInRootwork“). Die Adresse allein
 * genügt nicht: Rootwork zeigt nur Karten angebundener Boards und sagt zu jeder anderen „Diese Karte gibt es nicht mehr“ (gemessen am 25.12.2026).
 */
export function rootworkVerbindung(lokal: Lokal, ziel: Ziel): Verbindung {
  const angebunden = geltend<boolean>(lokal, ziel, e => e.kartenInRootwork).wert === true
  const adresse = angebunden ? (profilAm(lokal, ziel)?.dienste.rootwork?.konto ?? null) : null
  return { verbunden: adresse !== null, adresse }
}

/** Dieselbe Auskunft für ein Projekt; beim Projekt dieser Sitzung zählt auch das Profil, das nur für sie gewählt ist. */
export const verbindungFuer = (lokal: Lokal, projekt: string | null): Verbindung =>
  rootworkVerbindung(lokal, projekt === lokal.projekt ? zielDerSitzung(lokal) : { ebene: projekt === null ? 'profil' : 'projekt', projekt: projekt ?? '', sitzung: '' })

/** Wo ein Profil gewählt ist: die Namen der Ebenen. Leer: es wird nirgends gebraucht. Eine beendete Sitzung braucht keines mehr; hier stehen wie beim Befehl nur die laufenden. */
export function profilGiltFuer(lokal: Lokal, profil: string): string[] {
  const { werte } = lokal
  const orte: string[] = []
  if (werte.harness.profil === profil) orte.push('alles ohne eigene Wahl (Ebene Profil)')
  for (const [id, p] of Object.entries(werte.projekte)) if (p.profil === profil) orte.push(`das Projekt ${id}`)
  for (const s of lokal.sitzungen) if (werte.sitzungen[s.id]?.profil === profil) orte.push(`die Sitzung ${s.name}`)
  return orte
}
