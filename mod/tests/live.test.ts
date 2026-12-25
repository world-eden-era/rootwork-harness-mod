// Tests des Reiters „Live“: die Karten in Arbeit kurz plus öffnen, viele Karten in Gruppen mit Suche, was der Sitzung zu ihrer Karte fehlt, und das Öffnen rechts in der App ohne Anmeldung
// (Owner 24.12.2026: „karte in roadmap öffnen passiert immer noch nicht im harness“; „Warum müssen wir uns dafür anmelden?“).
import { expect } from 'claude-code/testing'

import { FENSTER_ID } from '../hooks/kennung'
import { SUCHE_WARTET_MS } from '../hooks/stil'
import { W } from '../hooks/woerter'
import type { Karte, KartenStand, Lokal, Spalte } from '../types'
import { alleKnoten, gibt, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { KARTEN, LOKAL, ROOTWORK } from './beispiel'
import { type Antwort, FENSTER, ZEIT, ansicht, befehle, browserRufe, kopie, mit, oeffne, rufe, starte, text } from './welt'
import { test } from './zeit'

const ANSICHT_12 = ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '12'])

/** Der Knopf am Kopf eines Projekts. */
const klappe = (projekt: string): string => `live-projekt-${projekt}-klappe`
/** Die Projekte in der Reihenfolge, in der sie dastehen, je mit dem Wort an ihrem Kopf. */
const koepfe = async (ui: { drawn: () => Promise<unknown> }): Promise<string[]> =>
  alleKnoten(await ui.drawn(), k => k.type === 'Button' && /^live-projekt-.*-klappe$/.test(schluessel(k))).map(textVon)

test('Live: die Karten in Arbeit kurz plus öffnen, je Projekt ein Block, darin je Spalte eine Gruppe', async ($, on) => {
  const w = await starte($, on, { karten: [...KARTEN].reverse() })
  const ui = await oeffne($, w)
  await ui.press({ key: klappe('rootwork') })
  const t = await text(ui)
  expect(t).toContain('#66 Import: Partner-Termine')
  expect(t).toContain('Bauer arbeitet · Erweiterter Weg')
  expect(t).toContain('Die Sitzung arbeitet selbst · Einfacher Weg')
  expect(t).toContain('1 von 3')
  expect(t).toContain('2 Kommentare')
  expect(t).not.toContain('Import schreiben')
  expect(t).not.toContain('Profile folgen')
  expect(await koepfe(ui)).toEqual(['rootwork-harness-mod · 1 Karte', 'rootwork · 1 Karte'])
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'live-projekt-rootwork'))).toContain('Building')
  // So wenige Karten brauchen keine Suche.
  expect(gibt(await ui.drawn(), 'live-suche')).toBe(false)
  await ui.unmount()
})

test('Live: jedes Projekt lässt sich auf- und zuklappen; das der Sitzung beginnt offen, die anderen zu, und die Wahl übersteht das Nachladen', async ($, on) => {
  const w = await starte($, on)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await oeffne($, w, surface)
    const offen = async () => alleKnoten(await ui.drawn(), k => /^karte-.*-\d+$/.test(schluessel(k))).map(schluessel)
    const zeichen = async (p: string) => {
      const baum = await ui.drawn()
      return surface === 'desktop' ? alleKnoten(mitSchluessel(baum, `${klappe(p)}-zeile`), k => k.type === 'Svg')[0]?.props?.alt : textVon(mitSchluessel(baum, klappe(p)))
    }
    expect(await offen(), surface).toEqual(['karte-rootwork-harness-mod-12'])
    expect(await zeichen('rootwork'), surface).toBe(surface === 'desktop' ? 'zugeklappt' : '▸ rootwork · 1 Karte')
    await ui.press({ key: klappe('rootwork') })
    expect(await offen(), surface).toEqual(['karte-rootwork-harness-mod-12', 'karte-rootwork-66'])
    expect(await zeichen('rootwork'), surface).toBe(surface === 'desktop' ? 'aufgeklappt' : '▾ rootwork · 1 Karte')
    // Auch das eigene klappt zu; sein Kopf bleibt oben stehen. Zwei Klicks, bevor neu gezeichnet ist, zählen beide.
    await Promise.all([ui.press({ key: klappe('rootwork-harness-mod') }), ui.press({ key: klappe('rootwork') })])
    expect(await offen(), surface).toEqual([])
    await ui.press({ key: klappe('rootwork') })
    await w.uhr.advance(60_000)
    await w.warte()
    expect(await offen(), surface).toEqual(['karte-rootwork-66'])
    expect((await koepfe(ui))[0], surface).toContain('rootwork-harness-mod · 1 Karte')
    // Zurück auf den Anfang für die nächste Fläche.
    await ui.press({ key: klappe('rootwork-harness-mod') })
    await ui.press({ key: klappe('rootwork') })
    await ui.unmount()
  }
})

test('Live: das Projekt der Sitzung steht immer oben, auch ohne Karte in Arbeit, auch wenn die Sitzung gerade in einem anderen Ordner steht, und ist als solches zu erkennen', async ($, on) => {
  const lokal = kopie(LOKAL)
  // Gewählt ist „zz-letztes“; der Ordner, in dem die Sitzung gerade steht, gehört einem anderen Projekt.
  lokal.start = { ...lokal.start, projekt: 'zz-letztes' }
  lokal.projekt = 'rootwork'
  lokal.karte = null
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  expect(await koepfe(ui)).toEqual(['zz-letztes · keine Karte', 'rootwork · 1 Karte', 'rootwork-harness-mod · 1 Karte'])
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'live-projekt-zz-letztes'))).toEqual(['zz-letztes · keine Karte', W.live.diesesProjekt, W.live.hierKeine])
  expect((await text(ui)).split(W.live.diesesProjekt)).toHaveLength(2)
  // Arbeitet sie an einer Karte, zählt deren Projekt, sonst das gewählte, sonst der Ordner.
  const oben = async (aendere: (l: Lokal) => void) => {
    aendere(w.stand.lokal)
    await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
    await w.warte()
    return (await koepfe(ui))[0]
  }
  expect(await oben(l => { l.karte = kopie(LOKAL.karte) })).toBe('rootwork-harness-mod · 1 Karte')
  expect(await oben(l => { l.karte = null })).toBe('zz-letztes · keine Karte')
  expect(await oben(l => { l.start = { ...l.start, projekt: null } })).toBe('rootwork · 1 Karte')
  // Gehört die Sitzung zu keinem Projekt, ist keines angeheftet.
  await oben(l => { l.projekt = null })
  expect(await text(ui)).not.toContain(W.live.diesesProjekt)
  // Auch ein einziges Projekt beginnt dann zugeklappt: Sonst klappte es zu, sobald ein zweites dazukommt.
  w.stand.karten = KARTEN.filter(k => k.projekt === 'rootwork')
  await w.uhr.advance(60_000)
  await w.warte()
  expect(await koepfe(ui)).toEqual(['rootwork · 1 Karte'])
  expect(gibt(await ui.drawn(), 'karte-rootwork-66')).toBe(false)
  await ui.unmount()
})

test('Live: „In Roadmap öffnen“ baut die Ansicht und öffnet sie rechts in der App bei genau dieser Karte; mit Rootwork öffnet die Karte dort', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  await ui.press({ key: klappe('rootwork') })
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

test('Live: zwei schnelle Klicks auf „weitere zeigen“ zählen beide; ist der Kopf eines Projekts gekürzt, sagt sein Zeichen ihn einem Vorleseprogramm ganz', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.werte.live.hoechstens = 5
  const w = await starte($, on, { lokal, karten: VIELE })
  const ui = await oeffne($, w)
  const mehr = { key: 'live-projekt-rootwork-harness-mod-mehr-knopf' }
  await Promise.all([ui.press(mehr), ui.press(mehr)])
  expect(await text(ui)).toContain(W.live.gezeigt(15, 20))
  await ui.redraw({ ...FENSTER, bodyColumns: 28 })
  const kopf = mitSchluessel(await ui.drawn(), `${klappe('rootwork-harness-mod')}-zeile`)
  expect(textVon(kopf)).toContain('…')
  expect(alleKnoten(kopf, k => k.type === 'Svg')[0]?.props?.alt).toBe('rootwork-harness-mod · 20 Karten, aufgeklappt')
  await ui.unmount()
})

test('Live: bei vielen Karten zeigt jedes Projekt höchstens so viele wie eingestellt, mit der Zahl der übrigen, dazu eine Suche über alle', async ($, on) => {
  const w = await starte($, on, { karten: VIELE })
  const ui = await oeffne($, w)
  const karten = async () => alleKnoten(await ui.drawn(), k => /^karte-.*-\d+$/.test(schluessel(k))).map(k => Number(/\d+$/.exec(schluessel(k))?.[0]))
  const mehr = (p: string) => `live-projekt-${p}-mehr-knopf`
  expect(await koepfe(ui)).toEqual(['rootwork-harness-mod · 20 Karten', 'rootwork · 20 Karten'])
  expect(await karten()).toHaveLength(12)
  expect(await text(ui)).toContain(W.live.gezeigt(12, 20))
  expect(textVon(mitSchluessel(await ui.drawn(), mehr('rootwork-harness-mod')))).toBe(W.live.weitere(8))
  // Klappt der Mensch ein weiteres auf, stehen dessen Karten sofort da, egal wie viele das erste schon zeigt.
  await ui.press({ key: klappe('rootwork') })
  expect(await karten()).toHaveLength(24)
  await ui.press({ key: mehr('rootwork-harness-mod') })
  expect(await karten()).toHaveLength(32)
  await ui.press({ key: mehr('rootwork') })
  // Jede Karte steht genau einmal da, das eigene Projekt zuerst, die Spalten von links nach rechts.
  expect((await karten()).sort((a, b) => a - b)).toEqual(VIELE.map(k => k.nummer))
  expect(gibt(await ui.drawn(), mehr('rootwork'))).toBe(false)
  for (const p of ['rootwork-harness-mod', 'rootwork']) {
    expect(textZeilen(mitSchluessel(await ui.drawn(), `live-projekt-${p}`)).filter(z => (SPALTEN as readonly string[]).includes(z)), p).toEqual([...SPALTEN])
  }
  // Was zugeklappt ist, findet die Suche trotzdem.
  await ui.press({ key: klappe('rootwork-harness-mod') })
  // Gesucht wird, sobald das Tippen ruht, über alle Karten.
  await ui.input({ key: 'live-suche', text: 'sommer', kind: 'change' })
  await ui.input({ key: 'live-suche', text: 'sommerfest', kind: 'change' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await karten()).toEqual([133])
  // Auch einen Treffer klappt man zu; die nächste Suche zeigt ihre Treffer wieder.
  await ui.press({ key: klappe('rootwork-harness-mod') })
  expect(await karten()).toEqual([])
  await ui.input({ key: 'live-suche', text: '#139' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await karten()).toEqual([139])
  await ui.input({ key: 'live-suche', text: 'gibtsnicht' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await text(ui)).toContain(W.live.nichtsGefunden('gibtsnicht'))
  expect(await koepfe(ui)).toEqual(['rootwork-harness-mod · keine passt'])
  expect(await text(ui)).not.toContain(W.live.hierKeine)
  // Ohne Suche gilt wieder, was vorher auf- und zugeklappt war.
  await ui.input({ key: 'live-suche', text: '' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect((await karten()).every(n => n % 2 === 0)).toBe(true)
  expect(await karten()).toHaveLength(12)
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

test('Live: lassen sich die Karten eines Projekts nicht lesen, bleiben die von vorher stehen; gab es noch keine, behauptet das Fenster nicht, dass dort niemand arbeitet', async ($, on) => {
  const satz = 'Die Karten von rootwork lassen sich nicht lesen: GitHub ist gerade nicht erreichbar.'
  const alles = (projekt: string) => ({ projekt, nummer: null as number | null })
  const eigene = KARTEN.find(k => k.projekt === 'rootwork-harness-mod')!
  let antwort: Antwort | undefined = { ok: false, satz: 'GitHub antwortet nicht.' }
  const w = await starte($, on, { antworten: args => (args[1] === 'karten' ? antwort : undefined) })
  const ui = await oeffne($, w)
  const lade = async (karten: Karte[], unlesbar: KartenStand['unlesbar']) => {
    antwort = { ok: true, satz, daten: { karten, meldungen: unlesbar.length > 0 ? [satz] : [], unlesbar } }
    await w.uhr.advance(60_000)
    await w.warte()
  }
  // Vom Projekt der Sitzung war noch nie etwas zu lesen: erst scheitert alles, dann nur dieses Projekt.
  for (const nochmal of [false, true]) {
    if (nochmal) await lade(KARTEN.filter(k => k !== eigene), [alles('rootwork-harness-mod')])
    expect((await koepfe(ui))[0]).toBe('rootwork-harness-mod · nicht gelesen')
    expect(await text(ui)).not.toContain(W.live.hierKeine)
  }
  // Einmal gelesen, bleiben die Karten stehen, solange GitHub schweigt, und keine steht doppelt da.
  await lade([...KARTEN, { ...eigene, nummer: 13 }], [])
  const vorher = await koepfe(ui)
  expect(vorher[0]).toBe('rootwork-harness-mod · 2 Karten')
  await lade([eigene], [alles('rootwork-harness-mod'), alles('rootwork')])
  expect(await koepfe(ui)).toEqual(vorher)
  expect(await text(ui)).toContain(satz)
  // Fehlt nur eine einzelne Karte, bleibt nur sie stehen; eine erledigte verschwindet.
  await lade(KARTEN.filter(k => k !== eigene), [{ projekt: 'rootwork-harness-mod', nummer: eigene.nummer }])
  expect((await koepfe(ui))[0]).toBe('rootwork-harness-mod · 1 Karte')
  expect(gibt(await ui.drawn(), `karte-rootwork-harness-mod-${eigene.nummer}`)).toBe(true)
  // Passt sie beim Suchen nicht, ist das Projekt darum nicht ungelesen.
  await lade([...VIELE.filter(k => k.projekt === 'rootwork'), eigene], [{ projekt: 'rootwork-harness-mod', nummer: 99 }])
  await ui.input({ key: 'live-suche', text: 'sommerfest' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect((await koepfe(ui))[0]).toBe('rootwork-harness-mod · keine passt')
  await ui.unmount()
})

test('Live: schweigt die Sitzung einer Karte länger als eingestellt, steht „keine Meldung seit“; lassen sich die Karten nicht lesen, steht der Satz', async ($, on) => {
  const alt = KARTEN.map(k => (k.nummer === 66 ? { ...k, zuletzt: ZEIT - 45 * 60_000 } : k))
  let kaputt = false
  const w = await starte($, on, { karten: alt, antworten: args => (kaputt && args[1] === 'karten' ? { ok: false, satz: 'GitHub antwortet nicht.' } : undefined) })
  const ui = await oeffne($, w)
  await ui.press({ key: klappe('rootwork') })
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
