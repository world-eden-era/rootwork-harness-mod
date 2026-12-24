// Tests des Reiters „Live“: die Karten in Arbeit kurz plus öffnen, viele Karten in Gruppen mit Suche, was der Sitzung zu ihrer Karte fehlt, und das Öffnen rechts in der App ohne Anmeldung
// (Owner 24.12.2026: „karte in roadmap öffnen passiert immer noch nicht im harness“; „Warum müssen wir uns dafür anmelden?“).
import { expect } from 'claude-code/testing'

import { FENSTER_ID } from '../hooks/kennung'
import { SUCHE_WARTET_MS } from '../hooks/stil'
import { W } from '../hooks/woerter'
import type { Karte, Spalte } from '../types'
import { alleKnoten, gibt, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { KARTEN, LOKAL, ROOTWORK } from './beispiel'
import { ZEIT, ansicht, befehle, browserRufe, kopie, mit, oeffne, rufe, starte, text } from './welt'
import { test } from './zeit'

const ANSICHT_12 = ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '12'])

test('Live: die Karten in Arbeit kurz plus öffnen, das eigene Projekt zuerst, je Projekt und Spalte eine Gruppe', async ($, on) => {
  const w = await starte($, on, { karten: [...KARTEN].reverse() })
  const ui = await oeffne($, w)
  const t = await text(ui)
  expect(t).toContain('#66 Import: Partner-Termine')
  expect(t).toContain('Bauer arbeitet · Erweiterter Weg')
  expect(t).toContain('Die Sitzung arbeitet selbst · Einfacher Weg')
  expect(t).toContain('1 von 3')
  expect(t).toContain('2 Kommentare')
  expect(t).not.toContain('Import schreiben')
  expect(t).not.toContain('Profile folgen')
  expect(t.indexOf('rootwork-harness-mod · Building')).toBeLessThan(t.indexOf('rootwork · Building'))
  // So wenige Karten brauchen keine Suche.
  expect(gibt(await ui.drawn(), 'live-suche')).toBe(false)
  await ui.unmount()
})

test('Live: „In Roadmap öffnen“ baut die Ansicht und öffnet sie rechts in der App bei genau dieser Karte; mit Rootwork öffnet die Karte dort', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  const b = await ui.drawn()
  expect(textVon(mitSchluessel(b, 'karte-rootwork-66-oeffnen'))).toBe('In Rootwork öffnen')
  expect(textVon(mitSchluessel(b, 'karte-rootwork-harness-mod-12-oeffnen'))).toBe('In Roadmap öffnen')
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(befehle(w.log)).toEqual([mit('roadmap zeigen --projekt rootwork-harness-mod --karte 12')])
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  // Das Fenster macht Platz: Danach ist die Roadmap zu sehen, auch wenn im Browser-Fenster schon eine andere Seite vorne war, nie zwei Fenster nebeneinander.
  expect(w.log.geschlossen).toEqual([FENSTER_ID])
  expect(w.vorne()).toEqual([ANSICHT_12.replace(/[?#].*$/, '')])
  // Ein zweiter Klick lädt neu.
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(befehle(w.log)).toEqual([mit('roadmap zeigen --projekt rootwork-harness-mod --karte 12')])
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  await ui.press({ key: 'karte-rootwork-66-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(`${ROOTWORK}#/projects?karte=karte-66`))
  expect(w.vorne()).toEqual([new URL(ROOTWORK).origin])
  expect(befehle(w.log)).toEqual([])
  await ui.unmount()
})

test('Live: lässt sich die Roadmap nicht bauen oder nicht öffnen, steht der Satz im Fenster; was sie nicht zeigen kann, sagt eine Meldung', async ($, on) => {
  let antwort: { ok: boolean; satz: string; daten?: unknown } = { ok: false, satz: 'Für die Roadmap fehlt ein Projekt mit Karten.' }
  const w = await starte($, on, { browserAus: true, antworten: args => (args[1] === 'zeigen' ? antwort : undefined) })
  const ui = await oeffne($, w)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(await text(ui)).toContain('Für die Roadmap fehlt ein Projekt mit Karten.')
  expect(rufe(w.log)).toEqual([])
  // Ohne Browser-Fenster (zum Beispiel im Terminal) steht die Adresse da.
  antwort = { ok: true, satz: 'Bereit.', daten: { adresse: ANSICHT_12, hinweis: 'GitHub ist nicht erreichbar.' } }
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(await text(ui)).toContain(W.oeffnen.nicht(ANSICHT_12))
  expect(w.log.geschlossen).toEqual([])
  await ui.unmount()
})

test('Live: nennt die App die Reiter ihres Browser-Fensters nicht, geht die Seite trotzdem auf', async ($, on) => {
  const w = await starte($, on, { browserAus: 'ohneReiter' })
  const ui = await oeffne($, w)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  expect(w.log.geschlossen).toEqual([FENSTER_ID])
  await ui.unmount()
})

test('Live: kann die Ansicht etwas nicht zeigen, sagt eine Meldung es, während sie offen ist', async ($, on) => {
  const satz = 'GitHub ist nicht erreichbar; die Roadmap zeigt den Stand von gestern.'
  const w = await starte($, on, { antworten: args => (args[1] === 'zeigen' ? { ok: true, satz: 'Bereit.', daten: { adresse: ANSICHT_12, hinweis: satz } } : undefined) })
  const ui = await oeffne($, w)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  expect(w.log.meldungen).toEqual([satz])
  await ui.unmount()
})

const SPALTEN: readonly Spalte[] = ['Building', 'QA', 'Review']
/** Vierzig Karten in zwei Projekten und drei Spalten. */
const VIELE: Karte[] = Array.from({ length: 40 }, (_, i) => ({ ...KARTEN[1]!, nummer: 100 + i, titel: i === 33 ? 'Sommerfest planen' : `Aufgabe ${i}`, projekt: i % 2 === 0 ? 'rootwork' : 'rootwork-harness-mod', spalte: SPALTEN[i % 3] }))

test('Live: bei vielen Karten stehen höchstens so viele wie eingestellt da, in Gruppen, mit der Zahl der übrigen und einer Suche über alle', async ($, on) => {
  const w = await starte($, on, { karten: VIELE })
  const ui = await oeffne($, w)
  const karten = async () => alleKnoten(await ui.drawn(), k => /^karte-.*-\d+$/.test(schluessel(k))).map(k => Number(/\d+$/.exec(schluessel(k))?.[0]))
  expect(await karten()).toHaveLength(12)
  expect(await text(ui)).toContain(W.live.gezeigt(12, 40))
  expect(textVon(mitSchluessel(await ui.drawn(), 'live-mehr-knopf'))).toBe(W.live.weitere(12))
  await ui.press({ key: 'live-mehr-knopf' })
  expect(await karten()).toHaveLength(24)
  // Jede Karte steht in genau einer Gruppe, das eigene Projekt zuerst, die Spalten von links nach rechts.
  await ui.press({ key: 'live-mehr-knopf' })
  await ui.press({ key: 'live-mehr-knopf' })
  expect((await karten()).sort((a, b) => a - b)).toEqual(VIELE.map(k => k.nummer))
  expect(gibt(await ui.drawn(), 'live-mehr-knopf')).toBe(false)
  const namen = textZeilen(await ui.drawn()).filter(z => / · (Building|QA|Review)$/.test(z))
  expect(namen).toEqual(['rootwork-harness-mod', 'rootwork'].flatMap(p => SPALTEN.map(s => `${p} · ${s}`)))
  // Gesucht wird, sobald das Tippen ruht, über alle Karten.
  await ui.input({ key: 'live-suche', text: 'sommer', kind: 'change' })
  await ui.input({ key: 'live-suche', text: 'sommerfest', kind: 'change' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await karten()).toEqual([133])
  await ui.input({ key: 'live-suche', text: '#139' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await karten()).toEqual([139])
  await ui.input({ key: 'live-suche', text: 'gibtsnicht' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await text(ui)).toContain(W.live.nichtsGefunden('gibtsnicht'))
  await ui.unmount()
})

test('Live: arbeitet die Sitzung ohne Karte, steht das da; fehlt an ihrer Karte etwas, auch der Knopf, der sie öffnet', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.kartenHinweis = 'An der Karte #12 fehlt der Plan mit Kästchen.'
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'live-eigene'))).toContain('An der Karte #12 fehlt der Plan mit Kästchen.')
  await ui.press({ key: 'live-eigene-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  w.stand.lokal.karte = null
  w.stand.lokal.kartenHinweis = 'Diese Sitzung arbeitet ohne Karte. Leg eine an oder nenn ihre Nummer.'
  await ui.press({ key: 'hinweis-so-lassen' })
  expect(await text(ui)).toContain('Diese Sitzung arbeitet ohne Karte. Leg eine an oder nenn ihre Nummer.')
  expect(gibt(await ui.drawn(), 'live-eigene-oeffnen')).toBe(false)
  await ui.unmount()
})

test('Live: schweigt die Sitzung einer Karte länger als eingestellt, steht „keine Meldung seit“; lassen sich die Karten nicht lesen, steht der Satz', async ($, on) => {
  const alt = KARTEN.map(k => (k.nummer === 66 ? { ...k, zuletzt: ZEIT - 45 * 60_000 } : k))
  let kaputt = false
  const w = await starte($, on, { karten: alt, antworten: args => (kaputt && args[1] === 'karten' ? { ok: false, satz: 'GitHub antwortet nicht.' } : undefined) })
  const ui = await oeffne($, w)
  expect(await text(ui)).toContain('keine Meldung seit 45 Minuten')
  kaputt = true
  await w.uhr.advance(60_000)
  await w.warte()
  const t = await text(ui)
  expect(t).toContain('GitHub antwortet nicht.')
  // Die alten Karten bleiben stehen.
  expect(t).toContain('#66 Import: Partner-Termine')
  await ui.unmount()
})

test('Live: das Blinken wechselt zwischen Blau und Grau, solange ein Schritt läuft', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  const grau = async () => JSON.stringify(await ui.drawn()).match(/"color":"inactive"/g)?.length ?? 0
  const vorher = await grau()
  expect(JSON.stringify(await ui.drawn())).toContain('"color":"suggestion"')
  await w.uhr.advance(1000)
  await w.uhr.settle()
  expect(await grau()).toBeGreaterThan(vorher)
  await ui.unmount()
})
