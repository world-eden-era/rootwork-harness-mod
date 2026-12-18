// Tests der Vererbung (hooks/erbe.ts): reine Funktionen, ohne Engine. Entscheidung 16, 19 und 29: leer heißt von der Ebene darüber; Sitzung, Projekt, Harness.
import { expect } from 'claude-code/testing'
import { test } from './zeit'

import { START_WERTE } from '../hooks/beispieldaten'
import { eigene, geltend, geltendAgent, kette, profilGiltFuer, rootworkVerbindung, setze, setzeAgent, vonOben } from '../hooks/erbe'

const harnessZiel = { ebene: 'harness', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const projektZiel = { ebene: 'projekt', projekt: 'rootwork', sitzung: 'bankabgleich' } as const
const sitzungZiel = { ebene: 'sitzung', projekt: 'rootwork', sitzung: 'bankabgleich' } as const

test('Erbe: die Kette einer Sitzung ist Sitzung, Projekt, Harness; die eines Projekts Projekt, Harness; die des Harness nur er selbst', () => {
  expect(kette(START_WERTE, sitzungZiel).map(g => g.ebene)).toEqual(['sitzung', 'projekt', 'harness'])
  expect(kette(START_WERTE, projektZiel).map(g => g.ebene)).toEqual(['projekt', 'harness'])
  expect(kette(START_WERTE, harnessZiel).map(g => g.ebene)).toEqual(['harness'])
  // Die Sitzung gehört zu ihrem Projekt, nicht zu dem, das im Ziel steht.
  expect(kette(START_WERTE, { ...sitzungZiel, projekt: 'wl-bikerental' }).map(g => g.name)).toEqual(['Bankabgleich', 'rootwork', 'Harness'])
})

test('Erbe: ein leeres Feld kommt von der Ebene darüber, ein gesetztes gilt hier', () => {
  // Arbeitsweg: Harness allgemein, Projekt rootwork Software-Weg, Sitzung Bankabgleich leer.
  expect(geltend(START_WERTE, sitzungZiel, e => e.arbeitsweg)).toEqual({ wert: 'software', ebene: 'projekt', name: 'rootwork' })
  expect(geltend(START_WERTE, projektZiel, e => e.arbeitsweg)).toEqual({ wert: 'software', ebene: 'projekt', name: 'rootwork' })
  expect(geltend(START_WERTE, harnessZiel, e => e.arbeitsweg)).toEqual({ wert: 'allgemein', ebene: 'harness', name: 'Harness' })
  // Profil: die Sitzung Bankabgleich hat „firma“ selbst gesetzt.
  expect(geltend(START_WERTE, sitzungZiel, e => e.profil)).toEqual({ wert: 'firma', ebene: 'sitzung', name: 'Bankabgleich' })
  // „Von oben“ ist das, was gälte, wenn das Feld hier leer wäre.
  expect(vonOben(START_WERTE, sitzungZiel, e => e.arbeitsweg).wert).toBe('software')
  expect(vonOben(START_WERTE, projektZiel, e => e.arbeitsweg).wert).toBe('allgemein')
  expect(vonOben(START_WERTE, harnessZiel, e => e.arbeitsweg).wert).toBeNull()
})

test('Erbe: Modell und Aufwand eines Agententyps erben je Feld einzeln', () => {
  const z = { ebene: 'projekt', projekt: 'rootwork-harness-mod', sitzung: 'frontend-sitzung' } as const
  const bauer = geltendAgent(START_WERTE, z, 'bauer')
  expect(bauer.modell).toEqual({ wert: 'claude-sonnet', ebene: 'harness', name: 'Harness' })
  expect(bauer.aufwand).toEqual({ wert: 'high', ebene: 'projekt', name: 'rootwork-harness-mod' })
})

test('Erbe: Setzen ändert genau die Ebene des Ziels, nichts anderes', () => {
  const neu = setze(START_WERTE, sitzungZiel, e => ({ ...e, arbeitsweg: 'direkt' }))
  expect(eigene(neu, sitzungZiel).arbeitsweg).toBe('direkt')
  expect(neu.harness).toBe(START_WERTE.harness)
  expect(neu.projekte).toBe(START_WERTE.projekte)
  expect(neu.sitzungen['fundraising-board']).toBe(START_WERTE.sitzungen['fundraising-board'])
  const agent = setze(START_WERTE, harnessZiel, e => setzeAgent(e, 'tester', { aufwand: 'low' }))
  expect(agent.harness.agenten.tester).toEqual({ modell: 'claude-haiku', aufwand: 'low' })
  // Ein unbekanntes Projekt wird nie angelegt.
  expect(setze(START_WERTE, { ebene: 'projekt', projekt: 'gibt-es-nicht', sitzung: 'x' }, e => ({ ...e, arbeitsweg: 'direkt' }))).toBe(START_WERTE)
})

test('Erbe: wo ein Profil gilt, nennt es jede Ebene, für die es gewählt ist', () => {
  expect(profilGiltFuer(START_WERTE, 'privat')).toEqual(['den Harness'])
  expect(profilGiltFuer(START_WERTE, 'firma')).toEqual(['das Projekt rootwork', 'die Sitzung Bankabgleich', 'die Sitzung WL-Orchestrator'])
  expect(profilGiltFuer(START_WERTE, 'agent')).toEqual([])
})

test('Erbe: Rootwork ist verbunden, wenn das geltende Profil den Zugang Rootwork mit einem Konto hat; die Vererbung gilt auch dafür', () => {
  // Harness-Profil „Privat“ hat den Zugang nicht: nicht verbunden.
  expect(rootworkVerbindung(START_WERTE, harnessZiel)).toEqual({ verbunden: false, konto: null })
  // Das Projekt rootwork nimmt das Profil „Firma“ mit dem Konto wee-rootwork.
  expect(rootworkVerbindung(START_WERTE, projektZiel)).toEqual({ verbunden: true, konto: 'wee-rootwork' })
  // Eine Sitzung dieses Projekts erbt vom Projekt: verbunden; die Sitzung Bankabgleich hat selbst „Firma“.
  expect(rootworkVerbindung(START_WERTE, sitzungZiel)).toEqual({ verbunden: true, konto: 'wee-rootwork' })
  // Ein Projekt ohne eigenes Profil erbt vom Harness: nicht verbunden.
  expect(rootworkVerbindung(START_WERTE, { ebene: 'projekt', projekt: 'wl-bikerental', sitzung: '' })).toEqual({ verbunden: false, konto: null })
  // Fehlt dem Zugang das Konto, ist Rootwork nicht verbunden.
  const ohneKonto = {
    ...START_WERTE,
    profile: START_WERTE.profile.map(p => (p.id === 'firma' ? { ...p, dienste: { ...p.dienste, rootwork: { konto: null, zustand: 'fehlt' as const } } } : p)),
  }
  expect(rootworkVerbindung(ohneKonto, projektZiel)).toEqual({ verbunden: false, konto: null })
})
