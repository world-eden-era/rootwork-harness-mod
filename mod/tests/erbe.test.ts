// Tests der Vererbung (hooks/erbe.ts): reine Funktionen, ohne Engine. Leer heißt von der Ebene darüber; Sitzung, Projekt, Profil (dieselbe Kette wie core/lib/settings.mjs).
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { LEVEL_FIELDS, SUPER_BOARD as KERN } from '../core/lib/defaults.mjs'
import { SUPER_BOARD, SUPER_BOARD_BEREICH, eigene, geltend, geltendAgent, kette, leereEbene, profilAm, profilGiltFuer, rootworkVerbindung, vonOben } from '../hooks/erbe'
import { LOKAL, ROOTWORK } from './beispiel'

const profilZiel = { ebene: 'profil', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const projektZiel = { ebene: 'projekt', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const sitzungZiel = { ebene: 'sitzung', projekt: 'rootwork', sitzung: 'bankabgleich' } as const

test('Erbe: die Kette einer Sitzung ist Sitzung, Projekt, Profil; sie gehört zu ihrem Projekt, nicht zu dem im Ziel', () => {
  expect(kette(LOKAL, sitzungZiel).map(g => g.ebene)).toEqual(['sitzung', 'projekt', 'profil'])
  expect(kette(LOKAL, projektZiel).map(g => g.ebene)).toEqual(['projekt', 'profil'])
  expect(kette(LOKAL, profilZiel).map(g => g.ebene)).toEqual(['profil'])
  expect(kette(LOKAL, { ...sitzungZiel, projekt: 'rootwork-harness-mod' }).map(g => g.name)).toEqual(['Bankabgleich', 'rootwork', 'Firma'])
})

test('Erbe: ein leeres Feld kommt von der Ebene darüber, „von oben“ ist, was ohne die eigene Ebene gälte', () => {
  expect(geltend(LOKAL, sitzungZiel, e => e.arbeitsweg)).toEqual({ wert: 'software', ebene: 'projekt', name: 'rootwork' })
  expect(geltend(LOKAL, sitzungZiel, e => e.ready)).toEqual({ wert: 'herkunft', ebene: 'profil', name: 'Firma' })
  expect(vonOben(LOKAL, projektZiel, e => e.arbeitsweg).wert).toBe('erweitert')
  expect(vonOben(LOKAL, profilZiel, e => e.arbeitsweg).wert).toBeNull()
  // Eine Ebene ohne eigene Werte erbt alles, nicht die des Profils als eigene.
  expect(eigene(LOKAL, { ...projektZiel, projekt: 'gibt-es-nicht' }).arbeitsweg).toBeNull()
})

test('Erbe: ein Wert im Profil gilt für alle Projekte und Sitzungen dieses Profils, bis er dort anders gesetzt ist; ein anderes Profil bleibt davon unberührt', () => {
  // Nur im Profil „Firma“ ist „ready“ anders; am Projekt rootwork gilt „Firma“, am anderen Projekt „Privat“.
  const profile = LOKAL.werte.profile.map(p => (p.id === 'firma' ? { ...p, werte: { ...p.werte, ready: 'person' as const } } : p))
  const lokal = { ...LOKAL, werte: { ...LOKAL.werte, profile } }
  const anderes = { ...projektZiel, projekt: 'rootwork-harness-mod' }
  for (const ziel of [projektZiel, sitzungZiel, { ...profilZiel, profil: 'firma' }]) expect(geltend(lokal, ziel, e => e.ready).wert).toBe('person')
  for (const ziel of [anderes, profilZiel, { ...profilZiel, profil: 'agent' }]) expect(geltend(lokal, ziel, e => e.ready).wert).toBe('herkunft')
  // Weiter unten anders eingestellt: Dort gilt das, das Profil bleibt, wie es ist.
  const unten = { ...lokal, werte: { ...lokal.werte, projekte: { ...lokal.werte.projekte, rootwork: { ...lokal.werte.projekte.rootwork!, ready: 'herkunft' as const } } } }
  expect(geltend(unten, sitzungZiel, e => e.ready)).toEqual({ wert: 'herkunft', ebene: 'projekt', name: 'rootwork' })
  expect(eigene(unten, { ...profilZiel, profil: 'firma' }).ready).toBe('person')
})

test('Erbe: Modell und Aufwand eines Agententyps erben je Feld einzeln', () => {
  const bauer = geltendAgent(LOKAL, { ebene: 'projekt', projekt: 'rootwork-harness-mod', sitzung: '' }, 'bauer')
  expect(bauer.modell).toEqual({ wert: 'claude-sonnet', ebene: 'profil', name: 'Privat' })
  expect(bauer.aufwand).toEqual({ wert: 'high', ebene: 'projekt', name: 'rootwork-harness-mod' })
})

test('Erbe: das Profil am Ziel, wo es gilt, und ob Rootwork verbunden ist (Zugang mit Adresse, mit Vererbung)', () => {
  expect(profilAm(LOKAL, sitzungZiel)?.id).toBe('firma')
  expect(profilGiltFuer(LOKAL, 'privat')).toEqual(['alles ohne eigene Wahl (Ebene Profil)'])
  expect(profilGiltFuer(LOKAL, 'firma')).toEqual(['das Projekt rootwork'])
  expect(profilGiltFuer(LOKAL, 'agent')).toEqual([])
  // Die Wahl einer beendeten Sitzung bleibt gespeichert, hält aber nichts mehr fest.
  const [laufend] = LOKAL.sitzungen
  const gewaehlt = { ...LOKAL, werte: { ...LOKAL.werte, sitzungen: { beendet: { ...leereEbene(), profil: 'agent' }, [laufend!.id]: { ...leereEbene(), profil: 'agent' } } } }
  expect(profilGiltFuer(gewaehlt, 'agent')).toEqual([`die Sitzung ${laufend!.name}`])
  expect(rootworkVerbindung(LOKAL, profilZiel)).toEqual({ verbunden: false, adresse: null })
  expect(rootworkVerbindung(LOKAL, sitzungZiel)).toEqual({ verbunden: true, adresse: ROOTWORK })
  // Mit Adresse, aber ohne angebundenes Board: Rootwork kennt die Karten nicht, der Knopf führte ins Leere.
  const ohneBoard = { ...LOKAL, werte: { ...LOKAL.werte, projekte: { ...LOKAL.werte.projekte, rootwork: { ...LOKAL.werte.projekte.rootwork!, kartenInRootwork: null } } } }
  expect(rootworkVerbindung(ohneBoard, sitzungZiel)).toEqual({ verbunden: false, adresse: null })
})

test('Erbe: was das Fenster als mitgeliefert zeigt und annimmt, ist dasselbe wie im Kern', () => {
  expect(Object.entries(SUPER_BOARD)).toEqual(Object.entries(KERN).map(([feld, { standard }]) => [feld, standard]))
  for (const [feld, { von, bis }] of Object.entries(SUPER_BOARD_BEREICH)) expect([von, bis]).toEqual([LEVEL_FIELDS[feld]!.min, LEVEL_FIELDS[feld]!.max])
})
