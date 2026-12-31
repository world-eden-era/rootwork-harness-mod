// Tests des Reiters „Live“: die Karten in Arbeit kurz plus öffnen, viele Karten in Gruppen mit Suche, was der Sitzung zu ihrer Karte fehlt, und das Öffnen rechts in der App ohne Anmeldung
// (Owner 24.12.2026: „karte in roadmap öffnen passiert immer noch nicht im harness“; „Warum müssen wir uns dafür anmelden?“).
import { expect } from 'claude-code/testing'

import { FENSTER_ID } from '../hooks/kennung'
import { SUCHE_WARTET_MS } from '../hooks/stil'
import { W } from '../hooks/woerter'
import type { Karte, KartenStand, Lokal, Spalte } from '../types'
import { alleKnoten, gibt, mitSchluessel, schluessel, textVon, textZeilen } from './baum'
import { KARTEN, LOKAL, ROOTWORK, SITZUNG } from './beispiel'
import { type Antwort, FENSTER, ZEIT, ansicht, befehle, browserRufe, kopie, mit, oeffne, rufe, starte, text } from './welt'
import { test } from './zeit'

const ANSICHT_12 = ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '12'])

/** Der Knopf am Kopf der Karte „Weitere Projekte“. */
const WEITERE = { key: 'live-weitere-klappe' }
/** Der Knopf am Kopf eines Projekts. */
const klappe = (projekt: string): string => `live-projekt-${projekt}-klappe`
/** Die Projekte in der Reihenfolge, in der sie dastehen, je mit dem Wort an ihrem Kopf. */
const koepfe = async (ui: { drawn: () => Promise<unknown> }): Promise<string[]> =>
  alleKnoten(await ui.drawn(), k => k.type === 'Button' && /^live-projekt-.*-klappe$/.test(schluessel(k))).map(textVon)

test('Live: die Karten in Arbeit kurz plus öffnen, je Projekt ein Block, darin je Spalte eine Gruppe', async ($, on) => {
  const w = await starte($, on, { karten: [...KARTEN].reverse() })
  const ui = await oeffne($, w)
  await ui.press(WEITERE)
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

// Ein Zeitpunkt weit in der Zukunft, in der Ortszeit des Rechners geschrieben wie im Fenster.
const WECKRUF = new Date(Date.UTC(2099, 0, 1, 12, 5))
const UHREN = [
  ['gestellt', { weckruf: WECKRUF.getTime() }, W.live.uhr(`${String(WECKRUF.getHours()).padStart(2, '0')}:${String(WECKRUF.getMinutes()).padStart(2, '0')}`)],
  ['nicht gestellt', { weckruf: null }, W.live.uhr(null)],
  ['ausgefallen', { weckruf: null, ausgefallen: WECKRUF.getTime() }, W.live.uhrAusgefallen(`${String(WECKRUF.getHours()).padStart(2, '0')}:${String(WECKRUF.getMinutes()).padStart(2, '0')}`)],
  ['keine Uhr', null, null],
] as const
for (const [lage, uhr, satz] of UHREN) {
  test(`Live: beim Orchestrator steht, für wann der nächste Weckruf gestellt ist (${lage})`, async ($, on) => {
    const w = await starte($, on, { lokal: { ...kopie(LOKAL), uhr } })
    const ui = await oeffne($, w)
    if (satz === null) expect(await text(ui)).not.toContain('Uhr: ')
    else expect(await text(ui)).toContain(satz)
    await ui.unmount()
  })
}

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
    // Alle anderen Projekte liegen zusammen in einer Karte, die zu ist und sagt, wie viele es sind.
    expect(await koepfe(ui), surface).toHaveLength(1)
    expect(textVon(mitSchluessel(await ui.drawn(), WEITERE.key)), surface).toContain('Weitere Projekte · 1 Projekt, 1 Karte')
    await ui.press(WEITERE)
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
    await ui.press(WEITERE)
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
  await ui.press(WEITERE)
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
  // Gehört die Sitzung zu keinem Projekt, ist keines angeheftet; die Karte heißt dann „Projekte“ und ist offen, bis der Mensch sie zuklappt.
  await ui.press(WEITERE)
  await oben(l => { l.projekt = null })
  expect(await text(ui)).not.toContain(W.live.diesesProjekt)
  expect(textVon(mitSchluessel(await ui.drawn(), WEITERE.key))).toBe('Projekte · 2 Projekte, 2 Karten')
  await ui.press(WEITERE)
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
  await ui.press(WEITERE)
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

/** Neun offene Reiter: Mehr lässt die App in einer Sitzung nicht zu. */
const VOLL = ['https://github.com', 'file:///C:/w/roadmap%20alt.html', ...Array.from({ length: 7 }, (_, i) => `https://seite-${i}.test`)]

test('Live: sind im Browser-Fenster alle Reiter belegt, steht es direkt am Knopf, und der Mensch wählt, welcher zugeht; danach geht die Karte auf', async ($, on) => {
  const w = await starte($, on, { reiter: VOLL })
  const ui = await oeffne($, w)
  const knopf = 'karte-rootwork-harness-mod-12-oeffnen'
  await ui.press({ key: knopf })
  // Die Antwort steht in der Karte, auf die er geklickt hat, nicht oben im Fenster (Owner 25.12.2026: „dieser knopf geht nicht“).
  const karte = textZeilen(mitSchluessel(await ui.drawn(), 'karte-rootwork-harness-mod-12'))
  expect(karte).toContain(W.oeffnen.voll(9))
  expect(karte).toContain('Reiter 1: github.com')
  expect(karte).toContain('Reiter 2: roadmap alt.html')
  expect(gibt(await ui.drawn(), 'meldung')).toBe(false)
  // Von selbst schließt der Mod nichts.
  expect(rufe(w.log).map(r => r.tool)).toEqual(['mcp__Claude_Browser__preview_start'])
  expect(w.log.geschlossen).toEqual([])
  await ui.press({ key: 'oeffnung-tab-2' })
  expect(rufe(w.log)).toEqual([expect.objectContaining({ tool: 'mcp__Claude_Browser__tabs_close', tabId: 'tab-2' }), ...browserRufe(ANSICHT_12)])
  expect(w.vorne()).toEqual([ANSICHT_12.replace(/[?#].*$/, '')])
  expect(w.log.geschlossen).toEqual([FENSTER_ID])
  await ui.unmount()
})

test('Live: „Keinen“ und ein anderer Reiter des Fensters räumen die Frage weg; schließt die App keinen Reiter, sagt der Knopf, was zu tun ist', async ($, on) => {
  const w = await starte($, on, { reiter: VOLL, browserAus: 'schliesstNicht' })
  const ui = await oeffne($, w)
  const knopf = { key: 'karte-rootwork-harness-mod-12-oeffnen' }
  await ui.press(knopf)
  await ui.press({ key: 'oeffnung-zu' })
  expect(gibt(await ui.drawn(), 'oeffnung')).toBe(false)
  await ui.press(knopf)
  await ui.press({ key: 'reiter-profile' })
  await ui.press({ key: 'reiter-live' })
  expect(gibt(await ui.drawn(), 'oeffnung')).toBe(false)
  await ui.press(knopf)
  await ui.press({ key: 'oeffnung-tab-1' })
  expect(await text(ui)).toContain(W.oeffnen.reiterBleibt('Reiter 1: github.com'))
  await ui.unmount()
})

test('Live: verschwindet der Knopf, auf den geklickt wurde, steht die Frage oben im Fenster, nie nirgends; kommt die Karte erst dann „in Arbeit“, bleibt sie an ihrer Stelle', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = null
  lokal.kartenDerSitzung = [{ nummer: 12, titel: 'Aufgabe 12', projekt: 'rootwork-harness-mod', laeuft: true }]
  const w = await starte($, on, { lokal, karten: [], reiter: VOLL })
  const ui = await oeffne($, w)
  const lies = async (karten: Karte[]) => {
    w.stand.karten = karten
    await w.uhr.advance(60_000)
    await w.warte()
  }
  await ui.press({ key: 'live-sitzung-rootwork-harness-mod-12-oeffnen' })
  await lies(KARTEN)
  expect(gibt(await ui.drawn(), 'karte-rootwork-harness-mod-12')).toBe(true)
  expect(textZeilen(mitSchluessel(await ui.drawn(), 'live-sitzung'))).toContain(W.oeffnen.voll(9))
  await ui.press({ key: 'oeffnung-zu' })
  expect(gibt(await ui.drawn(), 'live-sitzung')).toBe(false)
  // Die Karte wird fertig, während die Frage dasteht.
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  w.stand.lokal.kartenDerSitzung = []
  await lies([])
  expect(gibt(await ui.drawn(), 'karte-rootwork-harness-mod-12')).toBe(false)
  expect(alleKnoten(await ui.drawn(), k => ['oeffnung', 'live'].includes(schluessel(k))).map(schluessel)).toEqual(['oeffnung', 'live'])
  await ui.press({ key: 'oeffnung-tab-2' })
  expect(rufe(w.log).at(-1)).toEqual(browserRufe(ANSICHT_12).at(-1))
  await ui.unmount()
})

test('Live: klickt der Mensch, während die Roadmap lädt, auf eine Karte in Rootwork, bleibt die vorne; die Roadmap schiebt sich nicht später davor', async ($, on) => {
  const fertig: (() => void)[] = []
  const w = await starte($, on, {
    antworten: args => (args[1] === 'zeigen' ? new Promise(ok => fertig.push(() => ok({ ok: true, satz: 'Bereit.', daten: { adresse: ansicht(args), hinweis: null } }))) : undefined),
  })
  const ui = await oeffne($, w)
  await ui.press(WEITERE)
  await ui.press({ key: klappe('rootwork') })
  const erster = ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  await w.warte()
  await ui.press({ key: 'karte-rootwork-66-oeffnen' })
  await w.warte()
  expect(rufe(w.log)).toEqual(browserRufe(`${ROOTWORK}#/projects?karte=karte-66`))
  // Noch ein Klick, bevor die erste Ansicht da ist: Er kommt dran, und die erste geht trotzdem nie auf.
  const zweiter = ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  await w.warte()
  expect(fertig.length).toBe(1)
  fertig.shift()!()
  await w.warte()
  expect(rufe(w.log)).toEqual([])
  fertig.shift()!()
  await erster
  await zweiter
  await w.warte()
  expect(fertig).toEqual([])
  expect(rufe(w.log)).toEqual(browserRufe(ANSICHT_12))
  await ui.unmount()
})

test('Live: eine Karte ohne Projekt öffnet ihr Link nach Rootwork, auch wenn nur das Projekt der Sitzung dort angebunden ist; nie die Roadmap mit einer fremden gleichen Nummer', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.kartenDerSitzung = [{ nummer: 3, titel: 'Von woanders', projekt: null, laeuft: false, adresse: { rootwork: `${ROOTWORK}#/projects?karte=acme/anderes/3`, roadmap: '' } }]
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  await ui.press({ key: 'live-sitzung-ohne-3-oeffnen' })
  await w.warte()
  expect(rufe(w.log)).toEqual(browserRufe(`${ROOTWORK}#/projects?karte=acme/anderes/3`))
  expect(befehle(w.log)).toEqual([])
  await ui.unmount()
})

test('Live: wechselt der Mensch den Reiter, während die Roadmap lädt, kommt die Antwort dort; klickt er auf eine andere Karte, geht die auf', async ($, on) => {
  const fertig: (() => void)[] = []
  const w = await starte($, on, {
    karten: VIELE.filter(k => k.projekt === 'rootwork-harness-mod'),
    reiter: VOLL,
    antworten: args => (args[1] === 'zeigen' ? new Promise(ok => fertig.push(() => ok({ ok: true, satz: 'Bereit.', daten: { adresse: ansicht(args), hinweis: null } }))) : undefined),
  })
  const ui = await oeffne($, w)
  const karte = (n: number) => `karte-rootwork-harness-mod-${n}`
  const anKarte = async (n: number) => textZeilen(mitSchluessel(await ui.drawn(), karte(n)))
  const erster = ui.press({ key: `${karte(103)}-oeffnen` })
  await w.warte()
  expect(await anKarte(103)).toContain(W.oeffnen.laedt)
  // Derselbe Knopf noch einmal: nichts. Ein anderer: Er sagt, dass er lädt, und nur seine Karte geht auf.
  await ui.press({ key: `${karte(103)}-oeffnen` })
  await ui.press({ key: `${karte(109)}-oeffnen` })
  expect(await anKarte(103)).not.toContain(W.oeffnen.laedt)
  expect(await anKarte(109)).toContain(W.oeffnen.laedt)
  await ui.press({ key: 'reiter-profile' })
  expect(textZeilen(await ui.drawn())[0]).toBe(W.oeffnen.laedt)
  fertig.shift()!()
  await w.warte()
  fertig.shift()!()
  await erster
  await w.warte()
  expect(fertig).toEqual([])
  expect(textVon(mitSchluessel(await ui.drawn(), 'oeffnung-satz'))).toContain(W.oeffnen.voll(9))
  await ui.press({ key: 'oeffnung-tab-2' })
  expect(rufe(w.log).at(-1)).toEqual(browserRufe(ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '109'])).at(-1))
  await ui.unmount()
})

test('Live: zählt die App Reiter mit, die sie nicht nennt, fragt der Knopf trotzdem, welcher der genannten zugehen soll', async ($, on) => {
  const w = await starte($, on, { reiter: VOLL.slice(0, 6), gemerkteReiter: 3 })
  const ui = await oeffne($, w)
  await ui.press({ key: 'karte-rootwork-harness-mod-12-oeffnen' })
  const karte = textZeilen(mitSchluessel(await ui.drawn(), 'karte-rootwork-harness-mod-12'))
  expect(karte).toContain(W.oeffnen.voll(9))
  expect(karte).toContain('Reiter 6: seite-3.test')
  await ui.unmount()
})

test('Live: eine Sitzung, die nur steuert, zeigt die Karten ihrer Agenten, und jede lässt sich öffnen', async ($, on) => {
  const lokal = kopie(LOKAL)
  lokal.karte = null
  lokal.start = { ...lokal.start, projekt: 'rootwork-harness-mod' }
  const meine = (nummer: number, mehr = {}) => ({ nummer, titel: `Aufgabe ${nummer}` as string | null, projekt: 'rootwork-harness-mod', laeuft: false, ...mehr })
  // Die 12 steht auch als Karte in Arbeit da, vielleicht weit unten: Hier oben stehen trotzdem alle. Von der 71 ist der Titel noch nicht gelesen; die 66 gehört zu einem Projekt in Rootwork.
  lokal.kartenDerSitzung = [meine(12, { laeuft: true }), meine(71, { titel: null }), meine(67, { projekt: 'rootwork', adresse: { rootwork: `${ROOTWORK}#/projects?karte=karte-67`, roadmap: '' } }), ...Array.from({ length: 6 }, (_, i) => meine(80 + i))]
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  const zeilen = async () => textZeilen(mitSchluessel(await ui.drawn(), 'live-sitzung'))
  expect(await zeilen()).toEqual([W.live.kartenDerSitzung, '#12 Aufgabe 12', '#71', '#67 Aufgabe 67 (rootwork)', '#80 Aufgabe 80', '#81 Aufgabe 81', '#82 Aufgabe 82', W.live.gezeigt(6, 9), W.listen.weitere(3)])
  // Sie stehen vor den Karten in Arbeit, gleich unter dem Kopf des Projekts.
  const reihe = alleKnoten(await ui.drawn(), k => ['live-sitzung', 'karte-rootwork-harness-mod-12', klappe('rootwork-harness-mod')].includes(schluessel(k))).map(schluessel)
  expect(reihe).toEqual([klappe('rootwork-harness-mod'), 'live-sitzung', 'karte-rootwork-harness-mod-12'])
  await ui.press({ key: 'live-sitzung-mehr-knopf' })
  expect(await zeilen()).toHaveLength(10)
  await ui.press({ key: 'live-sitzung-rootwork-harness-mod-71-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(ansicht(['--projekt', 'rootwork-harness-mod', '--karte', '71'])))
  await ui.press({ key: 'live-sitzung-rootwork-67-oeffnen' })
  expect(rufe(w.log)).toEqual(browserRufe(`${ROOTWORK}#/projects?karte=karte-67`))
  // Die eigene Karte steht auch da, wenn ihr Projekt kein Board hat und sie darum nie „in Arbeit“ ist.
  w.stand.lokal.karte = { nummer: 5, titel: 'Aufgabe 5', projekt: 'rootwork-harness-mod' }
  w.stand.lokal.kartenDerSitzung = [meine(5, { laeuft: true })]
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(await zeilen()).toEqual([W.live.kartenDerSitzung, '#5 Aufgabe 5'])
  // Stehen alle Karten der Sitzung schon mit ihrem Knopf als Karte in Arbeit da, stehen sie nicht doppelt.
  w.stand.lokal.karte = null
  w.stand.lokal.kartenDerSitzung = [meine(12, { laeuft: true })]
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(gibt(await ui.drawn(), 'karte-rootwork-harness-mod-12')).toBe(true)
  expect(gibt(await ui.drawn(), 'live-sitzung')).toBe(false)
  // Klappt der Mensch das Projekt zu, stehen sie wieder da.
  await ui.press({ key: klappe('rootwork-harness-mod') })
  expect(await zeilen()).toEqual([W.live.kartenDerSitzung, '#12 Aufgabe 12'])
  // Ein älterer Harness nennt sie noch nicht.
  delete w.stand.lokal.kartenDerSitzung
  await $.turn.complete({ turnId: 't', reason: 'end_turn', messages: [] } as never)
  await w.warte()
  expect(gibt(await ui.drawn(), 'live-sitzung')).toBe(false)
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
  await ui.press(WEITERE)
  expect(await koepfe(ui)).toEqual(['rootwork-harness-mod · 20 Karten', 'rootwork · 20 Karten'])
  expect(await karten()).toHaveLength(12)
  expect(await text(ui)).toContain(W.live.gezeigt(12, 20))
  expect(textVon(mitSchluessel(await ui.drawn(), mehr('rootwork-harness-mod')))).toBe(W.listen.weitere(8))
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
  // Ohne Suche gilt wieder, was vorher auf- und zugeklappt und wie viel davon gezeigt war.
  await ui.input({ key: 'live-suche', text: '' })
  await w.uhr.advance(SUCHE_WARTET_MS)
  await w.uhr.settle()
  expect((await karten()).every(n => n % 2 === 0)).toBe(true)
  expect(await karten()).toHaveLength(20)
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
  await ui.press(WEITERE)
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

for (const [an, befehl] of [[false, 'sitzung anhalten'], [true, 'sitzung weiter']] as const) {
  test(`Live: „Alles anhalten“ merkt sich der Harness und sagt es der Sitzung (${befehl})`, async ($, on) => {
    const antworten = (args: string[]): Antwort | undefined => (args[0] === 'sitzung' ? { ok: true, satz: 'gemerkt', daten: { auftrag: befehl } } : undefined)
    const w = await starte($, on, { lokal: { ...LOKAL, anhalten: { an } }, antworten })
    const ui = await oeffne($, w)
    expect((await text(ui)).includes(W.live.angehalten)).toBe(an)
    befehle(w.log)
    await ui.press({ key: 'live-anhalten-knopf' })
    await w.warte()
    expect(befehle(w.log)).toContain(mit(befehl))
    expect(w.log.auftraege).toEqual([befehl])
    await ui.unmount()
  })
}

test('Ein ausgefallener Weckruf wird angestoßen: die eigene Sitzung mit einem Auftrag, eine andere mit einer Nachricht', async ($, on) => {
  const gesendet: [unknown, string][] = []
  on('session.send', (_, e) => {
    gesendet.push([e.to, e.text])
    return { isDelivered: true }
  })
  let faellig: { sitzung: string; app: string | null; satz: string }[] = []
  const w = await starte($, on, { antworten: args => (args[1] === 'wecken' ? { ok: true, satz: 'gelesen', daten: { faellig } } : undefined) })
  faellig = [
    { sitzung: SITZUNG, app: null, satz: 'Weckruf ausgefallen' },
    { sitzung: 'andere', app: 'local_andere', satz: 'Weckruf ausgefallen' },
  ]
  await w.uhr.advance(5 * 60_000)
  await w.uhr.settle()
  expect(w.log.auftraege).toEqual(['Weckruf ausgefallen'])
  expect(gesendet).toEqual([['local_andere', 'Weckruf ausgefallen']])
})
