// Tests der Vererbung (hooks/erbe.ts): reine Funktionen, ohne Engine. Leer heißt von der Ebene darüber; Sitzung, Projekt, Harness (dieselbe Kette wie core/lib/settings.mjs).
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { eigene, geltend, geltendAgent, kette, leereEbene, profilAm, profilGiltFuer, rootworkVerbindung, vonOben } from '../hooks/erbe'
import { LOKAL, ROOTWORK } from './beispiel'

const harnessZiel = { ebene: 'harness', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const projektZiel = { ebene: 'projekt', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const sitzungZiel = { ebene: 'sitzung', projekt: 'rootwork', sitzung: 'bankabgleich' } as const

test('Erbe: die Kette einer Sitzung ist Sitzung, Projekt, Harness; sie gehört zu ihrem Projekt, nicht zu dem im Ziel', () => {
  expect(kette(LOKAL, sitzungZiel).map(g => g.ebene)).toEqual(['sitzung', 'projekt', 'harness'])
  expect(kette(LOKAL, projektZiel).map(g => g.ebene)).toEqual(['projekt', 'harness'])
  expect(kette(LOKAL, harnessZiel).map(g => g.ebene)).toEqual(['harness'])
  expect(kette(LOKAL, { ...sitzungZiel, projekt: 'rootwork-harness-mod' }).map(g => g.name)).toEqual(['Bankabgleich', 'rootwork', 'Harness'])
})

test('Erbe: ein leeres Feld kommt von der Ebene darüber, „von oben“ ist, was ohne die eigene Ebene gälte', () => {
  expect(geltend(LOKAL, sitzungZiel, e => e.arbeitsweg)).toEqual({ wert: 'software', ebene: 'projekt', name: 'rootwork' })
  expect(geltend(LOKAL, sitzungZiel, e => e.ready)).toEqual({ wert: 'herkunft', ebene: 'harness', name: 'Harness' })
  expect(vonOben(LOKAL, projektZiel, e => e.arbeitsweg).wert).toBe('erweitert')
  expect(vonOben(LOKAL, harnessZiel, e => e.arbeitsweg).wert).toBeNull()
  // Eine Ebene ohne eigene Werte erbt alles, nicht die des Harness als eigene.
  expect(eigene(LOKAL, { ...projektZiel, projekt: 'gibt-es-nicht' }).arbeitsweg).toBeNull()
})

test('Erbe: Modell und Aufwand eines Agententyps erben je Feld einzeln', () => {
  const bauer = geltendAgent(LOKAL, { ebene: 'projekt', projekt: 'rootwork-harness-mod', sitzung: '' }, 'bauer')
  expect(bauer.modell).toEqual({ wert: 'claude-sonnet', ebene: 'harness', name: 'Harness' })
  expect(bauer.aufwand).toEqual({ wert: 'high', ebene: 'projekt', name: 'rootwork-harness-mod' })
})

test('Erbe: das Profil am Ziel, wo es gilt, und ob Rootwork verbunden ist (Zugang mit Adresse, mit Vererbung)', () => {
  expect(profilAm(LOKAL, sitzungZiel)?.id).toBe('firma')
  expect(profilGiltFuer(LOKAL, 'privat')).toEqual(['den Harness'])
  expect(profilGiltFuer(LOKAL, 'firma')).toEqual(['das Projekt rootwork'])
  expect(profilGiltFuer(LOKAL, 'agent')).toEqual([])
  // Die Wahl einer beendeten Sitzung bleibt gespeichert, hält aber nichts mehr fest.
  const [laufend] = LOKAL.sitzungen
  const gewaehlt = { ...LOKAL, werte: { ...LOKAL.werte, sitzungen: { beendet: { ...leereEbene(), profil: 'agent' }, [laufend!.id]: { ...leereEbene(), profil: 'agent' } } } }
  expect(profilGiltFuer(gewaehlt, 'agent')).toEqual([`die Sitzung ${laufend!.name}`])
  expect(rootworkVerbindung(LOKAL, harnessZiel)).toEqual({ verbunden: false, adresse: null })
  expect(rootworkVerbindung(LOKAL, sitzungZiel)).toEqual({ verbunden: true, adresse: ROOTWORK })
  // Mit Adresse, aber ohne angebundenes Board: Rootwork kennt die Karten nicht, der Knopf führte ins Leere.
  const ohneBoard = { ...LOKAL, werte: { ...LOKAL.werte, projekte: { ...LOKAL.werte.projekte, rootwork: { ...LOKAL.werte.projekte.rootwork!, kartenInRootwork: null } } } }
  expect(rootworkVerbindung(ohneBoard, sitzungZiel)).toEqual({ verbunden: false, adresse: null })
})
