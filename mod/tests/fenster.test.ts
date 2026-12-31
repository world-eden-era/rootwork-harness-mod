// Tests des Seitenfensters als Ganzes: der Kopf, die Frage am Anfang, die Hinweise, die Reiter, die kleine Form und dass in keiner Breite etwas über seinen Platz läuft. Sie prüfen den
// gezeichneten Baum auf Desktop-App und Terminal (nicht das Bild), dass jeder Knopf den richtigen Befehl des Harness startet und dass sein Satz oben steht, auch bei Fehlern.
// Aufbau des Fensters (Owner 18.12.2026: „Reiter und Kopfstreifen“): oben der Kopf, darunter vier Reiter, von denen immer einer sichtbar ist; Live ist der erste. Was in einem Reiter steht,
// prüfen live, einstellungen, profile und harness.
import { expect } from 'claude-code/testing'

import { REITER } from '../hooks/abschnitte'
import { W, zeitpunkt } from '../hooks/woerter'
import type { Lokal } from '../types'
import { lege } from './auslegung'
import { alleKnoten, gibt, kinder, mitSchluessel, rasterNamen, rasterZeilen, schluessel, textVon, textZeilen } from './baum'
import { AUFTRAG, LOKAL, VORSCHAU } from './beispiel'
import { FENSTER, OBERFLAECHEN, befehle, kopie, mit, mountFenster, oeffne, starte, text, zuReiter } from './welt'
import { test } from './zeit'

/** Wörter, die nicht in der Oberfläche stehen dürfen: interne Begriffe der alten Wege und des Codes. „Karte“ heißt nur, was auf einem Board liegt. */
const VERBOTEN = /Unlazy|Arbeitspaket|Leaf|Gate|Issue|Token|Kaskade|Weiche|Scope|Stub|undefined|\[object|null|NaN/

const mitStart = (start: Partial<Lokal['start']>): Lokal => ({ ...kopie(LOKAL), start: { ...LOKAL.start, ...start } })

test('Kopf: Arbeitsspeicher, Version, Repo und Art der Sitzung, jede mit ihrem Knopf; nichts davon steht zweimal da', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[0] === 'repo' && args[1] === 'sichern' ? { ok: true, satz: 'Sichern.', daten: { auftrag: AUFTRAG } } : undefined) })
  const ui = await oeffne($, w)
  const b = await ui.drawn()
  expect(textZeilen(mitSchluessel(b, 'kopf-speicher'))).toEqual(['3,6 GB von 31,7 GB frei', 'Mindestens 4 GB'])
  expect(textZeilen(mitSchluessel(b, 'kopf-version'))).toEqual(['0.2.0 · Neu: 0.2.1', 'Aktualisieren'])
  expect(textZeilen(mitSchluessel(b, 'kopf-repo'))).toEqual(['rootwork-harness-mod · main'])
  expect(textZeilen(mitSchluessel(b, 'kopf-art'))).toEqual(['Bestehendes Projekt · rootwork-harness-mod', W.start.aendern])
  // Jeder Hinweis steht genau einmal da, mit dem Knopf, der etwas dagegen tut.
  const zeilen = textZeilen(b)
  for (const { satz } of LOKAL.hinweise) expect(zeilen.filter(z => z.includes(satz)), satz).toHaveLength(1)
  expect(zeilen.filter(z => z === W.hinweise.speicher)).toHaveLength(1)
  await ui.press({ key: 'kopf-aktualisieren' })
  expect(befehle(w.log)).toEqual([mit('aktualisierung installer aktualisieren')])
  await ui.press({ key: 'hinweis-ordner' })
  expect(befehle(w.log)).toEqual([mit('fenster ordner')])
  await ui.press({ key: 'hinweis-so-lassen' })
  expect(befehle(w.log)).toEqual([mit('repo so-lassen')])
  await ui.press({ key: 'hinweis-sichern' })
  await w.warte()
  expect(befehle(w.log)).toEqual([mit('repo sichern')])
  expect(w.log.auftraege).toEqual([AUFTRAG])
  expect(await text(ui)).toContain(W.auftragGegeben)
  await ui.press({ key: 'meldung-zu-knopf' })
  expect(await text(ui)).not.toContain(W.auftragGegeben)
  // Die Untergrenze stellt man bei den Einstellungen des Harness ein; der Knopf führt dorthin.
  await ui.press({ key: 'kopf-untergrenze' })
  await ui.input({ key: 'einst-untergrenze-zahl', text: '3' })
  expect(befehle(w.log)).toEqual([mit('einstellung setzen --feld untergrenzeGb --wert 3 --ebene profil')])
  await ui.unmount()
  expect(w.log.verboten).toEqual([])
})

test('Kopf: „Aktuell“ steht nur, wenn wirklich nachgesehen wurde, und dann mit dem Zeitpunkt; sonst steht da, dass noch niemand nachgesehen hat, oder der Grund', async ($, on) => {
  const geprueft = '2026-12-24T13:05:00.000Z'
  const fassung = { installiert: '0.2.0', neuester: '0.2.0', neuer: false, fehler: null, geprueft }
  const w = await starte($, on, { lokal: { ...kopie(LOKAL), fassung } })
  const ui = await oeffne($, w)
  const version = async () => textZeilen(mitSchluessel(await ui.drawn(), 'kopf-version'))
  expect(await version()).toEqual([`0.2.0 · Aktuell, Stand ${zeitpunkt(geprueft)}`, 'Aktualisieren'])
  expect(zeitpunkt(geprueft)).toMatch(/^24\.12\.?, \d\d:05$/)
  const neuerStand = async (teil: Partial<typeof fassung>) => {
    w.stand.lokal.fassung = { ...fassung, ...teil } as Lokal['fassung']
    await ui.press({ key: 'hinweis-so-lassen' })
    return version()
  }
  expect(await neuerStand({ geprueft: null as never })).toEqual([`0.2.0 · ${W.kopf.nieNachgesehen}`, 'Aktualisieren'])
  expect(await neuerStand({ fehler: 'GitHub ist gerade nicht erreichbar.' as never })).toEqual(['0.2.0 · Nicht aktualisiert: GitHub ist gerade nicht erreichbar.', 'Aktualisieren'])
  await ui.unmount()
})

test('Start: solange die Frage offen ist, stehen die vier Möglichkeiten oben; nach der Wahl das Projekt, gespeichert mit „sitzung art“', async ($, on) => {
  const w = await starte($, on, { lokal: mitStart({ fragen: true, art: null, projekt: null }) })
  const ui = await oeffne($, w)
  const b = await ui.drawn()
  // Die Frage steht über allem anderen.
  expect(textZeilen(b)[0]).toBe(W.start.frage)
  expect(textZeilen(mitSchluessel(b, 'start-arten'))).toEqual(['Neues Projekt', 'Bestehendes Projekt', 'Recherche', 'Direkt'])
  expect(gibt(b, 'start-uebernehmen')).toBe(false)
  await ui.press({ key: 'start-bestehend' })
  // Vorgewählt ist das Projekt des Fensters.
  expect(mitSchluessel(await ui.drawn(), 'start-projekt').props?.value).toBe('rootwork-harness-mod')
  await ui.select({ key: 'start-projekt', value: 'rootwork' })
  await ui.press({ key: 'start-uebernehmen' })
  expect(befehle(w.log)).toEqual([mit('sitzung art bestehend --projekt rootwork')])
  // Eine Recherche braucht kein Projekt.
  await ui.press({ key: 'start-recherche' })
  await ui.select({ key: 'start-projekt', value: '__keines__' })
  await ui.press({ key: 'start-uebernehmen' })
  expect(befehle(w.log)).toEqual([mit('sitzung art recherche')])
  // Ein neues Projekt bekommt einen Namen; er gilt, ohne dass jemand die Eingabetaste drückt.
  await ui.press({ key: 'start-neu' })
  await ui.input({ key: 'start-name', text: 'Sommerfest', kind: 'change' })
  await ui.press({ key: 'start-uebernehmen' })
  expect(befehle(w.log)).toEqual([mit('sitzung art neu --projekt Sommerfest')])
  await ui.unmount()
})

test('Start: ist die Frage beantwortet, steht die Art klein im Kopf und lässt sich ändern; scheitert das Speichern, bleibt die Wahl stehen', async ($, on) => {
  let geht = false
  const w = await starte($, on, { antworten: args => (args[1] === 'art' && !geht ? { ok: false, satz: 'Dieses Projekt gibt es hier nicht.' } : undefined) })
  const ui = await oeffne($, w)
  expect(gibt(await ui.drawn(), 'start')).toBe(false)
  await ui.press({ key: 'kopf-art-aendern' })
  expect(gibt(await ui.drawn(), 'start')).toBe(true)
  await ui.press({ key: 'start-direkt' })
  await ui.press({ key: 'start-uebernehmen' })
  expect(await text(ui)).toContain('Dieses Projekt gibt es hier nicht.')
  expect(gibt(await ui.drawn(), 'start-uebernehmen')).toBe(true)
  geht = true
  await ui.press({ key: 'start-uebernehmen' })
  expect(befehle(w.log)).toEqual([mit('sitzung art direkt --projekt rootwork-harness-mod'), mit('sitzung art direkt --projekt rootwork-harness-mod')])
  expect(gibt(await ui.drawn(), 'start')).toBe(false)
  await ui.press({ key: 'kopf-art-aendern' })
  await ui.press({ key: 'start-abbrechen' })
  expect(gibt(await ui.drawn(), 'start')).toBe(false)
  await ui.unmount()
})

test('Fenster: ein Befehl, der scheitert, schreibt seinen Satz oben; einer, der nicht läuft, bekommt den Satz vom Fenster', async ($, on) => {
  const w = await starte($, on, { antworten: args => (args[0] === 'aktualisierung' ? { ok: false, satz: 'Die Aktualisierung geht nur mit Netz.' } : args[0] === 'repo' ? 'stumm' : undefined) })
  const ui = await oeffne($, w)
  await ui.press({ key: 'kopf-aktualisieren' })
  expect(textVon(await ui.drawn())).toContain('Die Aktualisierung geht nur mit Netz.')
  await ui.press({ key: 'hinweis-so-lassen' })
  expect(textVon(await ui.drawn())).toContain('Der Befehl „harness repo so-lassen“ hat nicht geantwortet (Frist 60 Sekunden). Versuche es noch einmal.')
  await ui.unmount()
})

test('Fenster: lässt sich der Stand nicht lesen, steht der Grund mit „Neu laden“ da, auch neben dem alten Stand', async ($, on) => {
  let kaputt = true
  const w = await starte($, on, { antworten: args => (kaputt && args[1] === 'lokal' ? { ok: false, satz: 'Kaputte Einstellungen.' } : undefined) })
  const ui = await oeffne($, w)
  expect(textZeilen(await ui.drawn())).toContain(W.leiste.standFehlt('Kaputte Einstellungen.'))
  kaputt = false
  await ui.press({ key: 'neu-laden' })
  expect(gibt(await ui.drawn(), 'kopf-version')).toBe(true)
  expect(gibt(await ui.drawn(), 'stand-fehler')).toBe(false)
  kaputt = true
  await ui.press({ key: 'kopf-aktualisieren' })
  expect(gibt(await ui.drawn(), 'kopf-version')).toBe(true)
  expect(textZeilen(await ui.drawn())).toContain(W.leiste.standFehlt('Kaputte Einstellungen.'))
  await ui.unmount()
})

test('Fenster: vier Reiter, immer nur einer sichtbar; die Projekte zum Importieren liest erst der Reiter „Harness“; keine verbotenen Wörter', async ($, on) => {
  const w = await starte($, on)
  expect(REITER.map(r => r.name)).toEqual(['Live', 'Einstellungen', 'Profile', 'Harness'])
  const ui = await oeffne($, w)
  expect(w.log.gelesen.join('\n')).not.toContain('--mit-import')
  const kennzeichen: Record<string, string> = { live: 'karte-rootwork-harness-mod-12', einstellungen: 'einst-arbeitsweg', profile: 'profil-neu', harness: 'harness-pruefen' }
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    await w.warte()
    const baum = await ui.drawn()
    expect(mitSchluessel(baum, `reiter-${r.kennung}`).props?.variant, r.kennung).toBe('primary')
    for (const [andere, s] of Object.entries(kennzeichen)) expect(gibt(baum, s), `${r.kennung} zeigt ${andere}`).toBe(andere === r.kennung)
    expect(textVon(baum), r.kennung).not.toMatch(VERBOTEN)
  }
  expect(w.log.gelesen).toContain(mit('fenster lokal --mit-import'))
  await ui.unmount()
})

test('Fenster: läuft noch der alte Harness oder fehlt ein Teil, steht das da', async ($, on) => {
  const w = await starte($, on, { lokal: { ...LOKAL, alterHarness: true, meldungen: ['Sitzungen ließ sich nicht lesen: kaputt'] } })
  const ui = await oeffne($, w)
  expect(await text(ui)).toContain(LOKAL.umstellen)
  expect(await text(ui)).toContain('Sitzungen ließ sich nicht lesen: kaputt')
  await ui.unmount()
})

const BREITEN = [24, 30, 40, 60, 100] as const

/** Ein Stand, der alles zeigt, was es gibt, mit langen Wörtern: So eng wird es sonst nie. */
function voll(): Lokal {
  const lokal = mitStart({ fragen: true, art: null })
  lokal.kartenHinweis = 'An der Karte #12 fehlt der Plan mit Kästchen.'
  lokal.alterHarness = true
  lokal.meldungen = ['Import ließ sich nicht lesen: kaputt']
  lokal.fassung = { ...lokal.fassung!, installiert: '1.0.0-alpha.12', fehler: 'Das Netz ist weg.' }
  lokal.selbstpruefung = [
    { id: 'a', stufe: 'fehler', satz: 'Die Statuszeile zeigt auf einen Ordner, den es nicht mehr gibt.', tun: 'harness rechner anschliessen' },
    { id: 'b', stufe: 'hinweis', satz: 'Ollama ist nicht installiert.', tun: 'Installiere Ollama von ollama.com.' },
  ]
  lokal.profile[0]!.dienste.vercel = { konto: 'person', zustand: 'fehlt', anmelden: 'anleitung', grund: 'Im Browser hat niemand zugestimmt.' }
  lokal.werte.profile[0]!.werte.readyAus = ['Backlog', 'Done']
  return lokal
}

test('Breiten: in keinem Reiter, auf keiner Ebene und in keinem Schritt ist etwas breiter als sein Platz, bei 24, 30, 40, 60 und 100 Zellen', async ($, on) => {
  const w = await starte($, on, { lokal: voll(), antworten: args => (args[1] === 'vorschau' ? { ok: true, satz: 'Vorschau.', daten: { ...VORSCHAU, hinweise: ['Unteraufgaben kommen als Kästchen in ihre Karte.'] } } : undefined) })
  for (const surface of OBERFLAECHEN) {
    const ui = await oeffne($, w, surface)
    for (const bodyColumns of BREITEN) {
      await ui.redraw({ ...FENSTER, bodyColumns })
      const pruefe = async (wo: string) => {
        const zuBreit: string[] = []
        for (const k of [await ui.drawn()].flat() as Parameters<typeof lege>[0][]) lege(k, bodyColumns, zuBreit)
        expect(zuBreit, `${surface}, ${wo} bei ${bodyColumns} Zellen`).toEqual([])
      }
      await zuReiter(ui, 'live')
      await pruefe('Live')
      await ui.press({ key: 'start-neu' })
      await pruefe('Startfrage')
      await ui.press({ key: 'start-abbrechen' })
      await zuReiter(ui, 'einstellungen')
      await w.warte()
      for (const ebene of ['projekt', 'sitzung', 'profil']) {
        await ui.press({ key: `ebene-${ebene}` })
        await pruefe(`Einstellungen ${ebene}`)
      }
      await ui.select({ key: 'sperre-datenschutz-stufe', value: 'aus' })
      await pruefe('Sperre abschwächen')
      await ui.press({ key: 'sperre-datenschutz-nein' })
      await zuReiter(ui, 'profile')
      await pruefe('Profile')
      for (const p of ['firma', 'agent']) await ui.press({ key: `profil-${p}-klappe` })
      await pruefe('Profile offen')
      for (const schritt of ['aendern', 'umbenennen', 'loeschen']) {
        await ui.press({ key: `profil-agent-${schritt}` })
        await pruefe(`Profil ${schritt}`)
        await ui.press({ key: { aendern: 'profil-agent-fertig', umbenennen: 'profil-agent-name-abbrechen', loeschen: 'profil-agent-nein' }[schritt]! })
      }
      await zuReiter(ui, 'harness')
      await w.warte()
      await pruefe('Harness')
      await ui.select({ key: 'import-quelle', value: 'wee-business-plan' })
      await ui.press({ key: 'import-vorschau' })
      await pruefe('Import')
      await ui.press({ key: 'import-abbrechen' })
      await zuReiter(ui, 'profile')
      for (const p of ['firma', 'agent']) await ui.press({ key: `profil-${p}-klappe` })
    }
    await ui.unmount()
  }
})

test('Breiten: der Inhalt des Reiters beginnt ohne Rollen, auch wenn der Kopf Hinweise zeigt', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  for (const [bodyColumns, hoechstens] of [[24, 36], [40, 25], [60, 18], [100, 12]] as const) {
    await ui.redraw({ ...FENSTER, bodyColumns })
    const alle = kinder([await ui.drawn()].flat()[0])
    const davor = alle.slice(0, alle.findIndex(k => schluessel(k) === 'live'))
    const zeilen = davor.reduce((summe, k) => summe + lege(k, bodyColumns, []) + 1, 0)
    expect(zeilen, `über dem Inhalt bei ${bodyColumns} Zellen: ${davor.map(k => `${schluessel(k)} ${lege(k, bodyColumns, [])}`).join(', ')}`).toBeLessThanOrEqual(hoechstens)
  }
  await ui.unmount()
})

test('Raster: jede Zeile füllt ihre Breite, und kein Block ist schmaler als die anderen seiner Zeile', async ($, on) => {
  const w = await starte($, on)
  const ui = await oeffne($, w)
  let geprueft = 0
  for (const bodyColumns of [...BREITEN, 140]) {
    await ui.redraw({ ...FENSTER, bodyColumns })
    for (const r of REITER) {
      await zuReiter(ui, r.kennung)
      const baum = await ui.drawn()
      for (const raster of rasterNamen(baum)) {
        const zeilen = rasterZeilen(baum, raster)
        const ganz = Math.max(...zeilen.map(z => z.reduce((summe, b) => summe + b, 0) + z.length - 1))
        for (const z of zeilen) {
          expect(new Set(z).size, `${raster} bei ${bodyColumns}`).toBe(1)
          expect(ganz - (z.reduce((summe, b) => summe + b, 0) + z.length - 1), `${raster} bei ${bodyColumns}: ${z.join(' + ')}`).toBeLessThan(4)
          geprueft += 1
        }
      }
    }
  }
  expect(geprueft).toBeGreaterThan(60)
  await ui.unmount()
})

test('Fenster: die kleine Form zeigt Karten in Arbeit, freien Arbeitsspeicher und Hinweise mit dem ersten Grund, ohne Knopf', async ($, on) => {
  const w = await starte($, on)
  await (await oeffne($, w)).unmount()
  const klein = await mountFenster($, 'desktop', 'widget')
  const baum = await klein.drawn()
  expect(textZeilen(baum)).toEqual(['2 Karten in Arbeit', W.kopf.frei(W.rechner.gb(3.6)), '2 Hinweise: 3 Dateien nicht gesichert'])
  expect(alleKnoten(baum, k => k.type === 'Button')).toHaveLength(0)
  await klein.unmount()
  const terminal = await mountFenster($, 'terminal', 'widget')
  expect(textVon(await terminal.drawn())).toBe('2 Karten in Arbeit')
  await terminal.unmount()
})

test('Symbole: auf der Desktop-App trägt jeder Knopf Symbol und Wort, das Terminal zeichnet keine; die Zuordnung aus den Einstellungen gilt', async ($, on) => {
  const lokal = voll()
  lokal.werte.aussehen.symbole = { speicher: 'save' }
  const w = await starte($, on, { lokal })
  const ui = await oeffne($, w)
  for (const r of REITER) {
    await zuReiter(ui, r.kennung)
    await w.warte()
    const b = await ui.drawn()
    for (const s of alleKnoten(b, k => k.type === 'Svg')) expect(String(s.props?.alt), r.kennung).not.toBe('')
    // Symbol und Wort stehen in einer Zeile: im Knopf, auf älteren Fassungen von Claude daneben.
    for (const knopf of alleKnoten(b, k => k.type === 'Button' && !/^(ebene|board-spalte)/.test(String(k.props?.key)))) {
      expect(alleKnoten(mitSchluessel(b, `${String(knopf.props?.key)}-zeile`), k => k.type === 'Svg'), `${r.kennung} ${String(knopf.props?.key)} hat ein Symbol`).toHaveLength(1)
      expect(textVon(knopf), `${r.kennung} ${String(knopf.props?.key)} hat ein Wort`).not.toBe('')
      // Ein Vorleseprogramm sagt das Wort einmal: Das Symbol trägt es nur, wenn es am Knopf gekürzt steht.
      const symbol = alleKnoten(mitSchluessel(b, `${String(knopf.props?.key)}-zeile`), k => k.type === 'Svg')[0]
      expect(String(symbol?.props?.alt).trim(), `${r.kennung} ${String(knopf.props?.key)} sagt sein Wort einmal`).not.toBe(textVon(knopf))
    }
  }
  await zuReiter(ui, 'live')
  const speicher = alleKnoten(mitSchluessel(await ui.drawn(), 'kopf-speicher'), k => k.type === 'Svg')[0]
  expect(String(speicher?.props?.source)).toContain('M15.2 3a2 2')
  await ui.unmount()
  const terminal = await oeffne($, w, 'terminal')
  expect(alleKnoten(await terminal.drawn(), k => k.type === 'Svg')).toHaveLength(0)
  await terminal.unmount()
  expect(w.log.verboten).toEqual([])
})
