// Hundert von allem: Projekte, Karten, Profile, Sitzungen, Modelle, Meldungen. Das Fenster bleibt gezeichnet, kurz und bedienbar (Owner 25.12.2026: „überprüfe die mod auf solche skalierungs
// fehler“). Vorher blieb es bei 65 Projekten leer, weil die App kein Wahlfeld mit mehr als 64 Möglichkeiten nimmt, und eine Liste wurde bis zu 680 Zeilen lang.
import { expect } from 'claude-code/testing'

import { LISTE, SUCHE_WARTET_MS } from '../hooks/stil'
import { W } from '../hooks/woerter'
import type { Karte, Lokal } from '../types'
import { lege } from './auslegung'
import { alleKnoten, gibt, mitSchluessel, textVon } from './baum'
import { KARTEN, LOKAL, VORSCHAU, leereEbene } from './beispiel'
import { FENSTER, kopie, oeffne, starte, zuReiter } from './welt'
import { test } from './zeit'

/** So viele Zeilen darf ein Reiter bei 60 Zellen Breite mit hundert Einträgen höher sein als mit einem. */
const HOECHSTENS_MEHR = 100
/** So viele Möglichkeiten nimmt ein Wahlfeld der App. */
const WAHL_DER_APP = 64
const VIELE = 100

const reihe = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))
type Fall = { name: string; reiter: string; baue: (n: number, l: Lokal) => { karten?: Karte[] } | void; tue?: (ui: Awaited<ReturnType<typeof oeffne>>) => Promise<unknown>; antwort?: (n: number, args: string[]) => unknown }
const FAELLE: Fall[] = [
  { name: 'Live: Projekte mit je 1 Karte', reiter: 'live', baue: n => ({ karten: reihe(n, i => ({ ...KARTEN[1]!, nummer: i + 1, projekt: `projekt-${i}` })) }) },
  { name: 'Live: Karten im eigenen Projekt', reiter: 'live', baue: n => ({ karten: reihe(n, i => ({ ...KARTEN[0]!, nummer: i + 1 })) }) },
  { name: 'Live: Schritte im Plan einer Karte', reiter: 'live', baue: n => ({ karten: [{ ...KARTEN[0]!, plan: reihe(n, i => ({ text: `Schritt ${i}`, stand: (['erledigt', 'offen', 'laeuft'] as const)[i % 3]! })) }] }) },
  { name: 'Live: unlesbare Projekte (Sätze)', reiter: 'live', baue: () => {}, antwort: (n, a) => (a[1] === 'karten' ? { ok: true, satz: '', daten: { karten: KARTEN, meldungen: reihe(n, i => `Die Karten von projekt-${i} lassen sich nicht lesen: GitHub ist gerade nicht erreichbar.`), unlesbar: [] } } : undefined) },
  { name: 'Oben: Teile, die sich nicht lesen ließen', reiter: 'live', baue: (n, l) => { l.meldungen = reihe(n, i => `Teil ${i} ließ sich nicht lesen: kaputt.`) } },
  { name: 'Startfrage: Projekte zur Wahl', reiter: 'live', baue: (n, l) => { l.start = { fragen: true, art: null, projekt: null, projekte: reihe(n, i => `projekt-${i}`) } }, tue: ui => ui.press({ key: 'start-bestehend' }) },
  { name: 'Einstellungen: Projekte zur Wahl', reiter: 'einstellungen', baue: (n, l) => { l.projekte = reihe(n, i => ({ id: `projekt-${i}`, name: `projekt-${i}` })); l.projekt = 'projekt-0' }, tue: ui => ui.press({ key: 'ebene-projekt' }) },
  { name: 'Einstellungen: Sitzungen zur Wahl', reiter: 'einstellungen', baue: (n, l) => { l.sitzungen = [l.sitzungen[0]!, ...reihe(n, i => ({ ...l.sitzungen[1]!, id: `s${i}`, name: `Sitzung ${i}` }))] }, tue: ui => ui.press({ key: 'ebene-sitzung' }) },
  { name: 'Einstellungen: Modelle', reiter: 'einstellungen', baue: (n, l) => { l.modelle = [...l.modelle, ...reihe(n, i => ({ ...l.modelle[0]!, wert: `m${i}`, name: `Lokal · modell-${i}` }))] } },
  { name: 'Einstellungen: Profile zur Wahl', reiter: 'einstellungen', baue: (n, l) => { l.profile = reihe(n, i => ({ ...l.profile[0]!, id: `p${i}`, name: `Profil ${i}` })) } },
  { name: 'Einstellungen: Zugänge im Profil', reiter: 'einstellungen', baue: (n, l) => { l.profile[0]!.dienste = Object.fromEntries(reihe(n, i => [`d${i}`, { konto: 'person', zustand: 'angemeldet' as const, anmelden: 'harness' as const }])) } },
  { name: 'Einstellungen: Zuständige des Boards', reiter: 'einstellungen', baue: (n, l) => { l.werte.board.zustaendige = reihe(n, i => `person-${i}`) } },
  { name: 'Profile: Profile', reiter: 'profile', baue: (n, l) => { l.profile = reihe(n, i => ({ ...l.profile[0]!, id: `p${i}`, name: `Profil ${i}` })) } },
  { name: 'Profile: Zugänge in einem Profil', reiter: 'profile', baue: (n, l) => { l.profile[0]!.dienste = Object.fromEntries(reihe(n, i => [`d${i}`, { konto: 'person', zustand: 'angemeldet' as const, anmelden: 'harness' as const }])) } },
  { name: 'Profile: Anmeldungen (Konten)', reiter: 'profile', baue: (n, l) => { l.anmeldungen = reihe(n, i => ({ konto: `konto-${i}`, dienste: [{ id: 'github', text: `GitHub (k${i})` }] })) } },
  { name: 'Profile löschen: Orte, wo es gilt', reiter: 'profile', baue: (n, l) => { l.werte.projekte = Object.fromEntries(reihe(n, i => [`projekt-${i}`, leereEbene({ profil: 'privat' })])) }, tue: ui => ui.press({ key: 'profil-privat-loeschen' }) },
  { name: 'Harness: Punkte der Selbstprüfung', reiter: 'harness', baue: (n, l) => { l.selbstpruefung = reihe(n, i => ({ id: `p${i}`, stufe: 'hinweis' as const, satz: `In projekt-${i} fehlt super-board.`, tun: `harness projekt super-board --projekt projekt-${i}` })) } },
  { name: 'Harness: Quellen zum Import', reiter: 'harness', baue: (n, l) => { l.quellen = reihe(n, i => ({ id: `q${i}`, name: `quelle-${i}`, phasen: [], karten: [] })) } },
  { name: 'Import: Karten in der Vorschau', reiter: 'harness', baue: () => {}, tue: async ui => { await ui.input({ key: 'import-pfad', text: 'C:/x' }) }, antwort: (n, a) => (a[1] === 'vorschau' ? { ok: true, satz: 'Vorschau.', daten: { ...VORSCHAU, phasen: ['A'], karten: reihe(n, i => ({ ...VORSCHAU.karten[0], titel: `Karte ${i} mit einem Titel` })) } } : undefined) },
  { name: 'Import: Phasen und Hinweise', reiter: 'harness', baue: () => {}, tue: async ui => { await ui.input({ key: 'import-pfad', text: 'C:/x' }) }, antwort: (n, a) => (a[1] === 'vorschau' ? { ok: true, satz: 'Vorschau.', daten: { ...VORSCHAU, phasen: reihe(n, i => `Phase ${i}`), hinweise: reihe(n, i => `Zeile ${i} ließ sich nicht übernehmen.`) } } : undefined) },
  { name: 'Eintragen: Ordner zur Wahl', reiter: 'einstellungen', baue: (n, l) => { l.nichtEingetragen = reihe(n, i => ({ id: `ordner-${i}`, ordner: `C:/x/ordner-${i}` })) }, tue: ui => ui.press({ key: 'ebene-projekt' }) },
]

for (const f of FAELLE) {
  const hoehe: Record<number, number> = {}
  for (const n of [1, VIELE]) {
    test(`Skalierung: ${f.name} ×${n}`, async ($, on) => {
      const lokal = kopie(LOKAL)
      const teil = f.baue(n, lokal) ?? {}
      const w = await starte($, on, { lokal, ...teil, antworten: args => f.antwort?.(n, args) as never })
      const ui = await oeffne($, w)
      await zuReiter(ui, f.reiter)
      await w.warte()
      await f.tue?.(ui)
      await w.warte()
      await ui.redraw({ ...FENSTER, bodyColumns: 60 })
      const baum = await ui.drawn()
      const zuBreit: string[] = []
      hoehe[n] = [baum].flat().reduce((summe: number, k) => summe + lege(k as never, 60, zuBreit), 0)
      expect(zuBreit).toEqual([])
      for (const k of alleKnoten(baum, x => x.type === 'Select')) expect((k.props?.options as unknown[]).length).toBeLessThanOrEqual(WAHL_DER_APP)
      if (n === VIELE) expect(hoehe[VIELE]! - hoehe[1]!).toBeLessThan(HOECHSTENS_MEHR)
      await ui.unmount()
    })
  }
}

test('Skalierung: in einem langen Wahlfeld findet die Suche jeden Eintrag, und das Gewählte steht immer da', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.projekte = reihe(VIELE, i => ({ id: `projekt-${i}`, name: `projekt-${i}` }))
  lokal.projekt = 'projekt-90'
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await zuReiter(ui, 'einstellungen')
  await ui.press({ key: 'ebene-projekt' })
  const werte = async () => (mitSchluessel(await ui.drawn(), 'wahl-projekt').props?.options as { value: string }[]).map(o => o.value)
  expect(await werte()).toHaveLength(LISTE.wahl + 1)
  expect((await werte())[0]).toBe('projekt-90')
  expect(textVon(mitSchluessel(await ui.drawn(), 'wahl-projekt-lang'))).toContain(W.listen.zurWahl(LISTE.wahl, VIELE))
  await ui.input({ key: 'wahl-projekt-suche', text: '99', kind: 'change' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect(await werte()).toEqual(['projekt-90', 'projekt-99'])
  await ui.select({ key: 'wahl-projekt', value: 'projekt-99' })
  expect(mitSchluessel(await ui.drawn(), 'wahl-projekt').props?.value).toBe('projekt-99')
  await ui.unmount()
})

test('Skalierung: hundert Projekte liegen in einer Karte; offen zeigt sie die ersten und den Rest auf Knopfdruck', async ($, on) => {
  const w = await starte($, on, { karten: reihe(VIELE, i => ({ ...KARTEN[1]!, nummer: i + 1, projekt: `projekt-${i}` })) })
  const ui = await oeffne($, w)
  const koepfe = async () => alleKnoten(await ui.drawn(), k => k.type === 'Button' && /^live-projekt-projekt-.*-klappe$/.test(String(k.props?.key))).length
  expect(await koepfe()).toBe(0)
  await ui.press({ key: 'live-weitere-klappe' })
  const { hoechstens } = LOKAL.werte.live
  expect(await koepfe()).toBe(hoechstens)
  expect(textVon(mitSchluessel(await ui.drawn(), 'live-weitere-mehr'))).toContain(W.live.projekteGezeigt(hoechstens, VIELE))
  await ui.press({ key: 'live-weitere-mehr-knopf' })
  expect(await koepfe()).toBe(2 * hoechstens)
  expect(gibt(await ui.drawn(), 'live-weitere-mehr')).toBe(true)
  await ui.unmount()
})
